// A job is one specific slice of a Plynth plate. The viewer cannot send jobs.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { unzip } = require("./mesh");
const bambu = require("./bambu");
const digest = (bytes, algorithm = "sha256") => crypto.createHash(algorithm).update(bytes).digest("hex");
const settings = (files) => JSON.parse(files.get("Metadata/project_settings.config"));
const pauses = (files) => [...String(files.get("Metadata/custom_gcode_per_layer.xml") || "").matchAll(/<layer\s[^>]*top_z="([^"]+)"/g)]
  .map(m => Number(m[1])).sort((a,b) => a-b);

function inspect(bytes, source) {
  const files = unzip(bytes), g = files.get("Metadata/plate_1.gcode");
  const info = String(files.get("Metadata/slice_info.config") || "");
  if (!g?.length || [...files.keys()].filter(k => /\.gcode$/i.test(k)).length !== 1 ||
      info.match(/<plate>/g)?.length !== 1 || !info.includes('key="outside" value="false"') || info.includes('skipped="true"'))
    throw new Error("Expected one complete, in-bounds sliced plate");
  if (digest(g, "md5") !== String(files.get("Metadata/plate_1.gcode.md5")).trim().toLowerCase())
    throw new Error("Sliced G-code checksum mismatch");
  const config = settings(files), input = source ? unzip(source) : files, original = settings(input);
  const keys = ["printer_settings_id", "print_settings_id", "filament_settings_id", "filament_type", "filament_colour",
    "curr_bed_type", "nozzle_diameter", "layer_height", "machine_start_gcode", "machine_end_gcode", "change_filament_gcode",
    ...(original.different_settings_to_system || []).flatMap(s => s.split(";").filter(Boolean))];
  for (const key of keys) if (!Object.hasOwn(config, key) || JSON.stringify(config[key]) !== JSON.stringify(original[key]))
    throw new Error("Missing or changed slice setting: " + key);
  if (!config.machine_start_gcode?.trim() || !config.machine_end_gcode?.trim())
    throw new Error("Incomplete printer start or end instructions");
  const code = g.toString(), expected = pauses(input), stops = [];
  if (source && JSON.stringify(pauses(files)) !== JSON.stringify(expected))
    throw new Error("The archived pause schedule changed");
  const layers = Number(/^; total layer number: (\d+)/m.exec(code)?.[1]);
  // Studio can count an empty final layer range in its progress denominator.
  // Keep the actual layer markers contiguous and require the header to match.
  const emptyTail = info.includes('filament_list="" layer_ranges="' + layers + ' ' + layers + '"');
  let layer = 0, z;
  for (const m of code.matchAll(/^; Z_HEIGHT: ([\d.]+)|^; layer num\/total_layer_count: (\d+)\/(\d+)|^M400 U1\b/gm)) {
    if (m[1]) z = +m[1];
    else if (m[2]) {
      if (+m[2] !== ++layer || (+m[3] !== layers && !(emptyTail && +m[3] === layers + 1))) throw new Error("Inconsistent layer sequence");
    } else stops.push({ layer, z });
  }
  if (!layers || layer !== layers) throw new Error("Incomplete G-code layers");
  if (stops.length !== expected.length || stops.some((s,i) => !s.layer || !(Math.abs(s.z - expected[i]) < 0.001)))
    throw new Error("Scheduled insert pauses differ from the slice");
  const seconds = Number(/key="prediction" value="([\d.]+)"/.exec(info)?.[1]);
  const grams = Number(/key="weight" value="([\d.]+)"/.exec(info)?.[1]);
  if (!(seconds > 0 && grams > 0)) throw new Error("Missing time or filament usage");
  return { sha256: digest(bytes), gcode_md5: digest(g, "md5"), printer: config.printer_settings_id, process: config.print_settings_id,
    nozzle: +config.nozzle_diameter[0], bed: config.curr_bed_type, filament: config.filament_settings_id,
    material: config.filament_type, colours: config.filament_colour, layers, pauses: stops, seconds, grams };
}

async function slice(folder, name, output) {
  if (output && !output.endsWith(".gcode.3mf")) throw new Error("Use an output ending in .gcode.3mf");
  const project = require("./project"), { findPlate } = await import("../viewer/plates.mjs");
  const plan = await project.plan(folder), plate = findPlate(plan.plates, name);
  if (!plate?.parts.length) throw new Error("Choose one plate from: " + plan.plates.map(p => p.name).join(", "));
  if (plate.warnings?.length) throw new Error("Review plate warnings: " + plate.warnings.join(", "));
  if (plate.parts.some(p => p.filaments.some(f => f.agreed === false))) throw new Error("Confirm all provisional part filaments first");
  const input = await project.plate3MF(plate, plan);
  if (!input.settings || input.filaments.some(f => !f.profile || f.assumed || f.stand_in || f.agreed === false))
    throw new Error("Confirm printer, process and filament profiles and colours before slicing");
  const bytes = await bambu.exportJob(input.bytes), job = inspect(bytes, input.bytes);
  if (input.filaments.length !== job.filament.length || input.filaments.some((f,i) => f.profile !== job.filament[i]))
    throw new Error("Sliced filament profiles differ from the plate");
  const file = output ? path.resolve(output) : path.join(folder, "sliced", plate.id + "-" + job.sha256.slice(0,12) + ".gcode.3mf");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
  const receipt = receiptFor(job);
  fs.mkdirSync(path.dirname(receipt), { recursive: true, mode: 0o700 });
  fs.writeFileSync(receipt, JSON.stringify({ plate: plate.name, sha256: job.sha256 }), { mode: 0o600 });
  return { file, plate: plate.name, ...job };
}
const receiptFor = job => path.join(bambu.cacheDir(), "jobs", job.sha256 + ".json");

function readJob(file, slot) {
  const bytes = fs.readFileSync(file);
  const job = inspect(bytes);
  const receipt = receiptFor(job);
  if (!fs.existsSync(receipt)) throw new Error("Unknown or modified job. Slice the plate locally first.");
  const saved = JSON.parse(fs.readFileSync(receipt, "utf8"));
  if (saved.sha256 !== job.sha256) throw new Error("Local job record does not match");
  console.log(JSON.stringify({ plate: saved.plate, slot, ...job }, null, 2));
  return { bytes, job };
}

function runPreflight(request, bytes) {
  const input = Buffer.concat([Buffer.from(JSON.stringify(request) + "\n"), bytes || Buffer.alloc(0)]);
  const result = require("child_process").spawnSync("uv", ["run", "--quiet", "--no-project", "--python", "3.14",
    "--with", "paho-mqtt==2.1.0", "--with", "cryptography==51.0.1", "python", "-I", "-B", path.join(__dirname, "x1.py")],
    { cwd: __dirname, input, stdio: ["pipe", "inherit", "inherit"] });
  if (result.error) throw result.error;
  return result.status === 0;
}

const connectID = "com.bambulab.bambu-connect";
function prepareConnect() {
  // Read only AppKit lifecycle state. No window inspection or Apple events.
  const spawn = require("child_process").spawnSync;
  const probe = `ObjC.import("AppKit");
    function ready() {
      const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("${connectID}");
      return apps.count > 0 && apps.firstObject.finishedLaunching && !apps.firstObject.terminated;
    }`;
  function check(script) {
    const r = spawn("/usr/bin/osascript", ["-l", "JavaScript", "-e", probe + script],
      { encoding: "utf8", timeout: 20000 });
    if (r.status !== 0) throw new Error("Cannot check Bambu Connect startup. No import requested.");
    return r.stdout.trim() === "ready";
  }
  if (check('ready() ? "ready" : "starting"')) return;
  const launch = spawn("/usr/bin/open", ["-b", connectID], { timeout: 10000 });
  if (launch.status !== 0) throw new Error("Bambu Connect launch failed. No import requested.");
  // Connect's URL handler may lag behind the native application launch.
  if (!check('for (let i = 0; i < 60 && !ready(); i++) delay(0.25); delay(2); ready() ? "ready" : "timeout"'))
    throw new Error("Bambu Connect did not finish launching. No import requested.");
}

function connect(args) {
  const [file, flag, slot] = args;
  if (args.length !== 3 || !file.endsWith(".gcode.3mf") || flag !== "--slot" || !/^A[1-4]$/.test(slot))
    throw new Error("print FILE.gcode.3mf --slot A1");
  if (process.platform !== "darwin") throw new Error("Bambu Connect handoff is currently supported on macOS only");
  const absoluteFile = path.resolve(file);
  const { bytes, job } = readJob(absoluteFile, slot);
  if (!runPreflight({ job, slot: Number(slot[1]) - 1, plugin: true }, bytes))
    throw new Error("Read-only preflight failed. Bambu Connect was not opened.");
  if (digest(fs.readFileSync(absoluteFile)) !== job.sha256)
    throw new Error("Job changed since preflight. Bambu Connect was not opened.");
  prepareConnect();
  if (digest(fs.readFileSync(absoluteFile)) !== job.sha256)
    throw new Error("Job changed during startup. No import requested.");
  console.log([
    "Review the stationary JPEG above. The bed was not moved. Physically check any hidden areas.",
    `Confirm the job, printer, build plate and AMS ${slot} in Bambu Connect. Select the slot there.`,
    "Connect may upload the file to the cloud. Only press Send once, after approval and clearance."
  ].join("\n"));
  const url = `bambu-connect://import-file?path=${encodeURIComponent(absoluteFile)}&name=${encodeURIComponent(path.basename(absoluteFile))}&version=1.0.0`;
  const result = require("child_process").spawnSync("/usr/bin/open", ["-b", connectID, url], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Bambu Connect handoff failed. Check the app before retrying.");
  console.log("Import requested once. Receipt unconfirmed. Verify the correct preview in Bambu Connect before manual Send. If missing, stop and check the app.");
}

function printer(args, inspectBed = false, pluginPreflight = false) {
  if (inspectBed && pluginPreflight) throw new Error("Plugin preflight cannot inspect or move the bed");
  let request = null, bytes;
  if (inspectBed) {
    if (args.length && (args.length !== 1 || args[0] !== "--home")) throw new Error("inspect-bed [--home]");
    if (args.length && !process.stdin.isTTY) throw new Error("Supervised home requires a terminal");
    request = { inspect: true, home: args.length === 1 };
  } else if (args.length || pluginPreflight) {
    const [file, flag, slot, start] = args;
    if (pluginPreflight) {
      if (args.length !== 4 || !file.endsWith(".gcode.3mf") || flag !== "--slot" || !/^A[1-4]$/.test(slot) || start !== "--plugin")
        throw new Error("preflight FILE.gcode.3mf --slot A1 --plugin");
    } else if (![3, 4].includes(args.length) || flag !== "--slot" || !/^A[1-4]$/.test(slot) ||
        (args.length === 4 && start !== "--start")) throw new Error("send FILE.gcode.3mf --slot A1 [--start]");
    if (!pluginPreflight && start && !process.stdin.isTTY) throw new Error("Starting a print requires interactive confirmation");
    const reviewed = readJob(file, slot);
    bytes = reviewed.bytes;
    const job = reviewed.job;
    request = { job, slot: Number(slot[1]) - 1, ...(pluginPreflight ? { plugin: true } : { start: !!start }) };
  }
  if (!runPreflight(request, bytes)) process.exitCode = 1;
}
module.exports = { inspect, slice, printer, connect };

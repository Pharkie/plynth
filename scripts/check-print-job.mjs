import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mesh from "../lib/mesh.js";
import print from "../lib/print-job.js";

const gcode = `; total layer number: 2
; Z_HEIGHT: 0.2
; layer num/total_layer_count: 1/2
; Z_HEIGHT: 0.4
; layer num/total_layer_count: 2/2
M400 U1
`;
const info = '<plate><metadata key="outside" value="false"/><metadata key="prediction" value="90"/><metadata key="weight" value="1.5"/></plate>';
const config = { printer_settings_id: "X1", print_settings_id: "fine", filament_settings_id: ["PLA"], filament_type: ["PLA"],
  filament_colour: ["#FFFFFF"], curr_bed_type: "PEI", nozzle_diameter: ["0.4"], layer_height: "0.2",
  machine_start_gcode: "start", machine_end_gcode: "finish", change_filament_gcode: "change" };
function job({ code = gcode, metadata = info, settings = config, checksum } = {}) {
  return mesh.zip([
    ["Metadata/plate_1.gcode", code],
    ["Metadata/plate_1.gcode.md5", checksum || crypto.createHash("md5").update(code).digest("hex")],
    ["Metadata/slice_info.config", metadata],
    ["Metadata/project_settings.config", JSON.stringify(settings)],
    ["Metadata/custom_gcode_per_layer.xml", '<layer top_z="0.4" type="1"/>'],
  ]);
}
assert.deepEqual(print.inspect(job()).pauses, [{ layer: 2, z: 0.4 }]);
const extra = gcode.replaceAll("/2", "/3");
assert.equal(print.inspect(job({ code: extra, metadata: info + '<layer_filament_list filament_list="" layer_ranges="2 2"/>' })).layers, 2);
assert.throws(() => print.inspect(job({ code: extra })), /sequence/);
assert.throws(() => print.inspect(job({ checksum: "invalid" })), /checksum/);
assert.throws(() => print.inspect(job({ code: gcode.replace("M400 U1", "") })), /pauses/);
assert.throws(() => print.inspect(job({ code: gcode.replace("0.4", "0.5") })), /pauses/);
assert.throws(() => print.inspect(job({ metadata: info.replace("false","true") })), /in-bounds/);
assert.throws(() => print.inspect(job({ settings: { ...config, machine_start_gcode: "wrong" } }), job()), /machine_start/);
const denied = spawnSync(process.execPath, ["bin/plynth", "send", "sample.gcode.3mf", "--slot", "A1", "--start"], { encoding: "utf8" });
assert.match(denied.stderr, /interactive confirmation/);
for (const flags of [[], ["--start"], ["--plugin", "--start"], ["--plugin", "--home"], ["--inspect"]]) {
  const rejected = spawnSync(process.execPath, ["bin/plynth", "preflight", "sample.gcode.3mf", "--slot", "A2", ...flags], { encoding: "utf8" });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /preflight FILE/);
}
for (const args of [[], ["sample.gcode.3mf", "--slot", "A5"], ["sample.3mf", "--slot", "A2"], ["sample.gcode.3mf", "--slot", "A2", "--start"]]) {
  const rejected = spawnSync(process.execPath, ["bin/plynth", "print", ...args], { encoding: "utf8" });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /print FILE/);
}

// Intercept the Python launcher, even on a system with an actual printer configured.
const childProcess = createRequire(import.meta.url)("node:child_process");
const realSpawn = childProcess.spawnSync;
const realPlatform = Object.getOwnPropertyDescriptor(process, "platform");
const previousCache = process.env.XDG_CACHE_HOME;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-preflight-"));
try {
  process.env.XDG_CACHE_HOME = scratch;
  const bytes = job(), data = print.inspect(bytes);
  const file = path.join(scratch, "fixture & # 測試.gcode.3mf");
  const receipt = path.join(scratch, "plynth", "jobs", data.sha256 + ".json");
  fs.writeFileSync(file, bytes);
  fs.mkdirSync(path.dirname(receipt), { recursive: true });
  const launched = [];
  let states = [], mutateOnReady = false;
  let preflightStatus = 0, openStatus = 0, changeDuringPreflight = false;
  childProcess.spawnSync = (command, args, options) => {
    launched.push({ command, args, input: options.input });
    if (command === "uv") {
      if (changeDuringPreflight) fs.writeFileSync(file, Buffer.from("changed"));
      return { status: preflightStatus };
    }
    if (command === "/usr/bin/osascript") {
      const state = states.shift();
      if (mutateOnReady && state === "ready") fs.writeFileSync(file, "changed");
      return { status: state ? 0 : 1, stdout: state };
    }
    assert.equal(command, "/usr/bin/open");
    return { status: openStatus };
  };
  const args = [file, "--slot", "A2", "--plugin"];
  assert.throws(() => print.printer(args, false, true), /Unknown or modified job/);
  fs.writeFileSync(receipt, JSON.stringify({ plate: "Fixture", sha256: "wrong" }));
  assert.throws(() => print.printer(args, false, true), /job record does not match/);
  assert.equal(launched.length, 0);
  fs.writeFileSync(receipt, JSON.stringify({ plate: "Fixture", sha256: data.sha256 }));
  print.printer(args, false, true);
  assert.equal(launched.length, 1);
  const input = launched[0].input, split = input.indexOf(10);
  assert.deepEqual(JSON.parse(input.subarray(0, split)), { job: data, slot: 1, plugin: true });
  assert.deepEqual(input.subarray(split + 1), bytes);

  Object.defineProperty(process, "platform", { value: "darwin" });
  const connectArgs = [path.relative(process.cwd(), file), "--slot", "A2"];
  launched.length = 0;
  fs.unlinkSync(receipt);
  assert.throws(() => print.connect(connectArgs), /Unknown or modified job/);
  fs.writeFileSync(receipt, JSON.stringify({ plate: "Fixture", sha256: "wrong" }));
  assert.throws(() => print.connect(connectArgs), /job record does not match/);
  assert.equal(launched.length, 0);
  fs.writeFileSync(receipt, JSON.stringify({ plate: "Fixture", sha256: data.sha256 }));
  preflightStatus = 1;
  assert.throws(() => print.connect(connectArgs), /preflight failed/);
  assert.deepEqual(launched.map(l => l.command), ["uv"]);
  launched.length = 0;
  preflightStatus = 0;
  changeDuringPreflight = true;
  assert.throws(() => print.connect(connectArgs), /Job changed since preflight/);
  assert.deepEqual(launched.map(l => l.command), ["uv"]);
  fs.writeFileSync(file, bytes);
  launched.length = 0;
  changeDuringPreflight = false;
  const probe = "/usr/bin/osascript", open = "/usr/bin/open";
  states = ["starting", "timeout"];
  assert.throws(() => print.connect(connectArgs), /did not finish/);
  assert.deepEqual(launched.map(l => l.command), ["uv", probe, open, probe]);
  assert.deepEqual(launched[2].args, ["-b", "com.bambulab.bambu-connect"]);
  launched.length = 0;
  states = ["starting", "ready"];
  mutateOnReady = true;
  assert.throws(() => print.connect(connectArgs), /changed during startup/);
  assert.deepEqual(launched.map(l => l.command), ["uv", probe, open, probe]);
  fs.writeFileSync(file, bytes);
  mutateOnReady = false;
  launched.length = 0;
  states = ["starting", "ready"];
  print.connect(connectArgs);
  assert.deepEqual(launched.map(l => l.command), ["uv", probe, open, probe, open]);
  assert.deepEqual(launched[2].args, ["-b", "com.bambulab.bambu-connect"]);
  const coldImport = launched[4].args;
  launched.length = 0;
  states = ["ready"];
  print.connect(connectArgs);
  assert.deepEqual(launched.map(l => l.command), ["uv", probe, open]);
  assert.deepEqual(launched[2].args, coldImport);
  assert.deepEqual(launched[0].input, input);
  assert.deepEqual(launched[2].args, ["-b", "com.bambulab.bambu-connect",
    `bambu-connect://import-file?path=${encodeURIComponent(file)}&name=${encodeURIComponent(path.basename(file))}&version=1.0.0`]);
  launched.length = 0;
  openStatus = 1;
  states = ["ready"];
  assert.throws(() => print.connect(connectArgs), /handoff failed/);
  assert.deepEqual(launched.map(l => l.command), ["uv", probe, open]);
  launched.length = 0;
  states = ["starting"];
  assert.throws(() => print.connect(connectArgs), /launch failed/);
  assert.deepEqual(launched.map(l => l.command), ["uv", probe, open]);
  launched.length = 0;
  Object.defineProperty(process, "platform", { value: "linux" });
  assert.throws(() => print.connect(connectArgs), /macOS only/);
  assert.equal(launched.length, 0);
} finally {
  childProcess.spawnSync = realSpawn;
  Object.defineProperty(process, "platform", realPlatform);
  if (previousCache === undefined) delete process.env.XDG_CACHE_HOME;
  else process.env.XDG_CACHE_HOME = previousCache;
  fs.rmSync(scratch, { recursive: true, force: true });
}
console.log("check-print-job: ok");

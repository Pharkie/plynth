// Convert on each launch: an assembly can change through a referenced file
// without its own date changing. Only the GLB goes in the served folder.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const solidcraft = /\.(sc|solidcraft)$/i;
const native = /\.(step|stp|f3d|f3z|ipt|iam|sldprt|sldasm|fcstd|catpart|prt(?:\.\d+)?|pvz|ad_prt|ad_smp|3dm|sat|sab|smt|smb|onshape-bundle|scad|par|psm|asm)$/i;
const isCad = (file) => native.test(file) || solidcraft.test(file);

function findTool(name, variable) {
  const exe = process.platform === "win32" ? name + ".exe" : name;
  const candidates = (process.env.PATH || "").split(path.delimiter).filter(Boolean).map(d => path.join(d, exe));
  if (process.platform === "darwin" && name === "solidcraft-cli") {
    for (const apps of ["/Applications", path.join(os.homedir(), "Applications")])
      candidates.push(path.join(apps, "SolidCraft.app", "Contents", "MacOS", exe));
  }
  for (const file of process.env[variable] ? [process.env[variable]] : candidates) {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return path.resolve(file);
    } catch { /* try the next installation */ }
  }
  throw new Error(`cannot find ${name}. Install ${name === "dutchman" ? "Dutchman" : "SolidCraft"} on PATH or set ${variable} to its executable`);
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "ignore", "pipe"] });
    let notes = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", s => { notes = (notes + s).slice(-8192); });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code !== 0) {
        const tool = path.basename(command);
        const reason = notes.trim() || signal || "exit " + code;
        return reject(new Error(reason.startsWith(tool + ":") ? reason : tool + ": " + reason));
      }
      // Keep conversion losses visible without mixing them into --json output.
      for (const line of notes.split(/\r?\n/)) if (line && !/^dutchman: Info:/.test(line)) console.error(line);
      resolve();
    });
  });
}

const snapshots = new Set();
function cleanSnapshots() {
  for (const file of snapshots) {
    try { fs.unlinkSync(file); fs.rmdirSync(path.dirname(file)); } catch { /* leave any other files untouched */ }
  }
}

function checkExport(file) {
  if (!fs.existsSync(file)) throw new Error("SolidCraft wrote no GLB");
  const fd = fs.openSync(file, "r");
  try {
    const header = Buffer.alloc(20);
    if (fs.readSync(fd, header) !== 20 || header.toString("ascii", 0, 4) !== "glTF" ||
        header.readUInt32LE(4) !== 2 || header.readUInt32LE(8) !== fs.fstatSync(fd).size ||
        header.toString("ascii", 16) !== "JSON") throw new Error("SolidCraft wrote an invalid GLB");
  } finally { fs.closeSync(fd); }
}

async function prepareCad(file) {
  file = path.resolve(file);
  if (!isCad(file) || !fs.statSync(file).isFile()) throw new Error(`expected a CAD file: ${file}`);
  const dutchman = solidcraft.test(file) ? null : findTool("dutchman", "DUTCHMAN_CLI");
  const cli = findTool("solidcraft-cli", "SOLIDCRAFT_CLI");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-cad-"));
  const work = path.join(dir, "convert"), glb = path.join(dir, "assembly.glb");
  try {
    fs.mkdirSync(work);
    const design = dutchman ? path.join(work, "model.sc") : file;
    if (dutchman) await run(dutchman, ["convert", file, design, "--preset", "fast", "--solidcraft", cli,
      "--no-link-record", "--quiet", "--yes"], work);
    await run(cli, ["run", "--in", design, "--out", glb, "--quiet"], work);
    checkExport(glb);
    fs.rmSync(work, { recursive: true, force: true });
    if (!snapshots.size) process.once("exit", cleanSnapshots);
    snapshots.add(glb);
    return glb;
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

module.exports = { isCad, prepareCad };

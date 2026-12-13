// One entry in the model menu. Project folders keep their sidecars and write
// endpoints. A loose file only makes that model and its glTF resources available.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function stls(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(f => f.isFile() && /\.stl$/i.test(f.name)).map(f => f.name).sort();
}

async function input(p, name, wait = false) {
  const stat = fs.statSync(p, { throwIfNoEntry: false });
  if (stat?.isFile()) {
    if (!/\.(glb|gltf|stl|obj|3mf)$/i.test(p)) {
      const cad = require("./cad");
      if (!cad.isCad(p)) throw new Error("unsupported model file: " + p);
      const glb = await cad.prepareCad(p);
      // The snapshot gets a new folder each time. Keep Home tied to the source.
      const modelId = require("node:crypto").createHash("sha256").update(p).digest("hex");
      return { name, path: path.dirname(glb), files: [path.basename(glb)], modelId };
    }
    return { name, path: path.dirname(p), files: [path.basename(p)] };
  }
  if (stat && !stat.isDirectory()) throw new Error("not a model file or folder: " + p);
  if (!fs.existsSync(path.join(p, "assembly.glb"))) {
    if (stat && stls(p).length) return { name, path: p, stls: true };
    if (!stat && (/\.(glb|gltf|obj|stl|3mf)$/i.test(p) || require("./cad").isCad(p))) throw new Error("missing model file: " + p);
    if (!wait) throw new Error("no assembly.glb or STL files in " + p);
    console.error("plynth: no assembly.glb in " + p + " yet; the page loads it once it is built");
  }
  return { name, path: p };
}

function listing(f) {
  if (!f.stls) return f;
  try {
    const files = stls(f.path);
    const stamp = JSON.stringify(files.map(name => {
      const stat = fs.statSync(path.join(f.path, name));
      return [name, stat.size, stat.mtimeMs];
    }));
    return { ...f, files, stamp };
  }
  catch { return { ...f, files: [] }; }
}

// Read the JSON chunk only, even for a large binary model.
function resources(file) {
  if (/\.gltf$/i.test(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const fd = fs.openSync(file, "r");
  try {
    const header = Buffer.alloc(20);
    if (fs.readSync(fd, header) !== 20 || header.toString("ascii", 16) !== "JSON") return {};
    const len = header.readUInt32LE(12);
    if (len > fs.fstatSync(fd).size - 20) return {};
    const data = Buffer.alloc(len);
    if (fs.readSync(fd, data) === len) return JSON.parse(data.toString());
    return {};
  } finally { fs.closeSync(fd); }
}

function sidecars(f) {
  const file = path.join(f.path, f.files[0]);
  const { size, mtimeMs } = fs.statSync(file);
  if (f.cached?.size === size && f.cached.mtimeMs === mtimeMs) return f.cached.paths;
  const model = resources(file), paths = new Set();
  for (const { uri } of [...(model.buffers || []), ...(model.images || [])]) {
    if (!uri || /^(?:[a-z]+:|[/\\])/i.test(uri)) continue;
    const p = path.resolve(f.path, decodeURIComponent(uri.split(/[?#]/)[0]));
    if (/\.(bin|jpe?g|png|webp|avif|ktx2)$/i.test(p)) paths.add(p);
  }
  Object.defineProperty(f, "cached", { configurable: true, value: { size, mtimeMs, paths } });
  return paths;
}

function allowed(f, p) {
  if (!p) return false;
  if (!f.files && !f.stls) return true;
  if (f.files && p === path.join(f.path, f.files[0])) return true;
  try {
    if (f.stls) return path.dirname(p) === f.path && /\.stl$/i.test(p) && fs.lstatSync(p).isFile();
    return /\.gl(tf|b)$/i.test(f.files[0]) && sidecars(f).has(p)
      && fs.realpathSync(p).startsWith(fs.realpathSync(f.path) + path.sep);
  } catch { return false; }
}

module.exports = { input, listing, allowed };

// Build an offline copy from the same viewer and the selected model. Never copy a project directory.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { listing } = require("./input");
const { zip, unzip } = require("./mesh");

const root = path.join(__dirname, "..");
const viewer = path.join(root, "viewer");
const data = (type, bytes) => "data:" + type + ";base64," + bytes.toString("base64");
const types = {
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
  ".stl": "model/stl", ".obj": "model/obj", ".3mf": "model/3mf", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".ktx2": "image/ktx2",
};
const type = name => types[path.extname(name).toLowerCase()];

function read(dir, name) {
  if (/^([a-z]:|[\\/])/i.test(name) || name.split(/[\\/]/).includes(".."))
    throw new Error("Reference outside the model folder: " + name);
  const file = fs.realpathSync(path.join(dir, name.replaceAll("\\", "/")));
  if (!file.startsWith(path.join(dir, path.sep)) || !fs.statSync(file).isFile())
    throw new Error("Expected a file inside the model folder: " + name);
  return fs.readFileSync(file);
}

// Both JSON and binary glTF can reference external buffers and textures. Convert them to data URLs
// inside the JSON, preserving the binary chunks and their alignment in a GLB.
function embed(dir, bytes, binary) {
  let end = bytes.length;
  if (binary) {
    if (bytes.toString("ascii", 0, 4) !== "glTF" || bytes.toString("ascii", 16, 20) !== "JSON")
      throw new Error("Expected a GLB with a JSON chunk");
    end = 20 + bytes.readUInt32LE(12);
  }
  const model = JSON.parse(bytes.toString("utf8", binary ? 20 : 0, end));
  let changed = false;
  for (const part of [...(model.buffers || []), ...(model.images || [])]) {
    if (!part.uri || /^data:/i.test(part.uri)) continue;
    const name = decodeURIComponent(part.uri.split(/[?#]/)[0]);
    if (/^[a-z][a-z0-9+.-]*:/i.test(name) || !/\.(bin|png|jpe?g|webp|avif|ktx2)$/i.test(name))
      throw new Error("A shared model needs local glTF buffers and images: " + name);
    part.uri = data(type(name), read(dir, name));
    changed = true;
  }
  if (!changed) return bytes;
  const json = Buffer.from(JSON.stringify(model));
  if (!binary) return json;
  const padding = Buffer.alloc((4 - json.length % 4) % 4, 32);
  const glb = Buffer.concat([bytes.subarray(0, 20), json, padding, bytes.subarray(end)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + padding.length, 12);
  return glb;
}

async function snapshot(folder) {
  const { path: base, files, name } = listing(folder);
  const dir = fs.realpathSync(base);
  const urls = Object.create(null), options = {};
  if (!files && fs.existsSync(path.join(dir, "viewer.json"))) {
    const o = JSON.parse(read(dir, "viewer.json"));
    for (const key of ["title", "labels", "hidden", "finishes", "kinds", "frame", "rotate_z", "floor_z",
      "play_hint", "motions", "clash_ok", "home"]) if (Object.hasOwn(o, key)) options[key] = o[key];
    if (o.images) {
      const { imageList } = await import("../viewer/images.mjs");
      const { list, refused } = imageList(o);
      if (refused.length) throw new Error(refused.join(", "));
      options.images = list.map(({ right, ...image }) => image);
      for (const { file } of list) urls[file] ??= data(type(file), read(dir, file));
    }
  }
  const names = files || ["assembly.glb"];
  if (!names.length) throw new Error("No model files to share");
  for (const file of names) {
    let bytes = read(dir, file);
    if (/\.gl(tf|b)$/i.test(file)) bytes = embed(dir, bytes, /\.glb$/i.test(file));
    // A slicer project can include thumbnails, printer profiles and G-code. Keep only what our loader reads.
    if (/\.3mf$/i.test(file)) bytes = zip([...unzip(bytes)].filter(([key]) => key === "_rels/.rels" || /\.model$/i.test(key)));
    urls[file] = data(type(file), bytes);
  }
  return { name, files: names, options, urls };
}

// A data URL has no base for relative imports. Give the add-ons' dependencies the same bare names
// that index.html uses. Include dynamic imports too, so OBJ and 3MF work without a server.
function importMap() {
  const imports = {};
  const js = source => data("text/javascript", Buffer.from(source));
  function add(directory, prefix, extension) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name), name = prefix + entry.name;
      if (entry.isDirectory() && extension === ".js") add(file, name + "/", extension);
      if (!entry.isFile() || !name.endsWith(extension)) continue;
      const source = fs.readFileSync(file, "utf8").replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.[^"']+)\2/g,
        (_, before, q, relative) => before + q + path.posix.join(path.posix.dirname(name), relative) + q);
      imports[name] = js(source);
    }
  }
  imports.three = js(fs.readFileSync(path.join(viewer, "vendor/three/three.module.min.js")));
  add(path.join(viewer, "vendor/three/addons"), "three/addons/", ".js");
  add(viewer, "./", ".mjs");
  return JSON.stringify({ imports });
}

async function share(folder, preset = null) {
  if (preset !== null) (await import("../viewer/studio.mjs")).presetName(preset);
  const model = JSON.stringify({ ...await snapshot(folder), preset }).replaceAll("<", "\\u003c");
  const html = fs.readFileSync(path.join(viewer, "index.html"), "utf8");
  const licences = ["LICENSE", "THIRD_PARTY_NOTICES.md"].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
  const offline = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' data:; style-src \'unsafe-inline\'; img-src data: blob:; connect-src data: blob:">';
  return html.replace('<meta charset="utf-8">', match => match + "\n" + offline)
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, () =>
      '<script type="text/plain" id="licences">' + licences + '</script>\n' +
      '<script type="application/json" id="snapshot">' + model + '</script>\n' +
      '<script>window.PLYNTH_SHARE = JSON.parse(document.getElementById("snapshot").textContent);</script>\n' +
      '<script type="importmap">' + importMap() + '</script>');
}

module.exports = { share };

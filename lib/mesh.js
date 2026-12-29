// Meshes in and out: STL and 3MF read, a plate's 3MF written, and the ZIP files a 3MF is. Plain Node, no dependencies.
"use strict";
const fs = require("fs");
const zlib = require("zlib");

// ---------- ZIP ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
// entries: [[name, Buffer|string]]. The dates are all 1980-01-01, so the same contents make the same bytes
function zip(entries) {
  const parts = [], dir = [];
  let off = 0;
  for (const [name, data] of entries) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8"), nm = Buffer.from(name, "utf8");
    const packed = zlib.deflateRawSync(raw, { level: 6 }), crc = crc32(raw);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(packed.length, 18);
    h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, nm, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    dir.push(c, nm);
    off += 30 + nm.length + packed.length;
  }
  const size = dir.reduce((n, b) => n + b.length, 0), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(size, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...dir, e]);
}
// name -> Buffer, for every file in a ZIP, ZIP64 too (lib3mf, which build123d writes 3MFs with, uses it)
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a ZIP file");
  let n = buf.readUInt16LE(e + 10), p = buf.readUInt32LE(e + 16);
  if ((n === 0xffff || p === 0xffffffff) && e >= 20 && buf.readUInt32LE(e - 20) === 0x07064b50) {
    const z = Number(buf.readBigUInt64LE(e - 12));   // the ZIP64 end record
    if (buf.readUInt32LE(z) === 0x06064b50) { n = Number(buf.readBigUInt64LE(z + 32)); p = Number(buf.readBigUInt64LE(z + 48)); }
  }
  const out = new Map();
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("a broken ZIP directory");
    const how = buf.readUInt16LE(p + 10), nl = buf.readUInt16LE(p + 28);
    let size = buf.readUInt32LE(p + 20), raw = buf.readUInt32LE(p + 24), at = buf.readUInt32LE(p + 42);
    const xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    for (let x = p + 46 + nl; x + 4 <= p + 46 + nl + xl; ) {   // the ZIP64 extra field: the 64-bit values, in order, of those set to all ones
      const id = buf.readUInt16LE(x), len = buf.readUInt16LE(x + 2);
      if (id === 1) {
        let q = x + 4;
        if (raw === 0xffffffff) { raw = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (size === 0xffffffff) { size = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (at === 0xffffffff) { at = Number(buf.readBigUInt64LE(q)); q += 8; }
      }
      x += 4 + len;
    }
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(start, start + size);
    out.set(name, how === 8 ? zlib.inflateRawSync(data) : how === 0 ? Buffer.from(data) : null);
    p += 46 + nl + xl + cl;
  }
  return out;
}

// ---------- meshes: {v: Float64Array of x, y, z, t: Uint32Array of vertex indices, 3 a triangle} ----------
// an STL, binary or ASCII, with its corners merged where they are the same point
function readSTL(file) {
  const b = fs.readFileSync(file);
  const tris = [];
  if (b.length >= 84 && b.length === 84 + 50 * b.readUInt32LE(80)) {
    const n = b.readUInt32LE(80);
    for (let i = 0; i < n; i++) { const o = 84 + 50 * i + 12; for (let k = 0; k < 9; k++) tris.push(b.readFloatLE(o + 4 * k)); }
  } else {
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, s = b.toString("latin1");
    for (let m; (m = re.exec(s)); ) tris.push(+m[1], +m[2], +m[3]);
  }
  const key = new Map(), v = [], t = new Uint32Array(tris.length / 3);
  for (let i = 0; i < tris.length; i += 3) {
    const k = tris[i] + "," + tris[i + 1] + "," + tris[i + 2];
    let j = key.get(k);
    if (j === undefined) { j = v.length / 3; key.set(k, j); v.push(tris[i], tris[i + 1], tris[i + 2]); }
    t[i / 3] = j;
  }
  return { v: Float64Array.from(v), t };
}
const attr = (s, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(s); return m ? m[1] : null; };
// a 3MF transform, "m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32", rows of p' = p M
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const matrix = (s) => { const m = (s || "").trim().split(/\s+/).map(Number); return m.length === 12 && m.every(Number.isFinite) ? m : IDENT; };
const mul = (a, b) => {                              // a then b
  const r = new Array(12);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0);
  return r;
};
function moved(mesh, m) {
  if (m === IDENT) return mesh;
  const v = new Float64Array(mesh.v.length);
  for (let i = 0; i < v.length; i += 3) {
    const x = mesh.v[i], y = mesh.v[i + 1], z = mesh.v[i + 2];
    v[i] = x * m[0] + y * m[3] + z * m[6] + m[9]; v[i + 1] = x * m[1] + y * m[4] + z * m[7] + m[10]; v[i + 2] = x * m[2] + y * m[5] + z * m[8] + m[11];
  }
  return { v, t: mesh.t };
}
// a 3MF's build: each item as a list of meshes, its components' and its own moves applied. [{name, meshes}]
function read3MF(file, metadata) {
  const files = unzip(fs.readFileSync(file));
  // Import pause heights only. Never copy custom machine commands from a print.
  const layers = metadata && files.get("Metadata/custom_gcode_per_layer.xml");
  if (layers) {
    const xml = layers.toString("utf8");
    if ((xml.match(/<plate\b/g) || []).length === 1) {
      metadata.pauses = [];
      for (const [, attrs] of xml.matchAll(/<layer\b([^>]*)>/g)) {
        const z = Number(attr(attrs, "top_z"));
        if (attr(attrs, "type") === "1" && attr(attrs, "gcode") === "M601" && Number.isFinite(z) && z > 0)
          metadata.pauses.push(z);
      }
    }
  }
  const models = new Map();                          // path -> objects: id -> {name, mesh?, comps}
  const model = (path) => {
    if (models.has(path)) return models.get(path);
    const raw = files.get(path.replace(/^\//, ""));
    if (!raw) throw new Error(`${file}: no ${path}`);
    const x = raw.toString("utf8"), objs = new Map();
    for (const m of x.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const id = attr(m[1], "id"), body = m[2], o = { name: attr(m[1], "name"), mesh: null, comps: [] };
      const mesh = /<mesh>([\s\S]*?)<\/mesh>/.exec(body);
      if (mesh) {
        const v = [], t = [];
        // the attributes in the usual order, quickly; in any other order, one at a time
        for (const q of mesh[1].matchAll(/<vertex\b([^>]*)\/?>/g)) {
          const f = /^\s*x="([^"]*)"\s+y="([^"]*)"\s+z="([^"]*)"/.exec(q[1]);
          if (f) v.push(+f[1], +f[2], +f[3]); else v.push(+attr(q[1], "x"), +attr(q[1], "y"), +attr(q[1], "z"));
        }
        for (const q of mesh[1].matchAll(/<triangle\b([^>]*)\/?>/g)) {
          const f = /^\s*v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"/.exec(q[1]);
          if (f) t.push(+f[1], +f[2], +f[3]); else t.push(+attr(q[1], "v1"), +attr(q[1], "v2"), +attr(q[1], "v3"));
        }
        o.mesh = { v: Float64Array.from(v), t: Uint32Array.from(t) };
      }
      for (const q of body.matchAll(/<component\b([^>]*)\/?>/g))
        o.comps.push({ id: attr(q[1], "objectid"), path: attr(q[1], "p:path"), m: matrix(attr(q[1], "transform")) });
      objs.set(id, o);
    }
    const build = /<build\b[^>]*>([\s\S]*?)<\/build>/.exec(x);
    const items = build ? [...build[1].matchAll(/<item\b([^>]*)\/?>/g)].map((q) => ({ id: attr(q[1], "objectid"), m: matrix(attr(q[1], "transform")) })) : [];
    const r = { objs, items }; models.set(path, r); return r;
  };
  const flat = (path, id, m, depth = 0) => {
    const o = model(path).objs.get(id);
    if (!o || depth > 8) return [];
    const out = o.mesh ? [moved(o.mesh, m)] : [];
    for (const c of o.comps) out.push(...flat(c.path || path, c.id, c.m === IDENT ? m : mul(c.m, m), depth + 1));
    return out;
  };
  const root = model("3D/3dmodel.model");
  return root.items.map((it) => ({ name: root.objs.get(it.id) && root.objs.get(it.id).name, meshes: flat("3D/3dmodel.model", it.id, it.m) }))
    .filter((it) => it.meshes.length);
}
// a print's meshes, from its 3MF or STL: [{name, meshes}]
function readPrint(file, metadata) {
  if (/\.3mf$/i.test(file)) return read3MF(file, metadata);
  return [{ name: null, meshes: [readSTL(file)] }];
}
// every corner of every mesh, x, y, z after x, y, z
function corners(items) {
  const n = items.reduce((a, it) => a + it.meshes.reduce((b, m) => b + m.v.length, 0), 0), out = new Float64Array(n);
  let k = 0; for (const it of items) for (const m of it.meshes) { out.set(m.v, k); k += m.v.length; }
  return out;
}
// every triangle's three corners in turn, 9 numbers a triangle, for what needs the surface rather than the points
function triangles(items) {
  const n = items.reduce((a, it) => a + it.meshes.reduce((b, m) => b + m.t.length * 3, 0), 0), out = new Float64Array(n);
  let k = 0; for (const it of items) for (const m of it.meshes) for (const i of m.t) for (let j = 0; j < 3; j++) out[k++] = m.v[i * 3 + j];
  return out;
}
// the solid volume in mm3, from the triangles' signed volumes
function volume(items) {
  let s = 0;
  for (const it of items) for (const { v, t } of it.meshes) for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    s += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return Math.abs(s) / 6;
}

// each node's colour in a glTF binary, by name, as #rrggbb in sRGB, as three.js draws it: its own mesh's first
// material, or a group's first part's
function glbColours(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error("not a glTF binary");
  const j = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
  const srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const hex = (f) => "#" + f.slice(0, 3).map((c) => Math.round(Math.min(1, Math.max(0, srgb(c))) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
  const own = (n) => {
    const m = n.mesh !== undefined && j.meshes[n.mesh], pr = m && m.primitives && m.primitives[0], mat = pr && pr.material !== undefined && j.materials[pr.material];
    const f = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor;
    return f ? hex(f) : null;
  };
  const colourOf = (i, depth = 0) => {
    const n = j.nodes[i];
    if (!n || depth > 20) return null;
    return own(n) || (n.children || []).reduce((c, k) => c || colourOf(k, depth + 1), null);
  };
  const out = new Map();
  (j.nodes || []).forEach((n, i) => { if (n.name) { const c = colourOf(i); if (c) out.set(n.name, c); } });
  return out;
}

module.exports = { zip, unzip, crc32, readSTL, read3MF, readPrint, corners, triangles, volume, matrix, IDENT, glbColours };

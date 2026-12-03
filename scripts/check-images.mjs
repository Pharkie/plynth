#!/usr/bin/env node
// Check pictures on parts (viewer.json's "images") before each release: the list, the projection, and, with a browser,
// what plynth shot draws.
//
//     node scripts/check-images.mjs [DIR]    # DIR keeps the made-up model there, to look at with plynth
//
// The model: a plaque 40 wide and 20 tall, its face looking to the Front (-Y), on a block, with a motion that lifts the
// plaque 30 mm. Its picture is four quarters, magenta top left, cyan top right, yellow bottom left and clear bottom
// right, glowing fully so the colours read whatever the lights (none of them is a colour the page's axes use).
// It fails, naming the check, when:
//   1. a picture outside the model's folder, one that is not a PNG or JPEG, one without its plane, a normal of 0, an up
//      along the normal, a size that is not two lengths above 0, a glow outside 0 to 1, or an "images" that is not a
//      list, is not refused with its reason; or an up that leans towards the normal is not squared to it;
//   2. a point on the plane does not land where it should on the picture: the right edge at u 1, the top at v 1, as
//      seen from in front, so a picture is never mirrored or upside down;
//   3. on a box with shared corners and no normals, the front's corners do not take the picture or the back's do; or a
//      part does not take its group's picture where it has none of its own;
//   4. with a browser: from the Front, the three colours are not where the picture puts them, or the part's own colour
//      does not show through the clear quarter;
//   5. from the Right, where only the plaque's side shows, any of the picture shows: a side takes the part's own colour;
//   6. lifted by its motion (--pose), or exploded, the picture does not go with the plaque;
//   7. glow 1 does not draw the picture brighter than glow 0;
//   8. plynth shot does not say which pictures it could not put on: one outside the folder, one whose file is missing,
//      and one naming a part there is not.
// Plain Node, no dependencies.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as IM from "../viewer/images.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const plynth = path.join(root, "bin", "plynth");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };
const near = (a, b, e = 1e-6) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < e);

// ---------- 1: the list ----------
const plane = { at: [0, 0, 0], normal: [0, -1, 0], up: [0, 0, 1], size: [40, 20] };
const { list, refused } = IM.imageList({ images: [
  { part: "plaque", file: "face.png", ...plane },
  { part: "dial", file: "art/dial.JPG", ...plane, up: [0, -1, 1], glow: 0.3 },
  { part: "a", file: "../out.png", ...plane }, { part: "a", file: "/etc/x.png", ...plane }, { part: "a", file: "C:\\x.png", ...plane },
  { part: "a", file: "x.svg", ...plane }, { part: "a", file: "x.png", size: [1, 1] }, { file: "x.png", ...plane },
  { part: "a", file: "zero.png", ...plane, normal: [0, 0, 0] }, { part: "a", file: "along.png", ...plane, up: [0, 2, 0] },
  { part: "a", file: "flat.png", ...plane, size: [10, 0] }, { part: "a", file: "bright.png", ...plane, glow: 2 },
] });
check(list.length === 2 && list[0].part === "plaque" && list[1].file === "art/dial.JPG", `1: two pictures kept, not ${JSON.stringify(list.map((x) => x.file))}`);
check(list[1] && near(list[1].up, [0, 0, 1]) && list[1].glow === 0.3, "1: an up leaning towards the normal is not squared to it, or the glow is lost");
check(list[0] && list[0].glow === 0, "1: no glow is not 0");
check(refused.length === 10, `1: ten refused, not ${refused.length}: ${refused.join("; ")}`);
for (const [f, why] of [["../out.png", "in the model's folder"], ["/etc/x.png", "in the model's folder"], ["C:\\x.png", "in the model's folder"],
  ["x.svg", "a PNG or JPEG"], ["x.png", "each [x, y, z]"], ["x.png", "an image is {"], ["zero.png", "must not be 0"],
  ["along.png", "must not point along it"], ["flat.png", "[width, height]"], ["bright.png", "from 0 to 1"]])
  check(refused.some((r) => r.startsWith(f) && r.includes(why)), `1: ${f} refused, saying "${why}"`);
check(IM.imageList({ images: { file: "a.png" } }).refused.some((r) => r.includes("is a list")), '1: an "images" that is not a list is refused');
check(IM.imageList({}).list.length === 0 && IM.imageList({}).refused.length === 0, "1: no images is no list and nothing refused");

// ---------- 2: where a point lands. From the Front (-Y), with Z up, the viewer's right is +X ----------
const face = list[0];
check(near(IM.imageUV(face, [20, -2, 10]), [1, 1]) && near(IM.imageUV(face, [-20, 0, -10]), [0, 0]) && near(IM.imageUV(face, [0, 5, 0]), [0.5, 0.5]),
  "2: the plaque's top right corner is not at u 1, v 1, its bottom left at 0, 0, or its middle at the middle");
const tilted = IM.imageList({ images: [{ part: "p", file: "p.png", at: [10, 10, 10], normal: [0, 0, 1], up: [-1, 0, 0], size: [4, 2] }] }).list[0];
check(near(IM.imageUV(tilted, [10, 12, 10]), [1, 0.5]) && near(IM.imageUV(tilted, [9, 10, 10]), [0.5, 1]),
  "2: a picture looking up, its top towards -X, does not have its right at +Y");

// ---------- 3: which corners take it ----------
const corners = [];
for (let i = 0; i < 8; i++) corners.push(i & 1 ? 20 : -20, i & 2 ? 2 : -2, i & 4 ? 10 : -10);
const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const idx = quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
const { on } = IM.project(face, corners, null, idx);
const front = [0, 1, 4, 5];                     // y = -2
check([...on].every((v, i) => v === (front.includes(i) ? 1 : 0)), `3: the front's four corners alone take it, not ${[...on]}`);
const nor = [], k = 1 / Math.sqrt(3);          // smooth normals, each corner's pointing out along its diagonal
for (let i = 0; i < 8; i++) nor.push(i & 1 ? k : -k, i & 2 ? k : -k, i & 4 ? k : -k);
check([...IM.project(face, corners, nor, idx).on].every((v, i) => v === (front.includes(i) ? 1 : 0)), "3: by its normals, the front's corners alone take it");
check(IM.imageFor(list, ["plaque_screw", "plaque"]) === face && IM.imageFor(list, ["base"]) === null, "3: a part does not take its group's picture");

// ---------- the model and its picture ----------
const box = ([x0, x1], [y0, y1], [z0, z1]) => {
  const v = [];
  for (let i = 0; i < 8; i++) v.push([i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  return { pos: v.flatMap(([x, y, z]) => [x / 1000, z / 1000, -y / 1000]), idx };
};
function glb(parts) {                           // [{name, box}] to a GLB, under one group, as check-joints writes them
  let bin = Buffer.alloc(0); const views = [], accs = [], meshes = [], nodes = [], mats = [];
  parts.forEach((p, i) => {
    const pos = Buffer.from(new Float32Array(p.box.pos).buffer), ix = Buffer.from(new Uint16Array(p.box.idx).buffer);
    views.push({ buffer: 0, byteOffset: bin.length, byteLength: pos.length }); bin = Buffer.concat([bin, pos]);
    views.push({ buffer: 0, byteOffset: bin.length, byteLength: ix.length }); bin = Buffer.concat([bin, ix]);
    const c = (k) => p.box.pos.filter((_, j) => j % 3 === k);
    accs.push({ bufferView: i * 2, componentType: 5126, count: 8, type: "VEC3", min: [0, 1, 2].map((k) => Math.min(...c(k))), max: [0, 1, 2].map((k) => Math.max(...c(k))) });
    accs.push({ bufferView: i * 2 + 1, componentType: 5123, count: 36, type: "SCALAR" });
    mats.push({ pbrMetallicRoughness: { baseColorFactor: [0.55, 0.55, 0.55, 1], metallicFactor: 0 } });
    meshes.push({ primitives: [{ attributes: { POSITION: i * 2 }, indices: i * 2 + 1, material: i }] });
    nodes.push({ name: p.name, mesh: i });
  });
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [nodes.length] }], nodes: [...nodes, { name: "model", children: nodes.map((_, i) => i) }], meshes, materials: mats,
    accessors: accs, bufferViews: views, buffers: [{ byteLength: bin.length }] }));
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
  const J = pad(json, 0x20), B = pad(bin, 0), h = Buffer.alloc(12), c = Buffer.alloc(8), hj = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + J.length + 8 + B.length, 8);
  hj.writeUInt32LE(J.length, 0); hj.writeUInt32LE(0x4e4f534a, 4);
  c.writeUInt32LE(B.length, 0); c.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, hj, J, c, B]);
}
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, colour) {                    // an RGBA PNG, colour(x, y) -> [r, g, b, a], y down from the top
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(colour(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t, "latin1"), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const QUARTERS = (x, y) => (y < 16 ? (x < 32 ? [255, 0, 255, 255] : [0, 255, 255, 255]) : x < 32 ? [255, 230, 0, 255] : [0, 0, 0, 0]);
const FACE = { part: "plaque", file: "face.png", at: [0, -2, 10], normal: [0, -1, 0], up: [0, 0, 1], size: [40, 20] };
function model(dir, images) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb([
    { name: "plaque", box: box([-20, 20], [-2, 2], [0, 20]) },
    { name: "block", box: box([-30, 30], [-10, 10], [-15, 0]) },
  ]));
  fs.writeFileSync(path.join(dir, "face.png"), png(64, 32, QUARTERS));
  fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({ images: images || [{ ...FACE, glow: 1 }],
  motions: [{ label: "Lift", nodes: ["plaque"], joints: [{ slide: [0, 0, 1], min: 0, max: 30 }] }] }));
}

// ---------- the pictures plynth shot draws ----------
function pixels(file) {                         // as check-drawings reads them: 8 bits, RGB or RGBA, not interlaced
  const buf = fs.readFileSync(file), w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), n = buf[25] === 6 ? 4 : 3;
  const idat = [];
  for (let i = 8; i < buf.length;) { const len = buf.readUInt32BE(i), t = buf.toString("latin1", i + 4, i + 8); if (t === "IDAT") idat.push(buf.subarray(i + 8, i + 8 + len)); i += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(w * h * n), row = w * n;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], src = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let x = 0; x < row; x++) {
      const A = x >= n ? out[y * row + x - n] : 0, B = y ? out[(y - 1) * row + x] : 0, C = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const p = A + B - C, pa = Math.abs(p - A), pb = Math.abs(p - B), pc = Math.abs(p - C);
      out[y * row + x] = (src[x] + [0, A, B, (A + B) >> 1, pa <= pb && pa <= pc ? A : pb <= pc ? B : C][f]) & 255;
    }
  }
  return { w, h, rgb: (x, y) => [...out.subarray((y * w + x) * n, (y * w + x) * n + 3)] };
}
// where each of the three colours is in a picture, leaving out the view cube's corner: the middle of its pixels, how
// many, and how bright on average; and the colour at the clear quarter's middle
const KINDS = {
  magenta: ([r, g, b]) => r > g + 70 && b > g + 70, cyan: ([r, g, b]) => g > r + 70 && b > r + 70,
  yellow: ([r, g, b]) => r > b + 70 && g > b + 70,
};
function quarters(file) {
  const p = pixels(file), acc = Object.fromEntries(Object.keys(KINDS).map((k) => [k, { n: 0, x: 0, y: 0, lum: 0 }]));
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (x > p.w - 170 && y < 170) continue;
    const c = p.rgb(x, y);
    for (const [k, is] of Object.entries(KINDS)) if (is(c)) { const a = acc[k]; a.n++; a.x += x; a.y += y; a.lum += c[0] + c[1] + c[2]; }
  }
  for (const a of Object.values(acc)) if (a.n) { a.x /= a.n; a.y /= a.n; a.lum /= a.n; }
  if (acc.cyan.n && acc.yellow.n) acc.clear = p.rgb(Math.round(acc.cyan.x), Math.round(acc.yellow.y));
  return acc;
}
const laidOut = (q) => Object.keys(KINDS).every((k) => q[k].n > 500)
  && q.magenta.x < q.cyan.x - 20 && q.magenta.y < q.yellow.y - 10 && Math.abs(q.magenta.y - q.cyan.y) < 5 && Math.abs(q.magenta.x - q.yellow.x) < 5;
const grey = (c) => c && Math.max(...c) - Math.min(...c) < 25;
const say = (q) => Object.keys(KINDS).map((k) => `${k} ${q[k].n} at ${q[k].x.toFixed(0)},${q[k].y.toFixed(0)}`).join("; ") + (q.clear ? `; clear quarter ${q.clear}` : "");
const shot = (dir, out, ...more) => spawnSync(process.execPath, [plynth, "shot", dir, "--size", "500x400", "--style", "shaded", "--out", out, ...more],
  { encoding: "utf8", timeout: 300000 });

const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), "plynth-images-"));
try {
  model(tmp);
  const first = shot(tmp, path.join(tmp, "front.png"), "--view", "front");
  if (/needs Chrome, Chromium, Edge or Brave/.test(first.stderr)) console.log("check-images: no browser here, so what plynth shot draws is not checked");
  else {
    // 4: from the Front
    check(first.status === 0, `4: plynth shot failed: ${first.stderr.trim()}`);
    check(!/viewer\.json/.test(first.stderr), `4: plynth shot complains about a good picture: ${first.stderr.trim()}`);
    const q = first.status === 0 ? quarters(path.join(tmp, "front.png")) : null;
    check(q && laidOut(q), `4: from the Front, the quarters are not magenta top left, cyan top right, yellow bottom left: ${q && say(q)}`);
    check(q && grey(q.clear), `4: the part's own grey does not show through the picture's clear quarter: ${q && say(q)}`);
    // 5: from the Right, only the plaque's side shows
    const r = shot(tmp, path.join(tmp, "right.png"), "--view", "right");
    const qr = r.status === 0 ? quarters(path.join(tmp, "right.png")) : null;
    check(qr && Object.keys(KINDS).every((k) => qr[k].n < 30), `5: the plaque's side shows the picture: ${qr && say(qr)}`);
    // 6: lifted and exploded, the picture goes with it
    const l = shot(tmp, path.join(tmp, "lifted.png"), "--view", "front", "--pose", "Lift=30");
    const ql = l.status === 0 ? quarters(path.join(tmp, "lifted.png")) : null;
    check(ql && q && laidOut(ql) && ql.magenta.y < q.magenta.y - 10, `6: lifted 30 mm, the picture does not rise with the plaque: ${ql && say(ql)}`);
    const e = shot(tmp, path.join(tmp, "exploded.png"), "--view", "front", "--explode");
    const qe = e.status === 0 ? quarters(path.join(tmp, "exploded.png")) : null;
    check(qe && laidOut(qe), `6: exploded, the picture is not on the plaque as before: ${qe && say(qe)}`);
    // 7: glow
    const dim = path.join(tmp, "dim");
    model(dim, [FACE]);
    const g = shot(dim, path.join(dim, "front.png"), "--view", "front");
    const qg = g.status === 0 ? quarters(path.join(dim, "front.png")) : null;
    check(qg && q && q.magenta.lum > qg.magenta.lum + 20, `7: glow 1 is not brighter than glow 0: magenta ${qg && qg.magenta.lum.toFixed(0)} at 0, ${q && q.magenta.lum.toFixed(0)} at 1`);
    // 8: what plynth shot says it could not do
    const bad = path.join(tmp, "bad");
    model(bad, [FACE,
      { part: "plaque", file: "../face.png", at: [0, 0, 0], normal: [0, -1, 0], up: [0, 0, 1], size: [1, 1] },
      { part: "block", file: "gone.png", at: [0, -10, -5], normal: [0, -1, 0], up: [0, 0, 1], size: [10, 10] },
      { part: "lid", file: "face.png", at: [0, 0, 0], normal: [0, -1, 0], up: [0, 0, 1], size: [10, 10] }]);
    const b = shot(bad, path.join(bad, "front.png"), "--view", "front");
    check(b.status === 0, `8: a picture it cannot put on stops the shot: ${b.stderr.trim()}`);
    for (const [what, re] of [["the one outside the folder", /\.\.\/face\.png: an image must be in the model's folder/], ["the missing file", /gone\.png could not be loaded/],
      ["the part there is not", /no part called "lid"/]]) check(re.test(b.stderr), `8: plynth shot does not name ${what}: ${b.stderr.trim()}`);
  }
} catch (e) {
  fails.push(`could not run: ${e.message.split("\n")[0]}`);
} finally {
  if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
}
if (fails.length) { console.error("check-images failed:\n" + fails.map((f) => "  " + f).join("\n")); process.exit(1); }
console.log("check-images: ok");

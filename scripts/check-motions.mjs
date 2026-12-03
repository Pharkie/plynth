#!/usr/bin/env node
// Check clashes through a motion before each release, on a made-up model, with a headless browser.
//
//     node scripts/check-motions.mjs [DIR]    # DIR keeps the made-up model there, to look at with plynth
//
// The model: a post that stands still, an arm that turns about the origin, a second post the same arm would hit
// but that clash_ok allows, a third that the arm already overlaps where it stands, and a slider that slides into
// a wall, and a part that slides clear and stays there. It fails, naming the check, when:
//   1. the arm does not meet the post, or meets it before the angle where the two first touch, or more than a step
//      and a half (1.5 degrees) after it, worked out here by plain geometry;
//   2. the pair clash_ok allows is not listed as expected, or is counted to check;
//   3. a pair that overlaps where the model stands is listed as a motion contact (it belongs to the standing list);
//   4. a part that moves clear of everything is reported, or the slider's contact does not give a distance in mm;
//   5. the same motions, with the arm turning only as far as 20 degrees, still report the post;
//   6. the check leaves the parts moved: the standing check, run again in the same page after the motions, differs.
// Plain Node, no dependencies, and Chrome, Chromium, Edge or Brave on the machine.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };

// ---------- the model, as a GLB: boxes in the model's Z-up mm, written Y-up and in metres, as glTF has them ----------
const box = ([x0, x1], [y0, y1], [z0, z1]) => {
  const v = [];
  for (let i = 0; i < 8; i++) v.push([i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  const f = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const idx = f.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  return { pos: v.flatMap(([x, y, z]) => [x / 1000, z / 1000, -y / 1000]), idx };
};
function glb(parts) {                           // [{name, box}] to a GLB
  let bin = Buffer.alloc(0); const views = [], accs = [], meshes = [], nodes = [], mats = [];
  parts.forEach((p, i) => {
    const pos = Buffer.from(new Float32Array(p.box.pos).buffer), idx = Buffer.from(new Uint16Array(p.box.idx).buffer);
    views.push({ buffer: 0, byteOffset: bin.length, byteLength: pos.length }); bin = Buffer.concat([bin, pos]);
    views.push({ buffer: 0, byteOffset: bin.length, byteLength: idx.length }); bin = Buffer.concat([bin, idx]);
    const xs = p.box.pos.filter((_, k) => k % 3 === 0), ys = p.box.pos.filter((_, k) => k % 3 === 1), zs = p.box.pos.filter((_, k) => k % 3 === 2);
    accs.push({ bufferView: i * 2, componentType: 5126, count: 8, type: "VEC3", min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] });
    accs.push({ bufferView: i * 2 + 1, componentType: 5123, count: 36, type: "SCALAR" });
    mats.push({ pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.7, 1] } });
    meshes.push({ primitives: [{ attributes: { POSITION: i * 2 }, indices: i * 2 + 1, material: i }] });
    nodes.push({ name: p.name, mesh: i });
  });
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [nodes.length] }], nodes: [...nodes, { name: "model", children: nodes.map((_, i) => i) }], meshes, materials: mats,
    accessors: accs, bufferViews: views, buffers: [{ byteLength: bin.length }] }));
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
  const J = pad(json, 0x20), B = pad(bin, 0), h = Buffer.alloc(12), c = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + J.length + 8 + B.length, 8);
  const hj = Buffer.alloc(8); hj.writeUInt32LE(J.length, 0); hj.writeUInt32LE(0x4e4f534a, 4);
  c.writeUInt32LE(B.length, 0); c.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, hj, J, c, B]);
}
// the arm lies along +x from 1 to 11, 2 thick, 2 high, and turns about z through the origin; the post stands at x 5 to 7,
// from y 4; the allowed post the same on the other side (y -6 to -4), the arm turning -angle meets it as well
const ARM = { x: [1, 11], y: [-1, 1] }, POST = { x: [5, 7], y: [4, 6] };
function model(dir, { sweep = 70 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const parts = [
    { name: "arm", box: box(ARM.x, ARM.y, [0, 2]) },
    { name: "post", box: box(POST.x, POST.y, [0, 2]) },
    { name: "free_post", box: box(POST.x, [-6, -4], [0, 2]) },
    { name: "rest_post", box: box([9, 10], [-0.5, 0.5], [0.5, 1.5]) },             // the arm already overlaps it where it stands
    { name: "slider", box: box([21, 23], [0, 4], [-1, 3]) },
    { name: "wall", box: box([20, 24], [-10, -2], [0, 2]) },                   // the slider, sliding in -y, meets it at y 0 to -2
    { name: "clear", box: box([40, 44], [0, 4], [0, 2]) },
    { name: "far", box: box([60, 64], [0, 4], [0, 2]) },
  ];
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb(parts));
  fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({
    title: "Motions check", frame: "box",
    clash_ok: [["^arm$", "^free_post$"]],
    motions: [
      { label: "Arm", nodes: ["arm"], joints: [{ turn: [0, 0, 1], at: [0, 0, 0] }], frames: [[0, 0], [800, sweep], [1600, 0], [2400, -sweep], [3200, 0]] },
      { label: "Slider", nodes: ["slider"], joints: [{ slide: [0, -1, 0] }], frames: [[0, 0], [500, 6], [1000, 0]] },
      { label: "Clear", nodes: ["clear"], joints: [{ slide: [0, 0, 1] }], frames: [[0, 0], [500, 6]] },
    ],
  }));
}
const run = (dir, ...more) => JSON.parse(execFileSync(process.execPath, [path.join(root, "bin", "plynth"), "clashes", dir, "--json", ...more], { encoding: "utf8", timeout: 300000 }));

// the first angle at which the arm, turned that far, touches the post: by separating axes, in 0.01 degree steps, on two
// rectangles seen from above (the parts have the same height). The page counts a contact from the tolerance, so it
// reports at or just after this angle, never before it
function firstAngle() {
  const corners = (a) => [[ARM.x[0], ARM.y[0]], [ARM.x[1], ARM.y[0]], [ARM.x[1], ARM.y[1]], [ARM.x[0], ARM.y[1]]]
    .map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  const P = [[POST.x[0], POST.y[0]], [POST.x[1], POST.y[0]], [POST.x[1], POST.y[1]], [POST.x[0], POST.y[1]]];
  const depth = (A, B) => {                     // the least overlap along the axes of the two rectangles' sides, or 0 apart
    let least = Infinity;
    for (const S of [A, B]) for (let i = 0; i < 4; i++) {
      const [x0, y0] = S[i], [x1, y1] = S[(i + 1) % 4], l = Math.hypot(x1 - x0, y1 - y0), n = [-(y1 - y0) / l, (x1 - x0) / l];
      const pa = A.map(([x, y]) => x * n[0] + y * n[1]), pb = B.map(([x, y]) => x * n[0] + y * n[1]);
      const o = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
      if (o <= 0) return 0; least = Math.min(least, o);
    }
    return least;
  };
  for (let d = 0; d <= 70; d += 0.01) if (depth(corners((d * Math.PI) / 180), P) > 1e-9) return d;
  return null;
}

const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), "plynth-motions-"));
try {
  model(tmp);
  const standing = run(tmp), r = run(tmp, "--motions"), mo = r.motions;
  check(!!mo, "--motions gives no motions list");
  const find = (a, b, motion) => (mo ? mo.contacts : []).find((c) => c.a === a && c.b === b && (!motion || c.motion === motion));
  const want = firstAngle(), hit = find("arm", "post", "Arm") || find("post", "arm", "Arm");
  check(want !== null, "this check's own geometry never meets");
  check(!!hit, "1: the arm turning into the post is not reported");
  if (hit && want !== null) check(hit.values[0] >= want - 1e-6 && hit.values[0] <= want + 1.5, `1: the contact is at ${hit.values[0]} degrees, the geometry's first touch is at ${want.toFixed(2)}, outside that window`);
  if (hit) check(hit.status === "to check", "1: the arm and the post are not to check");
  const free = find("arm", "free_post", "Arm") || find("free_post", "arm", "Arm");
  check(!!free && free.status === "expected" && mo.to_check === 1 + (find("slider", "wall") || find("wall", "slider") ? 1 : 0), "2: the pair clash_ok allows is not listed as expected, or is counted");
  check(!(mo ? mo.contacts : []).some((c) => [c.a, c.b].includes("rest_post")), "3: a pair that overlaps where the model stands is listed as a motion contact");
  check(standing.pairs.some((p) => [p.a, p.b].includes("rest_post")) && !standing.motions, "3: the standing list does not hold the pair that overlaps standing, or has motions without --motions");
  const slide = find("slider", "wall", "Slider") || find("wall", "slider", "Slider");
  check(!!slide && /mm$/.test(slide.at), "4: the slider's contact is missing, or has no distance in mm");
  check(!(mo ? mo.contacts : []).some((c) => c.motion === "Clear" || [c.a, c.b].includes("far")), "4: a part that moves clear of everything is reported");
  check(mo && mo.parts_back === true, "6: the standing check, run again after the motions were stepped, does not find what it did before: the parts were left moved");
  // 5: the arm turning only 20 degrees never reaches the post
  const short = path.join(tmp, "short"); model(short, { sweep: 20 });
  const rs = run(short, "--motions");
  check(!rs.motions.contacts.some((c) => [c.a, c.b].includes("post")), "5: the arm turning 20 degrees still meets the post");
} catch (e) {
  fails.push(`could not run: ${e.message.split("\n")[0]}`);
} finally {
  if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
}
if (fails.length) { console.error("check-motions failed:\n" + fails.map((f) => "  " + f).join("\n")); process.exit(1); }
console.log("check-motions: ok");

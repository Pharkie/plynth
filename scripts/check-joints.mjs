#!/usr/bin/env node
// Check joint limits, posing by hand and the sweep through limits, before each release, on a made-up model, with a
// headless browser.
//
//     node scripts/check-joints.mjs [DIR]    # DIR keeps the made-up model there, to look at with plynth
//
// The model: a door that turns about the origin, with limits of -15 to 60 degrees that go further than its Play frames
// (0 to 20); a post it meets only past 20 degrees, a second post it would meet only past -15, and a third it meets
// before -15; a key that slides down, limited to 3 mm, Play pressing it 1 mm, over a floor it meets at 1.55 mm; a short
// key limited to 1 mm over a floor it would meet at 1.55; a knob of two joints, a turn with no limits and a press
// limited to 0.5 mm, over a pad it meets at 0.35; and a flap with limits and no frames at all, over a stop. It fails,
// naming the check, when:
//   1. the door meets the post nowhere, or before the angle where they first touch, or more than a step and a half
//      (1.5 degrees: a step, and the 0.05 mm the overlap must pass) after it, worked out here by plain geometry, or
//      the contact is not named as found through the door's limits;
//   2. a sweep goes past a limit: the post past -15, or the short key's floor, is reported;
//   3. the min side is not swept: the post the door meets before -15 is missing, or not within 1.5 degrees of the
//      geometry;
//   4. the key's floor is missing, or not within a step and the 0.05 mm overlap (0.3 mm) past 1.55 mm down;
//   5. the knob's press, the second joint of its motion, does not find the pad, or is not named Press;
//   6. a motion with limits and no frames is not swept;
//   7. plynth clashes does not list each joint with its limits, or one without limits as null;
//   8. --pose: the door posed past the post does not clash with it, MOTION:JOINT=V does not pose one joint, a value
//      outside a joint's limits or a motion that does not exist is taken, or the list does not say what is posed;
//   9. the parts are not where they were after the sweeps;
//  10. plynth shot --pose draws nothing, or the same picture as without it, or takes a value outside the limits.
// Plain Node, no dependencies, and Chrome, Chromium, Edge or Brave on the machine.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const plynth = path.join(root, "bin", "plynth");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };

// ---------- the model, as a GLB: boxes in the model's Z-up mm, written Y-up and in metres, as glTF has them ----------
// (the same writer as check-motions.mjs)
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
// the door lies along +x from 1 to 11, 2 thick, and turns about z through the origin; seen from above, each post is a
// rectangle, and the parts are all 2 high
const DOOR = { x: [1, 11], y: [-1, 1] };
const POST = { x: [5, 7], y: [4, 6] };          // met turning positive, past Play's 20 degrees
const FAR = { x: [5, 7], y: [-6, -4] };         // met turning negative, but past the -15 limit
const NEAR = { x: [10.5, 12], y: [-3, -2.5] };  // met turning negative, before -15
function model(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const parts = [
    { name: "door", box: box(DOOR.x, DOOR.y, [0, 2]) },
    { name: "post", box: box(POST.x, POST.y, [0, 2]) },
    { name: "far_post", box: box(FAR.x, FAR.y, [0, 2]) },
    { name: "near_post", box: box(NEAR.x, NEAR.y, [0, 2]) },
    { name: "lever", box: box([81, 91], DOOR.y, [0, 2]) },
    { name: "lever_post", box: box([85, 87], POST.y, [0, 2]) },
    { name: "key", box: box([30, 34], [0, 4], [2, 4]) },
    { name: "floor", box: box([28, 36], [-2, 6], [-1, 0.45]) },           // the key's bottom reaches it 1.55 mm down
    { name: "short_key", box: box([40, 44], [0, 4], [2, 4]) },
    { name: "short_floor", box: box([38, 46], [-2, 6], [-1, 0.45]) },
    { name: "knob", box: box([50, 54], [0, 4], [1, 3]) },
    { name: "pad", box: box([49, 55], [-1, 5], [0, 0.65]) },               // the knob's bottom reaches it 0.35 mm down
    { name: "flap", box: box([60, 64], [0, 4], [2, 3]) },
    { name: "stop", box: box([58, 66], [-2, 6], [-1, 0.95]) },             // the flap reaches it 1.05 mm down
  ];
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb(parts));
  fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({
    title: "Joints check", frame: "door",
    motions: [
      { label: "Door", nodes: ["door"], joints: [{ turn: [0, 0, 1], at: [0, 0, 0], min: -15, max: 60 }], frames: [[0, 0], [500, 20], [1000, 0]] },
      { label: "Key", nodes: ["key"],
        followers: [{ node: "lever", turn: [0, 0, 1], at: [80, 0, 0], samples: [[-3, 60], [-1, 40], [0, 0]] }],
        joints: [{ slide: [0, 0, 1], min: -3, max: 0 }], frames: [[0, 0], [300, -1], [600, 0]] },
      { label: "Short key", nodes: ["short_key"], joints: [{ slide: [0, 0, 1], min: -1, max: 0 }], frames: [[0, 0], [300, -1], [600, 0]] },
      { label: "Knob", nodes: ["knob"], joints: [{ turn: [0, 0, 1], at: [52, 2, 0] }, { slide: [0, 0, 1], min: -0.5, max: 0, label: "Press" }],
        frames: [[0, 0, 0], [500, 90, 0], [1000, 0, 0]] },
      { label: "Flap", nodes: ["flap"], joints: [{ slide: [0, 0, 1], min: -2, max: 0 }] },
    ],
  }));
}
const run = (dir, ...more) => JSON.parse(execFileSync(process.execPath, [plynth, "clashes", dir, "--json", ...more], { encoding: "utf8", timeout: 300000 }));
const refused = (...args) => { const r = spawnSync(process.execPath, [plynth, ...args], { encoding: "utf8", timeout: 300000 }); return r.status !== 0 ? r.stderr : null; };

// the first angle, turning by sign (+1 or -1), at which the door touches a rectangle seen from above: by separating
// axes, in 0.01 degree steps. The page counts a contact from the tolerance, so it reports at or just after this
function firstAngle(R, sign, upTo = 90) {
  const corners = (a) => [[DOOR.x[0], DOOR.y[0]], [DOOR.x[1], DOOR.y[0]], [DOOR.x[1], DOOR.y[1]], [DOOR.x[0], DOOR.y[1]]]
    .map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  const P = [[R.x[0], R.y[0]], [R.x[1], R.y[0]], [R.x[1], R.y[1]], [R.x[0], R.y[1]]];
  const depth = (A, B) => {
    let least = Infinity;
    for (const S of [A, B]) for (let i = 0; i < 4; i++) {
      const [x0, y0] = S[i], [x1, y1] = S[(i + 1) % 4], l = Math.hypot(x1 - x0, y1 - y0), n = [-(y1 - y0) / l, (x1 - x0) / l];
      const pa = A.map(([x, y]) => x * n[0] + y * n[1]), pb = B.map(([x, y]) => x * n[0] + y * n[1]);
      const o = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
      if (o <= 0) return 0; least = Math.min(least, o);
    }
    return least;
  };
  for (let d = 0; d <= upTo; d += 0.01) if (depth(corners((sign * d * Math.PI) / 180), P) > 1e-9) return sign * d;
  return null;
}

const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), "plynth-joints-"));
try {
  model(tmp);
  const r = run(tmp, "--motions"), mo = r.motions, all = mo ? mo.contacts : [];
  check(!!mo, "--motions gives no motions list");
  const find = (a, b) => all.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  // 1: the door into the post, only through its limits, since Play turns it 20 degrees
  const want = firstAngle(POST, 1), hit = find("door", "post");
  check(want !== null && want > 20 && want < 60, `this check's own geometry is wrong: the post is met at ${want}`);
  check(!!hit, "1: the door turning into the post, through its limits, is not reported");
  if (hit) {
    check(hit.values[0] >= want - 1e-6 && hit.values[0] <= want + 1.5, `1: the door meets the post at ${hit.values[0]} degrees, the geometry's first touch is at ${want.toFixed(2)}`);
    check(hit.joint === "Turn" && JSON.stringify(hit.limits) === "[-15,60]", `1: the contact is not named as the door's Turn through its limits -15 to 60 (${hit.joint}, ${JSON.stringify(hit.limits)})`);
  }
  // 2: nothing past a limit
  const far = firstAngle(FAR, -1);
  check(far !== null && far < -15, `this check's own geometry is wrong: the far post is met at ${far}`);
  check(!find("door", "far_post"), "2: the door is reported meeting the far post, which it reaches only past its -15 limit");
  check(!find("short_key", "short_floor"), "2: the short key is reported meeting its floor, 1.55 mm down, past its 1 mm limit");
  // 3: the min side
  const near = firstAngle(NEAR, -1), nh = find("door", "near_post");
  check(near !== null && near > -15, `this check's own geometry is wrong: the near post is met at ${near}`);
  check(!!nh, "3: the door turning negative, within its -15 limit, does not meet the near post");
  if (nh) check(nh.values[0] <= near + 1e-6 && nh.values[0] >= near - 1.5, `3: the door meets the near post at ${nh.values[0]}, the geometry's first touch is at ${near.toFixed(2)}`);
  // 4: a slide through its limits
  const kh = find("key", "floor");
  check(!!kh && kh.joint, "4: the key pressed 1.55 mm, within its 3 mm limit and past Play's 1 mm, does not meet its floor");
  if (kh) check(kh.values[0] <= -1.55 + 1e-6 && kh.values[0] >= -1.85 - 1e-6 && /mm$/.test(kh.at), `4: the key meets its floor at ${kh.at}, not within a step of -1.55 mm`);
  // 5: the second joint of two
  const ph = find("knob", "pad");
  check(!!ph && ph.joint === "Press", "5: the knob's Press, the second of its joints, does not meet the pad, or is not named Press");
  if (ph) check(ph.values[1] <= -0.35 + 1e-6 && ph.values[1] >= -0.65 - 1e-6 && ph.values[0] === 0, `5: the knob meets the pad at ${ph.values}, not pressed 0.35 to 0.65 mm and unturned`);
  // 6: a motion with limits and no frames
  check(!!find("flap", "stop"), "6: the flap, a joint with limits and no frames, is not swept");
  // 7: the joints and their limits
  const js = r.joints || [], j = (m, n) => js.find((x) => x.motion === m && x.joint === n);
  check(js.length === 6, `7: plynth clashes lists ${js.length} joints, not the model's 6`);
  check(j("Door", "Turn") && JSON.stringify(j("Door", "Turn").limits) === "[-15,60]" && j("Knob", "Turn") && j("Knob", "Turn").limits === null
    && j("Knob", "Press") && j("Knob", "Press").kind === "slide" && j("Key", "Slide") && j("Key", "Slide").unit === "mm",
    "7: the joints are not listed with their limits, their kinds and their units, or the knob's Turn has limits");
  // 9
  check(mo && mo.parts_back === true, "9: a part is not where it was after the sweeps");
  // 8: --pose
  const past = Math.ceil(want + 8), pd = run(tmp, "--pose", `Door=${past}`), pair = (x, a, b) => x.pairs.some((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
  check(pair(pd, "door", "post"), `8: the door posed at ${past} degrees does not clash with the post`);
  check(!pair(run(tmp), "door", "post"), "8: the door clashes with the post where the build puts it");
  check(pd.posed && pd.posed.length === 1 && pd.posed[0].motion === "Door" && pd.posed[0].value === past, "8: the list does not say the door is posed");
  // At -1 mm the lever turns 40 degrees, passing the same post as the door.
  const lever = find("lever", "lever_post");
  check(lever && Math.abs(-40 * lever.values[0] - want) <= 1.5, "a linked turn missed its post during Play");
  check(pair(run(tmp, "--pose", "Key=-1"), "lever", "lever_post"), "a posed key does not turn its lever");
  const pp = run(tmp, "--pose", "Knob:Press=-0.5");
  check(pair(pp, "knob", "pad") && pp.posed && pp.posed.length === 1 && pp.posed[0].joint === "Press", "8: Knob:Press=-0.5 does not press the knob into the pad");
  const out = refused("clashes", tmp, "--pose", "Door=70");
  check(out && /outside/.test(out), "8: --pose takes the door at 70 degrees, past its 60 limit");
  check(/no motion called/.test(refused("clashes", tmp, "--pose", "Window=10") || ""), "8: --pose takes a motion that does not exist");
  // 10: shot --pose
  const a = path.join(tmp, "plain.png"), b = path.join(tmp, "posed.png");
  execFileSync(process.execPath, [plynth, "shot", tmp, "--view", "top", "--size", "400x300", "--out", a], { timeout: 300000 });
  execFileSync(process.execPath, [plynth, "shot", tmp, "--view", "top", "--size", "400x300", "--out", b, "--pose", `Door=${past}`], { timeout: 300000 });
  check(fs.existsSync(b) && fs.statSync(b).size > 1000 && !fs.readFileSync(a).equals(fs.readFileSync(b)), "10: shot --pose draws nothing, or the same as without it");
  check(/outside/.test(refused("shot", tmp, "--out", path.join(tmp, "no.png"), "--pose", "Key=-4") || ""), "10: shot --pose takes the key 4 mm down, past its 3 mm limit");
} catch (e) {
  fails.push(`could not run: ${e.message.split("\n")[0]}`);
} finally {
  if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
}
if (fails.length) { console.error("check-joints failed:\n" + fails.map((f) => "  " + f).join("\n")); process.exit(1); }
console.log("check-joints: ok");

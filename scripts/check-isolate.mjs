#!/usr/bin/env node
// Check Isolate's states before each release, on a made-up model, by driving the page in a headless browser.
//
//     node scripts/check-isolate.mjs [DIR]    # DIR keeps the made-up model there, and a picture of Isolate armed
//
// Isolate works in either order: a part picked first is isolated at once; pressed with nothing picked, it waits
// for a pick. Turning it off lets go of the pick, so the next press waits again. The model: a pod in the middle,
// a part either side, a peg that overlaps the right one (a clash), and the left one as a print. It fails, naming
// the check, when:
//   1. pressing Isolate, picking the pod in the model, turning Isolate off and pressing it again isolates the pod
//      again, instead of waiting for a pick with every part showing;
//   2. a part picked with Isolate off is not isolated at once when Isolate is pressed, or the pick outlasts it;
//   3. the pick panel's × ends Isolate, or Isolate turned off after it does not wait at the next press;
//   4. showing a part from the tree's eye ends Isolate and leaves its pick;
//   5. undo ends Isolate and leaves its pick, or puts Isolate's button up and leaves it waiting;
//   6. Esc does not cancel an Isolate waiting for a pick;
//   7. an isolated clash pair, turned off from its row or by closing the Clashes panel, leaves a pick, or leaves
//      Isolate waiting with its button up;
//   8. opening a print leaves Isolate waiting for a pick;
//   9. the page logs an error or a warning.
// Plain Node 22 or later (its WebSocket speaks to the browser), no dependencies, and Chrome, Chromium, Edge or Brave.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { open, until, sleep } from "./drive-page.mjs";

const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); return ok; };

// ---------- the model, as a GLB: boxes in the model's Z-up mm, written Y-up and in metres, as glTF has them ----------
// each face its own primitive with its normal, as a build's GLB has them, so a click in the model picks a face
const FACES = [[[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]]];   // corners counter-clockwise from outside, then the normal
const box = (x, y, z) => FACES.map((f) => ({ pts: f.slice(0, 4).map(([i, j, k]) => [x[i], y[j], z[k]]), n: f[4] }));
const yUp = ([x, y, z], s = 1) => [x * s, z * s, -y * s];
function glb(parts) {                           // [{name, box}] to a GLB
  let bin = Buffer.alloc(0); const views = [], accs = [], meshes = [], nodes = [];
  const add = (arr, Type, target) => {
    const b = Buffer.from(new Type(arr).buffer);
    views.push({ buffer: 0, byteOffset: bin.length, byteLength: b.length, target }); bin = Buffer.concat([bin, b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
    return views.length - 1;
  };
  parts.forEach((p) => {
    const prims = p.box.map((f) => {
      const pos = f.pts.flatMap((q) => yUp(q, 1 / 1000)), nor = [0, 1, 2, 3].flatMap(() => yUp(f.n));
      const axis = (k) => pos.filter((_, i) => i % 3 === k);
      accs.push({ bufferView: add(pos, Float32Array, 34962), componentType: 5126, count: 4, type: "VEC3", min: [0, 1, 2].map((k) => Math.min(...axis(k))), max: [0, 1, 2].map((k) => Math.max(...axis(k))) });
      accs.push({ bufferView: add(nor, Float32Array, 34962), componentType: 5126, count: 4, type: "VEC3" });
      accs.push({ bufferView: add([0, 1, 2, 0, 2, 3], Uint16Array, 34963), componentType: 5123, count: 6, type: "SCALAR" });
      return { attributes: { POSITION: accs.length - 3, NORMAL: accs.length - 2 }, indices: accs.length - 1, material: 0 };
    });
    meshes.push({ primitives: prims }); nodes.push({ name: p.name, mesh: meshes.length - 1 });
  });
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [nodes.length] }], nodes: [...nodes, { name: "model", children: nodes.map((_, i) => i) }], meshes,
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.7, 1] } }], accessors: accs, bufferViews: views, buffers: [{ byteLength: bin.length }] }));
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
  const J = pad(json, 0x20), B = pad(bin, 0), h = Buffer.alloc(12), c = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + J.length + 8 + B.length, 8);
  const hj = Buffer.alloc(8); hj.writeUInt32LE(J.length, 0); hj.writeUInt32LE(0x4e4f534a, 4);
  c.writeUInt32LE(B.length, 0); c.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, hj, J, c, B]);
}
function stl(faces) {                           // a box as an ASCII STL, in mm
  const tri = (f, a, b, c) => ` facet normal ${f.n.join(" ")}\n  outer loop\n` + [a, b, c].map((i) => `   vertex ${f.pts[i].join(" ")}\n`).join("") + "  endloop\n endfacet\n";
  return "solid box\n" + faces.map((f) => tri(f, 0, 1, 2) + tri(f, 0, 2, 3)).join("") + "endsolid box\n";
}
// the pod is in the middle, so the middle of the view, which looks at the middle of what shows, is on it
function model(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const left = box([-40, -30], [-5, 5], [-5, 5]);
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb([
    { name: "pod", box: box([-10, 10], [-10, 10], [-10, 10]) },
    { name: "left", box: left },
    { name: "right", box: box([30, 40], [-5, 5], [-5, 5]) },
    { name: "peg", box: box([38, 44], [-1, 1], [-1, 1]) },                 // 2 mm into the right one: a clash
  ]));
  fs.writeFileSync(path.join(dir, "left.stl"), stl(left));
  fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({ title: "Isolate check", prints: [{ name: "left", file: "left.stl" }] }));
}

// in the page: what Isolate and the tree show, read off the page as a person sees it
const STATE = `(() => {
  const b = document.getElementById("t-isolate"), tag = document.getElementById("tag"), rows = __t.rows();
  return { pressed: b.getAttribute("aria-pressed") === "true", disabled: b.disabled, rows,
    off: rows.filter((r) => r.off).map((r) => r.name), picked: rows.filter((r) => r.picked).map((r) => r.name),
    readout: !document.getElementById("readout").hidden, tag: tag.hidden ? "" : tag.textContent };
})()`;

// ---------- the checks ----------
const ARMED = "Now pick the part to isolate";
const armed = (s) => s.pressed && s.tag === ARMED && !s.off.length && !s.picked.length;
const isolatedOn = (s, name) => s.pressed && s.off.length > 0 && !s.off.includes(name);
const say = (s) => `button ${s.pressed ? "down" : "up"}, hidden [${s.off.join(", ")}], picked [${s.picked.join(", ")}]${s.tag ? `, note "${s.tag}"` : ""}`;

const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), "plynth-isolate-"));
let p = null;
try {
  model(tmp);
  p = await open(tmp);
  const { ev } = p, state = () => ev(STATE), settle = () => sleep(450);                     // past the 380 ms turn of the view
  const reset = () => p.load();                                         // a fresh page for each check: none leans on the last
  const isolate = () => ev(`document.getElementById("t-isolate").click()`);
  const quiet = () => ev(`document.getElementById("tag").hidden = true`);  // the last note gone, so the next one is new

  // 1. Adam's sequence: Isolate, pick the pod in the model, Isolate off, Isolate again
  await isolate();
  let s = await state();
  check(armed(s), `1: Isolate pressed with nothing picked does not wait for a pick (${say(s)})`);
  const [mx, my] = await ev("__t.canvasMiddle()");
  await p.clickAt(mx, my); await settle();
  s = await state();
  check(isolatedOn(s, "Pod") && s.picked.includes("Pod"), `1: picking the pod in the model while Isolate waits does not isolate it (${say(s)})`);
  await isolate();
  s = await state();
  check(!s.pressed && !s.off.length, `1: Isolate pressed again does not bring every part back (${say(s)})`);
  check(!s.picked.length && !s.readout, `1: turning Isolate off leaves the pod picked (${say(s)})`);
  await quiet();
  await isolate();
  s = await state();
  check(armed(s), `1: Isolate pressed after turning it off isolates again instead of waiting for a new pick (${say(s)})`);
  if (keep) await p.shot(path.join(tmp, "isolate-armed.png"));
  await reset();

  // 2. pick first, then Isolate: isolated at once; off lets go of the pick, and the next press waits
  await ev(`__t.pick("Left")`);
  s = await state();
  check(!s.pressed && !s.off.length && s.picked.includes("Left"), `2: picking Left with Isolate off does more than pick it (${say(s)})`);
  await isolate(); await settle();
  s = await state();
  check(isolatedOn(s, "Left") && s.tag !== ARMED, `2: Isolate pressed with Left picked does not isolate it at once (${say(s)})`);
  await isolate();
  s = await state();
  check(!s.pressed && !s.off.length && !s.picked.length, `2: Isolate off after pick-then-Isolate leaves a pick or a part hidden (${say(s)})`);
  await isolate();
  s = await state();
  check(armed(s), `2: the press after that does not wait for a new pick (${say(s)})`);
  await reset();

  // 3. the pick panel's × lets go of the pick and leaves Isolate on; Isolate off, then on, waits
  await isolate(); await ev(`__t.pick("Pod")`); await settle();
  await ev(`document.querySelector("#readout button.x").click()`);
  s = await state();
  check(isolatedOn(s, "Pod") && !s.picked.length && !s.readout, `3: the pick panel's × does not let go of the pick, or ends Isolate (${say(s)})`);
  await isolate(); await quiet(); await isolate();
  s = await state();
  check(armed(s), `3: Isolate off and on after the × does not wait for a pick (${say(s)})`);
  await reset();

  // 4. the tree's eye ends Isolate: its pick goes with it
  await isolate(); await ev(`__t.pick("Pod")`); await settle();
  s = await state();
  check(isolatedOn(s, "Pod"), `4: picking the pod in the tree while Isolate waits does not isolate it (${say(s)})`);
  await ev(`__t.eye("Right")`);
  s = await state();
  check(!s.pressed && !s.picked.length, `4: the eye ends Isolate and leaves its pick (${say(s)})`);
  await quiet(); await isolate();
  s = await state();
  check(s.pressed && s.tag === ARMED && !s.picked.length, `4: Isolate after the eye does not wait for a new pick (${say(s)})`);
  await reset();

  // 5. undo ends Isolate: its pick goes with it; undo while Isolate waits stops the wait as it puts the button up
  await isolate(); await ev(`__t.pick("Pod")`); await settle();
  await ev(`document.getElementById("b-undo").click()`);
  s = await state();
  check(!s.pressed && !s.picked.length, `5: undo ends Isolate and leaves its pick (${say(s)})`);
  await quiet(); await isolate();
  s = await state();
  check(s.pressed && s.tag === ARMED && !s.picked.length, `5: Isolate after undo does not wait for a new pick (${say(s)})`);
  await ev(`document.getElementById("b-undo").click()`);
  s = await state();
  check(!s.pressed, `5: undo while Isolate waits leaves its button down (${say(s)})`);
  await ev(`__t.pick("Left")`); await settle();
  s = await state();
  check(!s.pressed && !s.off.includes("Pod"), `5: after undo puts Isolate's button up, a pick still isolates (${say(s)})`);
  await reset();

  // 6. Esc cancels an Isolate waiting for a pick, as it cancels Section's Face; a pick after it is only a pick,
  // and Isolate then isolates that pick at once
  await isolate();
  await p.key("Escape", "Escape", 27);
  s = await state();
  check(!s.pressed, `6: Esc does not cancel Isolate waiting for a pick (${say(s)})`);
  await ev(`__t.pick("Left")`); await settle();
  s = await state();
  check(!s.pressed && !s.off.length && s.picked.includes("Left"), `6: a pick after Esc still isolates (${say(s)})`);
  await isolate(); await settle();
  s = await state();
  check(isolatedOn(s, "Left"), `6: Isolate does not isolate the part picked after Esc (${say(s)})`);
  await reset();

  // 7. a clash pair isolated from the Clashes panel: from Isolate waiting, then from a pick
  const pair = `document.querySelector("#clashPanel .list button.pair")`;
  const clashes = async () => { await ev(`document.getElementById("o-clash").click()`); await until("the clash list", () => ev(`!!${pair}`)); };
  await clashes();
  await isolate();
  await ev(`${pair}.click()`); await settle();
  s = await state();
  check(s.pressed && s.off.includes("Pod") && !s.off.includes("Right") && !s.off.includes("Peg"), `7: the clash row does not isolate its pair (${say(s)})`);
  await ev(`${pair}.click()`); await settle();
  s = await state();
  check(!s.pressed && !s.off.length, `7: the clash row again does not end the pair's Isolate (${say(s)})`);
  await ev(`__t.pick("Pod")`); await settle();
  s = await state();
  check(!s.pressed && !s.off.length, `7: after the pair, Isolate's button is up but it still waits: a pick isolates (${say(s)})`);
  await reset();
  await clashes();
  await ev(`__t.pick("Left")`);
  await ev(`${pair}.click()`); await settle();
  await ev(`document.querySelector("#clashPanel button.x").click()`); await settle();
  s = await state();
  check(!s.pressed && !s.off.length && !s.picked.length, `7: closing Clashes ends the pair's Isolate and leaves a pick (${say(s)})`);
  await reset();

  // 8. a print: Isolate waiting for a pick stops waiting, since a print has no assembly to pick from (b0b2a33)
  await isolate();
  await ev(`document.getElementById("t-plates").click()`);
  const plate = `[...document.querySelectorAll("#platePanel button")].find((b) => /^(Plate|Print test) 1\\b/.test(b.title))`;
  await until("the plates", () => ev(`!!${plate}`));
  await ev(`${plate}.click()`);
  await until("the print", () => ev(`document.getElementById("t-isolate").disabled`));
  s = await state();
  check(!s.pressed, `8: Isolate stays down, waiting, on a print (${say(s)})`);
  await ev(`${plate}.click()`);
  await until("back to the assembly", () => ev(`!document.getElementById("t-isolate").disabled`));
  await ev(`document.getElementById("t-plates").click()`);
  await ev(`__t.pick("Pod")`); await settle();
  s = await state();
  check(!s.pressed && !s.off.length, `8: back from the print, a pick still isolates (${say(s)})`);

  // 9. the console
  check(!p.log.length, `9: the page logged:\n${p.log.map((l) => "      " + l).join("\n")}`);
} catch (e) {
  fails.push(`could not run: ${e.message.split("\n")[0]}`);
} finally {
  if (p) p.stop();
  if (!keep) setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 600);
}
if (fails.length) { console.error("check-isolate failed:\n" + fails.map((f) => "  " + f).join("\n")); process.exitCode = 1; }
else console.log("check-isolate: ok" + (keep ? `; the model and isolate-armed.png are in ${tmp}` : ""));

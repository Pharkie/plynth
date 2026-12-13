// Click two flat faces, then verify the equations and triangle picking independently.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { box, glb, open } from "./drive-page.mjs";

async function checkMath() {
  const CAD = await import("./surfaces.mjs");
  const { BoxGeometry, Matrix4, Mesh } = await import("three");
  const mesh = new Mesh(new BoxGeometry());
  const z = [0, 0, 1], x = [1, 0, 0], point = [0, 0, 0];
  const surface = { type: "cylinder", radius: 1.234, axis: z, point };
  const entries = [
    surface, { ...surface, point: [3, 4, 6] }, { ...surface, point: [3, 4, 6], axis: x },
    { type: "plane", point: [0, 2, 0], normal: [0, 2, 0] },
    { type: "cone", point, axis: [1, 0, 1], half_angle: 15 },
    { type: "sphere", point, radius: 3 }, { ...surface, type: "torus", minor_radius: 0.625 },
  ].map((s, start) => ({ ...s, start, count: 1 }));
  const transform = new Matrix4().makeRotationZ(Math.PI / 2);
  mesh.matrixWorld.copy(transform).multiply(new Matrix4().makeScale(1000, 1000, 1000));
  const rec = {};
  function bind(list) { CAD.bind(rec, [mesh], list, transform); }
  const invalid = [[entries[0], entries[0]], [{ ...entries[0], count: 13 }], [{ ...entries[0], axis: point }]];
  for (const bad of invalid) {
    try { bind(bad); throw Error("invalid range accepted"); }
    catch (e) { if (!e.message.includes("invalid surface")) throw e; }
  }
  bind(entries);
  if (CAD.faceAt(mesh, 3).userData.rec !== rec) throw Error("lost part identity when splitting a primitive");
  const at = n => CAD.describe(CAD.faceAt(mesh, n));
  const pair = (a, b) => Object.fromEntries(CAD.compare(at(a), at(b)));
  const result = [at(0).rows, pair(0, 1), pair(0, 2), pair(0, 3), pair(0, 4), at(4).rows, at(5).rows, at(6).rows, at(7)];
  mesh.matrixWorld.premultiply(new Matrix4().makeTranslation(7, 8, 9));
  result.push(at(1).p.toArray().map(Math.round));
  return result;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-surfaces-"));
const write = (name, data) => fs.writeFileSync(path.join(dir, name), Buffer.isBuffer(data) ? data : JSON.stringify(data));
let page;
try {
  const bytes = glb([{ name: "left", box: box([-18, -2], [0, 6], [0, 20]) },
    { name: "right", box: box([2, 18], [3.002, 6], [0, 20]) }]);
  const plane = y => [{ type: "plane", point: [0, y, 0], normal: [0, -1, 0], start: 4, count: 2, area: 320 }];
  const data = { version: 1, glb_sha256: createHash("sha256").update(bytes).digest("hex"), parts: { left: plane(0), right: plane(3.002) } };
  write("assembly.glb", bytes);
  write("viewer.json", { surfaces: "surfaces.json" });
  write("surfaces.json", data);
  page = await open(dir, { query: "view=front" });
  const rows = () => page.ev('Object.fromEntries([...document.querySelectorAll("#rlist dt")].map(dt => [dt.textContent, dt.nextElementSibling.textContent]))');
  async function first() {
    await page.ev('document.getElementById("t-measure").click()');
    const [mx, my] = await page.ev("__t.canvasMiddle()");
    await page.clickAt(mx - 180, my);
    return [mx, my];
  }
  const [mx, my] = await first();
  assert.deepEqual(await rows(), { "CAD area": "320.00 mm²" });
  await page.clickAt(mx + 180, my);
  const pair = await rows();
  assert.equal(pair["CAD plane distance"], "3.002 mm");
  assert.equal(pair["CAD total area"], "640.00 mm²");
  assert.equal(pair["Mesh minimum"], "5.00 mm");   // the finite faces are 4 mm apart along x too
  const [cyl, parallel, skew, planeAxis, oblique, cone, sphere, torus, gap, moved] = await page.ev(`(${checkMath})()`);
  assert.deepEqual(cyl, [["CAD radius", "1.234 mm"], ["CAD diameter", "2.468 mm"]]);
  assert.equal(parallel["CAD axis distance"], "5.000 mm");
  assert.deepEqual(skew, { "CAD angle": "90.00°", "CAD axis distance": "4.000 mm" });
  assert.equal(planeAxis["CAD axis to plane"], "2.000 mm");
  assert.equal(oblique["CAD angle"], "45.00°");
  assert.equal(cone[0][1], "15.00°");
  assert.equal(sphere[1][1], "6.000 mm");
  assert.equal(torus[1][1], "0.625 mm");
  assert.equal(gap, null);
  assert.deepEqual(moved, [3, 11, 15]);
  assert.deepEqual(page.log, []);
  write("surfaces.json", { ...data, glb_sha256: "0".repeat(64) });
  await page.load();
  await first();
  assert.deepEqual(await rows(), { Area: "320.0 mm²" });
  assert.match(page.log.join(" "), /does not match assembly.glb/);
  console.log("check-surfaces: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

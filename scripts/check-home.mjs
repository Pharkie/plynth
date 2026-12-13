#!/usr/bin/env node
// Home follows the project's camera until a person saves one for this model.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { open, sleep, box, glb } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-home-"));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const config = home => fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({ home }));
const shot = (...args) => {
  const file = path.join(dir, "check.png");
  execFileSync(process.execPath, [cli, "shot", dir, "--out", file, "--size", "600x400", ...args]);
  return fs.readFileSync(file);
};
let page;
try {
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb([{ name: "base", box: box([-5, 5], [-10, 10], [-3, 3]) }]));
  config({ view: "front", zoom: 2, pan: [0.1, 0], ortho: true });
  page = await open(dir);
  const { ev, mouse } = page;
  const click = id => ev(`document.getElementById("${id}").click()`);
  const ortho = () => ev(`document.querySelector('[data-proj="ortho"]').getAttribute("aria-pressed") === "true"`);
  const saved = () => ev(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.includes("-home-"))))`);
  const reopen = async () => {
    await ev('addEventListener("pagehide", () => sessionStorage.clear(), {once:true})');
    await page.load();
  };
  assert.ok(await ortho());
  await click("home-set");
  const model = await saved();
  assert.ok(model.target[0] > 0 && model.position[1] < 0);
  const r = Math.hypot(5, 10, 3), d = r * 0.9 / Math.sin(Math.PI / 12) / 2;
  assert.ok(Math.abs(model.position[1] + d) < 1e-4);
  assert.ok(Math.abs(model.target[0] - 0.2 * d * Math.tan(Math.PI / 12)) < 1e-4);
  await click("home-reset");
  await sleep(450);
  assert.equal(await saved(), null);
  const [x, y] = await ev('(()=>{const b=document.getElementById("home").getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()');
  await ev(`document.querySelector('[data-proj="persp"]').click()`);
  await mouse("mousePressed", x, y, 1);
  await mouse("mouseMoved", x - 80, y, 1);
  await sleep(750);
  await mouse("mouseReleased", x - 80, y);
  assert.equal(await saved(), null);
  await page.clickAt(x, y);
  assert.ok(await ortho());
  assert.equal(await saved(), null);
  await sleep(450);
  await ev(`document.querySelector('[data-proj="persp"]').click()`);
  await click("t-fit");
  await sleep(450);
  await mouse("mousePressed", x, y, 1);
  await sleep(800);
  await mouse("mouseReleased", x, y);
  assert.equal(await ev('__t.tagName()'), "Home saved for this model");
  const local = await saved();
  assert.equal(local.ortho, false);
  assert.ok(Math.abs(local.position[1] + 2 * d) < 1e-4);
  await ev(`document.querySelector('[data-proj="ortho"]').click()`);
  await ev('dispatchEvent(new KeyboardEvent("keydown", {key:"h"}))');
  assert.ok(!await ortho());
  await reopen();
  assert.ok(!await ortho());
  await click("home-reset");
  assert.ok(await ortho());
  assert.equal(await saved(), null);
  assert.deepEqual(page.log, []);
  page.stop(); page = null;

  config({ view: "front", ortho: true });
  assert.ok(shot().equals(shot("--view", "front", "--ortho")));
  const standard = shot("--view", "iso");
  config({ position: [0, -d, 0], target: [0, 0, 0] });
  assert.ok(!standard.equals(shot()));
  assert.ok(standard.equals(shot("--view", "iso")));
  console.log("check-home: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

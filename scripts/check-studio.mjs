#!/usr/bin/env node
// Named lighting in the viewer, a rendered shot and the standalone copy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { box, glb, open, until, sleep } from "./drive-page.mjs";
import { presets } from "../viewer/studio.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-studio-"));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const run = (cmd, ...args) => execFileSync(process.execPath, [cli, cmd, dir, ...args], { stdio: "pipe" });
const file = name => path.join(dir, name);
const snap = (...args) => {
  run("shot", "--size", "480x360", "--out", file("shot.png"), ...args);
  return fs.readFileSync(file("shot.png"));
};
let page;
try {
  fs.writeFileSync(file("assembly.glb"), glb([
    { name: "base", box: box([0, 50], [0, 30], [0, 5]) },
    { name: "boss", box: box([5, 20], [10, 20], [5, 15]) },
  ]));
  fs.writeFileSync(file("viewer.json"), "{}");
  for (const cmd of ["shot", "share"]) assert.throws(() => run(cmd, "--preset", "unknown"), /--preset/);
  run("share", "--preset", "product", "--out", file("studio.html"));
  page = await open(dir, { size: [720, 480] });
  const { ev } = page;
  const state = () => ev(`[document.querySelector("#l-preset").value, document.querySelector("#t-render").ariaPressed]`);
  assert.deepEqual(await state(), ["default", "false"]);
  const controls = () => ev(`[...document.querySelectorAll("[data-mode], #o-grid")].map(b =>
    [b.dataset.mode || b.id, b.disabled, b.ariaPressed])`);
  async function checkStudio(previous) {
    const locked = await controls();
    assert.equal(locked.length, 6);
    assert(locked.every(([, disabled, pressed]) => disabled && pressed === "false"));
    assert(await ev('!document.getElementById("style-note").hidden'));
    await ev('document.querySelector("[data-mode=hidden]").click()');
    await ev('document.getElementById("t-render").click()');
    const restored = await controls();
    assert(restored.every(([, disabled]) => !disabled));
    assert.deepEqual(restored.filter(([, , pressed]) => pressed === "true").map(([id]) => id), [previous, "o-grid"]);
    assert(await ev('document.getElementById("style-note").hidden'));
  }
  await ev('document.getElementById("t-display").click()');
  assert(await ev(`document.querySelector("#dispPop h2").getBoundingClientRect().top >
    document.getElementById("dispPop").getBoundingClientRect().top + 4`));
  for (const style of ["hidden", "wire", "xray"]) {
    await ev(`document.querySelector("[data-mode=${style}]").click()`);
    await ev('document.getElementById("t-render").click()');
    await checkStudio(style);
  }
  for (const [name, setup] of Object.entries(presets)) {
    await ev(`{const m=document.getElementById("l-preset");m.value="${name}";m.dispatchEvent(new Event("change"))}`);
    await sleep(150);
    assert.deepEqual(await state(), [name, "true"]);
    assert.equal(+await ev('document.getElementById("l-temp").value'), setup.temp);
  }
  const copy = await ev(`fetch("share?f="+encodeURIComponent(document.querySelector("#ver").textContent)+"&preset=cool").then(r=>r.text()).then(s=>s.includes('"preset":"cool"'))`);
  assert.ok(copy);
  await ev('document.getElementById("l-reset").click()');
  assert.deepEqual(await state(), ["default", "true"]);
  const url = pathToFileURL(file("studio.html")).href;
  await page.send("Page.navigate", { url });
  await until("shared preset", () => ev('location.href===' + JSON.stringify(url) + ' && !!document.querySelector("#loading")?.hidden').catch(() => false));
  assert.deepEqual(await state(), ["product", "true"]);
  await checkStudio("edges");
  assert.deepEqual(page.log, []);
  page.stop(); page = null;
  const plain = snap("--render");
  assert.ok(plain.equals(snap("--preset", "default")));
  assert.ok(!plain.equals(snap("--preset", "dramatic")));
  console.log("check-studio: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

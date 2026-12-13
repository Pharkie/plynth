// Exercise the real CLI, menu, glTF sidecars, live reload and headless tools.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { box, glb, open, stl, until } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-inputs-"));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const file = name => path.join(dir, name);
const model = name => glb([{ name, box: box([0, 10], [0, 12], [0, 14]) }]);
async function check(source, expected, after) {
  const page = await open(source);
  try {
    assert.deepEqual(await page.ev("__t.rows().map(r=>r.name)"), expected);
    if (after) await after(page);
    assert.deepEqual(page.log, []);
  } finally { page.stop(); }
}
try {
  const binary = file("case #1=blue.GLB"), json = file("lid.gltf");
  fs.writeFileSync(file("assembly.glb"), model("unrelated"));
  fs.writeFileSync(file("viewer.json"), JSON.stringify({ title: "Unrelated project" }));
  const data = model("lid");
  fs.writeFileSync(binary, data);
  await check(binary, ["Lid"], async page => {
    assert.equal(await page.ev("document.title"), "Plynth");
    fs.writeFileSync(binary, model("changed"));
    await until("reload of the selected file", () => page.ev('document.querySelector("#tree")?.textContent.includes("Changed")').catch(() => false));
  });
  const end = 20 + data.readUInt32LE(12);
  const asset = JSON.parse(data.subarray(20, end));
  asset.buffers[0].uri = "data/part%201.bin";
  fs.mkdirSync(file("data"));
  fs.writeFileSync(file("data/part 1.bin"), data.subarray(end + 8));
  fs.writeFileSync(json, JSON.stringify(asset));
  await check(json, ["Lid"]);
  const report = JSON.parse(execFileSync(process.execPath, [cli, "clashes", json, "--json"]));
  assert.deepEqual(report.pairs, []);
  execFileSync(process.execPath, [cli, "shot", binary, "--out", file("shot.png")]);
  assert.ok(fs.statSync(file("shot.png")).size > 1000);
  const parts = file("parts");
  fs.mkdirSync(parts);
  const mesh = stl(box([0, 10], [0, 12], [0, 14]));
  fs.writeFileSync(file("parts/base.stl"), mesh);
  await check(file("parts/base.stl"), ["Base"]);
  fs.writeFileSync(file("parts/lid.STL"), mesh);
  await check(parts, ["Base", "Lid"], async page => {
    fs.writeFileSync(file("parts/tab.stl"), mesh);
    await until("STL folder membership", () => page.ev('document.querySelector("#tree")?.textContent.includes("Tab")').catch(() => false));
  });
  fs.writeFileSync(file("arm.obj"), "o pin\nv 0 0 0\nv 10 12 14\nv 0 20 0\nf 1 2 3\n");
  await check(file("arm.obj"), ["Pin"]);
  console.log("check-inputs: ok");
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

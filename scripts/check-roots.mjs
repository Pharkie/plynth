// Verify the part tree and the meshes used for clashes in GLBs without an assembly wrapper.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { box, glb, open } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-roots-"));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const parts = [
  { name: "base", box: box([0, 10], [0, 10], [0, 10]) },
  { name: "insert", box: box([2, 8], [2, 8], [2, 8]) },
];
const write = (items, wrap = false) => fs.writeFileSync(path.join(dir, "assembly.glb"), glb(items, { wrap }));
async function tree(want) {
  const page = await open(dir);
  try {
    assert.deepEqual(await page.ev("__t.rows().map(r => r.name)"), want);
    assert.deepEqual(page.log, []);
  } finally { page.stop(); }
}
try {
  write(parts);
  const report = JSON.parse(execFileSync(process.execPath, [cli, "clashes", dir, "--json"], { encoding: "utf8" }));
  assert.deepEqual(report.pairs.map(({ a, b }) => [a, b]), [["base", "insert"]]);
  // Keep optional metadata requests out of the browser console checks.
  fs.writeFileSync(path.join(dir, "viewer.json"), "{}");
  await tree(["Base", "Insert"]);
  write([parts[0]]);
  await tree(["Base"]);
  write([{ box: parts[0].box }]);
  await tree(["Part 1"]);
  write(parts, true);
  await tree(["Base", "Insert"]);
  write([]);
  assert.throws(() => execFileSync(process.execPath, [cli, "clashes", dir, "--json"], { stdio: "pipe" }),
    /no loadable triangle meshes/);
  console.log("check-roots: ok");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

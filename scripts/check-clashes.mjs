// Standing clashes through the real GLB loader and CLI. All dimensions here are mm.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { box, glb } from "./drive-page.mjs";

const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-clashes-"));
try {
  const parts = [];
  function pair(name, x, xs, ys, zs) {
    parts.push({ name, box: box([x, x + 10], [0, 10], [0, 10]) },
      { name: name + "_other", box: box(xs.map((v) => v + x), ys, zs) });
  }
  const full = [0, 10];
  pair("nested", 0, [1, 9], [0.5, 9.5], [0.5, 9.5]);
  pair("flush", 20, [2, 8], [2, 8], full);
  pair("partial", 40, [9, 15], full, full);
  pair("identical", 60, full, full, full);
  pair("touch", 80, [10, 15], full, full);
  pair("shallow", 100, [9.96, 15], full, full);
  // The shared bounds enclose the middle block, but the two rails miss it.
  parts.push({ name: "rails", box: [...box([120, 122], full, full), ...box([128, 130], full, full)] },
    { name: "between", box: box([124, 126], [2, 8], [2, 8]) });
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb(parts));
  const report = JSON.parse(execFileSync(process.execPath, [cli, "clashes", dir, "--json"], { encoding: "utf8" }));
  const nested = report.pairs.find((p) => p.a === "nested");
  assert.equal(nested?.depth_mm, 0.5, "contained corners are half a millimetre from the nearest surface");
  assert.equal(nested.depth, "inside, 0.50 mm");
  assert.equal(report.pairs.find((p) => p.a === "identical")?.depth, "overlap");
  assert.deepEqual(report.pairs.map((p) => p.a).sort(), ["flush", "identical", "nested", "partial"]);
  console.log("check-clashes: ok");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

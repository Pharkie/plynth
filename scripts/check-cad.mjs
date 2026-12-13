// Run with --real as well to exercise installed Dutchman and SolidCraft.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isCad, prepareCad } from "../lib/cad.js";

for (const ext of ["STEP", "stp", "f3d", "ipt", "sldprt", "SLDASM", "FCStd", "prt.23", "sc", "scad"])
  assert.ok(isCad("box." + ext));
for (const file of ["box.step.bak", "script.json", "sample.glb", "box.stl", "step"]) assert.ok(!isCad(file));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth cad test "));
const source = path.join(dir, "small box.scad");
const env = { ...process.env };
try {
  fs.writeFileSync(source, "cube([10, 20, 30]);\n");
  process.env.DUTCHMAN_CLI = path.join(dir, "missing");
  await assert.rejects(prepareCad(source), /cannot find dutchman.*DUTCHMAN_CLI/);
  process.env.DUTCHMAN_CLI = process.execPath;
  process.env.SOLIDCRAFT_CLI = path.join(dir, "missing");
  await assert.rejects(prepareCad(source), /cannot find solidcraft-cli.*SOLIDCRAFT_CLI/);
  if (process.platform !== "win32") {
    const stub = path.join(dir, "tool");
    fs.writeFileSync(stub, `#!/bin/sh
case "$1" in
  convert) cp "$2" "$3";;
  run) cp "$3" "$5";;
  *) exit 2;;
esac
`, { mode: 0o700 });
    process.env.SOLIDCRAFT_CLI = process.env.DUTCHMAN_CLI = stub;
    await assert.rejects(prepareCad(source), /invalid GLB/);
    const input = path.join(dir, "test.SLDPRT");
    fs.copyFileSync(new URL("../example/out/assembly.glb", import.meta.url), input);
    const glb = await prepareCad(input);
    assert.deepEqual(fs.readFileSync(glb), fs.readFileSync(input));
    assert.notEqual(path.dirname(glb), dir);
    assert.deepEqual(fs.readdirSync(path.dirname(glb)), ["assembly.glb"]);
  }
  process.env = env;
  if (process.argv.includes("--real")) {
    const sc = path.join(dir, "part.sc"), step = path.join(dir, "part.step");
    const run = (tool, ...args) => execFileSync(tool, args, { stdio: "pipe" });
    run(env.DUTCHMAN_CLI || "dutchman", "convert", source, sc, "--yes", "--no-link-record");
    run(env.SOLIDCRAFT_CLI || "solidcraft-cli", "run", "--in", sc, "--out", step, "--quiet");
    const before = fs.readdirSync(dir);
    for (const file of [source, sc, step]) {
      const result = await prepareCad(file), data = fs.readFileSync(result);
      assert.deepEqual(fs.readdirSync(path.dirname(result)), ["assembly.glb"]);
      assert.equal(data.toString("ascii", 0, 4), "glTF");
      const model = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
      const { POSITION } = model.meshes[0].primitives[0].attributes;
      assert.deepEqual(model.accessors[POSITION].max, [10, 20, 30]);
      assert.deepEqual(model.nodes[0].scale, [0.001, 0.001, 0.001]);
    }
    assert.deepEqual(fs.readdirSync(dir), before);
    fs.writeFileSync(path.join(dir, "bad.f3d"), "not a Fusion file");
    await assert.rejects(prepareCad(path.join(dir, "bad.f3d")), /dutchman/i);
  }
  console.log("check-cad: ok");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

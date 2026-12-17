import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pictures, serve, jobLabel } from "../lib/printer-panel.js";
import { duration, jobName } from "../viewer/printer.mjs";

const frames = [];
const read = pictures(line => frames.push(Buffer.from(line, "base64").toString()));
const part = value => "--frame\r\nContent-length: " + value.length + "\r\n\r\n" + value + "\r\n";
const bytes = Buffer.from(part("one") + part("two") + part("three"));
for (const chunk of [bytes.subarray(0, 5), bytes.subarray(5, 31), bytes.subarray(31)]) read(chunk);
assert.deepEqual(frames, ["one", "two", "three"]);
assert.throws(() => read(Buffer.from("--frame\r\n\r\n")), /Missing frame/);

const local = { "x-plynth-panel": "printer" };
for (const req of [{method:"GET", headers:{}}, {method:"POST", headers:local},
                   {method:"GET", headers:{...local, "sec-fetch-site":"cross-site"}}]) {
  let status;
  serve(req, {writeHead(code) { status = code; }, end() {}}, "/printer/camera");
  assert.equal(status, 403);
}
assert.equal(duration(73), "1h 13m");
assert.equal(duration(null), "—");
assert.equal(jobName("part-one_Part one"), "Part one");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "printer-test-"));
try {
  const sha256 = "a".repeat(64), job = "plynth-aaaaaaaaaaaa-12345678";
  assert.equal(jobLabel(job, dir), job);
  fs.writeFileSync(path.join(dir, sha256 + ".json"), JSON.stringify({sha256, plate:"Case"}));
  assert.equal(jobLabel(job, dir), "Case");
  fs.writeFileSync(path.join(dir, sha256.slice(1) + "b.json"), "{}");
  assert.equal(jobLabel(job, dir), job);
} finally { fs.rmSync(dir, {recursive:true}); }
console.log("Printer panel checks passed");

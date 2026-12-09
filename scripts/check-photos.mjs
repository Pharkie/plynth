#!/usr/bin/env node
// Check plynth photo and the page's Photos endpoints, with the camera stubbed so nothing opens on a phone:
//
//     node scripts/check-photos.mjs
//
// PLYNTH_PHOTO_STUB names a JPEG that stands in for the camera. It fails, naming the check, when:
//   1. plynth photo FOLDER --count 3 does not print three paths, numbered -1 to -3, in FOLDER/photos/, and exit 0;
//   2. GET photos does not list them, newest first, with capturing false;
//   3. POST photos does not answer 202 and show capturing, and a second POST while it runs is not refused with 409;
//   4. the photos the button's capture takes do not show in the list, and capturing does not end;
//   5. a request that is not the page's own (a foreign Origin) is not refused;
//   6. --dry-run does anything but say so, and --count 0 or no folder does not fail clearly.
// Plain Node 18 or later, no browser.
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const plynth = path.join(root, "bin", "plynth");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-photos-"));
const sample = path.join(tmp, "sample.jpg");
fs.writeFileSync(sample, Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64"));
const folder = path.join(tmp, "model");
fs.mkdirSync(folder);
const env = { ...process.env, PLYNTH_PHOTO_STUB: sample, PLYNTH_PHOTO_STUB_MS: "150", HOME: tmp };   // HOME: the lock goes in a cache of its own
delete env.CLAUDECODE; delete env.GEMINI_CLI;
const run = (...args) => spawnSync(process.execPath, [plynth, "photo", ...args], { env, encoding: "utf8" });

// 1. the command
let r = run(folder, "--count", "3");
const paths = r.stdout.split("\n").filter(Boolean);
check(r.status === 0, `plynth photo --count 3 exited ${r.status}: ${r.stderr}`);
check(paths.length === 3 && paths.every((p, i) => p.startsWith(path.join(folder, "photos") + path.sep) && p.endsWith(`-${i + 1}.jpg`) && fs.existsSync(p)),
  `plynth photo --count 3 should print three paths numbered -1 to -3 in photos/, and printed: ${JSON.stringify(r.stdout)}`);
// 6. dry run and bad arguments
r = run(folder, "--dry-run");
check(r.status === 0 && /dry|stub/i.test(r.stdout) && fs.readdirSync(path.join(folder, "photos")).length === 3, `--dry-run should say what it found and take nothing: ${r.stdout}${r.stderr}`);
check(run(folder, "--count", "0").status === 1, "--count 0 should fail");
check(run().status === 1 && /which folder/.test(run().stderr), "plynth photo with no folder should say which folder");

// the server
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const srv = spawn(process.execPath, [plynth, "--no-open", folder], { env: { ...env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
let said = ""; srv.stdout.on("data", (c) => (said += c));
for (let i = 0; i < 100 && !said.includes(`:${port}/`); i++) await sleep(50);
const base = `http://localhost:${port}`;
const get = async () => (await fetch(`${base}/photos?f=model`)).json();
const post = (headers = {}) => fetch(`${base}/photos`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ f: "model" }) });
try {
  let j = await get();
  check(j.photos.length === 3 && j.capturing === false, `GET photos should list the three photos and not be capturing: ${JSON.stringify(j)}`);
  check(j.photos.every((p, i, a) => i === 0 || a[i - 1].at >= p.at), "GET photos should list newest first");
  check((await post({ Origin: "http://evil.example" })).status === 403, "a POST from another site should be refused with 403");
  const a = await post();
  check(a.status === 202, `POST photos should answer 202, got ${a.status}`);
  check((await post()).status === 409, "a second POST while one runs should answer 409");
  j = await get();
  check(j.capturing === true, `GET photos while capturing should say so: ${JSON.stringify(j)}`);
  for (let i = 0; i < 60 && (await get()).capturing; i++) await sleep(100);
  j = await get();
  check(j.capturing === false && j.photos.length === 5, `after the capture the list should hold five photos and not be capturing: ${j.photos.length}, ${j.capturing}`);
  check(j.last && j.last.photos === 2 && !j.last.error, `the panel should be told how it ended: ${JSON.stringify(j.last)}`);
} finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }

if (fails.length) { console.error("check-photos: FAILED\n  " + fails.join("\n  ")); process.exit(1); }
console.log("check-photos: ok");

#!/usr/bin/env node
// Check plynth run with no folder, as the film's end card has people type it: npx plynth.
//
//     node scripts/check-cli.mjs
//
// It fails, naming the check, when:
//   1. run where there is an assembly.glb, plynth does not serve that folder and open its page;
//   2. run where there is none but ./out has one, it does not serve ./out;
//   3. with one in both, it serves the folder it is run in rather than ./out;
//   4. with neither (an empty ./out included), it does not stop at once with one line naming what it looked for and
//      how to give a folder, or it serves anything;
//   5. --no-open and --slicer with no folder do not serve the same default;
//   6. -h and --help do not print the help, with the bare form in it, and stop cleanly;
//   7. a folder given by name is not served as before.
// Plain Node 18 or later, no dependencies and no browser: the page is never opened (PLYNTH_OPEN_DRYRUN), only served.
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { glb, box } from "./drive-page.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const plynth = path.join(root, "bin", "plynth");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };

// as a person runs it, not an agent: so plynth means to open the browser, and the dry run says where
const env = { ...process.env, PLYNTH_OPEN_DRYRUN: "1" };
delete env.CLAUDECODE; delete env.GEMINI_CLI;
const model = glb([{ name: "cube", box: box([0, 10], [0, 10], [0, 10]) }]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-cli-"));
const place = (name, { here = false, out = false, emptyOut = false } = {}) => {
  const d = path.join(tmp, name);
  fs.mkdirSync(path.join(d, "out"), { recursive: true });
  if (here) fs.writeFileSync(path.join(d, "assembly.glb"), model);
  if (out) fs.writeFileSync(path.join(d, "out", "assembly.glb"), model);
  if (!out && !emptyOut) fs.rmSync(path.join(d, "out"), { recursive: true });
  return fs.realpathSync(d);
};
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// plynth in cwd with args until it says its address or stops; then what it serves, and it is stopped
async function serve(cwd, ...args) {
  const port = await freePort();
  const p = spawn(process.execPath, [plynth, ...args], { cwd, env: { ...env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = "", code = null;
  p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (err += c));
  p.on("exit", (c) => (code = c));
  const t0 = Date.now();
  while (code === null && !out.includes(`:${port}/`) && Date.now() - t0 < 10000) await sleep(50);
  let folders = null;
  if (code === null) {
    await sleep(100);                                 // the dry run's line follows the address
    try { folders = await (await fetch(`http://127.0.0.1:${port}/folders.json`)).json(); } catch {}
    p.kill();
    await new Promise((r) => (code === null ? p.on("exit", r) : r()));
  }
  return { out, err, code, folders, port };
}

// ---------- 1 to 3: the folder it serves ----------
for (const [n, where, want, name] of [
  [1, { here: true }, "", null],
  [2, { out: true }, "out", "out"],
  [3, { here: true, out: true }, "", null],
]) {
  const d = place(`case${n}`, where), r = await serve(d);
  const f = r.folders && r.folders[0], expect = path.join(d, want), nm = name || path.basename(d);
  check(f && f.path === expect, `${n}: serves ${expect}, not ${f ? f.path : "nothing"} (${(r.err || r.out).trim()})`);
  check(f && f.name === nm, `${n}: names it "${nm}", not "${f && f.name}"`);
  check(r.out.includes(`dry run, not opening: `) && r.out.includes(`localhost:${r.port}/?f=${encodeURIComponent(nm)}`),
    `${n}: opens its page, http://localhost:${r.port}/?f=${nm}; it said: ${r.out.trim()}`);
  check(!/no assembly\.glb/.test(r.err), `${n}: says nothing about a missing model: ${r.err.trim()}`);
}

// ---------- 4: nothing to show ----------
for (const [what, where] of [["no ./out", {}], ["an empty ./out", { emptyOut: true }]]) {
  const d = place(`none-${what.replace(/\W+/g, "")}`, where), r = await serve(d);
  const lines = r.err.trim().split("\n");
  check(r.code === 1 && !r.folders, `4 (${what}): stops with code 1 and serves nothing, not code ${r.code}${r.folders ? ", serving" : ""}`);
  check(lines.length === 1 && /assembly\.glb/.test(lines[0]) && /\.\/out/.test(lines[0]) && /plynth FOLDER/.test(lines[0]),
    `4 (${what}): one line naming assembly.glb, ./out and plynth FOLDER, not: ${r.err.trim() || "(nothing)"}`);
  check(!r.out.trim(), `4 (${what}): prints nothing else: ${r.out.trim()}`);
}

// ---------- 5: the flags alone ----------
{
  const d = place("flags", { out: true });
  const a = await serve(d, "--no-open");
  check(a.folders && a.folders[0].path === path.join(d, "out"), `5: --no-open alone serves ./out, not ${a.folders ? a.folders[0].path : (a.err || a.out).trim()}`);
  check(!a.out.includes("dry run"), `5: --no-open opens nothing: ${a.out.trim()}`);
  const b = await serve(d, "--slicer", "BambuStudio");
  check(b.folders && b.folders[0].path === path.join(d, "out"), `5: --slicer APP alone serves ./out, not ${b.folders ? b.folders[0].path : (b.err || b.out).trim()}`);
}

// ---------- 6: help ----------
for (const flag of ["-h", "--help"]) {
  const r = spawnSync(process.execPath, [plynth, flag], { cwd: tmp, env, encoding: "utf8", timeout: 10000 });
  check(r.status === 0, `6: ${flag} stops with code 0, not ${r.status}`);
  check(/^ {4}plynth {2,}# this folder, or \.\/out/m.test(r.stdout), `6: ${flag} shows the bare form, plynth on its own`);
}

// ---------- 7: a folder by name, as before ----------
{
  const d = place("named", { here: true, out: true }), r = await serve(tmp, path.join(d, "out"));
  check(r.folders && r.folders[0].path === path.join(d, "out"), `7: plynth FOLDER serves it, not ${r.folders ? r.folders[0].path : (r.err || r.out).trim()}`);
}

fs.rmSync(tmp, { recursive: true, force: true });
if (fails.length) { console.error("check-cli: FAILED\n  " + fails.join("\n  ")); process.exit(1); }
console.log("check-cli: ok");

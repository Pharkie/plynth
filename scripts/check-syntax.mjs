#!/usr/bin/env node
// check-syntax: every script the viewer runs must parse. The page's own module lives inside index.html, where nothing
// else would notice a stray brace: 0.9.3 shipped a debugging line that opened a block and never closed it, and the page
// stopped at "Loading the model" with every other check green. So pull each script out and have Node parse it.
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const html = readFileSync(path.join(root, "viewer", "index.html"), "utf8");
const dir = mkdtempSync(path.join(tmpdir(), "plynth-syntax-"));
const files = [];
let n = 0;
for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (/type="importmap"/.test(m[1]) || /\ssrc=/.test(m[1])) continue;
  const f = path.join(dir, `index-script-${n++}.mjs`);
  writeFileSync(f, m[2]);
  files.push([f, `viewer/index.html script ${n}`]);
}
for (const f of readdirSync(path.join(root, "viewer"))) if (f.endsWith(".mjs") || f.endsWith(".js"))
  files.push([path.join(root, "viewer", f), `viewer/${f}`]);
for (const f of readdirSync(path.join(root, "lib"))) if (f.endsWith(".js") || f.endsWith(".mjs"))
  files.push([path.join(root, "lib", f), `lib/${f}`]);
files.push([path.join(root, "bin", "plynth"), "bin/plynth"]);

const bad = [];
for (const [f, name] of files) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); }
  catch (e) { bad.push(`${name}: ${String(e.stderr).split("\n").find((l) => /Error/.test(l)) || "does not parse"}`); }
}
rmSync(dir, { recursive: true, force: true });
if (bad.length) { console.error("check-syntax: FAILED\n  " + bad.join("\n  ")); process.exit(1); }
console.log(`check-syntax: ok (${files.length} scripts parse)`);

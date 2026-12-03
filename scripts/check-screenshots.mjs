#!/usr/bin/env node
// Check the list of the docs' pictures, docs/screenshots.json, before each release, and say which pictures are out of
// date.
//
//     node scripts/check-screenshots.mjs
//
// It fails, naming the picture, when:
//   1. a Markdown file in the repository shows a picture of this repository's (![](), <img src>, srcset, or a jsDelivr or
//      GitHub link into it) that the list does not have, or that the list does not say that file shows;
//   2. the list has a picture no Markdown file shows, or says a file shows it that does not;
//   3. a listed picture is not in the repository, or its entry has no kind (screenshot or logo), shows or make, or a
//      screenshot no stale_after; or a screenshot made by scripts/docs-shots.mjs has no recipe there.
// It warns, and passes, when a picture may be out of date: what its stale_after names (the page's code, for a
// screenshot) has changed in a commit since the picture's own last commit, or is changed and not yet committed while the
// picture is not. Make it again with scripts/docs-shots.mjs and look at it. It warns too about a screenshot over 400 KB.
// Pictures elsewhere on the web, such as the README's badges, are not this repository's, and are left alone.
// Plain Node 18 or later and git, no dependencies.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MANIFEST, RECIPES } from "./docs-shots.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = [], warns = [];
const check = (ok, what) => { if (!ok) fails.push(what); return ok; };
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const rel = (p) => path.relative(root, p).split(path.sep).join("/");

// ---------- every picture each Markdown file shows ----------
const OURS = [/^https:\/\/cdn\.jsdelivr\.net\/gh\/Pharkie\/plynth@[^/]+\/(.+)$/i, /^https:\/\/raw\.githubusercontent\.com\/Pharkie\/plynth\/[^/]+\/(.+)$/i,
  /^https:\/\/github\.com\/Pharkie\/plynth\/(?:raw|blob)\/[^/]+\/(.+)$/i];
// a picture's address as a path in the repository, or null for one elsewhere on the web
function inRepo(doc, url) {
  url = url.replace(/[?#].*$/, "");
  for (const re of OURS) { const m = re.exec(url); if (m) return m[1]; }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//")) return null;
  const p = path.resolve(root, path.dirname(doc), decodeURI(url));
  return p.startsWith(root + path.sep) ? rel(p) : `(outside the repository) ${url}`;
}
export function picturesIn(doc, text) {
  text = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");       // code is not a picture
  const urls = [], refs = new Map();
  for (const m of text.matchAll(/^ {0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s|$)/gm)) refs.set(m[1].toLowerCase(), m[2]);
  for (const m of text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'(][^)]*)?\)/g)) urls.push(m[1]);
  for (const m of text.matchAll(/!\[([^\]]*)\]\[([^\]]*)\]/g)) { const u = refs.get((m[2] || m[1]).toLowerCase()); if (u) urls.push(u); }
  for (const m of text.matchAll(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/gi)) urls.push(m[1]);
  for (const m of text.matchAll(/\ssrcset\s*=\s*["']([^"']+)["']/gi)) for (const part of m[1].split(",")) urls.push(part.trim().split(/\s+/)[0]);
  return [...new Set(urls.map((u) => inRepo(doc, u)).filter(Boolean))];
}
const docs = git("ls-files", "--cached", "--others", "--exclude-standard", "--", "*.md").split("\n").filter(Boolean);
const shown = new Map();                       // picture -> the docs that show it
for (const d of docs) {
  if (!fs.existsSync(path.join(root, d))) continue;
  for (const p of picturesIn(d, fs.readFileSync(path.join(root, d), "utf8"))) shown.set(p, [...(shown.get(p) || []), d]);
}

// ---------- the list ----------
const list = JSON.parse(fs.readFileSync(MANIFEST, "utf8")).images;
const listed = new Map(list.map((m) => [m.file, m]));
const same = (a, b) => [...a].sort().join() === [...b].sort().join();
// 1
for (const [p, ds] of shown) {
  if (!check(listed.has(p), `1: ${ds.join(" and ")} ${ds.length > 1 ? "show" : "shows"} ${p}, which docs/screenshots.json does not list`)) continue;
  check(same(listed.get(p).used_by || [], ds), `1: ${p} is shown by ${ds.join(", ")}; docs/screenshots.json says ${(listed.get(p).used_by || []).join(", ") || "nothing"}`);
}
// 2 and 3
for (const m of list) {
  check(shown.has(m.file), `2: docs/screenshots.json lists ${m.file}, which no doc shows`);
  check(fs.existsSync(path.join(root, m.file)), `3: ${m.file} is listed but not in the repository`);
  check(["screenshot", "logo"].includes(m.kind), `3: ${m.file}: kind is screenshot or logo, not ${JSON.stringify(m.kind)}`);
  check(m.shows && m.make, `3: ${m.file}: says neither what it shows nor how it is made`);
  if (m.kind !== "screenshot") continue;
  check(Array.isArray(m.stale_after) && m.stale_after.length, `3: ${m.file}: a screenshot names what makes it stale, in stale_after`);
  check(!/docs-shots\.mjs/.test(m.make || "") || RECIPES[m.file], `3: ${m.file} is made by scripts/docs-shots.mjs, which has no recipe for it`);
}

// ---------- which pictures may be out of date ----------
const dirty = (paths) => git("status", "--porcelain", "--", ...paths) !== "";
for (const m of list) {
  if (!fs.existsSync(path.join(root, m.file)) || !m.stale_after) continue;
  if (m.kind === "screenshot" && fs.statSync(path.join(root, m.file)).size > 400 * 1024)
    warns.push(`${m.file} is ${Math.round(fs.statSync(path.join(root, m.file)).size / 1024)} KB: shrink it`);
  if (dirty([m.file])) continue;                                   // being made again now
  const made = git("log", "-1", "--format=%H", "--", m.file);
  if (!made) continue;
  const since = git("rev-list", `${made}..HEAD`, "--", ...m.stale_after).split("\n").filter(Boolean);
  const what = `${m.stale_after.slice(0, -1).join(", ")}${m.stale_after.length > 1 ? " or " : ""}${m.stale_after.at(-1)}`;
  if (since.length) warns.push(`${m.file}: ${what} changed in ${since.length} commit${since.length > 1 ? "s" : ""} since it was made, `
    + `the last "${git("log", "-1", "--format=%s", since[0])}"`);
  else if (dirty(m.stale_after)) warns.push(`${m.file}: ${what} changed, not yet committed`);
}

if (warns.length) console.log(`check-screenshots: may be out of date; make them again with ${"`"}node scripts/docs-shots.mjs${"`"} and look:\n  ${warns.join("\n  ")}`);
if (fails.length) { console.error("check-screenshots: FAILED\n  " + fails.join("\n  ")); process.exit(1); }
console.log(`check-screenshots: ok (${list.length} pictures, every one shown and listed)`);

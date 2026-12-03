#!/usr/bin/env node
// Check the drawings before each release: the list viewer.json's "drawings" gives, plynth drawings, and plynth shot
// --drawing.
//
//     node scripts/check-drawings.mjs
//
// It fails, naming the check, when:
//   1. a sheet outside the model's folder (absolute, a drive, or ..), one that is not an SVG, PNG or JPEG, or a
//      "drawings" that is not a list is not refused with its reason; or the sheets are not numbered 1 to N as listed,
//      or one with no title is not named from its file;
//   2. "2", a title or a file, with or without its extension and in either case, does not find its sheet;
//   3. plynth drawings --json does not give each sheet its number, title, file, path and when it was drawn (null for one
//      not drawn yet), and what was refused; or its text does not say which are not drawn yet;
//   4. with a browser installed: plynth shot --drawing does not draw the sheet itself, fitted on the stage at --size, or
//      does not name the sheets when asked for one there is not, or takes --explode with it.
// Plain Node, no dependencies.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as D from "../viewer/drawings.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const plynth = path.join(root, "bin", "plynth");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };

// ---------- 1 and 2: the list ----------
const { list, refused } = D.drawingList({ drawings: [
  { file: "drawing_tab5.svg", title: "M5Stack Tab5" },
  { file: "sheets/case_cap-v2.png" },
  { file: "../outside.svg" }, { file: "/etc/sheet.svg" }, { file: "C:\\sheet.svg" }, { file: "sheet.pdf" }, { title: "No file" },
  { file: "plan.JPEG", title: "  " },
] });
check(list.length === 3 && list.map((d) => d.number).join() === "1,2,3", `1: three sheets numbered 1 to 3, not ${JSON.stringify(list)}`);
check(list[0] && list[0].title === "M5Stack Tab5", "1: a sheet's own title is kept");
check(list[1] && list[1].title === "Case cap v2", `1: a sheet with no title is named from its file: "${list[1] && list[1].title}"`);
check(list[2] && list[2].title === "Plan", `1: a blank title is named from the file: "${list[2] && list[2].title}"`);
check(refused.length === 5, `1: five refused, not ${refused.length}: ${refused.join("; ")}`);
for (const [f, why] of [["../outside.svg", "in the model's folder"], ["/etc/sheet.svg", "in the model's folder"], ["C:\\sheet.svg", "in the model's folder"],
  ["sheet.pdf", "an SVG, PNG or JPEG"], ["No file", "is {"]]) check(refused.some((r) => r.includes(f) && r.includes(why)), `1: ${f} refused, saying "${why}"`);
check(D.drawingList({ drawings: { file: "a.svg" } }).refused.some((r) => r.includes("is a list")), '1: a "drawings" that is not a list is refused');
check(D.drawingList({}).list.length === 0 && D.drawingList({}).refused.length === 0, "1: no drawings is no list and nothing refused");
const find = (w) => (D.findDrawing(list, w) || {}).number;
check(find("2") === 2, '2: "2" finds the second sheet');
check(find("m5stack tab5") === 1, "2: a title finds its sheet, in either case");
check(find("sheets/case_cap-v2.png") === 2, "2: a file finds its sheet");
check(find("DRAWING_TAB5") === 1 && find("drawing_tab5.svg") === 1, "2: a file without its extension finds its sheet, in either case");
check(find("9") === undefined && find("nothing") === undefined && find("") === undefined, "2: a sheet there is not finds nothing");

// ---------- 3: plynth drawings ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-drawings-"));
const RED = "#ff0000";
// an A4 sheet in mm, a red ground with a white frame: what a build's ExportSVG writes, in shape
fs.writeFileSync(path.join(dir, "front.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">
<title>Front</title><rect width="297" height="210" fill="${RED}"/><rect x="10" y="10" width="277" height="190" fill="none" stroke="#ffffff"/></svg>\n`);
fs.copyFileSync(path.join(root, "example", "out", "assembly.glb"), path.join(dir, "assembly.glb"));
fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({ drawings: [
  { file: "front.svg", title: "Front view" }, { file: "side.svg" }, { file: "../elsewhere.svg" }] }));
const json = JSON.parse(execFileSync(process.execPath, [plynth, "drawings", dir, "--json"], { encoding: "utf8" }));
const [a, b] = json.drawings || [];
check(json.drawings && json.drawings.length === 2, `3: two drawings listed, not ${json.drawings && json.drawings.length}`);
check(a && a.number === 1 && a.title === "Front view" && a.file === "front.svg" && a.path === path.join(dir, "front.svg") && !!a.drawn,
  `3: the first with its number, title, file, path and when drawn: ${JSON.stringify(a)}`);
check(b && b.number === 2 && b.title === "Side" && b.drawn === null, `3: the second not drawn yet: ${JSON.stringify(b)}`);
check(json.refused && json.refused.length === 1 && json.refused[0].includes("../elsewhere.svg"), "3: the one outside the folder refused");
const text = execFileSync(process.execPath, [plynth, "drawings", dir], { encoding: "utf8" });
check(/1\. Front view/.test(text) && /side\.svg: not drawn yet/.test(text) && /left out: \.\.\/elsewhere\.svg/.test(text),
  `3: the text names each sheet, the one not drawn yet and the one left out:\n${text}`);

// ---------- 4: plynth shot --drawing, where a browser can run ----------
// the pixels of a PNG as Chrome's canvas writes it: 8 bits, RGB or RGBA, not interlaced
function pixels(file) {
  const buf = fs.readFileSync(file), w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), type = buf[25], n = type === 6 ? 4 : 3;
  const idat = [];
  for (let i = 8; i < buf.length;) { const len = buf.readUInt32BE(i), t = buf.toString("latin1", i + 4, i + 8); if (t === "IDAT") idat.push(buf.subarray(i + 8, i + 8 + len)); i += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(w * h * n), row = w * n;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], src = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let x = 0; x < row; x++) {
      const A = x >= n ? out[y * row + x - n] : 0, B = y ? out[(y - 1) * row + x] : 0, C = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const p = A + B - C, pa = Math.abs(p - A), pb = Math.abs(p - B), pc = Math.abs(p - C);
      const pred = [0, A, B, (A + B) >> 1, pa <= pb && pa <= pc ? A : pb <= pc ? B : C][f];
      out[y * row + x] = (src[x] + pred) & 255;
    }
  }
  return { w, h, at: (x, y) => "#" + [...out.subarray((y * w + x) * n, (y * w + x) * n + 3)].map((v) => v.toString(16).padStart(2, "0")).join("") };
}
const browser = spawnSync(process.execPath, [plynth, "shot", dir, "--drawing", "nothing"], { encoding: "utf8" });
if (/needs Chrome, Chromium, Edge or Brave/.test(browser.stderr)) console.log("check-drawings: no browser here, so plynth shot --drawing is not checked");
else {
  check(browser.status !== 0 && /no drawing called "nothing"; the drawings are: 1 Front view \(front\.svg\), 2 Side \(side\.svg\)/.test(browser.stderr),
    `4: a sheet there is not names the sheets: ${browser.stderr.trim()}`);
  const png = path.join(dir, "front.png");
  const r = spawnSync(process.execPath, [plynth, "shot", dir, "--drawing", "front", "--size", "600x500", "--out", png], { encoding: "utf8" });
  check(r.status === 0 && fs.existsSync(png), `4: plynth shot --drawing front wrote nothing: ${r.stderr.trim()}`);
  if (fs.existsSync(png)) {
    const p = pixels(png);
    check(p.w === 600 && p.h === 500, `4: the picture is --size, 600 x 500, not ${p.w} x ${p.h}`);
    check(p.at(300, 250) === RED, `4: the sheet itself in the middle (${RED}), not ${p.at(300, 250)}`);
    // fitted with 24 px all round: 552 wide, so 552 x 390 for A4, its top 55 px down
    check(p.at(300, 40) !== RED && p.at(300, 70) === RED, `4: the sheet fitted to the width, its top near y 55: ${p.at(300, 40)} at 40, ${p.at(300, 70)} at 70`);
    check(p.at(5, 5) !== RED, "4: the stage round the sheet");
  }
  const mix = spawnSync(process.execPath, [plynth, "shot", dir, "--drawing", "1", "--explode"], { encoding: "utf8" });
  check(mix.status !== 0 && /--drawing takes only --size and --out/.test(mix.stderr), `4: --drawing with --explode is refused: ${mix.stderr.trim()}`);
}
fs.rmSync(dir, { recursive: true, force: true });

if (fails.length) { console.error("check-drawings: FAILED\n  " + fails.join("\n  ")); process.exit(1); }
console.log("check-drawings: ok");

#!/usr/bin/env node
// Check that plynth shot draws what a person sets on the screen: Display's theme, Render, Ground grid and Origin axes,
// the section bar's Flip, and a plate or a print as the Plates panel shows them. Each is read off the picture.
//
//     node scripts/check-shot.mjs            # or give a folder, to keep the model and the pictures there to look at
//
// It fails, naming the check, when:
//   1. --theme is not light or dark, --flip comes without --section, or --drawing takes --render, --no-grid or
//      --no-axes, and plynth does not refuse it;
//   2. a shot is not in the light theme on a machine set to dark, or --theme dark is not dark on one set to light
//      (the machine's setting is played by the browser's own flag; on Windows it is the machine's, as it is);
//   3. the picture lacks the ground grid or the origin axes with neither option, keeps the grid with --no-grid or the
//      axes with --no-axes, or either takes the other with it;
//   4. --render casts no shadow on the ground beside the model, or leaves the edge lines on;
//   5. --section y=10 does not show the cut, looking straight at it, keeping the side below 10 (the low end of a
//      block), or with --flip the side above it (its other end and the tower standing on it);
//   6. --plate 1 does not show the first plate on its bed and nothing else, "test 1" the print test, or a print's
//      name its plate with that print picked, in the accent; or a name that is neither is not refused, naming the
//      plates and the prints.
// Plain Node 18 or later, no dependencies, and Chrome, Chromium, Edge or Brave, as plynth shot finds it; with none, only
// the refusals are checked.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import bambu from "../lib/bambu.js";
import { box, glb, stl, pixels, findBrowser } from "./drive-page.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const plynth = path.join(root, "bin", "plynth");
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };
const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = keep || fs.mkdtempSync(path.join(os.tmpdir(), "plynth-shot-"));
fs.mkdirSync(tmp, { recursive: true });

// ---------- the model: a block 20 mm square and 10 high, a blue tower on its back half, and three prints ----------
// The prints: a and b share plate 1, with no filament given, so they are the page's grey; t is a print test in red
fs.writeFileSync(path.join(tmp, "assembly.glb"), glb([
  { name: "block", box: box([0, 20], [0, 20], [0, 10]) },
  { name: "tower", box: box([2, 18], [13, 19], [10, 30]), colour: [0.02, 0.1, 0.8] },
]));
for (const [f, x, y, z] of [["a", 120, 90, 10], ["t", 150, 30, 6]]) fs.writeFileSync(path.join(tmp, f + ".stl"), stl(box([0, x], [0, y], [0, z])));
// No b.stl beside it. The selected pixels below must come from the 3MF.
const vertices = box([0, 50], [0, 50], [0, 10]).flatMap(f => f.pts.flat());
const bee = { v: vertices, t: Array.from({ length: 6 }, (_, face) => [0, 1, 2, 0, 2, 3].map(i => 4 * face + i)).flat() };
fs.writeFileSync(path.join(tmp, "b.3mf"), bambu.project3MF({
  title: "Bee", settings: {}, objects: [{ name: "Bee", x: 0, y: 0, settings: {}, volumes: [{ name: "Bee", mesh: bee, slot: 1 }] }],
}));
fs.writeFileSync(path.join(tmp, "viewer.json"), JSON.stringify({ title: "Shot check", prints: [
  { name: "a", file: "a.stl" }, { name: "b", file: "b.3mf", label: "Bee" },
  { name: "t", file: "t.stl", test: true, filament: { material: "PLA", colour: "red" } },
] }));

const run = (args, env = {}) => spawnSync(process.execPath, [plynth, "shot", tmp, ...args], { encoding: "utf8", timeout: 300000, env: { ...process.env, ...env } });
// a picture at 500 x 400, the view cube's corner left out of every count
const W = 500, H = 400, inCube = (x, y) => x > W - 172 && y < 172;
function shot(name, args, env) {
  const out = path.join(tmp, name + ".png"), r = run(["--size", `${W}x${H}`, "--out", out, ...args], env);
  if (r.status !== 0) { fails.push(`${name}: plynth shot ${args.join(" ")} failed: ${(r.stderr || r.error?.message || "").trim()}`); return null; }
  return pixels(out);
}
// how many pixels pass test(c, x, y), outside the cube's corner; where, if given, chooses them
function count(p, test, where = () => true) {
  let n = 0;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!inCube(x, y) && where(x, y) && test(p.rgb(x, y), x, y)) n++;
  return n;
}
// the colour most of a picture's left edge is: the stage, whatever the grid or the model do elsewhere
function stage(p) {
  const n = new Map();
  for (let y = 0; y < p.h; y++) for (let x = 0; x < 12; x++) { const k = p.at(x, y); n.set(k, (n.get(k) || 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
}
const LIGHT = "#dde1e6", DARK = "#2b2f35";              // --stage in viewer/index.html, light and dark
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const spread = (c) => Math.max(...c) - Math.min(...c);  // 0 for a grey, large for a strong colour
const sum = (c) => c[0] + c[1] + c[2];

try {
  // ---------- 1: refused ----------
  for (const [args, said] of [
    [["--theme", "blue"], /--theme is light or dark/],
    [["--cut-faces", "solid"], /--cut-faces needs --section/],
    [["--section", "y=10", "--cut-faces", "red"], /--cut-faces is open, solid or hatched/],
    [["--flip"], /--flip keeps the other side of a section: give --section as well/],
    ...["--render", "--no-grid", "--no-axes"].map((o) => [["--drawing", "1", o], /--drawing takes only --size, --out and --theme/]),
  ]) {
    const r = run(args);
    check(r.status !== 0 && said.test(r.stderr), `1: plynth shot ${args.join(" ")} is not refused with ${said}: ${r.stderr.trim() || "it ran"}`);
  }

  const browser = findBrowser();
  if (!browser) console.log("check-shot: no browser here, so what plynth shot draws is not checked");
  else {
    // ---------- 2: the theme, whatever the machine's ----------
    // the machine's setting, played by the browser's own flag: 0 is dark, 1 is light. A script in front of it, so
    // Windows, which cannot run one, takes the machine's as it is
    const as = (scheme) => {
      if (process.platform === "win32") return {};
      const f = path.join(tmp, `browser-${scheme}.sh`);
      fs.writeFileSync(f, `#!/bin/sh\nexec ${JSON.stringify(browser)} --blink-settings=preferredColorScheme=${scheme === "dark" ? 0 : 1} "$@"\n`, { mode: 0o755 });
      return { PLYNTH_BROWSER: f };
    };
    const onDark = shot("theme-default-on-dark", [], as("dark")), onLight = shot("theme-dark-on-light", ["--theme", "dark"], as("light"));
    check(onDark && stage(onDark) === LIGHT, `2: with no --theme, on a machine set to dark, the stage is ${onDark && stage(onDark)}, not the light theme's ${LIGHT}`);
    check(onLight && stage(onLight) === DARK, `2: with --theme dark, on a machine set to light, the stage is ${onLight && stage(onLight)}, not the dark theme's ${DARK}`);

    // ---------- 3: the ground grid and the origin axes, from the top ----------
    // read in the picture's left fifth, where there is only ground: the model is in the middle. A line there is a pixel
    // that is not the stage: grey for the grid, a strong colour for the red X axis, which crosses it
    const top = ["--view", "top", "--ortho", "--style", "shaded"];
    const both = shot("top", top), noGrid = shot("top-no-grid", [...top, "--no-grid"]);
    const noAxes = shot("top-no-axes", [...top, "--no-axes"]), plain = shot("top-plain", [...top, "--no-grid", "--no-axes"]);
    if (both && noGrid && noAxes && plain) {
      const ground = rgbOf(stage(both)), left = (x) => x < W / 5;
      const grid = (p) => count(p, (c) => spread(c) < 25 && Math.abs(sum(c) - sum(ground)) > 12, left);
      const axes = (p) => count(p, (c) => spread(c) > 45, left);
      const said = `grid and axis pixels: neither option ${grid(both)} and ${axes(both)}, --no-grid ${grid(noGrid)} and ${axes(noGrid)}, `
        + `--no-axes ${grid(noAxes)} and ${axes(noAxes)}, both ${grid(plain)} and ${axes(plain)}`;
      check(grid(both) > 300 && axes(both) > 50, `3: with neither option, the grid or the axes do not show (${said})`);
      check(grid(noGrid) < 10 && axes(noGrid) > 50, `3: --no-grid leaves the grid, or takes the axes with it (${said})`);
      check(axes(noAxes) < 10 && grid(noAxes) > 300, `3: --no-axes leaves the axes, or takes the grid with it (${said})`);
      check(grid(plain) < 10 && axes(plain) < 10, `3: --no-grid --no-axes leaves lines on the ground (${said})`);
    }

    // 4 and 6 read the light theme's colours, the default that 2 checks
    // ---------- 4: Render ----------
    // the sun is above and in front, to the left, so the shadow falls behind and to the right, on ground that is
    // otherwise the stage; and Render draws no edge lines, the near-black outlines
    const iso = shot("iso-plain", ["--no-grid", "--no-axes"]), lit = shot("iso-render", ["--render", "--no-axes"]);
    if (iso && lit) {
      const ground = stage(iso), off = (x, y) => iso.at(x, y) === ground;
      const shade = count(lit, (c, x, y) => sum(c) < sum(iso.rgb(x, y)) - 30 && spread(c) < 25, off);
      const edges = (p) => count(p, (c) => Math.max(...c) < 70);
      check(shade > 800, `4: --render casts ${shade} pixels of shadow on the ground, not a shadow`);
      check(edges(iso) > 200 && edges(lit) < 20, `4: --render leaves the edge lines: ${edges(lit)} near-black pixels, against ${edges(iso)} without it`);
    }

    // ---------- 5: the section and its Flip ----------
    // Open looks through to the shaded back wall. Solid fills the cut with
    // the block's unlit glTF colour, Hatched mixes that colour with darker lines.
    const blue = (c) => c[2] > c[0] + 60 && c[2] > c[1] + 40;
    const cut = ["--section", "y=10", "--ortho", "--style", "shaded", "--no-grid", "--no-axes"];
    const kept = shot("section", cut), flipped = shot("section-flip", [...cut, "--flip"]);
    const solid = shot("solid", [...cut, "--cut-faces", "solid"]), hatched = shot("hatched", [...cut, "--cut-faces", "hatched"]);
    if (kept && flipped && solid && hatched) {
      const fill = ([r, g, b]) => Math.abs(r - 203) <= 1 && r === g && Math.abs(b - 218) <= 1;
      const n = count(solid, fill), stripes = count(hatched, fill);
      check(n > 5000 && count(kept, fill) < n / 10, "5: Open and Solid do not show the interior and the body colour respectively");
      check(stripes > n / 4 && stripes < n * 0.95, "5: Hatched lacks the body colour or diagonal lines");
      check(count(kept, blue) < 50, "5: without --flip, the tower beyond the cut shows");
      check(count(flipped, blue) > 5000, "5: with --flip, the tower is missing");
    }

    // ---------- 6: a plate, a print test, and a print picked on its plate ----------
    // the bed is the panel's white; a and b are grey, outlined in near-black edges, t is red, and a picked print takes
    // the accent's blue. a is over four times the size of b, so picking a tints over four times as much
    const red = (c) => c[0] > c[1] + 80 && c[0] > c[2] + 70, tinted = (c) => c[2] > c[0] + 45 && c[2] > c[1] + 20;
    const bed = (c) => c[0] === 255 && c[1] === 255 && c[2] === 255, edge = (c) => Math.max(...c) < 70;
    const one = shot("plate-1", ["--plate", "1"]), test = shot("plate-test-1", ["--plate", "test 1"]);
    const a = shot("plate-print-a", ["--plate", "a"]), b = shot("plate-print-b", ["--plate", "Bee"]);
    if (one && test && a && b) {
      const n = (p) => ({ bed: count(p, bed), red: count(p, red), picked: count(p, tinted), edges: count(p, edge) });
      const [N1, NT, NA, NB] = [one, test, a, b].map(n), said = (x) => JSON.stringify(x);
      check(N1.bed > 20000 && N1.edges > 100 && N1.red < 20 && N1.picked < 20, `6: --plate 1 is not the bed with a and b on it, nothing picked: ${said(N1)}`);
      check(NT.bed > 20000 && NT.red > 300, `6: --plate "test 1" is not the red print test on its bed: ${said(NT)}`);
      check(NA.red < 20 && NB.red < 20 && NA.bed > 20000 && NB.bed > 20000, `6: --plate a or --plate Bee is not plate 1: ${said(NA)}, ${said(NB)}`);
      check(NB.picked > 150 && NA.picked > 2.5 * NB.picked, `6: --plate a (by name) and Bee (b's label) do not each pick that print alone: a ${said(NA)}, Bee ${said(NB)}`);
    }
    const none = run(["--plate", "nothing", "--out", path.join(tmp, "none.png")]);
    check(none.status !== 0 && /no plate or print called "nothing"; the plates are: 1 .+, test 1 .+; the prints on them: a, b, t/.test(none.stderr),
      `6: --plate nothing does not name the plates and the prints: ${none.stderr.trim()}`);
  }
} catch (e) {
  fails.push(`could not run: ${e.message.split("\n")[0]}`);
} finally {
  if (!keep) fs.rmSync(tmp, { recursive: true, force: true });
}
if (fails.length) { console.error("check-shot: FAILED\n  " + fails.join("\n  ")); process.exit(1); }
console.log("check-shot: ok" + (keep ? `; the model and pictures are in ${keep}` : ""));

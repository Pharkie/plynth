#!/usr/bin/env node
// Make the docs' screenshots again from the page as it is now, before each release (docs/development.md, Releasing).
// docs/screenshots.json lists every picture the docs show and how each is made; this makes the screenshots, and leaves
// the logos to brand/logo.py.
//
//     node scripts/docs-shots.mjs                       # every screenshot in the list
//     node scripts/docs-shots.mjs docs/screenshot.jpg   # that one
//
// A screenshot with a recipe below is drawn here: plynth serves its model, a headless browser opens the page at twice
// the pixel density, the recipe sets the page up as a person would, and the frame is shrunk into a JPEG. A frame whose
// model came out blank is taken again. One without a recipe runs its "make" command, when what it "needs" is here; the
// README's main picture is made so, by scripts/hero/make.sh, from the sofa console's model.
//
// Then look at every picture it lists before committing them: a picture that was made is not a picture that is right.
// Plain Node 22 or later, no dependencies, and Chrome, Chromium, Edge or Brave (PLYNTH_BROWSER names another).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { open, sleep } from "./drive-page.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MANIFEST = path.join(root, "docs", "screenshots.json");

// in the page: one of the motion buttons in the picked part's details, by its name
const motionButton = (name) => `[...document.querySelectorAll("#r-moves button")].find((b) => b.textContent === ${JSON.stringify(name)}).click()`;
const slider = (id, v) => `(() => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${v}; s.dispatchEvent(new Event("input")); })()`;

// how each screenshot is made: the model's folder as plynth is given it (NAME= names it in the Browser), the window in
// CSS pixels, the picture's own size, the theme, the page's address (view, zoom, pan and pick, as scripts/hero uses
// them), and what to do before the picture is taken
export const RECIPES = {
  "docs/screenshot.jpg": {
    model: "Example=example/out",
    size: [1280, 800], picture: [1600, 1000], theme: "dark",
    query: "view=1,-1.3,1.15&zoom=0.72&pan=-0.05,0.05&pick=Knob",
    async steps(p) {
      await p.ev(`document.getElementById("t-render").click()`);            // Render: shadows and finishes
      await p.ev(motionButton("Lid"));                                       // the picked Knob's Lid: the bar, stopped
      await p.ev(slider("j-0", 34));                                         // the lid lifted 34 mm
      for (const g of ["Box", "Board", "Lid"]) await p.ev(`__t.unfold(${JSON.stringify(g)})`);
      await p.ev(`__t.pick("Screws")`);                                      // their details, with the Lid motion
      await sleep(3000);                                                     // the shadows settle
    },
  },
};

// in the page: a captured frame shrunk to the picture's size, as a JPEG, and whether the view came out blank, one flat
// colour where the model should be, as a browser's capture of the 3D view sometimes is
const SHRINK = `async (b64, w, h) => {
  const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(Math.round(w / 3), Math.round(h / 4), Math.round(w / 2), Math.round(h / 2)).data, n = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = (d[i] & 0xf0) << 16 | (d[i + 1] & 0xf0) << 8 | (d[i + 2] & 0xf0); n.set(k, (n.get(k) || 0) + 1); }
  return { blank: Math.max(...n.values()) > (d.length / 4) * 0.9, jpeg: c.toDataURL("image/jpeg", 0.86).split(",")[1] };
}`;

async function draw(file, r) {
  const [name, dir] = r.model.includes("=") ? r.model.split("=") : [null, r.model];
  const p = await open((name ? name + "=" : "") + path.join(root, dir), { size: r.size, query: r.query, scale: 2, theme: r.theme });
  try {
    await r.steps(p);
    for (let i = 1; i <= 5; i++) {
      await p.ev("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");
      const png = (await p.send("Page.captureScreenshot", { format: "png" })).data;
      const got = await p.ev(`(${SHRINK})(${JSON.stringify(png)}, ${r.picture[0]}, ${r.picture[1]})`);
      if (!got.blank) {
        fs.writeFileSync(path.join(root, file), Buffer.from(got.jpeg, "base64"));
        return p.log;
      }
      console.error(`docs-shots: ${file}: frame ${i} came out blank; again`);
      await sleep(500);
    }
    throw new Error("every frame came out blank");
  } finally { p.stop(); }
}

const home = (f) => f.replace(/^~(?=\/)/, os.homedir());

async function main(args) {
  const list = JSON.parse(fs.readFileSync(MANIFEST, "utf8")).images.filter((m) => m.kind === "screenshot");
  const unknown = args.filter((a) => !list.some((m) => m.file === a));
  if (unknown.length) { console.error(`docs-shots: not a screenshot in docs/screenshots.json: ${unknown.join(", ")}`); process.exit(2); }
  const made = [], skipped = [], failed = [];
  for (const m of list.filter((m) => !args.length || args.includes(m.file))) {
    const r = RECIPES[m.file];
    try {
      if (r) {
        const log = await draw(m.file, r);
        if (log.length) console.error(`docs-shots: ${m.file}: the page logged:\n  ${log.join("\n  ")}`);
      } else if (m.needs && !fs.existsSync(home(m.needs))) {
        skipped.push(`${m.file}: needs ${m.needs}, not on this machine`);
        continue;
      } else {
        const run = spawnSync(m.make, { cwd: root, shell: true, stdio: "inherit" });
        if (run.status !== 0) throw new Error(`${m.make} stopped with code ${run.status}`);
      }
      made.push(`${m.file}  ${Math.round(fs.statSync(path.join(root, m.file)).size / 1024)} KB`);
    } catch (e) { failed.push(`${m.file}: ${e.message}`); }
  }
  if (made.length) console.log(`Made, so look at each before committing it:\n  ${made.join("\n  ")}`);
  if (skipped.length) console.log(`Not made:\n  ${skipped.join("\n  ")}`);
  if (failed.length) { console.error(`docs-shots: FAILED\n  ${failed.join("\n  ")}`); process.exit(1); }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

// Decode the PNG that the camera button actually downloads. Check the CLI output in the same way.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { box, glb, open } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-picture-"));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const file = path.join(dir, "picture.png");
let page;
try {
  const shape = box([-10, 10], [-10, 10], [-10, 10]);
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb([{ name: "box", box: shape }]));
  fs.writeFileSync(path.join(dir, "viewer.json"), "{}");
  execFileSync(process.execPath, [cli, "shot", dir, "--transparent", "--size", "600x400", "--out", file]);
  page = await open(dir, { size: [960, 640], scale: 1.5 });
  const { ev } = page;
  const click = id => ev('document.getElementById("' + id + '").click()');
  const visible = id => ev('!!document.getElementById("' + id + '").getClientRects().length');
  assert.deepEqual(await ev('[...document.querySelectorAll("#side button")].map(b => b.id)'),
    ["t-fit", "t-display", "o-png", "pngOpts", "b-info", "b-more"]);
  await click("b-info");
  assert(await visible("inspectBox"));
  await click("b-more");
  assert(!(await visible("inspectBox")) && await visible("b-undo"));
  await click("t-display");
  assert(!(await visible("morePop")) && await visible("group-View"));
  await ev('document.getElementById("tab-View").focus()');
  await page.key("ArrowRight", "ArrowRight", 39);
  assert(await visible("l-key") && !(await visible("group-View")));
  await ev('document.getElementById("l-key").focus()');
  await page.key("Escape", "Escape", 27);
  assert(!(await visible("dispPop")));
  assert.equal(await ev("document.activeElement.id"), "t-display");
  await click("t-display");
  await click("tab-Camera");
  assert(await visible("present"));
  await click("present");
  assert(await visible("end-present"));
  for (const id of ["hud", "side", "cubewrap", "units"]) assert(!(await visible(id)));
  await page.key("Escape", "Escape", 27);
  assert(await visible("hud"));
  assert.equal(await ev("document.activeElement.id"), "t-display");
  await page.key("p", "KeyP", 80);
  assert(await visible("end-present"));
  await click("end-present");
  assert(await visible("cubewrap"));
  await ev('window.inspectPNG = async (url) => {' +
    'const image = await createImageBitmap(await (await fetch(url)).blob());' +
    'const c = document.createElement("canvas"); c.width = image.width; c.height = image.height;' +
    'const ctx = c.getContext("2d", {willReadFrequently:true}); ctx.drawImage(image, 0, 0); image.close();' +
    'const a = (x,y) => ctx.getImageData(x,y,1,1).data[3];' +
    'return [c.width, c.height, a(0,0), a(c.width/2,c.height/2)]; }; void 0');
  const download = id => ev('new Promise((resolve,reject) => {' +
    'const original = HTMLAnchorElement.prototype.click;' +
    'HTMLAnchorElement.prototype.click = function() {HTMLAnchorElement.prototype.click = original;' +
    'window.inspectPNG(this.href).then(resolve,reject);};' +
    'document.getElementById("' + id + '").click();})');
  const setSize = n => ev('document.querySelector("[data-pixels=\\\"' + n + '\\\"]").click()');
  assert.deepEqual(await ev('inspectPNG("data:image/png;base64,' + fs.readFileSync(file).toString("base64") + '")'), [600, 400, 0, 255]);
  await click("pngOpts");
  assert(await visible("save-png") && !(await visible("dispPop")));
  await setSize(3840);
  await click("transparent");
  assert.deepEqual(await download("save-png"), [3840, 2560, 0, 255]);
  assert.deepEqual(await ev('[document.querySelector("#stage canvas").width,document.querySelector("#stage canvas").height]'), [1440, 960]);
  await click("pngOpts");
  await click("transparent");
  await setSize(2048);
  assert.deepEqual(await download("o-png"), [2048, 1365, 255, 255]);
  await click("pngOpts");
  await setSize(0);
  assert.deepEqual(await download("o-png"), [1440, 960, 255, 255]);
  assert.deepEqual(page.log, []);
  console.log("check-picture: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

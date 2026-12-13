// Real browser render and decode, including an exploded moving part.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { box, glb, open, sleep, until } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-movie-"));
let p;
try {
  fs.writeFileSync(path.join(dir, "assembly.glb"), glb([
    { name: "cap", box: box([8, 18], [-4, 4], [5, 10]) },
    { name: "base", box: box([-18, -8], [-8, 8], [0, 8]) },
  ]));
  fs.writeFileSync(path.join(dir, "viewer.json"), JSON.stringify({ motions: [
    { label: "Press", nodes: ["cap"], joints: [{ slide: [0, 0, -1] }], frames: [[0, 0], [400, 3], [800, 0]] },
  ] }));
  p = await open(dir, { size: [1240, 850] });
  const { ev } = p, click = id => ev('document.getElementById("' + id + '").click()');
  for (const id of ["spin-speed", "movie-speed"]) {
    assert.deepEqual(await ev('((s)=>[s.min,s.max,s.value])(document.getElementById("' + id + '"))'), ["3", "20", "10"]);
  }
  await ev('document.getElementById("spin-speed").value="3"; document.getElementById("spin-speed").oninput()');
  assert.equal(await ev('document.getElementById("movie-speed").value'), "3");
  await ev('document.getElementById("movie-speed").value="20"; document.getElementById("movie-speed").oninput()');
  assert.equal(await ev('document.getElementById("spin-speed").value'), "20");
  await click("t-display"); await click("tab-Lighting");
  for (const key of ["key", "fill", "amb"]) {
    const slider = 'document.getElementById("l-' + key + '")';
    const value = await ev(slider + ".value");
    await click("mute-" + key);
    assert(await ev(slider + ".disabled"));
    await click("mute-" + key);
    assert.deepEqual(await ev("[" + slider + ".disabled," + slider + ".value]"), [false, value]);
  }
  await click("t-display");
  await click("t-explode"); await sleep(850); await click("t-turn"); await click("t-play");
  assert(await ev('["t-turn","t-play","t-explode"].every(id=>document.getElementById(id).ariaPressed==="true")'));
  await click("pngOpts");
  assert(await ev('!document.getElementById("movie-options").hidden'));
  await click("movie-cycle"); await click("save-movie");
  await click("cancel-film");
  const wait = () => until("MP4 export", () => ev('!document.getElementById("film-progress").open'), 90000);
  await wait();
  assert(await ev('document.getElementById("tag").textContent.includes("cancelled")'));
  await click("t-turn"); await click("pngOpts"); await click("capture-movie");
  await ev('for (const [id, on] of [["movie-play",true],["movie-turn",false],["movie-cycle",true]]) {const b=document.getElementById(id); if ((b.ariaPressed==="true")!==on) b.click()}');
  await ev('HTMLAnchorElement.prototype.click = function(){window.savedMovie=this.href}; void 0');
  await click("save-movie"); await wait();
  assert(await ev("!!window.savedMovie"), await ev('document.getElementById("tag").textContent'));
  const result = await ev(`new Promise((resolve,reject)=>{
    const v=document.createElement("video");
    v.onloadeddata=()=>resolve([v.videoWidth,v.videoHeight,v.duration]);
    v.onerror=()=>reject(new Error(v.error.message));
    v.src=window.savedMovie;
  })`);
  assert.deepEqual(result.slice(0,2), [1920,1080]);
  assert(Math.abs(result[2] - 1.05) < 0.04);
  assert(await ev('document.getElementById("t-explode").ariaPressed==="true"'));
  assert.deepEqual(p.log, []);
  console.log("check-movie: ok");
} finally {
  p?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

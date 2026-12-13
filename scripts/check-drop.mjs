// Drop a FileList on the live viewer and on a second preview, without a project upload.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zip } from "../lib/mesh.js";
import { box, glb, open, stl, until } from "./drive-page.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-drop-"));
const shape = box([0, 10], [0, 20], [0, 30]);
const model = name => glb([{ name, box: shape }]);
let page;
try {
  fs.writeFileSync(path.join(dir, "assembly.glb"), model("original"));
  fs.writeFileSync(path.join(dir, "viewer.json"), "{}");
  page = await open(dir);
  const { ev } = page;
  await ev(`
    __t.pick("Original");
    window.previewFrame = () => [...document.querySelectorAll("#preview iframe")].find(f => f.style.visibility === "visible");
    window.previewTree = () => previewFrame()?.contentDocument.querySelector("#tree")?.textContent;
    window.dropFiles = (files) => {
      const target = previewFrame()?.contentWindow || window;
      const dt = new target.DataTransfer();
      for (const [name, bytes] of files) dt.items.add(new target.File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], name));
      return !target.dispatchEvent(new target.DragEvent("drop", {dataTransfer: dt, cancelable: true}));
    };`);
  async function drop(files, expected) {
    const input = Object.entries(files).map(([name, bytes]) => [name, Buffer.from(bytes).toString("base64")]);
    assert.ok(await ev("dropFiles(" + JSON.stringify(input) + ")"));
    if (expected) await until("preview " + expected, () => ev(`previewTree()?.includes("${expected}")`), 20000);
  }
  await drop({ "notes.txt": "no mesh" });
  assert.match(await ev("document.querySelector('#tag').textContent"), /notes.txt.*GLB/);
  await drop({ "blank.obj": "" });
  assert.match(await ev("document.querySelector('#tag').textContent"), /blank.obj is empty/);
  await drop({ "part.step": "CAD" });
  assert.match(await ev("document.querySelector('#tag').textContent"), /conversion/);
  await drop({ "part.glb": model("replacement") }, "Replacement");
  assert.match(await ev("document.querySelector('#preview small').textContent"), /not watched/);
  await drop({ "bad.glb": "broken" });
  await until("failed preview", () => ev('previewFrame()?.contentDocument.querySelector("#tag").textContent.includes("bad.glb")'));
  assert.match(await ev('previewFrame().contentDocument.querySelector("#tag").textContent'), /Export the model again/);
  assert.match(await ev("previewTree()"), /Replacement/);
  await drop({ "lid.obj": "o lid\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n" }, "Lid");
  await drop({ "left.stl": stl(shape), "right.STL": stl(shape) }, "Right");
  assert.match(await ev("previewTree()"), /Left/);
  const archive = zip([["3D/3dmodel.model", `<model><resources><object id="1" name="Ring"><mesh>
    <vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices>
    <triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>`]]);
  await drop({ "ring.3mf": archive }, "Ring");
  const data = model("wheel"), end = 20 + data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, end));
  json.buffers[0].uri = "wheel%201.bin";
  await drop({ "wheel.gltf": JSON.stringify(json) });
  await until("missing glTF buffer", () => ev('previewFrame()?.contentDocument.querySelector("#tag").textContent.includes("wheel 1.bin")'));
  assert.match(await ev("previewTree()"), /Ring/);
  await drop({ "wheel.gltf": JSON.stringify(json), "wheel 1.bin": data.subarray(end + 8) }, "Wheel");
  await ev('document.querySelector("#preview button").click()');
  await until("original model", () => ev('!document.querySelector("#preview iframe")'));
  assert.deepEqual(await ev("__t.rows()"), [{ name: "Original", off: false, picked: true }]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["assembly.glb", "viewer.json"]);
  assert.deepEqual(page.log, []);
  console.log("check-drop: ok");
} catch (e) {
  console.error(page?.log, await page?.ev(`[document.querySelector("#tag").textContent, document.querySelector("#preview").outerHTML, document.querySelector("#preview iframe")?.contentDocument?.querySelector("#loading")?.textContent, previewTree()]`)); throw e;
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

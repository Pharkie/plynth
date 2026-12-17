// Export via both routes, then navigate to file:// in an offline browser. Nothing beside the HTML should be needed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { box, glb, open, stl, until } from "./drive-page.mjs";
import { share } from "../lib/share.js";
import { unzip, zip } from "../lib/mesh.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-share-"));
const cli = fileURLToPath(new URL("../bin/plynth", import.meta.url));
const file = f => path.join(dir, f);
const write = (f, data) => fs.writeFileSync(file(f), data);
const run = (model, out) => execFileSync(process.execPath, [cli, "share", model, "--out", file(out)], { stdio: "pipe" });
const snapshot = html => JSON.parse(html.match(/<script type="application\/json" id="snapshot">(.+?)<\/script>/)[1]);
const decode = url => Buffer.from(url.split(",")[1], "base64");
const parts = [{ name: "base", box: box([0, 20], [0, 20], [0, 10]) }, { name: "lid", box: box([0, 20], [0, 20], [10, 12]) }];
const assembly = glb(parts);
let page;
try {
  write("assembly.glb", assembly);
  write("viewer.json", JSON.stringify({
    labels: { lid: "Cover" }, title: "Box </script><script>bad()</script>",
    images: [{ part: "lid", file: "label.png", at: [10, 10, 12], normal: [0, 0, 1], up: [0, 1, 0], size: [10, 10] }],
    prints: [{ file: "private.stl" }], drawings: [{ file: "private.svg" }], surfaces: "private.json", notes: "private-remark",
  }));
  write("label.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  write("plynth.json", '{"printer":"private-printer"}');
  run(dir, "copy.html");
  const html = fs.readFileSync(file("copy.html"), "utf8");
  assert.throws(() => run(dir, "copy.html"), /EEXIST/);
  assert(!html.includes(dir) && !html.includes("<script>bad()"));
  assert(html.includes("three.js authors") && html.includes("Arjun Barrett"));
  const copy = snapshot(html);
  assert(!JSON.stringify(copy.options).includes("private"));
  assert.deepEqual(copy.options.labels, { lid: "Cover" });
  assert.deepEqual(Object.keys(copy.urls).sort(), ["assembly.glb", "label.png"]);
  assert.deepEqual(decode(copy.urls["assembly.glb"]), assembly);

  const offset = 20 + assembly.readUInt32LE(12);
  const json = JSON.parse(assembly.toString("utf8", 20, offset));
  write("box data.bin", assembly.subarray(offset + 8));
  for (const uri of ["../outside.bin", "https://example.org/a.bin"]) {
    json.buffers[0].uri = uri;
    write("box.gltf", JSON.stringify(json));
    await assert.rejects(share({ path: dir, name: "box", files: ["box.gltf"] }), /model folder|local glTF/);
  }
  json.buffers[0].uri = "box%20data.bin";
  write("box.gltf", JSON.stringify(json));
  run(file("box.gltf"), "gltf.html");
  fs.unlinkSync(file("box data.bin"));
  write("body.stl", stl(parts[0].box));
  run(file("body.stl"), "mesh.html");
  write("plate.3mf", zip([["3D/3dmodel.model", "<model/>"], ["Metadata/plate.gcode", "omit"]]));
  const plate = snapshot(await share({ path: dir, name: "plate", files: ["plate.3mf"] }));
  assert.deepEqual([...unzip(decode(plate.urls["plate.3mf"])).keys()], ["3D/3dmodel.model"]);

  page = await open(file("assembly.glb"));
  const base = await page.ev("location.origin");
  assert.equal((await fetch(base + "/share?f=unknown")).status, 404);
  const r = await fetch(base + "/share?f=assembly.glb");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-disposition"), /attachment; filename="assembly.html"/);
  assert.deepEqual(snapshot(await r.text()).options, {});
  assert(await page.ev('!document.getElementById("b-share").hidden'));
  await page.send("Network.enable");
  await page.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  for (const [name, label] of [["copy.html", "Cover"], ["gltf.html", "Lid"], ["mesh.html", "Body"]]) {
    const url = pathToFileURL(file(name)).href;
    await page.send("Page.navigate", { url });
    await until("offline " + name, () => page.ev('location.href===' + JSON.stringify(url) +
      ' && !!document.getElementById("loading")?.hidden').catch(() => false));
    assert((await page.ev('document.getElementById("tree").textContent')).includes(label));
    assert(await page.ev('document.getElementById("b-share").hidden && document.getElementById("b-photos").hidden && ["b-printer","p-monitor","printerPanel"].every(id => document.getElementById(id).hidden)'));
    assert.deepEqual(await page.ev('performance.getEntriesByType("resource").filter(r=>! /^(data|blob):/.test(r.name)).map(r=>r.name)'), []);
    assert.deepEqual(page.log, []);
  }
  console.log("check-share: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

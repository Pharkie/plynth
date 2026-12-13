// Exercise the mesh loaders in the same browser, with the same import map as the viewer.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { box, glb, open, stl } from "./drive-page.mjs";
import { zip } from "../lib/mesh.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-mesh-"));
const write = (name, data) => fs.writeFileSync(path.join(dir, name), data);

async function inspect(folder, files) {
  const { loadMeshes } = await import("./mesh-input.mjs");
  const { Box3 } = await import("three");
  const urls = files.map((f) => "f/" + encodeURIComponent(folder) + "/" + encodeURIComponent(f) + "?v=1");
  const { scene, parser } = await loadMeshes(urls, files);
  scene.rotation.x = Math.PI / 2;
  scene.scale.setScalar(1000);
  scene.updateMatrixWorld(true);
  return scene.children[0].children.map((m) => {
    const { min, max } = new Box3().setFromObject(m);
    return {
      name: parser.json.nodes[parser.associations.get(m).nodes].name,
      bounds: [...min, ...max].map((v) => +v.toFixed(4)),
      colour: m.material.color.getHexString(),
    };
  });
}

let page;
try {
  const shape = box([1, 2], [2, 4], [-3, 8]);
  write("assembly.glb", glb([{ name: "test", box: shape }]));
  write("viewer.json", "{}");
  write("left arm.STL", stl(shape));
  write("right_arm.stl", stl(shape));
  write("parts.obj", "v 1 2 3\nv 4 5 6\nv 1 5 3\no tab\nf 1 2 3\no tab\nf -1 -2 -3\n");
  write("blank.obj", "# No faces\n");
  write("fixture.3mf", zip([
    ["_rels/.rels", '<Relationships><Relationship Target="/3D/main.model"/></Relationships>'],
    ["3D/main.model", `<model unit="inch"><resources>
      <object id="1"><components xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
      <component p:path="/3D/Objects/part.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 1 0"/>
      </components></object></resources>
      <build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 1 0 0"/></build></model>`],
    ["3D/Objects/part.model", `<model unit="inch"><resources>
      <basematerials id="2"><base displaycolor="#FF1234"/></basematerials>
      <object id="1" name="Red &amp; blue" pid="2" pindex="0"><mesh><vertices>
      <vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="0" z="1"/>
      </vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources></model>`],
  ]));
  for (const f of process.argv.slice(2)) fs.copyFileSync(f, path.join(dir, path.basename(f)));
  page = await open(dir);
  const load = (...files) => page.ev(`(${inspect})(${JSON.stringify(path.basename(dir))},${JSON.stringify(files)})`);
  const stls = await load("left arm.STL", "right_arm.stl");
  assert.deepEqual(stls.map((m) => m.name), ["left arm", "right_arm"]);
  assert.deepEqual(stls[0].bounds, [1, 2, -3, 2, 4, 8]);
  const obj = await load("parts.obj");
  assert.deepEqual(obj.map((m) => m.name), ["tab", "tab 2"]);
  assert.deepEqual(obj[1].bounds, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(await load("fixture.3mf"), [{ name: "Red & blue", bounds: [25.4, 25.4, 0, 50.8, 25.4, 25.4], colour: "ff1234" }]);
  await assert.rejects(load("blank.obj"), /blank.obj: no loadable triangle meshes/);
  for (const f of process.argv.slice(2)) console.log(path.basename(f), await load(path.basename(f)));
  assert.deepEqual(page.log, []);
  console.log("check-mesh-input: ok");
} finally {
  page?.stop();
  fs.rmSync(dir, { force: true, recursive: true });
}

// STL, OBJ and 3MF join the GLB path before the tree, finishes and inspection tools.
import * as THREE from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

export async function loadMeshes(urls, names) {
  const scene = new THREE.Group(), mm = new THREE.Group();
  // The viewer converts the scene from Y-up metres. Keep this transform on
  // its child so it cancels that conversion without changing part coordinates.
  scene.add(mm);
  mm.rotation.x = -Math.PI / 2;
  mm.scale.setScalar(0.001);
  const associations = new Map([[mm, { nodes: 0 }]]), nodes = [{}], used = new Set();
  function add(mesh, stem) {
    const base = mesh.name.trim() || stem || "Part";
    let name = base, n = 1;
    while (used.has(name)) name = base + " " + (++n);
    used.add(name);
    mesh.name = name;
    const g = mesh.geometry;
    if (!g.attributes.position?.count || !g.attributes.position.array.every(Number.isFinite))
      throw new Error("missing or invalid vertices");
    if (!g.attributes.normal) g.computeVertexNormals();
    // The viewer assigns one finish per body. OBJ can give a body several
    // materials, while STL and OBJ sometimes carry colour on vertices.
    if (Array.isArray(mesh.material)) mesh.material = mesh.material[0];
    if (g.attributes.color) mesh.material.color.fromBufferAttribute(g.attributes.color, 0);
    associations.set(mesh, { nodes: nodes.length });
    nodes.push({ name, mesh: mm.children.length });
    mm.add(mesh);
  }
  for (const [i, url] of urls.entries()) {
    const file = names[i], stem = file.replace(/\.[^.]+$/, "");
    const before = mm.children.length;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("HTTP " + response.status);
      if (/\.stl$/i.test(file)) {
        const geometry = new STLLoader().parse(await response.arrayBuffer());
        geometry.computeVertexNormals();  // some exports write zero normals
        add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()), stem);
      } else if (/\.obj$/i.test(file)) {
        const { OBJLoader } = await import("three/addons/loaders/OBJLoader.js");
        const obj = new OBJLoader().parse(await response.text());
        for (const mesh of [...obj.children]) if (mesh.isMesh) add(mesh, stem);
      } else if (/\.3mf$/i.test(file)) {
        await read3MF(await response.arrayBuffer(), (mesh) => add(mesh, stem));
      } else throw new Error("unknown mesh format");
      if (mm.children.length === before) throw new Error("no loadable triangle meshes");
    } catch (e) { throw new Error(file + ": " + (e.message || e)); }
  }
  return { scene, parser: { associations, json: { nodes } } };
}

// Three r160's 3MF loader ignores units and resolves IDs across the entire
// archive. In slicer projects each component file can have its own object 1.
// Resolve the build here, preserving those scopes and the placement of each
// instance. Read the first material per body as the viewer does for glTF.
async function read3MF(buffer, add) {
  const { unzipSync } = await import("three/addons/libs/fflate.module.js");
  const files = unzipSync(new Uint8Array(buffer)), models = new Map();
  const decoder = new TextDecoder();
  function xml(path) {
    if (!files[path]) throw new Error("missing " + path);
    const doc = new DOMParser().parseFromString(decoder.decode(files[path]), "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("invalid XML in " + path);
    return doc;
  }
  function model(path) {
    if (!models.has(path)) {
      const doc = xml(path);
      const resources = new Map([...doc.querySelectorAll("resources > [id]")].map((n) => [n.getAttribute("id"), n]));
      models.set(path, { doc, resources });
    }
    return models.get(path);
  }
  const target = files["_rels/.rels"] && xml("_rels/.rels").querySelector('Relationship[Target$=".model" i]')?.getAttribute("Target");
  const root = (target || "3D/3dmodel.model").replace(/^\//, "");
  const { doc } = model(root);
  const units = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
  const unit = doc.documentElement.getAttribute("unit") || "millimeter";
  if (!Number.isFinite(units[unit])) throw new Error("unknown 3MF unit " + unit);
  const scale = new THREE.Matrix4().makeScale(units[unit], units[unit], units[unit]);
  function build(item, path, parent, name, depth) {
    if (depth > 64) throw new Error("too many nested components");
    const other = item.getAttribute("p:path");
    if (other) path = other.startsWith("/") ? other.slice(1) : path.slice(0, path.lastIndexOf("/") + 1) + other;
    const { resources } = model(path);
    const id = item.getAttribute("objectid"), object = resources.get(id);
    if (!object) throw new Error("missing object " + id + " in " + path);
    name = object.getAttribute("name") || name;
    let matrix = parent;
    if (item.hasAttribute("transform")) {
      const a = item.getAttribute("transform").trim().split(/\s+/).map(Number);
      if (a.length !== 12 || !a.every(Number.isFinite)) throw new Error("invalid transform");
      matrix = parent.clone().multiply(new THREE.Matrix4().set(
        a[0], a[3], a[6], a[9], a[1], a[4], a[7], a[10], a[2], a[5], a[8], a[11], 0, 0, 0, 1));
    }
    for (const child of object.querySelectorAll("components > component")) build(child, path, matrix, name, depth + 1);
    const body = object.querySelector("mesh");
    if (!body) return;
    const vertices = body.querySelectorAll("vertex"), faces = body.querySelectorAll("triangle");
    if (!faces.length) throw new Error("empty mesh in object " + id);
    const positions = new Float32Array(vertices.length * 3), indices = new Uint32Array(faces.length * 3);
    vertices.forEach((v, i) => {
      positions[3*i] = parseFloat(v.getAttribute("x"));
      positions[3*i+1] = parseFloat(v.getAttribute("y"));
      positions[3*i+2] = parseFloat(v.getAttribute("z"));
    });
    faces.forEach((f, i) => {
      for (let k = 0; k < 3; k++) {
        const v = Number(f.getAttribute("v" + (k + 1)) ?? NaN);
        if (!Number.isInteger(v) || v < 0 || v >= vertices.length) throw new Error("invalid triangle in object " + id);
        indices[3*i+k] = v;
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.applyMatrix4(matrix);
    const palette = resources.get(faces[0].getAttribute("pid") ?? object.getAttribute("pid"));
    const swatch = palette?.children[Number(faces[0].getAttribute("p1") ?? object.getAttribute("pindex"))];
    const hex = swatch?.getAttribute("displaycolor") || swatch?.getAttribute("color");
    const material = new THREE.MeshStandardMaterial();
    if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) {
      material.color.set(hex.slice(0, 7));
      if (hex.length === 9) material.opacity = parseInt(hex.slice(7), 16) / 255;
      material.transparent = material.opacity < 1;
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    add(mesh);
  }
  for (const item of doc.querySelectorAll("build > item")) build(item, root, scale, "", 0);
}

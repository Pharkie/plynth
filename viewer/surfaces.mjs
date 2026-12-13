// Optional CAD faces, in the same assembled millimetres as viewer.json's joints.
// Nothing here changes the rendered meshes, their materials or the clash checks.
import * as THREE from "three";

export async function read(file, folder, glb) {
  if (typeof file !== "string" || !/^[^/\\]+\.json$/i.test(file)) throw new Error("expected a local JSON filename");
  const r = await fetch(folder + encodeURIComponent(file) + "?" + Date.now());
  if (!r.ok) throw new Error(file + " returned HTTP " + r.status);
  const data = await r.json();
  if (data?.version !== 1 || !data.parts || typeof data.parts !== "object" || Array.isArray(data.parts))
    throw new Error("expected version 1 and a parts object");
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", glb));
  if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== data.glb_sha256)
    throw new Error(file + " does not match assembly.glb");
  return data.parts;
}

const titles = { plane: "Plane", cylinder: "Cylinder", cone: "Cone", sphere: "Sphere", torus: "Torus" };
const point = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const direction = v => point(v) && Math.hypot(...v) > 0;
const positive = n => Number.isFinite(n) && n > 0;
function valid(s) {
  if (!point(s.point) || !Object.hasOwn(titles, s.type)) return false;
  if (s.type === "plane") return direction(s.normal);
  if (s.type !== "sphere" && !direction(s.axis)) return false;
  if (s.type === "cone") return positive(s.half_angle) && s.half_angle < 90;
  return positive(s.radius) && (s.type !== "torus" || positive(s.minor_radius));
}

// A build123d primitive usually is one face. If an exporter packed several
// together, give Measure separate geometry for the ranges, including gaps.
function slice(mesh, rec, first, end) {
  const g = mesh.geometry, geometry = new THREE.BufferGeometry();
  for (const key of ["position", "normal"]) {
    const src = g.attributes[key];
    if (!src) continue;
    const dst = new THREE.BufferAttribute(new Float32Array((end - first) * 9), 3);
    for (let i = first * 3; i < end * 3; i++) {
      const j = g.index ? g.index.getX(i) : i;
      dst.setXYZ(i - first * 3, src.getX(j), src.getY(j), src.getZ(j));
    }
    geometry.setAttribute(key, dst);
  }
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  return { geometry, matrixWorld: mesh.matrixWorld, source: mesh, userData: { rec } };
}

const ranges = new WeakMap(), surfaces = new WeakMap();
export function bind(rec, meshes, entries, modelMatrix) {
  const counts = meshes.map(m => (m.geometry.index || m.geometry.attributes.position).count / 3);
  const total = counts.reduce((n, c) => n + c, 0);
  let last = 0;
  if (!Array.isArray(entries)) throw new Error("expected an array of faces");
  for (const s of entries) {
    if (!Number.isSafeInteger(s?.start) || !Number.isSafeInteger(s.count) || s.start < last ||
        s.count <= 0 || s.start + s.count > total || !valid(s)) throw new Error("invalid surface or triangle range");
    last = s.start + s.count;
  }
  let i = 0, start = 0;
  rec.measureFaces = [];
  meshes.forEach((mesh, index) => {
    const count = counts[index], parts = [];
    let at = start;
    while (at < start + count) {
      const s = entries[i], active = s && s.start <= at;
      const end = Math.min(start + count, active ? s.start + s.count : s?.start ?? Infinity);
      const face = at === start && end === start + count ? mesh : slice(mesh, rec, at - start, end - start);
      if (active) {
        // Convert model-space parameters to the mesh at rest. The current
        // matrix then includes rotate_z, posing and individual exploded pieces.
        const rest = mesh.matrixWorld.clone().invert().multiply(modelMatrix);
        surfaces.set(face, { s, rest });
        if (end === s.start + s.count) i++;
      }
      rec.measureFaces.push(face);
      parts.push({ face, end: end - start });
      at = end;
    }
    if (parts.length > 1) ranges.set(mesh, parts);
    start += count;
  });
}
export function faceAt(mesh, triangle) {
  return ranges.get(mesh)?.find(r => triangle < r.end)?.face || mesh;
}
export function clearFace(mesh) {
  mesh.userData.face = null;
  for (const { face } of ranges.get(mesh) || []) face.userData.face = null;
}

const mm = x => x.toFixed(3) + " mm";
const degrees = x => x.toFixed(2) + "°";
export function describe(face) {
  const data = surfaces.get(face);
  if (!data) return null;
  const { s, rest } = data, m = face.matrixWorld.clone().multiply(rest);
  const p = new THREE.Vector3(...s.point).applyMatrix4(m), plane = s.type === "plane";
  const dir = s.type === "sphere" ? null : new THREE.Vector3(...(plane ? s.normal : s.axis)).transformDirection(m);
  const rows = [];
  if (s.type === "cylinder" || s.type === "sphere") rows.push(["CAD radius", mm(s.radius)], ["CAD diameter", mm(2 * s.radius)]);
  if (s.type === "torus") rows.push(["CAD major radius", mm(s.radius)], ["CAD minor radius", mm(s.minor_radius)]);
  if (s.type === "cone") rows.push(["CAD half-angle", degrees(s.half_angle)]);
  const area = positive(s.area) ? s.area : null;
  if (area) rows.push(["CAD area", area.toFixed(2) + " mm²"]);
  return { title: titles[s.type], plane, dir, p, rows, area };
}

// Supporting planes and infinite axes, distinct from the distance between
// bounded mesh faces. Angles use the smaller angle, independent of orientation.
export function compare(a, b) {
  const delta = b.p.clone().sub(a.p), rows = [];
  if (!a.dir || !b.dir) {
    const other = a.dir ? a : b;
    if (!other.dir) return [["CAD centres", mm(delta.length())]];
    return other.plane ? [["CAD centre to plane", mm(Math.abs(delta.dot(other.dir)))]]
      : [["CAD centre to axis", mm(delta.cross(other.dir).length())]];
  }
  const n = a.dir.clone().cross(b.dir), parallel = n.length() < 1e-10;
  const angle = THREE.MathUtils.radToDeg(Math.atan2(n.length(), Math.abs(a.dir.dot(b.dir))));
  if (a.plane && b.plane) {
    if (parallel) rows.push(["CAD plane distance", mm(Math.abs(delta.dot(a.dir)))]);
  } else if (!a.plane && !b.plane) {
    const d = parallel ? delta.cross(a.dir).length() : Math.abs(delta.dot(n.normalize()));
    rows.push(["CAD axis distance", mm(d)]);
  } else if (Math.abs(a.dir.dot(b.dir)) < 1e-10) {
    rows.push(["CAD axis to plane", mm(Math.abs(delta.dot(a.plane ? a.dir : b.dir)))]);
  }
  rows.push(["CAD angle", degrees(a.plane === b.plane ? angle : 90 - angle)]);
  return rows;
}

// Pictures on parts: viewer.json's "images". Each is a PNG or JPEG in the model's folder, laid on a plane the build
// states in the model's frame, and projected along that plane's normal onto the faces of one part (or of every part in
// a group) that look its way, as a slide projector would. The page turns that into the part's own UVs once, at load,
// so the picture stays on the part when it is exploded, played, posed or dragged. Plain functions, no three.js, so the
// checks run them in Node.
export const IMAGE_FILE = /\.(png|jpe?g)$/i;
export const FACING = 0.5;                 // a face takes the picture when it looks within 60 degrees of the plane's normal

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return l > 1e-9 ? a.map((x) => x / l) : null; };
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const SHAPE = '{"part": "dial", "file": "dial.png", "at": [x, y, z], "normal": [x, y, z], "up": [x, y, z], "size": [w, h]}';

// viewer.json's options to { list: [{ part, file, at, normal, up, right, size, glow }], refused: [why, ...] }. A file
// must be in the folder, or a folder inside it. "up" need not be square to "normal": the part of it that is, is used
export function imageList(o) {
  const list = [], refused = [], imgs = o && o.images;
  if (imgs === undefined) return { list, refused };
  if (!Array.isArray(imgs)) return { list, refused: [`"images" is a list: [${SHAPE}]`] };
  for (const d of imgs) {
    const file = d && typeof d.file === "string" ? d.file.trim() : "", name = file || JSON.stringify(d);
    const n = d && vec3(d.normal) ? unit(d.normal) : null;
    const up = n && vec3(d.up) ? unit(sub(d.up, n.map((x) => x * dot(d.up, n)))) : null;
    const why = !d || typeof d.part !== "string" || !d.part.trim() || !file ? `${name}: an image is ${SHAPE}`
      : /^([a-z]:|[\\/])/i.test(file) || file.split(/[\\/]/).includes("..") ? `${file}: an image must be in the model's folder`
      : !IMAGE_FILE.test(file) ? `${file}: an image is a PNG or JPEG`
      : !vec3(d.at) || !vec3(d.normal) || !vec3(d.up) ? `${file}: "at", "normal" and "up" are each [x, y, z]`
      : !n || !up ? `${file}: "normal" must not be 0, and "up" must not point along it`
      : !(Array.isArray(d.size) && d.size.length === 2 && d.size.every((v) => Number.isFinite(v) && v > 0)) ? `${file}: "size" is [width, height] in mm, both above 0`
      : d.glow !== undefined && !(Number.isFinite(d.glow) && d.glow >= 0 && d.glow <= 1) ? `${file}: "glow" is from 0 to 1`
      : null;
    if (why) refused.push(why);
    else list.push({ part: d.part.trim(), file, at: d.at, normal: n, up, right: cross(up, n), size: d.size, glow: d.glow || 0 });
  }
  return { list, refused };
}

// the image for a part: its own, else the nearest group above it that has one. names: the part's name, then each
// group's above it in turn
export function imageFor(list, names) {
  for (const n of names) { const im = list.find((x) => x.part === n); if (im) return im; }
  return null;
}

// a point in the model's frame to its place on the image: [u, v], each 0 to 1 across it, u to the right and v up as
// seen looking at the plane from in front, against its normal
export function imageUV(img, p) {
  const d = sub(p, img.at);
  return [0.5 + dot(d, img.right) / img.size[0], 0.5 + dot(d, img.up) / img.size[1]];
}

// one mesh's UVs, and which of its vertices take the picture. pos, and nor where the mesh has normals, are flat
// arrays already in the model's frame; idx is its triangles' vertex indices, or null. A triangle faces the plane by its
// vertices' normals, or by its winding where there are none. A vertex takes the picture when a triangle using it faces
// the plane, and the page draws the picture only on a triangle all three of whose vertices take it, so a side face
// that shares an edge with the front stays the part's own colour
export function project(img, pos, nor, idx) {
  const n = pos.length / 3, uv = new Float32Array(n * 2), on = new Float32Array(n);
  const P = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], N = (i) => [nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]];
  for (let i = 0; i < n; i++) { const [u, v] = imageUV(img, P(i)); uv[2 * i] = u; uv[2 * i + 1] = v; }
  const T = idx ? idx.length : n;
  for (let t = 0; t + 2 < T; t += 3) {
    const k = idx ? [idx[t], idx[t + 1], idx[t + 2]] : [t, t + 1, t + 2];
    const fn = nor ? k.map(N).reduce((s, x) => [s[0] + x[0], s[1] + x[1], s[2] + x[2]]) : cross(sub(P(k[1]), P(k[0])), sub(P(k[2]), P(k[0])));
    const l = Math.hypot(...fn);
    if (l > 0 && dot(fn, img.normal) / l >= FACING) for (const i of k) on[i] = 1;
  }
  return { uv, on };
}

// the shader change that draws it: where a fragment's triangle takes the picture and it falls inside the picture, the
// picture's colour over the part's own by its alpha, and, with glow, the picture lighting itself as a backlit dial does.
// Everywhere else the part is drawn as before, so the pick and clash tints still show on it
export const VERTEX = ["#include <common>", "#include <common>\nattribute float plynthImage;\nvarying float vPlynthImage;",
  "#include <uv_vertex>", "#include <uv_vertex>\nvPlynthImage = plynthImage;"];
export const FRAGMENT = ["#include <common>", "#include <common>\nuniform float plynthGlow;\nvarying float vPlynthImage;",
  "#include <map_fragment>", `#ifdef USE_MAP
if (vPlynthImage > 0.999 && all(greaterThanEqual(vMapUv, vec2(0.0))) && all(lessThanEqual(vMapUv, vec2(1.0)))) {
  vec4 plynthTexel = texture2D(map, vMapUv);
  diffuseColor.rgb = mix(diffuseColor.rgb, plynthTexel.rgb, plynthTexel.a);
  totalEmissiveRadiance += plynthTexel.rgb * plynthTexel.a * plynthGlow;
}
#endif`];

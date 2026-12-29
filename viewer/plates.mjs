// The print plates: a project's print files grouped onto the fewest bed-sized plates, and laid out on each.
// Shared by the page and by plynth, which writes each plate's 3MF and slices it, so both see the same plates.
// Plain JavaScript, no dependencies; docs/file-formats.md (viewer.json's prints and plates, and plynth.json) is the schema.
//
// Three ways a project says what goes where, the strongest first:
//   1. plates, declared in plynth.json or viewer.json: each plate's parts, with or without their place on the bed;
//   2. a print's "plate": the name of the plate it goes on, which plynth lays out;
//   3. nothing: plynth puts together prints of the same filament and plate settings, never a test with anything,
//      and packs each group onto the fewest plates.
// A print with "plate": false is not printed, and is listed as such.
// One filament a plate: a filament change costs purge and time, and some printers cannot change at all. A plate holds
// more than one only where one part needs them, and a part needing more than the printer holds at once (its filament
// slots, 1 with no changer) is said so, with where to change by hand when that can work. A plate the project fills
// with parts of different filaments is said so too. Each plate says why it is a plate of its own.

export const EDGE = 2;                 // mm a part keeps from the bed's edge
export const SLOTS = 1;                // filaments the printer holds at once, unless the project's settings say: no changer
export const SPACING = 6;              // mm between parts, unless the project's settings say otherwise
export const DEFAULT_BED = [256, 256];

// ---------- the prints, made regular ----------
const nice = (n) => String(n).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const printName = (p) => p.label || nice(p.name);

// the names people give filament colours, as Bambu Studio's swatches; a colour may also be given as #rrggbb
export const COLOURS = { black: "#161616", white: "#FFFFFF", grey: "#8E9089", gray: "#8E9089", "dark grey": "#545454", "light grey": "#C8C8C8",
  silver: "#A6A9AA", red: "#C12E1F", orange: "#FF6A13", yellow: "#F4EE2A", green: "#00AE42", blue: "#0A2989", "light blue": "#0086D6",
  purple: "#5E43B7", pink: "#F55A74", brown: "#9D432C", beige: "#F7E6DE", gold: "#E4BD68", clear: "#FFFFFF", transparent: "#FFFFFF", natural: "#F2E8D5" };
export const colourHex = (c) => (!c ? null : /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : COLOURS[String(c).toLowerCase()] || null);
// a colour in plain words: the nearest of these, in CIELAB, the space where distance is what the eye sees
const NAMES = { black: "#1A1A1A", "dark grey": "#555555", grey: "#8C8C8C", "light grey": "#C8C8C8", white: "#F5F5F5", red: "#C8282D",
  orange: "#F07D1E", yellow: "#F5DC32", green: "#2DA050", blue: "#2D50B4", "light blue": "#50A0E6", purple: "#7D3CA0", pink: "#F08CB4",
  brown: "#8C5A32", beige: "#E6D2B4", gold: "#D2AA46", teal: "#00897B", navy: "#1F2A5C", "dark green": "#1E5A32", "dark red": "#7A1E1E",
  "light green": "#8CD278" };
// how far apart two colours look: the distance in CIELAB, about 2.3 the least the eye tells apart
export const colourDistance = (h1, h2) => { const a = lab(h1), b = lab(h2); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
const lab = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
export function colourName(hex) {
  const a = lab(hex);
  let best = null, bd = Infinity;
  for (const [n, h] of Object.entries(NAMES)) { const b = lab(h), d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}

// a filament as given, "black PETG" or {material, colour, profile}, as {material, colour, hex, profile, label, key}; a
// colour given as #rrggbb is named in words and keeps its own shade
// {"agreed": false}: the project has not agreed a filament for the part yet. That is a question for the person, not a
// fault: the part is shown as such, takes no colour from the model, and is sliced as its plate's filament meanwhile
export function filamentOf(f) {
  if (f == null || f === "") return { material: null, colour: null, hex: null, profile: null, label: "Filament not set", key: "" };
  if (typeof f === "object" && f.agreed === false) {
    const label = f.label || "Filament not agreed yet";
    return { material: f.material || null, colour: null, hex: null, profile: null, label, agreed: false, key: "not-agreed|" + label.toLowerCase() };
  }
  if (typeof f === "string") return { material: null, colour: null, hex: null, profile: null, label: f, key: f.trim().toLowerCase() };
  const material = f.material || null, profile = f.profile || null, given = f.colour || f.color || null;
  const hex = f.hex || colourHex(given), byHex = !!(given && /^#/.test(given) && hex), colour = byHex ? colourName(hex) : given;
  const label = f.label || (material ? (colour ? `${colour} ${material}` : `${material}, colour not set`) : colour ? `${colour}, material not set` : "Filament not set");
  // two filaments the project tells apart only by their labels, such as a cap's colour and its icon's, stay apart; a
  // colour given only as #rrggbb is that shade, so two greens in two shades are two filaments, not one "green"
  return { material, colour, hex, profile, label, fromModel: !!f.fromModel, nameFromHex: byHex || undefined,
    key: [material, byHex ? hex : colour, profile, colour ? "" : f.label].map((x) => String(x || "").toLowerCase()).join("|") };
}
// a filament with no colour takes the part's colour in the model, as the page draws it: what is seen is what prints
export function withModelColour(f, hex) {
  if (!hex || f.colour || f.agreed === false || (f.label && f.label !== filamentOf({ material: f.material }).label && f.key !== "")) return f;
  return filamentOf({ material: f.material, profile: f.profile, colour: hex, hex, fromModel: true });
}

// slicer settings a slicer sets per object, so parts that differ in them can share a plate; any other setting is the
// whole plate's. The names are Bambu Studio's (and Orca's): enable_support, support_type, brim_type and so on
const PER_OBJECT = /^(enable_support|support_|tree_support_|raft_|brim_|wall_loops$|top_shell|bottom_shell|sparse_infill|infill_|seam_|ironing|outer_wall|inner_wall|only_one_wall|wall_generator|detect_|fuzzy_skin|xy_|elefant_foot|enable_overhang|make_overhang|extruder$)/;
export const perObject = (k) => PER_OBJECT.test(k);
const sortObj = (o) => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const split = (s) => {
  const obj = {}, plate = {};
  for (const [k, v] of Object.entries(s || {})) (perObject(k) ? obj : plate)[k] = v;
  return { obj, plate };
};

export function normalPrint(p) {
  const fil = Array.isArray(p.filaments) ? p.filaments : p.filament != null ? [p.filament] : [];
  const { obj, plate } = split(p.settings);
  return {
    name: String(p.name), label: p.label || null, file: p.file, grams: p.grams ?? null, support: p.support || null,
    filaments: (fil.length ? fil : [null]).map(filamentOf), settings: sortObj(obj), plateSettings: sortObj(plate),
    test: !!p.test, plate: p.plate === false ? false : typeof p.plate === "string" && p.plate.trim() ? p.plate.trim() : null,
    note: p.note || null,
  };
}

// ---------- the footprint of a part as laid: its outline from above ----------
// the convex hull of its points, from x, y pairs; used for placement and clearance checks
export function hull2d(xy) {
  const pts = [];
  for (let i = 0; i < xy.length; i += 2) pts.push([xy[i], xy[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } return h; };
  if (pts.length < 3) return pts;
  const lo = half(pts), hi = half(pts.slice().reverse());
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
// from a mesh's vertex positions (x, y, z, ...): its box from above, centred, and its hull about that centre
export function footprintOf(pos) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const xy = new Float64Array((pos.length / 3) * 2);
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    xy[j] = x; xy[j + 1] = y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = (v) => Math.round(v * 1000) / 1000;
  return { w: r(x1 - x0), d: r(y1 - y0), h: r(z1 - z0), cx: r(cx), cy: r(cy), z0: r(z0),
    hull: hull2d(xy).map(([x, y]) => [r(x - cx), r(y - cy)]), base: firstLayer(pos, z0 + 0.1) };
}
// what stands on the bed: the section at z of triangle corners, its box's sides {x, y} and its second moments of area
// about its own centre {ix, iy} (ix about the x axis). Outlines run anticlockwise and holes clockwise, so holes take
// themselves off. null when pos is not triangles or nothing is there
function firstLayer(pos, z) {
  if (pos.length % 9) return null;
  let a = 0, sx = 0, sy = 0, ix = 0, iy = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.length; i += 9) {
    const cut = [];
    for (let k = 0; k < 3; k++) {
      const p = i + 3 * k, q = i + 3 * ((k + 1) % 3), d0 = pos[p + 2] - z, d1 = pos[q + 2] - z;
      if (d0 > 0 !== d1 > 0) { const t = d0 / (d0 - d1); cut.push([pos[p] + t * (pos[q] - pos[p]), pos[p + 1] + t * (pos[q + 1] - pos[p + 1])]); }
    }
    if (cut.length !== 2) continue;
    // the way along the cut that keeps the solid on its left: up crossed with the triangle's outward normal
    const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2];
    const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
    let [[ax, ay], [bx, by]] = cut;
    if ((bx - ax) * -ny + (by - ay) * nx < 0) [ax, ay, bx, by] = [bx, by, ax, ay];
    const c = ax * by - bx * ay;
    a += c / 2; sx += (ax + bx) * c / 6; sy += (ay + by) * c / 6;
    ix += (ay * ay + ay * by + by * by) * c / 12; iy += (ax * ax + ax * bx + bx * bx) * c / 12;
    x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx); y0 = Math.min(y0, ay, by); y1 = Math.max(y1, ay, by);
  }
  if (!(a > 1e-6)) return null;
  return { x: x1 - x0, y: y1 - y0, ix: ix - (sy * sy) / a, iy: iy - (sx * sx) / a };
}
// its size from above turned rot degrees about its centre
export function turnedSize(fp, rot) {
  const a = ((rot % 360) + 360) % 360;
  if (a === 0 || a === 180) return [fp.w, fp.d];
  if (a === 90 || a === 270) return [fp.d, fp.w];
  const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of fp.hull) { const u = x * c - y * s, v = x * s + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  return [x1 - x0, y1 - y0];
}

// ---------- brims ----------
// A brim is part of what a part takes on the bed, so its width is added all round when packing and checking.
// A brim the settings ask for is brim_width wide. An automatic brim (Bambu Studio's default) has no width in the
// settings: Bambu Studio works it out when it slices. It is estimated here by the same arithmetic, from the part's
// height and first layer (Bambu Studio's Brim.cpp, configBrimWidthByVolumeGroups): none on a squat part, up to 18 mm
// on a tall thin one. The estimate takes 300 mm/s as the fastest print speed (an X1's standard process), so a slower
// process gets a little more room than it needs rather than less
export const BRIM_WIDTH = 5, BRIM_GAP = 0.1;    // Bambu Studio's own process defaults
const AUTO_SPEED = 300;
export function autoBrim(fp, materials = "") {
  const b = fp.base;
  if (!b) return 0;
  const adhesion = /\b(PETG|PCTG)\b/i.test(materials) ? 2 : /\bTPU\b/i.test(materials) ? 0.5 : 1;
  const tall = (Math.max((fp.h / b.ix) * b.y, (fp.h / b.iy) * b.x) * fp.h) / 1920, long = 1.5 * Math.hypot(b.x, b.y);
  const w = adhesion * Math.min(tall * AUTO_SPEED, 18, long);
  return w < 5 && w < long ? 0 : Math.min(w, 18, Math.max(b.x, b.y));
}
// how far a part's brim reaches outside its outline, with the gap between them: 0 for none, or for one inside only
export function brimOf(fp, settings = {}, materials = "") {
  const type = settings.brim_type || "auto_brim";
  if (+settings.raft_layers > 0 || type === "no_brim" || type === "inner_only") return 0;
  const set = (v, otherwise) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : otherwise);
  const w = type === "auto_brim" ? autoBrim(fp, materials) : set(settings.brim_width, BRIM_WIDTH);
  return w > 0 ? Math.round((w + set(settings.brim_object_gap, BRIM_GAP)) * 1000) / 1000 : 0;
}
// a footprint with its brim: the outline pushed out by it, the centre where it was
export function withBrim(f, brim) {
  if (!brim) return f;
  const r = brim / Math.cos(Math.PI / 16), ring = [];
  const hull = f.hull?.length >= 3 ? f.hull : [[-f.w / 2, -f.d / 2], [f.w / 2, -f.d / 2], [f.w / 2, f.d / 2], [-f.w / 2, f.d / 2]];
  for (const [x, y] of hull) for (let i = 0; i < 16; i++) { const a = ((i + 0.5) * Math.PI) / 8; ring.push(x + r * Math.cos(a), y + r * Math.sin(a)); }
  return { ...f, w: f.w + 2 * brim, d: f.d + 2 * brim, hull: hull2d(ring) };
}

// ---------- packing rectangles onto a bed: MaxRects, best short side fit, turned 90 degrees when that fits better ----------
// rects are {x, y, w, d} with x, y the corner nearest the bed's origin
const inside = (a, b) => a.x >= b.x - 1e-9 && a.y >= b.y - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.y + a.d <= b.y + b.d + 1e-9;
const meets = (a, b) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.d - 1e-9 && b.y < a.y + a.d - 1e-9;
export class Bin {
  constructor(area, taken = []) { this.free = [area]; for (const t of taken) this.take(t); }
  clone() { const b = Object.create(Bin.prototype); b.free = this.free.map((f) => ({ ...f })); return b; }
  take(r) {
    const out = [];
    for (const f of this.free) {
      if (!meets(f, r)) { out.push(f); continue; }
      if (r.x > f.x) out.push({ x: f.x, y: f.y, w: r.x - f.x, d: f.d });
      if (r.x + r.w < f.x + f.w) out.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, d: f.d });
      if (r.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, d: r.y - f.y });
      if (r.y + r.d < f.y + f.d) out.push({ x: f.x, y: r.y + r.d, w: f.w, d: f.y + f.d - r.y - r.d });
    }
    this.free = out.filter((a, i) => a.w > 1e-6 && a.d > 1e-6 && !out.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i)));
  }
  // the best place for a w x d rect, turned or not: {x, y, w, d, turned} or null
  // how: bssf (best short side fit), blsf (best long side), baf (best area) or bl (lowest, then leftmost); with "-r",
  // flush with the free space's right side rather than its left (bl-r: lowest, then rightmost)
  find(w, d, turn = true, how = "bssf") {
    let best = null, k1 = Infinity, k2 = Infinity;
    const right = how.endsWith("-r"), kind = how.replace(/-r$/, "");
    for (const f of this.free) for (const [W, D, t] of turn && Math.abs(w - d) > 1e-6 ? [[w, d, false], [d, w, true]] : [[w, d, false]]) {
      if (W > f.w + 1e-9 || D > f.d + 1e-9) continue;
      const x = right ? f.x + f.w - W : f.x, s = Math.min(f.w - W, f.d - D), l = Math.max(f.w - W, f.d - D);
      const [a, b] = kind === "blsf" ? [l, s] : kind === "baf" ? [f.w * f.d - W * D, s] : kind === "bl" ? [f.y + D, right ? -x : x] : [s, l];
      if (a < k1 - 1e-9 || (Math.abs(a - k1) < 1e-9 && b < k2)) { best = { x, y: f.y, w: W, d: D, turned: t }; k1 = a; k2 = b; }
    }
    return best;
  }
}

// items [{key, w, d}] into as few bins as hold them: first fit, tried in several orders and with each way of choosing a
// place, keeping the way that loses fewest, then uses fewest bins, then packs them tightest. newBin(i) makes bin i (the
// first may come part-filled). Returns {bins, at: [{i, key, x, y, w, d, turned}], lost: [key]}
function occupiedArea(at, count) {
  let spread = 0;
  for (let i = 0; i < count; i++) {
    const mine = at.filter(a => a.i === i);
    if (mine.length) spread += (Math.max(...mine.map(a => a.x + a.w)) - Math.min(...mine.map(a => a.x)))
      * (Math.max(...mine.map(a => a.y + a.d)) - Math.min(...mine.map(a => a.y)));
  }
  return spread;
}
const ORDERS = [(a, b) => b.w * b.d - a.w * a.d, (a, b) => Math.max(b.w, b.d) - Math.max(a.w, a.d),
  (a, b) => Math.min(b.w, b.d) - Math.min(a.w, a.d), (a, b) => b.w - a.w, (a, b) => b.d - a.d];
const WAYS = ["bssf", "blsf", "baf", "bl", "bssf-r", "bl-r"];
// A few items are tried in every order, since one plate's worth is where a good fit matters most
const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
export function packAll(items, newBin, maxBins = Infinity, quick = false) {
  let best = null;
  const tie = (a, b) => (a.key < b.key ? -1 : 1);
  const orders = items.length <= 6 && !quick ? perms(items) : ORDERS.map((o) => items.slice().sort((a, b) => o(a, b) || tie(a, b)));
  // the first part placed may also be held square or turned, since where the biggest goes decides the rest
  for (const seq of orders) for (const how of WAYS) for (const lead of ["free", "square", "turned"]) {
    const bins = [], at = [], lost = [];
    const fit = (b, it, first) => {
      if (!first || lead === "free") return b.find(it.w, it.d, true, how);
      const r = lead === "square" ? b.find(it.w, it.d, false, how) : b.find(it.d, it.w, false, how);
      return r && { ...r, turned: lead === "turned" };
    };
    seq.forEach((it, n) => {
      let done = false;
      for (let i = 0; i < bins.length && !done; i++) {
        const r = fit(bins[i], it, n === 0);
        if (r) { bins[i].take(r); at.push({ i, key: it.key, ...r }); done = true; }
      }
      if (!done && bins.length < maxBins) {
        const b = newBin(bins.length), r = fit(b, it, n === 0);
        if (r) { b.take(r); bins.push(b); at.push({ i: bins.length - 1, key: it.key, ...r }); done = true; }
      }
      if (!done) lost.push(it.key);
    });
    const score = [lost.length, bins.length, occupiedArea(at, bins.length)];
    if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && (score[1] < best.score[1] || (score[1] === best.score[1] && score[2] < best.score[2] - 1e-6))))
      best = { bins, at, lost, score };
  }
  return best || { bins: [], at: [], lost: [] };
}

// Coordinates in the print file are relative to the centre of the unturned
// bounding box. In particular, a rotated asymmetric hull need not be centred.
function outline(f, rot, x = 0, y = 0) {
  const a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const w = f.w / 2, d = f.d / 2;
  const pts = f.hull?.length >= 3 ? f.hull : [[-w, -d], [w, -d], [w, d], [-w, d]];
  return pts.map(([u, v]) => [x + c * u - s * v, y + s * u + c * v]);
}

function paddedBounds(f, rot, x, y, pad) {
  const hull = outline(f, rot, x, y);
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const [u, v] of hull) {
    left = Math.min(left, u); right = Math.max(right, u);
    bottom = Math.min(bottom, v); top = Math.max(top, v);
  }
  return { x: left - pad, y: bottom - pad, w: right - left + 2 * pad, d: top - bottom + 2 * pad };
}

// For convex polygons an edge separates the interiors iff every vertex of
// the other polygon is outside it. For disjoint polygons the closest pair
// includes a vertex and a point on the other boundary, possibly its end.
function clearance(a, b) {
  let separate = false, best = Infinity;
  function edges(p, q) {
    let [x, y] = p.at(-1);
    for (const [u, v] of p) {
      const dx = u - x, dy = v - y, len = dx * dx + dy * dy;
      if (!len) continue;
      let high = -Infinity;
      for (const [px, py] of q) {
        const ax = px - x, ay = py - y;
        high = Math.max(high, dx * ay - dy * ax);
        const t = Math.max(0, Math.min(1, (ax * dx + ay * dy) / len));
        best = Math.min(best, (ax - t * dx) ** 2 + (ay - t * dy) ** 2);
      }
      if (high <= 1e-9) separate = true;
      x = u; y = v;
    }
  }
  edges(a, b); edges(b, a);
  return separate ? Math.sqrt(best) : -1;
}

// Use a small set of support lines for the search. Separation on ANY one
// axis proves the requested gap. Missing a direction can only miss a fit.
// Include both signs so opposite supports work for asymmetric parts too.
const axes = Array.from({ length: 32 }, (_, i) => {
  const a = i * Math.PI / 16;
  return [Math.cos(a), Math.sin(a)];
});
function supports(f, rot) {
  const pts = outline(f, rot);
  return axes.map(([u, v]) => {
    let far = -Infinity;
    for (const [x, y] of pts) far = Math.max(far, x * u + y * v);
    return far;
  });
}

// At a given X, each obstacle rules out one open interval of Y positions.
// Intersect its support half-planes after expanding by the moving hull and
// the gap. Keep-outs remain rectangular, with the same padding as MaxRects.
function lowest(x, y, top, obstacles, shape, spacing) {
  const intervals = [];
  for (const ob of obstacles) {
    const dx = x - ob.x;
    let lo = -Infinity, hi = Infinity;
    for (let i = 0; i < axes.length; i += ob.keep ? 8 : 1) {
      const [u, v] = axes[i];
      const limit = ob.support[i] + shape[(i + 16) % 32] + spacing - dx * u;
      if (Math.abs(v) < 1e-9) { if (limit <= 1e-8) { hi = -Infinity; break; } }
      else if (v > 0) hi = Math.min(hi, limit / v);
      else lo = Math.max(lo, limit / v);
      if (lo >= hi) break;
    }
    if (lo < hi) intervals.push([lo + ob.y, hi + ob.y]);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  for (const [lo, hi] of intervals) {
    if (y <= lo + 1e-8) break;
    if (y < hi) y = hi;
  }
  return y <= top + 1e-8 ? y : null;
}

// Keep the rectangular plan as a candidate. Try a bounded search along
// the outlines, including runs with matching prints placed as aligned pairs.
function packPrints(items, newBin, bed, exclude, spacing, fixed, front, quick = false) {
  const max = quick ? 1 : Infinity;
  let best = packAll(items, newBin, max, quick);
  // Bound interactive planning time on large batches. Warnings always use the full hulls.
  if (!items.length || items.length > 32 || (quick && !best.lost.length)) return best;
  const families = new Map(), pairs = [];
  for (const it of items) {
    const f = it.fp, id = JSON.stringify([f.w, f.d, f.h, f.hull]);
    if (!families.has(id)) families.set(id, []);
    const family = families.get(id);
    family.push(it);
    if (!(family.length % 2)) pairs.push([family.at(-2), it]);
    it.support = supports(f, 0);
  }
  const score = (result) => {
    const places = new Map(result.at.map(a => [a.key, a]));
    let apart = 0;
    for (const [p, q] of pairs) {
      const a = places.get(p.key), b = places.get(q.key);
      if (!a || !b || a.i !== b.i || a.turned !== b.turned) { apart++; continue; }
      const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      if (Math.min(dx + Math.abs(dy - a.d), dy + Math.abs(dx - a.w)) > 0.01) apart++;
    }
    // Prefer pairs near one another, even if that costs a little bed area.
    let reach = 0;
    for (const family of families.values()) if (family.length > 2) {
      const ps = family.map(p => places.get(p.key)).filter(Boolean);
      if (!ps.length) continue;
      reach += (new Set(ps.map(a => a.i)).size - 1) * (bed[0] + bed[1])
        + Math.max(...ps.map(a => a.x + a.w)) - Math.min(...ps.map(a => a.x))
        + Math.max(...ps.map(a => a.y + a.d)) - Math.min(...ps.map(a => a.y));
    }
    return [result.lost.length, result.bins.length, apart, reach, occupiedArea(result.at, result.bins.length)];
  };
  let rank = score(best);
  if (!rank[0] && rank[1] === 1 && !rank[2] && (quick || !rank[3])) return best;
  const keep = exclude.map(r => ({ x: r.x + r.w / 2, y: r.y + r.d / 2, support: supports(r, 0), keep: true }));
  // Reserve three microns for rounding hull vertices and both centres to 0.001 mm.
  const allowance = 0.003;
  const paired = new Map(pairs);
  const seconds = new Set(pairs.map(p => p[1]));
  for (const axis of pairs.length && !quick ? ["y", "x", null] : [null]) {
    const blocks = items.filter(p => !axis || !seconds.has(p)).map(p => {
      const mate = axis && paired.get(p);
      const dx = mate && axis === "x" ? p.w + allowance : 0, dy = mate && axis === "y" ? p.d + allowance : 0;
      const support = p.support.map((s, i) => s + Math.abs(axes[i][0] * dx + axes[i][1] * dy) / 2);
      return { p, mate, w: p.w + dx, d: p.d + dy, dx, dy, support,
        turned: support.map((_, i) => support[(i + 24) % 32]) };
    });
    const orders = quick ? [ORDERS[0]] : ORDERS.slice(0, 3);
    if (axis) orders.push((a, b) => Number(!!b.mate) - Number(!!a.mate) || ORDERS[0](a, b));
    for (const order of orders) for (const right of [false, true]) {
      const bins = fixed.length ? [keep.concat(fixed)] : [], at = [], lost = [];
      const seq = blocks.slice().sort(order);
      for (const b of seq) {
        let place = null;
        for (let i = 0; i <= bins.length && i < max && !place; i++) {
          const obs = bins[i] || keep;
          for (const turned of [false, true]) {
            const w = turned ? b.d : b.w, d = turned ? b.w : b.d, support = turned ? b.turned : b.support;
            const left = EDGE + allowance + (w - spacing) / 2, bottom = front + allowance + (d - spacing) / 2;
            const span = bed[0] - 2 * left, top = bed[1] - EDGE - allowance - (d - spacing) / 2;
            if (span < -1e-8 || bottom > top + 1e-8) continue;
            const steps = quick ? 32 : 96;
            for (let j = 0; j <= steps; j++) {
              const x = left + span * (right ? steps - j : j) / steps;
              const y = lowest(x, bottom, top, obs, support, spacing + allowance);
              if (y === null) continue;
              const height = y + d / 2;
              if (!place || height < place.height - 1e-8) place = { i, x, y, height, turned, support };
              if (y <= bottom + 1e-8) break;
            }
          }
        }
        if (!place) { lost.push(b.p.key); if (b.mate) lost.push(b.mate.key); continue; }
        const { i, x, y, turned, support } = place;
        if (!bins[i]) bins.push(keep.slice());
        bins[i].push({ x, y, support });
        const w = turned ? b.p.d : b.p.w, d = turned ? b.p.w : b.p.d;
        const dx = turned ? b.dy : b.dx, dy = turned ? b.dx : b.dy;
        at.push({ i, key: b.p.key, x: x - (w + dx) / 2, y: y - (d + dy) / 2, w, d, turned });
        if (b.mate) at.push({ i, key: b.mate.key, x: x - (w - dx) / 2, y: y - (d - dy) / 2, w, d, turned });
      }
      const result = { bins, at, lost }, next = score(result);
      const diff = next.findIndex((v, i) => Math.abs(v - rank[i]) > 1e-6);
      if (diff >= 0 && next[diff] < rank[diff]) { rank = next; best = result; }
      if (quick && !best.lost.length) return best;
    }
  }
  return best;
}

// ---------- the plan ----------
// prints: viewer.json's list. declared: plates from plynth.json, then viewer.json (the first of a name wins).
// settings: plynth.json's {bed, exclude, spacing, slots}, with front, the mm at the front of the bed the printer draws
// on itself, and brim, the process's own brim settings, for parts that set none. footprint(name): the print's footprint as laid, or null if
// its file cannot be read, with its bodies' heights ({z0, z1} each, from its bottom) where they are known.
// modelColour(name): the part's colour in the model as #rrggbb, or null. Returns
// { plates, unplaced, bed, exclude, spacing, slots }, exclude taking in the front strip
export function planPlates({ prints = [], declared = [], settings = {}, footprint, modelColour = () => null }) {
  const bed = Array.isArray(settings.bed) && settings.bed.length === 2 && settings.bed.every((v) => +v > 0) ? settings.bed.map(Number) : DEFAULT_BED;
  const spacing = Number.isFinite(+settings.spacing) && +settings.spacing >= 0 ? +settings.spacing : SPACING;
  const slots = Number.isInteger(+settings.slots) && +settings.slots >= 1 ? +settings.slots : SLOTS;
  // the bed's no-go areas, such as a Bambu printer's flow calibration corner: [[x0, y0], [x1, y1]] each
  const exclude = (Array.isArray(settings.exclude) ? settings.exclude : []).filter((r) => Array.isArray(r) && r.length === 2)
    .map(([[a, b], [c, d]]) => ({ x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), d: Math.abs(d - b) }));
  // the printer's start lines: parts are packed behind them, and a part placed on them is said to be in a no-go area
  const front = Math.max(EDGE, +settings.front || 0);
  const noGo = front > EDGE ? [...exclude, { x: 0, y: 0, w: bed[0], d: front }] : exclude;
  const all = prints.filter((p) => p && typeof p.name === "string").map(normalPrint);
  // a one-filament print with no colour of its own: the model's, unless a declared plate gives it one (below)
  const modelled = (p) => (p.filaments.length === 1 ? [withModelColour(p.filaments[0], modelColour(p.name))] : p.filaments);
  const byName = new Map(all.map((p) => [p.name, p]));
  const used = new Set(), plates = [], unplaced = [];
  const fpOf = new Map();
  const fp = (n) => { if (!fpOf.has(n)) fpOf.set(n, footprint ? footprint(n) : null); return fpOf.get(n); };
  // each part takes its own box plus half the spacing all round; the bed loses EDGE, the half-spacing given back
  const h = spacing / 2;
  const area = { x: EDGE - h, y: front - h, w: bed[0] - 2 * EDGE + spacing, d: bed[1] - EDGE - front + spacing };
  const keepOut = exclude.map((r) => ({ x: r.x - h, y: r.y - h, w: r.w + spacing, d: r.d + spacing }));
  const fits = (f) => { const a = area.w - spacing, b = area.d - spacing; return (f.w <= a + 1e-9 && f.d <= b + 1e-9) || (f.d <= a + 1e-9 && f.w <= b + 1e-9); };

  const grown = (p) => withBrim(fp(p.name), p.brim);
  // a print's brim on a plate: its own settings over the plate's, over the process's
  const brim = (p, plateSettings) => brimOf(fp(p.name), { ...(settings.brim || {}), ...(plateSettings || {}), ...p.settings },
    (p.onPlate && p.filaments.length === 1 && !p.filaments[0].material ? p.onPlate : p.filaments).map((f) => f.material || f.label).join(" "));
  const item = (p) => {
    const f = grown(p);
    return { key: p.name, w: f.w + spacing, d: f.d + spacing, fp: f };
  };
  const pack = (parts, fixed = [], first = null, quick = false) => packPrints(parts.map(item),
    i => !i && first ? first.clone() : new Bin(area, keepOut), bed, exclude, spacing,
    fixed.map(p => ({ x: p.x, y: p.y, support: supports(grown(p), p.rot) })), front, quick);

  function newPlate(name, how, extra = {}) {
    const pl = { name, how, test: false, parts: [], filaments: [], settings: {}, warnings: [], note: null, ...extra };
    pl.bin = new Bin(area, keepOut); plates.push(pl); return pl;
  }
  function addPart(pl, p, x, y, rot, f) {
    const [w, d] = turnedSize(f, rot);
    // on a plate that names its filament, a part whose own is not recorded, or has no colour, prints in the plate's
    let filaments = p.filaments, inherits = false, sliceAs = null;
    if (p.onPlate && p.filaments.some((f) => f.agreed === false)) sliceAs = p.filaments.map((f, i) => (f.agreed === false ? p.onPlate[Math.min(i, p.onPlate.length - 1)] : f));
    else if (p.onPlate && p.filaments.length === 1) {
      const own = p.filaments[0], pf = p.onPlate[0];
      const same = (a, b) => a && b && String(a).toLowerCase() === String(b).toLowerCase();
      const vague = !own.key || (own.material && !own.colour && same(own.material, pf.material)) || (!own.material && own.colour && same(own.colour, pf.colour));
      if (vague && own.key !== pf.key) { filaments = p.onPlate; inherits = true; }
      else if (own.key !== pf.key) pl.warnings.push(`${printName(p)}: ${own.label}, on a ${pf.label} plate`);
    }
    if (!inherits) filaments = modelled({ ...p, filaments });
    pl.parts.push({ name: p.name, label: printName(p), file: p.file, x: round(x), y: round(y), rot, w: round(w), d: round(d),
      cx: f.cx, cy: f.cy, z0: f.z0, h: f.h, brim: p.brim, filaments, sliceAs, inherits, own: inherits ? p.filaments : null, settings: p.settings, support: p.support,
      grams: p.grams, test: p.test, note: p.note });
    used.add(p.name);
  }
  const missing = (p) => (!fp(p.name) ? `File not found: ${p.file}` : null);
  const tooBig = (p) => {
    if (!fp(p.name)) return null;
    const f = grown(p);
    return fits(f) ? null : `Larger than the bed: ${fmt(f.w)} × ${fmt(f.d)} mm${p.brim ? " with its brim" : ""} on ${fmt(bed[0])} × ${fmt(bed[1])} mm`
      + (front > EDGE ? `, the front ${fmt(front)} mm kept for the printer's start lines` : "");
  };

  // 1. declared plates: those with a place keep it, the rest are packed round them
  const seenPlate = new Set();
  for (const dp of declared) {
    if (!dp || typeof dp.name !== "string" || seenPlate.has(dp.name)) continue;
    seenPlate.add(dp.name);
    const pl = newPlate(dp.name, "declared", { note: dp.note || null, declaredSettings: sortObj(dp.settings) });
    // the plate's filament, for parts on it whose own is not recorded, or is the same material with no colour
    const pf = (Array.isArray(dp.filaments) ? dp.filaments : dp.filament != null ? [dp.filament] : []).map(filamentOf);
    const later = [];
    // its parts: those it lists, then the prints that name it as their plate
    const listed = Array.isArray(dp.parts) ? dp.parts : [];
    const named = all.filter((p) => p.plate === dp.name && !listed.some((it) => (typeof it === "string" ? it : it && it.print) === p.name)).map((p) => p.name);
    for (const it of [...listed, ...named]) {
      const n = typeof it === "string" ? it : it && it.print;
      const p = byName.get(n);
      if (!p) { pl.warnings.push(`No print called ${n}`); continue; }
      if (used.has(p.name)) { pl.warnings.push(`${printName(p)}: already on another plate`); continue; }
      const f = fp(p.name);
      if (!f) { pl.warnings.push(`${printName(p)}: ${missing(p)}`); continue; }
      if (pf.length) p.onPlate = pf;
      p.brim = brim(p, dp.settings);
      if (typeof it === "object" && Number.isFinite(+it.x) && Number.isFinite(+it.y)) {
        const rot = Number.isFinite(+it.rot) ? +it.rot : 0;
        const r = paddedBounds(grown(p), rot, +it.x, +it.y, h);
        pl.bin.take(r); addPart(pl, p, +it.x, +it.y, rot, f); pl.fixed = true;
      } else later.push(p);
    }
    // the rest packed round them; what does not fit goes on another plate like it, "Name 2"
    const first = pl.bin, extra = [];
    const got = pack(later, pl.parts, first);
    pl.bin = got.bins[0] || first;
    got.bins.forEach((b, i) => { if (i) { const q = newPlate(`${dp.name} ${i + 1}`, "declared", { note: dp.note || null, declaredSettings: sortObj(dp.settings), spillOf: dp.name }); q.bin = b; extra.push(q); } });
    for (const a of got.at) addPart(a.i ? extra[a.i - 1] : pl, byName.get(a.key), a.x + a.w / 2, a.y + a.d / 2, a.turned ? 90 : 0, fp(a.key));
    for (const k of got.lost) pl.warnings.push(`${printName(byName.get(k))}: no room on a plate`);
  }
  // 2. prints that name their plate; 3. the rest, by filament and plate settings, each test alone
  const rest = all.filter((p) => !used.has(p.name));
  for (const p of rest) {
    if (p.plate === false) { unplaced.push({ name: p.name, label: printName(p), why: p.note || "Not printed (plate: false)" }); used.add(p.name); continue; }
    if (!missing(p)) p.brim = brim(p);
    const why = missing(p) || tooBig(p);
    if (why) { unplaced.push({ name: p.name, label: printName(p), why }); used.add(p.name); }
  }
  const groups = new Map();                    // key -> {name, how, prints}
  for (const p of all.filter((x) => !used.has(x.name))) {
    p.filaments = modelled(p);
    let key, name, how;
    if (p.plate) { key = "plate:" + p.plate; name = p.plate; how = "named"; }
    else if (p.test) { key = "test:" + p.name; name = printName(p); how = "test"; }
    else {
      key = "auto:" + p.filaments.map((f) => f.key).join("+") + "|" + JSON.stringify(p.plateSettings);
      name = p.filaments.length <= 2 ? p.filaments.map((f) => f.label).join(" and ") : `${printName(p)}, ${p.filaments.length} filaments`; how = "grouped";
      const own = settingWords(p.plateSettings).map(([k, v]) => `${k.toLowerCase()} ${v}`);
      if (own.length) name += ", " + own.join(", ");
    }
    if (!groups.has(key)) groups.set(key, { name, how, prints: [] });
    groups.get(key).prints.push(p);
  }
  // two groups of one name, two shades of "green" say: each named with its shade as well
  const named = new Map();
  for (const g of groups.values()) if (g.how === "grouped") named.set(g.name, (named.get(g.name) || 0) + 1);
  for (const g of groups.values()) if (g.how === "grouped" && named.get(g.name) > 1) {
    const shades = g.prints[0].filaments.map((f) => f.hex).filter(Boolean);
    if (shades.length) g.name += " " + shades.join(", ");
  }
  const order = { named: 0, grouped: 1, test: 2 };
  for (const g of [...groups.values()].sort((a, b) => order[a.how] - order[b.how])) {
    const got = pack(g.prints);
    for (const k of got.lost) unplaced.push({ name: k, label: printName(byName.get(k)), why: "No room on a plate" });
    const mine = got.bins.map((b) => { const q = newPlate(g.name, g.how, { test: g.how === "test" || g.prints.every((x) => x.test) }); q.bin = b; return q; });
    for (const a of got.at) addPart(mine[a.i], byName.get(a.key), a.x + a.w / 2, a.y + a.d / 2, a.turned ? 90 : 0, fp(a.key));
    if (mine.length > 1) mine.forEach((pl, i) => { pl.name = `${g.name} ${i + 1}`; if (i) pl.spillOf = `${g.name} 1`; });
  }
  // each plate: centred on the bed where it can be, and what it prints with
  const names = new Map();
  for (const pl of plates) {
    centre(pl, bed, exclude, spacing, front);
    pl.test = pl.test || (pl.parts.length > 0 && pl.parts.every((x) => x.test));
    const fil = new Map();
    for (const x of pl.parts) for (const f of x.sliceAs || x.filaments) if (!fil.has(f.key)) fil.set(f.key, f);
    pl.filaments = [...fil.values()];
    // a part that needs more filaments than the printer holds at once: said so, with where to change by hand if that
    // can work; and a plate whose parts are in different filaments where no one part needs them all
    pl.changes = [];
    for (const x of pl.parts) {
      const fs = x.sliceAs || x.filaments;
      if (needs(fs) <= slots) continue;
      const c = changePlan(fs, (fp(x.name) || {}).bodies, slots);
      pl.changes.push({ part: x.label, ...c });
      pl.warnings.push(`${x.label}: ${c.text}`);
    }
    const known = pl.filaments.filter(sure);
    if (known.length > 1 && !pl.parts.some((x) => known.every((f) => (x.sliceAs || x.filaments).some((g) => g.key === f.key))))
      pl.warnings.push(`${listOf(known.map((f) => f.label))} on one plate, ` + (known.length > slots
        ? `and the printer holds ${slots} filament${slots === 1 ? "" : "s"} at once`
        : "and no part needs more than one: each change costs purge and time"));
    // the whole plate's settings: the declaration's, then its prints', and a clash between two prints is named
    const s = { ...(pl.declaredSettings || {}) };
    for (const x of pl.parts) for (const [k, v] of Object.entries(byName.get(x.name).plateSettings)) {
      if (k in s && JSON.stringify(s[k]) !== JSON.stringify(v) && !(pl.declaredSettings && k in pl.declaredSettings))
        pl.warnings.push(`Conflicting ${k}: ${JSON.stringify(v)} on ${x.label}, ${JSON.stringify(s[k])} on another part`);
      else if (!(k in s)) s[k] = v;
    }
    pl.settings = sortObj(s);
    const outlines = pl.parts.map(p => outline(fp(p.name), p.rot, p.x, p.y));
    for (let i = 0; i < pl.parts.length; i++) for (let j = i + 1; j < pl.parts.length; j++) {
      const a = pl.parts[i], b = pl.parts[j];
      // Footprints and placements are rounded to thousandths of a mm.
      const tolerance = 0.002, brims = a.brim + b.brim;
      if (!(a.rot % 90 || b.rot % 90) && (Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + brims + spacing + tolerance
        || Math.abs(a.y - b.y) >= (a.d + b.d) / 2 + brims + spacing + tolerance)) continue;
      const gap = clearance(outlines[i], outlines[j]), clear = gap - brims;
      if (gap < 0) pl.warnings.push(`Overlapping parts: ${a.label} and ${b.label}`);
      else if (clear + tolerance < spacing) pl.warnings.push(!brims ? `Spacing: ${a.label} and ${b.label} are ${mm(gap)} mm apart, need ${mm(spacing)} mm`
        : clear < 0 ? `Brims overlap: ${a.label} and ${b.label} are ${mm(gap)} mm apart, their brims reach ${mm(brims)} mm`
          : `Spacing: the brims of ${a.label} and ${b.label} are ${mm(clear)} mm apart, need ${mm(spacing)} mm`);
    }
    for (const a of pl.parts) {
      const r = a.rot % 90 ? paddedBounds(withBrim(fp(a.name), a.brim), a.rot, a.x, a.y, 0) : box(a);
      if (r.x < -1e-6 || r.y < -1e-6 || r.x + r.w > bed[0] + 1e-6 || r.y + r.d > bed[1] + 1e-6) pl.warnings.push(`${a.label}: off the bed`);
      for (const e of noGo) if (meets(r, e)) pl.warnings.push(`${a.label}: in a no-go area of the bed`);
    }
    let id = slug(pl.name), k = 2;
    while (names.has(id)) id = slug(pl.name) + "-" + k++;
    names.set(id, pl); pl.id = id;
  }
  // why each plate is a plate of its own, against the plates before it in the list
  const live = plates.filter((p) => p.parts.length);
  const fitsWith = (a, b) => {
    const got = pack([...a.parts, ...b.parts], [], null, true);
    return !got.lost.length;
  };
  live.forEach((a, i) => { a.why_separate = whySeparate(a, live.slice(0, i).filter((b) => !b.test), fitsWith); });
  // numbered as listed, the plates 1 to N and the print tests 1 to M, so "plate 2" means one plate to the person, the
  // page and the agent
  let np = 0, nt = 0;
  for (const pl of plates) pl.number = pl.test ? ++nt : ++np;
  for (const pl of plates) { delete pl.bin; delete pl.declaredSettings; delete pl.fixed; delete pl.spillOf; }
  return { plates: plates.filter((p) => p.parts.length || p.warnings.length), unplaced, bed, exclude: noGo.map((r) => [[r.x, r.y], [r.x + r.w, r.y + r.d]]), spacing, slots };
}
// a filament the project has said, rather than one not set, not agreed, or a material with no colour
const sure = (f) => !!f.key && f.agreed !== false && !(f.material && !f.colour);
// how many filaments a part needs at once: its filaments, each not yet known counted as one of its own
const idOf = (f, i) => (!f.key || f.key === "not-agreed|filament not agreed yet" ? "?" + i : f.key);
export const needs = (fs) => (fs.length < 2 ? fs.length : new Set(fs.map(idOf)).size);
const listOf = (xs) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
const mm = (v) => (Math.round(v * 100) / 100).toString();
// a part that needs more filaments than the printer holds: whether it can print with changes by hand, from its bodies'
// heights (body i in filament i, the last for any more), and where. {need, slots, by_hand: [{at_mm, filament}] | null,
// shared: [z0, z1] | null, text}
export function changePlan(fs, bodies, slots) {
  const ids = fs.map(idOf);
  const span = new Map();
  if (Array.isArray(bodies) && bodies.length >= new Set(ids).size)
    bodies.forEach((b, i) => { const k = ids[Math.min(i, ids.length - 1)], r = span.get(k); span.set(k, r ? [Math.min(r[0], b.z0), Math.max(r[1], b.z1)] : [b.z0, b.z1]); });
  const need = new Set(ids).size, held = `the printer holds ${slots} filament${slots === 1 ? "" : "s"} at once`;
  const label = (k) => fs[ids.indexOf(k)].label;
  if (span.size !== need) return { need, slots, by_hand: null, shared: null, text: `${need} filaments, and ${held}` };
  const iv = [...span].map(([k, [z0, z1]]) => ({ k, z0, z1 })).sort((a, b) => a.z0 - b.z0 || a.z1 - b.z1);
  // the most that share a layer: two share one when each starts below where the other ends
  let most = 0, at = null;
  for (const s of iv) {
    const on = iv.filter((t) => t.z0 <= s.z0 + 1e-6 && t.z1 > s.z0 + 0.01);
    if (on.length > most) { most = on.length; at = [s.z0, Math.min(...on.map((t) => t.z1))]; }
  }
  if (most > slots)
    return { need, slots, by_hand: null, shared: at, text: `${most === need ? `its ${need}` : `${most} of its`} filaments share layers from ${mm(at[0])} to ${mm(at[1])} mm, and ${held}` };
  // few enough at any height: each filament goes in a slot once the one before it there has finished
  const free = [], by_hand = [];
  for (const t of iv) {
    if (free.length < slots) { free.push(t.z1); continue; }
    const i = free.findIndex((z) => z <= t.z0 + 0.01);
    free[i] = t.z1; by_hand.push({ at_mm: Math.round(t.z0 * 100) / 100, filament: label(t.k) });
  }
  return { need, slots, by_hand, shared: null,
    text: `change filament by hand: ${by_hand.map((c) => `${c.filament} at ${mm(c.at_mm)} mm`).join(", ")} (${held})` };
}
// why a plate is one of its own, against the plates before it: {why, text, fits_on}, or null for the first. why: test,
// filament, settings or project (the project put it there), each with fits_on naming an earlier plate its parts would
// fit on, if any, so the plate costs a plate; or room, when none has room
const keysOf = (p) => p.filaments.map((f) => f.key).sort().join("+");
const samePlateSettings = (a, b) => JSON.stringify(a.settings) === JSON.stringify(b.settings);
export function whySeparate(a, earlier, fitsWith) {
  if (a.test) return { why: "test", text: "Print test: a plate of its own, so it prints quickly", fits_on: null };
  if (!earlier.length) return null;
  const n = a.filaments.length;
  const say = (why, b) => {
    if (why === "filament") return "Own plate: " + (n === 1 ? a.filaments[0].label.replace(/^Filament\b/, "filament")
      : n === 2 && a.filaments.every(sure) ? a.filaments.map((f) => f.label).join(" and ") : `${n} filaments`);
    if (why === "settings") {
      const diff = settingWords(Object.fromEntries(Object.entries(a.settings).filter(([k, v]) => !b || JSON.stringify(b.settings[k]) !== JSON.stringify(v))));
      return "Own plate: " + (diff.length ? diff.map(([k, v]) => `${k.toLowerCase()} ${v}`).join(", ") : "process defaults");
    }
    if (why === "project") return "Own plate: set by the project";
    return b ? `No room on ${b.name}` : "No room on another plate";
  };
  const why = (b) => (keysOf(a) !== keysOf(b) ? "filament" : !samePlateSettings(a, b) ? "settings" : a.how === "grouped" ? "room" : "project");
  if (a.spillOf) return { why: "room", text: `No room on ${a.spillOf}`, fits_on: null };
  // of the plates before it with room for its parts, the one it differs from least says why
  const rank = { room: 0, project: 1, settings: 2, filament: 3 };
  const b = earlier.filter((p) => fitsWith(a, p)).sort((p, q) => rank[why(p)] - rank[why(q)])[0];
  if (b) { const w = why(b); return { why: w, text: say(w, b), fits_on: w === "room" ? null : b.name }; }
  const twin = earlier.find((p) => why(p) === "room");
  if (twin) return { why: "room", text: say("room", twin), fits_on: null };
  const sameF = earlier.filter((p) => keysOf(a) === keysOf(p));
  const w = !sameF.length ? "filament" : sameF.every((p) => !samePlateSettings(a, p)) ? "settings" : "project";
  return { why: w, text: say(w, sameF[0] || earlier[0]), fits_on: null };
}
const round = (v) => Math.round(v * 1000) / 1000;
const fmt = (v) => (Math.round(v * 10) / 10).toString();
const box = (a) => ({ x: a.x - a.w / 2 - a.brim, y: a.y - a.d / 2 - a.brim, w: a.w + 2 * a.brim, d: a.d + 2 * a.brim });
const bigFirst = (fp) => (a, b) => {
  const fa = fp(a.name) || { w: 0, d: 0 }, fb = fp(b.name) || { w: 0, d: 0 };
  return fb.w * fb.d - fa.w * fa.d || Math.max(fb.w, fb.d) - Math.max(fa.w, fa.d) || (a.name < b.name ? -1 : 1);
};
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plate";
// move a plate's parts together so the group is centred on the bed, if it stays on the bed and out of the no-go areas
function centre(pl, bed, exclude, spacing, front) {
  if (pl.fixed || !pl.parts.length) return;   // a part the project placed stays where it put it
  const b = pl.parts.map(box), x0 = Math.min(...b.map((r) => r.x)), x1 = Math.max(...b.map((r) => r.x + r.w));
  const y0 = Math.min(...b.map((r) => r.y)), y1 = Math.max(...b.map((r) => r.y + r.d));
  const dx = bed[0] / 2 - (x0 + x1) / 2, dy = bed[1] / 2 - (y0 + y1) / 2, h = spacing / 2;
  const ok = (mx, my) => b.every((r) => {
    const s = { x: r.x + mx, y: r.y + my, w: r.w, d: r.d };
    return s.x >= EDGE - 1e-9 && s.y >= front - 1e-9 && s.x + s.w <= bed[0] - EDGE + 1e-9 && s.y + s.d <= bed[1] - EDGE + 1e-9
      && !exclude.some((e) => meets(s, { x: e.x - h, y: e.y - h, w: e.w + 2 * h, d: e.d + 2 * h }));
  });
  for (const [mx, my] of [[dx, dy], [dx, 0], [0, dy]]) if (ok(mx, my)) { for (const p of pl.parts) { p.x = round(p.x + mx); p.y = round(p.y + my); } return; }
}

// ---------- a rough time and filament, from the mesh alone, at once ----------
// The card shows this while Bambu Studio slices in the background, and then Bambu Studio's own figures. The mesh is
// measured in 0.1 mm bands up its height: how much side it has in each (its walls' length, layer by layer), how much
// faces up and down (its tops and bottoms), and so how much area each layer cuts. Each layer is then walls (side times
// the wall count and line width), solid tops and bottoms (a few layers under each top and over each bottom) and infill
// (its share of what is left), each extruded at its speed and no faster than the filament flows, slowed by
// acceleration (EFFICIENCY), and no layer quicker than the filament's least layer time, as a slicer slows for cooling.
// The first layer goes at its own slower speed. A project's cached Bambu Studio slices then scale it (calibration)
const BAND = 0.1;
// a mesh's measure, from triangle corners, 9 numbers a triangle (pos), or corners and indices (pos, idx):
// {volume, h, side, up, down, net}, the last four per BAND from the bottom
export function meshStats(pos, idx = null) {
  const n = idx ? idx.length / 3 : pos.length / 9, at = (i, k) => (idx ? idx[i * 3 + k] * 3 : i * 9 + k * 3);
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const z = pos[at(i, k) + 2]; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  if (!Number.isFinite(z0)) return { volume: 0, h: 0, side: [], up: [], down: [], net: [] };
  const nb = Math.max(1, Math.ceil((z1 - z0) / BAND) + 1);
  const side = new Float64Array(nb), up = new Float64Array(nb), down = new Float64Array(nb), net = new Float64Array(nb);
  let vol = 0;
  for (let i = 0; i < n; i++) {
    const a = at(i, 0), b = at(i, 1), c = at(i, 2);
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b], by = pos[b + 1], bz = pos[b + 2], cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const sa = Math.hypot(nx, ny) / 2, fa = nz / 2;
    if (sa < 1e-12 && Math.abs(fa) < 1e-12) continue;
    // spread the triangle over the bands it spans, evenly up its height
    const lo = (Math.min(az, bz, cz) - z0) / BAND, hi = (Math.max(az, bz, cz) - z0) / BAND;
    const add = (k, w) => { side[k] += sa * w; net[k] += fa * w; if (fa > 0) up[k] += fa * w; else down[k] -= fa * w; };
    if (hi - lo < 1e-9) { add(Math.min(nb - 1, Math.floor(lo)), 1); continue; }
    for (let k = Math.floor(lo); k <= Math.min(nb - 1, Math.floor(hi)); k++) {
      const w = (Math.min(hi, k + 1) - Math.max(lo, k)) / (hi - lo);
      if (w > 0) add(k, w);
    }
  }
  return { volume: Math.abs(vol) / 6, h: z1 - z0, side, up, down, net };
}
// a 0.4 mm nozzle's usual process and PETG, for a project with no slicer profiles to go on
export const ROUGH = { layer_height: 0.2, first_layer: 0.2, line_width: 0.45, wall_loops: 2, top_layers: 5, bottom_layers: 3, infill: 0.15,
  wall_speed: 250, solid_speed: 250, infill_speed: 270, first_speed: 50, first_infill_speed: 105, max_flow: 12, min_layer_time: 12,
  density: 1.27, diameter: 1.75 };
export const EFFICIENCY = 0.5, PER_LAYER = 1.0, AT_START = 120;
export const ROUGH_MODEL = 2;                  // a calibration from another version of this model is not used
// {seconds, grams, metres} for parts printed together on one plate: [{stats, profile}]. Their layers are printed
// together, so the least layer time is for each layer of the plate, not each part
export function roughEstimate(parts) {
  let mm3 = 0, g = 0, metres = 0;
  const layerT = [], layerN = [];
  for (const { stats: s, profile } of parts) {
    if (!s || !s.side || !s.side.length) continue;
    const p = { ...ROUGH, ...Object.fromEntries(Object.entries(profile || {}).filter(([, v]) => Number.isFinite(v) && v > 0)) };
    const lh = p.layer_height, lw = p.line_width, per = Math.max(1, Math.round(lh / BAND));
    const nl = Math.max(1, Math.ceil(s.h / lh - 1e-6)), rate = (v) => Math.min(v * lw * lh, p.max_flow) * EFFICIENCY;
    // each layer's side, up and down areas, and the area it cuts (what faces down below it, less what faces up)
    const end = (i) => (i === nl - 1 ? s.side.length : Math.min(s.side.length, (i + 1) * per));   // the top face is in the last layer
    const L = (arr, i) => { let t = 0; for (let k = i * per; k < end(i); k++) t += arr[k]; return t; };
    const sideL = [], upL = [], downL = [], areaL = [];
    let cut = 0;
    for (let i = 0; i < nl; i++) {
      let mid = 0;
      for (let k = i * per; k < end(i); k++) { cut -= s.net[k]; if (k === i * per + Math.floor(per / 2)) mid = cut; }
      sideL.push(L(s.side, i)); upL.push(L(s.up, i)); downL.push(L(s.down, i)); areaL.push(Math.max(0, mid || cut));
    }
    let made = 0;
    for (let i = 0; i < nl; i++) {
      const area = areaL[i], wallA = Math.min(area, (sideL[i] / lh) * p.wall_loops * lw);
      let flat = 0;
      for (let k = i; k < Math.min(nl, i + p.top_layers); k++) flat += upL[k];
      for (let k = Math.max(0, i - p.bottom_layers + 1); k <= i; k++) flat += downL[k];
      const solidA = Math.min(area - wallA, flat), infillA = Math.max(0, area - wallA - solidA) * p.infill;
      let t;
      if (i === 0) t = (wallA + solidA + infillA) / (p.first_infill_speed * lw) + (sideL[0] / lh) * p.wall_loops / p.first_speed;
      else t = (wallA * lh) / rate(p.wall_speed) + (solidA * lh) / rate(p.solid_speed) + (infillA * lh) / rate(p.infill_speed);
      layerT[i] = (layerT[i] || 0) + t; layerN[i] = (layerN[i] || 0) + 1;
      made += (wallA + solidA + infillA) * lh;
    }
    // the bands sum to the layers' areas only roughly; the volume they make is held to the solid's own at most
    const e = Math.min(made, s.volume);
    mm3 += e; g += (e / 1000) * p.density; metres += e / (Math.PI * (p.diameter / 2) ** 2) / 1000;
  }
  const minT = Math.max(...parts.map(({ profile }) => (profile && profile.min_layer_time) || ROUGH.min_layer_time));
  let t = AT_START;
  for (let i = 0; i < layerT.length; i++) t += Math.max(layerT[i] || 0, i < 3 ? 0 : minT) + PER_LAYER * (layerN[i] || 0);
  return { seconds: Math.round(t), grams: Math.round(g * 10) / 10, metres: Math.round(metres * 100) / 100, mm3: Math.round(mm3) };
}
// several meshes, one part: their bands added, from the lowest
export function addStats(list) {
  list = list.filter((x) => x && x.side && x.side.length);
  if (list.length === 1) return list[0];
  const nb = Math.max(1, ...list.map((x) => x.side.length)), out = { volume: 0, h: 0, side: new Float64Array(nb), up: new Float64Array(nb), down: new Float64Array(nb), net: new Float64Array(nb) };
  for (const x of list) { out.volume += x.volume; out.h = Math.max(out.h, x.h); for (const k of ["side", "up", "down", "net"]) for (let i = 0; i < x[k].length; i++) out[k][i] += x[k][i]; }
  return out;
}
// how much to scale the rough figures by, from pairs of [rough, Bambu Studio's] a project has sliced: their totals' ratio
export function calibration(pairs) {
  const ok = (pairs || []).filter((p) => p && p.model === ROUGH_MODEL && p.rough_s > 0 && p.bambu_s > 0 && p.rough_g > 0 && p.bambu_g > 0);
  if (!ok.length) return { time: 1, grams: 1, n: 0 };
  const sum = (k) => ok.reduce((a, p) => a + p[k], 0);
  return { time: sum("bambu_s") / sum("rough_s"), grams: sum("bambu_g") / sum("rough_g"), n: ok.length };
}
// "about 1 h 40 min": to 5 minutes over an hour, to the minute under
export function aboutDuration(s) {
  if (!Number.isFinite(s)) return "";
  const m = Math.round(s / 60);
  return "about " + (m < 60 ? duration(s) : duration(Math.round(m / 5) * 300));
}

// ---------- words for the card and the CLI ----------
export function duration(s) {
  if (!Number.isFinite(s)) return "";
  const m = Math.round(s / 60);
  if (m < 60) return `${Math.max(1, m)} min`;
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh} h ${mm} min` : `${hh} h`;
}
// a plate's or a part's own slicer settings, in plain words: [[name, value], ...]
const SUPPORT_TYPE = { "tree(auto)": "tree (auto)", "normal(auto)": "normal (auto)", "tree(manual)": "tree (painted only)", "normal(manual)": "normal (painted only)" };
const BRIM = { auto_brim: "auto", no_brim: "none", outer_only: "outer", inner_only: "inner", outer_and_inner: "outer and inner", brim_ears: "mouse ears", painted: "painted" };
const yes = (v) => v === true || v === 1 || v === "1" || v === "true";
export function settingWords(s) {
  s = s || {};
  const out = [], done = new Set(["enable_support", "support_type", "support_on_build_plate_only", "brim_type", "brim_width", "reduce_crossing_wall"]);
  if ("enable_support" in s || "support_type" in s || "support_on_build_plate_only" in s) {
    if ("enable_support" in s && !yes(s.enable_support)) out.push(["Supports", "off"]);
    else out.push(["Supports", [SUPPORT_TYPE[s.support_type] || s.support_type || "on", yes(s.support_on_build_plate_only) ? "build plate only" : null].filter(Boolean).join(", ")]);
  }
  if ("brim_type" in s || "brim_width" in s) out.push(["Brim", [BRIM[s.brim_type] || s.brim_type || "on", s.brim_width != null ? `${s.brim_width} mm` : null].filter(Boolean).join(", ")]);
  if ("reduce_crossing_wall" in s) out.push(["Avoid crossing walls", yes(s.reduce_crossing_wall) ? "on" : "off"]);
  const plain = { layer_height: ["Layer height", (v) => `${v} mm`], wall_loops: ["Walls", (v) => String(v)], sparse_infill_density: ["Infill", (v) => String(v)],
    sparse_infill_pattern: ["Infill pattern", (v) => String(v)], seam_position: ["Seam", (v) => String(v)], raft_layers: ["Raft layers", (v) => String(v)],
    top_shell_layers: ["Top layers", (v) => String(v)], bottom_shell_layers: ["Bottom layers", (v) => String(v)], ironing_type: ["Ironing", (v) => String(v)] };
  for (const [k, v] of Object.entries(s)) {
    if (done.has(k)) continue;
    if (plain[k]) out.push([plain[k][0], plain[k][1](v)]);
    else out.push([k.replace(/_/g, " "), typeof v === "object" ? JSON.stringify(v) : String(v)]);
  }
  return out;
}

// ---------- the filament library: whether a filament is on a reel the person owns ----------
// A reel matches on its material (PLA+ is PLA) and its colour: the same name, or a shade within 5 in CIELAB, about
// twice the least the eye tells apart. A reel of several colours matches only by name. Anything nearer than that is
// "No match", with the closest named, never a guess. A colour the project gave only as #rrggbb matches by its shade alone. {status: "in stock" | "not in stock" | "no match", reels, near, text}
// or null for a filament not yet said (no colour, or not agreed)
const MATERIAL = /\b(PLA-CF|PETG-CF|PA-CF|PA6-CF|PLA|PETG|PET|ABS|ASA|TPU|PC|PA|PVA|HIPS)\b/i;
export const baseMaterial = (m) => { const x = MATERIAL.exec(String(m || "")); return x ? x[1].toUpperCase() : String(m || "").trim().toUpperCase() || null; };
const words = (c) => String(c || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
export const CLOSE = 5, NEAR = 20;
export function stockOf(f, reels) {
  if (!f || f.agreed === false || !f.material || !f.colour) return null;
  // a colour given only as #rrggbb has a name Plynth gave it, the nearest word, which is no basis for a match: its shade is
  const mat = baseMaterial(f.material), name = f.nameFromHex ? "" : words(f.colour), hx = f.hex || colourHex(f.colour);
  const same = (reels || []).filter((r) => r && baseMaterial(r.material) === mat);
  const one = (r) => typeof r.hex === "string" && /^#[0-9a-f]{6}$/i.test(r.hex);
  const d = (r) => (one(r) && hx ? colourDistance(hx, r.hex) : Infinity);
  const match = same.filter((r) => (name && words(r.colour) === name) || d(r) < CLOSE);
  const live = match.filter((r) => r.left !== 0);
  const plural = (n) => `${n} reel${n === 1 ? "" : "s"}`;
  if (live.length) {
    const known = live.every((r) => Number.isFinite(r.left)), g = live.reduce((a, r) => a + ((r.left || 0) / 100) * (r.weight || 1000), 0);
    return { status: "in stock", reels: live.map((r) => r.id), near: [],
      text: `In stock: ${plural(live.length)}` + (known ? `, about ${g >= 1000 ? (Math.round(g / 100) / 10) + " kg" : Math.round(g) + " g"} left` : "") };
  }
  const shared = (r) => name && words(r.colour).split(" ").some((w) => w && name.split(" ").includes(w));
  // the closest, to name and no more: single-colour reels of a near shade or sharing a colour word
  const near = same.filter((r) => !match.includes(r) && r.left !== 0 && one(r) && (d(r) < NEAR || shared(r))).sort((a, b) => d(a) - d(b));
  const used = match.length ? `: ${plural(match.length)} used up` : "";
  if (near.length) return { status: "no match", reels: [], near: near.map((r) => r.id),
    text: "No match" + used + ". Closest: " + [...new Set(near.map((r) => `${r.colour} ${baseMaterial(r.material)}${r.brand ? ` (${r.brand})` : ""}`))].slice(0, 2).join(", ") };
  return { status: "not in stock", reels: [], near: [], text: "Not in stock" + used };
}

// a plate by what a person or an agent calls it: its id, its name, its number ("2", "plate 2") or a print test's
// ("test 2", "print test 2", "t2")
export function findPlate(plates, said) {
  const w = String(said || "").trim().toLowerCase(), list = plates || [];
  const byName = list.find((p) => p.id === w || p.name.toLowerCase() === w);
  if (byName) return byName;
  const n = /^(?:plate\s*)?(\d+)$/.exec(w), t = /^(?:(?:print\s*)?test\s*|t)(\d+)$/.exec(w);
  if (n) return list.find((p) => !p.test && p.number === +n[1]) || null;
  if (t) return list.find((p) => p.test && p.number === +t[1]) || null;
  return null;
}

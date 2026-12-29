// A folder's plates, for the server and the command line: the project's settings file, the plan, each plate's 3MF
// and what Bambu Studio says each takes to print. Plain Node, no dependencies.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const mesh = require("./mesh");
const bambu = require("./bambu");
const library = require("./filaments");

const plates = import(pathToFileURL(path.join(__dirname, "..", "viewer", "plates.mjs")).href);

// ---------- plynth.json: the project's own settings, which no build writes ----------
// Looked for in the folder, then up through its parents to the top of its repository (three at most, and never
// above the home folder), so one file can serve every version a project serves. Outside the home folder, a parent
// someone else owns (/tmp, say) ends the search, so a file left in a shared folder is not taken for the project's.
// Written where it was found, or, with none, in the folder itself
const SETTINGS = "plynth.json";
function settingsFile(folder) {
  const home = os.homedir();
  let d = path.resolve(folder);
  for (let i = 0; i < 4; i++) {
    if (i && d !== home && !d.startsWith(home + path.sep) && !ownFolder(d)) break;
    const f = path.join(d, SETTINGS);
    if (fs.existsSync(f)) return f;
    if (fs.existsSync(path.join(d, ".git")) || d === home || path.dirname(d) === d) break;
    d = path.dirname(d);
  }
  return path.join(path.resolve(folder), SETTINGS);
}
// Windows gives no user id to compare
function ownFolder(d) {
  if (!process.getuid) return true;
  try { return fs.statSync(d).uid === process.getuid(); } catch { return false; }
}
function readJSON(f) { try { const o = JSON.parse(fs.readFileSync(f, "utf8")); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; } }
// what the settings panel and the agent can set, each checked the same way, whoever sets it
const KEYS = {
  printer: (v) => typeof v === "string" && v.length < 200,
  bed: (v) => Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(+x) && +x >= 20 && +x <= 2000),
  exclude: (v) => Array.isArray(v) && v.length <= 8 && v.every((r) => Array.isArray(r) && r.length === 2 && r.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(+x)))),
  spacing: (v) => Number.isFinite(+v) && +v >= 0 && +v <= 50,
  process: (v) => typeof v === "string" && v.length < 200,
  plate_type: (v) => typeof v === "string" && v.length < 100,
  filaments: (v) => v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string" && x.length < 200),
  slicer: (v) => typeof v === "string" && v.length < 300,
  plates: (v) => Array.isArray(v) && v.length <= 200,
  filament_slots: (v) => Number.isInteger(+v) && +v >= 1 && +v <= 64,
};
// how many filaments a printer holds at once, when the project does not say: an X1 Carbon, X1 or X1E comes with one
// AMS, four; any other printer, one, since it may have no changer, and the project can say otherwise
const isX1 = (printer) => /^Bambu Lab X1( Carbon|E)?\b/i.test(printer || "");
function defaultSlots(printer) { return isX1(printer) ? 4 : 1; }
// the X1's start G-code draws on the front of the bed before every print: a line at y 1 to 1.5, and with flow
// calibration more from y 4 to 12. The mm kept clear there; the same lines are in the X1 Carbon's, X1's and X1E's
const startLines = (printer) => (isX1(printer) ? 13 : 0);
const PLATE_TYPES = ["Textured PEI Plate", "Smooth PEI Plate", "High Temp Plate", "Cool Plate", "Engineering Plate", "Supertack Plate"];
// the settings as the plates use them: the file's, with the printer's own bed filled in when it names a Bambu printer
function settingsFor(folder) {
  const file = settingsFile(folder), own = readJSON(file), s = { file, own, exists: fs.existsSync(file) };
  let m = null;
  if (own.printer && bambu.locate()) { try { m = bambu.machineInfo(own.printer); } catch {} }
  s.printer = own.printer || null;
  s.machine = m;                                    // null unless the printer is one Bambu Studio has
  s.bed = KEYS.bed(own.bed) ? own.bed.map(Number) : (m && m.bed) || [256, 256];
  s.exclude = KEYS.exclude(own.exclude) ? own.exclude : (m && m.exclude) || [];
  s.spacing = KEYS.spacing(own.spacing) ? +own.spacing : 6;
  s.front = startLines(s.printer);
  s.process = own.process || null;
  s.brim = {};                                      // the process's own brim settings, for parts that set none
  if (s.process && bambu.locate()) {
    try {
      const pr = bambu.flatten("process", s.process);
      for (const k of ["brim_type", "brim_width", "brim_object_gap"]) if (pr[k] != null) s.brim[k] = [].concat(pr[k])[0];
    } catch {}
  }
  s.plate_type = own.plate_type || null;
  s.filaments = KEYS.filaments(own.filaments) ? own.filaments : {};
  s.filament_slots = KEYS.filament_slots(own.filament_slots) ? +own.filament_slots : defaultSlots(s.printer);
  s.slots_default = !KEYS.filament_slots(own.filament_slots);
  return s;
}
// a change from the page or the agent: checked, merged and written; null clears a key. Returns {file} or {error}
function writeSettings(folder, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return { error: "send an object of settings" };
  const file = settingsFile(folder), own = readJSON(file);
  for (const [k, v] of Object.entries(patch)) {
    if (!KEYS[k]) return { error: `no setting called "${k}"; the settings are ${Object.keys(KEYS).join(", ")}` };
    if (v === null) { delete own[k]; continue; }
    if (!KEYS[k](v)) return { error: `"${k}" cannot be ${JSON.stringify(v).slice(0, 80)}` };
    own[k] = k === "bed" ? v.map(Number) : k === "spacing" || k === "filament_slots" ? +v : v;
  }
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(own, null, 2) + "\n");
  fs.renameSync(tmp, file);
  return { file };
}
// what the settings panel offers: the printers, and the processes and plate types for the one chosen
function choices(folder) {
  const s = settingsFor(folder), b = bambu.locate();
  if (!b) return { bambu: null };
  const printers = bambu.list("machine");
  // the materials the project's prints are in, each a row in the panel for its filament profile
  const vj = readJSON(path.join(folder, "viewer.json")), mats = new Set();
  for (const p of Array.isArray(vj.prints) ? vj.prints : []) for (const f of [].concat(p && (p.filaments || p.filament) || [])) {
    const m = f && (typeof f === "string" ? (MATERIALS.exec(f) || [])[1] : f.material);
    if (m) mats.add(String(m).toUpperCase());
  }
  for (const p of Array.isArray(vj.plates) ? vj.plates : []) if (p && p.filament && p.filament.material) mats.add(String(p.filament.material).toUpperCase());
  const materials = [...mats].sort().map((m) => ({ material: m, profile: s.filaments[m] || null, default: s.printer ? bambu.filamentFor(m, s.printer, null) : null }));
  return { bambu: bambu.version(), printers, processes: s.machine ? bambu.list("process", s.printer) : [], plate_types: PLATE_TYPES, materials };
}

// ---------- the plan ----------
const MATERIALS = /\b(PLA-CF|PETG-CF|PA-CF|PA6-CF|PLA|PETG|PET|ABS|ASA|TPU|PC|PA|PVA|HIPS)\b/i;
const fpCache = new Map();                           // file -> {stamp, items, fp, volume}
function printMeshes(folder, file) {
  const f = path.join(folder, file);
  let st; try { st = fs.statSync(f); } catch { return null; }
  const stamp = st.mtimeMs + ":" + st.size, c = fpCache.get(f);
  if (c && c.stamp === stamp) return c;
  const metadata = {};
  let items; try { items = mesh.readPrint(f, metadata); } catch { return null; }
  const r = { stamp, items, pauses: metadata.pauses || [], volume: mesh.volume(items) };
  fpCache.set(f, r);
  return r;
}
// the file plynth reads a print's shape from: its 3MF if it has one, else its STL
const shapeFile = (folder, p) => {
  if (typeof p.file !== "string" || p.file.split(/[\\/]/).includes("..") || path.isAbsolute(p.file)) return null;
  const stl = p.file.replace(/\.[^./]*$/, "") + ".stl";
  return [p.file, stl].find((f) => /\.(3mf|stl)$/i.test(f) && fs.existsSync(path.join(folder, f))) || null;
};
async function plan(folder) {
  const P = await plates, vj = readJSON(path.join(folder, "viewer.json")), s = settingsFor(folder);
  const prints = Array.isArray(vj.prints) ? vj.prints : [];
  const meshes = new Map();
  for (const p of prints) if (p && typeof p.name === "string") { const f = shapeFile(folder, p), m = f && printMeshes(folder, f); if (m) meshes.set(p.name, { ...m, file: f }); }
  const fps = new Map([...meshes].map(([n, m]) => [n, m.fp || (m.fp = { ...P.footprintOf(mesh.triangles(m.items)), bodies: null })]));
  // each body's heights from the part's bottom, for a part in more than one filament: where one ends and the next begins
  for (const [n, m] of meshes) if (!m.fp.bodies) m.fp.bodies = m.items.map((it) => {
    let z0 = Infinity, z1 = -Infinity;
    for (const me of it.meshes) for (let k = 2; k < me.v.length; k += 3) { if (me.v[k] < z0) z0 = me.v[k]; if (me.v[k] > z1) z1 = me.v[k]; }
    return { z0: Math.round((z0 - m.fp.z0) * 1000) / 1000, z1: Math.round((z1 - m.fp.z0) * 1000) / 1000 };
  });
  const declared = [...(Array.isArray(s.own.plates) ? s.own.plates : []), ...(Array.isArray(vj.plates) ? vj.plates : [])];
  const colours = modelColours(folder);
  const out = P.planPlates({ prints, declared, settings: { bed: s.bed, exclude: s.exclude, spacing: s.spacing, slots: s.filament_slots, front: s.front, brim: s.brim }, footprint: (n) => fps.get(n) || null,
    modelColour: (n) => colours.get(n) || null });
  return { ...out, settings: s, meshes, title: vj.title || null };
}
// each part's colour in assembly.glb as the page draws it, by node name, read once a build
const colourCache = new Map();
function modelColours(folder) {
  const f = path.join(folder, "assembly.glb");
  let st; try { st = fs.statSync(f); } catch { return new Map(); }
  const c = colourCache.get(f), stamp = st.mtimeMs + ":" + st.size;
  if (c && c.stamp === stamp) return c.map;
  let map = new Map(); try { map = mesh.glbColours(f); } catch {}
  colourCache.set(f, { stamp, map });
  return map;
}
// a filament as the slicer takes it: its profile, from the print, the project's settings, or the printer's generic one
function profileFor(f, s) {
  const material = f.material || (MATERIALS.exec(f.label || "") || [])[1] || null;
  const colour = f.colour || (f.material ? null : (f.label || "").replace(MATERIALS, "").trim() || null);
  const chosen = f.profile || (material && (s.filaments[material] || s.filaments[material.toUpperCase()])) || s.filaments.default || null;
  const profile = s.printer ? bambu.filamentFor(material || "PLA", s.printer, chosen) : null;
  return { profile, chosen, colour, hex: f.hex || null, material, assumed: !material };
}

// ---------- a plate as a Bambu Studio project 3MF ----------
const centred = (items, fp, flipSlots) => {
  const vols = [];
  items.forEach((it, i) => it.meshes.forEach((me) => {
    const v = new Float64Array(me.v.length);
    for (let k = 0; k < v.length; k += 3) { v[k] = me.v[k] - fp.cx; v[k + 1] = me.v[k + 1] - fp.cy; v[k + 2] = me.v[k + 2] - fp.z0; }
    vols.push({ name: it.name, mesh: { v, t: me.t }, slot: flipSlots ? flipSlots[Math.min(i, flipSlots.length - 1)] : 1 });
  }));
  return vols;
};
// {bytes, filaments: [{label, profile, colour, slot}]} for a plate, or for one part on its own (alone: the part)
async function plate3MF(pl, pp, alone = null) {
  const s = pp.settings, parts = alone ? [{ ...alone, x: s.bed[0] / 2, y: s.bed[1] / 2, rot: 0 }] : pl.parts;
  const slots = new Map();                            // filament key -> slot, in the order the parts use them
  for (const x of parts) for (const f of x.sliceAs || x.filaments) if (!slots.has(f.key)) slots.set(f.key, { f, slot: slots.size + 1, ...profileFor(f, s) });
  const fil = [...slots.values()];
  const missing = s.printer && fil.find((f) => f.chosen && !f.profile);
  if (missing) throw new Error(`Bambu Studio has no filament profile called "${missing.chosen}"`);
  // two slots in one colour are one filament to Bambu Studio, which then cannot place the second: a slot whose colour
  // is not recorded, or repeats one before it, gets a stand-in colour of its own, for the slicer only
  const P = await plates, taken = new Set();
  for (const f of fil) {
    let hx = f.hex || P.colourHex(f.colour);
    if (!hx || taken.has(hx)) { hx = Object.values(P.COLOURS).find((c) => !taken.has(c)); f.standIn = true; }
    f.colour = hx;
    taken.add(hx);
  }
  const objects = [];
  for (const x of parts) {
    const m = pp.meshes.get(x.name);
    const mySlots = (x.sliceAs || x.filaments).map((f) => slots.get(f.key).slot);
    const multi = x.filaments.length > 1;
    if (multi) objects.push({ name: x.label, x: x.x, y: x.y, rot: x.rot, settings: x.settings, volumes: centred(m.items, m.fp, mySlots) });
    else for (const it of m.items)                   // each piece of a print an object of its own, moved together
      objects.push({ name: m.items.length > 1 ? `${x.label} ${objects.filter((o) => o.of === x.name).length + 1}` : x.label, of: x.name, x: x.x, y: x.y, rot: x.rot,
        settings: x.settings, volumes: centred([it], m.fp, mySlots) });
  }
  let settings = null;
  // a project that names its printer and process gets them or no plate: one without them looks ready to print
  if (s.printer && s.process) {
    const none = fil.find((f) => !f.profile);
    const why = !bambu.locate() ? "Bambu Studio is not installed" : !s.machine ? `Bambu Studio has no printer called "${s.printer}"`
      : none ? `Bambu Studio has no ${none.material || "PLA"} filament profile for ${s.printer}` : null;
    if (why) throw new Error(`the project's printer settings cannot be applied: ${why}`);
    settings = await bambu.projectSettings({ machine: s.printer, process: s.process, plateType: s.plate_type,
      overrides: pl.settings, filaments: fil.map((f) => ({ profile: f.profile, colour: f.colour })) });
  }
  const pauses = parts.flatMap((x) => pp.meshes.get(x.name).pauses);
  const bytes = bambu.project3MF({ pauses, title: alone ? alone.label : pl.name, objects, settings: settings || {}, appVersion: bambu.version() });
  return { bytes, settings: !!settings, filaments: fil.map((f) => ({ label: f.f.label, profile: f.profile, colour: f.standIn ? null : f.colour, slot: f.slot,
    assumed: f.assumed, from_model: f.f.fromModel || undefined, stand_in: f.standIn || undefined, agreed: f.f.agreed === false ? false : undefined })) };
}

// ---------- the rough figures, at once ----------
// each print's mesh, measured once; the profile its filament and the plate's settings give, from Bambu Studio's
const statsOf = (P, m) => m.stats || (m.stats = P.addStats(m.items.flatMap((it) => it.meshes.map((me) => P.meshStats(me.v, me.t)))));
const profCache = new Map();
function roughProfile(s, f, overrides) {
  const fp = profileFor(f, s), key = JSON.stringify([s.printer, s.process, fp.profile, overrides || {}]);
  if (profCache.has(key)) return profCache.get(key);
  let prof = {};
  if (s.printer && s.process && bambu.locate()) { try { prof = bambu.roughProfile(s.process, fp.profile, overrides); } catch {} }
  else if (fp.material === "PLA") prof = { density: 1.24 };
  profCache.set(key, prof);
  return prof;
}
// calibration: per project, the rough and Bambu Studio's figures for every plate and part it has sliced
const calFile = (folder) => path.join(bambu.cacheDir(), "calibration", bambu.hash(path.resolve(folder)) + ".json");
function calibrationFor(P, folder) { return P.calibration(readJSON(calFile(folder)).pairs); }
function remember(folder, key, rough, sl, model) {
  if (!sl || sl.error || !rough) return;
  const f = calFile(folder), d = readJSON(f), pairs = (Array.isArray(d.pairs) ? d.pairs : []).filter((x) => x.key !== key);
  pairs.push({ key, model, rough_s: rough.seconds, bambu_s: sl.seconds, rough_g: rough.grams, bambu_g: sl.filaments.reduce((a, x) => a + x.grams, 0) });
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ folder: path.resolve(folder), pairs: pairs.slice(-200) }, null, 1));
}
function roughFor(P, j, pl, x = null) {
  const p = j.plan, parts = x ? [x] : pl.parts;
  return P.roughEstimate(parts.filter((q) => p.meshes.get(q.name)).map((q) => ({ stats: statsOf(P, p.meshes.get(q.name)), profile: roughProfile(p.settings, q.filaments[0], { ...pl.settings, ...q.settings }) })));
}

// ---------- the work for one folder: the plan and the files at once, and Bambu Studio's slices in the background ----------
// Slicing never waits on the page: plynth starts it when it starts, and again when a build or the settings change
// the plates (watch), one Bambu Studio at a time, the plates first and then each part alone, and the plate the
// page is showing first of all. Each slice is cached by the 3MF's bytes, so what has not changed is not sliced again
const jobs = new Map();
const QUEUE = [];
let running = 0;
function pump() {
  if (running || !QUEUE.length) return;
  const t = QUEUE.shift();
  if (t.job.stale) { t.job.pending--; return pump(); }
  running++; t.job.now = t.what;
  t.run().finally(() => { running--; t.job.pending--; t.job.now = null; pump(); });
}
const stampOf = (folder, p) => {
  const st = (f) => { try { const x = fs.statSync(f); return x.mtimeMs + ":" + x.size; } catch { return "-"; } };
  return bambu.hash([st(path.join(folder, "viewer.json")), st(settingsFile(folder)), ...(p ? [...p.meshes.values()].map((m) => st(path.join(folder, m.file))) : [])].join("|"));
};
// the folder's plates now: the plan at once, then the 3MFs, then the slicing. write: each plate's 3MF in
// FOLDER/plates/; slice: queue Bambu Studio's slices (fresh: not from the cache)
async function state(folder, { write = true, slice = true, fresh = false } = {}) {
  folder = path.resolve(folder);
  let j = jobs.get(folder);
  if (!j || j.stamp !== stampOf(folder, j.plan) || fresh) {
    if (j) j.stale = true;
    const p = await plan(folder);
    j = { folder, stamp: stampOf(folder, p), plan: p, files: {}, bytes: {}, slices: {}, parts: {}, rough: {}, roughParts: {}, errors: [], pending: 0, sliced: false, fresh };
    jobs.set(folder, j);
    const s = p.settings;
    j.slicer = !s.printer ? "no printer is set" : !bambu.locate() ? "Bambu Studio is not installed" : !s.machine ? `Bambu Studio has no printer called "${s.printer}"`
      : !s.process ? "no process is set" : null;
    const P = await plates;
    j.model = P.ROUGH_MODEL;
    for (const pl of p.plates) { j.rough[pl.id] = roughFor(P, j, pl); for (const x of pl.parts) j.roughParts[x.name] = roughFor(P, j, pl, x); }
    j.ready = makeFiles(folder, j, write).catch((e) => { j.errors.push(e.message); });
  }
  if (slice && !j.sliced) { j.sliced = true; j.ready = j.ready.then(() => startSlicing(j)); }
  return j;
}
async function makeFiles(folder, j, write) {
  const p = j.plan, dir = path.join(folder, "plates"), made = [];
  for (const pl of p.plates) {
    if (!pl.parts.length) continue;
    let r;
    try { r = await plate3MF(pl, p); } catch (e) { j.errors.push(`${pl.name}: ${e.message}`); continue; }
    j.files[pl.id] = { file: `plates/${pl.id}.3mf`, settings: r.settings, filaments: r.filaments };
    j.bytes[pl.id] = r;
    if (!write) continue;
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, pl.id + ".3mf");
    let same = false; try { same = fs.readFileSync(f).equals(r.bytes); } catch {}
    if (!same) fs.writeFileSync(f, r.bytes);
    made.push(pl.id + ".3mf");
  }
  if (!write) return;
  // the 3MFs of plates there are no longer: only those plynth wrote, as its list in the folder says
  const listFile = path.join(dir, ".plynth-plates.json"), was = readJSON(listFile).files || [];
  for (const f of was) if (!made.includes(f) && /^[a-z0-9-]+\.3mf$/.test(f)) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
  if (made.length || was.length) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(listFile, JSON.stringify({ written_by: "plynth: each plate's 3MF, remade when the plates change", files: made }, null, 1) + "\n"); }
}
function startSlicing(j) {
  if (j.slicer) return;
  const p = j.plan, fresh = j.fresh;
  const add = (what, run) => { j.pending++; QUEUE.push({ job: j, what, run }); };
  for (const pl of p.plates) {
    const r = j.bytes[pl.id];
    if (!r || !r.settings) continue;
    j.slices[pl.id] = null;
    add(pl.id, () => bambu.slice(r.bytes, { fresh }).then((x) => { j.slices[pl.id] = x; remember(j.folder, "plate:" + bambu.hash(r.bytes.toString("base64")), j.rough[pl.id], x, j.model); }));
  }
  for (const pl of p.plates) for (const x of pl.parts) {
    if (j.parts[x.name] !== undefined) continue;
    j.parts[x.name] = null;
    add(pl.id + "/" + x.name, async () => {
      try {
        const r = await plate3MF(pl, p, x);
        j.parts[x.name] = r.settings ? await bambu.slice(r.bytes, { fresh }) : { error: "no settings" };
        remember(j.folder, "part:" + bambu.hash(r.bytes.toString("base64")), j.roughParts[x.name], j.parts[x.name], j.model);
      } catch (e) { j.parts[x.name] = { error: e.message }; }
    });
  }
  pump();
}
// the plate the page shows goes to the front of the queue
function first(j, id) {
  const i = QUEUE.findIndex((t) => t.job === j && t.what === id);
  if (i > 0) QUEUE.unshift(...QUEUE.splice(i, 1));
}
// plynth serving a folder keeps its plates current: now, and whenever a build or the settings change them
function watch(folder) {
  const go = () => state(folder).then((j) => j.ready).catch(() => {});
  go();
  setInterval(() => { const j = jobs.get(path.resolve(folder)); if (!j || j.stamp !== stampOf(folder, j.plan)) go(); }, 3000).unref();
}
// wait until every slice is in
async function settle(j) {
  await j.ready;
  while (j.pending > 0) await new Promise((r) => setTimeout(r, 200));
  return j;
}
// what the page and plynth plates --json get: the plan, each plate's file and filaments, the rough figures at once
// (scaled by the project's calibration) and Bambu Studio's when they are in
async function report(j, folder) {
  const P = await plates, p = j.plan, s = p.settings, cal = calibrationFor(P, j.folder);
  const mat = (m) => m && (m.items.length ? m : null);
  const est = (r) => r && { seconds: Math.round(r.seconds * cal.time), grams: Math.round(r.grams * cal.grams * 10) / 10,
    metres: Math.round(r.metres * cal.grams * 100) / 100, rough_seconds: r.seconds, rough_grams: r.grams };
  const queued = QUEUE.filter((t) => t.job === j).map((t) => t.what);
  // the person's filament library, read each time, so a reel added or used up shows at once
  const lib = library.read(), stock = (f) => (lib.exists && !lib.error ? P.stockOf(f, lib.reels) || undefined : undefined);
  const wait = (what, done) => (done ? undefined : j.now === what ? "slicing" : queued.includes(what) ? `${queued.indexOf(what) + (j.now ? 1 : 0)} ahead` : undefined);
  const out = {
    folder, settings_file: s.file, settings_exist: s.exists, settings_stamp: j.stamp, printer: s.printer, process: s.process, plate_type: s.plate_type,
    bed: p.bed, exclude: p.exclude, spacing: p.spacing, filament_slots: p.slots, filament_slots_default: s.slots_default || undefined, slicer: j.slicer ? { error: j.slicer } : { name: "Bambu Studio", version: bambu.version() },
    calibration: { time: Math.round(cal.time * 1000) / 1000, grams: Math.round(cal.grams * 1000) / 1000, slices: cal.n },
    busy: j.pending > 0, errors: j.errors,
    library: { file: lib.file, exists: lib.exists, reels: lib.reels.length, error: lib.error },
    plates: p.plates.map((pl) => ({
      id: pl.id, number: pl.number, name: pl.name, how: pl.how, test: pl.test, note: pl.note, warnings: pl.warnings, settings: pl.settings,
      why_separate: pl.why_separate, filament_changes: pl.changes.length ? pl.changes : undefined,
      filaments: ((j.files[pl.id] && j.files[pl.id].filaments) || pl.filaments.map((f) => ({ label: f.label, colour: f.hex || f.colour, from_model: f.fromModel || undefined, agreed: f.agreed === false ? false : undefined })))
        .map((f, i) => ({ ...f, material: pl.filaments[i] ? pl.filaments[i].material : undefined, stock: stock(pl.filaments[i]) })),
      not_agreed: pl.parts.filter((x) => x.filaments.some((f) => f.agreed === false)).map((x) => x.label),
      file: j.files[pl.id] ? j.files[pl.id].file : null, estimate: est(j.rough[pl.id]), slice: j.slices[pl.id] ?? null,
      waiting: j.slicer ? undefined : wait(pl.id, j.slices[pl.id]),
      parts: pl.parts.map((x) => ({ name: x.name, label: x.label, file: x.file, x: x.x, y: x.y, rot: x.rot, w: x.w, d: x.d, h: x.h, brim: x.brim || undefined,
        filaments: x.filaments.map((f) => ({ label: f.label, colour: f.hex || f.colour, material: f.material || undefined, from_model: f.fromModel || undefined, agreed: f.agreed === false ? false : undefined, stock: stock(f) })),
        sliced_as: x.sliceAs ? x.sliceAs.map((f) => f.label) : undefined, inherits: x.inherits || undefined,
        recorded: x.own ? x.own.map((f) => f.label) : undefined, settings: x.settings, support: x.support, grams: x.grams, test: x.test, note: x.note,
        volume_cm3: mat(p.meshes.get(x.name)) ? Math.round(p.meshes.get(x.name).volume / 10) / 100 : null,
        estimate: est(j.roughParts[x.name]), slice: j.parts[x.name] ?? null, waiting: j.slicer ? undefined : wait(pl.id + "/" + x.name, j.parts[x.name]) })),
    })),
    unplaced: p.unplaced,
  };
  // the totals the panel shows: every plate, and the print tests apart; rough while any of it is
  const sum = (list) => {
    let seconds = 0, grams = 0, rough = false;
    for (const pl of list) {
      const sl = pl.slice && !pl.slice.error ? pl.slice : null;
      if (sl) { seconds += sl.seconds; grams += sl.filaments.reduce((a, f) => a + f.grams, 0); }
      else if (pl.estimate) { seconds += pl.estimate.seconds; grams += pl.estimate.grams; rough = true; }
    }
    return { count: list.length, seconds: Math.round(seconds), grams: Math.round(grams * 10) / 10, spool_percent: Math.round(grams / 10 * 10) / 10, rough };
  };
  out.totals = { plates: sum(out.plates.filter((x) => !x.test)), print_tests: sum(out.plates.filter((x) => x.test)) };
  return out;
}

module.exports = { plate3MF, settingsFile, settingsFor, writeSettings, choices, plan, state, settle, report, watch, first, calFile, PLATE_TYPES, KEYS };

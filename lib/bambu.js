// Bambu Studio, for the plates: its printer, process and filament profiles, a plate written as a Bambu Studio project
// 3MF with its settings in it, and that 3MF sliced by Bambu Studio's own command line for the time and filament.
//
// Background estimates never open a window. Only an explicit slice command asks for
// --export-3mf, which may briefly register a Dock icon for thumbnail generation.
// Every run has a private --datadir and leaves the user's settings alone.
// Plain Node, no dependencies.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const { zip } = require("./mesh");

// ---------- where Bambu Studio is ----------
let found;
function locate() {
  if (found !== undefined) return found;
  found = null;
  const env = process.env.PLYNTH_BAMBU, home = os.homedir();
  const tries = env ? [env] : process.platform === "darwin" ? ["/Applications/BambuStudio.app", path.join(home, "Applications", "BambuStudio.app")]
    : process.platform === "win32" ? [path.join(process.env.PROGRAMFILES || "C:\\Program Files", "Bambu Studio", "bambu-studio.exe")]
    : ["/usr/bin/bambu-studio", "/usr/local/bin/bambu-studio", "/opt/bambu-studio/bin/bambu-studio"];
  for (const t of tries) {
    if (!fs.existsSync(t)) continue;
    const app = /\.app\/?$/.test(t) ? t : null;
    const exe = app ? path.join(app, "Contents", "MacOS", "BambuStudio") : t;
    const res = app ? path.join(app, "Contents", "Resources")
      : [path.join(path.dirname(exe), "resources"), path.join(path.dirname(exe), "..", "share", "BambuStudio"), path.join(path.dirname(exe), "..", "resources")].find((r) => fs.existsSync(path.join(r, "profiles")));
    if (!fs.existsSync(exe) || !res) continue;
    found = { exe, resources: res, app };
    break;
  }
  return found;
}
// the person's own Bambu Studio folder, read for its user presets and updated system profiles; never written
function dataDir() {
  const home = os.homedir();
  return process.platform === "darwin" ? path.join(home, "Library", "Application Support", "BambuStudio")
    : process.platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "BambuStudio")
    : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "BambuStudio");
}
let ver;
function version() {                                   // "02.09.02.62", from the first line of its help
  if (ver !== undefined) return ver;
  const b = locate(); ver = null;
  if (b) {
    const d = scratch();                       // it writes a result.json wherever it runs
    const r = spawnSync(b.exe, ["--help"], { cwd: d, encoding: "utf8", timeout: 20000, windowsHide: true });
    rm(d);
    const m = /BambuStudio-([\d.]+)/.exec((r.stdout || "") + (r.stderr || ""));
    ver = m ? m[1] : null;
  }
  return ver;
}

// ---------- profiles ----------
// every profile Bambu Studio has, by kind and name: the person's own presets first, then the system ones it has
// updated, then those in the app. {file, vendor, user, instantiable, printers, json (read when needed)}
let index = null;
function profiles() {
  if (index) return index;
  index = { machine: new Map(), process: new Map(), filament: new Map() };
  const b = locate(), dd = dataDir(), roots = [];
  try { for (const u of fs.readdirSync(path.join(dd, "user"))) roots.push({ dir: path.join(dd, "user", u), vendor: null, user: true }); } catch {}
  for (const base of [path.join(dd, "system"), b && path.join(b.resources, "profiles")].filter(Boolean)) {
    try { for (const v of fs.readdirSync(base)) if (fs.statSync(path.join(base, v)).isDirectory()) roots.push({ dir: path.join(base, v), vendor: v, user: false }); } catch {}
  }
  for (const r of roots) for (const kind of Object.keys(index)) {
    let files = [];
    try { files = fs.readdirSync(path.join(r.dir, kind)).filter((f) => f.endsWith(".json")); } catch { continue; }
    for (const f of files) {
      const file = path.join(r.dir, kind, f);
      let j; try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
      const name = j.name || f.slice(0, -5);
      if (index[kind].has(name)) continue;
      index[kind].set(name, { name, file, vendor: r.vendor, user: r.user, json: j,
        instantiable: r.user || j.instantiation === "true", printers: Array.isArray(j.compatible_printers) ? j.compatible_printers : [] });
    }
  }
  return index;
}
// A "nil" in a list keeps the value already supplied for that slot.
function applyProfile(base, options, template = false) {
  for (const [k, v] of Object.entries(options)) {
    if (template && templateMetadata.has(k)) continue;
    if (Array.isArray(v) && Array.isArray(base[k]) && v.includes("nil")) base[k] = v.map((x, i) => (x === "nil" ? base[k][i] ?? base[k][0] : x));
    else base[k] = v;
  }
}
const templateMetadata = new Set(["name", "type", "from", "setting_id", "instantiation", "filament_id", "description"]);
// Studio applies the parent first, then the include templates in order, then the profile's own options.
function flatten(kind, name) {
  const entries = profiles()[kind];
  function resolve(profileName, ancestors, includedBy) {
    const p = entries.get(profileName);
    if (!p) {
      if (includedBy) throw new Error(`Bambu Studio ${kind} profile "${includedBy}" includes missing template "${profileName}"`);
      throw new Error(`Bambu Studio has no ${kind} profile called "${profileName}"`);
    }
    if (ancestors.includes(profileName)) {
      throw new Error(`Bambu Studio has a cyclic ${kind} profile reference: ${[...ancestors, profileName].join(" -> ")}`);
    }
    const chain = [...ancestors, profileName];
    const { inherits, include, ...own } = p.json;
    const base = inherits ? resolve(inherits, chain) : {};
    const templates = Array.isArray(include) ? include : include ? [include] : [];
    for (const template of templates) applyProfile(base, resolve(template, chain, profileName), true);
    applyProfile(base, own);
    return base;
  }
  return resolve(name, []);
}
const fits = (p, machine) => !p.printers.length || p.printers.includes(machine);
const list = (kind, machine) => [...profiles()[kind].values()].filter((p) => p.instantiable && (!machine || fits(p, machine))).map((p) => p.name);
// the printer's bed: its size, the corner it keeps for flow calibration, and its height
function machineInfo(name) {
  const m = flatten("machine", name);
  const pts = (a) => (Array.isArray(a) ? a : []).map((s) => String(s).split("x").map(Number)).filter((q) => q.length === 2 && q.every(Number.isFinite));
  const box = (q) => q.length ? [[Math.min(...q.map((x) => x[0])), Math.min(...q.map((x) => x[1]))], [Math.max(...q.map((x) => x[0])), Math.max(...q.map((x) => x[1]))]] : null;
  const area = box(pts(m.printable_area)), ex = box(pts(m.bed_exclude_area));
  return { name, model: m.printer_model || null, nozzle: Array.isArray(m.nozzle_diameter) ? +m.nozzle_diameter[0] : null,
    bed: area ? [area[1][0] - area[0][0], area[1][1] - area[0][1]] : null, exclude: ex && (ex[1][0] - ex[0][0]) * (ex[1][1] - ex[0][1]) > 0 ? [ex] : [],
    height: +m.printable_height || null };
}
// a filament profile for a material on this printer: the project's exact choice, otherwise a generic or Bambu one
function filamentFor(material, machine, chosen) {
  const all = profiles().filament;
  if (chosen) return all.has(chosen) ? chosen : null;
  if (!material) return null;
  const ok = [...all.values()].filter((p) => p.instantiable && fits(p, machine));
  const esc = material.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const re of [new RegExp(`^Generic ${esc}( @|$)`, "i"), new RegExp(`^Bambu ${esc} Basic( @|$)`, "i"), new RegExp(`^Generic ${esc}\\b`, "i")]) {
    const p = ok.find((x) => re.test(x.name));
    if (p) return p.name;
  }
  return null;
}

// what the rough estimate needs from a process and a filament (viewer/plates.mjs, roughEstimate): numbers, the
// first of each list (a printer with two nozzles has one a nozzle)
function roughProfile(proc, filament, overrides = {}) {
  const p = { ...flatten("process", proc), ...Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, str(v)])) };
  const f = filament ? flatten("filament", filament) : {};
  const n = (v) => { const x = parseFloat(Array.isArray(v) ? v[0] : v); return Number.isFinite(x) ? x : undefined; };
  const avg = (...v) => { const xs = v.map(n).filter((x) => x !== undefined); return xs.length ? xs.reduce((a, b) => a + b) / xs.length : undefined; };
  return { layer_height: n(p.layer_height), line_width: avg(p.outer_wall_line_width, p.inner_wall_line_width) || n(p.line_width),
    wall_loops: n(p.wall_loops), top_layers: n(p.top_shell_layers), bottom_layers: n(p.bottom_shell_layers),
    infill: n(p.sparse_infill_density) !== undefined ? n(p.sparse_infill_density) / 100 : undefined,
    wall_speed: avg(p.outer_wall_speed, p.inner_wall_speed), solid_speed: avg(p.internal_solid_infill_speed, p.top_surface_speed),
    infill_speed: n(p.sparse_infill_speed), first_speed: n(p.initial_layer_speed), first_infill_speed: n(p.initial_layer_infill_speed),
    max_flow: n(f.filament_max_volumetric_speed), density: n(f.filament_density), diameter: n(f.filament_diameter),
    min_layer_time: n(f.slow_down_for_layer_cooling) === 0 ? undefined : n(f.slow_down_layer_time) };
}
// the colour names, shared with the page: viewer/plates.mjs
const shared = import(require("url").pathToFileURL(path.join(__dirname, "..", "viewer", "plates.mjs")).href);

// ---------- the CLI, quietly ----------
const str = (v) => (v === true ? "1" : v === false ? "0" : Array.isArray(v) ? v.map(str) : String(v));
function run(args, cwd, timeout) {
  const b = locate();
  return new Promise((resolve) => {
    const child = spawn(b.exe, args, { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    try { os.setPriority(child.pid, 15); } catch {}  // behind whatever the person is doing
    let out = "", t = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.stdout.on("data", (c) => { out = (out + c).slice(-20000); });
    child.stderr.on("data", (c) => { out = (out + c).slice(-20000); });
    child.on("error", (e) => { clearTimeout(t); resolve({ code: -1, out: e.message }); });
    child.on("exit", (code, sig) => { clearTimeout(t); resolve({ code: sig ? -1 : code, out, killed: !!sig }); });
  });
}
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "plynth-bambu-"));
const rm = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} };
const cacheDir = () => path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "plynth");
const hash = (...xs) => { const h = crypto.createHash("sha256"); for (const x of xs) h.update(typeof x === "string" ? x : JSON.stringify(x)); return h.digest("hex").slice(0, 24); };
const TETRA = "solid t\nfacet normal 0 0 -1\nouter loop\nvertex 0 0 0\nvertex 0 10 0\nvertex 10 0 0\nendloop\nendfacet\nfacet normal 0 -1 0\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 0 10\nendloop\nendfacet\nfacet normal -1 0 0\nouter loop\nvertex 0 0 0\nvertex 0 0 10\nvertex 0 10 0\nendloop\nendfacet\nfacet normal 1 1 1\nouter loop\nvertex 10 0 0\nvertex 0 10 0\nvertex 0 0 10\nendloop\nendfacet\nendsolid t\n";

// the whole project's settings, as Bambu Studio writes them into a project 3MF: the printer, the process with the
// plate's own settings over it, and a filament for each slot in its colour. Bambu Studio merges them itself
// (--export-settings), so they are what it would save. Cached by what goes in
async function projectSettings({ machine, process: proc, filaments, overrides = {}, plateType }) {
  const m = flatten("machine", machine), p = flatten("process", proc);
  for (const [k, v] of Object.entries(overrides)) p[k] = str(v);
  if (plateType) p.curr_bed_type = plateType;
  const { colourHex } = await shared;
  const fs_ = filaments.map((f) => { const j = flatten("filament", f.profile); const hx = colourHex(f.colour); if (hx) j.filament_colour = [hx]; return j; });
  for (const [j, name] of [[m, machine], [p, proc]]) { j.name = name; j.from = "system"; j.instantiation = "true"; }
  filaments.forEach((f, i) => { fs_[i].name = f.profile; fs_[i].from = "system"; fs_[i].instantiation = "true"; });
  const key = hash(version() || "", m, p, fs_);
  const file = path.join(cacheDir(), "settings", key + ".json");
  // Bambu Studio keeps a project's setting only if different_settings_to_system names it (process first, then each
  // filament, then the printer); one it does not name is put back to the preset's on opening. --export-settings
  // leaves the list empty, so the plate's own settings are named here
  const named = (out) => {
    const d = Array.isArray(out.different_settings_to_system) ? [...out.different_settings_to_system] : ["", ...fs_.map(() => ""), ""];
    const keys = new Set(String(d[0] || "").split(";").filter(Boolean));
    for (const k of Object.keys(overrides)) keys.add(k);
    if (plateType) keys.add("curr_bed_type");
    d[0] = [...keys].sort().join(";");
    return { ...out, different_settings_to_system: d };
  };
  try { return named(JSON.parse(fs.readFileSync(file, "utf8"))); } catch {}
  const d = scratch();
  try {
    fs.writeFileSync(path.join(d, "m.json"), JSON.stringify(m)); fs.writeFileSync(path.join(d, "p.json"), JSON.stringify(p));
    fs_.forEach((j, i) => fs.writeFileSync(path.join(d, `f${i + 1}.json`), JSON.stringify(j)));
    fs.writeFileSync(path.join(d, "t.stl"), TETRA);
    const r = await run(["--datadir", path.join(d, "dd"), "--debug", "1", "--load-settings", "m.json;p.json",
      "--load-filaments", fs_.map((_, i) => `f${i + 1}.json`).join(";"), "--export-settings", "out.json", "t.stl"], d, 60000);
    let out; try { out = JSON.parse(fs.readFileSync(path.join(d, "out.json"), "utf8")); } catch {}
    if (!out) throw new Error("Bambu Studio did not write the settings: " + lastLine(r.out));
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out));
    return named(out);
  } finally { rm(d); }
}
const lastLine = (s) => (String(s).trim().split("\n").filter((l) => !/^\s*$/.test(l)).slice(-2).join(" ").replace(/\[[^\]]*\]\s*/g, "").slice(0, 300) || "it said nothing");

// ---------- a plate as a Bambu Studio project ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (v) => { const s = (Math.round(v * 1e6) / 1e6).toString(); return s === "-0" ? "0" : s; };
// objects: [{name, volumes: [{name, mesh: {v, t}, slot}], settings: {}, x, y, rot}], each object's meshes in its
// own frame, centred where the plate puts it; slots count from 1. settings: projectSettings()'s
function project3MF({ title, objects, settings, appVersion, pauses = [] }) {
  // A pause stops the whole plate, even when several copies need it.
  const heights = [...new Set(pauses.filter((z) => Number.isFinite(z) && z > 0))].sort((a, b) => a - b);
  const layers = heights.map((z) => '<layer top_z="' + z + '" type="1" extruder="1" color="" extra="" gcode="M601"/>').join("\n");
  const pauseXML = '<?xml version="1.0" encoding="UTF-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="1"/>\n' +
    layers + '\n<mode value="SingleExtruder"/>\n</plate>\n</custom_gcodes_per_layer>\n';
  let id = 0;
  const res = [], items = [], cfg = [];
  objects.forEach((o, n) => {
    const parts = o.volumes.map((vol) => {
      const vid = ++id, v = vol.mesh.v, t = vol.mesh.t, xs = [];
      for (let i = 0; i < v.length; i += 3) xs.push(`<vertex x="${num(v[i])}" y="${num(v[i + 1])}" z="${num(v[i + 2])}"/>`);
      const ts = [];
      for (let i = 0; i < t.length; i += 3) ts.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`);
      res.push(`  <object id="${vid}" type="model"><mesh><vertices>${xs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>\n`);
      return { vid, vol };
    });
    const oid = ++id, a = ((o.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    res.push(`  <object id="${oid}" type="model" name="${esc(o.name)}"><components>${parts.map((p) => `<component objectid="${p.vid}"/>`).join("")}</components></object>\n`);
    items.push(`  <item objectid="${oid}" transform="${num(c)} ${num(s)} 0 ${num(-s)} ${num(c)} 0 0 0 1 ${num(o.x)} ${num(o.y)} 0" printable="1"/>\n`);
    const meta = (k, v) => `    <metadata key="${esc(k)}" value="${esc(str(v))}"/>\n`;
    cfg.push(`  <object id="${oid}">\n` + meta("name", o.name) + meta("extruder", o.volumes[0].slot || 1)
      + Object.entries(o.settings || {}).map(([k, v]) => meta(k, v)).join("")
      + parts.map((p) => `    <part id="${p.vid}" subtype="normal_part">\n  ` + meta("name", p.vol.name || o.name) + "  " + meta("matrix", "1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1")
        + "  " + meta("extruder", p.vol.slot || 1) + "    </part>\n").join("")
      + "  </object>\n");
    o._oid = oid; o._n = n;
  });
  // with Bambu Studio's settings in it, it is a Bambu Studio project, which Bambu Studio opens with them; without, a
  // plain 3MF any slicer opens, the parts where the plate has them
  const own = settings && Object.keys(settings).length > 0;
  const model = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">\n'
    + (own ? ` <metadata name="Application">BambuStudio-${esc(appVersion || "02.09.02.62")}</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n` : ' <metadata name="Application">Plynth</metadata>\n')
    + ` <metadata name="Title">${esc(title)}</metadata>\n <metadata name="Designer">Plynth</metadata>\n`
    + " <resources>\n" + res.join("") + " </resources>\n <build>\n" + items.join("") + " </build>\n</model>\n";
  const plate = "  <plate>\n" + `    <metadata key="plater_id" value="1"/>\n    <metadata key="plater_name" value="${esc(title)}"/>\n    <metadata key="locked" value="false"/>\n`
    + objects.map((o) => `    <model_instance>\n      <metadata key="object_id" value="${o._oid}"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="${100 + o._n}"/>\n    </model_instance>\n`).join("")
    + "  </plate>\n";
  const config = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + cfg.join("") + plate + "</config>\n";
  return zip([
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n'],
    ["3D/3dmodel.model", model],
    ...(own ? [["Metadata/project_settings.config", JSON.stringify(settings, null, 4) + "\n"]] : []),
    ["Metadata/model_settings.config", config],
    ...(layers ? [["Metadata/custom_gcode_per_layer.xml", pauseXML]] : []),
  ]);
}

// ---------- slicing, for the time and the filament: G-code only, which opens nothing ----------
// {seconds, filaments: [{slot, grams, metres}], layer_height, warnings} or {error}; cached by the 3MF's bytes
async function slice(bytes, { timeout = 600000, fresh = false } = {}) {
  const key = hash(version() || "", bytes.toString("base64"));
  const file = path.join(cacheDir(), "slices", key + ".json");
  if (!fresh) { try { return { ...JSON.parse(fs.readFileSync(file, "utf8")), cached: true }; } catch {} }
  const t0 = Date.now();
  const d = scratch();
  try {
    fs.writeFileSync(path.join(d, "plate.3mf"), bytes);
    const r = await run(["--datadir", path.join(d, "dd"), "--debug", "1", "--slice", "0", "--outputdir", "out", "plate.3mf"], d, timeout);
    let res; try { res = JSON.parse(fs.readFileSync(path.join(d, "out", "result.json"), "utf8")); } catch {}
    const sp = res && res.sliced_plates && res.sliced_plates[0];
    if (r.killed) return { error: `Bambu Studio took more than ${Math.round(timeout / 1000)} s` };
    if (!res || res.return_code !== 0 || !sp) return { error: (res && res.error_string) || lastLine(r.out) };
    // the G-code's header has the length of each filament, which result.json does not
    let head = "";
    try { const fd = fs.openSync(path.join(d, "out", "plate_1.gcode"), "r"), b = Buffer.alloc(16384); head = b.toString("utf8", 0, fs.readSync(fd, b, 0, b.length, 0)); fs.closeSync(fd); } catch {}
    const lens = (/; total filament length \[mm\] : ([\d.,\s]+)/.exec(head) || [, ""])[1].split(",").map(Number).filter(Number.isFinite);
    const out = {
      seconds: Math.round(sp.total_predication || 0), layer_height: res.layer_height ? Math.round(res.layer_height * 1000) / 1000 : null,
      filaments: (sp.filaments || []).map((f, i) => ({ slot: f.id, grams: Math.round(f.total_used_g * 100) / 100, metres: lens[i] != null ? Math.round(lens[i] / 10) / 100 : null })),
      support_seconds: Math.round(Object.entries(sp.feature_type_times || {}).filter(([k]) => /support/i.test(k)).reduce((a, [, v]) => a + v, 0)),
      objects: (sp.objects || []).map((o) => ({ name: o.name, x: o.bbox && Math.round((o.bbox.x + o.bbox.width / 2) * 10) / 10, y: o.bbox && Math.round((o.bbox.y + o.bbox.depth / 2) * 10) / 10 })),
      warnings: sp.warning_message ? [sp.warning_message] : [], bambu: version(), took_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out));
    return out;
  } finally { rm(d); }
}

// Only for an explicitly requested printable archive. Never reuse an estimate.
async function exportJob(bytes) {
  if (!locate()) throw new Error("Install Bambu Studio to slice a plate");
  const d = scratch();
  try {
    fs.writeFileSync(path.join(d, "plate.3mf"), bytes);
    const r = await run(["--datadir", path.join(d, "dd"), "--debug", "1", "--slice", "1",
      "--outputdir", path.join(d, "out"), "--export-3mf", "job.gcode.3mf", "plate.3mf"], d, 600000);
    if (r.killed) throw new Error("Bambu Studio timed out after 10 minutes");
    const file = path.join(d, "out", "job.gcode.3mf");
    if (r.code !== 0 || !fs.existsSync(file)) throw new Error("Bambu Studio export failed: " + lastLine(r.out));
    const report = JSON.parse(fs.readFileSync(path.join(d, "out", "result.json"), "utf8"));
    if (report.return_code !== 0 || report.sliced_plates?.length !== 1) throw new Error(report.error_string || "Expected one sliced plate");
    const warning = report.sliced_plates[0].warning_message;
    if (warning) throw new Error("Review this plate in Studio before printing: " + warning);
    return fs.readFileSync(file);
  } finally { rm(d); }
}

module.exports = { exportJob, locate, version, dataDir, profiles, flatten, list, machineInfo, filamentFor, roughProfile, projectSettings, project3MF, slice, hash, cacheDir };

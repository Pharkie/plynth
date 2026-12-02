// The filament library: the reels a person owns, in one file of their own that every project reads. The Filaments
// panel shows and edits it through plynth's server, plynth filaments lists and edits it, and the agent may edit the
// file directly. docs/filaments.md is the format. Plain Node, no dependencies.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

// ~/.config/plynth/filaments.json, or under XDG_CONFIG_HOME, or %APPDATA% on Windows; PLYNTH_FILAMENTS names another
function libraryFile() {
  if (process.env.PLYNTH_FILAMENTS) return path.resolve(process.env.PLYNTH_FILAMENTS);
  const base = process.env.XDG_CONFIG_HOME
    || (process.platform === "win32" ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming") : path.join(os.homedir(), ".config"));
  return path.join(base, "plynth", "filaments.json");
}
const stampOf = (f) => { try { const s = fs.statSync(f); return s.mtimeMs.toString(36) + "-" + s.size.toString(36); } catch { return "none"; } };

// ---------- a reel's fields, each checked the same way whoever sets it ----------
const HEX = /^#[0-9a-f]{6}$/i;
const text = (n) => (v) => (typeof v === "string" && v.trim().length <= n ? v.trim() : undefined);
const FIELDS = {
  material: text(40), colour: text(120), brand: text(80), product: text(160), notes: text(1000), source: text(160),
  // one colour, or a reel of several: a list, in bands across the swatch, or fading if pattern is "gradient"
  hex: (v) => {
    const list = (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,]+/).filter(Boolean) : []).map((h) => (/^[0-9a-f]{6}$/i.test(h) ? "#" + h : h));
    if (!list.length || list.length > 8 || !list.every((h) => HEX.test(h))) return undefined;
    return list.length === 1 ? list[0].toUpperCase() : list.map((h) => h.toUpperCase());
  },
  pattern: (v) => (v === "gradient" || v === "bands" ? v : undefined),
  price: (v) => (Number.isFinite(+v) && +v >= 0 && +v < 1e6 && v !== "" ? Math.round(+v * 100) / 100 : undefined),
  currency: (v) => (typeof v === "string" && /^[a-z]{3}$/i.test(v.trim()) ? v.trim().toUpperCase() : undefined),
  link: (v) => (typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) && v.length < 1000 ? v.trim() : undefined),
  bought: (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : undefined),
  // how much of the reel is left, 0 to 100 per cent; null when nobody has said
  left: (v) => (Number.isFinite(+v) && +v >= 0 && +v <= 100 && v !== "" ? Math.round(+v) : undefined),
  // grams of filament on it when new
  weight: (v) => (Number.isFinite(+v) && +v > 0 && +v <= 20000 ? Math.round(+v) : undefined),
};
const KEYS = Object.keys(FIELDS);
const newId = () => "r" + crypto.randomBytes(4).toString("hex");
// a reel as written, made regular: the fields it has that check, unknown keys kept as they are
function normal(r, i) {
  const out = { id: typeof r.id === "string" && /^[\w-]{1,40}$/.test(r.id) ? r.id : "n" + i };
  for (const [k, v] of Object.entries(r)) {
    if (k === "id") continue;
    if (!FIELDS[k]) { out[k] = v; continue; }
    if (v === null) { out[k] = null; continue; }
    const ok = FIELDS[k](v);
    if (ok !== undefined) out[k] = ok;
  }
  if (!("left" in out)) out.left = null;
  return out;
}

// ---------- reading and writing ----------
// {file, exists, stamp, reels, imported}: a missing file is an empty library; a bare list is a list of reels
function read() {
  const file = libraryFile(), exists = fs.existsSync(file);
  let raw = {};
  if (exists) {
    try { raw = JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (e) { return { file, exists, stamp: stampOf(file), reels: [], imported: [], error: `${file} is not JSON: ${e.message}` }; }
  }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.reels) ? raw.reels : [];
  const reels = list.filter((r) => r && typeof r === "object" && !Array.isArray(r)).map(normal);
  const seen = new Set();
  for (const r of reels) { while (seen.has(r.id)) r.id = newId(); seen.add(r.id); }
  return { file, exists, stamp: stampOf(file), reels, imported: Array.isArray(raw && raw.imported) ? raw.imported.filter((x) => typeof x === "string") : [],
    extra: raw && !Array.isArray(raw) ? raw : {} };
}
function write(lib) {
  const file = lib.file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { reels: _r, imported: _i, about: _a, ...rest } = lib.extra || {};
  const body = { about: "Plynth's filament library: the reels you own. Its format is at https://github.com/Pharkie/plynth/blob/main/docs/filaments.md", ...rest,
    reels: lib.reels.map((r) => (/^n\d+$/.test(r.id) ? { ...r, id: newId() } : r)), ...(lib.imported.length ? { imported: lib.imported } : {}) };
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + "\n");
  fs.renameSync(tmp, file);
  return read();
}
// the fields of a change, checked: {set} or {error}; null clears a field
function check(fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return { error: "send an object of fields" };
  const set = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k === "id") continue;
    if (!FIELDS[k]) return { error: `a reel has no field "${k}"; its fields are ${KEYS.join(", ")}` };
    if (v === null || v === "") { set[k] = null; continue; }
    const ok = FIELDS[k](v);
    if (ok === undefined) return { error: `"${k}" cannot be ${JSON.stringify(v).slice(0, 80)}` };
    set[k] = ok;
  }
  return { set };
}
// one change from the panel or the command line: {op: "set", id, set} | {op: "add", reel} | {op: "remove", id}. With
// was, the reel as the page read it, a reel someone else changed since (the agent, say) is not overwritten; without
// it, stamp, the whole library as it was read, does the same for any change. Adding never overwrites anything.
// Returns the library, or {error, status}
function edit(q) {
  const lib = read();
  if (lib.error) return { error: lib.error, status: 500 };
  const at = (id) => lib.reels.findIndex((r) => r.id === id);
  const stale = q.op === "add" ? false : q.was && typeof q.was === "object" ? at(q.id) >= 0 && JSON.stringify(lib.reels[at(q.id)]) !== JSON.stringify(q.was)
    : q.stamp !== undefined && q.stamp !== lib.stamp;
  if (stale) return { error: "the library changed since it was read: here it is again", status: 409, library: lib };
  if (q.op === "add") {
    const c = check(q.reel || {});
    if (c.error) return { error: c.error, status: 400 };
    const r = { id: newId(), left: null, ...Object.fromEntries(Object.entries(c.set).filter(([, v]) => v !== null)) };
    lib.reels.push(r);
    const out = write(lib); out.added = r.id; return out;
  }
  const i = at(q.id);
  if (i < 0) return { error: `no reel "${q.id}" in the library`, status: 404 };
  if (q.op === "remove") { const id = lib.reels[i].id; lib.reels.splice(i, 1); const out = write(lib); out.removed = id; return out; }
  if (q.op === "set") {
    const c = check(q.set);
    if (c.error) return { error: c.error, status: 400 };
    const r = lib.reels[i];
    for (const [k, v] of Object.entries(c.set)) { if (v === null && k !== "left") delete r[k]; else r[k] = v; }
    return write(lib);
  }
  return { error: 'op is "set", "add" or "remove"', status: 400 };
}

// ---------- importing an order list ----------
// Colour words as hex, for a reel bought with a colour in words. Two-word names first; else the last colour word in
// the name ("Sunshine yellow" is yellow). A name with no colour word in it gets no hex, and its swatch is hatched
const WORDS = {
  "teal green": "#00897B", "navy blue": "#1F2A5C", "sky blue": "#6EB4E6", "light blue": "#50A0E6", "dark blue": "#1F3A8A",
  "slate grey": "#6A7480", "slate gray": "#6A7480", "light grey": "#C8C8C8", "light gray": "#C8C8C8", "dark grey": "#555555",
  "dark gray": "#555555", "misty grey": "#A9B0B5", "natural wood": "#B98A5A", "light green": "#8CD278", "dark green": "#1E5A32",
  black: "#1A1A1A", white: "#F5F5F5", grey: "#8C8C8C", gray: "#8C8C8C", silver: "#A6A9AA", red: "#C8282D", orange: "#F07D1E",
  yellow: "#F5DC32", green: "#2DA050", blue: "#2D50B4", navy: "#1F2A5C", teal: "#00897B", cyan: "#00B4D2", purple: "#7D3CA0",
  violet: "#7D3CA0", pink: "#F08CB4", magenta: "#C8288C", brown: "#8C5A32", beige: "#E6D2B4", gold: "#D2AA46", bronze: "#A8763E",
  copper: "#B87333", wood: "#B98A5A", natural: "#E8D9B5", ivory: "#F2EBD9", cream: "#F2E8D0",
};
function hexOfWords(name) {
  const s = " " + String(name || "").toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ") + " ";
  for (const k of Object.keys(WORDS)) if (k.includes(" ") && s.includes(" " + k + " ")) return WORDS[k];
  let best = null, at = -1;
  for (const k of Object.keys(WORDS)) { if (k.includes(" ")) continue; const i = s.lastIndexOf(" " + k + " "); if (i > at) { at = i; best = WORDS[k]; } }
  return best;
}
// one row of an order list as the reels it brought: a pack of colours ("blue/green", 2 kg) as a reel each; a reel of
// several colours ("Red, blue and green (tri-colour silk)") as one, its swatch in bands; a gradient as one that fades
function reelsOfRow(row) {
  const colour = String(row.colour || "").trim();
  const inBrackets = (/\(([^)]*)\)/.exec(colour) || [])[1] || "";
  const bare = colour.replace(/\s*\([^)]*\)/g, "").trim();
  const kgm = /(\d+(?:\.\d+)?)\s*kg\b/i.exec(`${colour} ${row.product || ""}`), kg = kgm ? +kgm[1] : 1;
  const qty = Number.isInteger(+row.qty) && +row.qty > 0 ? +row.qty : 1;
  const base = { material: row.material, brand: row.brand, product: row.product, currency: row.currency, link: row.link, bought: row.bought, source: row.source };
  const many = /\b(tri|dual|two|three|multi)[- ]?colou?r\b|\brainbow\b/i.test(`${inBrackets} ${row.product || ""}`);
  const gradient = /\bgradient\b/i.test(`${inBrackets} ${row.product || ""}`) || / to /i.test(bare);
  // a pack: colours split by "/", and the pack's weight shared between them
  const parts = bare.split(/\s*\/\s*/).filter(Boolean);
  if (parts.length > 1 && !many && !gradient) {
    const lead = parts[0].split(" ").slice(0, -1).join(" ");
    const names = parts.map((p, i) => (i && lead && !p.includes(" ") ? `${lead} ${p}` : p));
    const each = Number.isFinite(+row.price) ? Math.round((+row.price / names.length) * 100) / 100 : null;
    const out = [];
    for (let q = 0; q < qty; q++) for (const n of names) out.push({ ...base, colour: n, hex: hexOfWords(n), price: each, weight: Math.round((kg * 1000) / names.length),
      notes: `One of ${names.length} reels in a ${kg} kg pack` + (Number.isFinite(+row.price) ? ` (${row.price} ${row.currency || ""} for the pack)`.replace(" )", ")") : "") });
    return out;
  }
  let hex = hexOfWords(bare), pattern;
  if (many || gradient) {
    const words = bare.split(/\s*(?:,|\band\b|\bto\b|\/)\s*/i).map(hexOfWords).filter(Boolean);
    if (words.length > 1) { hex = words; pattern = gradient && !many ? "gradient" : "bands"; }
  }
  return Array.from({ length: qty }, () => ({ ...base, colour, hex, pattern, price: Number.isFinite(+row.price) ? +row.price : null, weight: Math.round(kg * 1000) }));
}
// add the reels an order list brought, once: each reel is known by its link, its bought date and its place among that
// order's reels, and one imported before is never added again, even after it is removed. "left" is unknown
function importFile(src) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(src, "utf8")); } catch (e) { return { error: `${src}: ${e.message}` }; }
  const rows = Array.isArray(raw) ? raw : Array.isArray(raw && raw.orders) ? raw.orders : Array.isArray(raw && raw.reels) ? raw.reels : null;
  if (!rows) return { error: `${src}: no list of orders in it (a list, or {"orders": [...]})` };
  const lib = read();
  if (lib.error) return { error: lib.error };
  const done = new Set(lib.imported), count = new Map(), before = done.size;
  let added = 0, had = 0, bad = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object" || !row.link || !row.bought) { bad++; continue; }
    for (const r of reelsOfRow(row)) {
      const order = `${row.link} ${row.bought}`, n = (count.get(order) || 0) + 1;
      count.set(order, n);
      const key = `${order} ${n}`;
      // already here: imported before, or entered by hand with this link and date
      const byHand = lib.reels.filter((x) => x.link === row.link && x.bought === row.bought).length;
      if (done.has(key) || byHand >= n) { had++; done.add(key); continue; }
      const c = check(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== null)));
      if (c.error) { bad++; continue; }
      lib.reels.push({ id: newId(), ...c.set, left: null });
      done.add(key); added++;
    }
  }
  lib.imported = [...done];
  const out = added || lib.imported.length !== before ? write(lib) : lib;
  return { ...out, added, had, bad };
}

module.exports = { libraryFile, read, write, edit, check, importFile, reelsOfRow, hexOfWords, FIELDS, KEYS };

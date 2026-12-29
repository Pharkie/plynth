#!/usr/bin/env node
// Check the plates before each release: the planner, the 3MF plynth writes for a plate, and, where Bambu Studio is
// installed, that Bambu Studio reads that 3MF's settings.
//
//     node scripts/check-plates.mjs
//
// It fails, naming the check, when:
//   1. two parts on a plate overlap, a part is off the bed or in its no-go corner, a test shares a plate, or five
//      parts that fit one plate (the sofa's V3 panel plate) are spread over two;
//   2. prints of different filaments share a plate the project did not declare, or a declared plate loses a part;
//   3. a part on a declared plate whose filament is not recorded does not take the plate's, or a part with no colour
//      does not take its colour in the model, named in words, or a part whose filament is not agreed is not said so
//      (and sliced as its plate's meanwhile);
//   4. the rough estimate of a plain box is not the box's walls, tops and bottoms and infill;
//   5. a plate's 3MF does not carry each part's own settings, the printer, process and filament, and the moves
//      the plan gives (read back from the ZIP, not from what was meant to go in);
//   6. with Bambu Studio installed: its own slice of that 3MF does not put support where the 3MF asks for it, or
//      keep the parts where the plan put them;
//   7. a plate holds parts of different filaments where no one part needs them all, whatever the printer's filament
//      slots (1, no changer; 4, one AMS); a part needing more filaments than the slots is not flagged, with where to
//      change by hand when its filaments never share a layer; a plate the project fills with two filaments is not
//      said so; or a plate that would fit beside one before it does not say why it is a plate of its own;
//   8. the plates are not numbered 1 to N as listed, and the print tests 1 to M, or "2", "plate 2" and "test 1" do
//      not find those plates;
//   9. a project outside the home folder does not find the plynth.json above it, takes one from a parent someone
//      else owns, or, naming a printer and process that cannot be applied, gets a plate all the same from plynth
//      plates, which then exits 0;
//  10. a part's brim is not counted: brims that meet are not said so, packing puts them closer than the spacing or
//      over the bed's edge, or an automatic brim is not given to a tall thin part, or given to a squat one;
//  11. on an X1 a part is packed over the lines it draws at the front of the bed, or one placed there is not said so;
//      or another printer loses that strip too;
//  12. a part the project placed is moved, whatever its brim or the strip.
// Plain Node, no dependencies.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as P from "../viewer/plates.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const mesh = require(path.join(root, "lib", "mesh.js")), bambu = require(path.join(root, "lib", "bambu.js"));
const project = require(path.join(root, "lib", "project.js"));
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };

// a box, w x d x h, as STL triangles, its corner at x0, y0
function box(w, d, h, x0 = 0, y0 = 0) {
  const v = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]].map(([x, y, z]) => [x + x0, y + y0, z]);
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return new Float64Array(f.flatMap((t) => t.flatMap((i) => v[i])));
}
const boxes = (r) => r.parts.map((x) => ({ x: x.x - x.w / 2, y: x.y - x.d / 2, w: x.w, d: x.d, label: x.label }));
const meets = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.d - 1e-6 && b.y < a.y + a.d - 1e-6;

// ---------- 1 to 3: the plan ----------
const sizes = { big: [200, 120, 20], half: [60, 140, 15], key: [10, 23, 4], pod: [50, 43, 36], knob: [50, 50, 22], test1: [40, 40, 5], test2: [20, 20, 5], huge: [300, 100, 5] };
const fp = (n) => (sizes[n] ? P.footprintOf(box(...sizes[n])) : null);
const prints = [
  { name: "big", file: "big.stl", filament: { material: "PETG", colour: "black" } },
  { name: "half", file: "half.stl", filament: { material: "PETG", colour: "black" }, settings: { enable_support: true, support_type: "tree(auto)" } },
  { name: "key", file: "key.stl", filament: { material: "PETG", colour: "black" } },
  { name: "pod", file: "pod.stl", plate: "Top" },
  { name: "knob", file: "knob.stl", filament: { material: "PETG", colour: "red" } },
  { name: "test1", file: "test1.stl", filament: { material: "PETG", colour: "black" }, test: true },
  { name: "test2", file: "test2.stl", filament: { material: "PETG", colour: "black" }, test: true },
  { name: "huge", file: "huge.stl" },
  { name: "skip", file: "skip.stl", plate: false },
];
const settings = { bed: [256, 256], exclude: [[[0, 0], [18, 28]]], spacing: 5 };
let plan = P.planPlates({ prints, declared: [{ name: "Top", filament: { material: "PETG", colour: "white" } }], settings, footprint: fp });
for (const pl of plan.plates) {
  const b = boxes(pl);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) check(!meets(b[i], b[j]), `1: ${b[i].label} and ${b[j].label} overlap on ${pl.name}`);
  for (const r of b) {
    check(r.x >= 0 && r.y >= 0 && r.x + r.w <= 256 && r.y + r.d <= 256, `1: ${r.label} is off the bed on ${pl.name}`);
    check(!meets(r, { x: 0, y: 0, w: 18, d: 28 }), `1: ${r.label} is in the no-go corner on ${pl.name}`);
  }
  check(pl.warnings.length === 0, `1: ${pl.name} has warnings: ${pl.warnings.join("; ")}`);
  if (pl.test) check(pl.parts.length === 1, `1: the test plate ${pl.name} holds ${pl.parts.length} parts`);
}
const on = (n) => plan.plates.find((pl) => pl.parts.some((x) => x.name === n));
check(on("big") && on("big") === on("half") && on("half") === on("key"), "2: big, half and key are one black PETG and fit one plate, so share it");
check(on("knob") && on("knob") !== on("big"), "2: the red knob shares a plate with black parts");
check(on("test1") && on("test1") !== on("test2") && on("test1") !== on("big"), "1: a test shares a plate");
check(on("pod") && on("pod").name === "Top", "2: the declared plate Top lost the print that names it");
check(plan.unplaced.some((u) => u.name === "huge") && plan.unplaced.some((u) => u.name === "skip"), "2: the print too big for the bed, or the one not printed, is on a plate");
const pod = on("pod") && on("pod").parts.find((x) => x.name === "pod");
check(pod && pod.inherits && pod.filaments[0].colour === "white", "3: a part with no filament on a white plate does not print in white");
// a declared place is kept
plan = P.planPlates({ prints, declared: [{ name: "Placed", parts: [{ print: "big", x: 128, y: 100, rot: 90 }] }], settings, footprint: fp });
const big = plan.plates.find((pl) => pl.name === "Placed").parts[0];
check(big.x === 128 && big.y === 100 && big.rot === 90 && big.w === 120 && big.d === 200, "2: a part placed by the project moved, or did not turn");

// what is seen is what prints: no colour of its own, the model's, in words; nothing at all, said so
plan = P.planPlates({ prints: [{ name: "a", file: "a.stl", filament: { material: "PETG" } }, { name: "b", file: "b.stl" }, { name: "c", file: "c.stl" }],
  settings, footprint: (n) => P.footprintOf(box(30, 30, 5)), modelColour: (n) => ({ a: "#292B2E", b: "#38459E" })[n] || null });
const fa = plan.plates.find((pl) => pl.parts.some((x) => x.name === "a")).parts.find((x) => x.name === "a").filaments[0];
const fb = plan.plates.find((pl) => pl.parts.some((x) => x.name === "b")).parts.find((x) => x.name === "b").filaments[0];
const fc = plan.plates.find((pl) => pl.parts.some((x) => x.name === "c")).parts.find((x) => x.name === "c").filaments[0];
check(fa.label === "black PETG" && fa.hex === "#292B2E" && fa.fromModel, `3: a PETG part drawn #292B2E is "${fa.label}", not black PETG in the model's shade`);
check(fb.label === "blue, material not set", `3: a part with nothing recorded, drawn blue, is "${fb.label}"`);
check(fc.label === "Filament not set", `3: a part with nothing recorded or drawn is "${fc.label}"`);
// a filament not agreed yet is said so, takes no colour from the model, and is sliced as its plate's meanwhile
plan = P.planPlates({ prints: [{ name: "q", file: "q.stl", filament: { agreed: false }, plate: "Black" }, { name: "r", file: "r.stl", filament: { agreed: false } }],
  declared: [{ name: "Black", filament: { material: "PETG", colour: "black" } }], settings, footprint: () => P.footprintOf(box(30, 30, 5)), modelColour: () => "#C8282D" });
const q = plan.plates.find((pl) => pl.name === "Black").parts[0], r = plan.plates.find((pl) => pl.parts.some((x) => x.name === "r")).parts[0];
check(q.filaments[0].label === "Filament not agreed yet" && q.sliceAs && q.sliceAs[0].label === "black PETG" && plan.plates.find((pl) => pl.name === "Black").filaments[0].label === "black PETG",
  `3: a part whose filament is not agreed, on a black PETG plate, is "${q.filaments[0].label}", sliced as ${q.sliceAs && q.sliceAs[0].label}`);
check(r.filaments[0].label === "Filament not agreed yet" && !r.filaments[0].fromModel, `3: a part not agreed took the model's colour: "${r.filaments[0].label}"`);
// the sofa's V3 panel plate: the halves, the backpack, the VU pod and the cable key fit one X1C plate, 5 apart
const v3 = { pr: [243, 141.8, 29.5], pl: [55, 141.8, 17], bp: [75.4, 67.2, 8.9], vu: [50, 43, 36], ck: [10.4, 23.4, 4] };
plan = P.planPlates({ prints: Object.keys(v3).map((k) => ({ name: k, file: k + ".stl", plate: "Panel" })), declared: [{ name: "Panel" }],
  settings, footprint: (n) => P.footprintOf(box(...v3[n])) });
check(plan.plates.length === 1 && plan.plates[0].parts.length === 5 && !plan.plates[0].warnings.length,
  `1: the V3 panel plate's five parts went on ${plan.plates.length} plates: ${plan.plates.map((p) => p.name + ": " + p.parts.map((x) => x.name).join(" ")).join("; ")}`);

// Convex spacing, fixed constraints and repeated parts. A 40 mm disc in
// each opposite corner fits a 78 mm bed, but two 40 mm squares do not.
{
  const disc = (diameter) => P.footprintOf(Array.from({ length: 80 }, (_, i) =>
    [Math.cos(i * Math.PI / 40) * diameter / 2, Math.sin(i * Math.PI / 40) * diameter / 2, 0]).flat());
  const circle = disc(40);
  const pair = [{ name: "a", file: "a.stl" }, { name: "b", file: "b.stl" }];
  const place = (parts, spacing = 5, exclude = []) => P.planPlates({
    prints: pair, settings: { bed: [78, 78], spacing, exclude }, footprint: () => circle,
    declared: parts ? [{ name: "Round", parts, settings: { layer_height: 0.12 } }] : [],
  });
  const anchor = { print: "a", x: 22, y: 22, rot: 45 };
  const fixed = (x, y, gap) => place([anchor, { print: "b", x, y }], gap).plates[0];
  check(!fixed(56, 56).warnings.length, "clear discs with overlapping boxes flagged");
  check(fixed(53, 53).warnings.some(w => /Spacing/.test(w)), "sub-5 mm diagonal gap missed");
  check(fixed(49, 49, 0).warnings.some(w => /Overlapping/.test(w)), "true overlap at zero spacing missed");
  check(fixed(22, 22).warnings.some(w => /Overlapping/.test(w)), "coincident hulls missed");
  for (const parts of [null, [anchor, "b"]]) {
    const got = place(parts);
    const [a, b] = got.plates[0].parts;
    check(got.plates.length === 1 && b && Math.hypot(a.x - b.x, a.y - b.y) >= 44.998 &&
      !got.plates[0].warnings.length, "discs did not share a plate at the requested clearance");
    if (parts) check(a.x === 22 && a.y === 22 && a.rot === 45 && got.plates[0].settings.layer_height === 0.12,
      "packing round a fixed part changed its place or plate settings");
  }
  const blocked = place([anchor, "b"], 5, [[[48, 48], [78, 78]]]);
  check(blocked.plates.length === 2 && blocked.plates.every(p => p.parts.length === 1 && !p.warnings.length),
    "no-go area violated or movable print lost instead of spilling");
  const shapes = [disc(108), disc(106), disc(91), ...Array(4).fill(P.footprintOf(box(63, 27, 8)))];
  const layout = () => P.planPlates({ prints: shapes.map((_, i) => ({ name: "part" + i, file: i + ".stl" })),
    settings, footprint: n => shapes[+n.slice(4)] });
  const packed = layout();
  check(packed.plates.length === 1 && packed.plates[0].parts.length === 7 && !packed.plates[0].warnings.length,
    "packing repeated prints cost a plate or violated spacing");
  check(JSON.stringify(packed) === JSON.stringify(layout()), "layout varies across repeated runs");
  for (const i of [3, 5]) {
    const part = n => packed.plates[0].parts.find(p => p.name === "part" + n);
    const a = part(i), b = part(i + 1);
    check(a && b && a.rot === b.rot && ((a.x === b.x && Math.abs(Math.abs(a.y - b.y) - a.d - 5) < 0.005)
      || (a.y === b.y && Math.abs(Math.abs(a.x - b.x) - a.w - 5) < 0.005)), "matching prints not paired");
  }
}

// ---------- 10 and 12: brims ----------
{
  const fpN = { a: box(40, 40, 5), b: box(40, 40, 5), thin: box(18, 9, 90), squat: box(40, 30, 8), wide: box(246, 40, 5) };
  const f = (n) => P.footprintOf(fpN[n]);
  const outer = { brim_type: "outer_only", brim_width: "8" };
  const prs = (sa, sb) => [{ name: "a", file: "a.stl", settings: sa }, { name: "b", file: "b.stl", settings: sb }];
  const run = (prints, parts, extra = {}) => P.planPlates({ prints, declared: parts ? [{ name: "Hand", parts }] : [], footprint: f, settings: { spacing: 6, ...extra } });
  const none = { brim_type: "no_brim" };
  const warned = (pl) => pl.plates[0].warnings.some((w) => /brim/i.test(w));
  const at = (dx) => [{ print: "a", x: 80, y: 100 }, { print: "b", x: 80 + 40 + dx, y: 100 }];
  const close = run(prs(outer, outer), at(6));
  check(warned(close), `10: two 8 mm brims 6 mm apart are not said to meet: ${JSON.stringify(close.plates[0].warnings)}`);
  check(close.plates[0].parts.map((x) => `${x.x},${x.y},${x.rot}`).join(" ") === "80,100,0 126,100,0", "12: a part placed by the project moved for its brim");
  check(warned(run(prs(outer, none), at(8))), "10: a brim 8 mm wide, 8 mm from a part with none, is not said to be too close");
  check(!run(prs(outer, none), at(15)).plates[0].warnings.length, "10: a brim 8 mm wide, 15 mm from a part with none, is flagged");
  check(!run(prs(none, none), at(6)).plates[0].warnings.length && !run(prs({ brim_type: "inner_only" }, none), at(6)).plates[0].warnings.length,
    "10: parts with no brim, or one inside only, 6 mm apart, are flagged");
  check(!run(prs({}, {}), at(6), { brim: { brim_type: "no_brim" } }).plates[0].warnings.length, "10: the process's no_brim is not taken");
  check(run(prs({}, {}), [{ print: "a", x: 21, y: 100 }], { brim: outer }).plates[0].warnings.some((w) => /off the bed/.test(w)),
    "10: a brim over the bed's edge is not said to be off the bed");
  const packed = run(prs(outer, outer)).plates[0].parts, [p, q] = packed;
  check(packed.length === 2 && Math.max(Math.abs(p.x - q.x) - (p.w + q.w) / 2, Math.abs(p.y - q.y) - (p.d + q.d) / 2) >= 8.1 * 2 + 6 - 0.01,
    `10: two parts with 8 mm brims are packed closer than their brims and the spacing: ${packed.map((x) => `${x.x},${x.y}`).join(" ")}`);
  check(run([{ name: "wide", file: "w.stl", settings: outer }]).unplaced.some((u) => /brim/.test(u.why)), "10: a part whose brim does not fit the bed is not said so");
  const auto = run([{ name: "thin", file: "t.stl" }, { name: "squat", file: "s.stl" }]);
  const got = Object.fromEntries(auto.plates.flatMap((pl) => pl.parts).map((x) => [x.name, x.brim]));
  check(got.thin > 8 && got.thin < 14 && got.squat === 0, `10: automatic brims: thin tall box ${got.thin} mm, squat box ${got.squat} mm`);
}

// ---------- 11 and 12: the X1's start lines, through the project's settings ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-check-"));
  const stl = (name, ...size) => {
    const tri = box(...size);
    let out = "solid b\n";
    for (let i = 0; i < tri.length; i += 9) out += `facet normal 0 0 0\nouter loop\n${[0, 3, 6].map((k) => `vertex ${tri[i + k]} ${tri[i + k + 1]} ${tri[i + k + 2]}\n`).join("")}endloop\nendfacet\n`;
    fs.writeFileSync(path.join(tmp, name + ".stl"), out + "endsolid b\n");
  };
  try {
    stl("slab", 120, 236, 5); stl("deep", 245, 245, 5); stl("cube", 20, 20, 5);
    fs.writeFileSync(path.join(tmp, "viewer.json"), JSON.stringify({ prints: ["slab", "deep", "cube"].map((name) => ({ name, file: name + ".stl" })) }));
    const planFor = async (printer, extra = {}) => {
      fs.writeFileSync(path.join(tmp, "plynth.json"), JSON.stringify({ printer, ...extra }));
      return project.plan(tmp);
    };
    const front = (pl) => Math.min(...pl.plates.flatMap((q) => q.parts.filter((x) => q.name !== "Hand").map((x) => x.y - x.d / 2)));
    const x1 = await planFor("Bambu Lab X1 Carbon 0.4 nozzle");
    check(front(x1) >= 13 - 1e-6, `11: on an X1 Carbon a part is packed ${front(x1)} mm from the front`);
    check(x1.unplaced.some((u) => u.name === "deep" && /start lines/.test(u.why)), "11: a part too deep for the bed behind the start lines is not said so");
    check(x1.exclude.some(([[, y0], [x, y1]]) => y0 === 0 && x === 256 && y1 === 13), `11: the strip is not among the no-go areas: ${JSON.stringify(x1.exclude)}`);
    check(front(await planFor("Bambu Lab X1 Carbon 0.4 nozzle", { exclude: [] })) >= 13 - 1e-6, "11: a project's own exclude gives up the start lines' strip");
    const hand = { plates: [{ name: "Hand", parts: [{ print: "cube", x: 100, y: 15 }] }] };
    const placed = await planFor("Bambu Lab X1 Carbon 0.4 nozzle", hand);
    const pl = placed.plates.find((q) => q.name === "Hand"), c = pl.parts.find((x) => x.name === "cube");
    check(c.x === 100 && c.y === 15 && pl.warnings.some((w) => /no-go/.test(w)), `12: a part placed on the start lines is moved (${c.x}, ${c.y}) or not said so`);
    for (const other of ["Bambu Lab P1S 0.4 nozzle", "Bambu Lab A1 0.4 nozzle"]) {
      const o = await planFor(other, hand);
      check((other.includes("P1S") || !o.unplaced.some((u) => u.name === "deep")) && !o.plates.find((q) => q.name === "Hand").warnings.length
        && !o.exclude.some(([, [x, y1]]) => x === 256 && y1 === 13), `11: ${other} loses the X1's strip`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- 7: one filament a plate, and why each plate is its own ----------
{
  // bodies' heights: the two-filament cap's share its first layers; the sign's three are stacked; the parrot's eight
  // stand side by side
  const tall = { cap: [[0, 8], [0, 0.6]], sign: [[0, 2], [2, 3], [3, 4]], parrot: Array.from({ length: 8 }, () => [0, 12]) };
  const sz = { a: [60, 40, 10], b: [50, 40, 10], red: [40, 40, 10], fine: [40, 40, 4], cap: [36, 18, 8], sign: [80, 40, 4], parrot: [80, 40, 12], pin: [8, 40, 8], pcap: [16, 16, 6], t: [20, 20, 3] };
  const fpB = (n) => ({ ...P.footprintOf(box(...sz[n])), bodies: (tall[n] || [[0, sz[n][2]]]).map(([z0, z1]) => ({ z0, z1 })) });
  const pf = (colour, material = "PETG") => ({ material, colour });
  const eight = ["red", "orange", "yellow", "green", "light blue", "blue", "purple", "white"];
  const prs = [
    { name: "a", file: "a.stl", filament: pf("black") }, { name: "b", file: "b.stl", filament: pf("black") },
    { name: "red", file: "red.stl", filament: pf("red") },
    { name: "fine", file: "fine.stl", filament: pf("black"), settings: { layer_height: 0.12 } },
    { name: "cap", file: "cap.3mf", filaments: [pf("black"), pf("white")] },
    { name: "sign", file: "sign.3mf", filaments: [pf("black", "PLA"), pf("white", "PLA"), pf("red", "PLA")] },
    { name: "parrot", file: "parrot.3mf", filaments: eight.map((c) => pf(c, "PLA")) },
    { name: "pin", file: "pin.stl", filament: pf("black"), plate: "Hinge set" }, { name: "pcap", file: "pcap.stl", filament: pf("red", "PLA"), plate: "Hinge set" },
    { name: "t", file: "t.stl", filament: pf("white"), test: true },
  ];
  const planWith = (slots) => P.planPlates({ prints: prs, settings: { bed: [256, 256], spacing: 5, slots }, footprint: fpB });
  for (const slots of [1, 4]) {
    const pl = planWith(slots), ons = (n) => pl.plates.find((q) => q.parts.some((x) => x.name === n));
    check(pl.slots === slots, `7: planned with ${slots} filament slots, the plan says ${pl.slots}`);
    for (const q of pl.plates) {
      const keys = new Set(q.filaments.map((f) => f.key));
      const one = q.parts.find((x) => [...keys].every((k) => x.filaments.some((f) => f.key === k)));
      if (q.name === "Hinge set") check(q.warnings.some((w) => /black PETG and red PLA on one plate/.test(w)), `7: the project's Hinge set holds two filaments and says nothing (${slots} slots)`);
      else check(keys.size < 2 || one, `7: ${q.name} holds ${[...keys].join(", ")}, and no one part needs them all (${slots} slots)`);
      if (one && keys.size > slots) check(q.changes.some((c) => c.part === one.label), `7: ${one.label} needs ${keys.size} filaments, the printer holds ${slots}, and it is not flagged`);
      if (keys.size <= slots) check(!q.changes.length, `7: ${q.name} is flagged for a change by hand with ${slots} slots: ${JSON.stringify(q.changes)}`);
    }
    check(ons("a") === ons("b") && ons("a") !== ons("red") && ons("a") !== ons("cap") && ons("a") !== ons("fine"), `7: the black parts do not have a plate of their own (${slots} slots)`);
    const sign = ons("sign"), parrot = ons("parrot"), cap = ons("cap");
    if (slots === 1) {
      const c = sign.changes[0];
      check(c && c.by_hand && c.by_hand.map((x) => x.at_mm).join() === "2,3" && c.by_hand[0].filament === "white PLA",
        `7: the sign's stacked filaments, one slot, should change by hand at 2 and 3 mm: ${JSON.stringify(c)}`);
      check(cap.changes[0] && cap.changes[0].shared && cap.changes[0].shared.join() === "0,0.6", `7: the cap's two filaments share 0 to 0.6 mm, said as ${JSON.stringify(cap.changes[0])}`);
    } else {
      check(!sign.changes.length && !cap.changes.length, "7: the sign and the cap fit in four slots, and are flagged");
      check(parrot.changes[0] && parrot.changes[0].need === 8 && parrot.changes[0].shared, `7: the eight-colour parrot in four slots is not said to share layers: ${JSON.stringify(parrot.changes)}`);
    }
    // why each is its own: the red part would fit beside the black ones; the fine one differs only in its layers
    const w = (n) => ons(n).why_separate || {};
    const before = (n) => pl.plates.slice(0, pl.plates.indexOf(ons(n))).map((q) => q.name);
    check(w("red").why === "filament" && before("red").includes(w("red").fits_on) && /Own plate: red PETG/.test(w("red").text), `7: the red plate does not say it is its own for its filament: ${JSON.stringify(w("red"))}`);
    check(w("fine").why === "settings" && /layer height 0\.12/.test(w("fine").text), `7: the fine plate does not say it is its own for its layer height: ${JSON.stringify(w("fine"))}`);
    check(w("t").why === "test", `7: the test plate does not say it is a test: ${JSON.stringify(w("t"))}`);
  }
}

// ---------- 8: the numbers a person and an agent call the plates by ----------
{
  const pl = P.planPlates({ prints, declared: [{ name: "Top", filament: { material: "PETG", colour: "white" } }], settings, footprint: fp });
  const real = pl.plates.filter((q) => !q.test), tests = pl.plates.filter((q) => q.test);
  check(real.map((q) => q.number).join() === real.map((_, i) => i + 1).join() && tests.map((q) => q.number).join() === tests.map((_, i) => i + 1).join(),
    `8: the plates are numbered ${real.map((q) => q.number)} and the tests ${tests.map((q) => q.number)}`);
  check(P.findPlate(pl.plates, "2") === real[1] && P.findPlate(pl.plates, "Plate 2") === real[1] && P.findPlate(pl.plates, "test 1") === tests[0]
    && P.findPlate(pl.plates, real[0].name) === real[0] && P.findPlate(pl.plates, "99") === null, "8: a plate is not found by its number, or its name");
}

// ---------- 4: the rough estimate of a 20 x 20 x 10 box ----------
// at the defaults: walls 80 mm round x 2 x 0.45 x 0.2 on 50 layers, 8 layers of the rest solid, 15% of the rest infill
const e = P.roughEstimate([{ stats: P.meshStats(box(20, 20, 10)), profile: {} }]);
const want = 72 * 0.2 * 50 + 8 * 328 * 0.2 + 42 * 328 * 0.2 * 0.15;
check(Math.abs(e.mm3 - want) < 2, `4: the box's rough volume is ${e.mm3} mm3, not ${Math.round(want)}`);

// ---------- 5: a plate's 3MF, read back ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-check-"));
let bytes;
try {
  const tri = (pos) => { const v = Float64Array.from(pos), t = Uint32Array.from({ length: pos.length / 3 }, (_, i) => i); return { v, t }; };
  const centred = (pos, f) => { const q = Float64Array.from(pos); for (let i = 0; i < q.length; i += 3) { q[i] -= f.cx; q[i + 1] -= f.cy; q[i + 2] -= f.z0; } return tri(q); };
  const a = box(60, 140, 15), b2 = box(10, 23, 4);
  const objects = [
    { name: "Half", x: 60, y: 128, rot: 90, settings: { enable_support: true, support_type: "tree(auto)", support_on_build_plate_only: true }, volumes: [{ mesh: centred(a, P.footprintOf(a)), slot: 1 }] },
    { name: "Key", x: 200, y: 128, rot: 0, settings: {}, volumes: [{ mesh: centred(b2, P.footprintOf(b2)), slot: 1 }] },
  ];
  const fake = { printer_settings_id: "Printer X", print_settings_id: "Process Y", filament_settings_id: ["Filament Z"], filament_colour: ["#161616"] };
  const files = mesh.unzip(bambu.project3MF({ title: "Check", objects, settings: fake, appVersion: "02.09.02.62" }));
  const pausePath = "Metadata/custom_gcode_per_layer.xml";
  check(!files.has(pausePath), "5: a plain plate gained a pause");
  const paused = bambu.project3MF({ title: "Paused", objects, settings: fake, pauses: [7.88, 3, 7.88, -1, NaN] });
  const probe = path.join(dir, "paused.3mf"), metadata = {};
  fs.writeFileSync(probe, paused);
  mesh.readPrint(probe, metadata);
  check(JSON.stringify(metadata.pauses) === "[3,7.88]", "5: plate pause heights changed on round trip");
  const ms = files.get("Metadata/model_settings.config").toString(), ps = JSON.parse(files.get("Metadata/project_settings.config").toString());
  const model = files.get("3D/3dmodel.model").toString();
  const block = (name) => (ms.match(/<object id="\d+">[\s\S]*?<\/object>/g) || []).find((o) => o.includes(`key="name" value="${name}"`)) || "";
  const half = block("Half"), key = block("Key");
  check(/key="enable_support" value="1"/.test(half) && /key="support_type" value="tree\(auto\)"/.test(half) && /key="support_on_build_plate_only" value="1"/.test(half),
    "5: the 3MF's model_settings.config does not carry the part's own support settings");
  check(key && !/enable_support/.test(key), "5: the key, with no settings of its own, got the half's");
  check(ps.printer_settings_id === "Printer X" && ps.print_settings_id === "Process Y" && ps.filament_settings_id[0] === "Filament Z" && ps.filament_colour[0] === "#161616",
    "5: project_settings.config does not carry the printer, process and filament");
  check(/name="Application">BambuStudio-02\.09\.02\.62</.test(model), "5: the 3MF does not say it is a Bambu Studio project, so Bambu Studio would ignore its settings");
  check(/transform="0 1 0 -1 0 0 0 0 1 60 128 0"/.test(model) && /transform="1 0 0 -0 1 0 0 0 1 200 128 0"|transform="1 0 0 0 1 0 0 0 1 200 128 0"/.test(model),
    "5: the 3MF's moves are not the plan's: the half turned 90 degrees to (60, 128), the key at (200, 128)");
  const plain = mesh.unzip(bambu.project3MF({ title: "Plain", objects, settings: null }));
  check(!plain.has("Metadata/project_settings.config") && /Application">Plynth</.test(plain.get("3D/3dmodel.model").toString()),
    "5: with no Bambu Studio settings, the 3MF still claims to be a Bambu Studio project");

  // ---------- 6: Bambu Studio's own slice of a plate's 3MF, quietly ----------
  const printer = "Bambu Lab X1 Carbon 0.4 nozzle", proc = "0.20mm Standard @BBL X1C";
  let skip = !bambu.locate() ? "Bambu Studio is not installed" : null;
  if (!skip) { try { bambu.flatten("machine", printer); bambu.flatten("process", proc); } catch { skip = "this Bambu Studio has no X1 Carbon profiles"; } }
  if (skip) console.log(`check-plates: 6 skipped: ${skip}`);
  else {
    // a post and a 35 mm shelf out over air at its top, which needs support; with support on it gets it, off it does not
    const arch = new Float64Array([...box(5, 20, 10), ...box(40, 20, 3, 0, 0).map((v, i) => (i % 3 === 2 ? v + 10 : v))]);
    const f = P.footprintOf(arch);
    const settingsZ = await bambu.projectSettings({ machine: printer, process: proc, plateType: "Textured PEI Plate", filaments: [{ profile: bambu.filamentFor("PETG", printer), colour: "black" }] });
    const one = (sup) => bambu.project3MF({ title: "Arch", appVersion: bambu.version(), settings: settingsZ, objects: [
      { name: "Arch", x: 100, y: 140, rot: 0, settings: sup ? { enable_support: true, support_type: "normal(auto)" } : {}, volumes: [{ mesh: centred(arch, f), slot: 1 }] }] });
    const [withS, without] = [await bambu.slice(one(true), { fresh: true }), await bambu.slice(one(false), { fresh: true })];
    check(!withS.error && !without.error, `6: Bambu Studio could not slice the check's plate: ${withS.error || without.error}`);
    if (!withS.error && !without.error) {
      check(withS.support_seconds > 0 && without.support_seconds === 0, `6: support is not where the 3MF asks: ${withS.support_seconds} s with it on, ${without.support_seconds} s off`);
      check(withS.objects[0] && Math.abs(withS.objects[0].x - 100) < 1 && Math.abs(withS.objects[0].y - 140) < 1, `6: Bambu Studio moved the part: it is at ${JSON.stringify(withS.objects[0])}`);
    }
  }
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// ---------- 9: the project's settings, outside the home folder ----------
const away = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-check-"));
try {
  check(path.relative(os.homedir(), away).startsWith(".."), `9: the temporary folder ${away} is inside the home folder, so this checks nothing`);
  const out = path.join(away, "enclosure", "out"), settingsPath = path.join(away, "enclosure", "plynth.json");
  fs.mkdirSync(out, { recursive: true });
  const tri = box(20, 20, 5);
  let stl = "solid b\n";
  for (let i = 0; i < tri.length; i += 9) stl += `facet normal 0 0 0\nouter loop\n${[0, 3, 6].map((k) => `vertex ${tri[i + k]} ${tri[i + k + 1]} ${tri[i + k + 2]}\n`).join("")}endloop\nendfacet\n`;
  fs.writeFileSync(path.join(out, "cube.stl"), stl + "endsolid b\n");
  fs.writeFileSync(path.join(out, "viewer.json"), JSON.stringify({ prints: [{ name: "cube", file: "cube.stl", filament: { material: "PLA", colour: "white" } }] }));
  const write = (o) => fs.writeFileSync(settingsPath, JSON.stringify(o));
  write({ spacing: 5 });
  check(project.settingsFile(out) === settingsPath, `9: the plynth.json above a folder outside home is not found: ${project.settingsFile(out)}`);
  if (process.getuid) {                             // as though someone else owned the folders
    const real = process.getuid;
    process.getuid = () => real() + 1;
    try { check(project.settingsFile(out) === path.join(out, "plynth.json"), "9: a plynth.json in a parent folder someone else owns is used"); }
    finally { process.getuid = real; }
  }
  const run = (env) => spawnSync(process.execPath, [path.join(root, "bin", "plynth"), "plates", out, "--no-slice"], { encoding: "utf8", env: { ...process.env, ...env } });
  const absent = { PLYNTH_BAMBU: path.join(away, "no-bambu") };
  const made = () => fs.existsSync(path.join(out, "plates")) && fs.readdirSync(path.join(out, "plates")).some((f) => f.endsWith(".3mf"));
  let r = run(absent);
  check(r.status === 0 && made(), `9: a project that names no printer: exit ${r.status}, ${made() ? "a" : "no"} plate\n${r.stdout}${r.stderr}`);
  const refused = (why, env, settings, said) => {
    fs.rmSync(path.join(out, "plates"), { recursive: true, force: true });
    write(settings);
    r = run(env);
    check(r.status === 1 && !made() && said.test(r.stdout), `9: ${why}: exit ${r.status}, ${made() ? "a" : "no"} plate\n${r.stdout}${r.stderr}`);
  };
  const named = { printer: "Bambu Lab X1 Carbon 0.4 nozzle", process: "0.20mm Standard @BBL X1C" };
  refused("Bambu Studio absent", absent, named, /^! .*cannot be applied: Bambu Studio is not installed/m);
  if (bambu.locate()) {
    refused("a printer Bambu Studio has not got", {}, { ...named, printer: "No Such Printer" }, /^! .*cannot be applied: Bambu Studio has no printer called "No Such Printer"/m);
    refused("a process Bambu Studio has not got", {}, { ...named, process: "No Such Process" }, /^! .*no process profile called "No Such Process"/m);
  }
} finally { fs.rmSync(away, { recursive: true, force: true }); }

if (fails.length) { console.error("check-plates: " + fails.length + " failed\n  " + fails.join("\n  ")); process.exit(1); }
console.log(`check-plates: ok (the plans, the 3MF read back${bambu.locate() ? ", and sliced by Bambu Studio" : ""})`);

#!/usr/bin/env node
// Check the filament library before each release: importing an order list, editing the library as the Filaments
// panel and plynth filaments do, and saying whether a plate's filament is in stock. Everything here runs on a library
// in a folder of its own, made up for the check, never the person's own.
//
//     node scripts/check-filaments.mjs
//
// It fails, naming the check, when:
//   1. an import does not give one reel a reel bought, two for a pack of two colours, one striped reel for a reel of
//      three colours, one fading reel for a gradient, with how much is left unknown; or a second import, or one after
//      a reel was removed, adds any reel again;
//   2. a library with no ids, a bare list or unknown keys is not read, or a broken file is not said so;
//   3. an edit takes a value out of range, or overwrites a reel someone else changed since it was read, or refuses
//      one when only another reel changed;
//   4. a filament is said to be in stock on a reel of another material, or of a colour only near it, or on a used-up
//      reel; or a reel of the same name or a shade within 5 is not found.
// Plain Node, no dependencies.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as P from "../viewer/plates.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-filaments-"));
process.env.PLYNTH_FILAMENTS = path.join(dir, "config", "filaments.json");
const F = require(path.join(root, "lib", "filaments.js"));
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };

try {
  // ---------- 1: importing an order list ----------
  const order = (o) => ({ currency: "GBP", source: "Test orders", qty: 1, ...o });
  const orders = { orders: [
    order({ bought: "2026-01-02", link: "https://example.com/a", price: 12, brand: "Acme", product: "PETG", material: "PETG", colour: "Black" }),
    order({ bought: "2026-01-03", link: "https://example.com/b", price: 20, brand: "Acme", product: "PLA", material: "PLA", colour: "White", qty: 2 }),
    order({ bought: "2026-01-04", link: "https://example.com/c", price: 18, brand: "Acme", product: "PETG Luminous 2 kg", material: "PETG", colour: "Luminous blue/green (2 kg)" }),
    order({ bought: "2026-01-05", link: "https://example.com/d", price: 14, brand: "Acme", product: "Silk Tri-Color PLA", material: "PLA", colour: "Red, blue and green (tri-colour silk)" }),
    order({ bought: "2026-01-06", link: "https://example.com/e", price: 13, brand: "Acme", product: "Gradient PETG", material: "PETG", colour: "Misty grey to white (gradient)" }),
    order({ bought: "2026-01-07", link: "https://example.com/f", price: 11, brand: "Acme", product: "Matte PLA", material: "PLA", colour: "Navy blue" }),
    order({ bought: "2026-01-07", link: "https://example.com/f", price: 11, brand: "Acme", product: "Matte PLA", material: "PLA", colour: "Navy blue" }),
  ] };
  const src = path.join(dir, "orders.json");
  fs.writeFileSync(src, JSON.stringify(orders));
  let r = F.importFile(src);
  check(!r.error && r.added === 9, `1: the first import added ${r.added} reels, not 9 (1 + 2 + 2 + 1 + 1 + 2): ${r.error || ""}`);
  let lib = F.read();
  const by = (c) => lib.reels.filter((x) => x.colour === c);
  check(by("Luminous blue").length === 1 && by("Luminous green").length === 1 && by("Luminous blue")[0].price === 9 && by("Luminous green")[0].weight === 1000,
    `1: the 2 kg pack of two colours is not two 1 kg reels at half the price each: ${JSON.stringify(lib.reels.filter((x) => /Luminous/.test(x.colour)))}`);
  const tri = by("Red, blue and green (tri-colour silk)");
  check(tri.length === 1 && Array.isArray(tri[0].hex) && tri[0].hex.length === 3 && tri[0].pattern === "bands", `1: the tri-colour reel is not one reel in three bands: ${JSON.stringify(tri)}`);
  const grad = by("Misty grey to white (gradient)");
  check(grad.length === 1 && Array.isArray(grad[0].hex) && grad[0].hex.length === 2 && grad[0].pattern === "gradient", `1: the gradient is not one reel that fades: ${JSON.stringify(grad)}`);
  check(by("White").length === 2 && by("Navy blue").length === 2, "1: two of one reel, as qty 2 or as two rows of one order, are not two reels");
  check(lib.reels.every((x) => x.left === null), "1: an imported reel says how much is left");
  r = F.importFile(src);
  check(r.added === 0 && F.read().reels.length === 9, `1: a second import added ${r.added} reels`);
  F.edit({ op: "remove", id: by("Black")[0].id });
  r = F.importFile(src);
  check(r.added === 0 && F.read().reels.length === 8, `1: an import after a reel was removed added it back (${r.added})`);

  // ---------- 2: reading what a person or an agent wrote ----------
  const alt = path.join(dir, "alt.json");
  process.env.PLYNTH_FILAMENTS = alt;
  fs.writeFileSync(alt, JSON.stringify([{ material: "PLA", colour: "Red", left: 50, spool: "cardboard" }, { material: "PETG", colour: "Blue", left: "lots" }]));
  lib = F.read();
  check(lib.reels.length === 2 && lib.reels[0].id && lib.reels[0].id !== lib.reels[1].id && lib.reels[0].spool === "cardboard" && lib.reels[1].left === null,
    `2: a bare list with no ids, an unknown key and a bad "left" is not read as two reels: ${JSON.stringify(lib.reels)}`);
  r = F.edit({ op: "set", id: lib.reels[0].id, set: { left: 40 } });
  lib = F.read();
  check(!r.error && lib.reels[0].left === 40 && /^r[0-9a-f]{8}$/.test(lib.reels[0].id) && lib.reels[0].spool === "cardboard", `2: an edit did not keep the other keys and give real ids: ${JSON.stringify(lib.reels[0])}`);
  fs.writeFileSync(alt, "{ not json");
  check(!!F.read().error, "2: a broken library file is not said to be broken");

  // ---------- 3: edits ----------
  fs.writeFileSync(alt, JSON.stringify({ reels: [{ id: "a1", material: "PLA", colour: "Red", left: 50 }, { id: "b2", material: "PETG", colour: "Blue", left: 10 }] }));
  lib = F.read();
  check(F.edit({ op: "set", id: "a1", set: { left: 140 } }).status === 400, "3: left 140 was taken");
  check(F.edit({ op: "set", id: "a1", set: { link: "javascript:alert(1)" } }).status === 400, "3: a link that is not http(s) was taken");
  const seen = JSON.parse(JSON.stringify(lib.reels));
  F.edit({ op: "set", id: "b2", set: { left: 5 } });                       // someone else changes the other reel
  r = F.edit({ op: "set", id: "a1", set: { left: 30 }, was: seen[0], stamp: lib.stamp });
  check(!r.error && F.read().reels[0].left === 30, `3: a change to one reel was refused because another changed: ${r.error}`);
  r = F.edit({ op: "set", id: "b2", set: { left: 90 }, was: seen[1], stamp: lib.stamp });
  check(r.status === 409 && F.read().reels[1].left === 5, "3: a change to a reel someone else changed since was not refused");
  r = F.edit({ op: "add", reel: { material: "ABS", colour: "Grey" }, stamp: "old" });
  check(!r.error && r.added && F.read().reels.length === 3, `3: adding a reel was refused: ${r.error}`);

  // ---------- 4: stock ----------
  const reels = [
    { id: "k1", material: "PETG", colour: "Black", hex: "#1A1A1A", left: 60, weight: 1000 },
    { id: "k2", material: "PETG", colour: "Black", hex: "#1A1A1A", left: null },
    { id: "b1", material: "PETG", colour: "Glow blue", hex: "#2D50B4", left: 100 },
    { id: "b2", material: "PETG", colour: "Blue", hex: "#1F3A8A", left: 100 },
    { id: "w1", material: "PLA+", colour: "White", hex: "#F5F5F5", left: 0 },
    { id: "t1", material: "PLA", colour: "Red, blue and green", hex: ["#C8282D", "#2D50B4", "#2DA050"], pattern: "bands", left: 50 },
    { id: "g1", material: "PLA", colour: "Grey", hex: "#8C8C8C", left: 20 },
  ];
  const st = (f) => P.stockOf(P.filamentOf(f), reels);
  const black = st({ material: "PETG", colour: "black", hex: "#292B2E" });
  check(black && black.status === "in stock" && black.reels.join() === "k1,k2" && /In stock: 2 reels/.test(black.text), `4: black PETG is not in stock on two reels: ${JSON.stringify(black)}`);
  const blue = st({ material: "PETG", colour: "royal blue", hex: "#38459E" }); // 7.8 from the glow blue reel's #2D50B4
  check(blue && blue.status === "no match" && blue.near.includes("b1") && !blue.reels.length, `4: a blue only near the glow blue reel is matched to it: ${JSON.stringify(blue)}`);
  const byShade = st({ material: "PETG", colour: "#38459E" });                 // named "blue" by Plynth, not by the project
  check(byShade && byShade.status === "no match", `4: a colour given only as a shade is matched by the name Plynth gave it: ${JSON.stringify(byShade)}`);
  const shade = st({ material: "PLA", colour: "#8E8E8E" });                    // a shade within 5 of the grey reel
  check(shade && shade.status === "in stock" && shade.reels.join() === "g1", `4: a shade within 5 of the grey reel is not matched: ${JSON.stringify(shade)}`);
  const white = st({ material: "PLA", colour: "white" });
  check(white && white.status === "not in stock" && /used up/.test(white.text), `4: white PLA, on a used-up PLA+ reel, is not "not in stock, used up": ${JSON.stringify(white)}`);
  const abs = st({ material: "ABS", colour: "black" });
  check(abs && abs.status === "not in stock", `4: black ABS is in stock on PETG: ${JSON.stringify(abs)}`);
  const red = st({ material: "PLA", colour: "red" });
  check(red && red.status !== "in stock", `4: red PLA is in stock on a reel of three colours: ${JSON.stringify(red)}`);
  check(st({ material: "PLA", colour: "red, blue and green" }).status === "in stock", "4: a reel of three colours is not found by its own name");
  check(P.stockOf(P.filamentOf({ agreed: false }), reels) === null && P.stockOf(P.filamentOf({ material: "PETG" }), reels) === null,
    "4: a filament not agreed, or with no colour, is given a stock line");
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

if (fails.length) { console.error("check-filaments: " + fails.length + " failed\n  " + fails.join("\n  ")); process.exit(1); }
console.log("check-filaments: ok (import, reading, edits and stock)");

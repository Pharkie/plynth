#!/usr/bin/env node
// Explicit missing filament profiles must never become generic ones. No installed
// presets, slicer process or printer are used by this fixture.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-filament-profiles-"));
try {
  const machine = "Fixture Printer", processName = "Fixture Process";
  const generic = "Generic PETG @ Fixture Printer", custom = "Fixture Custom PETG", missing = "Fixture Missing PETG";
  const app = path.join(scratch, "Fixture.app");
  const macOS = path.join(app, "Contents", "MacOS");
  fs.mkdirSync(macOS, { recursive: true });
  fs.writeFileSync(path.join(macOS, "BambuStudio"), "");
  function writeProfile(kind, name, data = {}) {
    const dir = path.join(app, "Contents", "Resources", "profiles", "Fixture", kind);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ name, instantiation: "true", ...data }));
  }
  writeProfile("machine", machine);
  writeProfile("process", processName);
  for (const name of [generic, custom]) writeProfile("filament", name, { compatible_printers: [machine] });
  os.homedir = () => scratch;
  process.env.PLYNTH_BAMBU = app;
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.APPDATA = scratch;
  process.env.PLYNTH_FILAMENTS = path.join(scratch, "filaments.json");

  const require = createRequire(import.meta.url);
  const bambu = require("../lib/bambu.js");
  const project = require("../lib/project.js");
  assert.equal(bambu.filamentFor("PETG", machine), generic);
  assert.equal(bambu.filamentFor("PETG", machine, custom), custom);
  assert.equal(bambu.filamentFor("PETG", machine, missing), null);
  assert.equal(bambu.filamentFor("PETG", machine, ""), generic);

  // Use the normal planner and plate writer, stopping at the slicer boundary.
  const supplied = [];
  bambu.projectSettings = async ({ filaments }) => { supplied.push(...filaments.map(f => f.profile)); return {}; };
  bambu.version = () => "fixture";
  const model = path.join(scratch, "model");
  fs.mkdirSync(model);
  const vertices = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]];
  const faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
  const facets = faces.map(face => `facet normal 0 0 0\nouter loop\n${face.map(i => `vertex ${vertices[i].join(" ")}`).join("\n")}\nendloop\nendfacet`);
  fs.writeFileSync(path.join(model, "fixture.stl"), `solid fixture\n${facets.join("\n")}\nendsolid fixture\n`);
  async function plate(filaments = {}, profile) {
    fs.writeFileSync(path.join(model, "plynth.json"), JSON.stringify({ printer: machine, process: processName, filaments }));
    fs.writeFileSync(path.join(model, "viewer.json"), JSON.stringify({ prints: [{ name: "fixture", file: "fixture.stl", filament: { material: "PETG", colour: "red", profile } }] }));
    const state = await project.state(model, { write: true, slice: false, fresh: true });
    await state.ready;
    const report = await project.report(state, model);
    assert.equal(report.plates.length, 1);
    return report;
  }
  for (const [profiles, perPrint, expected] of [[{}, undefined, generic], [{ PETG: custom }, undefined, custom], [{ PETG: missing }, custom, custom]]) {
    const report = await plate(profiles, perPrint);
    assert.deepEqual(report.errors, []);
    assert.equal(report.plates[0].filaments[0].profile, expected);
    assert.equal(supplied.at(-1), expected);
    assert.ok(fs.existsSync(path.join(model, report.plates[0].file)));
  }
  const made = supplied.length;
  for (const [profiles, perPrint] of [[{ PETG: missing }, undefined], [{ default: missing }, undefined], [{ PETG: custom }, missing]]) {
    const report = await plate(profiles, perPrint);
    assert.equal(report.errors.length, 1);
    assert.ok(report.errors[0].includes(`no filament profile called "${missing}"`));
    assert.equal(report.plates[0].file, null);
    assert.equal(supplied.length, made, "invalid profile reached the slicer");
    assert.ok(!fs.readdirSync(path.join(model, "plates")).some(name => name.endsWith(".3mf")), "stale generated plate survived invalid selection");
  }
  console.log("Explicit filament profile checks passed");
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

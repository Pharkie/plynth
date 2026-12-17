#!/usr/bin/env node
// Exercise profile flattening without launching Bambu Studio or using installed presets.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-profile-includes-"));
try {
  const app = path.join(scratch, "Fixture.app");
  const macOS = path.join(app, "Contents", "MacOS");
  const machines = path.join(app, "Contents", "Resources", "profiles", "Fixture", "machine");
  fs.mkdirSync(macOS, { recursive: true });
  fs.writeFileSync(path.join(macOS, "BambuStudio"), "");
  fs.mkdirSync(machines, { recursive: true });
  const write = (name, data) => fs.writeFileSync(path.join(machines, `${name}.json`), JSON.stringify(data));

  write("Plynth Fixture Base", {
    name: "Plynth Fixture Base", type: "machine", from: "system", setting_id: "base",
    instantiation: "true", nozzle_temperature: ["200", "210"],
    machine_start_gcode: "; base start", machine_end_gcode: "; base end",
  });
  write("Plynth Fixture Start", {
    name: "Plynth Fixture Start", type: "template", from: "template", setting_id: "template",
    instantiation: "false", nozzle_temperature: ["nil", "220"], machine_start_gcode: "; first start",
  });
  write("Plynth Fixture End", {
    include: "Plynth Fixture Shared", machine_start_gcode: "; second start", machine_end_gcode: "; template end",
  });
  write("Plynth Fixture Shared", { layer_change_gcode: "; shared layer change" });
  write("Plynth Fixture Machine", {
    name: "Plynth Fixture Machine", inherits: "Plynth Fixture Base",
    include: ["Plynth Fixture Shared", "Plynth Fixture Start", "Plynth Fixture End"],
    machine_end_gcode: "", nozzle_temperature: ["205", "nil", "nil"],
  });
  write("Plynth Fixture Standalone", { include: "Plynth Fixture Shared" });
  write("Plynth Fixture Cycle A", { include: ["Plynth Fixture Cycle B"] });
  write("Plynth Fixture Cycle B", { inherits: "Plynth Fixture Cycle A" });
  write("Plynth Fixture Missing Include", { include: ["Plynth Fixture Missing"] });
  write("Plynth Fixture Missing Base", { inherits: "Plynth Fixture Missing" });

  process.env.PLYNTH_BAMBU = app;
  const { flatten } = createRequire(import.meta.url)("../lib/bambu.js");
  assert.deepEqual(flatten("machine", "Plynth Fixture Machine"), {
    name: "Plynth Fixture Machine", type: "machine", from: "system", setting_id: "base",
    instantiation: "true", nozzle_temperature: ["205", "220", "200"],
    machine_start_gcode: "; second start", machine_end_gcode: "", layer_change_gcode: "; shared layer change",
  });
  assert.deepEqual(flatten("machine", "Plynth Fixture Standalone"), { layer_change_gcode: "; shared layer change" });
  assert.deepEqual(flatten("machine", "Plynth Fixture Base").nozzle_temperature, ["200", "210"]);
  assert.throws(() => flatten("machine", "Plynth Fixture Cycle A"), /cyclic.*Plynth Fixture Cycle A/i);
  assert.throws(() => flatten("machine", "Plynth Fixture Missing Include"), /Plynth Fixture Missing Include.*includes.*Plynth Fixture Missing"/);
  assert.throws(() => flatten("machine", "Plynth Fixture Missing Base"), /no machine profile called "Plynth Fixture Missing"/);
  console.log("Bambu profile include checks passed");
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

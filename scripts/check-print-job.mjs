import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import mesh from "../lib/mesh.js";
import print from "../lib/print-job.js";

const gcode = `; total layer number: 2
; Z_HEIGHT: 0.2
; layer num/total_layer_count: 1/2
; Z_HEIGHT: 0.4
; layer num/total_layer_count: 2/2
M400 U1
`;
const info = '<plate><metadata key="outside" value="false"/><metadata key="prediction" value="90"/><metadata key="weight" value="1.5"/></plate>';
const config = { printer_settings_id: "X1", print_settings_id: "fine", filament_settings_id: ["PLA"], filament_type: ["PLA"],
  filament_colour: ["#FFFFFF"], curr_bed_type: "PEI", nozzle_diameter: ["0.4"], layer_height: "0.2",
  machine_start_gcode: "start", machine_end_gcode: "finish", change_filament_gcode: "change" };
function job({ code = gcode, metadata = info, settings = config, checksum } = {}) {
  return mesh.zip([
    ["Metadata/plate_1.gcode", code],
    ["Metadata/plate_1.gcode.md5", checksum || crypto.createHash("md5").update(code).digest("hex")],
    ["Metadata/slice_info.config", metadata],
    ["Metadata/project_settings.config", JSON.stringify(settings)],
    ["Metadata/custom_gcode_per_layer.xml", '<layer top_z="0.4" type="1"/>'],
  ]);
}
assert.deepEqual(print.inspect(job()).pauses, [{ layer: 2, z: 0.4 }]);
const extra = gcode.replaceAll("/2", "/3");
assert.equal(print.inspect(job({ code: extra, metadata: info + '<layer_filament_list filament_list="" layer_ranges="2 2"/>' })).layers, 2);
assert.throws(() => print.inspect(job({ code: extra })), /sequence/);
assert.throws(() => print.inspect(job({ checksum: "invalid" })), /checksum/);
assert.throws(() => print.inspect(job({ code: gcode.replace("M400 U1", "") })), /pauses/);
assert.throws(() => print.inspect(job({ code: gcode.replace("0.4", "0.5") })), /pauses/);
assert.throws(() => print.inspect(job({ metadata: info.replace("false","true") })), /in-bounds/);
assert.throws(() => print.inspect(job({ settings: { ...config, machine_start_gcode: "wrong" } }), job()), /machine_start/);
const denied = spawnSync(process.execPath, ["bin/plynth", "send", "sample.gcode.3mf", "--slot", "A1", "--start"], { encoding: "utf8" });
assert.match(denied.stderr, /interactive confirmation/);
console.log("check-print-job: ok");

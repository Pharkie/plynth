// Replay real helper result lines without launching AppKit or requesting a photo.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { PassThrough } from "node:stream";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const require = createRequire(import.meta.url);
const child = require("node:child_process");
const exitListeners = process.listenerCount("exit");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-camera-"));
let events, status;
os.homedir = () => tmp;
delete process.env.PLYNTH_PHOTO_STUB;
child.spawnSync = () => ({ status: 0 });
child.spawn = (cmd, args) => {
  const p = new EventEmitter();
  p.stderr = new PassThrough();
  if (cmd === "swiftc") fs.writeFileSync(args[args.indexOf("-o") + 1], "");
  else if (cmd === "open") fs.writeFileSync(args[args.indexOf("--result") + 1], events);
  else assert.equal(cmd, "codesign");
  setImmediate(() => p.emit("exit", cmd === "open" ? status : 0));
  return p;
};
const photo = require("../lib/photo.js");
async function replay(lines, code = 0, count = null) {
  events = lines.join("\n");
  status = code;
  const r = await photo.capture({ folder: tmp, count });
  assert.equal(photo.state(tmp).capturing, false);
  return r;
}
try {
  if (process.platform !== "darwin") console.log("check-photo-session: macOS only");
  else {
    const first = "photo /tmp/angle one.jpg";
    const partial = await replay([first, "error write failed"], 0, 3);
    assert.deepEqual(partial.photos, ["/tmp/angle one.jpg"]);
    assert.equal(partial.warning, "write failed");
    assert.equal(partial.error, null);
    assert.match((await replay([first], 1)).warning, /helper/);
    assert.match((await replay([], 1)).error, /helper/);
    assert.match((await replay([first, "note capture closed"], 0, 3)).warning, /1 of 3/);
    assert.equal((await replay([first, "note capture closed"])).warning, null);
    assert.equal((await replay([first, "note ended: 1 photo taken"], 0, 1)).warning, null);
    assert.equal((await replay(["error cancelled"])).error, "cancelled");
    assert.equal(process.listenerCount("exit"), exitListeners);
    console.log("check-photo-session: ok");
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

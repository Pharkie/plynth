// Test the complete loopback protocol without touching a running SolidCraft or its settings.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { followSolidCraft } from "../lib/bridge.js";
import { zip } from "../lib/mesh.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-bridge-test-"));
process.env.SOLIDCRAFT_CONTROL_DIR = dir;
const contents = name => zip([["3D/3dmodel.model", '<model><object name="' + name + '"/></model>']]);
const samples = process.argv.slice(2).filter(a => a !== "--viewer");
const a = samples[0] ? fs.readFileSync(samples[0]) : contents("A");
const b = samples[1] ? fs.readFileSync(samples[1]) : contents("B");
let mode, expectedToken = "fixture", data = a, revision = 1, tab = "first", exports = 0, checks = 0, live;
const server = net.createServer(socket => {
  const lines = createInterface({ input: socket });
  let previous = 0, pending;
  lines.on("line", line => {
    const { id, token, method, params } = JSON.parse(line);
    assert.equal(id, ++previous);
    assert.equal(token, id === 1 ? expectedToken : undefined);
    if (id === 1) assert.equal(method, "document.inspect");
    let reply = { id, ok: true, result: {} };
    if (mode === "auth") reply = { ok: false, error: "unauthorized: fixture" };
    else if (mode === "mismatch") reply.id++;
    else if (method === "document.inspect") {
      assert.deepEqual(params, { measure: false });
      reply.result = { bodies: [{ name: "Body" }] };
    } else if (method === "document.revision") {
      checks++;
      if (mode === "restart") {
        mode = null;
        expectedToken = "replacement";
        fs.writeFileSync(path.join(dir, server.address().port + ".token"), expectedToken);
        return socket.destroy();
      }
      reply.result = { document_id: tab, revision };
      if (mode === "legacy") reply = { id, ok: false, error: "unknown method" };
    } else if (method === "engine.execute") {
      assert.equal(params.command, "file.export");
      assert.equal(params.params.format, "3mf");
      fs.writeFileSync(params.params.path, data);
      exports++;
      if (mode === "pending") {
        pending = id;
        reply = { id, ok: false, running: true };
      } else if (mode === "race") {
        revision++;
        mode = null;
        data = a;
      }
    } else if (method === "control.pending") {
      reply.result = { pending, done: true, reply: { id: pending, ok: true, result: {} } };
      mode = null;
    } else assert.fail(method);
    // A response can span multiple reads.
    const frame = JSON.stringify(reply) + "\n";
    socket.write(frame.slice(0, 5));
    setImmediate(() => socket.write(frame.slice(5)));
  });
});
async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await delay(25);
  }
  assert.fail("timed out waiting for the next SolidCraft sample");
}
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  for (const n of ["0", "65536", "001"]) fs.writeFileSync(path.join(dir, n + ".token"), "ignored");
  await assert.rejects(followSolidCraft(), /No matching/);
  fs.writeFileSync(path.join(dir, port + ".token"), "fixture\n");
  fs.writeFileSync(path.join(dir, "1.token"), "unused");
  await assert.rejects(followSolidCraft(), /Choose/);
  mode = "auth";
  await assert.rejects(followSolidCraft(port), e => /authorisation/.test(e.message) && !e.message.includes("fixture"));
  mode = "mismatch";
  await assert.rejects(followSolidCraft(port), /Invalid SolidCraft/);
  mode = "pending";
  live = await followSolidCraft(port);
  assert.deepEqual(fs.readFileSync(live.file), a);
  await until(() => checks >= 3);
  assert.equal(exports, 1, "same revision exported twice");
  tab = "second";
  data = b;
  await until(() => fs.readFileSync(live.file).equals(b));
  assert.equal(exports, 2, "a tab switch must export even if revision is unchanged");
  mode = "restart";
  data = a;
  await until(() => fs.readFileSync(live.file).equals(a));
  assert.equal(exports, 3, "a new session needs a fresh export");
  live.close();
  assert(!fs.existsSync(live.file));
  fs.unlinkSync(path.join(dir, "1.token"));
  mode = "race";
  data = b;
  live = await followSolidCraft();
  assert.deepEqual(fs.readFileSync(live.file), a, "discard the export when a revision changes under it");
  assert.equal(exports, 5);
  live.close();
  mode = "legacy";
  live = await followSolidCraft();
  const stamp = fs.statSync(live.file).mtimeMs;
  await until(() => exports >= 7);
  await delay(100);
  assert.equal(fs.statSync(live.file).mtimeMs, stamp, "unchanged model should not trigger reload");
  data = b;
  await until(() => fs.readFileSync(live.file).equals(b));
  live.close();
  if (process.argv.includes("--viewer")) {
    const { open, until: waitFor } = await import("./drive-page.mjs");
    const body = name => zip([["3D/3dmodel.model", `<model unit="millimeter"><resources>
      <object id="1" name="${name}"><mesh><vertices>
      <vertex x="0" y="0" z="0"/><vertex x="5" y="0" z="0"/><vertex x="0" y="5" z="5"/>
      </vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>
      </resources><build><item objectid="1"/></build></model>`]]);
    mode = null;
    data = body("first");
    const page = await open("--solidcraft=" + port);
    try {
      assert.deepEqual(await page.ev("__t.rows().map(r=>r.name)"), ["First"]);
      data = body("second");
      revision++;
      await waitFor("live design reload", () => page.ev('document.querySelector("#tree")?.textContent.includes("Second")').catch(() => false));
      assert.deepEqual(page.log, []);
    } finally { page.stop(); }
  }
  console.log("check-bridge: ok");
} finally {
  live?.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
}

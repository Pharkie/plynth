// Dutchman Bridge bridge/1, https://github.com/dutchman-cad/bridge/blob/main/PROTOCOL.md.
// Only follow the active design. The viewer gets the exported file, never the control connection.
"use strict";
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { unzip } = require("./mesh");

function endpoint(port) {
  const home = os.homedir();
  const dir = process.env.SOLIDCRAFT_CONTROL_DIR || (process.platform === "darwin"
    ? path.join(home, "Library/Application Support/SolidCraft/control")
    : process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA || path.join(home, "AppData/Local"), "SolidCraft/control")
      : path.join(process.env.XDG_DATA_HOME || path.join(home, ".local/share"), "solidcraft/control"));
  let files = [];
  try { files = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (e) { if (e.code !== "ENOENT") throw new Error("Cannot read SolidCraft’s control directory"); }
  const ports = files.filter(f => f.isFile() && /^[1-9]\d{0,4}\.token$/.test(f.name))
    .map(f => parseInt(f.name, 10)).filter(p => p <= 65535).sort((a, b) => a - b);
  if (port == null && ports.length > 1)
    throw new Error("Choose a SolidCraft session with --solidcraft=PORT (" + ports.join(", ") + ")");
  port ??= ports[0];
  if (!ports.includes(port)) throw new Error("No matching SolidCraft session. Open a design in SolidCraft with --control " + (port || 7878));
  return { port, file: path.join(dir, port + ".token") };
}

class Busy extends Error {}
class Disconnected extends Error {}
class Refused extends Error {}

// Exactly one request in flight. Never repeat a timed-out export or include requests or server text in diagnostics.
function connection({ port, file }) {
  const socket = new net.Socket();
  let id = 0, waiting;
  const invalid = new Error("Invalid SolidCraft control reply");
  const lost = new Disconnected("Lost SolidCraft on port " + port);
  const limit = 16 * 1024 * 1024;
  socket.on("error", () => socket.destroy());
  socket.on("close", () => waiting?.reject(lost));
  socket.on("timeout", () => socket.destroy());
  socket.on("data", chunk => {
    const w = waiting;
    if (!w) return socket.destroy();
    w.bytes += chunk.length;
    const end = chunk.indexOf(10);
    if (w.bytes > limit || (end >= 0 && end !== chunk.length - 1)) return w.reject(invalid);
    w.parts.push(chunk);
    if (end < 0) return;
    waiting = null;
    try {
      const line = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(w.parts));
      w.resolve(JSON.parse(line));
    } catch { w.reject(invalid); }
  });

  async function send(method, params) {
    if (socket.destroyed) throw lost;
    const req = { id: ++id, method, params };
    if (id === 1) {
      try {
        if (!fs.lstatSync(file).isFile()) throw lost;
        req.token = fs.readFileSync(file, "utf8").trim();
      } catch { throw lost; }
      if (!req.token) throw new Error("Missing SolidCraft authorisation");
      socket.setTimeout(5000);
      socket.connect(port, "127.0.0.1", () => socket.setTimeout(65000));
    }
    return new Promise((resolve, reject) => {
      waiting = { resolve, reject, parts: [], bytes: 0 };
      socket.write(JSON.stringify(req) + "\n");
    });
  }

  function result(reply, expected, method) {
    if (reply?.ok === false && /^unauthorized:/i.test(reply.error)) throw new Error("SolidCraft refused authorisation");
    if (reply?.id !== expected || typeof reply.ok !== "boolean") throw invalid;
    if (reply.busy) throw new Busy("SolidCraft is busy");
    if (!reply.ok) throw new Refused("SolidCraft refused " + method + ". Check that a design with solid bodies is open");
    if (!Object.hasOwn(reply, "result")) throw invalid;
    return reply.result;
  }

  async function call(method, params = {}) {
    let reply = await send(method, params);
    const request = id;
    if (reply?.id === request && reply.ok === false && reply.running === true) {
      for (;;) {
        await delay(250);
        const state = result(await send("control.pending", {}), id, "control.pending");
        if (state?.pending !== request || typeof state.done !== "boolean") throw invalid;
        if (state.done) { reply = state.reply; break; }
      }
    }
    return result(reply, request, method);
  }
  return { call, close: () => socket.destroy() };
}

// Ignore ZIP timestamps and thumbnails. The model XML includes names, colours, placements and mesh coordinates.
function modelHash(file) {
  const hash = createHash("sha256");
  let found = false;
  for (const [name, data] of unzip(fs.readFileSync(file))) {
    if (!/\.model$/i.test(name)) continue;
    hash.update(name).update(data);
    found = true;
  }
  if (!found) throw new Error("No model in SolidCraft’s 3MF export");
  return hash.digest("hex");
}

async function followSolidCraft(port) {
  const session = endpoint(port);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-live-"));
  const file = path.join(dir, "viewer", "SolidCraft.3mf");
  let client, timer, stopped = false, revision, hash, legacy = false, sequence = 0;
  function close() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    client?.close();
    process.removeListener("exit", close);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.once("exit", close);

  async function inspect() {
    const d = await client.call("document.inspect", { measure: false });
    return JSON.stringify([d.name, d.path, d.parameters, d.bodies]);
  }
  async function current() {
    if (legacy) return inspect();
    try {
      const d = await client.call("document.revision");
      if (typeof d?.document_id !== "string" || !Number.isSafeInteger(d.revision)) throw new Error("Invalid SolidCraft revision");
      return JSON.stringify([d.document_id, d.revision]);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      // Older versions predate document.revision. Sample 3MF itself to pick up colour edits as well.
      legacy = true;
      return inspect();
    }
  }
  async function sample() {
    if (!client) {
      client = connection(session);
      await inspect();
    }
    const before = await current();
    if (!legacy && before === revision) return;
    // A disconnected export might complete late. Never reuse its path for another sample.
    const next = path.join(dir, ++sequence + ".3mf");
    try {
      await client.call("engine.execute", { command: "file.export", params: { format: "3mf", path: next } });
      if (await current() !== before) throw new Busy("SolidCraft changed during export");
      const digest = modelHash(next);
      if (digest !== hash) fs.renameSync(next, file);
      hash = digest;
      revision = before;
    } finally {
      fs.rmSync(next, { force: true });
    }
  }

  let backoff = 250;
  async function poll() {
    if (stopped) return;
    let wait = 1000;
    try {
      await sample();
      backoff = 250;
    } catch (e) {
      if (stopped) return;
      if (e instanceof Disconnected) {
        client.close();
        client = null;
        revision = undefined;
        legacy = false;
      }
      if (!(e instanceof Busy || e instanceof Disconnected)) {
        client?.close();
        console.error("SolidCraft follow stopped. " + e.message);
        return;
      }
      if (backoff === 250) console.error(e.message + ". Retrying…");
      wait = backoff;
      backoff = Math.min(8000, 2 * backoff);
    }
    if (!stopped) timer = setTimeout(poll, wait);
  }
  try {
    fs.mkdirSync(path.dirname(file));
    for (let n = 0; ; n++) {
      try { await sample(); break; }
      catch (e) {
        if (!(e instanceof Busy) || n === 4) throw e;
        await delay(250 * 2 ** n);
      }
    }
    timer = setTimeout(poll, 1000);
    return { file, close };
  } catch (e) { close(); throw e; }
}

module.exports = { followSolidCraft };

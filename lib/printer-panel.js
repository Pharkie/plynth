// Read-only streams for the local viewer. One producer per feed, even with several tabs.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

function configured() {
  return process.platform === "darwin" && fs.existsSync(path.join(os.homedir(), ".config/plynth/x1.json"));
}

// FFmpeg's mpjpeg muxer writes a Content-length header before each JPEG.
// Frame each picture separately so a slow viewer can skip frames without buffering video.
function pictures(emit) {
  let buffer = Buffer.alloc(0);
  return chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 2e6) throw Error("Camera frame too large");
    for (;;) {
      const split = buffer.indexOf("\r\n\r\n");
      if (split < 0) return;
      const size = Number(/Content-length:\s*(\d+)/i.exec(buffer.toString("ascii", 0, split))?.[1]);
      if (!size) throw Error("Missing frame size");
      const end = split + 4 + size;
      if (buffer.length < end) return;
      emit(buffer.toString("base64", split + 4, end) + "\n");
      buffer = buffer.subarray(end);
    }
  };
}

// A Plynth job contains a digest prefix. Only trust an unambiguous local receipt.
function jobLabel(job, dir = path.join(require("./bambu").cacheDir(), "jobs")) {
  const prefix = /^plynth-([a-f0-9]{12})-[a-f0-9]{8}(?:\.gcode\.3mf)?$/i.exec(job)?.[1];
  if (!prefix) return job;
  try {
    const matches = fs.readdirSync(dir).filter(f => f.startsWith(prefix) && /^[a-f0-9]{64}\.json$/.test(f));
    if (matches.length === 1) {
      const { sha256, plate } = JSON.parse(fs.readFileSync(path.join(dir, matches[0]), "utf8"));
      if (sha256 + ".json" === matches[0] && typeof plate === "string" && plate.trim()) return plate;
    }
  } catch { /* The receipt is optional and may have been cleared. */ }
  return job;
}

function feed(script, camera) {
  const clients = new Set();
  let worker, timer;
  function stop() {
    clearTimeout(timer);
    const child = worker;
    worker = null;
    // uv, Python and the camera decoder share their own process group on macOS.
    if (child?.pid) try { process.kill(-child.pid, "SIGTERM"); } catch {}
  }
  function start() {
    const child = worker = spawn("uv", ["run", "--no-project", "--python", "3.14", "--with", "paho-mqtt==2.1.0",
      "--with", "cryptography==51.0.1", "python", "-B", path.join(__dirname, script)],
      { cwd: __dirname, detached: true, stdio: ["ignore", "pipe", "ignore"] });
    function finish() {
      if (worker !== child) return;
      stop();
      for (const res of clients) res.end();
      clients.clear();
    }
    function emit(line) {
      if (worker !== child) return;
      clearTimeout(timer);
      timer = setTimeout(finish, camera ? 12000 : 25000);
      for (const res of clients) if (!res.writableNeedDrain) res.write(line);
    }
    timer = setTimeout(finish, 35000);
    child.once("error", finish);
    child.once("close", finish);
    let pending = "", job, label;
    const read = camera ? pictures(emit) : chunk => {
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) if (line) {
        const data = JSON.parse(line);
        if (data.job !== job) {
          job = data.job;
          label = jobLabel(job);
        }
        emit(JSON.stringify({ ...data, job: label }) + "\n");
      }
    };
    if (!camera) child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => { try { read(chunk); } catch { finish(); } });
  }
  process.once("exit", stop);
  return res => {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store",
      "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff" });
    res.flushHeaders();
    clients.add(res);
    res.on("close", () => { clients.delete(res); if (!clients.size) stop(); });
    if (!worker) start();
  };
}

const camera = feed("x1_camera.py", true), status = feed("x1_monitor.py", false);
function serve(req, res, route) {
  if (req.method !== "GET" || req.headers["x-plynth-panel"] !== "printer" ||
      (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) {
    res.writeHead(403); res.end(); return;
  }
  if (!configured()) { res.writeHead(404); res.end(); return; }
  (route === "/printer/camera" ? camera : status)(res);
}
module.exports = { configured, serve, pictures, jobLabel };

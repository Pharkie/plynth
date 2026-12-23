// The page, driven as a person drives it, for the checks that need clicks rather than a query: plynth serves a
// folder, a headless browser opens it, and the DevTools protocol clicks, presses keys, reads the page and takes
// pictures. Every error, warning and uncaught exception the page logs is kept in log, for a check to read.
//
//     import { open, box, glb } from "./drive-page.mjs";
//     const p = await open(folder);
//     await p.ev(`__t.pick("Pod")`); await p.shot("pod.png"); p.stop();
//
// Plain Node 22 or later (its WebSocket speaks to the browser), no dependencies, and Chrome, Chromium, Edge or
// Brave, found as plynth shot finds it, or named by PLYNTH_BROWSER.
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---------- a made-up model to drive: boxes in the model's Z-up mm, written Y-up and in metres, as glTF has them ----------
// each face its own primitive with its normal, as a build's GLB has them, so a click in the model picks a face
const FACES = [[[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]]];   // corners counter-clockwise from outside, then the normal
export const box = (x, y, z) => FACES.map((f) => ({ pts: f.slice(0, 4).map(([i, j, k]) => [x[i], y[j], z[k]]), n: f[4] }));
const yUp = ([x, y, z], s = 1) => [x * s, z * s, -y * s];
export function glb(parts, { wrap = true } = {}) {                    // [{name, box, colour}] to a GLB; colour [r, g, b], 0 to 1, else a grey
  let bin = Buffer.alloc(0); const views = [], accs = [], meshes = [], nodes = [], materials = [{ pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.7, 1] } }];
  const add = (arr, Type, target) => {
    const b = Buffer.from(new Type(arr).buffer);
    views.push({ buffer: 0, byteOffset: bin.length, byteLength: b.length, target }); bin = Buffer.concat([bin, b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
    return views.length - 1;
  };
  parts.forEach((p) => {
    const mat = p.colour ? materials.push({ pbrMetallicRoughness: { baseColorFactor: [...p.colour, 1] } }) - 1 : 0;
    const prims = p.box.map((f) => {
      const pos = f.pts.flatMap((q) => yUp(q, 1 / 1000)), nor = [0, 1, 2, 3].flatMap(() => yUp(f.n));
      const axis = (k) => pos.filter((_, i) => i % 3 === k);
      accs.push({ bufferView: add(pos, Float32Array, 34962), componentType: 5126, count: 4, type: "VEC3", min: [0, 1, 2].map((k) => Math.min(...axis(k))), max: [0, 1, 2].map((k) => Math.max(...axis(k))) });
      accs.push({ bufferView: add(nor, Float32Array, 34962), componentType: 5126, count: 4, type: "VEC3" });
      accs.push({ bufferView: add([0, 1, 2, 0, 2, 3], Uint16Array, 34963), componentType: 5123, count: 6, type: "SCALAR" });
      return { attributes: { POSITION: accs.length - 3, NORMAL: accs.length - 2 }, indices: accs.length - 1, material: mat };
    });
    meshes.push({ primitives: prims }); nodes.push({ name: p.name, mesh: meshes.length - 1 });
  });
  const partsAt = nodes.map((_, i) => i);
  const roots = wrap ? [nodes.push({ name: "model", children: partsAt }) - 1] : partsAt;
  const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: roots }], nodes, meshes,
    materials, accessors: accs, bufferViews: views, buffers: [{ byteLength: bin.length }] }));
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
  const J = pad(json, 0x20), B = pad(bin, 0), h = Buffer.alloc(12), c = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + J.length + 8 + B.length, 8);
  const hj = Buffer.alloc(8); hj.writeUInt32LE(J.length, 0); hj.writeUInt32LE(0x4e4f534a, 4);
  c.writeUInt32LE(B.length, 0); c.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, hj, J, c, B]);
}
export function stl(faces) {                    // a box as an ASCII STL, in mm
  const tri = (f, a, b, c) => ` facet normal ${f.n.join(" ")}\n  outer loop\n` + [a, b, c].map((i) => `   vertex ${f.pts[i].join(" ")}\n`).join("") + "  endloop\n endfacet\n";
  return "solid box\n" + faces.map((f) => tri(f, 0, 1, 2) + tri(f, 0, 2, 3)).join("") + "endsolid box\n";
}

// the pixels of a PNG as Chrome's canvas writes it, as plynth shot does: 8 bits, RGB or RGBA, not interlaced. rgb(x, y)
// is [r, g, b], at(x, y) "#rrggbb"
export function pixels(file) {
  const buf = fs.readFileSync(file), w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), n = buf[25] === 6 ? 4 : 3;
  const idat = [];
  for (let i = 8; i < buf.length;) { const len = buf.readUInt32BE(i), t = buf.toString("latin1", i + 4, i + 8); if (t === "IDAT") idat.push(buf.subarray(i + 8, i + 8 + len)); i += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(w * h * n), row = w * n;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], src = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let x = 0; x < row; x++) {
      const A = x >= n ? out[y * row + x - n] : 0, B = y ? out[(y - 1) * row + x] : 0, C = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const p = A + B - C, pa = Math.abs(p - A), pb = Math.abs(p - B), pc = Math.abs(p - C);
      out[y * row + x] = (src[x] + [0, A, B, (A + B) >> 1, pa <= pb && pa <= pc ? A : pb <= pc ? B : C][f]) & 255;
    }
  }
  const rgb = (x, y) => [...out.subarray((y * w + x) * n, (y * w + x) * n + 3)];
  return { w, h, rgb, at: (x, y) => "#" + rgb(x, y).map((v) => v.toString(16).padStart(2, "0")).join("") };
}

export function findBrowser() {
  if (process.env.PLYNTH_BROWSER) return fs.existsSync(process.env.PLYNTH_BROWSER) ? process.env.PLYNTH_BROWSER : null;
  const home = os.homedir(), env = process.env;
  const mac = ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser", "Google Chrome Canary"]
    .flatMap((a) => ["/Applications", path.join(home, "Applications")].map((d) => path.join(d, a + ".app", "Contents", "MacOS", a)));
  const win = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [
    path.join(d, "Google", "Chrome", "Application", "chrome.exe"), path.join(d, "Chromium", "Application", "chrome.exe"),
    path.join(d, "Microsoft", "Edge", "Application", "msedge.exe"), path.join(d, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")]);
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"];
  const onPath = names.flatMap((n) => (env.PATH || "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, n)));
  const list = process.platform === "darwin" ? mac : process.platform === "win32" ? win : onPath;
  return list.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
// f, again every 100 ms until it gives something, or what is not there yet, after ms
export async function until(what, f, ms = 20000) {
  const t0 = Date.now();
  for (;;) { const v = await f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`${what}: not in ${ms / 1000} s`); await sleep(100); }
}
async function cdp(url) {
  const ws = new WebSocket(url), wait = new Map(), on = [];
  let id = 0;
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("could not reach the browser")); });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = wait.get(d.id); wait.delete(d.id); if (d.error) w.rej(new Error(d.error.message)); else w.res(d.result); } else on.forEach((f) => f(d));
  };
  return {
    send: (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); }),
    on: (f) => on.push(f),
  };
}
// in the page, as window.__t: the Browser's rows by their label, as a person reads them, and the view's middle
const HELPERS = `window.__t = {
  rows: () => [...document.querySelectorAll("#tree .row")].filter((r) => r.querySelector("button.nm"))
    .map((r) => ({ name: r.querySelector(".nm").textContent, off: r.classList.contains("off"), picked: r.classList.contains("picked") })),
  row: (name) => [...document.querySelectorAll("#tree .row")].find((r) => r.querySelector("button.nm")?.textContent === name),
  pick: (name) => __t.row(name).querySelector("button.nm").click(),
  eye: (name) => __t.row(name).querySelector("button.eye").click(),
  unfold(name) { const c = __t.row(name).querySelector("button.car"); if (c && c.getAttribute("aria-expanded") !== "true") c.click(); },
  canvasMiddle() { const r = document.querySelector("canvas").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
  tag: () => { const t = document.getElementById("tag"); return t.hidden ? "" : t.textContent; },
  tagName: () => { const t = document.getElementById("tag"); return t.hidden ? "" : t.firstChild?.textContent || ""; },   // the part's name
  tagHint: () => { const t = document.getElementById("tag"); return t.hidden ? "" : t.querySelector(".hint")?.textContent || ""; },   // and under it
  cursor: () => document.querySelector("canvas").style.cursor,
};`;
// serve dir with plynth and open it in a headless browser, size [w, h] in CSS pixels, query on the address; scale is
// the pixel density (2 draws a Retina page) and theme "light" or "dark" the system's, as the page reads it
export async function open(dir, { size = [1400, 900], query = "", scale = 1, theme = null } = {}) {
  const browser = findBrowser();
  if (!browser) throw new Error("no Chrome, Chromium, Edge or Brave: set PLYNTH_BROWSER to one");
  if (typeof WebSocket === "undefined") throw new Error("this Node has no WebSocket: use Node 22 or later");
  const port = await freePort(), profile = fs.mkdtempSync(path.join(os.tmpdir(), "plynth-drive-"));
  const server = spawn(process.execPath, [path.join(root, "bin", "plynth"), "--no-open", dir], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  let said = ""; server.stdout.on("data", (c) => { said += c; }); server.stderr.on("data", (c) => { said += c; });
  await until("plynth serving", () => said.includes(`:${port}/`) || (server.exitCode !== null && Promise.reject(new Error("plynth stopped: " + said.trim()))));
  const chrome = spawn(browser, ["--headless=new", "--use-mock-keychain", "--password-store=basic", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--mute-audio", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${size[0]},${size[1]}`, "about:blank"], { stdio: "ignore" });
  const stop = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }, 500); };
  try {
    const dt = await until("the browser's DevTools port", () => { try { return fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch { return null; } });
    const page = await until("the browser's page", async () => {
      try { return (await (await fetch(`http://127.0.0.1:${dt}/json/list`)).json()).find((t) => t.type === "page"); } catch { return null; }
    });
    const c = await cdp(page.webSocketDebuggerUrl), log = [];
    c.on((d) => {
      if (d.method === "Runtime.consoleAPICalled" && ["error", "warning", "assert"].includes(d.params.type))
        log.push(`${d.params.type}: ${d.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
      if (d.method === "Runtime.exceptionThrown") log.push(`exception: ${d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text}`);
      if (d.method === "Log.entryAdded" && ["error", "warning"].includes(d.params.entry.level)) log.push(`${d.params.entry.level}: ${d.params.entry.text} ${d.params.entry.url || ""}`.trim());
    });
    await c.send("Runtime.enable"); await c.send("Log.enable"); await c.send("Page.enable");
    if (scale !== 1) await c.send("Emulation.setDeviceMetricsOverride", { width: size[0], height: size[1], deviceScaleFactor: scale, mobile: false });
    if (theme) await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
    const ev = async (expression) => {
      const r = await c.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(`in the page: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    };
    const load = async () => {                 // the page as it opens: nothing picked, isolated or waiting
      await c.send("Page.navigate", { url: `http://127.0.0.1:${port}/${query ? "?" + query : ""}` });
      await until("the model loading", () => ev(`!!document.getElementById("loading")?.hidden && document.querySelectorAll("#tree .row").length > 1 && !window.__t`).catch(() => false), 90000);
      await ev(HELPERS);
    };
    await load();
    const mouse = (type, x, y, buttons = 0) => c.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
    return {
      ev, log, stop, load, send: c.send, mouse,
      async clickAt(x, y) { await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y, 1); await mouse("mouseReleased", x, y); },
      async drag(from, to, steps = 12) {      // press at from, move to to in steps, let go
        await mouse("mouseMoved", ...from); await mouse("mousePressed", ...from, 1);
        for (let i = 1; i <= steps; i++) await mouse("mouseMoved", from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps, 1);
        await mouse("mouseReleased", ...to);
      },
      hover: (x, y) => mouse("mouseMoved", x, y),
      // the first point, on a grid over the view, where the hover tag names the part, found as a person would find it;
      // with all, every such point
      async find(name, { step = 24, all = false } = {}) {
        const [w, h] = await ev(`[innerWidth, innerHeight]`), got = [];
        for (let y = step; y < h - step; y += step) for (let x = step; x < w - step; x += step) {
          await mouse("mouseMoved", x, y);
          if ((await ev("__t.tagName()")) === name) { if (!all) return [x, y]; got.push([x, y]); }
        }
        return all ? got : null;
      },
      key: async (key, code, vk) => { await c.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk }); await c.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk }); },
      shot: async (file) => fs.writeFileSync(file, Buffer.from((await c.send("Page.captureScreenshot", { format: "png" })).data, "base64")),
    };
  } catch (e) { stop(); throw e; }
}

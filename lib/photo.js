// Photos from the owner's iPhone, for plynth photo and the page's Photos panel: both call capture() here, so the agent
// and the person start the same thing, and one lock says that one is running, for whichever asks.
//
// The camera is opened by a small macOS app, native/phone-photo/main.swift, which plynth builds with swiftc the first
// time it is needed, into a cache folder outside the repository, and again when the source changes. It uses public
// AppKit and ImageIO only: no network, no clipboard, no Accessibility.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");

const SOURCE = path.join(__dirname, "..", "native", "phone-photo", "main.swift");
const APP_NAME = "PlynthPhoto";
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleExecutable</key><string>${APP_NAME}</string>
	<key>CFBundleIdentifier</key><string>com.plynth.photo</string>
	<key>CFBundleName</key><string>Plynth Photo</string>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>1.0</string>
	<key>CFBundleVersion</key><string>1</string>
	<key>LSMinimumSystemVersion</key><string>14.0</string>
	<key>LSUIElement</key><true/>
	<key>NSPrincipalClass</key><string>NSApplication</string>
</dict>
</plist>
`;
const IMAGE = /\.(jpe?g|png)$/i;

// null when photos can be taken here, else why not, in a sentence
function unavailable() {
  if (process.env.PLYNTH_PHOTO_STUB) return null;                   // a test's stand-in for the camera
  if (process.platform !== "darwin") return "taking photos needs a Mac with an iPhone: it uses Continuity Camera, which only macOS has";
  return null;
}

const cacheDir = () => path.join(os.homedir(), "Library", "Caches", "plynth", "photo");

// ---------- the helper app: built when first needed, and again when its source changes ----------
function run(cmd, args) {
  return new Promise((resolve) => {
    let err = "";
    const c = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    c.stderr.on("data", (d) => { err = (err + d).slice(-3000); });
    c.on("error", (e) => resolve({ ok: false, err: e.message }));
    c.on("exit", (code) => resolve({ ok: code === 0, err: err.trim() }));
  });
}
async function ensureApp() {
  const src = fs.readFileSync(SOURCE);
  const hash = crypto.createHash("sha256").update(src).update(PLIST).update(process.arch).digest("hex").slice(0, 12);
  const dir = cacheDir(), app = path.join(dir, `${APP_NAME}-${hash}.app`);
  if (fs.existsSync(path.join(app, "Contents", "MacOS", APP_NAME))) return app;
  if (spawnSync("xcode-select", ["-p"], { stdio: "ignore" }).status !== 0)
    throw new Error("taking photos needs the Xcode Command Line Tools, to build its camera helper once, and they are not installed. Run: xcode-select --install");
  fs.mkdirSync(dir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(dir, "build-")), tmpApp = path.join(tmp, `${APP_NAME}.app`);
  try {
    fs.mkdirSync(path.join(tmpApp, "Contents", "MacOS"), { recursive: true });
    fs.writeFileSync(path.join(tmpApp, "Contents", "Info.plist"), PLIST);
    const target = (process.arch === "arm64" ? "arm64" : "x86_64") + "-apple-macos14.0";
    let r = await run("swiftc", ["-O", "-target", target, "-o", path.join(tmpApp, "Contents", "MacOS", APP_NAME), SOURCE]);
    if (!r.ok) throw new Error(`could not build the camera helper with swiftc: ${r.err || "it stopped with an error"}`);
    r = await run("codesign", ["--force", "-s", "-", tmpApp]);
    if (!r.ok) throw new Error(`could not sign the camera helper: ${r.err || "codesign stopped with an error"}`);
    try { fs.renameSync(tmpApp, app); } catch (e) { if (!fs.existsSync(app)) throw e; }   // another run built it first
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  for (const f of fs.readdirSync(dir)) if (/^PlynthPhoto-[0-9a-f]+\.app$/.test(f) && f !== path.basename(app)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  return app;
}

// ---------- one capture at a time: the iPhone has one camera. The lock is a file, so a capture the agent started shows
// to the page, and one the page started to the agent ----------
const lockFile = () => path.join(cacheDir(), "capture.json");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
function readLock() {
  try { const l = JSON.parse(fs.readFileSync(lockFile(), "utf8")); return l && alive(l.pid) ? l : null; } catch { return null; }
}
function writeLock(l) { fs.mkdirSync(cacheDir(), { recursive: true }); fs.writeFileSync(lockFile(), JSON.stringify(l)); }
function acquire(folder) {
  const held = readLock();
  if (held && held.pid !== process.pid) throw new Error(`a capture is already running (for ${held.folder}); finish it on the phone first`);
  writeLock({ pid: process.pid, folder, phase: "starting", started: Date.now() });
  const drop = () => {
    process.removeListener("exit", drop);
    const l = readLock();
    if (l && l.pid === process.pid) try { fs.rmSync(lockFile(), { force: true }); } catch {}
  };
  process.once("exit", drop);
  return { phase: (phase) => writeLock({ pid: process.pid, folder, phase, started: Date.now() }), drop };
}
// what the page needs: whether this folder's capture is running, and in which phase
function state(folder) {
  const l = readLock();
  return { capturing: !!l && l.folder === folder, phase: l && l.folder === folder ? l.phase : null, busyWith: l && l.folder !== folder ? l.folder : null };
}

// ---------- the photos folder ----------
const photosDir = (folder) => path.join(folder, "photos");
function listPhotos(folder) {
  let names = [];
  try { names = fs.readdirSync(photosDir(folder)); } catch { return []; }
  const out = [];
  for (const f of names) {
    if (f.startsWith(".") || !IMAGE.test(f)) continue;
    try { const st = fs.statSync(path.join(photosDir(folder), f)); if (st.isFile()) out.push({ file: f, bytes: st.size, at: st.mtime.toISOString(), ms: st.mtimeMs }); } catch {}
  }
  return out.sort((a, b) => b.ms - a.ms || (a.file < b.file ? 1 : -1)).map(({ ms, ...p }) => p);
}

// ---------- capture ----------
// Takes photos into FOLDER/photos until the owner cancels on the phone, `timeout` seconds pass with no new photo, or
// `count` are taken. onPhoto(path) is called as each arrives. Resolves { photos: [path], notes: [text], error }, which
// never rejects. A partial run returns warning alongside the saved paths. Dry runs never open the camera.
async function capture({ folder, count = null, timeout = 120, dryRun = false, onPhoto = () => {}, onNote = () => {} }) {
  const why = unavailable();
  if (why) return { photos: [], notes: [], error: why };
  const dir = photosDir(folder), photos = [], notes = [];
  let lock = null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (!dryRun) lock = acquire(folder);
    const note = (t) => { notes.push(t); onNote(t); };
    const photo = (p) => { photos.push(p); onPhoto(p); };
    if (process.env.PLYNTH_PHOTO_STUB) return await stub({ dir, count, dryRun, photo, note, photos, notes, lock });
    const app = await ensureApp();
    if (lock) {
      note("Stop clicking on the Mac now. Take photos on your iPhone and tap X there to finish.");
      lock.phase("waiting");
    }
    const result = path.join(cacheDir(), `result-${process.pid}-${Date.now()}.txt`);
    const args = ["--out", dir, "--result", result, "--timeout", String(timeout)];
    if (count) args.push("--count", String(count));
    if (dryRun) args.push("--dry-run");
    let error = null, seen = 0;
    const drain = () => {
      let lines = [];
      try { lines = fs.readFileSync(result, "utf8").split("\n").filter(Boolean); } catch { return; }
      for (; seen < lines.length; seen++) {
        const l = lines[seen];
        if (l.startsWith("photo ")) photo(l.slice(6));
        else if (l.startsWith("note ")) note(l.slice(5));
        else if (l.startsWith("error ")) error = l.slice(6);
      }
    };
    const stop = () => spawnSync("pkill", ["-f", `${app}/Contents/MacOS/${APP_NAME}`], { stdio: "ignore" });
    const onSig = () => { stop(); process.exit(130); };
    process.once("SIGINT", onSig); process.once("SIGTERM", onSig);
    await new Promise((resolve) => {
      const child = spawn("open", ["-W", "-n", app, "--args", ...args], { stdio: "ignore" });
      const timer = setInterval(drain, 250);
      child.on("error", (e) => { error = `could not open the camera helper: ${e.message}`; clearInterval(timer); resolve(); });
      child.on("exit", (code, signal) => {
        clearInterval(timer);
        drain();
        if (!error && (code !== 0 || !seen))
          error = "the camera helper stopped" + (signal ? " (" + signal + ")" : code ? " (exit " + code + ")" : " without reporting a result");
        resolve();
      });
    });
    process.removeListener("SIGINT", onSig); process.removeListener("SIGTERM", onSig);
    try { fs.rmSync(result, { force: true }); } catch {}
    if (!dryRun && !photos.length && !error) error = "the camera helper stopped before a photo arrived";
    // Preserve the documented success exit when files were saved. Report
    // any later failure separately so neither UI silently loses the reason.
    let warning = photos.length ? error : null;
    if (photos.length && count && photos.length < count && !warning)
      warning = `saved ${photos.length} of ${count} photos before capture closed`;
    return { photos, notes, warning, error: photos.length ? null : error };
  } catch (e) {
    return { photos, notes, error: photos.length ? null : e.message, warning: photos.length ? e.message : null };
  } finally { if (lock) lock.drop(); }
}

// PLYNTH_PHOTO_STUB=SAMPLE.jpg: a test's stand-in for the camera, that copies the sample in as each photo, so nothing is
// ever opened on a phone
async function stub({ dir, count, dryRun, photo, note, photos, notes, lock }) {
  const sample = process.env.PLYNTH_PHOTO_STUB;
  if (dryRun) { note("stubbed camera (PLYNTH_PHOTO_STUB): nothing opened"); return { photos, notes, error: null }; }
  if (lock) lock.phase("waiting");
  const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const n = count || 2;
  for (let i = 1; i <= n; i++) {
    await new Promise((r) => setTimeout(r, +process.env.PLYNTH_PHOTO_STUB_MS || 800));
    // Match the native helper when two test runs start in the same second.
    let number = i, f;
    do { f = path.join(dir, `photo-${stamp}-${number++}.jpg`); } while (fs.existsSync(f));
    fs.copyFileSync(sample, f, fs.constants.COPYFILE_EXCL);
    photo(f);
  }
  note(`ended: ${n} photo${n === 1 ? "" : "s"} taken`);
  return { photos, notes, error: null };
}

module.exports = { unavailable, capture, state, listPhotos, photosDir, IMAGE };

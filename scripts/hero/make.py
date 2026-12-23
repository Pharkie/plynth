"""Remake docs/claude-sidebar.jpg, the README's main picture.

The picture is a screenshot of the Claude desktop app: the chat on the left and
Plynth in the app's browser pane on the right. The chat and the pane's tab and
address bar never change, so they are kept as two files in docs/hero/. Plynth's
page is drawn fresh each time by headless Chrome, at the size and pixel density
the pane had, and the three are put back together.

    scripts/hero/make.sh [FOLDER [NAME=FOLDER ...]]
    scripts/hero/make.sh --crop ORIGINAL.png      # once: cut docs/hero/ from a full screenshot

FOLDER is the model to show (default ~/dev/sofa-panel-tab5/enclosure/out), served
as V1, as in the address bar; any NAME=FOLDER after it is served too, for the
Browser's menu. PORT (default 8744) is where this page is served while it is drawn.
"""
import base64
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image
from websockets.sync.client import connect

ROOT = Path(__file__).resolve().parents[2]
HERO = ROOT / "docs" / "hero"
CHAT, TOP = HERO / "chat.png", HERO / "pane-top.png"
OUT = ROOT / "docs" / "claude-sidebar.jpg"

# Measured off the original screenshot, 2000 x 1272 (only --crop uses these; after that the two files carry them):
# the divider left of the pane is column 949, so the pane starts at x 950; the address bar's lower edge is
# rows 104 to 106, and the page shows from row 107 down.
PANE_X, PANE_Y = 950, 107
# Picture pixels per CSS pixel. The Browser panel, 270 CSS px across its borders, is 261 px wide in the
# original, and its rows, 26 CSS px apart, are 25.2 px apart: 0.967. A Retina capture shrunk to 2000 wide.
SCALE = 0.967
DPR = 2                                   # drawn at twice that and shrunk, as the original was

# How the page opens: the view, how close, the view's centre moved right and up (in view heights), and the
# part picked with its readout showing. Matched by eye to the original's camera.
VIEW = "0.7,-1.2,1.15"
ZOOM = "1.08"
PAN = "0.02,0.17"
PICK = "Cable key"
# The line above the toolbar that counts the clashes still to check. The sofa has some, and the line
# would draw the eye from the chat; set True to show it.
CLASH_LINE = False


def fail(msg):
    sys.exit(f"hero: {msg}")


def crop(original):
    im = Image.open(original).convert("RGB")
    HERO.mkdir(parents=True, exist_ok=True)
    im.crop((0, 0, PANE_X, im.height)).save(CHAT, optimize=True)
    im.crop((PANE_X, 0, im.width, PANE_Y)).save(TOP, optimize=True)
    print(CHAT, TOP, sep="\n")


def find_chrome():
    if os.environ.get("PLYNTH_BROWSER"):
        return os.environ["PLYNTH_BROWSER"]
    for app in ("Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"):
        for d in ("/Applications", os.path.expanduser("~/Applications")):
            p = f"{d}/{app}.app/Contents/MacOS/{app}"
            if os.path.isfile(p):
                return p
    for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"):
        if shutil.which(n):
            return shutil.which(n)
    fail("needs Chrome, Chromium, Edge or Brave; set PLYNTH_BROWSER to its path")


def get(url, timeout=2):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return r.read()


def serve(folders, port):
    """This checkout's plynth on PORT, serving the folders; fails if the port is someone else's."""
    env = {**os.environ, "PORT": str(port)}
    proc = subprocess.Popen(["node", str(ROOT / "bin" / "plynth"), "--no-open", *folders], env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(100):
        if proc.poll() is not None:
            fail(f"port {port} is in use (plynth said: {proc.stdout.read().strip()}); set PORT to a free one")
        try:
            get(f"http://127.0.0.1:{port}/folders.json")
            return proc
        except OSError:
            time.sleep(0.1)
    proc.kill()
    fail(f"plynth did not start on port {port}")


class Page:
    """One headless Chrome tab, driven over the DevTools protocol."""

    def __init__(self, chrome, size):
        self.profile = tempfile.mkdtemp(prefix="plynth-hero-")
        self.proc = subprocess.Popen([chrome, "--headless=new", "--use-mock-keychain", "--password-store=basic", "--remote-debugging-port=0", f"--user-data-dir={self.profile}",
                                      "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio",
                                      "--hide-scrollbars", "--force-color-profile=srgb", f"--window-size={size[0]},{size[1]}",
                                      "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.n = 0
        try:
            self.url = self.tab()
        except BaseException:
            self.close()
            raise

    def tab(self):
        """The blank tab's DevTools address, once Chrome is up: up to 30 s."""
        port_file = Path(self.profile) / "DevToolsActivePort"
        t0 = time.time()
        while time.time() - t0 < 30:
            try:
                port = port_file.read_text().split()[0]
                tabs = [t for t in json.loads(get(f"http://127.0.0.1:{port}/json/list")) if t.get("type") == "page"]
                if tabs:
                    return tabs[0]["webSocketDebuggerUrl"]
            except (OSError, IndexError, ValueError):
                pass
            time.sleep(0.1)
        fail("headless Chrome did not start in 30 s")

    def send(self, method, **params):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        while True:
            m = json.loads(self.ws.recv(timeout=120))
            if m.get("id") == self.n:
                if "error" in m:
                    fail(f"{method}: {m['error'].get('message')}")
                return m.get("result", {})

    def js(self, expr, wait=False):
        r = self.send("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=wait)
        return r.get("result", {}).get("value")

    def close(self):
        self.proc.terminate()
        try:
            self.proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        shutil.rmtree(self.profile, ignore_errors=True)


# the model has loaded, the part is picked and its readout is up
READY = """(() => { const $ = (id) => document.getElementById(id);
  return !!$("loading") && $("loading").hidden && !$("readout").hidden && $("rlist").children.length > 0; })()"""


def blank(png):
    """True when the 3D view came out empty, one flat colour where the model should be: a browser's screenshot
    of the WebGL canvas used to miss it one time in five."""
    im = Image.open(io.BytesIO(png)).convert("RGB")
    w, h = im.size
    mid = im.crop((w // 3, h // 4, w - w // 6, h * 3 // 4)).resize((200, 200)).point(lambda v: v & 0xF0)
    return max(n for n, _ in mid.getcolors(200 * 200)) > 200 * 200 * 0.9


def draw(url, css):
    page = Page(find_chrome(), css)
    try:
        with connect(page.url, max_size=None, open_timeout=10) as page.ws:
            page.send("Emulation.setDeviceMetricsOverride", width=css[0], height=css[1], deviceScaleFactor=DPR, mobile=False)
            page.send("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "dark"}])
            for attempt in range(1, 7):
                page.send("Page.navigate", url=url)
                t0 = time.time()
                while not page.js(READY):
                    if time.time() - t0 > 120:
                        fail(f"in 120 s the page had not loaded the model and picked {PICK!r}")
                    time.sleep(0.25)
                time.sleep(3)             # the clash check and the shadows settle
                if not CLASH_LINE:
                    page.js('document.getElementById("clashNote").hidden = true')
                page.js("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))", wait=True)
                png = base64.b64decode(page.send("Page.captureScreenshot", format="png")["data"])
                if not blank(png):
                    return Image.open(io.BytesIO(png)).convert("RGB")
                print(f"hero: frame {attempt} came out blank; again", file=sys.stderr)
            fail("every frame came out blank")
    finally:
        page.close()


def main(args):
    if args[:1] == ["--crop"]:
        if len(args) != 2:
            fail("--crop takes the original screenshot")
        return crop(args[1])
    if any(a in ("-h", "--help") for a in args):
        print(__doc__)
        return
    if not CHAT.exists() or not TOP.exists():
        fail(f"no {CHAT.name} and {TOP.name} in docs/hero/; make them once with --crop")
    model = os.path.expanduser(args[0] if args else "~/dev/sofa-panel-tab5/enclosure/out")
    if not os.path.isfile(os.path.join(model, "assembly.glb")):
        fail(f"no assembly.glb in {model}")
    folders = [f"V1={model}", *args[1:]]
    if not args and os.path.isfile(os.path.join(model, "v3", "assembly.glb")):
        folders.append(f"V3={model}/v3")      # the sofa's second version, so the Browser has its menu, as in the original

    chat, top = Image.open(CHAT).convert("RGB"), Image.open(TOP).convert("RGB")
    pane = (top.width, chat.height - top.height)
    css = (round(pane[0] / SCALE), round(pane[1] / SCALE))
    port = int(os.environ.get("PORT", "8744"))
    server = serve(folders, port)
    try:
        q = urllib.parse.urlencode({"f": "V1", "view": VIEW, "zoom": ZOOM, "pan": PAN, "pick": PICK})
        shot = draw(f"http://127.0.0.1:{port}/?{q}", css)
    finally:
        server.terminate()

    pic = Image.new("RGB", (chat.width + top.width, chat.height))
    pic.paste(chat, (0, 0))
    pic.paste(top, (chat.width, 0))
    pic.paste(shot.resize(pane, Image.Resampling.LANCZOS), (chat.width, top.height))
    pic.save(OUT, "JPEG", quality=88, optimize=True, progressive=True)
    print(OUT)


if __name__ == "__main__":
    main(sys.argv[1:])

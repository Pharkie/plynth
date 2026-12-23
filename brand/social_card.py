"""Render the social card, brand/social-card.html, to brand/social-card.png: the 1280 x 640 picture GitHub shows when
the repository's link is shared. It drives headless Google Chrome over the DevTools protocol, waits for the fonts and
the picture to load, checks the text sits at least 40 px inside every edge, and takes the screenshot at device scale 1.

    uv run --with websockets python brand/social_card.py

Inter comes from Google Fonts, so it needs the network. If a font fails to load the script stops rather than write a
card set in a fallback face. Upload the PNG by hand in the repository's Settings > General > Social preview.

The right half is brand/social-card-console.jpg, Plynth showing the sofa console. To draw it again from the page as
it is now (after the viewer's look changes), with scripts/hero's server and headless Chrome, then render the card:

    uv run --with websockets --with pillow python brand/social_card.py --picture [MODEL_FOLDER]

MODEL_FOLDER defaults to the sofa console's third version, ~/dev/sofa-panel-tab5/enclosure/out/v3.
"""
import base64
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

from websockets.sync.client import connect

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SRC = HERE / "social-card.html"
OUT = HERE / "social-card.png"
PICTURE = HERE / "social-card-console.jpg"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
W, H = 1280, 640
INSET = 40              # GitHub crops the edges in some previews
MAX_BYTES = 1_000_000   # GitHub takes up to 1 MB

READY = """(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; })));
  const bg = [...document.querySelectorAll('*')].map(e => getComputedStyle(e).backgroundImage).filter(b => b.startsWith('url('));
  const ok = await Promise.all(bg.map(b => new Promise(r => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false);
    i.src = b.slice(4, -1).replace(/^"|"$/g, ''); })));
  const imgs = [...document.images].map(i => i.naturalWidth > 0);
  const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '') + ' ' + f.weight);
  return { fonts, images: imgs.concat(ok) };
})()"""

# where each piece of text and the logo actually draws, from its glyphs rather than its box
BOUNDS = """(() => [...document.querySelectorAll('.logo, .line, .desc, .cta')].map(e => {
  let r;
  if (e.tagName === 'IMG') r = e.getBoundingClientRect();
  else { const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect(); }
  return [e.className, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
}))()"""


def chrome():
    prof = tempfile.mkdtemp(prefix="plynth-card-")
    proc = subprocess.Popen([CHROME, "--headless=new", "--use-mock-keychain", "--password-store=basic", "--remote-debugging-port=0", f"--user-data-dir={prof}", "--no-first-run",
                             "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars", "--force-color-profile=srgb",
                             f"--window-size={W},{H}", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t0 = time.time()
    while True:
        try:
            port = (Path(prof) / "DevToolsActivePort").read_text().split()[0]
            tabs = [t for t in json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list").read()) if t["type"] == "page"]
            if tabs:
                return proc, prof, tabs[0]["webSocketDebuggerUrl"]
        except (OSError, IndexError, ValueError):
            pass
        if time.time() - t0 > 30:
            proc.terminate()
            sys.exit("Chrome did not start")
        time.sleep(0.1)


def picture(model):
    """Draw the right half again: Plynth with the model, in the page's dark theme, at the column's shape and twice its
    pixels. The clash line, the origin axes and the Browser's list are put away so the model carries the picture."""
    sys.path.insert(0, str(ROOT / "scripts" / "hero"))
    import make                                         # the hero's server, headless Chrome and blank-frame check
    from PIL import Image

    if not (Path(model) / "assembly.glb").is_file():
        sys.exit(f"no assembly.glb in {model}")
    css, dpr = (1017, 960), 2                           # 1.5 times the 678 x 640 column, so the page's controls read at 2/3
    port = int(os.environ.get("PORT", "8748"))
    q = urllib.parse.urlencode({"f": "V3", "view": "0.7,-1.2,1.0", "zoom": "0.8", "pan": "0.025,0.05"})
    loaded = '(() => { const l = document.getElementById("loading"); return !!l && l.hidden; })()'
    tidy = ('(() => { const $ = (id) => document.getElementById(id); $("clashNote").hidden = true;'
            ' if ($("o-axes").getAttribute("aria-pressed") === "true") $("o-axes").click();'
            ' if ($("b-fold").getAttribute("aria-expanded") === "true") $("b-fold").click(); })()')
    server = make.serve([f"V3={model}"], port)
    try:
        page = make.Page(make.find_chrome(), css)
        try:
            with connect(page.url, max_size=None, open_timeout=10) as page.ws:
                page.send("Emulation.setDeviceMetricsOverride", width=css[0], height=css[1], deviceScaleFactor=dpr, mobile=False)
                page.send("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "dark"}])
                for attempt in range(6):
                    page.send("Page.navigate", url=f"http://127.0.0.1:{port}/?{q}")
                    t0 = time.time()
                    while not page.js(loaded):
                        if time.time() - t0 > 120:
                            sys.exit("in 120 s the page had not loaded the model")
                        time.sleep(0.25)
                    time.sleep(3)                       # the clash check and the shadows settle
                    page.js(tidy)
                    page.js("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))", wait=True)
                    png = base64.b64decode(page.send("Page.captureScreenshot", format="png")["data"])
                    if not make.blank(png):
                        break
                    print("the model came out blank; again", file=sys.stderr)
                else:
                    sys.exit("every frame came out blank")
        finally:
            page.close()
    finally:
        server.terminate()
    im = Image.open(io.BytesIO(png)).convert("RGB")
    im.resize((css[0] * dpr * 2 // 3, css[1] * dpr * 2 // 3), Image.Resampling.LANCZOS).save(
        PICTURE, "JPEG", quality=88, optimize=True, progressive=True)
    print(PICTURE.relative_to(ROOT))


def main():
    proc, prof, url = chrome()
    try:
        n = [0]
        with connect(url, max_size=None) as ws:
            def send(m, **p):
                n[0] += 1
                ws.send(json.dumps({"id": n[0], "method": m, "params": p}))
                while True:
                    r = json.loads(ws.recv(timeout=120))
                    if r.get("id") == n[0]:
                        if "error" in r:
                            sys.exit(f"{m}: {r['error']}")
                        return r.get("result", {})

            def js(expr, wait=False):
                return send("Runtime.evaluate", expression=expr, awaitPromise=wait, returnByValue=True)["result"]["value"]

            send("Emulation.setDeviceMetricsOverride", width=W, height=H, deviceScaleFactor=1, mobile=False)
            send("Page.enable")
            send("Page.navigate", url=SRC.as_uri())
            time.sleep(1.0)
            ready = js(READY, wait=True)
            fonts = ready["fonts"]
            print("fonts loaded:", ", ".join(sorted(set(fonts))))
            for want in ("Fraunces", "Inter"):
                if not any(f.startswith(want) for f in fonts):
                    sys.exit(f"{want} did not load, so the card would be set in a fallback face. Inter needs the network.")
            if not all(ready["images"]):
                sys.exit("an image did not load: check the logo file and the picture beside social-card.html")

            bad = []
            for cls, l, t, r, b in js(BOUNDS):
                print(f"  {cls:5} {l:4} {t:4} {r:4} {b:4}")
                if l < INSET or t < INSET or r > W - INSET or b > H - INSET:
                    bad.append(cls)
                if cls != "logo" and r > W * 0.47 - INSET:
                    bad.append(f"{cls} runs into the picture")
            if bad:
                sys.exit(f"too close to an edge: {', '.join(bad)}")

            time.sleep(0.5)
            shot = send("Page.captureScreenshot", format="png", captureBeyondViewport=False,
                        clip={"x": 0, "y": 0, "width": W, "height": H, "scale": 1})
            data = base64.b64decode(shot["data"])
    finally:
        proc.terminate()
        proc.wait()
        shutil.rmtree(prof, ignore_errors=True)

    w, h = struct.unpack(">II", data[16:24])
    if (w, h) != (W, H):
        sys.exit(f"the screenshot is {w} x {h}, not {W} x {H}")
    if len(data) > MAX_BYTES:
        sys.exit(f"{len(data):,} bytes, over GitHub's 1 MB")
    OUT.write_bytes(data)
    print(f"{OUT.relative_to(HERE.parent)}: {w} x {h}, {len(data):,} bytes")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["--picture"]:
        picture(os.path.expanduser(args[1] if len(args) > 1 else "~/dev/sofa-panel-tab5/enclosure/out/v3"))
    elif args:
        sys.exit(__doc__)
    main()

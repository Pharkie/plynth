"""The Plynth logo, drawn exactly: the wordmark from Fraunces' own outlines, and the plinth mark from geometry tied to
the typeface's measurements. Writes the logo files to assets/logo/ and the favicon into viewer/index.html. The rules for
using them are in docs/brand.md. Never edit the SVGs by hand: change this file and run it again.

    uv run --with fonttools --with uharfbuzz python brand/logo.py

Fraunces 700 at optical size 144, softness 0, wonky off (fonts/Fraunces-var.ttf, SIL Open Font License). Measured in
font units (2000 to the em): cap height 1400, x-height 964, the l's stem 300 wide, its foot serif 82 past the stem
each side and 14 thick, the bracket rising about 40 into the stem. The plinth mark takes those ratios: the cube is
the stem, the plinth is the foot serif and its bracket.
"""
import math
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / "assets" / "logo"
VIEWER = ROOT / "viewer" / "index.html"
FONT = HERE / "fonts" / "Fraunces-var.ttf"
AXES = {"wght": 700, "opsz": 144, "SOFT": 0, "WONK": 0}
TRACK = -0.02          # em

INK = {"dark": dict(word="#f3ead7", stop="#4f8ff7", ground="#14161a"),
       "light": dict(word="#17191c", stop="#2f6fe0", ground="#ffffff")}
# the cube: the stop's blue on the face that turns towards the viewer's left, lighter on top, darker on the right
CUBE = {"dark": ("#9cc0ff", "#4f8ff7", "#2c63cf"), "light": ("#7aa5f5", "#2f6fe0", "#1d4aa8")}
# the plinth: the word's own ink, lit from above
PLINTH = {"dark": ("#f3ead7", "#c8bea9", "#988f7e"), "light": ("#4a4e55", "#17191c", "#000000")}
# the old mark, for comparison
OLD = ('<g transform="translate(-22 -28)"><path d="M100 58 L169.28 98 L100 138 L30.72 98 Z" fill="#c9ced6"/>'
       '<path d="M30.72 98 L100 138 L100 150 L30.72 110 Z" fill="#8a94a3"/><path d="M100 138 L169.28 98 L169.28 110 L100 150 Z" fill="#5f6b7a"/>'
       '<path d="M100 38 L134.64 58 L100 78 L65.36 58 Z" fill="#8fb3ff"/><path d="M65.36 58 L100 78 L100 118 L65.36 98 Z" fill="#4f7fe0"/>'
       '<path d="M100 78 L134.64 58 L134.64 98 L100 118 Z" fill="#2f57b0"/></g>')
OLD_BOX = (0, 0, 156, 132)


@lru_cache(None)
def font():
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    return instantiateVariableFont(TTFont(FONT), AXES)


@lru_cache(None)
def shaped(text):
    """[(glyph name, x offset in font units)], advance: HarfBuzz shaping with Fraunces' own kerning, plus the tracking."""
    import io
    import uharfbuzz as hb
    buf = io.BytesIO(); font().save(buf)
    face = hb.Face(buf.getvalue()); f = hb.Font(face)
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties()
    hb.shape(f, b, {"kern": True, "liga": True})
    upm = font()["head"].unitsPerEm
    out, x = [], 0.0
    names = font().getGlyphOrder()
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        out.append((names[info.codepoint], x + pos.x_offset))
        x += pos.x_advance + TRACK * upm
    return out, x - TRACK * upm


def glyph_path(name, dx, scale, base_x, base_y):
    """One glyph as SVG path data, at scale px per font unit, its origin at (base_x + dx*scale, base_y), y flipped."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    gs = font().getGlyphSet()
    pen = SVGPathPen(gs, lambda v: f"{v:.2f}")
    gs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, base_x + dx * scale, base_y)))
    return pen.getCommands()


def word(theme, cap, x=0.0, y=0.0, text="Plynth", stop=True):
    """The wordmark with its baseline at y and its left side bearing at x; cap is the P's height in px.
    Returns (svg, width, positions) where positions holds each glyph's x in px."""
    upm = 2000
    s = cap / 1400
    ink = INK[theme]
    glyphs, adv = shaped(text + ("." if stop else ""))
    parts, pos = [], {}
    for name, gx in glyphs:
        col = ink["stop"] if name == "period" else ink["word"]
        parts.append(f'<path d="{glyph_path(name, gx, s, x, y)}" fill="{col}"/>')
        pos[name] = x + gx * s
    return "".join(parts), adv * s, pos


# ------------------------------------------------------------------ the plinth mark
def iso(p):
    x, y, z = p
    return ((x - y) * math.cos(math.pi / 6), (x + y) * math.sin(math.pi / 6) - z)


def poly(pts, fill, extra=""):
    d = "M" + " L".join(f"{u:.2f} {v:.2f}" for u, v in (iso(p) for p in pts)) + " Z"
    return f'<path d="{d}" fill="{fill}" stroke="{fill}" stroke-width="0.02" stroke-linejoin="round"{extra}/>'


def box(a, z0, z1, cols, top=True):
    """A square box of half-width a from z0 to z1: top, left (y = +a) and right (x = +a) faces."""
    t, l, r = cols
    out = []
    out.append(poly([(-a, a, z0), (a, a, z0), (a, a, z1), (-a, a, z1)], l))
    out.append(poly([(a, -a, z0), (a, a, z0), (a, a, z1), (a, -a, z1)], r))
    if top:
        out.append(poly([(-a, -a, z1), (a, -a, z1), (a, a, z1), (-a, a, z1)], t))
    return out


def mark(theme, style="bracket", cube=1.0):
    """The plinth mark, in an abstract unit where the cube's edge is 1 (times cube). Returns (svg, (minx, miny, w, h)).

    style 'bracket': the plinth is Fraunces' foot serif in 3D: a thin foot reaching 0.27 of the cube's edge past it on
    each side, and a concave bracket rising into the cube. 'slab': the old flat slab, recoloured. 'old': the mark as it is.
    """
    ct, cl, cr = CUBE[theme]
    pt, pl, pr = PLINTH[theme]
    c = cube / 2
    parts = []
    if style == "slab":
        s, f = 1.0, 0.3
        parts += box(s, 0, f, (pt, pl, pr))
        parts += box(c, f, f + 2 * c, (ct, cl, cr))
    else:
        o = 0.27 * 2 * c * 1.0           # overhang past the cube, from the l's serif
        s = c + o
        f = 0.065 * 2 * c                # the foot's thickness, a little heavier than the type's hairline so it holds small
        rx, rz = 0.92 * o, 0.62 * o      # the bracket: nearly the whole overhang across, two thirds of it up
        parts += box(s, 0, f, (pt, pl, pr))
        n = 18
        prof = [(c + rx * (1 - math.sin(t)), f + rz * (1 - math.cos(t))) for t in (i / n * math.pi / 2 for i in range(n + 1))]
        # the bracket's two visible sides, swept from the back corner to the front corner
        left = [(-r, r, z) for r, z in prof] + [(r, r, z) for r, z in reversed(prof)]
        right = [(r, -r, z) for r, z in prof] + [(r, r, z) for r, z in reversed(prof)]
        gid = f"br-{theme}-{int(cube * 100)}"
        parts.append(f'<defs><linearGradient id="{gid}l" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="{pt}"/><stop offset="1" stop-color="{pl}"/></linearGradient>'
                     f'<linearGradient id="{gid}r" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="{pt}"/><stop offset="1" stop-color="{pr}"/></linearGradient></defs>')
        parts.append(poly(left, f"url(#{gid}l)").replace('stroke="url', 'data-s="url'))
        parts.append(poly(right, f"url(#{gid}r)").replace('stroke="url', 'data-s="url'))
        zc = f + rz
        parts += box(c, zc, zc + 2 * c, (ct, cl, cr))
    svg = "".join(parts)
    # bounds: project every corner that can show
    pts = []
    s_ = s if style != "slab" else 1.0
    top = (f + rz if style != "slab" else f) + 2 * c
    for x in (-s_, s_):
        for y in (-s_, s_):
            pts.append(iso((x, y, 0)))
    for x in (-c, c):
        for y in (-c, c):
            pts.append(iso((x, y, top)))
    us, vs = [p[0] for p in pts], [p[1] for p in pts]
    return svg, (min(us), min(vs), max(us) - min(us), max(vs) - min(vs))


def place(svg, bbox, x, y, height):
    """Put a mark with its bounding box's bottom-left at (x, y + height) and the given height. Returns (g, width)."""
    mx, my, w, h = bbox
    k = height / h
    return f'<g transform="translate({x:.2f} {y:.2f}) scale({k:.5f}) translate({-mx:.4f} {-my:.4f})">{svg}</g>', w * k


# ------------------------------------------------------------------ lock-ups
def cube_width(kind, cap=100.0, style="bracket"):
    """The cube's drawn width in a lock-up's units: the clear space."""
    if kind == "stacked":
        mh = cap * 2.3
    else:
        mh = cap * 1.42
    _, bb = mark("dark", style)
    return 2 * math.cos(math.pi / 6) * mh / bb[3]


def lockup(kind, theme, cap=100.0, style="bracket", ground=False, pad=None, guide=False):
    """A whole logo as an SVG string. kind: 'word', 'beside', 'stacked', 'rule' (the word on a plinth rule, the cube as its stop)."""
    ink = INK[theme]
    body, W, H = "", 0, 0
    if kind == "word":
        g, w, _ = word(theme, cap, 0, cap * 1.0)
        body, W, H = g, w, cap * 1.36
    elif kind == "beside":
        msvg, bb = mark(theme, style)
        mh = cap * 1.42
        g1, mw = place(msvg, bb, 0, cap - mh + cap * 0.30, mh)
        gap = cap * 0.40
        g2, w, _ = word(theme, cap, mw + gap, cap)
        body, W, H = g1 + g2, mw + gap + w, cap * 1.36
    elif kind == "stacked":
        msvg, bb = mark(theme, style, cube=1.0)
        g2, w, _ = word(theme, cap, 0, 0)
        mh = cap * 2.3
        mw = bb[2] * mh / bb[3]
        g1, _ = place(msvg, bb, (w - mw) / 2, 0, mh)
        top = mh + cap * 0.62 + cap
        g2, w, _ = word(theme, cap, 0, top)
        body, W, H = g1 + g2, w, top + cap * 0.36
    elif kind == "rule":
        g, w, pos = word(theme, cap, 0, cap, stop=False)
        msvg, bb = mark(theme, "cube")
        cs = cap * 0.30
        cx = w + cap * 0.05
        cube_svg, cw = place(msvg, bb, cx, cap - cs, cs)
        # the plinth: a thin rule under the word, broken where the y's tail crosses it
        t = cap * 0.035
        yx = pos.get("y", 0)
        rl = -cap * 0.06
        rr = cx + cw + cap * 0.06
        gap0, gap1 = yx + cap * 0.30, yx + cap * 0.60
        rule = (f'<rect x="{rl:.2f}" y="{cap + cap * 0.035:.2f}" width="{gap0 - rl:.2f}" height="{t:.2f}" fill="{ink["word"]}"/>'
                f'<rect x="{gap1:.2f}" y="{cap + cap * 0.035:.2f}" width="{rr - gap1:.2f}" height="{t:.2f}" fill="{ink["word"]}"/>')
        body, W, H = g + cube_svg + rule, rr - rl, cap * 1.36
        body = f'<g transform="translate({-rl:.2f} 0)">{body}</g>'
    p = pad if pad is not None else cap * 0.1
    bg = f'<rect x="{-p:.2f}" y="{-p:.2f}" width="{W + 2 * p:.2f}" height="{H + 2 * p:.2f}" fill="{ink["ground"]}"/>' if ground else ""
    if guide:
        g = ink["stop"]
        bg += (f'<rect x="{-p:.2f}" y="{-p:.2f}" width="{W + 2 * p:.2f}" height="{H + 2 * p:.2f}" fill="none" stroke="{g}" stroke-width="{cap * 0.012:.2f}" stroke-dasharray="{cap * 0.05:.2f} {cap * 0.04:.2f}"/>'
               f'<rect x="0" y="0" width="{W:.2f}" height="{H:.2f}" fill="none" stroke="{g}" stroke-opacity=".45" stroke-width="{cap * 0.008:.2f}"/>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-p:.2f} {-p:.2f} {W + 2 * p:.2f} {H + 2 * p:.2f}">{bg}{body}</svg>'


def cube_only(theme):
    ct, cl, cr = CUBE[theme]
    return "".join(box(0.5, 0, 1, (ct, cl, cr)))


def mark_svg(theme, style="bracket", cube=1.0, pad=0.06, ground=None):
    if style == "old":
        bg = f'<rect x="-8" y="-8" width="172" height="148" fill="{ground}"/>' if ground else ""
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 164 140">{bg}{OLD}</svg>'
    svg, (mx, my, w, h) = mark(theme, style, cube)
    p = max(w, h) * pad
    side = max(w, h) + 2 * p
    ox, oy = mx - (side - w) / 2, my - (side - h) / 2
    bg = f'<rect x="{ox:.3f}" y="{oy:.3f}" width="{side:.3f}" height="{side:.3f}" fill="{ground}"/>' if ground else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{ox:.3f} {oy:.3f} {side:.3f} {side:.3f}">{bg}{svg}</svg>'


_mark = mark


def mark(theme, style="bracket", cube=1.0):          # noqa: F811  (adds the bare cube used as the rule lock-up's stop)
    if style == "cube":
        svg = cube_only(theme)
        pts = [iso((x, y, z)) for x in (-0.5, 0.5) for y in (-0.5, 0.5) for z in (0, 1)]
        us, vs = [p[0] for p in pts], [p[1] for p in pts]
        return svg, (min(us), min(vs), max(us) - min(us), max(vs) - min(vs))
    return _mark(theme, style, cube)


def favicon():
    """The plinth mark for a browser tab: the light drawing, and the dark one when the browser is dark."""
    import re
    inner = {t: re.sub(r"^<svg[^>]*>|</svg>$", "", mark_svg(t)) for t in ("light", "dark")}
    box = re.search(r'viewBox="([^"]+)"', mark_svg("light")).group(1)
    style = "<style>.d{display:none}@media (prefers-color-scheme:dark){.l{display:none}.d{display:inline}}</style>"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">{style}'
            f'<g class="l">{inner["light"]}</g><g class="d">{inner["dark"]}</g></svg>')


def write_favicon(svg):
    """Put the favicon into the viewer's <link rel="icon">, as a data URI, so the page needs no extra file."""
    import re
    from urllib.parse import quote
    uri = "data:image/svg+xml," + quote(svg, safe=" /:=,;'()-.")
    page = VIEWER.read_text()
    link = f'<link rel="icon" type="image/svg+xml" href="{uri}">'
    new, n = re.subn(r'<link rel="icon"[^>]*>', lambda m: link, page, count=1)
    if n != 1:
        raise SystemExit("viewer/index.html has no <link rel=\"icon\"> to replace")
    VIEWER.write_text(new)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for theme in ("dark", "light"):
        for kind in ("beside", "stacked"):
            (OUT / f"plynth-{kind}-{theme}.svg").write_text(lockup(kind, theme))
        (OUT / f"plinth-mark-{theme}.svg").write_text(mark_svg(theme))
    fav = favicon()
    (OUT / "favicon.svg").write_text(fav)
    write_favicon(fav)
    print(sorted(p.name for p in OUT.iterdir()))

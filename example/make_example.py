"""A small example model for the viewer: a box with a hinged lid, four
screws and a knob. Writes out/assembly.glb and out/viewer.json.

    uv run --with build123d python example/make_example.py
    plynth example/out
"""
import json
from pathlib import Path

from build123d import Align, Axis, Box, Color, Compound, Cylinder, Pos, export_gltf, fillet, offset

OUT = Path(__file__).resolve().parent / "out"
W, D, H, LID = 80.0, 60.0, 30.0, 3.0


def leaf(name, shape, rgb, alpha=1.0):
    """A body: its name and colour are what the viewer shows."""
    shape.label, shape.color = name, Color(*rgb, alpha)
    return shape


def group(name, *children):
    return Compound(label=name, children=list(children))


shell = Box(W, D, H, align=(Align.CENTER, Align.CENTER, Align.MIN))
shell = fillet(shell.edges().filter_by(Axis.Z), 6)
shell = offset(shell, -2, openings=shell.faces().sort_by(Axis.Z)[-1])
lid = fillet(Box(W, D, LID).edges().filter_by(Axis.Z), 6)
corners = [(sx * (W / 2 - 7), sy * (D / 2 - 7)) for sx in (-1, 1) for sy in (-1, 1)]
screws = Compound([Pos(x, y, H + LID) * Cylinder(2.5, 1.5) for x, y in corners])
knob = Pos(W / 2 - 22, -D / 2 + 18, H + LID + 5) * Cylinder(8, 10)

assembly = group("example",
                 group("box",
                       leaf("box_base", shell, (0.20, 0.22, 0.25)),
                       group("box_lid",
                             leaf("box_lid_panel", Pos(0, 0, H + LID / 2) * lid, (0.30, 0.55, 0.90), 0.6),
                             leaf("box_lid_screws", screws, (0.75, 0.75, 0.78)))),
                 leaf("knob", knob, (0.85, 0.35, 0.15)))

OUT.mkdir(exist_ok=True)
export_gltf(assembly, str(OUT / "assembly.glb"), binary=True,
            linear_deflection=0.05, angular_deflection=0.3)

# viewer.json last: the page reloads when its date changes
hinge = [0, D / 2, H]
(OUT / "viewer.json").write_text(json.dumps({
    "title": "Example box",
    "finishes": [["screws$", "metal"], ["lid_panel$", "acrylic"]],
    "frame": "box",
    "floor_z": 0,
    "play_hint": "Open the lid and turn the knob",
    "motions": [
        {"label": "Lid", "nodes": ["box_lid", "knob"], "joints": [{"turn": [1, 0, 0], "at": hinge}],
         "frames": [[0, 0], [800, -70], [1600, -70], [2400, 0]]},
        {"label": "Knob", "nodes": ["knob"], "joints": [{"turn": [0, 0, 1], "at": [W / 2 - 22, -D / 2 + 18, 0]}],
         "frames": [[0, 0], [600, -120], [1400, 120], [2000, 0]]},
    ],
}, indent=1))
print("wrote", OUT / "assembly.glb", "and viewer.json")

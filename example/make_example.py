"""A small example model for the viewer: a controller box with a clear lid, a
circuit board inside, two keys, a knob on a pot, and four screws into brass
inserts. Writes out/assembly.glb and out/viewer.json.

For a project layout with selective builds and checks see docs/build123d.md.

    uv run --with-requirements example/requirements.txt python example/make_example.py
    plynth example/out
"""
import json
from pathlib import Path

from build123d import (Align, Axis, Box, Color, Compound, Cylinder, Pos, PolarLocations, export_gltf, fillet,
                       offset)

OUT = Path(__file__).resolve().parent / "out"
W, D, H, LID = 80.0, 60.0, 30.0, 3.0      # the box, outside, and the lid's thickness
WALL = 2.0
BOARD_Z = 6.0                             # the circuit board's underside, on four standoffs
KNOB = (W / 2 - 22, -D / 2 + 18)          # the knob's centre, on its pot
KEYS = [(-24, -12), (-10, -12)]
LOW = (Align.CENTER, Align.CENTER, Align.MIN)


def leaf(name, shape, rgb, alpha=1.0):
    """A body: its name and colour are what the viewer shows."""
    shape.label, shape.color = name, Color(*rgb, alpha)
    return shape


def group(name, *children):
    return Compound(label=name, children=list(children))


def at(x, y, z, shape):
    return Pos(x, y, z) * shape


corners = [(sx * (W / 2 - 7), sy * (D / 2 - 7)) for sx in (-1, 1) for sy in (-1, 1)]

# the base: a shell open at the top, a boss in each corner for an insert, standoffs for the board, a slot for USB
shell = fillet(Box(W, D, H, align=LOW).edges().filter_by(Axis.Z), 6)
shell = offset(shell, -WALL, openings=shell.faces().sort_by(Axis.Z)[-1])
for x, y in corners:
    shell += at(x, y, 0, Cylinder(4, H, align=LOW)) - at(x, y, H - 6, Cylinder(2.25, 6, align=LOW))
for x, y in [(sx * 24, sy * 16) for sx in (-1, 1) for sy in (-1, 1)]:
    shell += at(x, y, 0, Cylinder(2, BOARD_Z, align=LOW))
shell -= at(-15, -D / 2 + WALL / 2, BOARD_Z + 1.6 + 1.7, Box(9.4, WALL * 2, 3.6))
inserts = Compound([at(x, y, H - 5, Cylinder(2.2, 5, align=LOW) - Cylinder(1.3, 5, align=LOW)) for x, y in corners])

# the circuit board and what is on it
top = BOARD_Z + 1.6
board = group("box_board",
              leaf("box_board_pcb", at(0, 0, BOARD_Z, Box(56, 52, 1.6, align=LOW)), (0.10, 0.42, 0.24)),
              leaf("box_board_chip", at(-6, 6, top, Box(10, 10, 1.2, align=LOW)), (0.08, 0.08, 0.09)),
              leaf("box_board_usb", at(-15, -D / 2 + 4, top, Box(9, 8, 3.2, align=LOW)), (0.78, 0.78, 0.80)),
              leaf("box_board_led", at(14, 10, top, Cylinder(1.5, 2, align=LOW)), (0.95, 0.30, 0.20)))

# the lid: clear, with holes for the pot's shaft, the keys and the screws; the pot hangs under it
panel = fillet(Box(W, D, LID, align=LOW).edges().filter_by(Axis.Z), 6)
panel -= at(*KNOB, 0, Cylinder(3.2, LID, align=LOW))
for x, y in KEYS:
    panel -= at(x, y, 0, Cylinder(4.8, LID, align=LOW))
for x, y in corners:
    panel -= at(x, y, 0, Cylinder(1.4, LID, align=LOW))
screws = Compound([at(x, y, H + LID, Cylinder(1.2, LID + 4, align=(Align.CENTER, Align.CENTER, Align.MAX)))
                   + at(x, y, H + LID, Cylinder(2.5, 1.5, align=LOW)) for x, y in corners])
keys = Compound([at(x, y, H - 2, Cylinder(4.5, LID + 4, align=LOW)) for x, y in KEYS])
pot = at(*KNOB, H - 8, Cylinder(6, 8, align=LOW)) + at(*KNOB, H, Cylinder(3, 6, align=LOW))

# the knob: grooves round its side for grip, a line on top to point, and a bore for the shaft
knob = fillet(Cylinder(8, 10, align=LOW).edges().sort_by(Axis.Z)[-1:], 1.5)
for loc in PolarLocations(8, 24):
    knob -= loc * Cylinder(0.7, 10, align=LOW)
knob -= at(0, 4, 9.4, Box(1.2, 6, 1, align=LOW)) + Cylinder(3.1, 4, align=LOW)
knob = at(*KNOB, H + LID, knob)

# two test prints, to the side: a coupon for the screw holes and one for the knob's bore. They sit in the tree with
# the parts they test, and viewer.json's "kinds" gives them one eye
coupon = at(W / 2 + 14, -D / 2 + 8, 0, Box(20, 14, 3, align=LOW)) - at(W / 2 + 14, -D / 2 + 8, 0, Cylinder(1.4, 3, align=LOW))
bore = at(W / 2 + 14, D / 2 - 12, 0, Cylinder(8, 4, align=LOW)) - at(W / 2 + 14, D / 2 - 12, 0, Cylinder(3.1, 4, align=LOW))

assembly = group("example",
                 group("box",
                       leaf("box_base", shell, (0.20, 0.22, 0.25)),
                       leaf("box_inserts", inserts, (0.80, 0.62, 0.30)),
                       board,
                       leaf("box_test_screw_hole", coupon, (0.95, 0.75, 0.25)),
                       group("box_lid",
                             leaf("box_lid_panel", at(0, 0, H, panel), (0.30, 0.55, 0.90), 0.6),
                             leaf("box_lid_screws", screws, (0.75, 0.75, 0.78)),
                             leaf("box_lid_keys", keys, (0.93, 0.92, 0.88)),
                             leaf("box_lid_pot", pot, (0.70, 0.71, 0.74)))),
                 leaf("knob", knob, (0.85, 0.35, 0.15)),
                 leaf("knob_test_bore", bore, (0.95, 0.75, 0.25)))

OUT.mkdir(exist_ok=True)
export_gltf(assembly, str(OUT / "assembly.glb"), binary=True,
            linear_deflection=0.05, angular_deflection=0.3)

# viewer.json last: the page reloads when its date changes
(OUT / "viewer.json").write_text(json.dumps({
    "title": "Example box",
    "labels": {"box_board_pcb": "Circuit board", "box_board_usb": "USB-C socket", "box_board_led": "LED"},
    "finishes": [["screws$|usb$|pot$", "metal"], ["inserts$", "gold"], ["pcb$", "pcb"], ["lid_panel$", "acrylic"]],
    "kinds": [{"name": "Test prints", "match": "_test_", "badge": "TEST", "hidden": True}],
    "frame": "box",
    "floor_z": 0,
    "play_hint": "Lift the lid off and turn the knob",
    "motions": [
        {"label": "Lid", "nodes": ["box_lid", "knob"],
         "joints": [{"slide": [0, 0, 1], "min": 0, "max": 40, "label": "Lift"}],
         "frames": [[0, 0], [800, 24], [1600, 24], [2400, 0]]},
        {"label": "Knob", "nodes": ["knob"],
         "joints": [{"turn": [0, 0, 1], "at": [*KNOB, 0], "min": -150, "max": 150}],
         "frames": [[0, 0], [600, -120], [1400, 120], [2000, 0]]},
    ],
}, indent=1))
print("wrote", OUT / "assembly.glb", "and viewer.json")

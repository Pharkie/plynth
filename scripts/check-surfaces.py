"""Check the optional Build123D helper against real glTF exports."""

import hashlib
import json
from math import isclose
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import warnings

from build123d import Box, Color, Compound, Cone, Cylinder, Pos, Rot, Sphere, Torus, export_gltf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
from plynth_surfaces import write_surfaces


def leaf(label, shape):
    shape.label = label
    shape.color = Color(0.25, 0.6, 0.7)
    return shape


def check(folder):
    pin = leaf("pin", Pos(4, 0, 0) * Rot(90, 0, 0) * Cylinder(2.12345, 6))
    group = Compound(label="holder", children=[pin])
    group.location = Pos(10, 20, 30) * Rot(0, 0, 90)
    model = Compound(label="assembly", children=[
        group, leaf("block", Box(1, 2, 3)), leaf("ball", Pos(10, 0, 0) * Sphere(3)),
        leaf("taper", Pos(0, 10, 0) * Cone(4, 2, 2)), leaf("ring", Pos(0, 0, 10) * Torus(5, 1))
    ])
    glb = folder / "assembly.glb"
    if not export_gltf(model, glb, binary=True):
        raise RuntimeError("GLB export failed")
    before = glb.read_bytes()
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        path = folder / write_surfaces(model, glb)
    data = json.loads(path.read_text())
    assert before == glb.read_bytes()
    assert data["glb_sha256"] == hashlib.sha256(before).hexdigest()
    parts = data["parts"]
    faces = {s["type"]: s for rows in parts.values() for s in rows}
    assert len(parts["block"]) == 6 and sum(s["area"] for s in parts["block"]) == 22
    assert faces["sphere"]["radius"] == 3
    assert faces["torus"]["radius"] == 5 and faces["torus"]["minor_radius"] == 1
    assert isclose(faces["cone"]["half_angle"], 45)
    cyl = faces["cylinder"]
    assert isclose(cyl["radius"], 2.12345) and isclose(cyl["axis"][0], 1)
    assert isclose(cyl["point"][1], 24) and isclose(cyl["point"][2], 30)
    assert all(s["count"] > 0 for s in parts["pin"])
    # A different assembly with the same names and number of faces must not
    # silently attach the old dimensions to the new mesh.
    pin.location = Pos(100, 0, 0)
    with warnings.catch_warnings(record=True) as notes:
        wrong = json.loads((folder / write_surfaces(model, glb)).read_text())
    assert notes and not any(s["type"] == "cylinder" for s in wrong["parts"].get("pin", []))


with TemporaryDirectory() as tmp:
    check(Path(tmp))
print("check-surfaces.py: ok")

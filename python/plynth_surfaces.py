"""Attach analytical Build123D faces to an existing binary glTF export."""

import hashlib
import json
import math
from pathlib import Path
import struct
import warnings

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Surface
from scipy.spatial.transform import Rotation


def _surface(face):
    kind = face.geom_type.name.lower()
    if kind not in {"plane", "cylinder", "cone", "sphere", "torus"}:
        return None
    adaptor = BRepAdaptor_Surface(face.wrapped)
    geom = getattr(adaptor, kind.title())()
    point = geom.Apex() if kind == "cone" else geom.Location()
    result = dict(type=kind, point=point.Coord(), area=face.area)
    if kind == "plane":
        result["normal"] = tuple(face.normal_at())
    elif kind == "sphere":
        result["radius"] = geom.Radius()
    else:
        result["axis"] = geom.Axis().Direction().Coord()
        if kind == "torus":
            result.update(radius=geom.MajorRadius(), minor_radius=geom.MinorRadius())
        elif kind == "cone":
            result["half_angle"] = abs(math.degrees(geom.SemiAngle()))
        else:
            result["radius"] = geom.Radius()
    return result


def _matches(surface, vertices):
    """Never assume that OCCT emitted the faces in traversal order."""
    delta = vertices - surface["point"]
    kind = surface["type"]
    if kind == "plane":
        error = delta @ surface["normal"]
    elif kind == "sphere":
        error = np.linalg.norm(delta, axis=1) - surface["radius"]
    else:
        height = delta @ surface["axis"]
        radial = np.linalg.norm(delta - np.outer(height, surface["axis"]), axis=1)
        if kind == "torus":
            error = np.hypot(radial - surface["radius"], height) - surface["minor_radius"]
        elif kind == "cone":
            angle = math.radians(surface["half_angle"])
            error = radial * math.cos(angle) - np.abs(height) * math.sin(angle)
        else:
            error = radial - surface["radius"]
    # Allow for float32 storage in metres. Do not snap to nearby surfaces.
    return np.all(np.abs(error) <= 1e-5 + 2e-7 * np.abs(vertices).max())


def _instances(doc):
    def visit(index, parent):
        node = doc["nodes"][index]
        local = np.eye(4)
        if "matrix" in node:
            local = np.array(node["matrix"]).reshape(4, 4).T
        else:
            if "rotation" in node:
                local[:3, :3] = Rotation.from_quat(node["rotation"]).as_matrix()
            local[:3, :3] *= node.get("scale", 1)
            local[:3, 3] = node.get("translation", 0)
        world = parent @ local
        if "mesh" in node:
            yield node.get("name"), doc["meshes"][node["mesh"]]["primitives"], world
        for child in node.get("children", []):
            yield from visit(child, world)

    # Exactly the viewer's Y-up metres to Z-up millimetres conversion.
    root = np.array([[1000, 0, 0, 0], [0, 0, -1000, 0], [0, 1000, 0, 0], [0, 0, 0, 1]])
    for index in doc["scenes"][doc.get("scene", 0)]["nodes"]:
        yield from visit(index, root)


def write_surfaces(assembly, glb):
    """Call just after export_gltf. Returns the viewer.json surfaces value."""
    path = Path(glb)
    raw = path.read_bytes()
    if raw[:4] != b"glTF" or raw[16:20] != b"JSON":
        raise ValueError("expected a Build123D binary glTF export")
    end = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:end])
    if raw[end + 4:end + 8] != b"BIN\0":
        raise ValueError("expected embedded model geometry")
    leaves = {}
    for part in assembly.leaves:
        if not part.label or part.label in leaves:
            raise ValueError("give every leaf a unique label")
        leaves[part.label] = part
    parts = {}
    for name, primitives, world in _instances(doc):
        if name not in leaves or name in parts:
            raise ValueError(f"unmatched or repeated GLB body {name!r}")
        part = leaves[name]
        faces = part.located(part.global_location).faces()
        if len(faces) != len(primitives):
            warnings.warn(f"{name}: expected one GLB primitive per CAD face, using mesh")
            continue
        start, spans = 0, []
        for face, primitive in zip(faces, primitives):
            pos = doc["accessors"][primitive["attributes"]["POSITION"]]
            view = doc["bufferViews"][pos["bufferView"]]
            count = doc["accessors"][primitive["indices"]]["count"] // 3
            surface = _surface(face)
            if surface:
                if primitive.get("mode", 4) != 4 or pos["componentType"] != 5126 or pos["type"] != "VEC3":
                    raise ValueError("expected triangles and float32 positions")
                offset = end + 8 + view.get("byteOffset", 0) + pos.get("byteOffset", 0)
                xyz = np.ndarray((pos["count"], 3), "<f4", raw, offset, (view.get("byteStride", 12), 4))
                if _matches(surface, xyz @ world[:3, :3].T + world[:3, 3]):
                    spans.append(dict(start=start, count=count, **surface))
                else:
                    warnings.warn(f"{name}: CAD face mismatch at triangle {start}, using mesh")
            start += count
        if spans:
            parts[name] = spans
    if not parts:
        raise ValueError("no matching analytical faces in the assembly")
    data = dict(version=1, glb_sha256=hashlib.sha256(raw).hexdigest(), parts=parts)
    output = path.with_name("surfaces.json")
    output.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf8")
    return output.name

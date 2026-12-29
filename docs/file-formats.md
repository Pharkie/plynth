# File formats

Plynth reads the files your build writes: `assembly.glb`, the model, and
optionally `viewer.json`, with the names, finishes, motions and print files.
`plynth.json` holds the project's own settings. This page is written for your
agent as much as for you: point it here.

## Opening a model from another app

Give Plynth a file directly, for example `plynth "my design.glb"`. You can
use the same path with `plynth shot` and `plynth clashes`. To use a project's
`viewer.json`, pass its **folder** instead. Opening a single file ignores
project settings, print lists and unrelated files beside it.

### Exporting glTF

Choose glTF 2.0 with triangle meshes. A binary GLB is easiest to move.
For a separate `.gltf`, keep the referenced `.bin` and image files in their
relative locations under the model folder. Plynth watches the selected
model file. Write it last if you rebuild its resources.

| App | How to get a file to open |
|---|---|
| SolidCraft | Run `solidcraft-cli run --in design.sc --out design.glb` to keep the component tree. Plynth can also [open the design directly](command-line.md#cad-files-and-live-designs). |
| [FreeCAD](https://github.com/FreeCAD/FreeCAD/blob/main/src/Mod/Import/Init.py) | Select the parts, choose **File → Export**, then **glTF (.gltf or .glb)** and save as `design.glb`. The option depends on the [FreeCAD build](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/GlTF.md). |
| [Onshape](https://cad.onshape.com/help/Content/File/exporting_files.htm) | Right-click a Part Studio or Assembly tab, choose **Export**, set the format to **GLB** and download the file. |
| [Blender](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html) | Choose **File → Export → glTF 2.0**, then **glTF Binary (.glb)**. Keep **+Y Up** enabled and compression off. |

Name the parts before export. Use unique names to make selection and
isolation unambiguous. The viewer converts glTF metres and Y-up to
millimetres and Z-up. Check a known length when trying an exporter for the
first time. Exporters differ in how they group parts. Plynth uses one
finish per body and its own motion data. CAD constraints, glTF animation
tracks and complex materials do not transfer through this workflow.

### STL, OBJ and 3MF

- STL and OBJ use millimetres and Z-up. Scale and orient them in the
  exporting app. OBJ groups and objects can name separate bodies. External
  MTL files and texture maps are ignored.
- Pass a folder of STLs to see one part per file at its exported position.
  The page watches for added, removed and changed STLs. Only the top level
  is read. A project with `assembly.glb` takes precedence.
- 3MF uses the file's units and build placements. Each mesh instance
  becomes a body with one colour. Opening a 3MF here shows geometry.
  Keep the original project for slicing, print settings and painted detail.

## assembly.glb

For Build123D projects, [build one part at a time](build123d.md) and run
the complete set of checks before merging.

Export a labelled, nested compound from build123d:

```python
export_gltf(assembly, "out/assembly.glb", binary=True)
```

- Each `Compound(label=..., children=[...])` is a group in the tree.
  A single outer assembly wrapper is omitted. Several top-level parts
  and a standalone mesh also work. An unnamed top-level mesh gets a
  label such as "Part 1" from its glTF node number.
- Names are unique, and a child's name starts with its parent's: `box`,
  `box_lid`, `box_lid_screws`. The tree drops the prefix, so the last shows
  as "Screws".
- Every part has a colour: `shape.color = Color(r, g, b, alpha)`. Alpha
  below 1 draws it translucent.
- Units are millimetres, Z up, as in build123d.

[`example/make_example.py`](../example/make_example.py) is a short worked
example.

## viewer.json

Optional, in the same folder. Write it after `assembly.glb`, because the page
reloads when it changes; without one, the page watches `assembly.glb`.
Every key is optional.

| Key | Default | What it does |
|---|---|---|
| `title` | none | The model's name: the tab reads "Plynth · your title" |
| `labels` | none | `{"part_name": "Shown as"}` for the tree |
| `hidden` | none | Parts hidden when the page opens |
| `finishes` | plastic | `[["pattern", "finish"], ...]`: the first regular expression to match a part's name sets its finish |
| `kinds` | none | Kinds of part, each with an eye in a strip at the top of the Browser: see below |
| `frame` | all that shows | The part the standard views aim at |
| `home` | isometric | The opening camera, used by Home, H and a plain `plynth shot` |
| `rotate_z` | 0 | Degrees to turn the model about Z, to put its front at the viewer's Front (-Y) |
| `surfaces` | none | The [CAD faces file](#surfacesjson) for Measure, for example `"surfaces.json"` |
| `floor_z` | the model's bottom | Height of the grid in mm |
| `play_hint` | "Play the moving parts" | The Play button's tooltip |
| `storage_prefix` | "plynth" | Where the browser saves your light settings and the clashes you mark as expected |
| `slicer` | your computer's app for the file | The app Plates' Open button opens a plate in: on a Mac its name in Applications, such as `"BambuStudio"`; elsewhere a command or a program's path. plynth.json's `slicer`, and `--slicer`, override it |
| `motions` | none | What Play moves, and the joints the motion bar poses by hand |
| `prints` | none | The print files, for the Plates panel: see below |
| `plates` | none | The plates the project chooses, by name: see below |
| `clash_ok` | none | `[["pattern", "pattern"], ...]`: pairs of parts allowed to overlap, such as a bought part drawn in pieces; Clashes lists them as expected and does not count them |
| `drawings` | none | The drawing sheets your build writes, for the Drawings panel: see below |
| `images` | none | Pictures on parts, such as a dial's scale or a label: see below |

For a view a little above and to the right of Front, zoomed in slightly:

```json
"home": {"view": [0.3, -1, 0.25], "zoom": 1.1, "pan": [0, 0.03], "ortho": false}
```

`view` points towards the camera in the displayed axes, after `rotate_z`.
It also takes a standard view such as `"front"`, `"top"` or `"iso"`.
The camera fits `frame` or what shows. `zoom` is a positive factor on that
fit (2 doubles the size). `pan` moves the centre right and up by fractions
of the view height after zooming. Defaults are iso, 1, [0, 0] and perspective.
Use `"ortho": true` for orthographic.

For an exact camera use two points in millimetres in those same axes instead:

```json
"home": {"position": [20, -200, 80], "target": [0, 0, 15], "ortho": true}
```

Holding Home saves this exact form for that model in local storage, scoped
to the browser and address including port. It overrides the build's Home
until **Display → Restore model home**. It leaves the files and agent shots
alone. A reload keeps the current camera, so press H to see a new Home.

`kinds` names kinds of part by name, so one eye in the Browser hides all of a
kind, wherever its parts sit in the tree. Test prints are the usual one:

```json
"kinds": [{"name": "Test prints", "match": "_test_", "badge": "TEST", "hidden": true}]
```

| Key | What it does |
|---|---|
| `name` | The kind's name, on its chip in the Browser, and what `--hide` and `--show` take |
| `match` | A regular expression: every part or group whose name matches is of this kind (a group covers its parts) |
| `badge` | The small label on the kind's rows. Default: the name, capitals, first six letters |
| `hidden` | `true` to start with the kind hidden. Default `false`. The browser remembers what a person chooses after that |

A kind that matches no part gets no chip.

The finishes are `plastic`, `metal`, `gold`, `glass`, `pcb`, `acrylic`,
`clear`, `fabric`, `wood` and `foam`. A `clear` part is 45% opaque, or less
where its own colour's alpha is lower.

A motion moves some parts together through joints and keyframes:

```json
{"label": "Lid", "nodes": ["box_lid", "knob"],
 "joints": [{"turn": [1, 0, 0], "at": [0, 30, 30]}],
 "frames": [[0, 0], [800, -70], [1600, -70], [2400, 0]]}
```

A joint is a slide, `{"slide": [x, y, z]}`, in mm, or a turn about an axis
through a point, `{"turn": [x, y, z], "at": [x, y, z]}`, in degrees. Each
frame is `[ms, one value per joint]`. Directions and points are in the
model's frame, and a value counts from where the build puts the parts, at 0.
Play runs the motions in turn, then puts everything back.

A joint can also carry its limits, `min` and `max`, and a `label`:

```json
{"label": "Lid", "nodes": ["box_lid", "knob"],
 "joints": [{"turn": [1, 0, 0], "at": [0, 30, 30], "min": -110, "max": 0, "label": "Open"}],
 "frames": [[0, 0], [800, -70], [1600, -70], [2400, 0]]}
```

The motion bar poses a joint by hand only within its limits, and Clashes
sweeps it from 0 to each of them, so a contact a hand can reach but Play never
shows is found too. Without limits, a joint is posed as far as its frames take
it either way, and swept only as Play moves it. A limit belongs to the design,
so write it in the build, beside the stop it describes. `label` names the
joint in the motion bar and in Clashes; without one it is Slide or Turn,
numbered when a motion has two of a kind. A label of one word is also what
the hover tag over the part says a drag does, "Drag to open", so name a joint
by what a hand does to it: Open, Press, Tilt. A longer label leaves the tag
saying turn or slide. `frames` is optional: a motion with none is posed by
hand and swept through its limits, and Play leaves it out.

For a single joint, `followers` can turn other parts as the joint moves.
Here pressing the key 1 mm turns the lever 40 degrees about its pivot.

```json
{"label": "Press", "nodes": ["key"],
 "joints": [{"slide": [0, 0, -1], "min": 0, "max": 3}],
 "followers": [{"node": "lever", "turn": [0, 0, 1], "at": [80, 0, 0],
                "samples": [[0, 0], [1, 40], [3, 60]]}],
 "frames": [[0, 0], [300, 3], [600, 0]]}
```

Give each follower a unique part name outside the moving group. Each sample
is [joint value, angle in degrees]. Put the values in increasing order,
include [0, 0] and cover the travel. Play, hand poses and clash checks
interpolate linearly between samples and hold the end angles beyond them.
Drag the key or use its slider to move both.

`prints` lists the files you print, and says what each is printed in:

```json
"prints": [
  {"name": "panel_right", "label": "Panel, right half", "file": "panel_right.3mf", "plate": "Panel",
   "filament": {"material": "PETG", "colour": "black"},
   "settings": {"enable_support": true, "support_type": "tree(auto)", "support_on_build_plate_only": true}},
  {"name": "knob", "file": "knob.3mf", "filament": {"material": "PETG", "colour": "red"}},
  {"name": "seam_test", "file": "seam_test.3mf", "test": true, "note": "Print before the halves"},
  {"name": "panel", "file": "panel.3mf", "plate": false, "note": "Too big for the bed: print the halves"}
]
```

`file` is in the same folder. Plynth reads each part's shape from it, or
from the STL of the same name beside it. The live plate preview can draw
a 3MF directly from the planner's mesh. For static hosting without the
Plynth server, write a companion STL for each 3MF.
A part keeps its file's orientation, its lowest
point on the bed. Every other key is optional:

| Key | What it does |
|---|---|
| `label` | Its name in the panel, if not its `name` tidied up |
| `filament` | What it prints in: `{"material", "colour"}`, a colour a name or `#rrggbb` (or both, as `"hex"`). Without a colour, the part's colour in `assembly.glb`. `{"agreed": false}` marks a part whose filament is still to be decided: the card says "Filament not agreed yet", and it is sliced as its plate's meanwhile. A two-colour part gives `filaments`, a list, one for each body in its 3MF in order |
| `settings` | Its own slicer settings, in Bambu Studio's names. Supports, brims and the like are set for that part alone; anything else, such as `layer_height`, is the whole plate's, so a part that needs it gets a plate of its own |
| `test` | A quick test print: it gets a plate of its own |
| `plate` | The plate it goes on, by name, or `false` for a file that is not printed |
| `grams`, `support` | Figures from the build, shown until Plynth has its own |
| `note` | A line for the card |

Where the prints name no plate, Plynth puts together those of the same
filament and plate settings and packs them onto as few plates as fit. A
plate holds more than one filament only when a part on it needs them, such
as a cap with an inlaid icon, and never just to save a plate. When a part
needs more filaments than the printer holds at once (`filament_slots` in
plynth.json), its plate says so, and says where to change filament by hand
if its filaments never share a layer: "change filament by hand: white PLA
at 2 mm". A plate the project fills with parts of different filaments is
flagged too.

Each plate says why it is a plate of its own, as `why_separate` in
`plynth plates --json`: its filament, its settings, the project's choice, a
test, or no room. Where its parts would have fitted on a plate above it,
`fits_on` names that plate, and the list shows the reason under the plate's
name.

`drawings` lists the drawing sheets your build writes, such as a part's
views with its dimensions, for the Drawings panel:

```json
"drawings": [
  {"file": "drawing_tab5.svg", "title": "M5Stack Tab5"},
  {"file": "sheets/lid.png"}
]
```

`file` is an SVG, PNG or JPEG in the same folder, or in a folder inside it.
`title` is its name in the panel, if not its file name tidied up ("Lid").
The sheets are numbered in the order listed, and `plynth drawings` and
`plynth shot --drawing` use the same numbers. An SVG needs its own width and
height, as build123d's `ExportSVG` writes them in millimetres: 100% in the
panel is that size. Plynth watches each sheet's file while the panel or the
sheet is open, so a build that only redraws a sheet need not touch
viewer.json; the new sheet shows where the person had zoomed to.

A plate in `plates` adds what the whole plate shares:

```json
"plates": [{"name": "Panel", "filament": {"material": "PETG", "colour": "black"}, "note": "The top"}]
```

A part on it whose own filament is not recorded prints in the plate's. A
plate can also place its parts itself, `"parts": [{"print": "panel_right",
"x": 98, "y": 128, "rot": 90}]`, in mm from the bed's front-left corner to
the part's centre, and degrees about Z; parts it lists without a place are
packed round them.

## plynth.json

The project's own settings, which no build writes: the printer and how it
prints. **More → Project settings** edits it, and so can the agent, directly or
with `plynth settings`. Plynth looks for it in the model's folder, then up
to three folders above it within the project, so one file can serve every
version of a project. Outside your home folder, it does not take one from a
folder that another user owns, such as `/tmp`.

```json
{
  "printer": "Bambu Lab X1 Carbon 0.4 nozzle",
  "process": "0.20mm Standard @BBL X1C",
  "plate_type": "Textured PEI Plate",
  "filaments": {"PETG": "Generic PETG"},
  "spacing": 6,
  "filament_slots": 4,
  "slicer": "BambuStudio"
}
```

| Key | What it does |
|---|---|
| `printer`, `process` | Bambu Studio's names for them, as in its menus. The printer gives the bed's size and the corner it keeps for calibration |
| `bed`, `exclude` | The bed's size in mm, and its no-go areas. Each wins over what the printer gives. An X1 Carbon, X1 or X1E also keeps the front 13 mm of its bed clear, for the lines it draws there before a print: see below |
| `plate_type` | The build plate Bambu Studio slices for |
| `filaments` | Name a Bambu Studio profile for each material or leave it blank for automatic selection. If a named profile is missing, Plynth reports its name and skips the affected plate. |
| `spacing` | The gap between parts on a plate, in mm |
| `filament_slots` | How many filaments the printer holds at once: 1 with no filament changer, 4 with one AMS, more with more. Without it, 4 for an X1 Carbon, X1 or X1E, which come with an AMS, and 1 for any other printer |
| `slicer` | As viewer.json's |
| `plates` | Plates, as in viewer.json, which win over the build's: where a plate's parts were moved by hand |

Plynth keeps parts apart on a plate, and behind the start lines, counting
their brims:

- A part with a brim round its outside (`brim_type` `outer_only`,
  `outer_and_inner` or `brim_ears`) takes `brim_width` more all round, plus
  `brim_object_gap`. Where the part and the process give none, 5 mm and 0.1 mm.
- `no_brim`, `inner_only` and a part on a raft take no more.
- An automatic brim (`auto_brim`, Bambu Studio's default) has no width until
  Bambu Studio slices, so Plynth estimates it by the same arithmetic: none
  for a squat part, up to 18 mm for a tall thin one. To fix a part's width,
  set its `brim_type` and `brim_width`.

A part you place yourself stays where you put it. If it or its brim is too
close to another, off the bed or in a no-go area, its plate says so.

With Bambu Studio installed, Plynth asks its command line, which opens no
window, for the settings and for each plate's time and filament, and keeps
each answer until the plate changes. It writes each plate's 3MF into
`plates/` beside the model, as a Bambu Studio project with those settings
in it.

`images` puts a picture on a part, such as the printed scale on a meter's
dial:

```json
"images": [
  {"part": "meter_dial", "file": "dial.png", "at": [-89, -14.7, 14.8],
   "normal": [0, 0.643, 0.766], "up": [0, -0.766, 0.643], "size": [29.9, 29.9], "glow": 0.35}
]
```

`file` is a PNG or JPEG in the same folder, or in a folder inside it. The
picture lies on a plane in the model's frame, as the motions' points do:
`at` is its middle, `normal` the way its face looks, `up` the way its top
points, and `size` its width and height in mm. Plynth projects it along the
normal onto every face of the part that looks the same way, within 60
degrees, so a side face keeps the part's own colour. The picture becomes the
part's own, so it stays on the part when it is exploded, played, posed or
dragged. Where the picture is transparent, and beyond its edges, the part's
own colour shows. `part` is a part's name in `assembly.glb`, or a group's, for
every part in it that has no picture of its own. `glow`, from 0 to 1, lights
the picture by itself, as a backlit dial is; without it the picture is lit
like the rest of the model. `up` need not be exactly square to `normal`.

Your build knows where each part is, so it is the one to state the plane:
work out the face's middle and its two directions in the part's own frame,
then put them through the same moves that place the part. `plynth shot`
says which pictures it could not put on, and why.

## surfaces.json

### From Build123D

Use the [Python helper](../python/plynth_surfaces.py) in the model's
existing Build123D environment. Add Plynth's `python/` folder to
`PYTHONPATH` so the build can import it. With a labelled assembly and a
`pathlib.Path` named `out`, write the model, then its measurements, then
the viewer options.

```python
import json
from build123d import export_gltf
from plynth_surfaces import write_surfaces

glb = out / "assembly.glb"
if not export_gltf(assembly, glb, binary=True):
    raise RuntimeError("GLB export failed")
options["surfaces"] = write_surfaces(assembly, glb)
(out / "viewer.json").write_text(json.dumps(options), encoding="utf8")
```

Here `options` is the build's dictionary of viewer settings. Use an empty
dictionary if there are no other settings. The helper expects unique leaf
names, millimetres and one indexed glTF primitive per CAD face, as exported
by Build123D 0.14.0. It checks the exported vertices against each supporting
surface and warns about mismatches. Run it again on every export. If the
build has no supported faces, omit the helper and the `surfaces` key.

### Writing the file directly

To measure the design's surfaces, write a JSON file beside `assembly.glb`
and put `"surfaces": "surfaces.json"` in `viewer.json`. Write `viewer.json`
last. Open the **folder** so that Plynth reads its settings.

```json
{
  "version": 1,
  "glb_sha256": "replace with the SHA-256 of assembly.glb as 64 lowercase hex digits",
  "parts": {
    "lid_pin": [
      {"start": 0, "count": 60, "type": "plane", "point": [0, 0, 8], "normal": [0, 0, 1]},
      {"start": 60, "count": 124, "type": "cylinder", "point": [0, 0, 0], "axis": [0, 0, 1], "radius": 3.5}
    ]
  }
}
```

Key each part by its unique GLB node name. Number its triangles from zero
in primitive order, following each primitive's index buffer when present.
Give each face its first triangle (`start`) and number of triangles (`count`).
List ranges in order, without overlap. Leave gaps for faces the build
cannot describe. Each face can include its CAD `area` in square millimetres.

Use millimetres, Z up, in the assembled model before `rotate_z`. Each
`point`, `normal` or `axis` has three coordinates. Directions must be nonzero.

| `type` | Fields |
|---|---|
| `plane` | `point` on the plane, `normal` |
| `cylinder` | `point` on the axis, `axis`, `radius` |
| `cone` | `point` at the apex, `axis`, `half_angle` in degrees between 0 and 90, exclusive |
| `sphere` | `point` at the centre, `radius` |
| `torus` | `point` at the centre, `axis`, `radius` of the centreline circle, `minor_radius` of the tube |

Measure follows each part as it moves. CAD distances use the supporting
planes, infinite axes and sphere centres. Angles run from 0 to 90 degrees.
Two parallel planes may be closer together than their finite faces.
The dashed line and mesh minimum still show the closest points on the
triangles. Unlisted faces keep their mesh measurements. A missing file or a
digest mismatch leaves the whole model on mesh measurements. A bad range
does the same for that part. The console gives the reason.

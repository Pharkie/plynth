# <img src="assets/wordmark.svg" alt="Plynth" width="300">

A local viewer for CAD assemblies in one web page. Point it at a folder with
an `assembly.glb` and it shows the parts as a tree you can hide, isolate,
section, measure and animate. When your script rebuilds the model, the page
reloads and keeps your view.

![The example model in the viewer](docs/screenshot.jpg)

It was built alongside [build123d](https://github.com/gumyr/build123d).
[OCP CAD Viewer](https://github.com/bernhard-42/vscode-ocp-cad-viewer) is the
established viewer for build123d and CadQuery; this one is a single page with
no build step that reads the files your script writes.

It has Autodesk Fusion's mouse (right-drag rotates, middle-drag pans, scroll
zooms to the cursor), a view cube, a tree with an eye on each part, section
with hatched caps, measuring of faces and edges, five visual styles, a render
mode with soft shadows, and a Play button for moving parts.

## Run it

You need Node 18 or later and a browser. The page loads three.js from
jsDelivr.

```sh
npx plynth ./out
```

Or clone it, put the command on your PATH and try the example:

```sh
git clone https://github.com/Pharkie/plynth.git
ln -s "$PWD/plynth/bin/plynth" ~/.local/bin/plynth   # any folder on your PATH
plynth plynth/example/out
```

`plynth` serves the page on http://localhost:8740 and opens it. If a viewer
there already serves that folder, it just opens the page; if something else
holds the port, it names a free one. More options:

```sh
plynth V1=out V2=out/v2       # several folders, with a menu to switch
PORT=8741 plynth out           # another port
plynth --no-open out           # serve without opening a browser
```

## assembly.glb

Export a labelled, nested compound from build123d:

```python
export_gltf(assembly, "out/assembly.glb", binary=True)
```

- Each `Compound(label=..., children=[...])` is a group in the tree.
- Names are unique, and a child's name starts with its parent's: `box`,
  `box_lid`, `box_lid_screws`. The tree drops the prefix, so the last shows
  as "Screws".
- Every part has a colour: `shape.color = Color(r, g, b, alpha)`. Alpha
  below 1 draws it translucent.
- Units are millimetres, Z up, as in build123d.

[`example/make_example.py`](example/make_example.py) is a short worked
example.

## viewer.json

Optional, in the same folder. Write it after `assembly.glb`, because the page
reloads when it changes; without one, the page watches `assembly.glb`.
Every key is optional.

| Key | Default | What it does |
|---|---|---|
| `title` | "Plynth" | The page's title |
| `labels` | none | `{"part_name": "Shown as"}` for the tree |
| `hidden` | none | Parts hidden when the page opens |
| `finishes` | plastic | `[["pattern", "finish"], ...]`: the first regular expression to match a part's name sets its finish |
| `frame` | all that shows | The part the standard views aim at |
| `rotate_z` | 0 | Degrees to turn the model about Z, to put its front at the viewer's Front (-Y) |
| `floor_z` | the model's bottom | Height of the grid in mm |
| `play_hint` | "Play the moving parts" | The Play button's tooltip |
| `storage_prefix` | "plynth" | Where the browser saves your light settings |
| `motions` | none | What Play moves |

The finishes are `plastic`, `metal`, `gold`, `glass`, `pcb`, `acrylic`,
`clear`, `fabric`, `wood` and `foam`.

A motion moves some parts together through joints and keyframes:

```json
{"label": "Lid", "nodes": ["box_lid", "knob"],
 "joints": [{"turn": [1, 0, 0], "at": [0, 30, 30]}],
 "frames": [[0, 0], [800, -70], [1600, -70], [2400, 0]]}
```

A joint is a slide, `{"slide": [x, y, z]}`, in mm, or a turn about an axis
through a point, `{"turn": [x, y, z], "at": [x, y, z]}`, in degrees. Each
frame is `[ms, one value per joint]`. Directions and points are in the
model's frame. Play runs the motions in turn, then puts everything back.

## Credits

The look and feel follow [supergeometry.app](https://supergeometry.app); none
of its code is used. Rendering is by [three.js](https://threejs.org). MIT
licence.

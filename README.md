<h1 align="center"><img src="https://cdn.jsdelivr.net/gh/Pharkie/plynth@v0.1.0/assets/wordmark.svg" alt="Plynth" width="320"></h1>

<p align="center">
  <a href="https://www.npmjs.com/package/plynth"><img src="https://img.shields.io/npm/v/plynth" alt="npm version"></a>
  <a href="https://github.com/Pharkie/plynth/releases"><img src="https://img.shields.io/github/v/release/Pharkie/plynth" alt="GitHub release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="Licence: MIT"></a>
</p>

Plynth is a 3D viewer for models built in code. Point it at the folder your
build writes and it shows the assembly in your browser, ready to turn,
section, measure and play.

![The example model in Plynth](docs/screenshot.jpg)

I stopped modelling parts by hand in CAD. An AI coding agent now models them
for me in [build123d](https://github.com/gumyr/build123d), from my caliper
readings, measurements and photos, and that works well. What I needed next
was a way to look at what it built: turn it over, hide parts, cut through it,
measure it, watch the moving parts move, and see it change every time the
agent rebuilds. Plynth is that viewer. It is built for working alongside an
agent, and offered as an alternative to the viewers compared below.

## Quick start

You need Node 18 or later and a browser.

```sh
npx plynth ./out
```

That serves the page on http://localhost:8740 and opens it. `./out` is any
folder holding an `assembly.glb`, the model, and optionally a `viewer.json`
for names, finishes and motions. Both files are described below.

### With an AI agent

The agent needs no plugin or API: its build script writes the two files and
Plynth watches them. Point the agent at this README, whose sections on
`assembly.glb` and `viewer.json` are written for it, and leave `plynth`
running. Each rebuild reloads the page and keeps the camera, the parts you
hid, the section and the style.

## Why Plynth

There are good viewers already. This is how they compare for one job: looking
at a model that code, often an agent's code, keeps rebuilding.

| | Good at | Less suited to this job because |
|---|---|---|
| Autodesk Fusion, including its free personal licence | Everything: editing, exact measuring, real rendering | It is a heavy app, and each rebuild means importing the STEP again |
| OCP CAD Viewer | The established build123d and CadQuery viewer, with exact measuring, explode, animation and a studio render | It runs in VS Code or as a Python server, and your script sends each model with `show()` |
| Yet Another CAD Viewer | Browser viewing with clipping, explode and measuring | Live updates need its Python server running with your script |
| Generic glTF viewers | A quick look at one file | You drop the file in again after every build, and most have no section, measure or motion |

Where Plynth fits:

- **One page and a small Node server.** No Python kernel, no VS Code.
- **It reads the files your build writes,** so an agent needs nothing but
  `export_gltf`.
- **It reloads after each build and keeps your view.**
- **Fusion's mouse and view cube,** so it handles like the CAD you know.
- **A tree grouped your way,** with your own names, finishes and moving parts
  set in a small JSON file.

OCP CAD Viewer's exact measuring and studio render are better than Plynth's
today.

## Features

- **Navigation.** Right-drag rotates, middle-drag pans, scroll zooms to the
  cursor. The view cube's faces, edges and corners aim the view. Top, Front,
  Right, Underside and Fit, with undo and redo of the view.
- **Browser tree.** The assembly as you nested it, an eye on every row, and
  Isolate. Click a part or its row to pick it.
- **Section.** Cut across any axis, drag the arrow or type the offset, flip
  the side kept. The cut faces are hatched.
- **Measure.** Pick a face or an edge for its area, length, radius, diameter
  or arc angle. Pick two for the minimum distance, the distance between
  centres, the offsets in x, y and z, and the angle between them.
- **Visual styles.** Shaded, with visible or hidden edges, wireframe and
  X-ray. The grid and origin axes switch on and off, and the grid sits at a
  floor height you choose.
- **Render.** Soft shadows and finished materials, which you assign by part
  name: metal, gold, glass, acrylic, clear plastic, circuit board, wood grain,
  woven fabric and foam.
- **Lights.** Key, fill, ambient and colour temperature, remembered by your
  browser.
- **Play.** Runs the motions in `viewer.json` in turn: parts slide and turn,
  eased between keyframes.
- **Versions.** Serve several folders at once and switch between them from a
  menu.
- **Follows the build.** Reloads when the model changes and keeps your view.
- **Light and dark** themes follow your system.

### What it is for

- Looking at an assembly while you, or an agent, keep changing the code.
- Checking fits, clearances and moving parts before you print.
- Showing a design to someone who has no CAD.

### What it is not

- An editor. It shows the model and never changes it.
- A file importer. It reads the glTF your build writes, not STEP, STL or 3MF.
- Exact. It measures the mesh, so curved faces are as accurate as the
  export's tessellation.
- Offline. It loads three.js from jsDelivr, so it needs a connection.
- Hosted. It runs on your own machine, on localhost.

### Planned

- Explode
- Exact measuring
- Studio lighting

## Running it

```sh
npx plynth V1=out V2=out/v2   # several folders, with a menu to switch
PORT=8741 npx plynth out      # another port (the default is 8740)
npx plynth --no-open out      # serve without opening a browser
```

If a viewer on that port already serves the folder, `plynth` just opens the
page. If something else holds the port, it names a free one.

To run it from a clone and try the example:

```sh
git clone https://github.com/Pharkie/plynth.git
ln -s "$PWD/plynth/bin/plynth" ~/.local/bin/plynth   # any folder on your PATH
plynth plynth/example/out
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

## Like this project?

If Plynth helps you, a GitHub star helps others find it, or you can buy me a
coffee:

<a href='https://ko-fi.com/X8X01NIXRB' target='_blank'><img height='36' style='border:0px;height:36px;' src='https://storage.ko-fi.com/cdn/kofi6.png?v=6' border='0' alt='Buy Me a Coffee at ko-fi.com' /></a>

## Made with AI

Plynth was written with Claude Code (Anthropic) under my direction, and I use
it on my own build123d projects. Check it for yourself before you rely on it.

## Licence

MIT. See [LICENSE](LICENSE).

## Credits

- Built alongside [build123d](https://github.com/gumyr/build123d), whose
  `export_gltf` writes the models Plynth shows.
- Drawn with [three.js](https://threejs.org).
- The look and feel follow [supergeometry.app](https://supergeometry.app).
  None of its code is used.
- The mouse and view cube follow Autodesk Fusion.

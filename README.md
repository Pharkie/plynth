<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/gh/Pharkie/plynth@v0.9.5/assets/logo/plynth-beside-dark.svg">
    <img src="https://cdn.jsdelivr.net/gh/Pharkie/plynth@v0.9.5/assets/logo/plynth-beside-light.svg" alt="Plynth" width="320">
  </picture>
</h1>

<p align="center"><strong>Say it. See it. Print it.</strong><br>A 3D model viewer for AI agents</p>

<p align="center">
  <a href="https://www.npmjs.com/package/plynth"><img src="https://img.shields.io/npm/v/plynth" alt="npm version"></a>
  <a href="https://github.com/Pharkie/plynth/releases"><img src="https://img.shields.io/github/v/release/Pharkie/plynth" alt="GitHub release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="Licence: MIT"></a>
</p>

Plynth is a free, open-source viewer for 3D models built from parameters and
code by AI agents: simple, quick and flexible. Chat on the left, model on the
right: you talk to your agent, and Plynth shows what it builds, beside the
conversation, live. Below, the agent is Claude in its desktop app.

![An AI agent's chat on the left, Plynth on the right: here Claude, in the Claude desktop app](docs/claude-sidebar.jpg)

I stopped modelling parts by hand in CAD. An AI coding agent now models them
for me in [build123d](https://github.com/gumyr/build123d), from my caliper
readings, measurements and photos, and that works well. What I needed next
was a way to look at what it built: turn it over, hide parts, cut through it,
measure it, watch the moving parts move, and see it change every time the
agent rebuilds. Plynth is that viewer. It is built for working alongside an
agent, and offered as an alternative to the viewers compared below.

## Talk it into shape

This is the point of Plynth. The chat is whatever agent app you already use,
with everything it already does. Plynth sits beside it and shows the model.
You ask for a change, or drop in a photo and a caliper reading, the agent
edits the build script and rebuilds, and the model reloads next to the
conversation.

Plynth does not wrap your agent in a chat window of its own. You keep the app
you already use, and Plynth adds only the viewer.

**With Claude**, the way I use it: the chat is the Claude desktop app, with
files and photos, voice dictation, connectors, skills and its own tools, and
Plynth sits in the app's browser pane beside it. Open the Code tab and ask
Claude to run `npx plynth ./out` and open http://localhost:8740 in its browser
pane. Any other agent works the same way: run `npx plynth ./out` and keep the
page open beside its chat, in any browser.

The page is meant to be seen in the agent's own browser pane, beside the
chat, not in a separate browser window. So when an agent runs `plynth`, it
opens no window: it prints the address, and the agent opens that in its pane.
It knows an agent runs it from the environment: `CLAUDECODE=1`, which Claude
Code sets, or `GEMINI_CLI=1`, which Gemini CLI sets. `--open` opens the system
browser anyway.

![The example model in Plynth](docs/screenshot.jpg)

## From the model to what you print

A project of twenty print files rarely needs twenty prints. Press **Plates**
and the assembly gives way to the plates you will actually print: the parts
grouped onto the fewest beds of your printer, kept apart only where they
must be. Parts in different filaments go on different plates, since every
filament change costs purge and time, and a test print gets a plate of its
own, so it stays quick. The plates are numbered, so "plate 2" means the
same plate to you, the page and your agent, and the toolbar button says
how many there are. Each plate in the list shows its filament's colour,
and a plate that would have fitted beside another says why it did not:
"Own plate: blue PETG". Print tests and the files on no plate are in
sections of their own, closed until you open them. Pick a plate in the list
at the top left and it sits on your printer's bed in the middle, every part
laid the way it prints.

Your agent decides the grouping, because it knows the project: which parts
are black, which need support, which is only a test. It says so in the files
the build writes, and Plynth lays each plate out and shows it. Where the
project says nothing, Plynth groups the parts itself, and a part with no
filament colour prints in the colour the model shows it in. At the top of
the list, the totals for every plate: how long, how many grams and how
much of a spool, with the print tests counted apart.

At the bottom right, a card gives the plate's print time, its filament in
grams, metres and share of a 1 kg spool, the filament it is meant for, and
any special slicer settings, such as supports on one part only, each group
saying where it came from. Click a part on the plate, or its row in the
list, for that part's own figures. The time and filament appear at once, as
a rough figure from the mesh, and with Bambu Studio installed Plynth slices
each plate in the background, out of sight, and the card swaps to Bambu
Studio's own figures when they arrive. The rough figures are scaled to what
Bambu Studio has said about your project before, so they get closer the
more you print.

If you keep a filament library (below), the card also says whether you
have the plate's filament: "In stock: 2 reels", "Not in stock", or "No
match" with the closest reel you own when only a near colour is there.

When the plate looks right, the green **Open in Bambu Studio** opens it
there with its parts in place and its printer, process, filament and support
settings already set. The cog by the view cube sets the printer and its bed
for the project; the agent can set the same things.

## Quick start

You need Node 18 or later and a browser.

```sh
npx plynth ./out
```

That serves the page on http://localhost:8740 and opens it, or, when an
agent runs it, prints the address for the agent's browser pane. `./out` is any
folder holding an `assembly.glb`, the model, and optionally a `viewer.json`
for names, finishes and motions. Both files are described below.

### With an AI agent

The agent needs no plugin or API: its build script writes the two files and
Plynth watches them. Point the agent at this README, whose sections on
`assembly.glb` and `viewer.json` are written for it, and leave `plynth`
running. Each rebuild reloads the page and keeps the camera, the parts you
hid, the section and the style.

The agent can look at its own work too. After each rebuild it can run
`plynth shot`, which draws the model to a PNG with nobody at the screen, and
then open the picture:

```sh
npx plynth shot ./out                            # writes plynth-iso.png here
npx plynth shot ./out --view top --out top.png
npx plynth shot ./out --explode --size 1200x800
npx plynth shot ./out --isolate knob --view front --ortho
npx plynth shot ./out --section z=20
npx plynth shot ./out --section face:knob=-2
npx plynth shot ./out --hide box_lid --style xray
npx plynth shot ./out --spread 2 --levels 2
npx plynth shot ./out --motion Lid --at 50%
npx plynth shot ./out --plate Panel
```

`--view` is iso, front, back, left, right, top or underside. `--explode`
spreads every level of the tree and `--explode=2` two of them. `--isolate`
shows one part or group, by its name in `assembly.glb` or its label.
`--ortho` draws without perspective. `--section x=10` cuts the model at
x = 10 mm and keeps what is below that, and `y=` and `z=` work the same
way. `--section face:knob` cuts at that part's largest flat face, keeping
the part, and `face:knob=-2` cuts 2 mm into it. With a section and no
`--view`, the picture looks straight at the cut. `--hide` hides parts or
groups, and `--show` brings back ones viewer.json hides. `--style` is
shaded, edges, hidden, xray or wireframe, as in Display. `--spread` and
`--levels` set Explode's two sliders. `--motion Lid --at 50%` poses one of
Play's motions, by its label, at a moment in ms, in seconds or as a share
of it. `--plate` draws one of the print plates on its bed. The picture fits
whatever shows.

The agent cannot watch the parts move, so `--frames` lays the moments out
for it to read. `--frames 9 --explode`, or `--frames 9 --motion Lid`, draws
nine moments of the transition in a grid on one PNG, each named by where it
is, with the camera held still so the movement shows. Add `--mp4` for a film
of it to watch yourself; it needs ffmpeg.

```sh
npx plynth shot ./out --explode --frames 9
npx plynth shot ./out --motion Lid --frames 9 --mp4
```

`plynth clashes` gives the agent the Clashes panel's list, from the same
check: each pair of parts that overlap, whether it is to check or expected,
how deep and where. `--json` gives it to a script, and `--hide`, `--show`
and `--isolate` choose the parts as they do for `shot`.

```sh
npx plynth clashes ./out --json
```

`plynth shot` and `plynth clashes` draw with Chrome, Chromium, Edge or
Brave, whichever the machine has, run headless; set `PLYNTH_BROWSER` to its
path if it is somewhere unusual.

The agent sees the plates as the panel shows them, with each one's time,
filament and settings, and can open one in your slicer as the button does:

```sh
npx plynth plates ./out              # --json for a script, --reslice to ask Bambu Studio again
npx plynth open ./out "Panel"
npx plynth settings ./out printer="Bambu Lab X1 Carbon 0.4 nozzle"
```

To show the agent a place on the model, click it, press C and paste.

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
- **Familiar CAD mouse controls and a view cube:** right-drag to orbit, middle-drag to pan, scroll to zoom, so it handles like the CAD you know.
- **A tree grouped your way,** with your own names, finishes and moving parts
  set in a small JSON file.
- **From the model to what you print:** the fewest plates for the project,
  each with its time, filament and settings, and one click to open it in
  Bambu Studio ready to print.
- **It works offline.** Everything the page needs comes in the package.

OCP CAD Viewer's studio render is better than Plynth's today.

## Features

- **Free and open source.** MIT licence, no account, no cloud, no telemetry.
  It runs on your own machine and works offline.
- **Simple and quick.** One page and a small Node launcher with no
  dependencies. `npx plynth ./out` and it is running.
- **Navigation.** Right-drag rotates, middle-drag pans, scroll zooms to the
  cursor. The view cube's faces, edges and corners aim the view, and a click
  on the face you are already looking at turns the model over, so Top and
  Top again is the underside. Home is by the cube, Fit is in the toolbar,
  and undo and redo of the view are under the cube. Orthographic, in Display
  or O, draws without perspective, so sizes read true across the view, and
  keeps the framing when you switch.
- **Panels that keep clear of each other,** even in a narrow pane beside
  the chat. The Browser, or Plates, sits top left with Clashes under it;
  help, the project settings and the picked part's readout sit under the
  view cube, and in Plates the plate card sits at the bottom right; the section
  and explode bars sit above the toolbar. Panels that share a side share
  its height, each scrolling inside itself. Every panel has a × to close
  it, and Esc closes the one opened last. The Browser folds to its title,
  and the Display menu opens over the panels and closes when you click
  anywhere else.
- **Browser tree.** The assembly as you nested it, an eye on every row, and
  Isolate. Click a part or its row to pick it and see its size, surface area
  and volume.
- **Section.** Cut across any axis, or press Face and click a face of the
  model, such as a tilted screen: the plane takes that face's angle and
  starts at the face. On a curved face it touches where you click. The
  section bar names the face, such as "Face: Tab5 › Glass"; Pick another,
  or Face again, chooses a different one. Section brings back the last
  plane you set up. Drag the
  arrow or type the offset to move the plane, and flip the side kept. The
  arrow is red, green or blue for the X, Y or Z axis, as on the view cube,
  and violet at any other angle. The plane shows as a faint
  sheet, like perspex pushed through the model and a little larger than it,
  so you can see where it is even where it cuts nothing. The cut faces are
  hatched.
- **Explode.** Moves the parts out from the centre and back, with one slider
  for how far and another for how many tree levels open up, from 1 to All:
  1 moves the top-level parts as units, All moves every part and splits a
  body that holds separate solids, such as a set of screws. Hidden parts stay hidden, and
  Section and Measure work on the exploded parts. The view keeps what you were
  looking at in sight: it centres on the parts as they spread and fits them as
  closely as the panels allow, comes back in as a lower level or a smaller
  spread needs less room, and on closing returns to exactly your own view.
  Once you orbit, pan or zoom, the view is yours until the parts are together
  again. A new level moves each part straight from where it is to its new place.
- **Measure.** Pick a face, an edge or a vertex for its area, length, radius,
  diameter, arc angle or position. Pick two for the exact minimum distance
  between them, the distance between centres, the offsets in x, y and z, and
  the angle between them.
- **Clashes.** Finds pairs of parts whose solids overlap by more than
  0.05 mm, from intersecting triangles or one part inside another, and says
  how deep. Parts that only touch do not count. Both parts of each pair are
  tinted; click a pair to show only those two. A warning line above the
  toolbar says how many are left to check; click it, or Clashes in Display,
  to show or hide the list. Pairs that viewer.json's `clash_ok` allows, and pairs
  you mark as expected, stay in the list, greyed, and are not counted.
  Marking a pair is remembered by your browser and copies the line to add
  to `clash_ok`, since viewer.json is your build's to write. The agent gets the
  same list from `plynth clashes`.
- **Point at a spot.** Click a face, an edge or a corner, then press C or
  Copy reference, for one line to paste into the agent's prompt: the part,
  what you picked and where, in the model's own millimetres. For example
  `Panel › top face (+Z) at x 112.0, y 116.0, z 0.0`.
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
- **Plates.** The print files grouped onto the fewest plates of your
  printer's bed, by filament, settings and whether a part is only a test,
  each laid out as it prints. A card gives each plate's and each part's
  time, grams, metres and spool share, its filament and its special slicer
  settings: a rough figure at once, then Bambu Studio's own, sliced in the
  background. A green button opens the plate in Bambu Studio with all of
  that already set.
- **Filament library.** The reels you own, kept in one file for every
  project, with each reel's colour, brand, price, link, date bought and how
  much is left. The spool button by the view cube opens it beside the
  plates, and each plate's card says whether its filament is in stock.
- **Versions.** Serve several folders at once and switch between them from a
  menu.
- **Pictures.** Save the view as a PNG with the camera button by the view
  cube, named after the model and the time. `plynth shot` draws one from the command line, so
  an agent can check its own work, and a grid of moments to see the parts
  move.
- **Follows the build.** Reloads when the model changes and keeps your view.
- **Shows what changed.** After a rebuild, the parts whose shape or place
  changed, and any new ones, glow for a few seconds, and a note names them
  and any that went.
- **Light and dark** themes follow your system, or pick one in Display.

### What it is for

- Looking at an assembly while you, or an agent, keep changing the code.
- Checking fits, clearances and moving parts before you print.
- Showing a design to someone who has no CAD.

### What it is not

- An editor. It never changes your model. The only files it writes are its
  own: the project settings in `plynth.json`, each plate's 3MF in a
  `plates` folder beside the model, and your filament library.
- A file importer. It reads the glTF your build writes, and the STLs of the
  print files it lists, not STEP or 3MF.
- A slicer. It lays out the plates and asks Bambu Studio how long they take;
  the slicing is Bambu Studio's.
- Exact on curves. It measures the mesh exactly, so a curved face is as
  accurate as the export's tessellation.
- Hosted. It runs on your own machine, on localhost.

### Planned

- Studio lighting

## Running it

```sh
npx plynth V1=out V2=out/v2   # several folders, with a menu to switch
PORT=8741 npx plynth out      # another port (the default is 8740)
npx plynth --no-open out      # serve without opening a browser
npx plynth --open out         # open the browser, even when an agent runs it
npx plynth --slicer BambuStudio out   # the app Open in slicer uses
```

If a viewer on that port already serves the folder, `plynth` just opens the
page. If something else holds the port, it names a free one.

To run it from a clone and try the example:

```sh
git clone https://github.com/Pharkie/plynth.git
ln -s "$PWD/plynth/bin/plynth" ~/.local/bin/plynth   # any folder on your PATH
plynth plynth/example/out
```

### Changing how the page looks

[docs/design-system.md](docs/design-system.md) holds the page's rules: what
each colour means, the type sizes, the buttons, where panels go, the icons
and the motion. Follow it, and add a rule there when a change needs one.
Before a release, run the checks:

```sh
node scripts/check-design.mjs
node scripts/check-plates.mjs
node scripts/check-filaments.mjs
```

The first fails on a colour that is not one of the page's tokens, text under
11 px, and a panel with no way to close it. The second checks the plates:
nothing overlapping or off the bed, a test alone, one filament a plate
unless a part needs more, a plate's 3MF carrying each part's own settings,
and, where Bambu Studio is installed, Bambu Studio reading them. The third
checks the filament library on a made-up one: importing orders once each,
edits that never overwrite someone else's, and stock that is never a
guess.

### Updating three.js

The page uses three.js 0.160.0, kept in `viewer/vendor/three` with only the
files it imports. To change version, copy the same files from the new
version's npm package, then change the version in the comment above the
page's import map and in `THIRD_PARTY_NOTICES.md`:

```sh
V=0.160.0; T=viewer/vendor/three
npm pack three@$V && tar xzf three-$V.tgz
cp package/build/three.module.min.js package/LICENSE $T/
for f in controls/OrbitControls loaders/GLTFLoader loaders/STLLoader environments/RoomEnvironment \
         utils/BufferGeometryUtils lines/Line2 lines/LineSegments2 \
         lines/LineMaterial lines/LineGeometry lines/LineSegmentsGeometry; do
  cp package/examples/jsm/$f.js $T/addons/$f.js
done
rm -r package three-$V.tgz
```

Newer versions split the build in two: if `three.module.min.js` imports
`three.core.min.js`, copy that as well. Then check the page with the network
off.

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
| `title` | none | The model's name: the tab reads "Plynth · your title" |
| `labels` | none | `{"part_name": "Shown as"}` for the tree |
| `hidden` | none | Parts hidden when the page opens |
| `finishes` | plastic | `[["pattern", "finish"], ...]`: the first regular expression to match a part's name sets its finish |
| `frame` | all that shows | The part the standard views aim at |
| `rotate_z` | 0 | Degrees to turn the model about Z, to put its front at the viewer's Front (-Y) |
| `floor_z` | the model's bottom | Height of the grid in mm |
| `play_hint` | "Play the moving parts" | The Play button's tooltip |
| `storage_prefix` | "plynth" | Where the browser saves your light settings and the clashes you mark as expected |
| `slicer` | your computer's app for the file | The app Plates' Open button opens a plate in: on a Mac its name in Applications, such as `"BambuStudio"`; elsewhere a command or a program's path. plynth.json's `slicer`, and `--slicer`, override it |
| `motions` | none | What Play moves |
| `prints` | none | The print files, for the Plates panel: see below |
| `plates` | none | The plates the project chooses, by name: see below |
| `clash_ok` | none | `[["pattern", "pattern"], ...]`: pairs of parts allowed to overlap, such as a bought part drawn in pieces; Clashes lists them as expected and does not count them |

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
from the STL of the same name beside it, and draws it from the STL, so
write one with each 3MF. A part keeps its file's orientation, its lowest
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
prints. The cog by the view cube edits it, and so can the agent, directly or
with `plynth settings`. Plynth looks for it in the model's folder, then up
to three folders above it within the project, so one file can serve every
version of a project.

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
| `bed`, `exclude` | The bed's size in mm, and its no-go areas, when no Bambu Studio printer gives them |
| `plate_type` | The build plate Bambu Studio slices for |
| `filaments` | The Bambu Studio filament profile for each material; without one, a generic one |
| `spacing` | The gap between parts on a plate, in mm |
| `filament_slots` | How many filaments the printer holds at once: 1 with no filament changer, 4 with one AMS, more with more. Without it, 4 for an X1 Carbon, X1 or X1E, which come with an AMS, and 1 for any other printer |
| `slicer` | As viewer.json's |
| `plates` | Plates, as in viewer.json, which win over the build's: where a plate's parts were moved by hand |

With Bambu Studio installed, Plynth asks its command line, which opens no
window, for the settings and for each plate's time and filament, and keeps
each answer until the plate changes. It writes each plate's 3MF into
`plates/` beside the model, as a Bambu Studio project with those settings
in it.

## Filament library

The reels of filament you own, in one file that every project reads:
`~/.config/plynth/filaments.json` (under `XDG_CONFIG_HOME` if you set it,
`%APPDATA%\plynth` on Windows, or wherever `PLYNTH_FILAMENTS` points). The
spool button by the view cube opens the Filaments panel, which lists the
reels by material and edits them: how much is left, the details of each,
adding a reel and removing one. Each plate's card says whether its filament
is in the library. Your agent can read and edit the same file, directly or
with `plynth filaments`:

```sh
plynth filaments                          # the reels, by material
plynth filaments --json                   # the same, for a script
plynth filaments set ID left=40           # change a reel
plynth filaments add material=PETG colour=Black hex=#1A1A1A
plynth filaments remove ID
plynth filaments --import ORDERS.json     # add the reels a list of orders brought
```

The file is a list of reels. Every field is optional, and Plynth keeps any
it does not know:

```json
{
  "reels": [
    {"id": "r1a2b3c4d", "material": "PETG", "colour": "Black", "hex": "#1A1A1A",
     "brand": "Acme", "product": "Matte PETG", "price": 11.89, "currency": "GBP",
     "link": "https://example.com/black-petg", "bought": "2026-11-27",
     "left": 60, "weight": 1000, "notes": "Opened for the panel"}
  ]
}
```

| Field | What it is |
|---|---|
| `id` | Plynth gives each reel one when it first writes the file |
| `material` | PLA, PETG and so on. PLA+ counts as PLA when matching a plate |
| `colour` | The colour's name, as on the reel |
| `hex` | Its colour as `#rrggbb`, or a list of them for a reel of more than one colour |
| `pattern` | With a list of colours: `"bands"` for colours side by side, such as a tri-colour silk, or `"gradient"` for one that fades along the reel |
| `brand`, `product` | Who made it and what they call it |
| `price`, `currency` | What it cost, and `GBP`, `EUR`, `USD` and so on |
| `link` | Where to buy it again |
| `bought` | The date, as `2026-11-27` |
| `left` | How much is left, 0 to 100 per cent, or `null` when not known |
| `weight` | Grams of filament on it when new; 1000 if not given |
| `notes`, `source` | Anything else, and where the entry came from |

A plate's filament is in stock when a reel has the same material and either
the same colour name or a shade within 5 in CIELAB, which is about twice
the smallest difference the eye can see. A reel that is used up (`left`
0) does not count. A reel of several colours matches only by its name.
Anything less certain is "No match", with the closest reel named, so the
card never claims stock it cannot be sure of.

`--import` takes a list of orders, `{"orders": [...]}` or a plain list,
each with `bought`, `link`, `price`, `currency`, `brand`, `product`,
`material`, `colour` and `qty`. It adds one reel for each reel bought, with
how much is left unknown, and never adds the same one twice, even after
you remove it: each is known by its link, date and place in the order. A
pack of two colours, "Luminous blue/green (2 kg)", becomes two 1 kg reels
at half the price each. A reel of several colours, "Red, blue and green
(tri-colour silk)", stays one reel, its swatch in three bands, and "grey
to white (gradient)" is one reel whose swatch fades. A colour name with no
colour word Plynth knows gets no `hex`, and its swatch is hatched until you
give one.

## Like this project?

If Plynth helps you, a GitHub star helps others find it, or you can buy me a
coffee:

<a href='https://ko-fi.com/X8X01NIXRB' target='_blank'><img height='36' style='border:0px;height:36px;' src='https://storage.ko-fi.com/cdn/kofi6.png?v=6' border='0' alt='Buy Me a Coffee at ko-fi.com' /></a>

## Made with AI

Plynth was written with Claude Code (Anthropic) under my direction, and I use
it on my own build123d projects. Check it for yourself before you rely on it.

## Licence

MIT. See [LICENSE](LICENSE), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
for the code Plynth includes from others.

## Credits

- Built alongside [build123d](https://github.com/gumyr/build123d), whose
  `export_gltf` writes the models Plynth shows.
- Drawn with [three.js](https://threejs.org), which ships with it.
- The exact minimum distance is adapted from
  [three-cad-viewer](https://github.com/bernhard-42/three-cad-viewer) by
  Bernhard Walter, the viewer inside OCP CAD Viewer.
- The look and feel follow [supergeometry.app](https://supergeometry.app).
  None of its code is used.

Autodesk and Fusion are trademarks of Autodesk, Inc. Plynth is not affiliated
with or endorsed by Autodesk.

# Working on Plynth

Running Plynth from a clone, changing how the page looks, and updating
three.js. Before naming or showing Plynth anywhere, read [brand.md](brand.md):
the logo, the colours, the type and the three lines.

## Running it from a clone

To run it from a clone and try the example:

```sh
git clone https://github.com/Pharkie/plynth.git
ln -s "$PWD/plynth/bin/plynth" ~/.local/bin/plynth   # any folder on your PATH
plynth plynth/example/out
```

For a new model, follow [Building a model one part at a time](build123d.md).
The small example demonstrates the viewer file format.

## Checking the optional Build123D helper

Use Python 3.14 with the example's pinned Build123D. The surface check
exports temporary test parts, including a pin in a rotated group. It also
checks that the helper rejects a mismatched cylinder.

```sh
uv run --python 3.14 --with-requirements example/requirements.txt python scripts/check-surfaces.py
```

## Changing how the page looks

[design-system.md](design-system.md) holds the page's rules: what
each colour means, the type sizes, the buttons, where panels go, the icons
and the motion. Follow it, and add a rule there when a change needs one.
Before a release, run these checks:

```sh
node scripts/check-cli.mjs
node scripts/check-inputs.mjs
node scripts/check-defaults.mjs
node scripts/check-drop.mjs
node scripts/check-mesh-input.mjs
node scripts/check-cad.mjs
node scripts/check-bridge.mjs --viewer
node scripts/check-photos.mjs
node scripts/check-photo-session.mjs
node scripts/check-design.mjs
node scripts/check-drawings.mjs
node scripts/check-plates.mjs
node scripts/check-profile-includes.mjs
node scripts/check-print-job.mjs
python3.14 -B scripts/check-inspection.py
python3.14 -B scripts/check-still.py
uv run --python 3.14 --with paho-mqtt==2.1.0 --with cryptography==51.0.1 python -B scripts/check-x1.py
node scripts/check-printer-panel.mjs
python3.14 -B scripts/check-monitor.py
uv run --python 3.14 --with paho-mqtt==2.1.0 --with cryptography==51.0.1 python -B scripts/check-camera.py
node scripts/check-filaments.mjs
node scripts/check-roots.mjs
node scripts/check-surfaces.mjs
node scripts/check-clashes.mjs
node scripts/check-motions.mjs
node scripts/check-joints.mjs
node scripts/check-images.mjs
node scripts/check-isolate.mjs
node scripts/check-home.mjs
node scripts/check-motion-bar.mjs
node scripts/check-picture.mjs
node scripts/check-movie.mjs
node scripts/check-share.mjs
node scripts/check-studio.mjs
node scripts/check-shot.mjs
node scripts/check-screenshots.mjs
node scripts/check-syntax.mjs
```

The picture check reads back the camera and CLI PNGs to verify their size
and transparency, and enters and exits presentation mode.
The movie check switches individual lights, combines the three model animations,
cancels a capture and decodes an MP4. It needs Chromium with H.264 encoding.
The share check opens exported HTML directly in an offline Chromium session,
checks for external requests and verifies that project settings stay out.
The inputs and mesh checks need Node 22 and Chromium. They cover named
files, glTF resources, reloads, STL folders, OBJ groups and 3MF placement.
The bridge check simulates SolidCraft on loopback. `--viewer` also verifies
a live change through the CLI and the page. The CAD check uses stand-ins.
For real conversions, put Dutchman and solidcraft-cli on PATH or set
`DUTCHMAN_CLI` and `SOLIDCRAFT_CLI`, then run `node scripts/check-cad.mjs --real`.

`check-cli` runs `plynth` with no folder, where there is a model, where only
`./out` has one, and where neither has, and checks which folder it serves and
that with nothing to show it stops with one line saying so. `check-design`
fails on a colour that is not one of the page's tokens, text under 11 px, and
a panel with no way to close it. `check-plates` checks the plates:
nothing overlapping or off the bed, a test alone, one filament a plate
unless a part needs more, a plate's 3MF carrying each part's own settings,
and, where Bambu Studio is installed, Bambu Studio reading them.
`check-filaments` checks the filament library on a made-up one: importing orders once each,
edits that never overwrite someone else's, and stock that is never a
guess.
The roots check loads standalone meshes and assemblies with and without a
wrapper, checking the part tree, console and a clash. It needs Node 22 and a browser.
The clashes check uses boxes to test depths in millimetres, flush inserts,
coincident solids, partial overlaps and faces that only touch. It needs a browser.
The motions check builds a made-up model, an arm that turns into a post, a
slider that slides into a wall, and a pair that clash_ok allows, and checks
that clashes through a motion finds each contact within a step of where plain
geometry puts it, leaves the allowed and the already-overlapping pairs to
their own lists, and leaves the parts where they were. It needs a browser.
The joints check builds a door, keys, a knob and a flap whose limits go
further than Play takes them, and checks that each joint is swept to both
limits and no further, each contact within a step of plain geometry and
named by its joint, that `plynth clashes` lists the limits, and that `--pose`
poses a joint, clashes where it should and refuses a value past a limit, in
`clashes` and in `shot`. It needs a browser too.
The images check refuses pictures with no plane or from outside the folder,
works out where a point lands on a picture and which faces take it, then
draws a made-up plaque with a picture of three colours and a clear quarter,
and checks from the Front that each colour is where the picture puts it (never
mirrored or upside down), that the part's colour shows through the clear
quarter, that a side face takes none of it, that the picture rises with the
plaque when posed and stays on it exploded, that glow brightens it, and that
`plynth shot` names each picture it could not put on. It needs a browser for
the last part.
The isolate check drives the page itself, clicking as a person would, on a
made-up pod with a part either side, and checks that Isolate works in either
order: a part picked first is isolated at once, and pressed with nothing
picked it waits for a pick. Then that turning Isolate off lets go of the pick
however it ends (its button, an eye in the Browser, undo, a clash pair let
go), so the next press waits again; that Esc and opening a print stop it
waiting; and that the console stays clean. It needs a browser, and Node 22.
The motion bar check drives the page the same way, on a made-up arm that
turns, a slider that slides and a post that does neither, with a dial, a lid
and a carriage whose joints carry labels. It checks that the bar's pause
leaves the parts where Play had them with the sliders live,
that play goes on from there, or from the start once a slider has moved,
and that a run's end puts them back; that a moving part's details have a
button per motion, which opens the bar stopped, and that picking a moving
part with the bar open shows its motion; that the hover tag says "Drag to
turn" or "Drag to slide" over a moving part with a grab pointer, a joint's
word coming from its label when that is one word ("Drag to turn or press")
and from its kind when it is not, each word once; and that it says nothing
over the post or in Measure, an Isolate waiting for its pick or
Explode; and that the details' × keeps them closed for later picks and
through a reload, until Inspect shows them again. Given a folder,
`node scripts/check-motion-bar.mjs out/mb`, it keeps the model and a picture
of each step there to look at, as the isolate check does. It needs a
browser, and Node 22.
The shot check reads off `plynth shot`'s pictures, on a made-up block with a
blue tower on it and three prints, that each thing a person sets on the
screen comes out in the picture: the light theme on a machine set to dark,
and `--theme dark` on one set to light (the browser's own flag plays the
machine's setting); the ground grid and the origin axes, and each gone with
`--no-grid` or `--no-axes` and the other kept; `--render`'s shadow on the
ground and no edge lines; `--section` looking straight at the cut with the
side below it kept, and `--flip` keeping the other side, the tower's; and
`--plate` by number, as a print test, or by a print's name or label, picking
just that print. It needs a browser, and given a folder it keeps the model
and the pictures there to look at.
`check-screenshots` checks the list of the docs' pictures, and warns about
the ones that may be out of date: see [Releasing](#releasing).
The last parses every script in the page, the viewer and the server, so a
slip that would stop the page at "Loading the model" fails here first. Then
load the page in a browser and read its console.

`check-drawings` checks the sheets viewer.json may list and how they are
numbered, `plynth drawings`, and, where a browser is installed, that
`plynth shot --drawing` draws the sheet itself, on the light theme's stage
or with `--theme dark` the dark one's.

## Releasing

1. Run the checks above, then load the page in a browser and read its
   console.
2. Make the docs' pictures again, and look at each one:

   ```sh
   node scripts/docs-shots.mjs
   ```

   It draws each screenshot from its model in a headless browser and lists
   what it made. Open every one and check it shows what
   [screenshots.json](screenshots.json) says it must, then commit them. The
   README's main picture is drawn on the sofa console's model; on a machine
   without it, the script says so and leaves that picture as it is.
3. Put the release on GitHub. Publish to npm only at a major release.

[screenshots.json](screenshots.json) lists every picture the README and the
docs show: the file, the docs that show it, what it must show, how it is
made, and the files whose change makes it stale. A picture added to a doc
goes in the list, with a recipe in `scripts/docs-shots.mjs` or the command
that makes it. `check-screenshots` fails when a doc shows a picture the list
does not have, or the list has one no doc shows. It warns when a picture's
stale files, the page's code for a screenshot, have changed in a commit since
the picture's own last commit: the cheapest honest sign that it may show a
page that has moved on.

## Updating three.js

The page uses three.js 0.160.0, kept in `viewer/vendor/three` with only the
files it imports. To change version, copy the same files from the new
version's npm package, then change the version in the comment above the
page's import map and in `THIRD_PARTY_NOTICES.md`:

```sh
V=0.160.0; T=viewer/vendor/three
npm pack three@$V && tar xzf three-$V.tgz
cp package/build/three.module.min.js package/LICENSE $T/
for f in controls/OrbitControls loaders/GLTFLoader loaders/STLLoader loaders/OBJLoader libs/fflate.module environments/RoomEnvironment \
         utils/BufferGeometryUtils lines/Line2 lines/LineSegments2 \
         lines/LineMaterial lines/LineGeometry lines/LineSegmentsGeometry; do
  cp package/examples/jsm/$f.js $T/addons/$f.js
done
rm -r package three-$V.tgz
```

Newer versions split the build in two: if `three.module.min.js` imports
`three.core.min.js`, copy that as well. Then check the page with the network
off.

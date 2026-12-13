# Features

What Plynth does, one feature at a time, and its limits.

![Plynth on the example model: the lid lifted in the motion bar, the screws picked, and Studio Render on](screenshot.jpg)

## What it does

### Free and open source

MIT licence, no account, no cloud, no telemetry. It runs on your own machine
and works offline.

### Simple and quick

One page and a small Node launcher with no dependencies. `npx plynth`
and it is running.

### Drop a model

Drop a GLB, glTF, 3MF or OBJ file, or one or more STLs, onto the live viewer.
For glTF, drop any neighbouring buffers and images with it. If they live in
subfolders, open the model with the CLI or export a self-contained GLB.
The files stay in the page. The preview is a snapshot. Drop the file again
to refresh it, or choose **Back to model** to return to your original view.
If a file cannot open, the previous view stays available.

Use `plynth FILE` in a terminal for [CAD conversion](command-line.md#cad-files-and-live-designs).
Offline HTML copies show just the model they contain.

### Navigation

Right-drag rotates, middle-drag pans, scroll zooms to the cursor. The view
cube's faces, edges and corners aim the view, and a click on the face you are
already looking at turns the model over, so Top and Top again is the
underside. Fit sits below the cube alongside Display, Capture, Inspect and More.
More names the change you can undo or redo, such as a camera move or a
visibility change. Orthographic, in Display → Camera or O, draws without
perspective, so sizes read true across the view, and keeps the framing when
you switch.

Click Home or press H to return to the opening view. Hold Home until
“Home saved for this model” to make the current camera, including pan,
zoom and projection, your opening view in this browser. Display → Camera
has **Set Home to this view** and **Restore model home**. The latter goes
back to the [build's camera](file-formats.md#viewerjson) or the usual
isometric view.

### Panels

Panels keep clear of each other, even in a narrow pane beside the chat. The
Browser, or Plates, sits top left with Clashes and Drawings under it; help,
the project settings and the picked part's readout sit under the view cube,
and in Plates the plate card sits at the bottom right; the section and
explode bars sit above the toolbar. Panels that share a side share its height, each scrolling
inside itself. Every panel has a × to close it, and Esc closes the one opened
last. The Browser folds to its title, and the Display menu opens over the
panels and closes when you click anywhere else. The picked part's details are
the one panel whose × keeps it closed: picks after it only pick, until the
Inspect button shows them again, and your
browser remembers which you chose, as it remembers the Browser's fold.

### Browser tree

The assembly as you nested it, an eye on every row, and Isolate. Click a part
or its row to pick it and see its size, surface area and volume, and a button
for each motion that moves it. Isolate shows
the picked part alone; pressed with nothing picked, it waits for you to pick
one. Once the camera settles, the highlight clears so you can see the part’s
colours. Pick again to inspect it. Within an isolated group, use the eyes on its children to hide or show
parts without moving the camera. Press Isolate again to restore the original
view, including any parts you had hidden. Turning it off lets go of the pick, so
the next press starts afresh. Groups start collapsed. Expand all, under the Browser's title, opens
every group in the tree; once every group is open it reads Collapse all, which
closes them so only the top level shows. Its chevron points as a row's does:
right while any group is shut, down when all are open.

A strip under the Browser's title has an eye for each kind of part that
viewer.json's `kinds` names, such as "Test prints (2)". Its eye hides or shows
every part of that kind, wherever it sits in the tree. The rows stay in their
components, greyed while hidden and marked with the kind's badge (TEST), and
each part keeps its own eye, so showing the kind puts back what was showing.
A part hidden this way is hidden as any other is, for framing, Isolate,
Explode, Section and Clashes. A kind marked `hidden` starts hidden; after
that the browser remembers your choice for the model, as it remembers the
Browser's fold. Without `kinds` there is no strip.

### Section

Cut across any axis, or press Face and click a face of the model, such as a
tilted screen: the plane takes that face's angle and starts at the face. On a
curved face it touches where you click. The section bar names the face, such
as "Face: Tab5 › Glass"; Pick another, or Face again, chooses a different one.
Section brings back the last plane you set up. Drag the arrow or type the
offset to move the plane, and flip the side kept. The arrow is red, green or
blue for the X, Y or Z axis, as on the view cube, and violet at any other
angle. The plane shows as a faint sheet, like perspex pushed through the model
and a little larger than it, so you can see where it is even where it cuts
nothing. The cut faces are hatched.

### Explode

Moves the parts out from the centre and back, with one slider for how far and
another for how many tree levels open up, from 1 to All. The default of 1 moves the
top-level parts as units. All moves every part and splits a body that holds
separate solids, such as a set of screws. Hidden parts stay hidden, and
Section and Measure work on the exploded parts. The view keeps what you were
looking at in sight: it centres on the parts as they spread and fits them as
closely as the panels allow, comes back in as a lower level or a smaller
spread needs less room, and on closing returns to exactly your own view. Once
you orbit, pan or zoom, the view is yours until the parts are together again.
A new level moves each part straight from where it is to its new place.

### Measure

Pick a face, an edge or a vertex for its area, length, radius, diameter, arc
angle or position. Pick two for the exact minimum distance between them, the
distance between centres, the offsets in x, y and z, and the angle between
them. With [surface data](file-formats.md#surfacesjson), the rows marked
**CAD** give dimensions from the design, including radii, the angle between
faces or axes and the distance between parallel planes. **Mesh minimum**
is the shortest distance between the two bounded patches of triangles.

### Clashes

Finds pairs of parts whose solids overlap by more than 0.05 mm, from
intersecting triangles or points inside the solids. Depth estimates how far
a sampled surface point lies inside the other part. “Crossing” or “overlap”
means the check found a clash without a measurable sample (zero depth in
the JSON report). Sampling can miss small overlaps. Parts
that only touch do not count. Both parts of each pair are tinted; click a pair
to show only those two. A warning line above the toolbar says how many are
left to check; click it, or Clashes in Display, to show or hide the list.
Pairs that viewer.json's `clash_ok` allows, and pairs you mark as expected,
stay in the list, greyed, and are not counted. Marking a pair is remembered by
your browser and copies the line to add to `clash_ok`, since viewer.json is
your build's to write. The agent gets the same list from
[`plynth clashes`](command-line.md#plynth-clashes).

Clashes also steps each of viewer.json's motions and runs the same check at
every step. A pair that is clear where the model stands but meets partway
through a motion is listed under In motion, once per motion, with where it
first happens: "Lid × Hinge, Lid at -72°". The step is a degree of a turn or
a quarter of a millimetre of a slide, so the contact is found to within that.
`clash_ok` and marked pairs apply here too. A joint with limits is also swept
on its own, from 0 to each limit, so a contact a hand can reach but Play never
shows is found as well: "Knob × Pad, Knob, Press at -0.5 mm". The model's parts
are not moved by the check, and it waits while Play runs or the model is
exploded. Fixing
a contact is a change to the model's code, as with any other clash.

### Point at a spot

Click a face, an edge or a corner, then press C or Copy reference, for one
line to paste into the agent's prompt: the part, what you picked and where, in
the model's own millimetres. For example
`Panel › top face (+Z) at x 112.0, y 116.0, z 0.0`.

### Visual styles

Shaded, with visible or hidden edges, wireframe and X-ray. The grid and origin
axes switch on and off, and the grid sits at a floor height you choose.

### Studio Render

Studio Render uses shaded surfaces. Turn it off at the top of Display to
restore your previous visual style and ground grid setting.

Soft shadows and finished materials, which you assign by part name: metal,
gold, glass, acrylic, clear plastic, circuit board, wood grain, woven fabric
and foam.

### Pictures on parts

A picture your build draws, such as a meter's dial or a label, laid on a
part's face as if projected, and lit by itself if you like, as a backlit dial
is. It stays on the part however the part moves. viewer.json says which
part, and where: see [File formats](file-formats.md#viewerjson).

### Lights

Choose a preset under Display → Lighting to turn on Studio Render. Studio gives
balanced light from the left, Product lifts the shadows, Dramatic uses
warm side lighting and Cool lights from the right. These four add
screen-space ambient occlusion to bring out recesses in opaque parts on
WebGL 2. It uses surfaces visible to the camera and switches off for
sections and print plates. Default keeps the original lighting.

Switch Key, Fill or Ambient off and on by clicking its label. Each light
keeps its intensity while off. White temperature applies to all three.
Adjusting the lighting selects Custom. Reset lights restores Default.
The browser remembers the lighting. With Studio Render on, More → Save portable HTML
includes a named preset. Custom adjustments stay in this browser.

### Play and pose

Play runs the motions in `viewer.json` in turn: parts slide and turn, eased
between keyframes. It opens the motion bar above the toolbar, which shows the
motion running with a slider for each of its joints, moving as it plays.
Pause, beside the motion's menu, stops the run where it is and leaves the
parts there with the sliders live, and play goes on from that moment, or from
the start once you have moved something. Touching a slider, the menu or a
moving part while it plays pauses it the same way.

Move a slider, or drag a part a joint moves, and the part goes where you put
it, within the joint's limits; with none, as far as Play takes it. Point at a
part you can drag and the pointer becomes a hand, and under its name the
joints' labels say what a drag does: "Drag to turn or press" on a dial you
can also press. A joint without a one-word label says "Drag to turn" or "Drag
to slide". A click still picks it. A picked part's details have a button for
each motion that moves it, which opens the bar on that motion,
stopped, and with the bar open, clicking a moving part shows its motion. Parts
that clash in the pose are tinted amber as they move, by the same check as
Clashes, and the bar names them. Pick another motion in the bar and the first
keeps its pose, so a lid can stay open while you turn the knob beside it. A
rebuild keeps the pose; a run that reaches its end, Play, the × or Esc puts
every part back. Limits come from
viewer.json: see [File formats](file-formats.md#viewerjson). The agent poses
joints with [`plynth shot --pose`](command-line.md#plynth-shot) and lists what
clashes in a pose with `plynth clashes --pose`.

### Turntable

Turntable rotates around the current camera target. A full turn takes 10
seconds by default. Choose from 3 to 20 seconds. On slower displays the
preview can soften during rotation. Stopping restores full resolution, and
captures always use the requested size. On slow static turns, Plynth keeps
compressed views in memory and fills in missing angles on later turns.
Stopping, changing the view or starting Play clears the cache. Drag to orbit
manually or close the bar to stop. Turntable works with Play and Explode
in either order. You can leave groups spread at level one and run their
motions. Return to the assembled view for dragging joints and checking
clashes in a pose.

### Plates

The print files grouped onto the fewest plates of your printer's bed, by
filament, settings and whether a part is only a test, each laid out as it
prints. A card gives each plate's and each part's time, grams, metres and
spool share, its filament and its special slicer settings: a rough figure at
once, then Bambu Studio's own, sliced in the background. A green button opens
the plate in Bambu Studio with all of that already set.
[From the model to what you print](printing.md) has the whole of it.

### Filament library

The reels you own, kept in one file for every project, with each reel's
colour, brand, price, link, date bought and how much is left. More → Filament library
opens it beside the plates, and each plate's card says
whether its filament is in stock. [Filament library](filaments.md) has the
file and the command.

### Drawings

The drawing sheets your build writes, such as a part's views with its
dimensions, so a misread measurement shows before it goes into the model.
Drawings on the toolbar lists them; pick one and it opens over the whole
window, so its numbers have room. Scroll zooms at the cursor, a drag pans, a
double click zooms in, and 0 or Fit fits it again. When the build draws the
sheet again, the new one shows where you had zoomed to, and the bar says when
it was redrawn. Esc goes back to the model as you left it. viewer.json lists
the sheets: see [File formats](file-formats.md#viewerjson). The agent lists
them with [`plynth drawings`](command-line.md#plynth-drawings) and draws one
with `plynth shot --drawing`.

### Photos

Show your agent what you want changed: photograph the real thing with your
iPhone, from several angles and close up. More → iPhone photos
opens the Photos panel, which lists the photos in the model's folder under
`photos/` as thumbnails, newest first; pick one to see it large. Take photos
opens the phone's camera through Continuity Camera. Stop clicking on the
Mac when you select it. Take each photo on the phone and tap X there to
finish. Clicking on the Mac can dismiss the request. The agent takes them the same way with
[`plynth photo`](command-line.md#plynth-photo), and the panel shows photos
whichever of you started it. On a Mac only, with the iPhone nearby.

### Versions

Serve several folders at once and switch between them from a menu.

### Presenting the model

Press P or choose **Present model** in Display → Camera to hide the panels, toolbar,
view cube and hover labels. The camera stays where you put it. You can still
orbit, pan and zoom, and any motion keeps playing. Press Esc or use **Exit
presentation** to return to your panels.

### Pictures

Open **Capture** below the cube. **Still** saves a PNG at screen resolution
or redraws it at 2048 or 3840 pixels on the longer edge. **Transparent
background** leaves out the background, grid, axes and view cube.

**Movie** exports a silent 16:9 MP4 at 30 fps in 1080p or 4K. Choose one
or more of **One full rotation**, **Play motions** and **Explode and return**.
The last option uses the current spread and level. Leave it off to keep an
already exploded view fixed. A rotation sets the duration and Play repeats
as needed. Without rotation, Play runs once. An explosion alone takes three
seconds. Capture fits the visible model and hides the interface, selection
and grid. On completion or cancellation your view returns.

Movie export needs a browser with WebCodecs H.264 encoding at the chosen
resolution. Try 1080p or the command line if the encoder is unavailable.

[`plynth shot`](command-line.md#plynth-shot) draws a PNG or movie
from the command line, so an agent can check its own work, and a grid of
moments to see the parts move. It takes what Display sets, Studio Render, the grid,
the axes and the theme, as well as a section, its flip and a plate.

### Follows the build

Reloads when the model changes and keeps your view. Reloading the page yourself keeps it too.

### Shows what changed

After a rebuild, the parts whose shape or place changed, and any new ones,
glow for a few seconds, and a note names them and any that went.

### Light and dark

Light and dark themes follow your system, or pick one in Display. `plynth
shot` draws in the light theme unless given `--theme dark`, whatever the
machine's setting, so a command draws the same picture on any machine.

## What it is for

- Looking at an assembly while you, or an agent, keep changing the code.
- Checking fits, clearances and moving parts before you print.
- Showing a design to someone who has no CAD.

## What it is not

- An editor. Plynth keeps your original model unchanged.
- A native CAD kernel. STEP and other CAD files need a local converter.
- A slicer. It lays out the plates and asks Bambu Studio how long they take;
  the slicing is Bambu Studio's.
- Exact on curves. It measures the mesh exactly, so a curved face is as
  accurate as the export's tessellation.
- Hosted. Use the live viewer on localhost or open a portable HTML copy offline.

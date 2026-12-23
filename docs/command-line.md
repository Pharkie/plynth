# The command line

`plynth` serves the page, and its other commands let your agent check its own
work: draw the model to a picture, list the parts that overlap, read the
print plates and open one in your slicer, and list the drawing sheets. `plynth --help` lists them all.

## Running it

```sh
npx plynth                    # the model here, or in ./out
npx plynth path/to/out        # the model in that folder
npx plynth "lid.glb"          # a single file, also .gltf, .stl, .obj or .3mf
npx plynth Base=base.glb Lid=lid.stl  # switch between files
npx plynth V1=out V2=out/v2   # several folders, with a menu to switch
PORT=8741 npx plynth out      # another port (the default is 8740)
npx plynth --no-open out      # serve without opening a browser
npx plynth --open out         # open the browser, even when an agent runs it
npx plynth --slicer BambuStudio out   # the app Open in slicer uses
```

With no folder, `plynth` shows the folder it is run in if that holds an
`assembly.glb`, else `./out`. With neither, it says so and stops. If a viewer
on that port already serves the folder, `plynth` just opens the page. If
something else holds the port, it names a free one.

The page is meant to be seen in the agent's own browser pane, beside the
chat, not in a separate browser window. So when an agent runs `plynth`, it
opens no window: it prints the address, and the agent opens that in its pane.
It knows an agent runs it from the environment: `CLAUDECODE=1`, which Claude
Code sets, or `GEMINI_CLI=1`, which Gemini CLI sets. `--open` opens the system
browser anyway.

The [file guide](file-formats.md#opening-a-model-from-another-app) covers
export settings, units and companion files. Both `shot` and `clashes`
accept files, too. For example, `plynth shot lid.stl --out lid.png` and
`plynth clashes assembly.3mf --json`.

A link can open the page on one part: add `?isolate=` and the part's name,
label or tree path, such as `http://localhost:8740/?isolate=Components%20/%20Base`
(`&f=NAME` first for several folders). It is as if you had picked the part and
pressed Isolate.

### CAD files and live designs

```sh
plynth part.step             # convert and display a snapshot
plynth design.sc             # SolidCraft's own design
plynth --solidcraft          # follow the active design
plynth --solidcraft=7878     # choose a SolidCraft control port
```

For STEP and native CAD files, install [Dutchman](https://github.com/dutchman-cad/dutchman)
and SolidCraft. Plynth looks for `dutchman` and `solidcraft-cli` on PATH
and checks the usual Mac application folders for SolidCraft. You can set
`DUTCHMAN_CLI` and `SOLIDCRAFT_CLI` to their executable paths.
SolidCraft's own `.sc` and `.solidcraft` files need only the latter.

Plynth asks Dutchman to convert files such as `.step`, `.stp`, `.f3d`,
`.ipt`, `.sldprt`, `.FCStd` and `.scad` to a temporary design, then asks
SolidCraft for a GLB. Open the original again to refresh it. Conversion
depends on the file version, linked parts and what the installed converter
can read. Check any warnings in the terminal and verify important dimensions
in the source design. The temporary GLB is removed when Plynth exits normally.

For live viewing, start SolidCraft with `--control 7878`, open a design
with solid bodies and run `plynth --solidcraft`. Use the explicit port
if more than one session is available. This is separate from Plynth's
own web port. Plynth uses the [Dutchman Bridge protocol](https://github.com/dutchman-cad/bridge/blob/main/PROTOCOL.md)
directly. It checks for design changes about once a second and reloads
a temporary 3MF export when the geometry or appearance changes. Older
versions without revision tracking export on every poll. Stop with Ctrl-C.
If a connection drops, the last model stays on screen. Check the terminal
for retry or stop messages.

## plynth share

```sh
plynth share out --out box.html
plynth share lid.gltf --out lid.html
plynth share out --preset studio --out studio.html
```

**More → Save portable HTML** in the viewer does the same for the selected model.
With Studio Render on, a named lighting preset travels in the copy. Manual slider
adjustments stay local. Use the same `--preset` names as for shots below.
Open the HTML file directly in a current browser with WebGL. The recipient
can explore the parts, take sections and play the motions without installing
Plynth or running a server. The command requires a new output filename.

The copy contains the whole model, **including hidden parts**. Anyone with
the file can extract its geometry and embedded data. Check part names,
metadata and images before sending it. The command saves a file locally
and sends nothing. It uses the model's saved starting view, so changes to
your current camera, visibility and pose do not change what gets shared.

A project folder contributes its assembly, labels, appearance, motions,
expected contacts and pictures projected onto parts. A single file contributes
just the model and its local glTF buffers and textures. Keep those resources
within the model folder. A folder of STLs includes every STL. A 3MF copy
keeps the model XML and package relationships and leaves out slicer settings,
G-code and thumbnails stored separately in the archive.

Copies do not follow rebuilds. Drawing sheets, photo collections, print
plates, project settings and separate CAD surface data stay with the project.
The recipient can measure the mesh. Export again to share a newer design.

## plynth shot

The agent can look at its own work too. After each rebuild it can run
`plynth shot`, which draws the model to a PNG with nobody at the screen, and
then open the picture:

```sh
npx plynth shot ./out                            # writes plynth-iso.png here
npx plynth shot ./out --view top --out top.png
npx plynth shot ./out --explode --size 1200x800
npx plynth shot ./out --isolate knob --view front --ortho
npx plynth shot ./out --section z=20
npx plynth shot ./out --section z=20 --flip
npx plynth shot ./out --section face:knob=-2
npx plynth shot ./out --hide box_lid --style xray
npx plynth shot ./out --render --no-axes
npx plynth shot ./out --preset product --no-axes --out product.png
npx plynth shot ./out --no-grid --theme dark
npx plynth shot ./out --spread 2 --levels 2
npx plynth shot ./out --motion Lid --at 50%
npx plynth shot ./out --pose "Lid=-40" --pose "Knob:Press=-0.5"
npx plynth shot ./out --plate Panel
npx plynth shot ./out --plate 2
npx plynth shot ./out --plate knob
npx plynth shot ./out --drawing 1
```

For a PNG to place on a slide, use
`plynth shot out --size 3840x2160 --transparent --out part.png`.
The background, ground grid, origin axes and view cube are left out.
`--transparent` works on a single model view, including a pose or a section.
Drawing sheets and grids of frames keep their own background.

A plain shot uses [the model's Home](file-formats.md#viewerjson) if set.
Personal Home views stay in the viewer. Pass an explicit `--view` to
override the model's camera. Sections, plates, isolated and exploded
views and frame sheets still fit their own subjects.

`--view` is iso, front, back, left, right, top or underside, or a direction
towards the camera such as `0,-0.64,0.77`, to look square at a tilted face
(`0,-1,0` is front). `--explode` spreads the top level of the tree. Use
`--explode=2` for two levels or `--explode --levels all` for every level. `--isolate` shows one part or group, by its name
in `assembly.glb` or its label. `--ortho` draws without perspective.
`--section x=10` cuts the model at x = 10 mm and keeps what is below that,
and `y=` and `z=` work the same way. `--section face:knob` cuts at that
part's largest flat face, keeping the part, and `face:knob=-2` cuts 2 mm
into it. `--flip` keeps the other side, as the section bar's Flip does. With
a section and no `--view`, the picture looks straight at the cut.
Cut faces are open by default. Use `--cut-faces solid` to fill them with each
body's colour or `--cut-faces hatched` to add diagonal lines. `--hide`
hides parts or groups, and `--show` brings back ones viewer.json hides. Both
take the name of one of viewer.json's `kinds` as well, such as
`--hide "Test prints"`, and `--show "Test prints"` brings back a kind that
starts hidden.
`--style` is shaded, edges, hidden, xray or wireframe, as in Display.
`--preset` takes `studio`, `product`, `dramatic`, `cool` or `default` and turns
on Studio Render. The default matches `--render` alone.

`--render` turns on Display's Studio Render: soft shadows and finished materials,
with no edge lines or ground grid. `--no-grid` and `--no-axes` turn off
Display's Ground grid and Origin axes. `--theme` is light or dark, and light
unless you say: a shot does not follow the machine's own setting, so the
same command draws the same picture on any machine.

`--spread` and `--levels` set Explode's two sliders. `--motion Lid --at 50%`
poses one of Play's motions, by its label, at a moment in ms, in seconds or
as a share of it. `--pose` sets joints by hand, as the motion bar does, in
mm or degrees from where the build puts the part: a value for each of a
motion's joints in turn, `"Knob=-90,-0.5"`, or one joint by its name,
`"Knob:Press=-0.5"`. A joint stays within its limits, or as far as Play
takes it where it has none, and `--pose` repeats for several motions.
`--plate` draws one of the print plates on its bed, as the Plates panel
shows it, by its name or number as `plynth open` takes it: `2`, or
`"test 1"` for a print test. Given a print's name or label instead, it draws
the plate that print is on with the print picked, as clicking its row in the
panel does. `--drawing` draws one of the build's drawing sheets, by its
number, title or file, fitted to `--size` on its own; make the picture
larger to read small numbers, such as `--drawing 1 --size 4000x2800`. The
picture fits whatever shows.

The agent cannot watch the parts move, so `--frames` lays the moments out
for it to read. `--frames 9 --explode`, or `--frames 9 --motion Lid`, draws
nine moments of the transition in a grid on one PNG, each named by where it
is, with the camera held still so the movement shows. Add `--mp4` for a film
of it to watch yourself; it needs ffmpeg.

```sh
npx plynth shot ./out --explode --frames 9
npx plynth shot ./out --motion Lid --frames 9 --mp4
npx plynth shot ./out --turntable 10 --play --cycle --levels 1 --spread 0.6 \
  --preset product --no-grid --no-axes --size 1920x1080 --frames 9 --mp4
```

Use `--turntable S` for one full rotation in 3 to 60 seconds, to a tenth
of a second. The viewer sliders cover 3 to 20 seconds. Longer command-line
turns remain available for existing scripts. Add `--play` for all motions in order or `--motion NAME` for
one. Playback repeats to fill the rotation. Add `--explode` to keep the
parts apart during rotation or playback, or `--cycle` to spread them and
bring them back. Both use level one unless you choose another level.
The PNG samples the animation. The MP4 renders at 30 fps without the view
cube, and a full rotation omits the duplicate final frame and end holds.

## plynth clashes

`plynth clashes` gives the agent the Clashes panel's list, from the same
check: each pair of parts that overlap, whether it is to check or expected,
how deep and where. `--json` gives it to a script, and `--hide`, `--show`
and `--isolate` choose the parts as they do for `shot`.

```sh
npx plynth clashes ./out --json
npx plynth clashes ./out --pose "Lid=-90"
```

`--pose` checks the parts posed by hand, as shot's `--pose` sets them, so the
agent sees what the motion bar shows a person. The list says what is posed.
`--json` gives every joint as well, with its limits, or `null` where it has
none.

Add `--motions` to step each motion in viewer.json as well, and run the same
check at every step. It lists the pairs that are clear where the model stands
but meet partway through a motion, the first contact of each in each motion,
with the motion's value then:

```sh
npx plynth clashes ./out --motions
```

```
Through the motions: 2 contacts to check (first contact of each pair, steps of 1° and 0.25 mm)
  Lid × Hinge in Lid at -72°: 0.31 mm deep
  Lid × Stop in Lid, Open at -104°, through its limits: 0.20 mm deep
Joints swept through their limits (min to max in viewer.json):
  Lid, Open: -110° to 0°
```

A step is a degree of a turn or a quarter of a millimetre of a slide,
whichever joint travels further, so a value is right to within one step.
Then each joint with limits is swept on its own, from 0 to its max and then
to its min, the motion's other joints at 0. A pair it meets that the motion
did not is listed with that joint's value and "through its limits".
`clash_ok` applies as it does to the standing list, and a pair that already
overlaps where the model stands is left to that list. With `--json` the
contacts come under `motions`.

`plynth shot` and `plynth clashes` draw with Chrome, Chromium, Edge or
Brave, whichever the machine has, run headless; set `PLYNTH_BROWSER` to its
path if it is somewhere unusual.

## plynth plates, open and settings

The agent sees the plates as the panel shows them, with each one's time,
filament and settings, and can open one in your slicer as the button does:

```sh
npx plynth plates ./out              # --json for a script, --reslice to ask Bambu Studio again
npx plynth open ./out "Panel"
npx plynth settings ./out printer="Bambu Lab X1 Carbon 0.4 nozzle"
```

`plynth plates` exits 1 when a plate could not be made, and says why. A project
that names a printer and a process gets no plate without them: with Bambu Studio
not installed, or without one of its profiles, nothing is written for that plate.

The settings it changes are `plynth.json`'s, in
[File formats](file-formats.md#plynthjson).

## Local print commands

```sh
plynth slice ./out "Panel" --out ./panel.gcode.3mf
plynth print ./panel.gcode.3mf --slot A2
plynth status
```

`slice` accepts one Plynth plate name or number. It builds a fresh project
in scratch space and uses the installed Bambu Studio CLI. Without `--out`,
the archive goes in `out/sliced/` with a short SHA-256 suffix. Existing
files are preserved. The JSON result includes the path, hashes, profiles,
time, weight and pause layers. A local receipt in the Plynth cache binds the
sender to those exact bytes. Slice again if the receipt is missing or the
model, settings or file have changed.

`print` is the standard macOS handoff to the installed Bambu Connect app.
It runs the read-only preflight described below, rechecks the file and
waits for Connect to finish launching before requesting one import.
macOS acknowledges the request only. If the correct preview does not appear,
stop and check Connect before doing anything else. There is no automatic
retry. The command cannot start a print. Review the JPEG and
[confirm the job in Connect](printing.md#local-slicing-and-x1-carbon-sending).
The slot is checked locally. You still select it in Connect. Assume the
file may travel via Bambu’s cloud.

`print`, `status`, `inspect-bed`, `preflight` and `send` use macOS, uv, Python 3.14 and the installed
Bambu Studio networking plugin. uv fetches the Python dependencies on first
use. Configure the local printer in `~/.config/plynth/x1.json` with string
fields `host` (private IPv4 address) and `serial` (X1 Carbon serial).
Keep this file private. Never put credentials in it. Plynth reads the
printer's saved Studio LAN login in memory and verifies the certificate
against its serial. If the login changes, refresh it in Studio.
Plynth’s printer checks run over the LAN.

`status` reads firmware, print state, nozzle and the authorization flag.

`inspect-bed` saves a private temporary JPEG from a new LAN Live View
connection while reading printer status. Open the printed path to review
it. Requires FFmpeg. No movement by default. See the
[supervised home procedure](printing.md#supervised-camera-inspection)
before using the separate `--home` option.

`plynth preflight ./panel.gcode.3mf --slot A2 --plugin` checks the saved
slice, idle state, faults, nozzle, SD card and AMS slot and saves a fresh
stationary JPEG for review. Use this to refresh checks with Connect already
open. It cannot move the printer, upload
or start a job. It does not test plugin authorization or certify clearance.

The separate direct LAN command `plynth send ./panel.gcode.3mf --slot A1`
checks the saved slice, printer, SD card and AMS slot A1–A4
without uploading. Read [the limitations and safety checks](printing.md#local-slicing-and-x1-carbon-sending).
Only with explicit operator approval for this print, add `--start` in an
interactive terminal. Review the new stationary JPEG and physically verify
any blind spots before typing `CHECKED`. The review expires two minutes
from capture start and the file must remain unchanged through upload.
Verify the plate is clear and the spool is correct
before entering the job-specific phrase. Confirmation triggers a fresh
check, encrypted upload, read-back verification and another check before
one start request. Plynth checks the live job name and state after
acknowledgement. If unconfirmed, check the printer before retrying.

## plynth filaments

Lists and edits the filament library: see [Filament library](filaments.md).

## plynth drawings

The agent sees the drawing sheets as the Drawings panel lists them: each
one's number, title and file, when the build drew it, and its path, so it
can open the file itself or draw it with `plynth shot --drawing`:

```sh
npx plynth drawings ./out            # --json for a script
npx plynth shot ./out --drawing 1 --size 3200x2200
```

A sheet viewer.json lists that is not drawn yet says so, and one it cannot
show, such as a file outside the folder, is listed as left out, with why.
viewer.json's `drawings` is in [File formats](file-formats.md#viewerjson).

## plynth photo

You can show your agent what you want changed on the model: take photos of
the real thing with your iPhone, from different angles and close up. `plynth
photo` opens the phone's camera through Continuity Camera, saves each photo
you take as a JPEG, and prints its path, so the agent can look at it:

```sh
npx plynth photo ./out                  # photos in ./out/photos/, until you cancel on the phone
npx plynth photo ./out --count 3        # stop after three
npx plynth photo ./out --timeout 60     # stop after 60 s with no new photo (default 120)
npx plynth photo ./out --dry-run        # check the iPhone is in reach; opens nothing
```

```
/Users/you/proj/out/photos/photo-20261209-094441-1.jpg
/Users/you/proj/out/photos/photo-20261209-094441-2.jpg
```

**Stop clicking on the Mac when capture starts.** A click can dismiss the
request. If you are the agent, tell the person before starting. They can
pick up their iPhone once the camera opens, take several photos and tap X
on the phone when finished. Plynth waits up to 12 seconds for the phone to
reappear between shots, subject to the timeout. It does not automatically
reopen a dismissed request.

The session ends when you press Cancel on the phone,
when `--timeout` seconds pass with no new photo (the count restarts with each
photo), or after `--count` photos. It exits 0 if at least one photo was saved,
and 1, with the reason, if none was. After a partial capture the command
keeps the saved paths on standard output and reports any failure or short
count on standard error. The files are numbered, `-1`, `-2` and
so on, so one session's photos sort together.

The Photos panel under **More → iPhone photos** lists the
same folder, newest first, as thumbnails that open large when you select
them. Its Take photos button starts the same capture. A photo shows in the
panel whichever started the capture, and only one capture runs at a time.

The phone must be nearby, signed in to the same Apple Account as
the Mac, with Wi-Fi and Bluetooth on. It works on macOS only: anywhere else
the command says it is unavailable. The first time, plynth builds a small
helper app from `native/phone-photo/` with `swiftc` into
`~/Library/Caches/plynth/photo/`, and builds it again when that source
changes. It needs the Xcode Command Line Tools (`xcode-select --install`),
and says so if they are missing. The helper uses only macOS's own frameworks,
makes no network connection, and needs no Accessibility permission. Your Mac
may ask once whether it can write to the folder.

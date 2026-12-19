# From the model to what you print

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

The planner checks the convex outline of each print from above. This lets
parts sit beside a curved edge even when their bounding boxes overlap.
Holes and inward curves still count as solid. The plate flags overlaps and
gaps smaller than the configured spacing separately.

For groups of up to 32 prints the planner also tries placing matching
footprints in adjacent pairs and fitting parts around curved outlines.
It keeps the rectangular layout if the alternative would lose a print or
need another plate. Positions and rotations supplied by the project stay
fixed.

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

If you keep a [filament library](filaments.md), the card also says whether
you have the plate's filament: "In stock: 2 reels", "Not in stock", or "No
match" with the closest reel you own when only a near colour is there.

When the plate looks right, the green **Open in Bambu Studio** opens it
there with its parts in place and its printer, process, filament and support
settings already set. **More → Project settings** sets the printer and its bed
for the project; the agent can set the same things.

## Where the plates come from

The build says what each part prints in, and which plate it goes on, in
`viewer.json`'s `prints` and `plates`; the printer and how it prints are in
`plynth.json`. Both are in [File formats](file-formats.md#viewerjson). The
agent reads the plates, opens one and changes the settings with
[`plynth plates`, `open` and `settings`](command-line.md#plynth-plates-open-and-settings).

## Pauses for inserts

For a single-plate Bambu 3MF, Plynth carries layer pauses (M601) into the generated project at their original heights in millimetres. Each height pauses the whole plate once, even with repeated parts. Other custom commands are omitted. Check the sliced preview before printing, especially after changing layer height.

## Local slicing and X1 Carbon sending

Use [the print commands](command-line.md#local-print-commands) to slice one
plate with the installed Bambu Studio executable. The export may briefly
show a Dock icon on macOS while Studio makes thumbnails. The slicer exits
after the export. Background estimates still use the quiet G-code path.

An explicit slice takes the current Plynth plate and its settings. Save
changes in Plynth before slicing. Edits made only inside Studio are separate.
Check the reported printer, nozzle, build surface, profiles, colours and
pauses. Use a trusted model and trusted machine profiles. A checksum can
verify the archive, but cannot establish mechanical fit or safe toolpaths.

### Standard macOS workflow

Keep the X1 Carbon in normal cloud mode for Bambu Handy. Install Bambu
Connect and sign in to see your bound printer. Treat the sliced file as a
potential cloud upload. If it must stay local, stop before using Connect.

1. Run `plynth print ./panel.gcode.3mf --slot A2` with the intended AMS
   slot. Plynth checks the local slice receipt, printer state, nozzle,
   SD card and material, captures a stationary camera image and asks
   Connect to import the checked file. Leave the file unchanged.
2. Inspect the image at the printed path. Physically check blind spots,
   particularly the front edge. Stop for obstructions, errors or doubt.
   Repeat preflight if anything changes or the view is stale.
3. In Connect, verify the printer, job, fitted plate and spool mapping.
   The import does not select the AMS slot for you. Once the operator
   approves this print and confirms clearance, they press **Send** once.
4. Check the job name and state in **More → Printer** or Handy. If the
   result is uncertain, inspect the printer before attempting another send.

### Optional direct LAN sending

The optional direct sender is experimental. It targets an X1 Carbon with
one filament from the first AMS, an SD card and local control enabled. The
viewer and its HTTP server have no upload or start endpoint. On firmware
requiring signed commands, direct sending stops. Choosing LAN Only and
Developer Mode on the printer disconnects cloud services including Handy
remote viewing and enables local control. Use a trusted private network.
Read [Bambu's explanation](https://blog.bambulab.com/updates-and-third-party-integration-with-bambu-connect/)
before making that choice. Plynth never changes printer settings.

Only start after the operator approves that exact job, checks the selected
spool, and confirms the correct build plate is fitted and clear. The sender
requests bed levelling, flow and vibration calibration and layer inspection,
with timelapse off. Stay with the printer for the first test. If a transfer
or acknowledgement fails, inspect the printer before retrying. A verified
upload can remain on the SD card even if the final checks prevent a start.

## Supervised camera inspection

Use `plynth inspect-bed` for a quick stationary view. An operator or agent
must inspect the image. The command does not recognise objects on its own.
Check for previous prints, loose debris, purge lines and thin strips along
the front edge. Ignore known flat marks. Stop if anything is in the way.
Physically verify areas hidden by the head, shadows or the camera crop.

Only when a reference cycle is needed, use `plynth inspect-bed --home`
on an idle X1 Carbon with firmware 01.12.01.00 and local control.
Review the stationary image first. Verify in person that the entire plate
is empty and seated, travel is clear and nobody else is operating the machine.
Stay beside it with hands outside. Press Return to cancel if uncertain.
Typing `HOME CLEAR` authorises one native homing cycle moving the head
and bed. Plynth rechecks state, requests the cycle once, checks the reply
and axis transitions and captures another image. Review that image too.
If unconfirmed, inspect the machine in person before doing anything else.

Homing can lower the bed. The axis flags cannot measure Z travel or
guarantee a view of the front edge. This command cannot upload or print.
Sending never invokes homing as an inspection step.

## Watching a print

On a Mac with a [configured X1 Carbon](command-line.md#local-print-commands),
choose **More → Printer** or **Plates → Printer**. The panel follows the
printer's current job even when you're viewing another model. Plynth uses
the local slice receipt to identify the plate when it can. The panel is
read-only and is unavailable in portable copies.

The progress bar, layers and time left come from the printer. Nozzle and
bed show current and target temperatures while heating. The outlined AMS
slot is the one in use. Hover over a slot for more detail.

For video, enable LAN Live View on the printer and put FFmpeg on the
Mac's PATH. Click the picture for full screen. Status works independently
of video. If either feed drops, choose **Reconnect**. Closing the panel
or hiding the tab stops its streams. Bambu Studio can stay closed.

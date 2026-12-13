# Plynth's design system

The rules the page follows, so that each new feature looks and behaves like
the rest. Everything here is in `viewer/index.html` today: the tokens at the
top of its CSS, the layout and the controls. When a change needs something
this file does not cover, add the rule here in the same change.

`node scripts/check-design.mjs` checks the parts a script can check. The rest
is checked by looking: see the end of this file.

The name, the logo, the favicon and the lines Plynth uses to describe itself
are in [brand.md](brand.md).

## Colour

Every colour on the page comes from a token in `:root`. A colour with a
meaning has one meaning, and a meaning has one colour. A new meaning needs a
new hue and a line in these tables.

### Surfaces, lines and text

| Token | Light | Dark | For |
|---|---|---|---|
| `--stage` | `#dde1e6` | `#2b2f35` | Behind the model |
| `--panel` | `#ffffff` | `#1f2328` | Panels, the toolbar, notes |
| `--panel-2` | `#eef1f4` | `#2a3037` | Hover, inputs, a panel's summary band and a section's count |
| `--line` | `#cdd3da` | `#3b424b` | Borders and dividers |
| `--fg` | `#1c2127` | `#e8ebef` | Text |
| `--muted` | `#5b6571` | `#a3acb6` | Titles, labels, hints, hidden parts' names |
| `--shadow` | one value | | The shadow under a panel, and under an open drawing |
| `--paper` | `#ffffff` | `#ffffff` | Behind an open drawing, as paper is, so a sheet drawn without a ground of its own reads as drawn |
| `--wire`, `--grid`, `--grid-2` | | | Wireframe and hidden edges, the ground grid |

### Meanings, as ink on the panels

These change with the theme, so that text in them passes WCAG AA on a panel.

| Token | Light | Dark | Means | Used for |
|---|---|---|---|---|
| `--accent` | `#2f6fe0` | `#4f8ff7` | What you act on | Pressed buttons, the focus ring, slider fills, the picked part's row |
| `--on-accent` | `#ffffff` | `#0b1220` | | Text on the accent |
| `--warn` | `#a14a00` | `#ffb547` | Needs checking | The clash line and its icon; a plate's Check lines on the plate card; what a pose clashes with, in the motion bar |
| `--warn-bg`, `--warn-line` | `#fff3e0`, `#f0b46b` | `#3a2c17`, `#8a5a1c` | | The clash line's fill and border |
| `--measure` | `#b93a09` | `#ff9a5c` | A measured number | The readout's values, a clash's depth |
| `--changed` | `#0c7a90` | `#4ccce6` | Changed by the last build | "Changed" and "New" in the note after a rebuild; "Redrawn" on an open drawing's bar |
| `--go` | `#1a7f37` | `#3fb950` | The next step: open in your slicer | The fill of Open in slicer on the plate card, and nothing else |
| `--on-go` | `#ffffff` | `#0b1220` | | Text and icon on the go green |

### Marks in the model

These are drawn on the model, so they are the same in both themes.

| Token | Value | Means |
|---|---|---|
| `--x`, `--y`, `--z` | `#e5484d`, `#30a46c`, `#3e63dd` | The X, Y and Z axes: the origin axes, the view cube, the section arrow and sheet, the chips on Flat, Front and Side |
| `--plane` | `#8e4ec6` | A section plane at an angle: its arrow, its sheet and the Face chip |
| `--accent-mark` | `#3d8bff` | What a click would take (hover in Measure and Face, the view cube's hover), and the picked part's tint |
| `--measure-mark` | `#ff8a1f` | What Measure picked, and the spot a pick marks for Copy reference |
| `--warn-mark` | `#ffc53d` | Parts that clash, and the deepest point of an isolated pair |
| `--changed-mark` | `#00a2c7` | The parts the last build changed, for five seconds |
| `--cut`, `--cut-line` | `#e7a3b1`, `#a24a5f` | The hatched faces of a section |

The script reads these with `css("--token")`. A colour literal in the script
is allowed only where no meaning is carried: materials, textures and lights,
the view cube's own drawing, and the neutral edge lines. A filament's colour
is the project's data, not the page's: it colours the parts on a plate and
the swatch beside the filament's name on the plate card and before a
plate's name in the list, and means only "this colour of plastic". A
colour that is not known is a hatched swatch, never a guessed one.

`--accent` is also the brand's blue: the cube in the plinth mark and the
full stop in the logo are the same two values. Change one and the other
changes in the same commit ([brand.md](brand.md)).

Two pairs share a hue on purpose: Z and the accent are both blue, and the
accent and `--accent-mark` are one meaning in two forms. Blue is never used
for a direction other than Z, which is why a plane at an angle is violet.
Green is Y in the model and the next step on a panel, the same way: the one
is a mark drawn on the model, the other only ever the fill of one button.
Green means nothing else on a panel, not "done", "on" or "good": the go
green says only "this is the next step".

## Type

- **Inter**, falling back to the system's sans serif, for words.
  **`--mono`** for numbers that are read or compared: sizes, offsets, slider
  values, grams, depths. Labels stay in Inter, even beside numbers in the
  readout.
- **Two sizes.** `--fs`, 12.5 px, for everything, and `--fs-s`, 11 px, for
  panel titles and section heads (600 weight, capitals, 0.08 em tracking, in
  `--muted`) and for small numbers beside a slider or in a list.
- **11 px is the minimum.** Plynth often sits in a narrow side pane beside
  an agent's chat, where the person cannot zoom the page without losing the
  model. At 11 px Inter's lower-case letters are 6 px tall, about the least
  that stays crisp at 100 % on an ordinary screen; below it, letters run
  together. The check fails on anything smaller, and on a size it cannot
  read, so give sizes in px or as a token.
- A panel's title is its name, in the small capitals above, and only its
  name: a count goes in its summary or a section's header, never the title.
  The readout and the plate card are the exceptions: the readout's title is
  the picked part's name, in `--fg` and 600 weight, or a hint in `--muted`
  while nothing is picked, and the plate card's is the plate's number and
  name, "Plate 2 · Knob", or the part picked on it, the same way.
- **Labels are plain noun phrases**, as a person would write them on a form:
  "Printer bed size", "Gap between parts (mm)", "Spool share", "Print
  tests", "Not allocated to a plate". Never inverted ("Bed, the
  printer's"), possessive ("The printer's bed") or a clause ("What it
  prints in"). A qualifier goes in the value or a hint beside it ("mm
  (printer default)"), not in the label. Headings, list sections, card
  rows, settings and buttons all follow it; a button may be a verb phrase
  ("Slice all plates again").
- **A figure says where it came from, by its group.** The plate card puts
  its figures in groups under small-capital headings, each ending with a
  line in `--muted` naming its source. "Bambu Studio slice" (time, weight,
  filament length, spool share) names the Bambu Studio version and the
  process; "Rough estimate" holds the same rows, written "about 1 h 40 min",
  until the slice is in, and says why it is not yet; "Project" (plate,
  filament, slicer settings, note) names the files they come from; and
  "Filament library" (stock) names the library's file, and shows only when
  there is a library. A figure
  never sits outside its group, so nothing reads as the slicer's that is
  not. In a list a rough figure has a `~`.
- **What is seen is what prints.** A part's filament colour is the project's;
  where the project gives none, the part's colour in the model, named in
  plain words ("black PETG") with "Colour from the model" beside it. A part
  the project marks as not agreed reads "Filament not agreed yet", a
  question for the person rather than a fault, with what it is sliced as
  meanwhile. Only where there is truly nothing does the card say "not set".

## Hierarchy: summaries, sections and disclosure

A panel's parts must read as what they are at a glance: the title, its
summary, its sections, its rows. Black text on white in one size does not
do it, and a person looks straight past a section in small grey capitals.
Every panel follows these, and the check by looking reads for them:

- **The summary** is a panel's total or state: Plates' time and grams for
  everything, Clashes' "1 to check · 2 expected", Filaments' reels and what
  they cost. It sits pinned under the title on a band of `--panel-2`, edge
  to edge, with a `--line` rule above and below, its lead in `--fg` (600
  weight for the word that names it) and the rest in `--muted`. One per
  panel; never a row of the list. No accent and no green: the band is a
  tone, not a meaning.
- **Sections.** A list in parts is in sections, and each section's header
  is plainly a header: a full-width button on a `--line` rule with 10 px
  of space above it, its disclosure chevron, its name in `--fg` at `--fs`
  and 600 weight, its count in a `--panel-2` chip in `--mono`, and its
  total, if it has one, at the right in `--mono` and `--muted`. A click
  opens or closes it. The main section starts open; the others start
  closed: Plates open, Print tests and Not allocated to a plate closed; To
  check open, Expected closed; each material in Filaments open. What the
  person opens or closes is remembered in their browser (localStorage, in
  a try/catch, so the page works without it), across projects. The small
  capitals stay for a panel's title and for the plate card's groups of
  figures, which do not fold; on the card each group after the first sits
  on a `--line` rule.
- **Disclosure.** Anything that opens and closes has a chevron that says
  which it is: right when closed, down when open, turning in 120 ms. Tree
  groups, sections and plates all have it. On a row the chevron is its own
  24 px target, before the row, so opening a plate to see its parts and
  picking the plate are separate clicks. A plate picked opens by itself;
  its chevron can close it again.
- **Numbers.** Plates are numbered 1 to N in their section, and print
  tests 1 to M in theirs, in `--mono` and `--muted` before the swatches.
  The card's title, `plynth plates` and `plynth open` use the same
  numbers, so "plate 2" means one plate to the person and the agent.
- **The foot.** What the list is for, rather than what it adds up to,
  sits pinned at the panel's foot over a `--line` rule, in `--muted` at
  11 px: the printer, bed and filament slots in Plates, the settings file
  in Project settings.
- **A count on the toolbar** goes in the button's label, "Plates (4)" or
  "Drawings (2)", so the number is there before the panel is opened. Plates
  counts plates, not print tests.

## Spacing and corners

- **Spacing** steps are 2, 4, 6, 8, 12 and 16 px.
- A panel has 8 px of padding. Its title, its text and the words in its
  full-width buttons all start 14 px from its edge, and so do the bars'.
- Panels are 12 px apart, and 12 px from the window's edge. The bars in the
  bottom stack are 6 px apart.
- **Corners:** `--r` 10 px for panels, `--r-btn` 8 px for buttons and inputs,
  `--r-sm` 6 px for tree rows and the hover tag, `--r-chip` 3 px for swatches
  and chips.

## Buttons

Every button is at least `--hit`, 32 px, square. Two places go down to
24 px, the floor WCAG 2.2 AA sets for targets: the Browser's rows, which are
26 px tall so a long tree fits, and Mark as expected under a clash, so the
list stays short.

| Kind | Looks | Where |
|---|---|---|
| Toolbar | 22 px icon over a 12.5 px label, at least 58 px wide; the labels go when the tools do not all fit across the window with them, and always below 560 px | The toolbar |
| Small | A row of an icon or chip and words, 1 px `--line` border, 32 px tall; or an icon alone, 32 px square | Flat, Front, Side, Face, Flip, Pick another, Copy reference, Reset lights, Slice all plates again; a picked part's motions in its details; Zoom out, Zoom in (icons alone) and Fit, on an open drawing's bar; the motion bar's pause or play (an icon alone) |
| Primary | An 18 px icon and words in 600 weight, centred, on `--go` in `--on-go`, 40 px tall, its edges 14 px in from the panel's like the text above it | Open in slicer, on the plate card: the only one on the page |
| Close and fold | A 14 px icon in a 32 px target, in `--muted` | The top right of a panel; the Browser's fold at its top left |
| Floating | An 18 px icon on a panel's ground | Undo, redo, Save the view as PNG, Save offline copy, Project settings, Filament library, Photos, Part details and Help, under the view cube. One that shows a panel is a switch, pressed while the panel shows |
| Menu row | A dot and words, full width | The Display menu |
| Segmented | Equal buttons side by side, one pressed | Theme |
| List row | Words left, a number right | Clashes, Plates, Filaments; a plate's parts under it, indented 16 px more. A row may take a second line in `--muted` at 11 px: why a plate is its own, a reel's brand. Its numbers then stack on the right |

A **chip** is the 10 px swatch inside a small button that names its colour:
an axis on Flat, Front and Side, violet and slanted on Face. On the plate
card a chip before a filament's name shows its colour. In the plate list a
plate's row starts with a chip for each filament, 2 px apart: up to four,
and past four, three and how many more ("+5"), so a row of eight
filaments stays one line.

**Settings** are a label in `--muted` over its control, full width, since a
printer's or a process's name is long and the column narrow. A change is
saved as it is made, with a line under them saying so; there is no Save.
A reel's details in Filaments are the same: a label over each field, saved
as it changes. A change to a reel someone else changed meanwhile, such as
the agent, is not saved; the panel shows the reel as it now is and says
so.

**The Plates panel**: its summary is the total of everything to print,
the time and grams with the spool share in brackets, and under it how
many plates and print tests that is, all with a `~` while any figure is
still rough. Its sections are Plates, Print tests and Not allocated to a
plate, each header with its count and, for the first two, its own total.
A plate's row is its chevron, its number, its filaments' chips and its
name, its time at the right. Under the name, in `--muted` at 11 px, a line
says why it is a plate of its own where its parts would have fitted on a
plate above it: "Own plate: blue PETG", or "Own plate for its filament"
where the name already says which. Its parts, when it is open, are
indented under the name. The printer is at the foot.

**The toolbar holds at most seven tools, and Plates and Drawings** when
the build lists print files or drawing sheets, after one separator. A new
tool goes in the Display menu, or replaces one.

States, the same on every kind:

- **Hover:** `--panel-2` fill and a `--line` border. The primary button
  keeps its green and moves 15 % towards `--fg`: darker in light, lighter in
  dark, so its label gains contrast.
- **Pressed** (`aria-pressed="true"`): `--accent` fill, `--on-accent` text.
  The clash line is the one switch that keeps its own colours when pressed
  and gains a stronger amber border, since amber is its message.
- **Disabled:** 35 % opacity, no hover, no pointer.
- **Focus:** see below.

## Panels

The model fills the window. Panels float over it in three places, and
nothing that stays open overlaps anything else that stays open:

- **The left column:** the Browser, or Plates in its place, then Clashes,
  then Filaments, the filament library, then Drawings, the build's drawing
  sheets, then Photos, the pictures taken with the iPhone. A reel picked in Filaments opens
  its details under its row, as a plate's parts open under it, rather than
  taking a place of its own: the library is a list that is edited, and
  the plate card keeps the foot of the right column.
- **The right column:** the view cube and its buttons, then Help, then the
  readout. In Plates, the plate card sits at its foot in the readout's
  place: the plate showing, or the part picked on it, its time, filament and
  settings, and Open in slicer. It takes the height it needs and Help gives
  way. **The project settings and the plate card take turns at the foot:**
  whichever was asked for last shows. The cog opens the settings in the
  card's place; picking a plate or a part, or closing the settings, brings
  the card back. The page reads left to right and down: pick a plate in the
  list, look at it in the middle, open it at the bottom right.
- **The bottom stack:** the note after a rebuild, the clash line, the explode
  bar, the motion bar, the section bar, then the toolbar.

**The motion bar** is Play's, as the explode bar is Explode's. Play opens
it, and so do dragging a part a joint moves and a motion's button in a
picked part's details; Play stays pressed while it is open, and Play again,
its × or Esc puts every part back and closes it. It reads left to right as
the person works: "Motion" and a menu of the motions, then the run button,
pause while Play runs and play when it does not; a slider for each of that
motion's joints, its name before it and its value after it in `--mono` and
`--muted`, the slider running between the joint's limits; then what the
pose clashes with, in `--warn` with the warning triangle, or "No clash" in
`--muted`. While Play runs, the menu follows the motion running and its
sliders move with it. Play's own controls go in this bar after the menu, so
choosing a motion to play and posing it by hand stay one place; a scrubber
would go beside the run button.

**Which stops keep the pose.** Pause, and touching a slider, the menu or a
moving part while Play runs, stop the run where it is: every part stays
where Play had it and the sliders are live there, so the hand carries on
from what the eye saw. The run button then plays on from that moment, until
anything is moved by hand; after that, or once a run has ended, it plays
from the start. A run that reaches its end puts every part back, since
every motion ends where the build puts it, and so do Play in the toolbar,
the bar's × and Esc, which close the bar.

**A moving part says so.** With the bar open, clicking a part a motion moves
picks it and shows that motion in the menu, stopped. Over a part a drag
would pose, the pointer is a grab hand (closed while dragging) and the hover
tag has a second line in `--muted` saying what a drag does, a word for each
of the motion's joints that can move. The word is the joint's label,
lower-cased, when the label is one word of two letters or more: a dial whose
joints are labelled Turn and Press reads "Drag to turn or press". A joint
with no label, or whose label is more than one word, has a digit or is a
single letter ("Left hinge", "Slide 2", "X"), gives its kind instead, since
such a label names the joint and would not read after "Drag to": "Drag to
turn", "Drag to slide", or "Drag to turn or slide". Each word comes once,
and three read "Drag to pan, tilt or press". A one-word noun such as "Lid"
still comes through as "Drag to lid", so a model labels a joint with what a
hand does to it. Neither the hand nor the line shows where a drag would not
pose: in Measure, choosing a Face, Isolate waiting for its pick, Plates or
Explode, or on the section's arrow. A picked part's details end with a small
button for each motion that moves it, named as the menu names it, with a
turn's arrow or a slide's; it opens the bar on that motion, stopped.

**The part details** (the readout, while Measure is off) are the one panel
whose × means "not this kind of panel": it hides the details for every pick,
not only this one, until Part details under the view cube shows them again.
A pick then only picks: the row lights in the Browser and the part in the
model. The choice is remembered in the browser as the Browser's fold is. Esc
still lets go of the pick, and leaves the details on. With them off, a
moving part's motion is still in reach without them: by dragging the part,
from the motion bar's menu, and by the hover tag, which says so. Measure's
readout is Measure's own and shows whichever way this is set.

**Photos** is a panel of thumbnails, two across, newest first, under a band
holding the count and Take photos. While a capture runs, a line says "Look at
your iPhone" (its lead in `--fg`, 600 weight); one that failed says why, in
`--warn`. A thumbnail picked opens its photo over the whole window, as a
drawing does, fitted, with a bar: its name, "3 of 6", newer and older (the
left and right keys do the same) and the ×; Esc goes back to the panel. The
panel asks for the list every second and a half while it is open, so a photo
shows however it was taken: the button, or the agent's `plynth photo`. The
agent's count, timeout and dry run have no control on the page: they are its
plumbing (agent to screen, no element needed).

**A dropped model** opens in a temporary full-window preview in the live
viewer. The 44 px header keeps the filename, a reminder that the preview is
not watched and **Back to model** above the viewer. Long names truncate.
The original model remains underneath with its camera and selection intact.

**A drawing** picked in Drawings is the one thing that covers the window,
the model and every panel, until it is closed: a sheet is read on its own,
and its numbers need the room. It lies on the stage on `--paper` with the
panels' shadow, and its bar is a panel at the top left, 12 px in: its title
(a menu of the sheets when there are several), "Redrawn 10:42" in
`--changed` once the build redraws it, Zoom out, the zoom in `--mono` and
`--muted` (100% is the sheet's own size), Zoom in, Fit and the ×. It opens
fitted below the bar with 24 px to spare. Scroll zooms at the cursor, any
drag pans, a double click zooms in; +, -, 0 or F, and the arrows do the same
from the keys, and the model's own keys do nothing meanwhile. Esc or the ×
goes back to the model and the panels as they were.

Both columns are one width, `--colw`, whatever is open in them, so opening a
panel never moves another. The columns end above the bottom stack, or run
to the bottom beside it when the window is wide enough for the toolbar to
fit between them. Panels in a column share its height and each scrolls
inside itself.

### When a panel's content is longer than its room

Every panel is planned for too much content, from a short window (1280 x
700) to a project of thirty plates and more:

- **The title row is pinned, and so is what belongs with it**: the
  summary band under it and the foot under the list (the Plates panel's
  printer, the settings' file line). Only the body between them scrolls.
- **The body shows that it scrolls.** A thin scrollbar in `--line`
  (`--muted` on hover) is always drawn, not only while scrolling, and the
  edge where more content continues fades into the panel: the bottom while
  there is more below, the top once scrolled. A body that fits shows
  neither. Give a scrolling body the class `scroll`; the page sets the
  fades as it scrolls, grows and is resized.
- **The next step is never scrolled away.** The plate card's Open button
  is pinned under its scrolling figures, and the card keeps room for its
  title, a line and the button before anything above it gets any.
- **Two panels in one column share it** and scroll each in itself; one
  never covers another. Where two would fight for the same place, the
  layout above says which shows (the settings and the plate card take
  turns).
- **Totals sit above the list they total**, pinned in the summary band,
  so the sum of forty plates is in view however far the list is scrolled.
  A section's own total is in its header, which scrolls with it.

- **Every panel has a ×** at its top right, and Esc closes the one opened
  last. The part details' × keeps them closed for later picks too, above. The Browser is always there, so it has a **fold** instead, at its top
  left, which shrinks it to its title for a narrow pane, and stays folded
  through reloads. The toolbar and the rebuild note have no ×, and say why in
  `data-no-close`: the toolbar is always there, and the note closes itself
  after nine seconds, or on a click.
- **Popovers** may overlay panels while they are open: the Display menu,
  the hover tag and the short notes in the middle of the view. The Display
  menu opens above the toolbar, closes on a click anywhere else, on Esc
  (before any panel) or on Display again, and scrolls when the window is
  short. Help is a panel, so it stays open beside the Display menu.
- **Presentation** hides the panels, toolbar, cube and hover label. Its one
  visible control, Exit presentation, sits 12 px from the top right, takes
  focus on entry and gives it back to Display on exit.
- A new panel goes in one of the three places. If none fits, the layout
  changes here first.

## Icons

Outline icons on a 24 px grid, 1.7 px stroke (2 px in close and fold), round
caps and joins, drawn in `currentColor`. Sizes: 22 px in the toolbar, 18 px by default, 15 px in tree
rows and the clash line, 14 px in close, fold and small buttons.

One icon per meaning, and one meaning per icon:

| Icon | Means |
|---|---|
| × | Close a panel, or stop what it does (Section, Explode; the plate card lets go of the part picked, then goes back to the assembly) |
| Bin | Delete: Remove reel, in a reel's details in Filaments, which asks for a second click. Never the × |
| Chevron | Fold or unfold: right when folded, down when open. On Expand all, under the Browser's title, the same for the whole tree: right while any group is shut, down (and Collapse all) when every group is open |
| Camera | Save the view as an image |
| Arrow out of a tray | Save an interactive offline copy of the whole model |
| ? in a circle | Help |
| Eye, eye struck through | Shown, hidden |
| Cube | A group in the Browser |
| Monitor | Display |
| House | Home view |
| Warning triangle | Needs checking |
| Two squares | Copy |
| A printer: a box with a nozzle over a print on its bed | Open the plate in your slicer |
| Cog | Project settings: the printer and its bed |
| A spool: a reel side on, with its strand run off along the bottom | The filament library |
| A magnifier with + or − | Zoom in or out, on an open drawing's bar |
| i in a circle | Part details: the picked part's size, surface area and volume |
| An arrow curving round | A motion that turns, on its button in a part's details |
| A line with an arrowhead at each end | A motion that slides, on its button in a part's details |
| Two upright bars | Pause, on the motion bar |
| A phone, upright, with its home bar | Photos: pictures taken with the iPhone. Never the camera, which saves the view |

The toolbar's own icons (Fit, Isolate, Explode, Play, Section, Measure,
Plates, and Drawings' sheet with a dimension line and a title block) each
mean their tool and appear nowhere else, but for Play's triangle on the
motion bar's run button, which is Play's own control. The printer is boxed so
it reads apart from Plates' bare nozzle. Never draw a slicer's or a printer
maker's logo: those are their trademarks, and Plynth names the app in words.

## Motion

- The camera turns in 380 ms and parts explode in 650 ms, both eased in and
  out. Tree and fold chevrons turn in 120 ms.
- A change of explode level moves each part in a straight line from where it
  is to its new place, in the same 650 ms and the same easing. Nothing closes
  first, and the explode bar never leaves the screen.
- While the camera is the explode's, it fits the parts as they are now, as
  closely as it can: the view direction stays, and the target and distance
  move, so the view centres on the spread in the free area clear of the
  panels, and what was in view with the parts together stays in view. It is
  never closer than the person's own view, and together it is exactly that
  again. It moves in step with the parts both ways: out as they spread or a
  level spreads them further, in as they close or a level or the slider
  spreads them less. Once the person
  orbits, pans or zooms, or a view button or undo moves it, the camera is
  theirs and the explode leaves it alone until the parts are together again.
  A rebuild's reload keeps it the explode's.
- Changed parts glow at full strength for two seconds, then fade over three.
- Play runs the motions in `viewer.json` at their own timing, and the motion
  bar's sliders move with it.
- A part posed by hand, by a slider or a drag, follows the pointer at once,
  with no easing: the hand is the animation.
- **With reduced motion** set in the system, the camera and explode jump
  straight to where they are going, and no CSS transition runs. Play still
  plays, since the person pressed it, and the changed glow still fades,
  since it is a colour, not movement.

## Focus and contrast

- Every button, input and menu can be reached with Tab and shows a 2 px
  `--accent` ring, 2 px outside it. While a drawing is open, what it covers
  is inert, so Tab moves only through its bar, and closing it puts the focus
  back on the row or button that opened it. Two things answer only to a pointer: the
  view cube, whose Home has a button and the H key, and the rebuild note,
  which Esc closes. Inside the Browser, a list and the
  Display menu, the ring sits inside the button, where scrolling cannot clip
  it, and turns `--on-accent` on a pressed one.
- Text passes WCAG AA, 4.5:1, in both themes, disabled controls aside, as
  WCAG allows. Hidden parts' names use `--muted`, which passes. As measured:

| Text on | Light | Dark |
|---|---|---|
| `--fg` on `--panel` | 16.2 | 13.2 |
| `--muted` on `--panel` | 5.9 | 6.9 |
| `--muted` on `--panel-2` | 5.2 | 5.8 |
| `--muted` on `--stage` ("units: mm") | 4.5 | 5.9 |
| `--on-accent` on `--accent` | 4.7 | 5.9 |
| `--accent` on `--panel` | 4.7 | 5.0 |
| `--measure` on `--panel` | 5.7 | 7.5 |
| `--warn` on `--warn-bg` | 5.5 | 7.7 |
| `--changed` on `--panel` | 5.0 | 8.3 |
| `--on-go` on `--go` | 5.1 | 7.4 |
| `--on-go` on `--go`, hovered | 6.1 | 8.2 |
| `--go` on `--panel` (the button's edge, 3:1 needed) | 5.1 | 6.2 |
| `--fg` on the picked row | 12.8 | 10.2 |

## Checking

Before each release:

```sh
node scripts/check-design.mjs
```

It fails, naming the line, on a colour literal in the CSS outside `:root`'s
token blocks or in a `style` attribute, on a font size under 11 px, on a
panel with no × or fold that does not say why in `data-no-close`, and on
the two dark token blocks differing. Its `EXCEPTIONS` list, empty today,
takes a colour literal that cannot be a token, with the reason.

The rest is checked by looking. Screenshot the page at 1600, 900, 600 and
480 px wide, in light and dark, with the Browser, Clashes, Help, the readout
and the bars open (the explode or motion bar, and the section bar), then with
a part posed into a clash in the motion bar, then again with the Display menu open, then with
Drawings open and a sheet open over it, fitted and zoomed in, then in Plates
with a plate showing, a part picked on it and the project settings open,
with Help open and without a slicer server behind the page, and read every
one. Then at 1280 x 700 with Help and the settings open together, and with
a project of thirty plates or more, scrolled part way: the totals and
titles stay, every scrolling body shows its bar and its fade, and Open is
on screen.

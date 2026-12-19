<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/gh/Pharkie/plynth@v1.0.0/assets/logo/plynth-beside-dark.svg">
    <img src="https://cdn.jsdelivr.net/gh/Pharkie/plynth@v1.0.0/assets/logo/plynth-beside-light.svg" alt="Plynth" width="320">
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
conversation, live.

**Send someone a 3D model they can explore. One file. Nothing to install.**

Save a [portable HTML copy](docs/command-line.md#plynth-share) with the model
and Plynth inside. Open it offline to turn the model around, pull the parts
apart and measure them.

In the film below (75 seconds, sound on), the agent is
Claude in its desktop app.

https://github.com/user-attachments/assets/66cf5271-d4f0-4f8a-a360-3139e0fbac13

I stopped modelling parts by hand in CAD. An AI coding agent now models them
for me as code in [build123d](https://github.com/gumyr/build123d), from my
caliper readings, measurements and photos, and the model lives in git like
the rest of my code. What I needed next was a way to look at what it built:
turn it over, hide parts, cut through it, measure it, watch the moving parts
move, and see it change every time the agent rebuilds. Plynth is that viewer,
built for working alongside an agent.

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

![An AI agent's chat on the left, Plynth on the right: here Claude, in the Claude desktop app](docs/claude-sidebar.jpg)

## AI-native and code-native

In a CAD app such as Fusion, SolidWorks or SolidCraft, the design lives in the
app's own file. Agents can work in some of them now: SolidCraft, an
open-source CAD app, has an MCP server so an agent can model in it while you
watch, and Fusion can be driven the same way. The agent then works the app
through its commands.

Plynth is built for keeping the model in code. That makes it AI-native: your
agent writes the model the way it writes any code, which is the kind of work
agents tend to do best. And it makes it code-native: the model is text in
your repository, and git keeps its history like any other code's.

- **Every change is a diff.** You can see what the agent changed, undo one
  change and keep the rest, or try an idea on a branch. To git, a CAD app's
  file is binary: it can say the file changed, never what changed.
- **The reasons sit beside the numbers.** Dimensions can live as named values
  in one file, each with a note saying where it came from: a caliper reading, a
  datasheet, a photo.
- **The model can check itself.** The build can test clearances, wall
  thicknesses and whether each print sits flat on the bed, every time it
  runs.
- **Nothing is locked in an app.** Any agent and any editor can work on it,
  and the build writes STEP, STL and 3MF for every other tool.

A model in code still needs a CAD window, and that is Plynth: beside the
chat, reloading on every build, with section, measure, clashes, motion and
print plates.

A CAD app is still the better tool for some jobs: shaping a part by hand,
joints that stop when parts collide, and drawings for a workshop. Open the
build's STEP in one when you need it. The code stays the design.

## From the model to what you print

A project of twenty print files rarely needs twenty prints. Press **Plates**
and the assembly gives way to the plates you will actually print: the parts
grouped onto the fewest beds of your printer, kept apart only where they
must be. Your agent decides the grouping, because it knows the project:
which parts are black, which need support, which is only a test.

A card gives each plate's print time and filament, at once as a rough
figure and then as Bambu Studio's own, sliced in the background, and says
whether you have that filament in stock. When the plate looks right, the
green **Open in Bambu Studio** opens it there with its parts in place and its
printer, process, filament and support settings already set.

For an X1 Carbon on macOS, you can keep Studio’s window closed. Use
[`plynth slice` and `plynth print`](docs/command-line.md#local-print-commands)
to slice locally, check the printer and open the job in Bambu Connect.
You review the plate and confirm **Send** there. Connect may use the cloud.

[From the model to what you print](docs/printing.md) has the whole of it.

## Why Plynth

There are good viewers already, [compared here](docs/comparison.md) for one
job: looking at a model that code, often an agent's code, keeps rebuilding.
Where Plynth fits:

- **One page and a small Node server.** No Python kernel, no VS Code.
- **It reads the files your build writes,** so an agent needs nothing but
  `export_gltf`.
- **It reloads after each build and keeps your view.**
- **Familiar CAD mouse controls and a view cube:** right-drag to orbit, middle-drag to pan, scroll to zoom, so it handles like the CAD you know.
- **A tree grouped your way,** with your own names, finishes and moving parts
  set in a small JSON file.
- **It works offline.** Everything the page needs comes in the package.

## Quick start

You need Node 18 or later and a browser.

```sh
npx plynth
```

Run it in your project's folder. It finds the model there or in `./out`,
serves the page on http://localhost:8740 and opens it; when an agent runs
it, it prints the address for the agent's browser pane instead. For a model
somewhere else, name its folder: `npx plynth path/to/out`. The folder holds an
`assembly.glb`, the model, and optionally a `viewer.json` for names,
finishes and motions. Both files are described in
[File formats](docs/file-formats.md).

Building a model in Build123D? Give your agent the [guide to building one
part at a time](docs/build123d.md) so a small edit only reruns the checks
it affects.

You can also open a file directly, for example `npx plynth lid.glb`.
See [exporting from another app](docs/file-formats.md#opening-a-model-from-another-app)
for glTF, STL, OBJ and 3MF, or [CAD files and live designs](docs/command-line.md#cad-files-and-live-designs)
for STEP and SolidCraft.

### With an AI agent

The agent needs no plugin or API: its build script writes the two files and
Plynth watches them. Point the agent at
[File formats](docs/file-formats.md), whose sections on `assembly.glb` and
`viewer.json` are written for it, and leave `plynth` running. Each rebuild
reloads the page and keeps the camera, the parts you hid, the section and the
style.

The agent can look at its own work too. After each rebuild it can run
`plynth shot`, which draws the model to a PNG with nobody at the screen, and
then open the picture:

```sh
npx plynth shot ./out --view top --out top.png
```

`plynth clashes` gives it the parts that overlap, and `plynth plates` the
print plates. [The command line](docs/command-line.md) has every command and
option.

To show the agent a place on the model, click it, press C and paste.

## Features

- [**Section**](docs/features.md#section): cut across any axis, or at a face
  you click.
- [**Explode**](docs/features.md#explode): spread the parts out from the
  centre, one level of the tree or all of them.
- [**Measure**](docs/features.md#measure): a face, an edge or a vertex, or the
  exact minimum distance between two.
- [**Clashes**](docs/features.md#clashes): every pair of parts whose solids
  overlap, and how deep, and where a motion makes more, such as a lid meeting
  its hinge at -72°.
- [**Point at a spot**](docs/features.md#point-at-a-spot): one line for the
  agent's prompt, saying where you clicked.
- [**Visual styles**](docs/features.md#visual-styles): shaded, with edges,
  X-ray or wireframe.
- [**Studio Render**](docs/features.md#studio-render): soft shadows and finished materials
  such as metal, glass and wood, under lights you set.
- [**Play and pose**](docs/features.md#play-and-pose): the moving parts slide
  and turn as `viewer.json` sets them, or you move each joint by hand, within
  its limits, and see what it hits.
- [**Plates**](docs/printing.md): the fewest plates for your printer, each
  with its time, filament and settings.
- [**Filament library**](docs/filaments.md): the reels you own, and whether
  each plate's filament is in stock.
- [**Drawings**](docs/features.md#drawings): the sheets your build draws, such
  as a part's dimensioned views, to zoom into and read.
- [**Versions**](docs/features.md#versions): several folders at once, with a
  menu to switch.
- [**Capture**](docs/features.md#pictures) saves PNGs and MP4s. Combine a
  turntable rotation with moving parts and an exploded view, in the viewer
  or through `plynth shot`.
- [**Shows what changed**](docs/features.md#shows-what-changed): after a
  rebuild, the parts that changed glow for a few seconds.
- [**Light and dark**](docs/features.md#light-and-dark) themes, following
  your system.

## Documentation

- [Features](docs/features.md): what Plynth does and its limits.
- [From the model to what you print](docs/printing.md): the plates, the card
  with each plate's time and filament, and opening a plate in Bambu Studio.
- [File formats](docs/file-formats.md): `assembly.glb`, `viewer.json` and
  `plynth.json`, written for your agent to read.
- [Filament library](docs/filaments.md): the file of reels you own,
  `plynth filaments`, and how a plate's filament is matched to a reel.
- [The command line](docs/command-line.md): serving the page, and
  `plynth shot`, `clashes`, `plates`, `open`, `settings` and `drawings`.
- [How Plynth compares](docs/comparison.md): CAD apps such as Fusion,
  SolidWorks and SolidCraft, and the viewers made for code CAD.
- [Working on Plynth](docs/development.md): running it from a clone, the
  page's design rules and checks, and updating three.js.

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

Autodesk and Fusion are trademarks of Autodesk, Inc. SOLIDWORKS is a
registered trademark of Dassault Systèmes SolidWorks Corporation. Plynth is
not affiliated with or endorsed by either.

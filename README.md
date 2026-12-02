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
agent, and offered as an alternative to the viewers in
[How Plynth compares](docs/comparison.md).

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

![The example model in Plynth](docs/screenshot.jpg)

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
- **From the model to what you print:** the fewest plates for the project,
  each with its time, filament and settings, and one click to open it in
  Bambu Studio ready to print.
- **It works offline.** Everything the page needs comes in the package.

## Quick start

You need Node 18 or later and a browser.

```sh
npx plynth ./out
```

That serves the page on http://localhost:8740 and opens it, or, when an
agent runs it, prints the address for the agent's browser pane. `./out` is any
folder holding an `assembly.glb`, the model, and optionally a `viewer.json`
for names, finishes and motions. Both files are described in
[File formats](docs/file-formats.md).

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
  overlap, and how deep.
- [**Point at a spot**](docs/features.md#point-at-a-spot): one line for the
  agent's prompt, saying where you clicked.
- [**Visual styles**](docs/features.md#visual-styles): shaded, with edges,
  X-ray or wireframe.
- [**Render**](docs/features.md#render): soft shadows and finished materials
  such as metal, glass and wood, under lights you set.
- [**Play**](docs/features.md#play): the moving parts slide and turn, as
  `viewer.json` sets them.
- [**Plates**](docs/printing.md): the fewest plates for your printer, each
  with its time, filament and settings.
- [**Filament library**](docs/filaments.md): the reels you own, and whether
  each plate's filament is in stock.
- [**Versions**](docs/features.md#versions): several folders at once, with a
  menu to switch.
- [**Pictures**](docs/features.md#pictures): save the view as a PNG, or have
  the agent draw one with `plynth shot`.
- [**Shows what changed**](docs/features.md#shows-what-changed): after a
  rebuild, the parts that changed glow for a few seconds.
- [**Light and dark**](docs/features.md#light-and-dark) themes, following
  your system.

## Documentation

- [Features](docs/features.md): every feature in full, what Plynth is for,
  what it is not, and what is planned.
- [From the model to what you print](docs/printing.md): the plates, the card
  with each plate's time and filament, and opening a plate in Bambu Studio.
- [File formats](docs/file-formats.md): `assembly.glb`, `viewer.json` and
  `plynth.json`, written for your agent to read.
- [Filament library](docs/filaments.md): the file of reels you own,
  `plynth filaments`, and how a plate's filament is matched to a reel.
- [The command line](docs/command-line.md): serving the page, and
  `plynth shot`, `clashes`, `plates`, `open` and `settings`.
- [How Plynth compares](docs/comparison.md): Fusion, OCP CAD Viewer, Yet
  Another CAD Viewer and generic glTF viewers.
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

Autodesk and Fusion are trademarks of Autodesk, Inc. Plynth is not affiliated
with or endorsed by Autodesk.

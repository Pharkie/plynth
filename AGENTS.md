# Working on Plynth with Codex

Read CLAUDE.md alongside this file. Keep Claude Code's instructions, hooks and
worktrees intact. This repo owns the shared viewer. The projects using it
own their Python geometry, dimensions, checks and print outputs. A problem
found in a model can lead to a viewer fix here. Reproduce it with a small
fixture and keep project-specific geometry and private data out of this repo.

## Model selection

- Use **Astra 6.3 at Standard speed** for complex modelling, mechanical
  design and demanding geometric reasoning, including fit and motion.
- Use **Sol** for routine code changes, refactoring, documentation and
  straightforward fixes.
- If the session cannot switch models or speed, flag the recommended
  setting to the user. Never claim a switch without confirmation.

## Coordinate before editing

- Check git status, recent commits and git worktree list. Check again before
  handing off. Leave other sessions' branches, changes, servers and build
  folders alone. Never stage unrelated work or regenerate tracked examples
  as a side effect of testing.
- Work may come from more than one Beads queue. Resolve the owning project
  from the brief and ticket. Use its configured BEADS_DIR and read its
  .beads/PRIME.md. Codex does not inherit Claude's SessionStart hook.
  At start and after compaction verify with `bd where`, run `bd prime` when
  configured, then check `bd --readonly list --status in_progress --limit 0`,
  `bd ready` and `bd show ID`. Check for overlapping work across projects.
  A missing workspace here is no reason to initialise a competing database.
- For assigned work set a distinct BEADS_ACTOR, use `bd update ID --claim`
  and stop on a conflicting claim. Append progress with `--append-notes`.
  Record discoveries and skipped work as linked beads. Follow the queue's
  decision process. For orchestrated work finish with a REPORT comment and
  leave closure to the orchestrator. With no ID, follow the brief and the
  queue's rules. Never take a nearby ticket just to log a session.
  Avoid `bd edit` and `bd setup claude`.

## Build and inspect

- Use **Python 3.14** for Python work here until the pinned Build123D stack
  supports 3.15. Never use 3.13. Verify the interpreter. Use
  `uv run --python 3.14 --with-requirements requirements.txt python model.py`
  in a model project with that entry point. Respect each project's pin.
  If a dependency lacks a compatible build, report it and continue with
  existing exports. Never silently change Python or upgrade Build123D.
  Claude's upgrade notification hook does not run in Codex.
- The small example pins Build123D 0.14.0. Its generator writes beside
  itself, including when run from another directory. To exercise it safely
  from the repository root, use a disposable copy and check each step.

```sh
scratch=$(mktemp -d)
cp example/make_example.py example/requirements.txt "$scratch/"
uv run --python 3.14 --with-requirements "$scratch/requirements.txt" python "$scratch/make_example.py"
bin/plynth --no-open "$scratch/out"
```

- For an existing export use `bin/plynth --no-open example/out` or supply
  the model's output directory. Node 18+ runs the CLI without npm install.
  Use a free PORT if 8740 is occupied. Open the printed URL in Codex's
  in-app browser for inspection. Keep it in the background unless asked to
  show it. Pass --no-open explicitly because the CLI detects Claude and
  Gemini automatically. Stop only servers you started for testing.
- bin/plynth serves localhost and runs the CLI. viewer/index.html loads
  the model with vendored Three.js. viewer/*.mjs handles drawings, images
  and plates. lib/ handles project settings, meshes, slicer integration,
  filament and photos. See docs/command-line.md and docs/file-formats.md.
  Keep one shared viewer. Add new parts through model data.
- Build a nested Compound tree in millimetres, Z up, with a single root,
  unique stable labels, parent-prefixed child names and coloured leaves.
  Export assembly.glb with export_gltf(..., binary=True). Write optional
  viewer.json **last** to trigger reload. Without it the page watches the
  GLB. Put labels, finishes, kinds, frame, motions, joint limits, drawings
  and print references in generated data. Preserve user-owned plynth.json.
- Inspect the loaded tree, scale and actual geometry. From a second shell
  use `bin/plynth shot OUT --section z=20 --out /path/to/cut.png` with a
  suitable plane and writable scratch path. Compare isolated, exploded,
  orthographic and posed views. Run `bin/plynth clashes OUT --json` and
  `bin/plynth clashes OUT --motions` for moving assemblies. Review expected
  contacts separately. If headless Chromium cannot launch, inspect the
  live page and report which automated checks remain unverified.

## Modelling in the owning project

Read its own instructions and, where available, ~/.claude/modelling-guide.md
before modelling for print. Check existing designs, manufacturer drawings,
photos and measurements. Agree scope, material and print orientation.
Keep dimensions in one parameter file with provenance, ranges and visible
guesses. Use generated dimensioned sheets for measurement requests.
For Build123D projects follow [the modular build guide](docs/build123d.md).
Use one module per printed part and purchased dummy. Share parameters and
helpers. Key shapes and passing checks on their actual inputs. Verify a
real file edit in separate processes and run all checks before merging.
Keep these rules in the owning project's agent instructions. Check
whether a partial build also refreshes the assembly.

Check solid validity, dimensions, walls, fits, assembly order and clearance
through full travel. Prove new checks fail on a deliberate bad case in
isolation, then pass on the correct geometry. Inspect exported meshes and
sliced layers. Keep STEP in design coordinates and lay out STL and 3MF for
printing. Track guesses, placeholders and untested interfaces in Beads.
Audit the whole assembly before claiming print readiness. Use small test
prints for uncertain fits. A clean render cannot establish physical fit.

## Changing the viewer

Read docs/design-system.md first. Before committing run
`node scripts/check-design.mjs` and `node scripts/check-syntax.mjs`,
then load a real model and read the console. Check it gets past “Loading
the model”. Run relevant scripts/check-*.mjs tests. See docs/development.md
for the full release workflow, browser tests, Node 22 requirements and
screenshot review. Include check-photos.mjs for photo changes.

Read docs/brand.md before naming or showing Plynth. Describe it as a free,
open-source viewer for 3D models built in code by AI agents, beside the
agent's chat. Never call it a browser viewer. Generate logos and the favicon
with brand/logo.py. Releases go on GitHub. Publish to npm only at a major
release.

## Printing on Bambi

Default to local `plynth slice` and macOS Bambu Connect for printing.
Confirm the job may go via the cloud. Follow the shared preflight rules
with `~/.local/bin/bambi-preflight FILE.gcode.3mf --slot A2 --plugin`
using the intended slot. Show the image, report movement and blind spots,
and confirm clearance. Use `plynth print FILE.gcode.3mf --slot A2` for
the handoff. Review its fresh frame too. If already imported, refresh
preflight without importing again. Adam verifies the printer, job, plate
and AMS mapping and presses Send once. Match the live job before reporting
progress. Never automate clicks or retry an uncertain send. Use direct
LAN sending only when explicitly requested.

## Opening Bambu Studio

When asked to open a print project, verify the intended Bambu project
with `unzip -tq "$project"`, then use `open -a BambuStudio "$project"`
on macOS with the absolute path to the prepared .3mf. Open the complete
slicer project with its layout and settings. Leave starting the print to
the user unless explicitly asked. If only the launch is confirmed, say so.

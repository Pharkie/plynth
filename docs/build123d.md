# Building a model one part at a time

Use this layout for Build123D projects viewed in Plynth. Make a change
to a lid and you should be able to print the new lid and check its fit
without rebuilding the circuit board. Plynth displays the exports. The
project's Python build decides what to rebuild and retest.

## Instructions for your agent

Copy this into the model project's agent instructions so it applies in
future sessions, including sessions outside the Plynth checkout.

> Keep each printed part and each bought part's dummy in its own module.
> Share dimensions in params.py and put reusable geometry in helpers.
> Give the build a part selector. Key shapes and named checks on the inputs
> they actually use. Reuse passing checks only. Prove the selection with
> a real file edit in a fresh Python process. Run the full build with all
> checks before every merge. See Plynth's docs/build123d.md.

## Start with the parts

Use the project's pinned Python and Build123D versions in one persistent
environment. Keep a small entry point and stable part names. For example,
a controller with two identical keys could use this layout.

```text
model.py             select parts, run checks and write exports
params.py            dimensions, sources, uncertainties and tolerances
geometry.py          shared operations such as a clearance hole
parts/case.py        printed case
parts/lid.py         printed lid
parts/key.py         one design placed twice
parts/board.py       bought board and connector envelopes
checks.py            named checks and their inputs
build_cache.py       dependency keys and stored results
```

Make part builders lazy. Importing a module or listing the checks should
never construct every solid. Build each distinct shape once per set of
arguments. Give each caller a private copy before assigning a label,
moving a part or meshing it. Keep stable assembly labels for each instance.

For an existing model, time a cold and a warm full build first. Record
construction, checks, meshing, file writing and slicing separately. Move
one part at a time and compare the old and new exports before optimising.
Check dimensions, mesh distances, fit and motion. Two meshes can represent
the same surface with a different triangle order.

## Declare what each check uses

The selected part chooses the files to write. Changed inputs choose the
checks to run. For example, a new lid can affect a check against the board
even though the board itself has stayed the same.

| Check | Direct inputs | Taller lid rib | Moved board connector |
| --- | --- | --- | --- |
| Lid wall | Lid, minimum wall | Run | Reuse |
| Lid fit | Lid, case, fit allowance | Run | Reuse |
| Connector clearance | Lid, board, clearance | Run | Run |
| Board mounting holes | Case, board, hole allowance | Reuse | Run |

This example uses whole-part keys. Record finer inputs if a check only
needs a particular feature. Include the check's own code and settings in
its key, and the keys of every shape it receives. Resolve those keys
**before** constructing the solids. On a hit, replay the original notes.
On a miss, build the required inputs and run the check. A failure stops
the build and invalidates any previous pass for that key.

A shape key covers the builder, arguments, helper code reached through
other modules, the values of the parameters read, external inputs such
as STEP files by content, and the relevant tool versions. Include mesh
settings in mesh keys. Keep keys stable across worktrees. Save complete
results atomically and treat a missing or damaged entry as a miss.

Use explicit dependencies or a tested dependency walk. Follow local
imports inside functions as well as imports at module level. Follow
parameter reads inside helpers too. A helper that reads one wall limit
should depend on that value alone. Hashing all of params.py there can
silently turn a lid edit into a whole-model rebuild. Declare dynamic
lookups explicitly. When an input is uncertain, rerun the check.

## Build and inspect

These are example commands for a project that implements this interface.
The Python script owns `--only`. Point Plynth at the output you just built.

```sh
python model.py
plynth out
python model.py --only lid
plynth out/lid.glb
```

Write the selected preview and its printable files. Run the relevant
mesh, thin-wall and slice checks on the files actually written. Preserve
unrelated files. Say whether the assembly and plates are current. For a
complete refresh, write [assembly.glb](file-formats.md#assemblyglb) and
its companion files, then publish viewer.json last. Keep user choices in
plynth.json intact.

## Prove the build is selective

1. Use a disposable checkout and a clean cache. Run a full build. Record
   the time, checks run, notes and output files.
2. Rerun a targeted build in a fresh process. Confirm unchanged checks
   are reused and unrelated files keep their timestamps.
3. Edit a real dimension in params.py on disk. Start a new process and
   run the targeted build again. Compare the names of the checks run and
   reused with a table like the one above. Record elapsed time separately
   from time waiting for a build slot.
4. Change an imported helper and replace an external part file in turn.
   Verify dependent keys change. Introduce a deliberate collision in
   isolation. Verify it fails twice, then restore the correct geometry.
5. Before merging, run the whole build with check reuse disabled. Compare
   the targeted output with the same part from the full build. Check the
   assembled model, motion, print orientation and sliced layers.

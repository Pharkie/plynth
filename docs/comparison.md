# How Plynth compares

There are good tools already. This is how they compare for one job: looking
at a model that code, often an agent's code, keeps rebuilding.

| | Good at | Less suited to this job because |
|---|---|---|
| Autodesk Fusion, including its free personal licence | Everything: editing, exact measuring, real rendering | It is a heavy app, and each rebuild means importing the STEP again |
| [SolidCraft](https://github.com/tangency-labs/solidcraft) | An open-source parametric CAD app with an MCP server, so an agent can model in it while you watch | The agent models in SolidCraft's own commands and files, not in the code CAD it already uses; a model built in build123d or CadQuery comes in as an imported STEP |
| OCP CAD Viewer | The established build123d and CadQuery viewer, with exact measuring, explode, animation and a studio render | It runs in VS Code or as a Python server, and your script sends each model with `show()` |
| Yet Another CAD Viewer | Browser viewing with clipping, explode and measuring | Live updates need its Python server running with your script |
| Generic glTF viewers | A quick look at one file | You drop the file in again after every build, and most have no section, measure or motion |

OCP CAD Viewer's studio render is better than Plynth's today.

Where Plynth fits is under [Why Plynth](../README.md#why-plynth) in the README.

Autodesk and Fusion are trademarks of Autodesk, Inc. Plynth is not affiliated
with or endorsed by Autodesk.

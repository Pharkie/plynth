# How Plynth compares

Two kinds of tool overlap with Plynth: CAD apps, some of which an agent can
now drive, and the viewers made for code CAD.

## CAD apps

A CAD app keeps the design in its own file, and an agent that models there
works through the app's commands. With Plynth the design is your build's
code, kept in git, and Plynth shows what it builds.
[AI-native and code-native](../README.md#ai-native-and-code-native) in the
README says what that gives you.

A CAD app is still the better tool for shaping a part by hand, for joints
that stop when parts collide, and for drawings. Your build's STEP opens in
any of them.

| | Good at | Compared with code and Plynth |
|---|---|---|
| Autodesk Fusion, including its free personal licence | Everything: editing, joints, drawings, exact measuring, real rendering | The design is a Fusion document. A model from code comes in as a STEP, imported again after each rebuild |
| SolidWorks | Mechanical design: parts, assemblies, simulation and drawings | Windows only, with a paid licence, and the design is a SolidWorks file |
| [SolidCraft](https://github.com/tangency-labs/solidcraft) | An open-source parametric CAD app with an MCP server, so an agent can model in it while you watch | The agent models through SolidCraft's commands, and the design is a SolidCraft document, which git sees as binary. A model built in build123d or CadQuery comes in as a STEP, and Update Links brings in each rebuild |

## Viewers for code CAD

These show a model that code, often an agent's code, keeps rebuilding, which
is Plynth's job too.

| | Good at | Less suited to this job because |
|---|---|---|
| OCP CAD Viewer | The established build123d and CadQuery viewer, with exact measuring, explode, animation and a studio render | It runs in VS Code or as a Python server, and your script sends each model with `show()` |
| Yet Another CAD Viewer | Browser viewing with clipping, explode and measuring | Live updates need its Python server running with your script |
| Generic glTF viewers | A quick look at one file | You drop the file in again after every build, and most have no section, measure or motion |

OCP CAD Viewer's studio render is better than Plynth's today.

Where Plynth fits among them is under [Why Plynth](../README.md#why-plynth)
in the README.

Autodesk and Fusion are trademarks of Autodesk, Inc. SOLIDWORKS is a
registered trademark of Dassault Systèmes SolidWorks Corporation. Plynth is
not affiliated with or endorsed by either.

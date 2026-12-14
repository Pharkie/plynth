# Working on Plynth

- When building a Build123D model for Plynth, follow [the modular build
  guide](docs/build123d.md). Use one module per part, track shape and check
  inputs, prove selective rebuilds across processes and run every check
  before merging. Keep the build in the model project.

- Before changing the viewer page, read `docs/design-system.md`. Run
  `node scripts/check-design.mjs` and `node scripts/check-syntax.mjs` before
  committing, then load the page in a browser and read its console: a page
  that passes every check can still stop at "Loading the model".
- Before naming or showing Plynth anywhere (the README, release notes, a post,
  a picture, the film), read `docs/brand.md`. It has the logo files, the
  colours, the type, and the three lines: "Say it. See it. Print it.", "A 3D
  model viewer for AI agents" and "Talk it into shape".
- The logo files and the favicon are made by `brand/logo.py`. Never edit them
  by hand.
- Describe Plynth as a free, open-source viewer for 3D models built in code by
  AI agents, beside your agent's chat. Never call it a browser viewer.
- Releases go on GitHub. Publish to npm only at a major release.

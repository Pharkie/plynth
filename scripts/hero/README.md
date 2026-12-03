# The README's main picture

`docs/claude-sidebar.jpg` shows the Claude desktop app: the chat on the left,
Plynth in the app's browser pane on the right. The chat and the pane's tab and
address bar stay as they are, kept in `docs/hero/`. Plynth's half is drawn
fresh each time, so the picture shows the page as it is now.

```sh
scripts/hero/make.sh
```

Run it after any change to how the page looks, and commit the new
`docs/claude-sidebar.jpg`. `node scripts/docs-shots.mjs` runs it too, with the
docs' other screenshots, before each release: see Releasing in
`docs/development.md`.

It needs `uv`, Node and Chrome (or Chromium, Edge or Brave), and the sofa
console's model in `~/dev/sofa-panel-tab5/enclosure/out`; give another folder
as the first argument. It serves this checkout's page on port 8744 (set `PORT`
for another), opens it in headless Chrome at the pane's size and twice its
pixel density, with the Cable key picked, takes a screenshot of the whole page
and shrinks it into place. A frame whose model came out blank is taken again.

The view, the part picked and whether the clash line shows are set at the top
of `make.py`. The page reads them from its address: `view`, `zoom`, `pan` and
`pick`.

`docs/hero/` was cut once from the original screenshot with
`scripts/hero/make.sh --crop ORIGINAL.png`. Do that again only for a new
screenshot of the app: measure where its pane starts and its pixel density
again first (`PANE_X`, `PANE_Y` and `SCALE` in `make.py`), and check the crop
for anything private.

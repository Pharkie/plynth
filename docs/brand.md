# Plynth's brand

The name, the logo and the lines, and how to use them. Agreed in December
2026. Use this file whenever Plynth is named or shown: the README, the
viewer, a release, a post, a film, a sticker. The page's own colours and
controls are in [design-system.md](design-system.md).

<p>
  <img src="../assets/logo/plynth-beside-light.svg" alt="Plynth, on light" width="320">
  &nbsp;
  <img src="../assets/logo/plynth-beside-dark.svg" alt="Plynth, on dark" width="320">
</p>

## The three lines

| | Text | Where |
|---|---|---|
| Name | Plynth | Everywhere. A capital P. The full stop belongs to the logo, never to running text |
| Line | Say it. See it. Print it. | Under the logo. It is what using Plynth is like, and its three verbs are the film's three acts |
| Descriptor | A 3D model viewer for AI agents | Under the line, wherever the reader may not know Plynth yet. It says 3D, which the line does not |
| Title line | Talk it into shape | Only where the context is already set: the README's opening heading, the film's title ("Plynth: talk it into shape"), the first line of a post with the film or a picture under it |

The name, the line and the descriptor appear together in three places: the
README header, the card GitHub shows when the repository's link is shared,
and the film's end card, followed there by "Free and open source · npx
plynth".

The longer description, for npm, GitHub's About box and the README's first
paragraph, is the positioning sentence: a free, open-source viewer for 3D
models built in code by AI agents, beside your agent's chat. Lead with free
and open source and with the agent beside it. Never call Plynth a browser
viewer: being beside the agent is the point, and "browser" throws it away.

## The logo

The primary logo is the plinth mark beside the word. Use the files; never
type the word in a font or rebuild the logo from parts.

| File | Use |
|---|---|
| `assets/logo/plynth-beside-light.svg`, `-dark.svg` | The primary logo. README, film, social card, anywhere wide |
| `assets/logo/plynth-stacked-light.svg`, `-dark.svg` | Square spaces: an avatar, an app icon with its name, a sticker |
| `assets/logo/plinth-mark-light.svg`, `-dark.svg` | The mark alone, where the logo would be smaller than its minimum |
| `assets/logo/favicon.svg` | The browser tab. The light mark, and the dark one when the browser is dark |
| `assets/social-card.png` | The card GitHub shows when the repository's link is shared, 1280 x 640: the logo, the line, the descriptor and "Free and open source · npx plynth" on the left, Plynth with the sofa console on the right. Uploaded by hand in the repository's Settings > General > Social preview. [The social card](#the-social-card) says how to rebuild it |

Light files go on light grounds and dark files on dark. On GitHub, give both
through `<picture>` with `prefers-color-scheme`, as the README header does,
and link them through jsDelivr at a release tag so the npm page shows them
too.

### Size and space

- Clear space: the cube's width on every side.
- Smallest: the primary logo 120 px wide, the stacked one 64 px. Below that,
  the plinth mark alone.
- The favicon is the same drawing as the mark. It reads as a cube on a
  plinth at 32 px and as a blue cube on a line at 16 px, which is enough.

### Never

Stretched, set in capitals, given a shadow or an outline, put straight onto
a busy photograph, recoloured, redrawn, or with the mark on the right of the
word.

## The plinth mark

A cube on a plinth, drawn in true isometric. Call it "the plinth mark".

The plinth is Fraunces' own foot serif and its bracket, built out in 3D, and
the cube stands where the letter l's stem would. So the mark and the word
share their shapes as well as their colours: the bracket under the cube is
the bracket under every stem in the word.

- The plinth reaches 0.27 of the cube's width past it on each side.
- Its foot is 0.065 of the cube's width thick: a touch heavier than the type,
  so it survives at small sizes.
- Its bracket rises 0.62 of that overhang up into the cube.
- In the primary logo the mark is 1.42 times the capital height, its foot on
  the baseline, 0.4 of the capital height from the P. In the stacked logo it
  is centred above the word at 2.3 times the capital height.

## Colours

The cube and the full stop are Plynth's blue: the thing you made. The word
and the plinth are the ink: the name it stands on.

| | On dark | On light |
|---|---|---|
| The full stop, and the cube's left face | `#4f8ff7` | `#2f6fe0` |
| The cube's top and right faces | `#9cc0ff`, `#2c63cf` | `#7aa5f5`, `#1d4aa8` |
| The word | `#f3ead7` | `#17191c` |
| The plinth's top, left and right faces | `#f3ead7`, `#c8bea9`, `#988f7e` | `#4a4e55`, `#17191c`, `#000000` |
| The ground the logo was drawn for | `#14161a` | `#ffffff` |

The blue is the viewer's `--accent` token, the same two values. If one
changes, change the other in the same commit.

## Type

| | Face | Settings |
|---|---|---|
| The word | Fraunces, by Undercase Type | Weight 700, optical size 144, softness 0, wonky off, letter-spacing -0.02 em, capital P |
| The line | Fraunces | Weight 600 |
| The descriptor | Inter | Weight 500 |

Where those faces cannot be used, as in a README, the line is set bold and
the descriptor plain.

## Changing the logo

`brand/logo.py` draws every logo file from Fraunces' outlines and from
geometry tied to the typeface's measurements, and writes the favicon into
`viewer/index.html`. Change the script, never the SVGs, then run:

```
uv run --with fonttools --with uharfbuzz python brand/logo.py
```

Fraunces is in `brand/fonts/` under the SIL Open Font License, with the
licence beside it.

## The social card

`brand/social-card.html` is the card, and `brand/social_card.py` renders it
to `assets/social-card.png` with headless Chrome:

```
uv run --with websockets python brand/social_card.py
```

It needs the network for Inter. It stops if a font does not load, or if any
text comes within 40 px of an edge, because GitHub crops the edges in some
previews. The right half is `brand/social-card-console.jpg`. To draw it again
from the page as it is now, with the sofa console's model, add `--picture`
(and `--with pillow`). GitHub keeps its own copy of the card, so upload each
new PNG again in Settings > General > Social preview.

## What was tried and dropped

So the same ideas are not proposed again without their reasons.

- The old mark, a grey slab under a blue cube, until 0.9.5. It was in its own
  style beside a word in another, and the grey slab turned to mud at 16 px.
- The word alone. Too easily a gallery or a studio: nothing in it says 3D.
- The word standing on a plinth rule with the cube as its full stop. The y's
  tail broke the rule, the cube was too small to read as 3D, and the word
  looked underlined, like a link.
- Gloock and Instrument Serif for the word. Fraunces was the only one of the
  three that stayed sturdy small. Lower case started on two descenders and
  sank below its line.
- "See what your agent is building" as the descriptor. It never said 3D.
- "Chat on the left, model on the right" as the opening heading. It stays in
  the README's first paragraph, where it describes the layout.
- "Your agent builds it. Plynth shows it." Too literal.
- "Say it. See it. Sorted." Too close to a well-known rail safety slogan.

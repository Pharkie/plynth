# Filament library

The reels of filament you own, in one file that every project reads:
`~/.config/plynth/filaments.json` (under `XDG_CONFIG_HOME` if you set it,
`%APPDATA%\plynth` on Windows, or wherever `PLYNTH_FILAMENTS` points). The
spool button by the view cube opens the Filaments panel, which lists the
reels by material and edits them: how much is left, the details of each,
adding a reel and removing one. Each plate's card says whether its filament
is in the library. Your agent can read and edit the same file, directly or
with `plynth filaments`:

```sh
plynth filaments                          # the reels, by material
plynth filaments --json                   # the same, for a script
plynth filaments set ID left=40           # change a reel
plynth filaments add material=PETG colour=Black hex=#1A1A1A
plynth filaments remove ID
plynth filaments --import ORDERS.json     # add the reels a list of orders brought
```

The file is a list of reels. Every field is optional, and Plynth keeps any
it does not know:

```json
{
  "reels": [
    {"id": "r1a2b3c4d", "material": "PETG", "colour": "Black", "hex": "#1A1A1A",
     "brand": "Acme", "product": "Matte PETG", "price": 11.89, "currency": "GBP",
     "link": "https://example.com/black-petg", "bought": "2026-11-27",
     "left": 60, "weight": 1000, "notes": "Opened for the panel"}
  ]
}
```

| Field | What it is |
|---|---|
| `id` | Plynth gives each reel one when it first writes the file |
| `material` | PLA, PETG and so on. PLA+ counts as PLA when matching a plate |
| `colour` | The colour's name, as on the reel |
| `hex` | Its colour as `#rrggbb`, or a list of them for a reel of more than one colour |
| `pattern` | With a list of colours: `"bands"` for colours side by side, such as a tri-colour silk, or `"gradient"` for one that fades along the reel |
| `brand`, `product` | Who made it and what they call it |
| `price`, `currency` | What it cost, and `GBP`, `EUR`, `USD` and so on |
| `link` | Where to buy it again |
| `bought` | The date, as `2026-11-27` |
| `left` | How much is left, 0 to 100 per cent, or `null` when not known |
| `weight` | Grams of filament on it when new; 1000 if not given |
| `notes`, `source` | Anything else, and where the entry came from |

A plate's filament is in stock when a reel has the same material and either
the same colour name or a shade within 5 in CIELAB, which is about twice
the smallest difference the eye can see. A reel that is used up (`left`
0) does not count. A reel of several colours matches only by its name.
Anything less certain is "No match", with the closest reel named, so the
card never claims stock it cannot be sure of.

`--import` takes a list of orders, `{"orders": [...]}` or a plain list,
each with `bought`, `link`, `price`, `currency`, `brand`, `product`,
`material`, `colour` and `qty`. It adds one reel for each reel bought, with
how much is left unknown, and never adds the same one twice, even after
you remove it: each is known by its link, date and place in the order. A
pack of two colours, "Luminous blue/green (2 kg)", becomes two 1 kg reels
at half the price each. A reel of several colours, "Red, blue and green
(tri-colour silk)", stays one reel, its swatch in three bands, and "grey
to white (gradient)" is one reel whose swatch fades. A colour name with no
colour word Plynth knows gets no `hex`, and its swatch is hatched until you
give one.

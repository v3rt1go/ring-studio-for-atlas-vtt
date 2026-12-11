# Adding rings

Ring Studio reads rings from `Ring Studio/Rings/` in your vault. Each ring is an image (PNG or WebP) with a `.json` file of the same name next to it (`gold.webp` and `gold.json`). The Ring row's **Upload** puts both there for you and converts a PNG to a lossless WebP of the same size. It never overwrites a ring that is already there: an upload with the same name becomes `gold 1`, `gold 2` and so on.

## Ready-made rings

The [`rings/`](../rings/) folder of this repository has three rings to start with: **Aged brass**, **Brushed silver** and **Forged steel**. To add them, click **Download** next to *Sample rings* in the plugin's settings. To add them by hand, download each ring's `.webp` and `.json` and put both in `Ring Studio/Rings/` in your vault (make the folder if it isn't there yet). You can also download only a `.webp` and add it with the Ring row's **Upload**, which writes the `.json` for you. The rings come under the same licence as Ring Studio.

## A plain ring

Any image with a transparent opening in the middle and a transparent outside works: a plain band, or a frame with wings, spikes or a pendant. Upload the image alone.

Ring Studio finds the ring by its transparency. It centres the token on the ring's opening, keeps the whole frame (nothing past the band is cut off) and fills the opening with the subject, whatever the opening's shape. It writes the `.json` for you and says "Ring found." The background fills the opening and stays inside the frame. A ring that isn't closed all round, such as a wreath open at the top, is found by its band of mostly opaque circles around the image's centre.

A frame with art far outside its opening leaves less room for the subject. Raise **Ring share** to make the token bigger.

A ring added with version 0.4.0 or earlier keeps the `.json` written then. If its wings or spikes are cut off, delete the `.json` next to the ring's image and open the Studio again: Ring Studio measures the ring again.

If it gets the edges wrong, edit the numbers in the `.json`:

```json
{
  "frames": {
    "ring": {
      "frame": { "x": -25, "y": -25, "w": 1050, "h": 1050 },
      "ringThickness": 0.12
    }
  },
  "config": { "defaultColorBand": { "startRadius": 0.6667, "endRadius": 0.7867 } }
}
```

- `frame` is a square centred on the ring's opening. Its half width is 1.5 × the ring's inner radius (the largest circle that fits in the opening), so the frame may reach past the image.
- The ring's inner edge is ⅔ of the frame's half width from the centre.
- `ringThickness` is how far the ring's art reaches past the inner edge, in frame half widths. Art that reaches past the frame is still drawn.
- `defaultColorBand` is there so the file also works in Foundry. Ring Studio doesn't read it.

## A Foundry ring set

A Foundry VTT ring set is one sprite sheet with a ring for each token size and, often, a background for each. Its `.json` lists the frames. Upload the sheet **and** its `.json` together.

What Ring Studio reads from the `.json`:

| Field | Meaning |
|---|---|
| `frames.<name>-ring` | A ring frame: `frame` (x, y, w, h on the sheet), `gridTarget`, `ringThickness`. |
| `frames.<name>-ring-bkg` | The background for the ring frame of the same name (optional). |
| `gridTarget` | The token size the frame is drawn for, in cells across. |
| `ringThickness` | The band's width, in frame half widths. The inner edge is always ⅔ of the half width. |
| `config.defaultColorBand` | Where Foundry tints the ring. Ring Studio tints the whole ring and ignores it. |

Ring Studio picks the frame whose `gridTarget` is closest to the token's size in Atlas. On a tie it takes the larger frame.

| Atlas size | Tiny | Small | Medium | Large | Huge | Gargantuan |
|---|---|---|---|---|---|---|
| `gridTarget` | 0.5 | 1 | 1 | 2 | 3 | 4 |

## Making your own ring set

This repository has a small example set in [`docs/example-ring-set/`](example-ring-set/): a Medium and a Large ring, each with a background. The script that drew it, [`docs/scripts/example-ring-set.py`](scripts/example-ring-set.py), shows every number.

1. Draw each ring on a square, transparent canvas. Put the ring's inner edge at ⅔ of the half width from the centre, and make the band `ringThickness` half widths wide (0.12 in the example). Draw the ring in white or light grey: Ring Studio tints it with the ring colour.
2. Optionally draw a background of the same size for each ring. Ring Studio draws it inside the ring.
3. Place all the squares side by side on one sheet.
4. Write the `.json`. For each square, add a frame named `<size>-ring` or `<size>-ring-bkg` with its position on the sheet, and give each ring frame its `gridTarget` and `ringThickness`:

```json
{
  "frames": {
    "med-ring-bkg": { "frame": { "x": 0, "y": 0, "w": 512, "h": 512 } },
    "med-ring": { "frame": { "x": 512, "y": 0, "w": 512, "h": 512 }, "gridTarget": 1, "ringThickness": 0.12 },
    "lrg-ring-bkg": { "frame": { "x": 1024, "y": 0, "w": 1024, "h": 1024 } },
    "lrg-ring": { "frame": { "x": 2048, "y": 0, "w": 1024, "h": 1024 }, "gridTarget": 2, "ringThickness": 0.12 }
  },
  "meta": { "image": "example-rings.webp" }
}
```

5. In the Studio, click the Ring row's **Upload** and choose the sheet and the `.json` together.

Ring sets made for Foundry VTT are built the same way, so many work as they are. Check a ring set's licence before you use it: some only allow use in Foundry.

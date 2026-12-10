# Ring Studio for Atlas VTT

An [Obsidian](https://obsidian.md) plugin for [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt). It bakes token images with a ring of your choice, a background, and a subject that can pop out over the ring, the way Foundry VTT's dynamic token rings do.

Ring Studio is a community plugin. It is not made, endorsed or supported by Atlas VTT or Atlas Online.

![The Ring Studio open over Edit token](docs/img/studio.png)

## What it does

- Adds a **Ring Studio** button to every token in Atlas' **Create token** and **Edit token** windows.
- Draws a background, your token art inside a ring, the ring, and the parts of the art you allow on top of the ring.
- Saves the result as the token's image (a 400 × 400 WebP, or a looping WebM when the art is animated) and switches Atlas' own ring off for that token, on open and closed maps alike.
- Because the ring is part of the image, every player sees it, including players on Atlas Online who don't have the plugin.
- Remembers how each token was made, so you can open the Studio again and change one thing.

## Requirements

- Obsidian desktop (Windows, macOS or Linux). Mobile is not supported.
- Atlas VTT. Tested with Atlas 0.22.1. Ring Studio reaches into parts of Atlas that have no official API, so a new Atlas release can break it until Ring Studio is updated.

## Install

Ring Studio is not in Obsidian's community plugin list yet.

**With BRAT** (gets updates automatically):

1. Install and enable the [BRAT](https://obsidian.md/plugins?id=obsidian42-brat) plugin from *Settings → Community plugins → Browse*.
2. Run the command *BRAT: Add a beta plugin for testing* (or open BRAT's settings and choose *Add beta plugin*).
3. Enter `https://github.com/v3rt1go/ring-studio-for-atlas-vtt` and choose *Add plugin*.
4. Turn on **Ring Studio for Atlas VTT** in *Settings → Community plugins*.

**By hand:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/v3rt1go/ring-studio-for-atlas-vtt/releases/latest).
2. In your vault, make the folder `.obsidian/plugins/ring-studio-atlas-vtt/` (`.obsidian` is hidden; on macOS press `Cmd+Shift+.` in Finder to show it).
3. Put the three files in it.
4. In Obsidian, open *Settings → Community plugins*, turn off *Restricted mode* if it is on, reload the list, and turn on **Ring Studio for Atlas VTT**.

To update by hand, replace the three files with the ones from the newer release and reload Obsidian.

**Optional: ready-made rings.** The plugin comes with the Atlas ring and a plain band. For three more (Aged brass, Brushed silver, Forged steel), click **Download** next to *Sample rings* in the plugin's settings, or download the `.webp` and `.json` files from the [`rings/`](rings/) folder of this repository and put them in `Ring Studio/Rings/` in your vault. See [Ready-made rings](#ready-made-rings).

## Settings

Open *Settings*, then **Ring Studio for Atlas VTT** under *Community plugins* in the sidebar (or the gear icon next to the plugin in *Community plugins*). The page starts with the plugin's name:

![Ring Studio's settings](docs/img/settings.png)


- **Folder**: the vault folder for `Rings/`, `Backgrounds/` and `Recipes/`, `Ring Studio` by default. Changing it moves nothing: move the old folder yourself.
- **Sample rings → Download**: adds the three ready-made rings to the Rings folder. Rings already there are kept.
- **New tokens**: where the Studio starts on a token it hasn't baked before.
  - **Ring**: the Atlas ring, the plain band, or any ring in the Rings folder.
  - **Ring share**: 0.6 to 1.0, 0.8 by default.
  - **Pop-out**: off, or where the subject pops out (Top, Bottom, Left, Right, All).

A token that has a recipe always opens as it was baked.

## Using the Studio

1. In Atlas, open **Create token** or **Edit token**. Each token card has a **Ring Studio** button next to its *Token ring* switch.
2. Click it. The Studio opens with the card's image as the **subject**.
3. Set up the token (each step is described below), then click **Apply**. The new image appears on the card; until you click **Create** or **Update**, move and zoom the token in Ring Studio, not on the card. **Download** saves the same image to your computer instead, without changing the card.
4. Click Atlas' own **Create** or **Update** to save the token, as usual.

Placed tokens that use the image get the new picture, and Ring Studio switches their Atlas ring off. If you switch the Atlas ring back on later, Atlas draws its ring around the baked one, so you get two rings.

**Ring Color on a placed token.** Atlas' *Ring Color* menu still marks one token: on a baked token, Ring Studio draws a thin band in that colour around it, at the cell's edge, so you can tell it apart from others with the same image. *Default* removes it. The token keeps its statblock and number. Your map and the player window show the band; players on Atlas Online don't, because it is drawn by the plugin.

![Three baked tokens of the same image, each with its own Ring Color band (top), beside Atlas' own tinted ring (bottom)](docs/img/ring-color.jpg)

### Subject

The subject starts as the card's image. **Upload** picks a file from your computer, and **Vault** an image or video from the vault, with a preview of each.

**For best results, choose art with a transparent background.** Ring Studio doesn't remove backgrounds: cut the art out in another tool first, then choose the result. A PNG is fine: the token is saved as an optimised 400 × 400 WebP.

Atlas crops edited token images to a circle when it saves them, so the art outside the circle is lost. For a pop-out you need the original art. The Studio tells you when the image has no transparent background.

**Animated art.** A GIF, animated WebP, APNG, WebM or MP4 subject plays in the previews and is baked as a looping WebM video (up to 10 s, 20 frames a second, transparency kept). Ring, background, mask and pop-out work as on a still image. The video is recorded in real time, so baking takes as long as the loop, and a progress bar shows how far it is: keep Obsidian in front until it is done.

On the map Atlas plays the video. Everywhere else (the asset manager, portraits) Atlas shows its first frame, as it does for every video token. In Edit token, Atlas shows a video token's card empty; the Ring Studio still opens on it.

### Ring

![The ring row and the vault ring picker](docs/img/rings.png)

The row shows the **Atlas ring**, a **plain band**, and the last three rings you used from your vault.

- **Upload** copies a ring into the `Ring Studio/Rings` folder. See [Adding rings](#adding-rings).
- **Vault** lists every ring in that folder, with a preview of each.
- A small badge on a ring means it brings its own background.

**Ring colour** tints the whole ring. It starts at white, which leaves the ring as drawn: pick a colour for a ring drawn in white or grey to be tinted, such as the Atlas ring or the plain band.

**Ring share** (0.6 to 1.0) sets how much of the token's cell the ring fills. The default is 0.8. Drag the slider, or type the value in the box beside it (`.8` is read as 0.8).

### Background

- **None**: see-through around and inside the ring.
- **Colour**: a flat colour behind the subject.
- **Image**: an image filling the ring's circle. **Vault** lists the images in `Ring Studio/Backgrounds`, with a preview of each; **Upload** copies one from your computer into that folder. An animated background (GIF, animated WebP, WebM, MP4) makes an animated token, as an animated subject does.
- **Ring set's**: the background that came with a Foundry ring set, if it has one.

### Effects

Animated effects baked into the token: Fire, Smoke, Fog, Lightning, Water, Ice, Acid, Poison, Rage, Radiant, Necrotic, Arcane, Psychic, Thunder and Force. **Add effect…** lists them, with a moving preview of your token on the one you are on. Each effect gets a line:

- **Applies to**: **Ring** (only the ring), **Inside** (the background and the subject inside the ring), **Token** (all of it) or **Aura** (a glow out from the token, in the room left round the ring). Each effect starts on the one that suits it.
- **Colour**: the effect's main colour; its other shades follow.
- **Strength**: from a hint (0) to full (1).

Add as many as you like, the same one twice too (Fire on the ring and Fire as an aura). They are drawn in their order, the later over the earlier; to reorder, remove one and add it again. **Clear all** removes them all.

A token with any effect is saved as a looping WebM of about 1 to 2 MB, 4 seconds long, or as long as an animated subject or background (up to 10 seconds). Applying it records it in real time: keep Obsidian in front until it's done. Remove every effect and apply again to get a still WebP back.

An aura needs room round the ring: at a ring share of 1 there is none, and the Studio says so.

### Framing

Drag the large preview to move the subject. Scroll or pinch to zoom around the pointer, or use the zoom slider for small steps, or type the zoom in the box beside it. The small previews show the subject alone, the subject with the mask, and the token at map size.

Frame the subject before you set the mask: the mask stays where the ring is, not where the art is.

### Pop-out

Turn on **Pop-out** to let parts of the subject show over the ring. Choose where:

| Preset | The subject shows over the ring |
|---|---|
| Top | in the top half (heads and shoulders) |
| Bottom, Left, Right | in that half |
| All | everywhere |

Only the subject's non-transparent parts are drawn over the ring. Art with a solid background covers the ring, so use art with a transparent background.

**Edit mask** opens the mask editor for a custom mask:

![The mask editor](docs/img/mask-editor.png)

- **Line**: drag to move the line that separates "over the ring" from "inside the ring", turn it, and soften its edge.
- **Brush**: paint where the subject may show over the ring, or erase it. Set the brush size and softness.
- **Polygon**: click to add corners; click the first corner, double-click or press `Enter` to fill the shape (painting or erasing, as the brush is set). `Backspace` removes the last corner, `Esc` drops the shape.
- Keys: `[` and `]` change the brush size, `X` switches between paint and erase, `Cmd+Z` / `Ctrl+Z` undoes.

Changing the line starts the mask again from that line. Undo brings back your painting.

### Changing a token later

Ring Studio saves a **recipe** for every token it bakes: subject, ring, colour, background, mask, framing and ring share. Open the Studio on the same token again and it starts where you left off. Recipes follow their token image when you rename it.

If you give a token new art with Atlas' *Replace image* in Edit token, the Studio starts from the new image, not from the recipe.

## Adding rings

Ring Studio reads rings from `Ring Studio/Rings/` in your vault. Each ring is an image (PNG or WebP) with a `.json` file of the same name next to it (`gold.webp` and `gold.json`). The Ring row's **Upload** puts both there for you and converts a PNG to a lossless WebP of the same size. It never overwrites a ring that is already there: an upload with the same name becomes `gold 1`, `gold 2` and so on.

### Ready-made rings

The [`rings/`](rings/) folder of this repository has three rings to start with: **Aged brass**, **Brushed silver** and **Forged steel**. To add them, click **Download** next to *Sample rings* in the plugin's settings. To add them by hand, download each ring's `.webp` and `.json` and put both in `Ring Studio/Rings/` in your vault (make the folder if it isn't there yet). You can also download only a `.webp` and add it with the Ring row's **Upload**, which writes the `.json` for you. The rings come under the same licence as Ring Studio.

### A plain ring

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

### A Foundry ring set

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

### Making your own ring set

This repository has a small example set in [`docs/example-ring-set/`](docs/example-ring-set/): a Medium and a Large ring, each with a background. The script that drew it, [`docs/scripts/example-ring-set.py`](docs/scripts/example-ring-set.py), shows every number.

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

## Limits

- The baked image is 400 × 400 px, because Atlas resizes still token images to 400 px. Large and bigger tokens are stretched from it.
- An animated token loops for at most 10 seconds, and is recorded in real time while Obsidian is in front.
- Atlas plays at most 16 different token videos at once on a desktop and 4 on a tablet; the others stop on the frame they show. Tokens using the same file count once. An effect makes a token a video, so on a busy map some effects may stand still.
- An aura stays inside the 400 px image, in the room round the ring.
- Pop-out stays inside the token's cell.
- The mask is fixed to the ring, so frame the subject first.
- Ring Studio is only tested on Obsidian desktop. It isn't tested with Obsidian Sync.

## Files Ring Studio writes

In your vault, under the Ring Studio folder (`Ring Studio` unless you change it in the plugin's settings; changing it moves nothing, so move the old folder yourself):

- `Rings/`: rings you upload and the `.json` files Ring Studio writes for them.
- `Backgrounds/`: background images you upload.
- `Recipes/`: a recipe (`.json`) for each baked token, the copy of its original art (`.subject.<ext>`), and a custom mask (`.mask.png`) if you painted one.

Ring Studio also saves the token image you bake (through Atlas' own Create or Update) and switches off the Atlas ring of placed tokens in your `.atlasmap` files.

## Network use

Ring Studio works offline. It uses the network only when you click **Download** next to *Sample rings* in its settings: it then downloads the three sample rings from this repository on GitHub (`raw.githubusercontent.com`). It sends nothing about you or your vault anywhere.

## Licence

Ring Studio is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). It includes the Atlas VTT token ring and code adapted from Atlas VTT (AGPL-3.0). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

How it is built and why: [docs/design.md](docs/design.md) and [docs/adr/](docs/adr/).

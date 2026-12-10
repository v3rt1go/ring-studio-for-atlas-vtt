# Ring Studio: design and as-built record

Status, 2026-12-08: 0.3.0 built; 0.4.0 planned ("Next: 0.4.0" below). 2026-12-05: built, first in the Tabletop QoL plugin (its dynamic-rings module), then moved into this standalone plugin: the Ring Studio in Create token and Edit token, recipes, vault rings, background images; the ring picker; the mask editor and five presets. Decisions at the end, ADRs 0004 and 0005. Next: the upstream per-token overlay (later).

The idea comes from Foundry VTT's dynamic token rings: the token's art pops out over its ring, for example a head and shoulders rising above the top of the frame. The user sets it up in Atlas' Create token and Edit token dialogs (the token creator, `.atlas-token-creator`), from the **Token ring** button.

## Sources read

| Source | What it gave |
|---|---|
| foundryvtt.com/article/dynamic-token-rings (V13) | The three layers and their order; the ⅔ rule; image sizes; ring spritesheets |
| Foundry's anatomy picture (`dynamic-token-ring-anatomy-2024-06-14.webp`) | Background + Ring + Subject = Token; the subject's head and shield reach past the ring |
| i.redd.it/pr2hh5n221ja1.png | A 1024 px ring with a glass background, the kind of ring a set ships |
| github.com/ChasarooniZ/More-Dynamic-Token-Rings (SETT), commit `44ba169` | How ring sets are packed: spritesheet `.webp` + `.json`, one ring and one background per grid size, `ringThickness`, `defaultColorBand`; its custom ring guide |
| reddit.com/r/FoundryVTT/comments/1myzhjw (tutorial) | **Not read**: Reddit refuses automated fetches. The owner can paste its text if anything in it should change this plan |

## How Foundry does it

A dynamic token is three pictures kept apart and drawn together:

1. **Background**: a colour and a texture, drawn first, inside the ring.
2. **Ring**: the frame. One ring texture for every token in a world; a colour band on it can be tinted and animated.
3. **Subject**: the creature's art **with no background** (a cut-out, transparent PNG or WebP), drawn **above** the ring.

The rule that makes art pop out: the subject's canvas puts the ring's inner edge ⅔ of the way out from the centre. The outer ⅓ is padding for the ring. Any subject pixel inside the ring's circle sits on the background; any subject pixel in the padding is drawn over the ring, so it "pops out". Whatever must stay behind the ring has to be erased from the subject by the artist. Foundry has no mask: the art's transparency is the mask.

Per token, Foundry offers: ring on/off, ring colour, background colour, subject texture, subject scale and scale correction, and ring effects (pulse, gradient, wave, invisibility). Recommended subject sizes: 512 px for 1×1, 1024 px for 2×2 and 3×3, 2048 px for 4×4.

A ring set (SETT's JSON) holds, per size (`med`, `lrg`, `hge`, `gnt`): a `*-ring` frame with `gridTarget` and `ringThickness` (for example 0.046 of the frame), a `*-ring-bkg` frame, and `config.defaultColorBand` (`startRadius` 0.589, `endRadius` 0.9).

## What we add to the idea: masks

Foundry needs art that was cut out with the ring in mind. Most art people have is not. Our **pop-out mask** says *where* the subject may be drawn over the ring; everywhere else the subject is clipped to the inside of the ring as Atlas does today. The art's own transparency still decides the silhouette: a mask over an opaque rectangle would just cover the ring, so pop-out needs a cut-out subject.

Presets (`img/masks/mask-*.png`, drawn by `scripts/dynamic-ring-masks.py`; purple = pop-out allowed):

![masks](img/masks/masks-overview.png)

| Preset | Pops out |
|---|---|
| none | Nowhere: the subject stays inside the ring (a classic token, but with our ring and background). Pop-out off |
| top, bottom, left, right | The half of the canvas on that side of the centre |
| all | Everywhere: the whole subject is above the ring |
| top-left, top-right | Both halves together. No longer offered; an older recipe with one still bakes, and opens in the Studio as a custom mask |

A mask is a greyscale picture the size of the canvas (400 × 400, the bake size), white where the subject may be drawn over the ring. The presets are drawn in code, so they need no files; the PNGs here only illustrate them. Each shown preset is a **cut line** (`PRESET_LINES`, `lineMask`): an angle pointing to the pop-out side, the line's distance from the centre that way and a feathered edge, as shares of the canvas; top is the line through the centre, all puts it on the canvas' bottom edge.

### Mask editor (as built)

- **Edit mask**, beside the presets, opens the editor in the left column under the Subject / Masked / Map size thumbnails; the large preview above stays the live result. **Done** closes it; the preset row then shows a selected **Custom** thumbnail.
- The canvas: the subject at its current framing, faded; purple where the subject may cover the ring; the ring's outline; the inside of the ring (its inner radius at the current ring share) greyed, under the purple. The brush paints there too: ring art often reaches in past its measured inner edge, and a mask kept from a thinner ring must cover a thicker one's band. The hint says "Mask stays with the ring: frame the subject first": the mask is fixed to the canvas, so moving or zooming the subject later moves it under the mask.
- **Line**: starts from the chosen preset's line. Drag anywhere to move the line (grow or shrink the pop-out), drag the round handle to turn it; a Softness slider feathers the edge. Changing the line starts the mask again from it; Cmd+Z brings the painting back.
- **Brush**: Paint / Erase, Size (radius 2–80 canvas pixels), Softness (share of the radius feathered). Starts from the line's result. A stroke only raises pixels to its value (lowers, erasing), so going over a place doesn't build up a soft edge (`paintStroke`). The canvas shows the brush outline at the pointer.
- Keys, only while the editor is open and not while typing in a text field: `[` and `]` size, X swaps Paint and Erase, Cmd+Z (Ctrl+Z) undoes the last stroke or line change (up to 30; the history is dropped on Done).
- Choosing a preset over a painted mask asks first.
- Cost while painting: the stroke itself touches only the brush's box; the editor canvas redraws once per animation frame; the bake (a 400 × 400 pixel loop) is coalesced as before, one at a time with one more after.

## How it fits Atlas

### Baked into one WebP (ADR 0004)

Atlas draws a token as its art clipped to a disc, then its Atlas ring, tinted (`SpriteFactory.createTokenRing`). It can't draw a different ring per token or art above the ring, and the official API's `tokens.addOverlay` draws the same picture over every token. So Ring Studio **bakes**: background, ring and subject drawn into one transparent WebP that becomes the token image, with the Atlas ring off. Players and Atlas Online see it as ordinary token art; the only reach is the creator's DOM. Atlas keeps a still WebP that fits its 400 px token preset (`IMAGE_PRESETS.token`) as it is, alpha included (`imageProcessing.ts`), so we bake at 400 × 400. A bigger still image is no sharper for a Large token: the creator fits every still token image into that preset (`optimizeUpload`, `tokenImages.ts`); only animated images and videos are kept at their size.

Rejected: a bigger token (size drives footprint, snapping and the size menu) and live layers in Atlas' renderer (users with this plugin only, not Atlas Online, breaks with Atlas' token drawing). The upgrade path is a per-token overlay in the official API, offered upstream.

What baking costs:

- Atlas fits ring-less art to the cell: its longest side fills the Atlas ring's outer diameter, which for a 1×1 token is exactly the cell (`tokenArtBox`, `tokenSizing.ts`). The baked ring is the ring share of that, 0.8 by default, so it doesn't line up with Atlas rings. Atlas' creator crop circle is also 80% of its well (`TOKEN_CROP_FRACTION`).
- No ring effects (pulse, wave). The ring's colour is chosen when baking; Atlas' Ring Color menu on a placed token draws a band in that colour around it instead, drawn by Ring Studio and not seen on Atlas Online (ADR 0006).
- **Placed tokens keep their ring flag.** The creator's save overwrites the token image, which reaches every placed token (they hold its path; `storedTokenImage.ts`, `TokenRenderer.refreshArt`), but each placed token copied `showRing` when it was placed (`tokenSpawnData.ts:80`) and the creator never calls `setTokenRing`. Plugins can't call that function (a bundled module function, not on the official API or the plugin instance), so once the creator saves the baked image Ring Studio does what it does: the ring off on every token placed with the image, on open maps (no undo step) and in closed `.atlasmap` files, then `atlas-vtt:refresh-assets`. The library record's ring is the creator's own save.
- Turning the Atlas ring back on (from a statblock, say) draws a second ring around the baked one. Ring Studio doesn't guard it; the Ring Studio says so.

### Layers, bottom to top

On a 400 × 400 canvas, ring centred, ring outer diameter `ring share × 400`, ring inner radius from the ring's definition:

1. **Background**: a colour, an image, or nothing (the map shows through), clipped to the ring's opening grown two pixels under the ring; a ring with no closed opening (the plain band, a wreath open at the top), to the circle halfway into its band.
2. **Subject, inside**: the subject at its zoom and offset, clipped to the ring's inner circle and to the ring's own opening where it has a closed one (below); the background fills that opening too.
3. **Ring**: the ring image at the ring share; a colourable ring is tinted with the chosen colour.
4. **Subject, popping out**: the same subject again, clipped to the pop-out mask and to the canvas.

Where the mask's edge crosses the inside of the ring, layers 2 and 4 draw the same pixels, so no seam shows.

### Rings

Shipped in git, and nothing else:

- **Atlas ring** (`atlasvtt/src/app/assets/token-ring.webp`), the default. Atlas' author made it and it is under Atlas' AGPL-3.0 (`THIRD_PARTY_NOTICES.md`); copied with attribution.
- **Plain band**, drawn in code, colourable.

Every other ring comes from the user's vault: the Studio lists the ring images in `<Ring Studio folder>/Rings/`. The README shows how to add one, a Foundry ring set included (SETT's rings are licensed "only for use of this module", and Foundry's own rings are Foundry's, so neither ships).

A ring image's `.json` sits beside it (`gold.webp` → `gold.json`), in the layout Foundry ring sets use (a sprite sheet `frames` map with a `*-ring` frame, `ringThickness`, `config.defaultColorBand`), written by us with only the fields we read, so one file serves both. From a Foundry ring set we take the `*-ring` frame drawn for the token's size (its `gridTarget`, the footprint in cells: Atlas' tiny, small, medium, large, huge, gargantuan as 0.5, 1, 1, 2, 3, 4; the nearest, the larger frame on a tie; the size read from the card's size menu, Medium where unread) and the `*-ring-bkg` frame of the same name, the ring set's background, drawn at the ring frame's scale and centre. A ring image with no `.json` gets one: Ring Studio finds the ring from the image's transparency and writes it ("Frames that are no plain ring", below). A user corrects a wrong detection by editing the numbers.

How the numbers map, measured on three SETT rings: a frame puts the ring's inner edge ⅔ of its half width out from its centre (measured 0.664 to 0.676), and its outer edge `ringThickness` further (in half widths; within 0.02 of it). `defaultColorBand` is only where Foundry tints and isn't read. The file Ring Studio writes has one frame, `ring`, centred on the ring's opening, its half width 1.5 × the inner edge (so it may reach past the image), and `defaultColorBand` set to the ring. A ring whose art reaches past that frame (`outer` over 1) is drawn from the frame grown to its outer edge (`ringBox`); a Foundry ring stays inside its frame, so its neighbours on the sheet stay out.

For testing only, Foundry ring sets (SETT, commit `44ba169`) go into the test vault's `Rings/` folder, never into git.

## What the user sees

In the token creator (Create token and Edit token), each image tile ("card": its picture in the crop circle, its tags, its **Token ring** switch) gets a **Ring Studio** button beside Atlas' Token ring switch, which stays as it is. The rail's "for all" controls get no Ring Studio button. While the module is off, nothing is added.

**Ring Studio** is a window over the creator (an Obsidian `Modal` with Atlas' modal classes, as Atlas' own windows):

- Left: the live preview at map size and at a large size, over a checkered or map-like backdrop.
- **Subject**: starts as the card's image; "Choose another image…" picks a file or a vault image. Edited tokens are saved cropped to the circle (`prepareSaveImage`), so the art outside the circle is gone; the Studio says so and asks for the original art when the image has no transparency. An **animated** subject (GIF, WebP, APNG; `keptArtOf`) can't be baked: the Studio's pop-out and Apply are disabled with "animated art can't be baked yet".
- **No background removal** (ADR 0005): the user cuts the art out in another tool and chooses the result; the Subject row says so. Removed before 1.0, with the colour key and the AI removal it had.
- **Ring**: thumbnails of the shipped rings, then the recent ones; "From the vault…" and "Upload ring…" (the ring picker, below). The colour starts at white (2026-12-10; it started from the Atlas ring colour of a token placed with the image, else the New tokens setting's colour, which multiplied a full-colour frame's art: a red tint turned every frame dark red). A ring drawn to be tinted gets its colour by hand. A token placed with an Atlas Ring Color and baked white then shows that colour as its band (ADR 0006); Default in Ring Color takes it away.
- **Background**: none, colour, image (a vault image, picked like the subject's, covering the ring's circle), or the ring set's (a Foundry ring set's `*-ring-bkg`; nothing for a ring without one). The recipe keeps it as `backgroundImage`: a vault path, or `ring`.
- **Pop-out**: a switch; when on, the mask presets as small pictures and Edit mask (the mask editor, below). A subject that isn't cut out gets an inline warning ("this image has no transparent background; pop-out will cover the ring") but can still be baked.
- **Zoom and position**: a slider (0.5 to 3) for fine steps; in the large preview, scroll or pinch to zoom about the pointer, and drag to move.
- **Ring share**: a slider from 0.6 to 1.0, starting at 0.8.
- **Apply**: bakes the WebP and hands it to the creator as the card's new image, Atlas' ring off. The creator's own **Create** or **Update** saves it as usual (thumbnails, collection, tags, size, overwriting the stored image so placed tokens update), and Ring Studio switches the ring off on placed tokens.

How the baked image gets into the creator, without touching its state: as a dropped file on `.atlas-token-creator__window` (React `onDrop`, `useFileDrop`). In Edit token, Ring Studio clicks Atlas' ring switch off first (the drop copies the card's ring, and a ring crops the image to a circle), then drops a WebP named after the card, since Atlas names the card from the file and renames a stored image whose format changes; `TokenCreator.handleFiles` replaces the image and keeps tags, ring and size. Confirmed in Obsidian 1.15 with Atlas 0.22.1. In Create token a drop adds a card at the end, with the rail's ring and no tags, size or statblock: Ring Studio drops the WebP under a name no other card has, finds that card (scrolling the grid, which only mounts the rows in view), types the source card's name into it, clicks its ring off, then removes the source card with its own remove button. The source card's tags, size and statblock link are not carried over (checked in Obsidian, #4: only the source card is replaced).

A card showing a bake holds its crop (2026-12-10). With the ring off and its crop moved from Atlas' default, Atlas cuts the image to the crop on save (`prepareSaveImage` → `cropTokenImage`): the whole bake shifted, ring and all, pop-out art at the canvas' edge cut off, and in Create token the save no longer has the baked bytes, so no recipe was written. Found testing twelve frames, after a card was dragged. A crop move can't mean anything useful on a bake (the subject is framed in the Studio), so Ring Studio stops drag, wheel and double-click on the card's picture before Atlas sees them (its select and remove buttons still work, the wheel still scrolls the grid), and the card's zoom row is hidden (a note in its place, "Framed in Ring Studio", was dropped the same day: it sat oddly under the size menu). A card shows a bake while Atlas' `preview.file` is the very file Ring Studio dropped, so the hold lasts through React redrawing the card and ends when the card gets another image. It ends too once the token is saved: Edit token opened again later shows the stored image, whose crop moves as Atlas' always does. That crop cuts the saved image, ring and all, but keeps the recipe (it is keyed by the image's path), so the Studio bakes it cleanly again.

### Ring picker (as built)

- The row: the Atlas ring and the plain band, always first; then the **recent** rings, the last 3 vault rings baked with, newest first, kept in the plugin's saved data (`recentRings`, vault paths; a ring no longer in the Rings folder is dropped). A vault ring chosen that isn't recent shows after them until the Studio closes.
- **From the vault…**: an Obsidian suggest modal over every ring in `<Ring Studio folder>/Rings/`, with thumbnails, filtered by typing. The ring picked becomes recent at once.
- **Upload ring…**: a file picker taking one PNG or WebP, or one and its `.json`. What it is, by `uploadKind`:
  - image + a `.json` with at least one `*-ring` frame: a ring set; the line says "Ring set: 5 sizes, with backgrounds".
  - image alone, wider than 1.5 × its height: a ring set's sprite sheet without its `.json`: "This looks like a ring set; add its .json too", nothing imported.
  - image alone with a ring in its transparency: a ring; its `.json` is written as for any vault ring; the line says "Ring found." (It gave the inner edge's radius until 2026-12-10: one bit of art poking into the opening, a star's tip, halved it, and nothing the user does needs it.)
  - anything else: a line saying so, nothing imported.
  The image (and the `.json`, as uploaded) is copied into the Rings folder under the image's name, or `name 1`, `name 2`… where a ring image or `.json` of that name is there already: nothing is overwritten. A PNG is saved as a WebP of the same size at quality 1, Chromium's lossless mode (a side over 16383 px stays PNG). Checked in Obsidian on a 1254 px ring: 720 KB to 504 KB, alpha exact, opaque pixels exact; see-through edge pixels shift colour by up to 8 levels (more where nearly invisible), because a canvas keeps colour premultiplied by alpha, which drawn on the map is at most about one level, and a ring set's `.json` then names the `.webp` in `meta.image`. Not Atlas' image optimizer: plugins can't reach it, and its token preset would shrink a sheet to 400 px and break its frames. An uploaded ring is chosen and becomes recent.
- A ring that brings its own background (a ring set's `*-ring-bkg` for the token's size) gets a small badge in the corner of its thumbnail, in the row and in the picker.

### Editing it again

The baked image can't be taken apart, so the Studio keeps a **recipe**: subject (a copy of the original art, beside the recipe), ring, colour, background, mask, zoom, offset, ring share. A custom mask is `mask: "custom"` with its `maskLine` and `maskImage`, a greyscale PNG beside the recipe (`<encoded image path>.mask.png`); a later bake with a preset trashes it. Reopening restores it; where the PNG is gone, the line is used. Stored in `<Ring Studio folder>/Recipes/`, keyed by the token image's path, so it syncs with the vault. Opening the Studio on a token with a recipe starts from it. A recipe whose image no longer exists is ignored; a renamed image's recipe moves with it. The recipe isn't checked against the image's bytes, because Atlas saves the image again (re-encoded) on later edits and that must not lose the original subject. So art dropped over the token image outside the Studio keeps the old recipe: the Studio opens on the old subject until another is chosen.

As built: a recipe is `<encoded image path>.json`, its subject copy `<encoded image path>.subject.<ext>`: the subject as baked. It is written once the creator saves: in Edit token on the first write of the token image after Apply, whatever its size, in Create token when a new file has the baked image's bytes (Atlas keeps a 400 px WebP as it is). A baked image waits for its save while the creator is open and for 10 s after it closes (Update closes it while the image is still being written); after a Cancel, a later save of the same image isn't taken as the bake's, so no recipe is written and no placed token loses its ring. Until the save, reopening the Studio on the card the baked image went to starts from what was applied.

### Ring Studio folder

The plugin's one setting: the folder in the vault for rings and recipes, any folder the user picks (`Atlas VTT/Ring Studio`), default `Ring Studio`. `Rings/` and `Recipes/` are made in it when first needed. Changing the setting moves nothing: Ring Studio reads the new folder and the user moves the old one in Obsidian.

## Code

| Path | What |
|---|---|
| `src/atlas/dom.ts` | Creator names: `.atlas-token-creator`, `.atlas-token-creator__window`, `.atlas-token-ring-toggle`, the card, its image and its remove button |
| `src/atlas/internals.ts` | `addToCreatorCards(make)`: the Studio button on every token card of Create token and Edit token; a card's `give(image)`: ring off and the drop in Edit token, the replacing drop in Create token; `turnOffPlacedRings`, Ring Studio's own `setTokenRing(…, false)` |
| `src/atlas/maps.ts` | Map files: tokens of an image with the ring off |
| `src/animated.ts` | Animated subject detection, copied from Atlas (`THIRD_PARTY_NOTICES.md`) |
| `src/main.ts` | The plugin: its setting, the Studio button, recipes kept with their token images |
| `src/bake.ts` | The four layers on a canvas, to a WebP `Blob`; pure apart from the canvas |
| `src/masks.ts` | Presets as cut lines; a line mask; brush strokes on mask pixels (pure) |
| `src/mask-editor.ts` | The Studio's mask editor: Line and Brush tools, keys, undo |
| `src/rings.ts` | Reading and writing the ring `.json`; a ring's opening and edges from its transparency; the recent list, what an upload is, a free name (pure) |
| `src/ring-library.ts` | Atlas ring, plain band, vault rings (`<Ring Studio folder>/Rings/`, their `.json` written when missing); Upload ring… |
| `src/background.ts` | Whether a subject has transparency |
| `src/studio.ts` | The Ring Studio window |
| `src/recipes.ts` | Reading and writing recipes in the vault; a recipe's text, read back only while it is good (pure) |

Settings: the Ring Studio folder (`folder`). Also saved: `recentRings`, shown nowhere in the settings.

Tests: `bake` and `masks` on a small canvas (a pixel above the ring in a top mask is the subject's, below it the ring's), the line mask from position, angle and softness, brush strokes (paint, erase, soft edge), the recipe round trip with a custom mask and an older top-left recipe, ring `.json` read on a Foundry fixture (ring and background frames), the edge detection on a drawn ring and on a frame with a pendant round an opening off the image's centre, a ring's opening (closed, grown, open), an opening past the inner circle filled in the bake, a background image under the ring, the recipe round trip, the recent list (dedupe, newest first, three, gone rings dropped), upload classification (set, ring, sprite sheet without `.json`) and the free name on a clash. Checked in Obsidian with stock Atlas 0.22.1 (`CLAUDE.md`, "Checking a change in Obsidian"): edit a placed token, bake it, see it on the map with no second ring, in the player window and after a reload.

## Frames that are no plain ring (2026-12-10, after 0.4.0)

Reported with a frame of wings, a skull and a pendant round an opening above the image's centre: its top and bottom were cut off. The detection took the image's centre for the ring's and the outermost band of mostly opaque circles for the ring, and only the Foundry frame (1.5 × the inner edge) was drawn. Now, for a ring image without a `.json` (`ringEdges`):

- **Opening**: the see-through pixels (alpha under 128) joined to the image's centre, where they don't run to the image's edge (`ringOpening`, a flood fill). Its box's centre is the ring's centre, so the subject and the token's place on the map are the opening's; the inner edge is the largest circle about it that the art stays out of.
- **Outer edge**: as far as visible art (alpha 32 and up) reaches from that centre sideways or up and down, so the whole frame fits the canvas at ring share 1. Ring share is then the frame's share of the canvas, and a frame with long wings leaves a smaller opening: the user raises ring share.
- **No closed opening** (a wreath open at the top): the old band of circles about the image's centre gives the inner edge.

In the bake, every ring image's opening is found again on the canvas (grown two pixels under the ring) and the subject and background fill it as well as the inner circle, so an opening that is no circle about the centre is filled to its edge and art that reaches in (the skull's beak) stays in front. A ring with no closed opening bakes by its circle as before. Checked in Obsidian, old bake against new, at ring shares 0.6, 0.8 and 1: the plain band and the example ring set bake the same pixels, the Atlas ring within 2 levels on 30 pixels; the three sample rings lose a see-through gap of about 3 px between the subject and the band, which their measured inner circle left.

The background, though, still tucked under the ring to the circle halfway between its inner and outer edges, which assumes a band that fills that circle. Tested 2026-12-10 on twelve uneven frames (third-party, not in git): where the outer edge is far out (wings, flowers, flames) the circle reached past the band, and the background showed below a frame's point and in the gaps beside its band. Now a ring with a closed opening clips the background to that opening (grown two pixels), and only a ring with none keeps the circle. With a ring with an opening the inner circle no longer decides anything in the bake: the subject's inside is the opening too, which always holds the circle. Checked, old against new at ring share 0.8 on every ring in the test vault: the Atlas ring within 5 levels on 354 pixels, the example ring set and the samples within 8 levels (under the band's nearly opaque edge); the background no longer shows past six of the twelve frames, nor through the Teal Wraith frame's glow outside its band.

Not done: a `.json` written by 0.4.0 or earlier is kept (the user may have corrected it), so such a ring is measured again only once its `.json` is deleted; the README says so. The mask editor still shows the inner and outer circles, not the ring's art.

## 0.4.2 (released 2026-12-11)

For Obsidian's plugin review (the community directory's scan of 0.4.1): Obsidian 1.13.0 or later, for the declarative settings API (`getSettingDefinitions`) and `setDestructive`; no whole-vault listing (rings, subjects and backgrounds from their folders, closed maps from Atlas' `atlas-vtt/` folder; a closed map elsewhere keeps the ring until switched off by hand); subject Upload copies into `Subjects/`; no `fetch` (a ring image is decoded by an `<img>` with CORS, or a vault ring's `app:` URL taints the canvas; a card's web image through `requestUrl`); no `:has` or `display: contents` (classes, a subgrid); releases built, attested and drafted by `.github/workflows/release.yml` from a pushed tag. Checked in Obsidian 1.15 with Atlas 0.23.0: settings and the sample download, Create token with every upload and picker, an animated bake, Esc, a 0.4.1 token reopened from its recipe and baked again, its ring switched off on an open and a closed map.

## 0.4.0 (released 2026-12-08)

Issues in `v3rt1go/tabletop-suite`, milestone "Ring Studio 0.4.0".

1. **Mask editor: subject easier to see.** The subject is drawn at 0.8 opacity (was 0.35) and the inside of the ring greyed at 0.25 (was 0.6), so the art under the purple can be followed.
2. **Mask editor: Polygon tool**, beside Line and Brush. Click to add corners; click the first corner, double-click or press Enter to fill; Backspace removes the last corner, Esc drops the polygon (the Studio's `onEscapeKey`, which Obsidian's Modal calls on Esc before any listener of ours sees the key). It fills with the Paint / Erase mode the brush uses (shared by both tools), its edge antialiased (4 × 4 samples a pixel), raising pixels only (lowering, erasing) as a brush stroke does (`fillPolygon`, `masks.ts`). One undo step per polygon.
   Esc in the Studio is the Studio's alone (`holdEscape`, registered at plugin start): Atlas' creator listens for Esc on the window whenever an Atlas map is the active leaf, so before 0.4.0 an Esc that closed the Studio closed the creator too (Atlas keeps its cards as a draft for the session).
3. **Download**, beside Apply: saves the token as it would be baked, `<card name>.webp` (an animated token: `.webm`), with the browser's download. It needs no card and changes nothing in Atlas.
4. **Animated subject** (ADR 0007): a GIF, animated WebP, APNG, WebM or MP4 subject is no longer refused. The previews play; pop-out and the mask work as on a still; Apply records a looping WebM and hands it to the creator as `<card name>.webm`. While it bakes, a progress bar takes the note's place: "Baking frames… n%" (the first half), then "Recording… n%". The recipe keeps the subject in its own format.
   Edit token on a video token: Atlas 0.22.1 gives the card the video's URL as a CSS background (`previewFromEdit`), which shows nothing, and for a token from the asset manager a `blob:` it has already let go of. So a card's stored image is read from the `editToken` prop of Atlas' `TokenCreator` (`editedImagePath`, `src/atlas/internals.ts`), not found from the card's picture, and the Studio reads the picture only for a token without a recipe, from the vault file. The empty card itself is Atlas'; worth reporting upstream.
   The Studio starts from the file the card was made from, the `preview.file` of Atlas' `TokenPreviewCard` (`cardFile`), not from the card's picture: for an animated upload that is Atlas' still preview, which baked a still token (checked 2026-12-08 with a GIF and a WebM in Create token). A still upload gains too: the original, not Atlas' 400 px copy.
   Studio layout (2026-12-08): 880 px wide, so five rings fit a line. Each setting is its name and controls on a line, its help text under both the full width; the rings take a line of their own. Subject, Ring and Background each have the same two buttons, Upload then Vault (`fileButtons`); Obsidian shows no tooltips over the Studio, so they carry their words. Background's Vault lists the Backgrounds folder of the Ring Studio folder with a small picture of each, and Upload copies into it; Subject's the same with the Subjects folder (2026-12-10: no whole-vault listing, for Obsidian's plugin review; closed maps are found in Atlas' `atlas-vtt/` folder only). Ring share and Zoom have a box to type the value in beside the slider (`.8` and `0,8` read 0.8, kept in the slider's limits). Background Upload… copies the file into the Backgrounds folder.
5. **Animated background** (ADR 0007): the background image may be animated too (smoke, magic, water behind a still subject), from the same vault picker. With both animated, the loop is the longer one.

## Steps

1. **Bake** with the plain band, presets and a background colour, from a test command, with no UI in Atlas: proves the look and the 0.8 ring share on a real map. SETT test rings into the test vault.
2. **Creator hook**: the Studio button, the Studio, the drop into Edit token, the ring off on placed tokens, the Atlas ring.
3. Create token (remove and replace), recipes, the Ring Studio folder, vault rings and their `.json`.
4. Background images; the README's ring guide and network notice.
5. Painted masks: the mask editor. Later: the upstream per-token overlay.

## Decisions (grilled 2026-12-05)

| # | Decision |
|---|---|
| Route | Bake one WebP, Atlas ring off, also on placed tokens (ADR 0004) |
| Button | Ring Studio button beside Atlas' Token ring switch, per card; no menu, no "for all" |
| Storage | Recipes and subject copies in the vault, under the Ring Studio folder; users add rings there too |
| Art not cut out | Warn and allow; the user cuts the art out in another tool (ADR 0005) |
| Rings shipped | Atlas ring (default) and the plain band; Foundry/SETT rings only in the test vault |
| Ring share | Slider 0.6–1.0, default 0.8, in the recipe |
| Ring colour | Starts at white (2026-12-10; was the token's Atlas ring colour) |
| Animated subject | Pop-out and Apply disabled |
| Ring `.json` | Foundry ring set layout, written by us; generated from transparency when missing |
| Atlas ring back on | Not guarded; the Studio says so |
| Ring effects | None: a baked image is still |
| Animated subject or background | Recorded as a looping WebM (ADR 0007, 2026-12-08); replaces "Pop-out and Apply disabled" |

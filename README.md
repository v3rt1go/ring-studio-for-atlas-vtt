# Ring Studio for Atlas VTT

Foundry-style token rings for [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt). Put your token art in a ring, give it a background, and let a head or an axe break out over the frame. Animated art stays animated.

![Six tokens made in Ring Studio, the top three animated](assets/tokens.webp)

A community plugin. Not made, endorsed or supported by Atlas VTT.

## Features

- A **Ring Studio** button on every token in Atlas' Create token and Edit token.
- Any ring: the Atlas ring, a plain band in any colour, three sample rings, your own images, and Foundry VTT ring sets. Odd shapes work too: wings, spikes, shields.
- **Pop-out**: art that rises over the ring. Pick a side, or paint the mask yourself.
- Backgrounds: a colour, an image or video, or the one a ring set comes with.
- Animated effects: Fire, Lightning, Ice, Radiant, an aura and more, on the ring, inside it or around the token.
- Animated subjects and backgrounds (GIF, WebP, WebM, MP4) bake into a looping WebM.
- The ring is baked into the token image, so every player sees it, Atlas Online included. Atlas' own ring is switched off for you, on your maps too.
- Every token keeps a recipe. Open the Studio again and change one thing.
- **Presets**: save a look (ring, colours, background, pop-out, effects, framing) and start another token from it.

## Install

In Obsidian, open **Settings → Community plugins → Browse**, search for **Ring Studio for Atlas VTT**, then install and enable it. Or open its page in the [plugin directory](https://community.obsidian.md/plugins/ring-studio-atlas-vtt).

You need Obsidian 1.13 or later on desktop, and Atlas VTT (tested with 0.23.0).

For three more rings (Aged brass, Brushed silver, Forged steel), click **Download** next to *Sample rings* in the plugin's settings.

## Using it

Open Create token or Edit token in Atlas and click **Ring Studio** on a token. Set it up, click **Apply**, then save the token with Atlas' Create or Update as usual. **Download** saves the image to your computer instead.

![The Ring Studio over Atlas' Create token](assets/studio.png)

**Preview.** Drag to move the art, scroll or pinch to zoom. Underneath: the art as given, the art with its mask, and the token at map size.

![The preview and its three small steps](assets/area-preview.png)

**Subject and ring.** Upload or pick the art (it's kept in `Ring Studio/Subjects`). The ring row has the Atlas ring, the plain band and the last rings you used; **Vault** lists the rest. **Ring colour** tints the ring, and **Ring share** sets how much of the cell it fills.

![The ring row](assets/area-ring.png)

**Background, zoom and pop-out.** Pop-out draws the art over the ring on the side you pick. It needs art with a transparent background: Ring Studio doesn't remove backgrounds, so cut the art out in another tool first.

![Background, Zoom and Pop-out](assets/area-look.png)

**Mask editor.** For a custom pop-out: move and turn a line, paint with a brush, or draw a polygon. `[` and `]` change the brush size, `X` swaps paint and erase, `Cmd/Ctrl+Z` undoes.

![The mask editor](assets/area-mask.png)

**Effects.** **Add effect…** lists them, with a moving preview of your token. Each one gets a target (Ring, Inside, Token or Aura), a colour and a strength. Stack as many as you like; later ones draw over earlier ones. A token with effects is saved as a looping WebM of 1 to 2 MB.

**Presets.** **Save as preset…** keeps the look you have under a name: everything but the art. On another token, pick it under **Preset** and only the art changes; then adjust anything. A painted pop-out mask is kept as its line, since the painting only fits the art it was painted on. Presets are files in `Ring Studio/Presets`: rename or delete them there.

**A folder at once.** In Create token, pick the collection, then click **Ring Studio: from folder…** under the image sources. Choose a vault folder, a preset and a tag: every image in the folder (not its subfolders) is baked with the preset and added as a card with the tag and the Atlas ring off. Review them, adjust any in the Ring Studio, then click Create. Animated images and presets with effects take a few seconds each; Cancel stops after the current one and keeps what was baked.

**Ring Color.** Atlas' *Ring Color* on a placed baked token draws a thin band around it, so you can tell copies apart. Players on Atlas Online don't see the band.

## Your own rings

Upload any ring image with a transparent opening, or a Foundry ring set (the sheet and its `.json` together). Ring Studio finds the opening and writes the `.json` for you. Details, and how to make a ring set: [RINGS.md](RINGS.md).

## Limitations

- Desktop only. Not tested with Obsidian Sync.
- Ring Studio uses parts of Atlas that have no official API yet, so an Atlas update can break it until Ring Studio catches up.
- Tokens are 400 × 400 px. Large and bigger tokens are stretched from that.
- Animated tokens loop for up to 10 seconds and are recorded in real time: keep Obsidian in front while one bakes.
- Atlas plays at most 16 different token videos at once (4 on a tablet); the rest freeze. Effects make a token a video, so on a busy map some may stand still.
- An aura glows in the room round the art: the higher the ring share, the less it shows.
- Pop-out stays inside the token's cell, and the mask stays with the ring, so frame the art first.
- Switching Atlas' ring back on draws a second ring around the baked one.

## Files and network

Ring Studio keeps everything in one vault folder (`Ring Studio` by default): `Rings/`, `Subjects/`, `Backgrounds/`, `Presets/` and `Recipes/`. It also reads Atlas' `atlas-vtt/` folder, to switch the ring off on your closed maps. It never lists the rest of your vault. A map moved out of `atlas-vtt/` only gets updated while it's open.

It works offline. It goes online only to download the sample rings when you ask, and to open a token whose picture is a web address. It sends nothing about you or your vault anywhere.

## Licence

[AGPL-3.0](LICENSE).

# Ring Studio for Atlas VTT

[![Compatible with Atlas VTT](https://atlas-vtt.dev/brand/compatible-with-atlas-vtt-dark.svg)](https://atlas-vtt.dev/)

Beautiful token rings for [Atlas VTT](https://atlas-vtt.dev/), made right inside Obsidian. Put your art in a ring, give it a background, let a dragon's wings or an orc's axe break out over the frame, and add a burning, crackling or glowing ring. Animated art stays animated.

![Six tokens made in Ring Studio: a red dragon breathing fire through a burning ring, an orc swinging his axe out of the frame, an animated mage and more](assets/tokens.webp)

A community plugin for Atlas VTT. Not made, endorsed or supported by the Atlas VTT team.

**Step-by-step guides with pictures: [the wiki](https://github.com/v3rt1go/ring-studio-for-atlas-vtt/wiki).**

## Highlights

### Everything in one window

Click **Ring Studio** on any token in Atlas' Create token or Edit token. Pick a ring, a background and effects, drag and zoom the art, and see the token as your players will.

![The Ring Studio with a red dragon in a burning ring](assets/studio.webp)

### Break out of the frame

**Pop-out** draws the art over the ring: heads, horns, wings and weapons rise out of the token. Pick a side, or paint exactly what pops out. Here the dragon's fire breath bursts out of the bottom of the ring.

![The mask editor: the dragon's wings and its fire breath painted to pop out](assets/mask-editor.webp)

### Animated effects

Fire, Lightning, Ice, Radiant, Necrotic, an arcane aura and more, each with a moving preview of your token. Put them on the ring, inside it or around the token, and stack as many as you like.

![Choosing an effect, with a live preview of the token](assets/effects.webp)

### Presets

Save a look you like and use it again on the next token: only the art changes.

![Choosing a preset; each shows the current token in that look](assets/preset-pick.webp)

### A whole folder at once

Point Ring Studio at a folder of art and a preset: every image becomes a finished token, ready to review and create.

![Baking a folder of monsters with one preset](assets/bulk-dialog.webp)

![Six finished tokens added to Create token, all under one tag](assets/bulk-cards.webp)

## Features

- A **Ring Studio** button on every token in Atlas' Create token and Edit token.
- Rings: the Atlas ring, a plain band in any colour, three free sample rings, your own ring images and Foundry VTT ring sets. Wings, spikes and shields work too.
- Tint any ring with a colour and choose how thick it is.
- Backgrounds: a colour, a picture or a video, or the one that comes with a ring set.
- Pop-out: art that rises over the ring, on the side you pick or painted by hand with a line, a brush or a polygon.
- 15 animated effects (Fire, Smoke, Fog, Lightning, Water, Ice, Acid, Poison, Radiant, Necrotic, Arcane, Psychic, Force, Thunder, Rage), each with its own colour and strength.
- Animated art (GIF, animated WebP, WebM, MP4) stays animated.
- The ring is part of the token picture, so every player sees it, on Atlas Online too. Atlas' own ring is switched off for you.
- Every token remembers how it was made: open the Studio again and change one thing.
- Presets: save a look and reuse it on any token.
- Bake a whole folder of art with one preset, tagged together.
- Download a finished token to your computer.
- Atlas' *Ring Color* still works on placed tokens, so you can tell copies apart (players on Atlas Online don't see it).

## Install

In Obsidian, open **Settings → Community plugins → Browse**, search for **Ring Studio for Atlas VTT**, then install and enable it. Or open its page in the [plugin directory](https://community.obsidian.md/plugins/ring-studio-atlas-vtt).

You need Obsidian 1.13 or later on a desktop computer, and [Atlas VTT](https://atlas-vtt.dev/) (tested with 0.23.0).

For three more rings (Aged brass, Brushed silver, Forged steel), click **Download** next to *Sample rings* in the plugin's settings.

## Getting started

1. In Atlas, open **Create token** (or **Edit token**) and add your art.
2. Click **Ring Studio** on the token, pick a ring, a background and anything else you like, then click **Apply**.
3. Click Atlas' **Create** (or **Update**) as usual.

Pop-out works best with art that already has a transparent background: Ring Studio doesn't remove backgrounds, so cut the art out in another tool first.

## Your own rings

Upload any ring picture with a see-through middle, or a Foundry VTT ring set. Ring Studio finds the opening for you. How to make your own: [RINGS.md](RINGS.md).

## Good to know

- Desktop only. Not tested with Obsidian Sync.
- Ring Studio uses parts of Atlas that have no official support for plugins yet, so an Atlas update can break it until Ring Studio catches up.
- Tokens are 400 × 400 pixels; larger tokens are stretched from that.
- Animated tokens loop for up to 10 seconds and are recorded as they play: keep Obsidian in front while one is made.
- Atlas plays up to 16 different animated tokens at once (4 on a tablet); the rest stand still.
- Pop-out stays inside the token's square, so frame the art before you paint.
- Turning Atlas' own ring back on draws a second ring around the baked one.

## Your files and privacy

Ring Studio keeps its rings, art, backgrounds, presets and recipes in one vault folder (`Ring Studio` by default). It also reads Atlas' `atlas-vtt/` folder, to switch the Atlas ring off on your maps. It never looks through the rest of your vault.

It works offline. It goes online only to download the sample rings when you ask, and to open a token whose picture is a web address. It sends nothing about you or your vault anywhere.

## Licence

[AGPL-3.0](LICENSE).

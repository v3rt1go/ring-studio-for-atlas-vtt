# Atlas' Ring Color on a baked token draws a band, drawn by Ring Studio

Decided 2026-12-06 by the owner. Atlas' Ring Color menu tints Atlas' own ring, which a baked token has off (ADR 0004), so it did nothing there. A GM uses it to tell one placed token from the others (a condition, the leader), so it must work per placed token, keep the token linked to its statblock, numbering and party, and leave Atlas' source alone.

While a placed token's Atlas ring is off, its image has a Ring Studio recipe and its Ring Color differs from the baked colour, Ring Studio draws a band in that colour at the Atlas ring's outer edge, one Atlas stroke wide (`src/atlas/ring-marks.ts`). It draws into Atlas' token group in every Atlas map view of this Obsidian, the player window included. Default takes the band away. Nothing is written to the token or the map.

This is the live layer ADR 0004 rejected for the ring itself, accepted for this marker only, with what that costs:

- Atlas Online's players don't see the band: their browser doesn't run Ring Studio.
- It reaches into Atlas internals (the map view's renderer, its token groups and Atlas' own PIXI). An Atlas release that changes them stops the band quietly; re-check after each one.

## Considered options

- **A colour variant of the image per placed token**: every token gets its colour, Online included, but Atlas finds a token's statblock, player character, party member, instance number and art refresh by its image path, so the token loses them.
- **Re-bake the shared image in the new colour**: keeps links, but recolours every token placed with the image, not the one the GM picked.
- **Switch the Atlas ring back on for the token**: Atlas then clips the art to a disc inside its ring, cutting the baked ring and any pop-out.
- **A change in Atlas** (draw a band itself, or a per-token overlay in its official API): it would reach Online too, but Ring Studio doesn't change Atlas.

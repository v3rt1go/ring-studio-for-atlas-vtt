# Dynamic tokens are baked into one WebP

Decided 2026-12-05 by the owner. A dynamic token is baked: background, ring and subject drawn into one transparent WebP that becomes the token image, with the Atlas ring switched off, in the creator and on tokens already placed (as Atlas' `setTokenRing` does, open and closed maps; the creator's save alone leaves placed tokens' ring on. Plugins can't call `setTokenRing`, so Ring Studio does the same itself). Baked art is ordinary token art, so players and Atlas Online see it, and only the creator's DOM is a reach. WebP because Atlas keeps a WebP that fits its 400 px token preset as it is, alpha included.

## Considered options

- **Bigger token** (bake and raise the token's size so the ring matches an Atlas ring): rejected, size drives footprint, snapping and the size menu.
- **Live layers** in Atlas' token renderer: rejected for now, it shows only to users with this plugin, not on Atlas Online, and breaks with every change to how Atlas draws tokens. The upgrade path is a per-token overlay in the official API, offered upstream.

## Consequences

- The baked ring is smaller than the cell (0.8 of it at the default ring share), so it doesn't line up with Atlas rings.
- No ring effects (pulse, wave) on a dynamic token, and its ring colour is chosen when baking. Atlas' Ring Color menu draws a band around one placed token instead (ADR 0006).
- Turning the Atlas ring back on draws a second ring around the baked one. Ring Studio doesn't guard against it; the Ring Studio says so.

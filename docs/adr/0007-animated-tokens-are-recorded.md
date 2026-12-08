# Animated tokens are recorded as a WebM

Decided 2026-12-08 by the owner, replacing "Animated subject: Pop-out and Apply disabled" (design.md). A subject or a background may be animated: a GIF, an animated WebP or APNG, a WebM or an MP4. When either is, Ring Studio bakes every frame with the still bake (`bakePixels`, layers and mask unchanged) and records the frames as one looping WebM (VP9 with alpha) at 400 × 400. A token with no animated layer stays a still WebP (ADR 0004).

Why it works on stock Atlas: Atlas' token creator takes WebM and MP4 for tokens and keeps a video byte for byte, never cropped (`creatorKeptArt.ts`); Edit token writes it over the stored image and renames `.webp` to `.webm`, and placed tokens follow the rename (`storedTokenImage.ts`); the map plays token videos (`vaultVideoArt.ts`).

Checked in Obsidian 1.15 (Chromium 150), 2026-12-08: `MediaRecorder` on a `captureStream` canvas keeps alpha in VP9 and VP8 (an opaque, an empty and a half see-through pixel come back as they went in). WebCodecs' `VideoEncoder` refuses `alpha: 'keep'` for both, so it is not used and no muxer is needed.

## How

- Frames in: `ImageDecoder` for animated images (with each frame's duration), a `<video>` seeked to each time for videos (seeking works while Obsidian's window is hidden; `requestVideoFrameCallback` doesn't fire then).
- The loop is the longest animated layer, at most 10 s; a shorter layer loops within it. Frames are taken at 20 fps.
- Every frame is baked first, then the baked frames are played into the recorder at their times: a slow bake can't stretch the video. At most 200 frames of 400 × 400 (about 128 MB) are held while recording.
- Recording takes as long as the loop. Timers slow down in a hidden window, so the Studio says to keep Obsidian in front until it's done.

## Considered options

- **Animated WebP out**: Atlas plays it, but browsers can't encode one; it needs a WebAssembly encoder (a dependency, and a slow one). Rejected for now.
- **WebCodecs `VideoEncoder` + a WebM muxer**: faster than real time with exact timing, but no alpha in Obsidian's Chromium. Rejected.
- **Live layers on the map** (subject moving over a still ring, drawn by Ring Studio): seen only where Ring Studio runs, not on Atlas Online (ADR 0004). Rejected.

## Consequences

- A WebM from `MediaRecorder` has no duration in its header; Atlas loops it with `loop`. Check the loop seam on the map.
- Atlas plays only so many token videos at once (`tokenVideosPlaying`) and may show a video's first frame (`mapVideoMode`).
- The recipe keeps the subject and a background image as they are, in their own format, so the token can be baked again.

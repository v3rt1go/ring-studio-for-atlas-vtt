import { auraPixels, bakeLayerPixels, bakePixels, layOver, plainBand, subjectBox, type Framing, type LayerPixels, type Rgba, type Ring } from './bake.ts';
import { EFFECT_LOOP, type Effect, type EffectRunner } from './effects.ts';
import { frameTimes, type Frames } from './frames.ts';
import { lineMask, maskPixels, PRESET_LINES, type MaskPreset } from './masks.ts';
import type { RecipeLook } from './recipes.ts';
import type { RingDesign } from './ring-library.ts';
import { ringBox, ringOpening, type Frame } from './rings.ts';

/** Atlas keeps a still WebP that fits its 400 px token preset as it is, alpha included (ADR 0004). */
export const BAKE_SIZE = 400;

/** Everything a dynamic token is baked from; an animated layer gives its frame of the moment. */
export interface Look {
  subject: ImageBitmap;
  framing: Framing;
  /** 'none' while pop-out is off; a custom mask as `BAKE_SIZE` × `BAKE_SIZE` greyscale bytes. */
  mask: MaskPreset | Uint8Array;
  ring: RingDesign;
  ringShare: number;
  ringColour: string;
  /** `#rrggbb` or null; under an image it isn't drawn. */
  background: string | null;
  /** A picture, or the ring's own background (a Foundry ring set's `*-ring-bkg` frame), or null for none. */
  backgroundImage: ImageBitmap | 'ring' | null;
  /** In drawing order; any makes the token a WebM. */
  effects: Effect[];
}

/** A ring by its id; gone: the first of `rings`. */
export function ringOf(rings: readonly RingDesign[], id: string): RingDesign {
  return rings.find((design) => design.id === id) ?? rings[0];
}

/**
 * A recipe's or a preset's look on a subject, without a Studio: its ring by id (gone: the first of `rings`), a custom
 * mask as its cut line's pixels (the painting stays with its own subject), its background image as given, loaded.
 */
export function lookOf(
  { ring, mask, maskLine, backgroundImage, effects = [], framing, ...look }: RecipeLook, subject: ImageBitmap, rings: readonly RingDesign[], background: ImageBitmap | null,
): Look {
  return {
    ...look, subject, framing: { ...framing },
    ring: ringOf(rings, ring),
    mask: mask === 'custom' ? lineMask(maskLine ?? PRESET_LINES.top, BAKE_SIZE) : mask,
    backgroundImage: backgroundImage === 'ring' ? 'ring' : background,
    effects: effects.map((effect) => ({ ...effect })),
  };
}

/** Where the effects are drawn, and when: `t` ms into a loop of `loop` ms. */
export interface EffectClock {
  runner: EffectRunner;
  t: number;
  loop: number;
  /** Whether an Aura is drawn, so its shape is worked out (`auraPixels`, about 12 ms). */
  aura: boolean;
}

const ringImages = new Map<string, Promise<ImageBitmap>>();

/** The layers' buffers, filled again by every bake: each bake reads them before its next await, so bakes taking turns share them. */
const shared: LayerPixels = { inside: new Float64Array(0), ring: new Float64Array(0), popOut: new Float64Array(0) };
const layerBuffers = (): LayerPixels => {
  if (shared.inside.length !== BAKE_SIZE * BAKE_SIZE * 4) for (const key of ['inside', 'ring', 'popOut'] as const) shared[key] = new Float64Array(BAKE_SIZE * BAKE_SIZE * 4);
  return shared;
};

function context(): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas');
  return context;
}

/** A frame of the ring's image on the canvas, centred, at the scale that puts the ring's outer edge at the ring share. */
async function frameAt(design: RingDesign & { url: string }, frame: Frame, ringShare: number): Promise<ImageData> {
  const { url } = design;
  if (!ringImages.has(url)) {
    // a data: or app: URL, which requestUrl can't read: the browser decodes it as an <img> does, asked for with CORS,
    // or a vault ring's app: URL taints the canvas and the bake can't read its pixels
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    ringImages.set(url, image.decode().then(() => createImageBitmap(image)));
  }
  const image = await ringImages.get(url)!;
  const scale = (ringShare * BAKE_SIZE) / (design.shape.outer * design.shape.frame.w);
  const canvas = context();
  // only the frame: a Foundry ring set holds every size of its ring in one image
  canvas.beginPath();
  canvas.rect((BAKE_SIZE - frame.w * scale) / 2, (BAKE_SIZE - frame.h * scale) / 2, frame.w * scale, frame.h * scale);
  canvas.clip();
  const centre = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
  canvas.drawImage(image, BAKE_SIZE / 2 - centre.x * scale, BAKE_SIZE / 2 - centre.y * scale, image.width * scale, image.height * scale);
  return canvas.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
}

/** The ring drawn at the ring share on the canvas, untinted. */
async function ringAt(design: RingDesign, ringShare: number): Promise<Ring> {
  if (!design.url) return plainBand(BAKE_SIZE, ringShare);
  const pixels = await frameAt(design, ringBox(design.shape), ringShare);
  // two pixels under the ring: no see-through seam along its soft inner edge
  return { pixels, inner: design.shape.inner, opening: ringOpening(pixels, 2) };
}

/** The background as the bake takes it: a picture covering the ring's circle, the ring's own, or the colour. */
async function backgroundAt(look: Look): Promise<string | Rgba | null> {
  const { backgroundImage: image, ring, ringShare } = look;
  if (image === 'ring') return ring.url && ring.shape.background ? frameAt(ring, ring.shape.background, ringShare) : null;
  if (!image) return look.background;
  const canvas = context();
  const box = ringShare * BAKE_SIZE;
  const scale = box / Math.min(image.width, image.height);
  canvas.drawImage(image, (BAKE_SIZE - image.width * scale) / 2, (BAKE_SIZE - image.height * scale) / 2, image.width * scale, image.height * scale);
  return canvas.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
}

/**
 * Bakes the look on a 400 × 400 canvas: the token image, and the subject's own layer (inside the ring and where it pops
 * out) for the Studio's step previews, unless `withLayer` is false. With a clock, its runner is given the layers (for
 * the effect picker's previews too) and draws the look's effects.
 */
export async function bakeSteps(look: Look, withLayer = true, clock?: EffectClock): Promise<{ baked: ImageData; layer: ImageData }> {
  const canvas = context();
  const box = subjectBox(look.subject.width, look.subject.height, BAKE_SIZE, look.framing);
  canvas.drawImage(look.subject, box.x, box.y, box.width, box.height);
  const baked = canvas.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
  const layer = canvas.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
  const ring = await ringAt(look.ring, look.ringShare);
  const layers = { subject: baked, mask: typeof look.mask === 'string' ? maskPixels(look.mask, BAKE_SIZE) : look.mask, ringShare: look.ringShare, ringColour: look.ringColour };
  // the same bake with a see-through ring and no background leaves only what the subject gives
  const clearRing = { ...ring, pixels: { width: BAKE_SIZE, height: BAKE_SIZE, data: new Uint8ClampedArray(BAKE_SIZE * BAKE_SIZE * 4) } };
  const background = await backgroundAt(look);
  if (withLayer) layer.data.set(bakePixels({ ...layers, ring: clearRing, background: null }, layerBuffers()));
  const split = bakeLayerPixels({ ...layers, ring, background }, layerBuffers());
  if (clock) clock.runner.setLayers(split, clock.aura ? auraPixels(split) : null);
  baked.data.set(clock && look.effects.length ? clock.runner.render(look.effects, clock.t, clock.loop).data : layOver(split.inside, split.ring, split.popOut));
  return { baked, layer };
}

/** Bakes the look on a 400 × 400 canvas. */
export async function bakeImage(look: Look, clock?: EffectClock): Promise<ImageData> {
  return (await bakeSteps(look, false, clock)).baked;
}

/** The loop a look's frames are baked over (`frameTimes`): its animated layers' and its effects' own. */
export function loopTimes(look: Look, subject: Frames, background: Frames | null): { times: number[]; step: number } {
  return frameTimes([subject.duration, background?.duration ?? 0, look.effects.length ? EFFECT_LOOP : 0]);
}

/** The baked look as a transparent WebP, the token image Atlas keeps as it is. */
export async function bakeWebp(look: Look): Promise<Blob> {
  const canvas = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE);
  canvas.getContext('2d')?.putImageData(await bakeImage(look), 0, 0);
  return canvas.convertToBlob({ type: 'image/webp' });
}

/**
 * The look with an animated subject or background, or effects, as a looping WebM (ADR 0007): every frame baked first, then played
 * into a `MediaRecorder` at its time, so a slow bake can't stretch the video. Recording takes as long as the loop.
 * `progress` hears the share done, baking then recording.
 */
export async function bakeWebm(
  look: Look, subject: Frames, background: Frames | null, runner: EffectRunner | null, progress: (share: number) => void = () => undefined,
): Promise<Blob> {
  const { times, step } = loopTimes(look, subject, background);
  const loop = times.length * step;
  const baked: ImageBitmap[] = [];
  // still layers are baked once; then each frame only runs the effects over the layers the runner holds (about 1 ms)
  const still = runner && look.effects.length && !subject.duration && !background?.duration;
  try {
    for (const [i, t] of times.entries()) {
      const frame = { ...look, subject: await subject.at(t), backgroundImage: background ? await background.at(t) : look.backgroundImage };
      const aura = look.effects.some((effect) => effect.target === 'aura');
      const pixels = still && i > 0 ? runner.render(look.effects, t, loop) : await bakeImage(frame, runner ? { runner, t, loop, aura } : undefined);
      baked.push(await createImageBitmap(pixels));
      progress((baked.length / times.length) * 0.5);
      // a turn for the page to draw the progress bar: the bake runs on the main thread. Not on still art: it takes ~0.1 s,
      // and a Studio change let in meanwhile would swap the runner's layers under the frames still to come
      if (!still) await new Promise((resolve) => window.setTimeout(resolve));
    }
    return await record(baked, step, (share) => progress(0.5 + share * 0.5));
  } finally {
    for (const bitmap of baked) bitmap.close();
  }
}

/** Plays the frames into a VP9 WebM with alpha, each for `step` ms. */
async function record(frames: readonly ImageBitmap[], step: number, progress: (share: number) => void): Promise<Blob> {
  const canvas = createEl('canvas', { attr: { width: BAKE_SIZE, height: BAKE_SIZE } });
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  const stream = canvas.captureStream(0);
  const [track] = stream.getVideoTracks() as CanvasCaptureMediaStreamTrack[];
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 4_000_000 });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
  const stopped = new Promise((resolve) => recorder.addEventListener('stop', resolve, { once: true }));
  recorder.start();
  const start = performance.now();
  for (const [i, frame] of frames.entries()) {
    context.clearRect(0, 0, BAKE_SIZE, BAKE_SIZE);
    context.drawImage(frame, 0, 0);
    track.requestFrame();
    progress((i + 1) / frames.length);
    // held until the next frame's time: the last one too, or the loop ends early
    await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, start + (i + 1) * step - performance.now())));
  }
  recorder.stop();
  await stopped;
  track.stop();
  return new Blob(chunks, { type: 'video/webm' });
}

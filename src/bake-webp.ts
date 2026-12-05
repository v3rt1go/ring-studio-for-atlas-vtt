import { bakePixels, plainBand, subjectBox, type Framing, type Rgba, type Ring } from './bake.ts';
import { maskPixels, type MaskPreset } from './masks.ts';
import type { RingDesign } from './ring-library.ts';
import type { Frame } from './rings.ts';

/** Atlas keeps a still WebP that fits its 400 px token preset as it is, alpha included (ADR 0004). */
export const BAKE_SIZE = 400;

/** Everything a dynamic token is baked from. */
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
}

const ringImages = new Map<string, Promise<ImageBitmap>>();

function context(): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas');
  return context;
}

/** A frame of the ring's image on the canvas, centred, at the scale that puts the ring's outer edge at the ring share. */
async function frameAt(design: RingDesign & { url: string }, frame: Frame, ringShare: number): Promise<ImageData> {
  const { url } = design;
  if (!ringImages.has(url)) ringImages.set(url, fetch(url).then((response) => response.blob()).then((blob) => createImageBitmap(blob)));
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
  return { pixels: await frameAt(design, design.shape.frame, ringShare), inner: design.shape.inner };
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

/** Bakes the look on a 400 × 400 canvas: the token image, and the subject's own layer (inside the ring and where it pops out) for the Studio's step previews. */
export async function bakeSteps(look: Look): Promise<{ baked: ImageData; layer: ImageData }> {
  const canvas = context();
  const box = subjectBox(look.subject.width, look.subject.height, BAKE_SIZE, look.framing);
  canvas.drawImage(look.subject, box.x, box.y, box.width, box.height);
  const baked = canvas.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
  const layer = canvas.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
  const ring = await ringAt(look.ring, look.ringShare);
  const layers = { subject: baked, mask: typeof look.mask === 'string' ? maskPixels(look.mask, BAKE_SIZE) : look.mask, ringShare: look.ringShare, ringColour: look.ringColour };
  // the same bake with a see-through ring and no background leaves only what the subject gives
  const clearRing = { pixels: { width: BAKE_SIZE, height: BAKE_SIZE, data: new Uint8ClampedArray(BAKE_SIZE * BAKE_SIZE * 4) }, inner: ring.inner };
  layer.data.set(bakePixels({ ...layers, ring: clearRing, background: null }));
  baked.data.set(bakePixels({ ...layers, ring, background: await backgroundAt(look) }));
  return { baked, layer };
}

/** Bakes the look on a 400 × 400 canvas. */
export async function bakeImage(look: Look): Promise<ImageData> {
  return (await bakeSteps(look)).baked;
}

/** The baked look as a transparent WebP, the token image Atlas keeps as it is. */
export async function bakeWebp(look: Look): Promise<Blob> {
  const canvas = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE);
  canvas.getContext('2d')?.putImageData(await bakeImage(look), 0, 0);
  return canvas.convertToBlob({ type: 'image/webp' });
}

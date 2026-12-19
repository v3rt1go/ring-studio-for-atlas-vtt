// Animated layers (ADR 0007): a subject's or a background's frames over time, as the bitmaps the bake draws. A still is
// one frame that lasts forever. `frameTimes` is pure, so it is tested; the rest needs the DOM.
import type { App, TFile } from 'obsidian';
import { isAnimated } from './animated.ts';

/** Frames are taken at this rate, for a loop of at most `LONGEST` ms. */
export const FPS = 20;
export const LONGEST = 10_000;
/** Bitmaps a layer's `at` keeps alive: a preview bake may still draw one it handed out a few calls ago. */
const KEPT = 4;

export interface Frames {
  /** The loop's length in ms; 0 for a still. */
  readonly duration: number;
  readonly first: ImageBitmap;
  /** The frame showing `t` ms in, looping. Owned by the layer: good until `KEPT` later calls. */
  at(t: number): Promise<ImageBitmap>;
  close(): void;
}

/** The times frames are baked at for layers of these durations: across the longest, at most `LONGEST`, about `FPS` a second, each lasting `step` ms. None when every layer is still. */
export function frameTimes(durations: readonly number[]): { times: number[]; step: number } {
  const loop = Math.min(LONGEST, Math.max(0, ...durations.map((d) => (Number.isFinite(d) ? d : LONGEST))));
  if (loop <= 0) return { times: [], step: 0 };
  const count = Math.max(1, Math.round((loop * FPS) / 1000));
  const step = loop / count;
  return { times: Array.from({ length: count }, (_, i) => i * step), step };
}

const still = (first: ImageBitmap): Frames => ({ duration: 0, first, at: async () => first, close: () => first.close() });

/** A layer that turns frames into bitmaps one at a time (a video seeks), keeping the last few alive. */
function animated(duration: number, first: ImageBitmap, frame: (t: number) => Promise<ImageBitmap>, close: () => void): Frames {
  const kept: ImageBitmap[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  return {
    duration,
    first,
    at(t) {
      const next = queue.then(() => frame(((t % duration) + duration) % duration)).then((bitmap) => {
        if (bitmap !== first && !kept.includes(bitmap)) kept.push(bitmap);
        while (kept.length > KEPT) kept.shift()?.close();
        return bitmap;
      });
      queue = next.catch(() => undefined);
      return next;
    },
    close() {
      close();
      for (const bitmap of kept.splice(0)) bitmap.close();
      first.close();
    },
  };
}

/** An animated GIF, WebP or PNG, frame by frame with each frame's own duration (`ImageDecoder`). */
async function imageFrames(file: Blob): Promise<Frames> {
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  // the frame count is known once the tracks are, and whole once all the bytes are read
  await decoder.tracks.ready;
  await decoder.completed;
  const count = decoder.tracks.selectedTrack?.frameCount ?? 1;
  const starts: number[] = [];
  let duration = 0;
  let first: ImageBitmap | null = null;
  for (let i = 0; i < count; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    starts.push(duration);
    // a frame without a duration (or a zero one, as browsers treat it) shows for 100 ms
    duration += image.duration ? Math.max(20, image.duration / 1000) : 100;
    if (i === 0) first = await createImageBitmap(image);
    image.close();
  }
  if (!first) throw new Error('No frames');
  let shown = { index: 0, bitmap: first };
  return animated(duration, first, async (t) => {
    let index = starts.length - 1;
    while (index > 0 && starts[index] > t) index--;
    if (index !== shown.index) {
      const { image } = await decoder.decode({ frameIndex: index });
      shown = { index, bitmap: await createImageBitmap(image) };
      image.close();
    }
    return shown.bitmap;
  }, () => decoder.close());
}

/** A WebM or MP4, seeked to each time asked: seeking works while Obsidian's window is hidden, playing doesn't. */
async function videoFrames(file: Blob): Promise<Frames> {
  const video = createEl('video', { attr: { muted: '', playsinline: '', preload: 'auto' } });
  video.muted = true;
  video.src = URL.createObjectURL(file);
  const event = (name: 'loadeddata' | 'seeked'): Promise<void> => new Promise((resolve, reject) => {
    video.addEventListener(name, () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error("Can't read this video")), { once: true });
  });
  const seek = async (t: number): Promise<ImageBitmap> => {
    const seeked = event('seeked');
    video.currentTime = t / 1000;
    await seeked;
    return createImageBitmap(video);
  };
  try {
    await event('loadeddata');
    // a recorded WebM may say nothing of its length
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration * 1000 : LONGEST;
    return animated(duration, await seek(0), seek, () => {
      URL.revokeObjectURL(video.src);
      video.removeAttribute('src');
    });
  } catch (error) {
    URL.revokeObjectURL(video.src);
    throw error;
  }
}

/** A subject's or a background's frames; null where the browser can't read it. Its `type` says what it is. */
export async function loadFrames(file: Blob): Promise<Frames | null> {
  try {
    if (file.type.startsWith('video/')) return await videoFrames(file);
    if (await isAnimated(file)) return await imageFrames(file);
    return still(await createImageBitmap(file));
  } catch {
    return null;
  }
}

/** A vault file's bytes, typed by its extension. */
export async function vaultBlob(app: App, file: TFile): Promise<Blob> {
  return new Blob([await app.vault.readBinary(file)], { type: mimeOf(file.extension) });
}

/** A vault image's or video's frames; null where it is gone or the browser can't read it. */
export async function vaultFrames(app: App, path: string): Promise<Frames | null> {
  const file = app.vault.getFileByPath(path);
  return file && loadFrames(await vaultBlob(app, file));
}

const MIME: Record<string, string> = {
  png: 'image/png', apng: 'image/apng', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp',
  webm: 'video/webm', mp4: 'video/mp4', m4v: 'video/mp4',
};

/** The type of a file by its extension, which a vault file's bytes don't carry; `image/png` for one unknown. */
export const mimeOf = (extension: string): string => MIME[extension.toLowerCase()] ?? 'image/png';

/** The extensions a subject or a background may have. */
export const LAYER_EXTENSIONS = new Set(Object.keys(MIME));

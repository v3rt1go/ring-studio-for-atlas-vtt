// Ring files (docs/design.md, "Rings"): the layout Foundry ring sets use, and the one Ring Studio writes for a ring image that
// has none. Pure, so they are tested.
import type { Rgba } from './bake.ts';

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the ring is in its image. */
export interface RingShape {
  /** The square the ring is drawn from; it may reach past the image. */
  frame: Frame;
  /** The ring's outer edge, as a share of the frame's half width. */
  outer: number;
  /** Where the ring is opaque all round, as a share of its outer radius. */
  inner: number;
  /** A Foundry ring set's background for this ring (its `*-ring-bkg` frame), drawn the frame's size and place. */
  background?: Frame;
}

/** Foundry's rule: a ring frame puts the ring's inner edge two thirds of the way out from its centre. */
const INNER = 2 / 3;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFrame = (value: unknown): value is Frame =>
  isRecord(value) && ['x', 'y', 'w', 'h'].every((key) => typeof value[key] === 'number') && (value.w as number) > 0;

/** Atlas' token sizes (cells across) as the footprints Foundry ring sets draw a frame for (their `gridTarget`). */
const FOUNDRY_FOOTPRINTS = new Map([[0.75, 0.5], [0.875, 1], [1, 1], [1.5, 2], [2, 3], [2.5, 4]]);

/** The Foundry footprint of an Atlas token size; a size Atlas doesn't have yet is taken as it is. */
export function foundryFootprint(size: number): number {
  return FOUNDRY_FOOTPRINTS.get(size) ?? size;
}

const isRingFrame = (name: string, entry: unknown): entry is { frame: Frame; ringThickness: number; gridTarget?: unknown } =>
  /(^|-)ring$/.test(name) && isRecord(entry) && isFrame(entry.frame) && typeof entry.ringThickness === 'number';

/**
 * A ring file's shape: the `*-ring` frame drawn for `footprint` (the nearest `gridTarget`, the larger frame on a tie),
 * else its largest; the ring's inner edge two thirds out and its outer edge `ringThickness` (a share of the frame's
 * half width) further, and the `*-ring-bkg` frame of the same name if any. Null where it isn't a ring file.
 */
export function ringShape(json: unknown, footprint?: number): RingShape | null {
  if (!isRecord(json) || !isRecord(json.frames)) return null;
  let best: { name: string; frame: Frame; thickness: number; miss: number } | null = null;
  for (const [name, entry] of Object.entries(json.frames)) {
    if (!isRingFrame(name, entry)) continue;
    // a frame with no gridTarget is the last choice for a size, so it can't beat one drawn for it
    const miss = footprint === undefined ? 0 : typeof entry.gridTarget === 'number' ? Math.abs(entry.gridTarget - footprint) : Infinity;
    if (!best || miss < best.miss || (miss === best.miss && entry.frame.w > best.frame.w)) best = { name, frame: entry.frame, thickness: entry.ringThickness, miss };
  }
  if (!best) return null;
  const outer = INNER + best.thickness;
  const background = json.frames[`${best.name}-bkg`];
  return { frame: best.frame, outer, inner: INNER / outer, ...(isRecord(background) && isFrame(background.frame) && { background: background.frame }) };
}

/** The square of its image a ring is drawn from: its frame, grown to the ring's outer edge where that reaches past it. */
export function ringBox({ frame, outer }: RingShape): Frame {
  const grow = Math.max(1, outer);
  return { x: frame.x - (frame.w * (grow - 1)) / 2, y: frame.y - (frame.h * (grow - 1)) / 2, w: frame.w * grow, h: frame.h * grow };
}

/**
 * A ring's opening, from its transparency: the see-through pixels joined to the image's centre, 1 for each, grown
 * `tuck` pixels to reach under the ring. Null where the centre is opaque or the opening runs to the image's edge: no
 * ring closes round it.
 */
export function ringOpening({ width, height, data }: Rgba, tuck = 0): Uint8Array | null {
  let open = new Uint8Array(width * height);
  // shortcut: four bytes a pixel of the image, 64 MB for a 4096 px ring; a scanline fill if rings get bigger
  const stack = new Int32Array(width * height);
  let top = 0;
  const visit = (i: number): void => {
    if (open[i] || data[i * 4 + 3] >= 128) return;
    open[i] = 1;
    stack[top++] = i;
  };
  visit((height >> 1) * width + (width >> 1));
  if (!top) return null;
  while (top) {
    const i = stack[--top];
    const x = i % width;
    if (x === 0 || x === width - 1 || i < width || i >= width * (height - 1)) return null;
    visit(i - 1);
    visit(i + 1);
    visit(i - width);
    visit(i + width);
  }
  for (let step = 0; step < tuck; step++) {
    const grown = open.slice();
    for (let y = 1; y < height - 1; y++) {
      for (let i = y * width + 1; i < (y + 1) * width - 1; i++) grown[i] = open[i] | open[i - 1] | open[i + 1] | open[i - width] | open[i + width];
    }
    open = grown;
  }
  return open;
}

/** A ring in an image, in pixels: its opening's centre, and its edges from there. */
export interface RingEdges {
  x: number;
  y: number;
  /** The largest circle about the centre that the ring's art stays out of. */
  inner: number;
  /** How far the art reaches from the centre, sideways or up and down: the half width of the square that holds it all. */
  outer: number;
}

/** Art fainter than this (a glow's far end) may be cut by the canvas' edge. */
const VISIBLE = 32;

/**
 * The ring in an image, from its transparency (docs/design.md, "Rings"): centred on its opening, which need not be the
 * image's centre nor a circle; where no ring closes round the centre (a wreath open at the top), the circles about
 * the image's centre that are mostly opaque. Its outer edge is as far as its art reaches, so wings and spikes fit. Null
 * where there is no ring, or it is opaque to the centre: a disk.
 */
export function ringEdges(pixels: Rgba): RingEdges | null {
  const { width, height, data } = pixels;
  const open = ringOpening(pixels);
  let [x, y, inner] = [width / 2, height / 2, 0];
  if (open) {
    let [left, right, top, bottom] = [width, 0, height, 0];
    for (let i = 0; i < open.length; i++) {
      if (!open[i]) continue;
      left = Math.min(left, i % width);
      right = Math.max(right, i % width);
      top = Math.min(top, Math.floor(i / width));
      bottom = Math.max(bottom, Math.floor(i / width));
    }
    [x, y, inner] = [(left + right + 1) / 2, (top + bottom + 1) / 2, Infinity];
    // art over the middle of the opening's box: the image's centre is in the opening, so the ring has an inside there
    if (!open[Math.floor(y) * width + Math.floor(x)]) [x, y] = [width / 2, height / 2];
  } else {
    const band = opaqueBand(pixels);
    if (!band) return null;
    inner = band;
  }
  let outer = 0;
  for (let i = 0; i < width * height; i++) {
    const [dx, dy] = [(i % width) + 0.5 - x, Math.floor(i / width) + 0.5 - y];
    if (open && !open[i]) inner = Math.min(inner, Math.hypot(dx, dy));
    if (data[i * 4 + 3] >= VISIBLE) outer = Math.max(outer, Math.abs(dx) + 0.5, Math.abs(dy) + 0.5);
  }
  return outer > inner ? { x, y, inner, outer } : null;
}

/** The inner edge of the outermost band of circles about the image's centre that are mostly opaque; null where there is none, or it has no inside. */
function opaqueBand({ width, height, data }: Rgba): number | null {
  const radius = Math.floor(Math.min(width, height) / 2);
  const alpha = new Float64Array(radius);
  const count = new Float64Array(radius);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const r = Math.floor(Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2));
      if (r >= radius) continue;
      alpha[r] += data[(y * width + x) * 4 + 3];
      count[r]++;
    }
  }
  const opaque = (r: number): boolean => count[r] > 0 && alpha[r] / count[r] >= 128;
  let inner = radius - 1;
  while (inner >= 0 && !opaque(inner)) inner--;
  while (inner > 0 && opaque(inner - 1)) inner--;
  return inner > 0 ? inner : null;
}

const round = (n: number): number => Math.round(n * 10_000) / 10_000;

/** A ring file in Foundry's layout, with only the fields Ring Studio reads, for a ring with these edges. */
export function ringJson({ x, y, inner, outer }: RingEdges): object {
  const half = inner / INNER;
  const thickness = (outer - inner) / half;
  return {
    frames: {
      ring: {
        frame: { x: round(x - half), y: round(y - half), w: round(half * 2), h: round(half * 2) },
        ringThickness: round(thickness),
      },
    },
    // Foundry tints this band; Ring Studio tints the whole ring
    config: { defaultColorBand: { startRadius: round(INNER), endRadius: round(INNER + thickness) } },
  };
}

/** The vault rings last baked with, newest first, three at most: `used` put first, rings no longer in the vault dropped. */
export function recentRings(recent: readonly string[], used: string | null, vault: ReadonlySet<string>): string[] {
  return [...new Set([...(used === null ? [] : [used]), ...recent])].filter((id) => vault.has(id)).slice(0, 3);
}

/** What an uploaded ring is (docs/design.md, "Ring picker"): a ring set by its ring file, else a ring by its transparency. */
export type UploadKind =
  | { kind: 'set'; sizes: number; backgrounds: boolean }
  /** Its inner edge, as a share of the image's half width. */
  | { kind: 'ring'; inner: number }
  /** A wide image alone: a ring set's sprite sheet without its ring file. */
  | { kind: 'sheet' }
  | { kind: 'none' };

/** An uploaded image and the ring file that came with it, if any (`undefined`: none). */
export function uploadKind(json: unknown, pixels: Rgba): UploadKind {
  if (json !== undefined) {
    const frames = isRecord(json) && isRecord(json.frames) ? Object.entries(json.frames) : [];
    const sizes = frames.filter(([name, entry]) => isRingFrame(name, entry)).length;
    const backgrounds = frames.some(([name, entry]) => name.endsWith('-ring-bkg') && isRecord(entry) && isFrame(entry.frame));
    return sizes ? { kind: 'set', sizes, backgrounds } : { kind: 'none' };
  }
  if (pixels.width > 1.5 * pixels.height) return { kind: 'sheet' };
  const edges = ringEdges(pixels);
  return edges ? { kind: 'ring', inner: edges.inner / (Math.min(pixels.width, pixels.height) / 2) } : { kind: 'none' };
}

/** `name`, else `name 1`, `name 2`… : the first that isn't `taken`. */
export function freeName(name: string, taken: (candidate: string) => boolean): string {
  let candidate = name;
  for (let n = 1; taken(candidate); n++) candidate = `${name} ${n}`;
  return candidate;
}

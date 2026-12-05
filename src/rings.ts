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

/** A ring's edges in an image, in pixels from its centre. */
export interface RingEdges {
  inner: number;
  outer: number;
}

/**
 * The ring in an image, from its transparency: the outermost band of the circles about the centre that are mostly
 * opaque. Null where there is none, or where it is opaque to the centre: a disk, not a ring.
 */
export function ringEdges({ width, height, data }: Rgba): RingEdges | null {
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
  let outer = radius - 1;
  while (outer >= 0 && !opaque(outer)) outer--;
  if (outer < 0) return null;
  let inner = outer;
  while (inner > 0 && opaque(inner - 1)) inner--;
  return inner === 0 ? null : { inner, outer: outer + 1 };
}

const round = (n: number): number => Math.round(n * 10_000) / 10_000;

/** A ring file in Foundry's layout, with only the fields Ring Studio reads, for a ring with these edges. */
export function ringJson({ inner, outer }: RingEdges, width: number, height: number): object {
  const half = inner / INNER;
  const thickness = (outer - inner) / half;
  return {
    frames: {
      ring: {
        frame: { x: round(width / 2 - half), y: round(height / 2 - half), w: round(half * 2), h: round(half * 2) },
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

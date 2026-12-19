/** Pixels as a canvas' `ImageData` holds them: RGBA, row by row, not premultiplied. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface BakeLayers {
  /** The subject already fitted to the square canvas, which sets the size. */
  subject: Rgba;
  /** Greyscale, one byte per pixel of the canvas: 255 where the subject pops out (`maskPixels`). */
  mask: Uint8Array;
  ring: Ring;
  ringShare: number;
  /** `#rrggbb`: the ring image is multiplied by it, as Atlas tints its ring. */
  ringColour: string;
  /** `#rrggbb`, an image already drawn on the canvas, or null for none: the map shows through. */
  background: string | Rgba | null;
}

/** A ring image already drawn at the ring share on the canvas, and its inner edge as a share of its outer radius. */
export interface Ring {
  pixels: Rgba;
  /** Inside it the subject is drawn below the ring; where the ring is see-through there, the subject shows. */
  inner: number;
  /** The ring's own opening where it has a closed one, 1 for each pixel of it (`ringOpening`): the subject and the background fill it too, where it is no circle about the centre. */
  opening?: Uint8Array | null;
}

/** The plain band's inner edge as a share of its outer radius. */
export const PLAIN_INNER = 0.85;

/** The plain band, white so the ring colour tints it: a ring of the canvas' size at this ring share. */
export function plainBand(size: number, ringShare: number): Ring {
  const inner = PLAIN_INNER;
  const outer = (ringShare * size) / 2;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2);
      data.set([255, 255, 255, (cover(r, outer) - cover(r, outer * inner)) * 255], (y * size + x) * 4);
    }
  }
  return { pixels: { width: size, height: size, data }, inner };
}

/**
 * The bake's three layers, bottom to top, each RGBA row by row, colour 0–255 and alpha 0–1, unrounded: laid over each
 * other they give the bake to the last bit. Each is a shape an effect can fill (docs/design.md, "Effects").
 */
export interface LayerPixels {
  /** The background and the subject inside the ring. */
  inside: Float64Array;
  /** The tinted ring. */
  ring: Float64Array;
  /** The subject in the pop-out mask. */
  popOut: Float64Array;
}

/**
 * Bakes the layers (docs/design.md, "Layers, bottom to top"), into the buffers given (a bake a frame makes 15 MB of
 * layers otherwise) or new ones: background and subject inside the ring, ring, subject in
 * the pop-out mask where there is ring to pop out over. Inside the ring's clear opening the masked subject stays in the
 * Inside layer, so an Inside effect covers all of it. Each pixel's subject is drawn once, so no seam.
 */
export function bakeLayerPixels({ subject, mask, ring, ringShare, ringColour, background }: BakeLayers, into?: LayerPixels): LayerPixels {
  const size = subject.width;
  const centre = size / 2;
  const outer = (ringShare * size) / 2;
  const inner = outer * ring.inner;
  const tint = rgb(ringColour);
  const back = typeof background === 'string' ? rgb(background) : null;
  const backImage = typeof background === 'object' ? background?.data : undefined;
  // every pixel of every layer is written below, so buffers given are used as they are
  const layers = into ?? { inside: new Float64Array(size * size * 4), ring: new Float64Array(size * size * 4), popOut: new Float64Array(size * size * 4) };
  const px = [0, 0, 0, 0]; // the pixel being built, colour 0–255, alpha 0–1
  const put = (layer: Float64Array, i: number): void => layer.set(px, i * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const r = Math.hypot(x + 0.5 - centre, y + 0.5 - centre);
      const open = ring.opening?.[i] ?? 0;
      const insideRing = Math.max(cover(r, inner), open);
      const popOut = mask[i] / 255;
      const s = subject.data.subarray(i * 4, i * 4 + 4);
      const g = ring.pixels.data.subarray(i * 4, i * 4 + 4);
      const sa = s[3] / 255;
      // the mask's share that goes over the ring: all of it outside the opening, only where the ring has art inside it
      const onTop = popOut * (1 - insideRing * (1 - g[3] / 255));
      px.fill(0);
      // the background fills the ring's opening, grown under it; a ring with none, it tucks halfway into the band. The
      // circle would show past a frame whose art doesn't fill it (flourishes, gaps beside the band)
      const tuck = ring.opening ? open : cover(r, (inner + outer) / 2);
      if (back) over(px, back[0], back[1], back[2], tuck);
      if (backImage) over(px, backImage[i * 4], backImage[i * 4 + 1], backImage[i * 4 + 2], (backImage[i * 4 + 3] / 255) * tuck);
      const below = sa * (insideRing + popOut * (1 - insideRing) - onTop);
      over(px, s[0], s[1], s[2], below);
      put(layers.inside, i);
      px.fill(0);
      over(px, (g[0] * tint[0]) / 255, (g[1] * tint[1]) / 255, (g[2] * tint[2]) / 255, g[3] / 255);
      put(layers.ring, i);
      px.fill(0);
      // the part on top covers what the part below left uncovered, so the two together cover as the subject does: split
      // as plain alphas they'd let light through (a hairline along the ring's soft edge)
      const above = sa * onTop;
      over(px, s[0], s[1], s[2], above > 0 ? above / (1 - below) : 0);
      put(layers.popOut, i);
    }
  }
  return layers;
}

/** Lays layers over each other, the first at the bottom, as an image. */
export function layOver(...layers: Float64Array[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(layers[0].length);
  const px = [0, 0, 0, 0];
  for (let i = 0; i < out.length; i += 4) {
    px.fill(0);
    for (const l of layers) over(px, l[i], l[i + 1], l[i + 2], l[i + 3]);
    out.set([px[0], px[1], px[2], px[3] * 255], i);
  }
  return out;
}

/**
 * The Aura target's shape, 0–1 a pixel: the token's outline grown out into the room round it, fading to none at a tenth
 * of the canvas from it and at the canvas' edge, and none on the token itself. The reach is the room the art leaves,
 * not the ring share's: a frame narrower than its share (wings, a pendant) has room at its sides.
 */
export function auraPixels({ inside, ring, popOut }: LayerPixels): Float32Array {
  const size = Math.sqrt(inside.length / 4);
  const reach = size / 10;
  const aura = new Float32Array(size * size);
  const alpha = aura.map((_, i) => 1 - (1 - inside[i * 4 + 3]) * (1 - ring[i * 4 + 3]) * (1 - popOut[i * 4 + 3]));
  // distance to the token in px, near enough: a chamfer transform, forward then back
  const d = alpha.map((a) => (a >= 0.5 ? 0 : Infinity));
  const near = (i: number, nx: number, ny: number, cost: number): void => {
    if (nx >= 0 && nx < size && ny >= 0 && ny < size) d[i] = Math.min(d[i], d[ny * size + nx] + cost);
  };
  // dy 1: the pixels before, left and above; -1: after, right and below
  const pass = (y: number, x: number, dy: number): void => {
    const i = y * size + x;
    near(i, x - dy, y, 1);
    near(i, x, y - dy, 1);
    near(i, x - 1, y - dy, Math.SQRT2);
    near(i, x + 1, y - dy, Math.SQRT2);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pass(y, x, 1);
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) pass(y, x, -1);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      aura[i] = Math.max(0, Math.min(1 - d[i] / reach, (2 * edge) / reach, 1)) * (1 - alpha[i]);
    }
  }
  return aura;
}

/** Bakes the layers into one image: `bakeLayerPixels` laid over each other. */
export function bakePixels(layers: BakeLayers, into?: LayerPixels): Uint8ClampedArray {
  const { inside, ring, popOut } = bakeLayerPixels(layers, into);
  return layOver(inside, ring, popOut);
}

/** How much of the pixel at distance r from the centre a circle of this radius covers, smoothing its edge. */
function cover(r: number, radius: number): number {
  return Math.min(1, Math.max(0, radius - r + 0.5));
}

/** Draws a colour at alpha a over the pixel. */
function over(px: number[], r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  const below = px[3] * (1 - a);
  const alpha = a + below;
  px[0] = (r * a + px[0] * below) / alpha;
  px[1] = (g * a + px[1] * below) / alpha;
  px[2] = (b * a + px[2] * below) / alpha;
  px[3] = alpha;
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** Where the subject is drawn: its zoom (1 fits the canvas) and offset, as a share of the canvas. */
export interface Framing {
  zoom: number;
  x: number;
  y: number;
}

/** The subject's box on a size × size canvas: fitted by its longest side, zoomed about the centre, then moved. */
export function subjectBox(width: number, height: number, size: number, { zoom, x, y }: Framing): { x: number; y: number; width: number; height: number } {
  const scale = (zoom * size) / Math.max(width, height);
  return { x: (size - width * scale) / 2 + x * size, y: (size - height * scale) / 2 + y * size, width: width * scale, height: height * scale };
}

/** Zooms by `factor` (zoom kept within 0.5 to 3) about the canvas point (px, py), given as shares of the canvas: that point stays on the same part of the subject. */
export function zoomAt(framing: Framing, factor: number, px: number, py: number): Framing {
  const zoom = Math.min(3, Math.max(0.5, framing.zoom * factor));
  const k = zoom / framing.zoom;
  if (k === 1) return framing; // at a limit: scrolling on must not drift the subject
  // the subject's centre sits at 0.5 + x; it moves away from the point by k
  return { zoom, x: px + (0.5 + framing.x - px) * k - 0.5, y: py + (0.5 + framing.y - py) * k - 0.5 };
}

/**
 * The framing moved down just enough that the subject's art (alpha 16 and up) starts at or below the canvas' top, else as
 * given: a preset framed on one subject would cut a taller one's head off flat at the top.
 */
export function clearTop(subject: Rgba, size: number, framing: Framing): Framing {
  const { data, width, height } = subject;
  let first = 3;
  while (first < data.length && data[first] < 16) first += 4;
  if (first >= data.length) return framing;
  const box = subjectBox(width, height, size, framing);
  const top = box.y + (Math.floor(first / 4 / width) / height) * box.height;
  return top < 0 ? { ...framing, y: framing.y - top / size } : framing;
}

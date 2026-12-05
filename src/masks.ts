/** Where the subject may be drawn over the ring (docs/design.md, "masks"). Top-left and top-right only bake older recipes. */
export const MASK_PRESETS = ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'all', 'none'] as const;
export type MaskPreset = (typeof MASK_PRESETS)[number];

/**
 * A cut line: the subject pops out on one side. `angle` points to that side (radians clockwise from up), `offset` is
 * the line's distance from the centre that way and `softness` the width of its feathered edge, both shares of the canvas.
 */
export interface MaskLine {
  angle: number;
  offset: number;
  softness: number;
}

/** The presets the Studio shows, each a cut line through the centre; all puts its line on the canvas' bottom edge. */
export const PRESET_LINES = {
  top: { angle: 0, offset: 0, softness: 0 },
  bottom: { angle: Math.PI, offset: 0, softness: 0 },
  left: { angle: -Math.PI / 2, offset: 0, softness: 0 },
  right: { angle: Math.PI / 2, offset: 0, softness: 0 },
  all: { angle: 0, offset: -0.5, softness: 0 },
} as const satisfies Record<string, MaskLine>;
export type ShownPreset = keyof typeof PRESET_LINES;

/** A line as a greyscale mask of a size × size canvas, row by row: 255 where the subject pops out, 0 elsewhere. */
export function lineMask({ angle, offset, softness }: MaskLine, size: number): Uint8Array {
  const mask = new Uint8Array(size * size);
  const [nx, ny] = [Math.sin(angle), -Math.cos(angle)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // how far past the line, towards the pop-out side
      const t = ((x + 0.5) / size - 0.5) * nx + ((y + 0.5) / size - 0.5) * ny - offset;
      mask[y * size + x] = softness > 0 ? Math.round(255 * Math.min(1, Math.max(0, t / softness + 0.5))) : t > 0 ? 255 : 0;
    }
  }
  return mask;
}

/** A preset as a greyscale mask of a size × size canvas, as `lineMask` gives it. */
export function maskPixels(preset: MaskPreset, size: number): Uint8Array {
  if (preset in PRESET_LINES) return lineMask(PRESET_LINES[preset as ShownPreset], size);
  const mask = new Uint8Array(size * size);
  if (preset === 'none') return mask;
  // both halves together: top and the left or right one
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) mask[y * size + x] = y + 0.5 < size / 2 || (x + 0.5 < size / 2) === (preset === 'top-left') ? 255 : 0;
  }
  return mask;
}

/** A brush: its radius in canvas pixels, its feathered share of that radius (0 hard to 1), and whether it erases. */
export interface Brush {
  radius: number;
  softness: number;
  erase: boolean;
}

/**
 * Paints a stroke from one canvas point to another on a size × size mask, in place, leaving the ring's inside (within
 * `inner` pixels of the centre) as it is. A stroke only raises a pixel to its brush's value, or lowers it when erasing,
 * so going over the same place does not build up a soft edge.
 */
export function paintStroke(mask: Uint8Array, size: number, from: { x: number; y: number }, to: { x: number; y: number }, brush: Brush, inner: number): void {
  const { radius, softness, erase } = brush;
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(1, radius / 4));
  for (let step = 0; step <= steps; step++) {
    const cx = from.x + ((to.x - from.x) * step) / (steps || 1);
    const cy = from.y + ((to.y - from.y) * step) / (steps || 1);
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(size, Math.ceil(cy + radius)); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(size, Math.ceil(cx + radius)); x++) {
        if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) < inner) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const value = Math.round(255 * (softness > 0 ? Math.min(1, Math.max(0, (radius - d) / (radius * softness))) : d < radius ? 1 : 0));
        const i = y * size + x;
        mask[i] = erase ? Math.min(mask[i], 255 - value) : Math.max(mask[i], value);
      }
    }
  }
}

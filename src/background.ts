// Whether a subject is cut out. Pure, so it is tested.
import type { Rgba } from './bake.ts';

/** Whether any pixel is see-through: art that isn't cut out covers the ring where it pops out. */
export function hasTransparency({ data }: Rgba): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

// Which baked images still wait for the creator to save them. No imports, so it is tested.

/** How long after the creator closes its save may still land: Update closes it while the image is being written. */
export const SAVE_GRACE_MS = 10_000;

/**
 * A baked image waits for its save until it is saved once, or until the grace after the creator closes runs out. After
 * a Cancel nothing is saved, so a later save of the same image (another Edit token) isn't taken as this bake's.
 */
export function waitsForSave(entry: { saved: boolean; closedAt: number | null }, now: number): boolean {
  return !entry.saved && (entry.closedAt === null || now - entry.closedAt <= SAVE_GRACE_MS);
}

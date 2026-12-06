// Atlas' Ring Color on a baked token (ADR 0006). Atlas tints only its own ring, which a baked token has off, so Ring
// Studio draws a band in the token's colour at the ring's outer edge: on that one token, in every Atlas map view of this
// Obsidian, the player window included. Atlas Online's players don't run Ring Studio and don't see it.
// Reaches into Atlas 0.22 internals: `AtlasView.getStore()` and `.renderer` (`PixiRendererOrchestrator`), its private
// `tokenRenderer`, whose `getTokenSprites()`, private `tokenContainer` and `pixiApp`, and each token group's `tokenData`,
// `tokenSize`, `strokeWidth` and `tokenBackground` child. Each is checked; a changed one draws nothing.
import type { App } from 'obsidian';

const ATLAS_MAP_VIEW = 'atlas-vtt';
export const MARK_LABEL = 'ringStudioMark';

/** A placed token, as its token group holds it. */
export interface MarkedToken {
  imagePath?: string;
  showRing?: boolean;
  ringColor?: string | null;
}

/** The parts of an Atlas PIXI v8 node Ring Studio uses. */
export interface PixiNode {
  label: string;
  getChildByLabel(label: string): PixiNode | null;
  addChild(child: PixiNode): unknown;
  removeChild(child: PixiNode): unknown;
  destroy(): void;
}

export interface TokenGroup extends PixiNode {
  tokenData?: MarkedToken;
  tokenSize?: number;
  strokeWidth?: number;
}

interface Band extends PixiNode {
  zIndex: number;
  eventMode: string;
  /** What it was drawn for: colour and size. */
  markKey?: string;
  circle(x: number, y: number, radius: number): Band;
  stroke(style: { width: number; color: number; alignment: number }): Band;
}

/**
 * The band's colour on this token: its own Ring Color, while its Atlas ring is off and its image is one Ring Studio
 * baked in another colour. `bakedColour` gives the colour an image was baked in, null where Ring Studio didn't bake it.
 */
export function markColour(token: MarkedToken, bakedColour: (imagePath: string) => string | null): string | null {
  if (token.showRing !== false || !token.ringColor || !/^#[0-9a-f]{6}$/i.test(token.ringColor) || !token.imagePath) return null;
  const baked = bakedColour(token.imagePath);
  return baked && baked.toLowerCase() !== token.ringColor.toLowerCase() ? token.ringColor : null;
}

/** Gives each token group the band it should have, and only it; true when any changed. */
export function syncMarks(groups: Iterable<TokenGroup>, bakedColour: (imagePath: string) => string | null): boolean {
  let changed = false;
  for (const group of groups) {
    const colour = group.tokenData ? markColour(group.tokenData, bakedColour) : null;
    const size = group.tokenSize ?? 0;
    const stroke = group.strokeWidth ?? 0;
    const key = colour && size > 0 ? `${colour} ${size} ${stroke}` : null;
    const old = group.getChildByLabel(MARK_LABEL) as Band | null;
    if ((old?.markKey ?? null) === key) continue;
    changed = true;
    if (old) {
      group.removeChild(old);
      old.destroy();
    }
    // Atlas' own PIXI Graphics class, from the circle every token group has: a second PIXI can't draw into Atlas' canvas
    const Graphics = group.getChildByLabel('tokenBackground')?.constructor as (new () => Band) | undefined;
    if (!key || !colour || !Graphics) continue;
    // as Atlas' flat ring: the ring's outer diameter, one stroke wide
    const width = Math.max(2, stroke);
    const band = new Graphics().circle(0, 0, (size + 2 * stroke) / 2 - width / 2)
      .stroke({ width, color: Number.parseInt(colour.slice(1), 16), alignment: 0.5 });
    Object.assign(band, { label: MARK_LABEL, zIndex: 2, eventMode: 'none', markKey: key });
    group.addChild(band);
  }
  return changed;
}

interface TokenRenderer {
  getTokenSprites?(): Record<string, TokenGroup | null>;
  tokenContainer?: { on?(event: string, fn: () => void): void; off?(event: string, fn: () => void): void };
  pixiApp?: { render?(): void } | null;
}

interface AtlasMapView {
  getStore?(): { subscribe?(listener: () => void): () => void } | undefined;
  renderer?: { tokenRenderer?: TokenRenderer } | null;
}

interface Watched {
  unsubscribe?: () => void;
  container?: TokenRenderer['tokenContainer'];
}

/** Keeps the bands on every open Atlas map view; `refresh` after `bakedColour` changed, `stop` takes them away. */
export function markRingColours(app: App, bakedColour: (imagePath: string) => string | null): { refresh(): void; stop(): void } {
  const watched = new Map<AtlasMapView, Watched>();
  let frame = 0;
  let stopped = false;
  const later = (): void => {
    if (!stopped) frame ||= window.requestAnimationFrame(sync);
  };
  const each = (fn: (view: AtlasMapView, tokens: TokenRenderer | undefined, entry: Watched) => void): void => {
    for (const [view, entry] of watched) {
      try {
        fn(view, view.renderer?.tokenRenderer, entry);
      } catch (error) {
        console.debug('Ring Studio: could not mark Ring Color on an Atlas map', error);
      }
    }
  };
  // after Atlas' own update of the frame: a token group is redrawn, or drawn once its art has loaded
  function sync(): void {
    frame = 0;
    each((_, tokens, entry) => {
      if (tokens?.tokenContainer !== entry.container) {
        entry.container?.off?.('childAdded', later);
        entry.container = tokens?.tokenContainer;
        entry.container?.on?.('childAdded', later);
      }
      const groups = Object.values(tokens?.getTokenSprites?.() ?? {}).filter((group): group is TokenGroup => Boolean(group));
      if (syncMarks(groups, stopped ? () => null : bakedColour)) tokens?.pixiApp?.render?.();
    });
  }
  const scan = (): void => {
    const open = new Set(app.workspace.getLeavesOfType(ATLAS_MAP_VIEW).map((leaf) => leaf.view as unknown as AtlasMapView));
    for (const [view, entry] of watched) {
      if (open.has(view)) continue;
      entry.unsubscribe?.();
      entry.container?.off?.('childAdded', later);
      watched.delete(view);
    }
    for (const view of open) {
      if (watched.has(view)) continue;
      const store = typeof view.getStore === 'function' ? view.getStore() : undefined;
      watched.set(view, { unsubscribe: store?.subscribe?.(later) });
    }
    later();
  };
  const ref = app.workspace.on('layout-change', scan);
  scan();
  return {
    refresh: later,
    stop() {
      app.workspace.offref(ref);
      window.cancelAnimationFrame(frame);
      stopped = true;
      sync();
      each((_, __, entry) => {
        entry.unsubscribe?.();
        entry.container?.off?.('childAdded', later);
      });
      watched.clear();
    },
  };
}

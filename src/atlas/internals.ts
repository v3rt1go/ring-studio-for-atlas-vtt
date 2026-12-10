// Every reach into Atlas VTT's internals is in this file: Atlas has no official calls for these.
// Each one checks what it finds and gives up quietly when an Atlas release has changed it.
import type { App, EventRef } from 'obsidian';
import { CREATOR } from './dom.ts';
import { mapWithoutRing, ringColourIn, ringColourOf, type PlacedToken, type PlacedTokens } from './maps.ts';

const ATLAS_MAP_VIEW = 'atlas-vtt';

/** One card of the token creator, read when asked: React may have redrawn it since. */
export interface CreatorCard {
  name: string;
  /** The picture the card shows, any URL `fetch` reads (the stored image, or a `blob:` after a new one). */
  imageUrl: string | null;
  /** Edit token: the stored token image, Atlas' `editToken.imagePath`. */
  imagePath: string | null;
  /** The file the card was made from (Atlas' `preview.file`): an upload, or the image given in its place; null for a stored token unchanged. */
  file: File | null;
  /** Create token: the card isn't a stored token yet. */
  creating: boolean;
  /** The token's size as the card's size menu has it, in cells across (Atlas' `TOKEN_SIZE_OPTIONS`); 1 where unread. */
  size: number;
  /** The card's element: the same while the card is shown. */
  element: HTMLElement;
  /**
   * Gives the card a new image as Atlas' own drop would, its Atlas ring off. Returns the element of the card that
   * now shows it, or null when it didn't take it. In Create token a drop adds a card, so the new card takes this one's
   * name and this one is removed; when any step fails the new card is removed instead.
   */
  give(image: Blob): Promise<HTMLElement | null>;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));

/** Polls until `found` gives something, for up to ten seconds: Atlas reads a dropped image slowly on a slow machine. */
async function until<T>(found: () => T | null | undefined | false): Promise<T | null> {
  for (let waited = 0; waited < 10_000; waited += 50) {
    const value = found();
    if (value) return value;
    await pause(50);
  }
  return null;
}

const imageUrlOf = (card: Element): string | null =>
  /^url\("(.+)"\)$/.exec((card.querySelector(CREATOR.cardImage) as HTMLElement | null)?.style.backgroundImage ?? '')?.[1] ?? null;

/** The fiber of a DOM element React drew, or nothing. */
function fiberOf(el: Element): ReactFiber | undefined {
  const key = Object.keys(el).find((name) => name.startsWith('__reactFiber$'));
  return key ? (el as unknown as Record<string, ReactFiber | undefined>)[key] : undefined;
}

/**
 * Edit token's stored image, the `imagePath` of the `editToken` Atlas' `TokenCreator` is given. Not found from the
 * card's picture: for a video token that is a `blob:` Atlas has already let go of (Atlas 0.22.1), so the card is empty.
 */
function editedImagePath(card: HTMLElement): string | null {
  let fiber: ReactFiber | null | undefined = fiberOf(card);
  for (let up = 0; fiber && up < 80; up++, fiber = fiber.return) {
    const edit = (fiber.memoizedProps as { editToken?: { imagePath?: unknown } } | null | undefined)?.editToken;
    if (edit) return typeof edit.imagePath === 'string' ? edit.imagePath : null;
  }
  return null;
}

/**
 * The file a card was made from, from the `preview` its `TokenPreviewCard` is given. Not the card's picture: for an
 * animated upload that is Atlas' still preview of it.
 */
function cardFile(card: HTMLElement): File | null {
  let fiber: ReactFiber | null | undefined = fiberOf(card);
  for (let up = 0; fiber && up < 20; up++, fiber = fiber.return) {
    const preview = fiber.memoizedProps?.preview as { file?: unknown } | undefined;
    if (preview) return preview.file instanceof File ? preview.file : null;
  }
  return null;
}

/**
 * The card's token size. Its size menu shows a translated label, so this reads the value Atlas' `TokenSizeSelect`
 * gives its `ObsidianMenuDropdown` (`size:1.5`), from the React fiber above the menu's button.
 */
function sizeOf(card: HTMLElement): number {
  for (const button of Array.from(card.querySelectorAll(CREATOR.cardMenu))) {
    let fiber: ReactFiber | null | undefined = fiberOf(button);
    for (let up = 0; fiber && up < 20; up++, fiber = fiber.return) {
      const size = /^size:([\d.]+)$/.exec(String(fiber.memoizedProps?.value ?? ''));
      if (size) return Number(size[1]);
    }
  }
  return 1;
}

interface ReactFiber {
  memoizedProps?: { value?: unknown; editToken?: unknown; preview?: unknown } | null;
  return?: ReactFiber | null;
}

function readCard(card: HTMLElement): CreatorCard {
  const imageUrl = imageUrlOf(card);
  const name = nameOf(card)?.value ?? '';
  const creating = Boolean(card.closest(CREATOR.root)?.querySelector(CREATOR.source));
  return {
    name,
    imageUrl,
    imagePath: creating ? null : editedImagePath(card),
    file: cardFile(card),
    creating,
    size: sizeOf(card),
    element: card,
    async give(image) {
      const creator = card.closest(CREATOR.root);
      const target = creator?.querySelector(CREATOR.window);
      if (!creator || !target || !card.isConnected) return null;
      if (creating) return replaceInCreate(creator, target, card, image);
      // Off before the drop: Edit token copies the card's ring to the new image and crops it to a circle while it's on
      const ring = (): Element | null => creator.querySelector(`${CREATOR.card} ${CREATOR.cardRing}`);
      if (!(await ringOff(ring))) return null;
      // Atlas names the card after the file, with its `_` and `-` as spaces; WebP (a WebM when animated), or it's renamed on save
      drop(target, image, name);
      const fresh = await until(() => {
        const shown = creator.querySelector<HTMLElement>(CREATOR.card);
        const url = shown && imageUrlOf(shown);
        return url && url !== imageUrl ? shown : null;
      });
      const input = fresh && nameOf(fresh);
      if (!input) return null;
      if (input.value !== name) typeInto(input, name);
      return fresh;
    },
  };
}

const nameOf = (el: Element): HTMLInputElement | null => el.querySelector(CREATOR.cardName);

/** The baked images `give` dropped, as Atlas keeps them in its `preview.file`: a card made from one shows a bake. */
const given = new WeakSet<File>();

/**
 * Marks a card showing a bake (styles.css shows a note in place of its zoom row). Its crop is held: with the Atlas ring
 * off, Atlas cuts the image to a moved crop on save, which shifts the bake and loses its recipe (docs/design.md).
 */
const BAKED_CARD = 'data-ring-studio-baked';

function drop(target: Element, image: Blob, name: string): void {
  const data = new DataTransfer();
  const file = new File([image], `${name}.${image.type === 'video/webm' ? 'webm' : 'webp'}`, { type: image.type || 'image/webp' });
  given.add(file);
  data.items.add(file);
  target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
}

/** A React input: its own value setter, then the event React listens to. */
function typeInto(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Clicks the card's Token ring switch off if it's on; false when it didn't go off. */
async function ringOff(ring: () => Element | null): Promise<boolean> {
  if (ring()?.getAttribute('aria-checked') !== 'true') return true;
  (ring() as HTMLElement).click();
  return Boolean(await until(() => ring()?.getAttribute('aria-checked') === 'false'));
}

/** The element that scrolls the creator's cards: only those in and around its view are in the DOM. */
function scrollerOf(card: Element): HTMLElement | null {
  for (let el = card.parentElement; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1) return el;
  return null;
}

/**
 * Create token: the drop adds a card at the end, with the rail's ring and no tags or size, so it takes the source
 * card's name and its ring goes off; then the source card is removed with its own button. Cards may be scrolled out
 * of the DOM, so each is scrolled to: the new one at the end, the source one back where it was.
 */
async function replaceInCreate(creator: Element, target: Element, card: HTMLElement, image: Blob): Promise<HTMLElement | null> {
  const name = nameOf(card)?.value ?? '';
  const imageUrl = imageUrlOf(card);
  const scroller = scrollerOf(card);
  const back = scroller?.scrollTop ?? 0;
  const cards = (): HTMLElement[] => Array.from(creator.querySelectorAll<HTMLElement>(CREATOR.card));
  // a name no other card has, to find the new one by; Atlas reads it from the file name
  const marker = `ring studio ${Date.now()}`;
  drop(target, image, marker);
  // with its image: Atlas names the card before it shows the image
  const fresh = await until(() => cards().find((el) => nameOf(el)?.value === marker && imageUrlOf(el))
    ?? void (scroller && (scroller.scrollTop = scroller.scrollHeight)));
  if (!fresh) return null;
  // any failure from here removes the new card again, so the creator never keeps two
  const freshUrl = imageUrlOf(fresh);
  const undo = async (): Promise<null> => {
    const shown = await until(() => (fresh.isConnected ? fresh : cards().find((el) => imageUrlOf(el) === freshUrl))
      ?? void (scroller && (scroller.scrollTop = scroller.scrollHeight)));
    shown?.querySelector<HTMLElement>(CREATOR.cardRemove)?.click();
    return null;
  };
  const input = nameOf(fresh);
  if (!input) return undo();
  typeInto(input, name);
  if (!(await ringOff(() => fresh.querySelector(CREATOR.cardRing)))) return undo();
  const source = await until(() => cards().find((el) => el !== fresh && imageUrlOf(el) === imageUrl)
    ?? void (scroller && (scroller.scrollTop = back)));
  const remove = source?.querySelector<HTMLElement>(CREATOR.cardRemove);
  if (!remove) return undo();
  remove.click();
  return fresh;
}

/**
 * Keeps an element made by `make` right after the Token ring switch of every token card of Create token and Edit
 * token. Watches the document, since Atlas opens the creator from its Asset manager; `closed` runs each time the creator
 * goes (Create, Update or Cancel alike). Returns what removes the elements.
 */
export function addToCreatorCards(make: (card: () => CreatorCard) => HTMLElement, closed: () => void): () => void {
  const placed = new Map<HTMLElement, HTMLElement>();
  let open = false;
  const scan = (): void => {
    for (const [card, element] of placed) if (!card.isConnected) { element.remove(); placed.delete(card); }
    const creators = Array.from(document.querySelectorAll(CREATOR.root));
    // the creator gone (Create, Update or Cancel): `closed` runs once
    if (open && !creators.length) closed();
    open = creators.length > 0;
    for (const creator of creators) {
      for (const card of Array.from(creator.querySelectorAll<HTMLElement>(CREATOR.card))) {
        const ring = card.querySelector(CREATOR.cardRing);
        if (!ring) continue;
        let element = placed.get(card);
        if (!element) placed.set(card, (element = make(() => readCard(card))));
        if (ring.nextElementSibling !== element) ring.after(element);
        const file = cardFile(card);
        card.toggleAttribute(BAKED_CARD, Boolean(file && given.has(file)));
      }
    }
  };
  // before Atlas' own handlers see them; the card's select and remove buttons still work, and the wheel still scrolls the grid
  const holdCrop = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(`[${BAKED_CARD}] ${CREATOR.cardArt}`) && !target.closest('button')) event.stopPropagation();
  };
  const held = ['pointerdown', 'dblclick', 'wheel'];
  for (const type of held) document.addEventListener(type, holdCrop, true);
  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => {
    observer.disconnect();
    for (const type of held) document.removeEventListener(type, holdCrop, true);
    for (const [card, element] of placed) {
      element.remove();
      card.removeAttribute(BAKED_CARD);
    }
    placed.clear();
  };
}

interface MapStore {
  getState(): { isPlayerView?: boolean; mapPath?: string; objects?: { tokens?: PlacedTokens }; updateTokens?(entries: { id: string; changes: PlacedToken }[]): void };
  /** Atlas' undo history (`stores/history.ts`): what runs in `untracked` is no undo step. */
  temporal?: { getState(): { untracked?<T>(fn: () => T): T } };
}

/** The GM map stores of the open maps; a player view mirrors one of them. */
function openMapStores(app: App): MapStore[] {
  return app.workspace.getLeavesOfType(ATLAS_MAP_VIEW).flatMap((leaf) => {
    const store = (leaf.view as unknown as { getStore?(): MapStore }).getStore?.();
    return store && !store.getState().isPlayerView ? [store] : [];
  });
}

/** The map files no open map holds. */
function closedMaps(app: App) {
  const open = new Set(openMapStores(app).map((store) => store.getState().mapPath));
  return app.vault.getFiles().filter((file) => file.extension === 'atlasmap' && !open.has(file.path));
}

/** The Atlas ring colour of a token placed with this image on any map, open ones first; null when none is placed. */
export async function placedRingColour(app: App, imagePath: string): Promise<string | null> {
  for (const store of openMapStores(app)) {
    const colour = ringColourOf(store.getState().objects?.tokens ?? {}, imagePath);
    if (colour) return colour;
  }
  for (const file of closedMaps(app)) {
    try {
      const colour = ringColourIn(await app.vault.cachedRead(file), imagePath);
      if (colour) return colour;
    } catch {
      // not a map this Atlas can read: skipped
    }
  }
  return null;
}

/**
 * Switches the Atlas ring off on every token placed with this image, on open maps (no undo step) and in closed map
 * files, as Atlas' own `setTokenRing` does (`services/tokenRingSync.ts`), which plugins can't call. The token's
 * library record is the creator's to save.
 */
export async function turnOffPlacedRings(app: App, imagePath: string): Promise<void> {
  for (const store of openMapStores(app)) {
    const state = store.getState();
    const entries = Object.entries(state.objects?.tokens ?? {})
      .filter(([, token]) => token.imagePath === imagePath && token.showRing !== false)
      .map(([id]) => ({ id, changes: { showRing: false } }));
    if (!entries.length || !state.updateTokens) continue;
    const update = (): void => state.updateTokens?.(entries);
    const history = store.temporal?.getState();
    if (history?.untracked) history.untracked(update);
    else update();
  }
  for (const file of closedMaps(app)) {
    try {
      if (mapWithoutRing(await app.vault.read(file), imagePath) === null) continue;
      await app.vault.process(file, (content) => mapWithoutRing(content, imagePath) ?? content);
    } catch (error) {
      console.error(`Ring Studio: could not switch the Atlas ring off in ${file.path}`, error);
    }
  }
  app.workspace.trigger('atlas-vtt:refresh-assets');
}

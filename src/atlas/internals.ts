// Every reach into Atlas VTT's internals is in this file: Atlas has no official calls for these.
// Each one checks what it finds and gives up quietly when an Atlas release has changed it.
import type { App } from 'obsidian';
import { filesIn } from '../vault.ts';
import { CREATOR } from './dom.ts';
import { mapWithoutRing, type PlacedToken, type PlacedTokens } from './maps.ts';

const ATLAS_MAP_VIEW = 'atlas-vtt';
/** Where Atlas keeps its maps, a constant in Atlas' code (not a setting). */
const ATLAS_FOLDER = 'atlas-vtt';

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
  /^url\("(.+)"\)$/.exec(card.querySelector<HTMLElement>(CREATOR.cardImage)?.style.backgroundImage ?? '')?.[1] ?? null;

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

/** The `preview` a card's `TokenPreviewCard` is given (Atlas' `TokenPreview`), unchecked; null when not found. */
function previewOf(card: HTMLElement): { id?: unknown; file?: unknown; tags?: unknown; size?: unknown } | null {
  let fiber: ReactFiber | null | undefined = fiberOf(card);
  for (let up = 0; fiber && up < 20; up++, fiber = fiber.return) {
    const preview = fiber.memoizedProps?.preview;
    if (preview && typeof preview === 'object') return preview;
  }
  return null;
}

/**
 * The file a card was made from, its preview's `file`. Not the card's picture: for an animated upload that is Atlas'
 * still preview of it.
 */
function cardFile(card: HTMLElement): File | null {
  const file = previewOf(card)?.file;
  return file instanceof File ? file : null;
}

/**
 * The card's token size. Its size menu shows a translated label, so this reads the value Atlas' `TokenSizeSelect`
 * gives its `ObsidianMenuDropdown` (`size:1.5`), from the React fiber above the menu's button.
 */
function sizeOf(card: HTMLElement): number {
  for (const button of Array.from(card.querySelectorAll(CREATOR.cardMenu))) {
    let fiber: ReactFiber | null | undefined = fiberOf(button);
    for (let up = 0; fiber && up < 20; up++, fiber = fiber.return) {
      const value = fiber.memoizedProps?.value;
      const size = typeof value === 'string' ? /^size:([\d.]+)$/.exec(value) : null;
      if (size) return Number(size[1]);
    }
  }
  return 1;
}

interface ReactFiber {
  memoizedProps?: { value?: unknown; editToken?: unknown; preview?: unknown; previews?: unknown; availableTags?: unknown; onCreateTag?: unknown } | null;
  return?: ReactFiber | null;
}

/** What `TokenCreatorRail` is given that Ring Studio uses, each checked. */
interface RailProps {
  previews: {
    addImages(images: { file: File; name: string; tags: string[]; showRing: boolean; size: number }[]): void;
    update(id: string, patch: { tags?: unknown; size?: unknown }): void;
    previews: { id?: unknown; tags?: unknown; size?: unknown; isOptimizing?: unknown }[];
  };
  availableTags: unknown[];
  /** A React prop, called unbound. */
  onCreateTag: (name: string) => Promise<unknown>;
}

/** The rail's props from its React fiber; null when Atlas has changed them. */
function railProps(creator: Element): RailProps | null {
  const rail = creator.querySelector(CREATOR.rail);
  let fiber: ReactFiber | null | undefined = rail ? fiberOf(rail) : undefined;
  for (let up = 0; fiber && up < 10; up++, fiber = fiber.return) {
    const props = fiber.memoizedProps;
    const previews = props?.previews as Partial<RailProps['previews']> | undefined;
    if (!previews) continue;
    const ok = typeof previews.addImages === 'function' && typeof previews.update === 'function' && Array.isArray(previews.previews)
      && Array.isArray(props?.availableTags) && typeof props?.onCreateTag === 'function';
    return ok ? (props as unknown as RailProps) : null;
  }
  return null;
}

/** Create token's rail, read when asked: its collection's tags, and new cards. */
export interface CreatorRail {
  /** The tags of the collection the rail has chosen. */
  tags: string[];
  /** Makes a tag in that collection; the name Atlas gave it. */
  createTag(name: string): Promise<string>;
  /** A card for each token, its Atlas ring off, size Medium, its crop held as a Studio bake's is. */
  addCards(cards: { file: File; name: string; tags: string[] }[]): void;
}

function readRail(creator: Element): CreatorRail | null {
  const props = railProps(creator);
  if (!props) return null;
  const { previews, availableTags, onCreateTag } = props;
  return {
    tags: availableTags.filter((tag): tag is string => typeof tag === 'string'),
    async createTag(name) {
      const made = await onCreateTag(name);
      return typeof made === 'string' && made ? made : name;
    },
    addCards(cards) {
      for (const card of cards) given.add(card.file);
      previews.addImages(cards.map((card) => ({ ...card, showRing: false, size: 1 })));
    },
  };
}

/**
 * The new card takes the tags and size of the one it replaced (its preview, read before it went): Atlas' drop adds a
 * card without them. Set again until the card's conversion has ended with them: in Atlas 0.23.0 an update made while
 * the new image converts is sometimes lost. Best effort, for up to ten seconds.
 */
async function carryOver(creator: Element, source: ReturnType<typeof previewOf>, toId: unknown): Promise<void> {
  if (!source || typeof toId !== 'string') return;
  // a source without a size keeps the new card's: waiting for `undefined` would never end
  const tagsOf = (tags: unknown): unknown[] => (Array.isArray(tags) ? tags : []);
  const patch = { tags: tagsOf(source.tags), ...(typeof source.size === 'number' ? { size: source.size } : {}) };
  await until(() => {
    const previews = railProps(creator)?.previews;
    const now = previews?.previews.find((preview) => preview.id === toId);
    if (!previews || !now) return true;
    const sameTags = JSON.stringify([...tagsOf(now.tags)].sort()) === JSON.stringify([...patch.tags].sort());
    if (!now.isOptimizing && sameTags && (patch.size === undefined || now.size === patch.size)) return true;
    previews.update(toId, patch);
    return false;
  });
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
 * Marks a card showing a bake (styles.css hides its zoom row). Its crop is held: with the Atlas ring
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
 * card's name, tags and size and its ring goes off; then the source card is removed with its own button. Cards may be scrolled out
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
  const freshId = previewOf(fresh)?.id;
  typeInto(input, name);
  if (!(await ringOff(() => fresh.querySelector(CREATOR.cardRing)))) return undo();
  const source = await until(() => cards().find((el) => el !== fresh && imageUrlOf(el) === imageUrl)
    ?? void (scroller && (scroller.scrollTop = back)));
  const remove = source?.querySelector<HTMLElement>(CREATOR.cardRemove);
  if (!source || !remove) return undo();
  const replaced = previewOf(source);
  remove.click();
  await carryOver(creator, replaced, freshId);
  return fresh;
}

/**
 * Keeps an element made by `card` right after the Token ring switch of every token card of Create token and Edit
 * token, and one made by `rail` after Create token's image sources, looking like them. Watches `doc`, since
 * Atlas opens the creator from its Asset manager; `closed` runs each time the creator goes (Create, Update or Cancel
 * alike). Returns what removes the elements.
 */
export function addToCreator(
  card: (card: () => CreatorCard) => HTMLElement, rail: (rail: () => CreatorRail | null) => HTMLElement, closed: () => void,
  doc: Document,
): () => void {
  const placed = new Map<HTMLElement, HTMLElement>();
  const rails = new Map<Element, HTMLElement>();
  let open = false;
  const scan = (): void => {
    for (const [el, element] of [...placed, ...rails]) if (!el.isConnected) { element.remove(); placed.delete(el as HTMLElement); rails.delete(el); }
    const creators = Array.from(doc.querySelectorAll(CREATOR.root));
    // the creator gone (Create, Update or Cancel): `closed` runs once
    if (open && !creators.length) closed();
    open = creators.length > 0;
    for (const creator of creators) {
      for (const el of Array.from(creator.querySelectorAll<HTMLElement>(CREATOR.card))) {
        const ring = el.querySelector(CREATOR.cardRing);
        if (!ring) continue;
        let element = placed.get(el);
        if (!element) placed.set(el, (element = card(() => readCard(el))));
        if (ring.nextElementSibling !== element) ring.after(element);
        const file = cardFile(el);
        el.toggleAttribute(BAKED_CARD, Boolean(file && given.has(file)));
      }
      // Create token only: Edit token has no image sources
      const sources = Array.from(creator.querySelectorAll(`${CREATOR.rail} ${CREATOR.source}`));
      const last = sources.filter((el) => !Array.from(rails.values()).includes(el as HTMLElement)).pop();
      if (!last) continue;
      let element = rails.get(creator);
      if (!element) {
        rails.set(creator, (element = rail(() => readRail(creator))));
        element.addClass(...Array.from(last.classList));
      }
      if (last.nextElementSibling !== element) last.after(element);
    }
  };
  // before Atlas' own handlers see them; the card's select and remove buttons still work, and the wheel still scrolls the grid
  const holdCrop = (event: UIEvent): void => {
    const node = event.targetNode;
    // nodeType, not instanceof: it holds for a node of any window
    const target = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : null;
    if (target?.closest(`[${BAKED_CARD}] ${CREATOR.cardArt}`) && !target.closest('button')) event.stopPropagation();
  };
  const held = ['pointerdown', 'dblclick', 'wheel'] as const;
  for (const type of held) doc.addEventListener(type, holdCrop, true);
  const observer = new MutationObserver(scan);
  observer.observe(doc.body, { childList: true, subtree: true });
  scan();
  return () => {
    observer.disconnect();
    for (const type of held) doc.removeEventListener(type, holdCrop, true);
    for (const [el, element] of placed) {
      element.remove();
      el.removeAttribute(BAKED_CARD);
    }
    for (const element of rails.values()) element.remove();
    placed.clear();
    rails.clear();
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

/**
 * The map files in Atlas' folder that no open map holds. Atlas 0.23.0 makes every map under `atlas-vtt/collections/`;
 * shortcut: a map moved outside `atlas-vtt/` is missed while closed, so a token on it keeps Atlas' ring until switched off by hand.
 */
function closedMaps(app: App) {
  const open = new Set(openMapStores(app).map((store) => store.getState().mapPath));
  return filesIn(app, ATLAS_FOLDER).filter((file) => file.extension === 'atlasmap' && !open.has(file.path));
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

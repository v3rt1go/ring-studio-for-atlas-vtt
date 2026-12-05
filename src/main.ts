import { normalizePath, Notice, Plugin, PluginSettingTab, setIcon, Setting, TFile, type App, type EventRef } from 'obsidian';
import { CREATOR_BUTTON } from './atlas/dom.ts';
import { addToCreatorCards, placedRingColour, turnOffPlacedRings, type CreatorCard } from './atlas/internals.ts';
import { loadRecipe, moveRecipe, saveRecipe, type RecipeLook } from './recipes.ts';
import { RINGS, uploadRing, vaultRings } from './ring-library.ts';
import { waitsForSave } from './saves.ts';
import { greyPixels, loadSubject, RingStudio } from './studio.ts';

/** A baked image handed to the creator, waiting for the creator to save it, then for its recipe to be written. */
interface Baked {
  webp: Uint8Array;
  look: RecipeLook;
  subject: Blob;
  /** A custom mask's greyscale PNG, or null. */
  mask: Blob | null;
  /** Edit token: the stored token image it is saved over. Create token: null, it is found by its bytes. */
  imagePath: string | null;
  saved: boolean;
  /** When the token creator it was given to closed; null while it is open. */
  closedAt: number | null;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The folder for rings and recipes until the user picks another. */
const DEFAULT_FOLDER = 'Ring Studio';

interface Settings {
  /** Unset: `DEFAULT_FOLDER`. */
  folder?: string;
  /** The vault rings last baked with, newest first (`recentRings`): their vault paths. */
  recentRings: string[];
}

export default class RingStudioPlugin extends Plugin {
  settings: Settings = { recentRings: [] };

  async onload(): Promise<void> {
    this.settings = { recentRings: [], ...((await this.loadData()) as Partial<Settings> | null) };
    this.addSettingTab(new RingStudioSettingTab(this));
    this.app.workspace.onLayoutReady(() => this.register(start(this)));
  }

  get folder(): string {
    return this.settings.folder ?? DEFAULT_FOLDER;
  }

  /** Moves nothing: Ring Studio reads the new folder, and the user moves the old one in Obsidian. */
  async setFolder(folder: string): Promise<void> {
    const path = normalizePath(folder.trim());
    this.settings.folder = path === '/' || path === DEFAULT_FOLDER ? undefined : path;
    await this.saveData(this.settings);
  }
}

class RingStudioSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: RingStudioPlugin) {
    super(plugin.app, plugin);
  }

  display(): void {
    this.containerEl.empty();
    new Setting(this.containerEl).setName('Folder')
      .setDesc('The vault folder for rings and recipes. Changing it moves nothing: move the old folder yourself.')
      .addText((text) => text.setPlaceholder(DEFAULT_FOLDER).setValue(this.plugin.settings.folder ?? '')
        .onChange((value) => this.plugin.setFolder(value || DEFAULT_FOLDER)));
  }
}

/** Adds the Ring Studio button to Atlas' token creator and keeps recipes with their token images; returns what stops it. */
function start(plugin: RingStudioPlugin): () => void {
  const { app, settings } = plugin;
  const studioFolder = (): string => plugin.folder;
  const save = (): Promise<void> => plugin.saveData(settings);
  const baked = new Set<Baked>();
  // the baked image a card shows, until the creator saves it: reopening the Studio on the card starts from it
  const shownBy = new WeakMap<HTMLElement, Baked>();
  // recipe writes and moves one at a time, so a move follows the write it moves
  let recipeWork = Promise.resolve();
  const queue = (work: () => Promise<void>): void => {
    recipeWork = recipeWork.then(work).catch((error) => console.error('Ring Studio: could not keep the recipe', error));
  };
  const saved = (entry: Baked, file: TFile): void => {
    entry.saved = true;
    // the path as it is now: Edit token renames an image whose format changed right after it writes it
    if (entry.imagePath) void turnOffPlacedRings(app, entry.imagePath);
    queue(() => saveRecipe(app, studioFolder(), file, entry.look, entry.subject, entry.mask));
  };
  const refs: EventRef[] = [
    app.vault.on('modify', (file) => {
      // the first save of the image after Apply is this bake's, whatever its size: Atlas may re-encode what it was given
      for (const entry of baked) {
        if (waitsForSave(entry, Date.now()) && entry.imagePath === file.path && file instanceof TFile) saved(entry, file);
      }
    }),
    app.vault.on('create', (file) => {
      if (!(file instanceof TFile)) return;
      const waiting = [...baked].filter((entry) => waitsForSave(entry, Date.now()) && !entry.imagePath && entry.webp.length === file.stat.size);
      if (!waiting.length) return;
      void app.vault.readBinary(file).then((data) => {
        const match = waiting.find((entry) => waitsForSave(entry, Date.now()) && sameBytes(entry.webp, new Uint8Array(data)));
        if (match) saved(match, file);
      });
    }),
    app.vault.on('rename', (file, old) => {
      for (const entry of baked) if (entry.imagePath === old) entry.imagePath = file.path;
      queue(() => moveRecipe(app, studioFolder(), old, file.path));
    }),
  ];
  const bake = (card: HTMLElement, entry: Omit<Baked, 'saved' | 'closedAt'>): void => {
    const kept = { ...entry, saved: false, closedAt: null };
    baked.add(kept);
    shownBy.set(card, kept);
  };
  const creatorClosed = (): void => {
    const now = Date.now();
    for (const entry of baked) {
      if (!waitsForSave(entry, now)) baked.delete(entry);
      else entry.closedAt ??= now;
    }
  };

  const removeButtons = addToCreatorCards(app, (card) => {
    const button = createEl('button', { cls: [...CREATOR_BUTTON, 'ring-studio-button'], attr: { type: 'button' } });
    setIcon(button.createSpan(), 'circle-dashed');
    button.createSpan({ text: 'Ring Studio' });
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const shown = card();
      const keepRecent = (recent: string[]): void => {
        settings.recentRings = recent;
        void save();
      };
      void openStudio(app, shown, studioFolder(), shownBy.get(shown.element) ?? null, bake, settings.recentRings, keepRecent);
    });
    return button;
  }, creatorClosed);
  return () => {
    removeButtons();
    for (const ref of refs) app.vault.offref(ref);
    baked.clear();
  };
}

async function openStudio(
  app: App, card: CreatorCard, studioFolder: string, shown: Baked | null, bake: (card: HTMLElement, entry: Omit<Baked, 'saved' | 'closedAt'>) => void,
  recent: readonly string[], keepRecent: (recent: string[]) => void,
): Promise<void> {
  try {
    if (!card.imageUrl) return void new Notice('Ring Studio: this token has no image yet.');
    const image = await (await fetch(card.imageUrl)).blob();
    // its recipe: still waiting for the creator's save, or saved with the token image
    const recipe = shown ?? (card.imagePath ? await loadRecipe(app, studioFolder, card.imagePath) : null);
    const subject = await loadSubject(recipe?.subject ?? image);
    if (!subject) return void new Notice("Ring Studio: can't read this token's image.");
    const start: RecipeLook = recipe?.look ?? {
      ring: RINGS[0].id,
      ringColour: card.imagePath ? await placedRingColour(app, card.imagePath) : '#ffffff',
      ringShare: 0.8,
      background: null,
      backgroundImage: null,
      mask: 'none',
      framing: { zoom: 1, x: 0, y: 0 },
    };
    const mask = recipe?.mask ? await greyPixels(recipe.mask).catch(() => null) : null;
    const rings = [...RINGS, ...(await vaultRings(app, studioFolder, card.size))];
    // Edit token after an Apply shows the baked image as a `blob:`, so the stored image is the one it was baked for
    const imagePath = card.imagePath ?? shown?.imagePath ?? null;
    const upload = (files: File[]) => uploadRing(app, studioFolder, card.size, files);
    new RingStudio(app, subject, start, mask, rings, recent, keepRecent, upload, async (webp, look, subjectFile, maskFile) => {
      const given = await card.give(webp);
      if (!given) {
        new Notice(`Ring Studio: ${card.creating ? 'Create' : 'Edit'} token did not take the baked image.`);
        return false;
      }
      bake(given, { webp: new Uint8Array(await webp.arrayBuffer()), look, subject: subjectFile, mask: maskFile, imagePath });
      return true;
    }).open();
  } catch (error) {
    new Notice(`Ring Studio: could not open the Ring Studio: ${error instanceof Error ? error.message : String(error)}`);
  }
}

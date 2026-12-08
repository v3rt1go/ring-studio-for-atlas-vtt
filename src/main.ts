import { normalizePath, Notice, Plugin, PluginSettingTab, setIcon, Setting, TFile, type App, type EventRef, type TextComponent } from 'obsidian';
import { CREATOR_BUTTON } from './atlas/dom.ts';
import { addToCreatorCards, placedRingColour, turnOffPlacedRings, type CreatorCard } from './atlas/internals.ts';
import { markRingColours } from './atlas/ring-marks.ts';
import { loadRecipe, madeFolder, moveRecipe, recipeColour, saveRecipe, type RecipeLook } from './recipes.ts';
import { downloadSampleRings, RINGS, uploadRing, vaultRingFiles, vaultRings } from './ring-library.ts';
import { LAYER_EXTENSIONS, mimeOf } from './frames.ts';
import { freeName } from './rings.ts';
import { PRESET_LINES, type ShownPreset } from './masks.ts';
import { waitsForSave } from './saves.ts';
import { greyPixels, holdEscape, loadSubject, RingStudio } from './studio.ts';

/** A baked image handed to the creator, waiting for the creator to save it, then for its recipe to be written. */
interface Baked {
  /** The baked token's bytes: a WebP, or a WebM when animated. */
  bytes: Uint8Array;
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
  /** The background images the Studio offers, and where Upload puts one. Unset: `<folder>/Backgrounds`. */
  backgroundFolder?: string;
  /** The vault rings last baked with, newest first (`recentRings`): their vault paths. */
  recentRings: string[];
  /** What the Studio starts from on a token with no recipe. */
  ring: string;
  /** Used when no placed token has an Atlas ring colour to start from. */
  ringColour: string;
  ringShare: number;
  popOut: ShownPreset | 'none';
}

const DEFAULTS: Settings = { recentRings: [], ring: RINGS[0].id, ringColour: '#ffffff', ringShare: 0.8, popOut: 'none' };

export default class RingStudioPlugin extends Plugin {
  settings: Settings = { ...DEFAULTS };

  async onload(): Promise<void> {
    this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<Settings> | null) };
    this.addSettingTab(new RingStudioSettingTab(this));
    this.app.workspace.onLayoutReady(() => this.register(start(this)));
  }

  get folder(): string {
    return this.settings.folder ?? DEFAULT_FOLDER;
  }

  get backgroundFolder(): string {
    return this.settings.backgroundFolder ?? `${this.folder}/Backgrounds`;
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
    const { containerEl: el, plugin } = this;
    const { settings } = plugin;
    const save = (): Promise<void> => plugin.saveData(settings);
    el.empty();
    new Setting(el).setHeading().setName('Ring Studio for Atlas VTT')
      .setDesc('Bakes token images in Atlas VTT\'s Create token and Edit token: open them, then click Ring Studio on a token.');
    new Setting(el).setName('Folder')
      .setDesc('The vault folder for rings (Rings/) and recipes (Recipes/). Changing it moves nothing: move the old folder yourself.')
      .addText((text) => text.setPlaceholder(DEFAULT_FOLDER).setValue(settings.folder ?? '')
        .onChange(async (value) => {
          await plugin.setFolder(value || DEFAULT_FOLDER);
          backgrounds.setPlaceholder(plugin.backgroundFolder);
        }));
    let backgrounds!: TextComponent;
    new Setting(el).setName('Backgrounds folder')
      .setDesc('The background images the Studio offers, and where Upload puts a new one. Empty: Backgrounds/ in the folder above.')
      .addText((text) => (backgrounds = text).setPlaceholder(`${plugin.folder}/Backgrounds`).setValue(settings.backgroundFolder ?? '').onChange((value) => {
        const path = normalizePath(value.trim());
        settings.backgroundFolder = value.trim() && path !== '/' ? path : undefined;
        void save();
      }));
    new Setting(el).setName('Sample rings')
      .setDesc('Downloads three rings (Aged brass, Brushed silver, Forged steel) from this plugin\'s GitHub repository into the Rings folder. Rings already there are kept.')
      .addButton((button) => button.setButtonText('Download').onClick(async () => {
        button.setDisabled(true);
        try {
          const added = await downloadSampleRings(this.app, plugin.folder);
          new Notice(added ? `Ring Studio: added ${added} sample ring${added === 1 ? '' : 's'}.` : 'Ring Studio: the sample rings are already there.');
          this.display();
        } catch (error) {
          new Notice(`Ring Studio: could not download the sample rings: ${error instanceof Error ? error.message : String(error)}`);
          button.setDisabled(false);
        }
      }));

    new Setting(el).setHeading().setName('New tokens').setDesc("Where the Studio starts on a token it hasn't baked before. A token with a recipe opens as it was baked.");
    const rings: Record<string, string> = Object.fromEntries(RINGS.map((ring) => [ring.id, ring.name]));
    for (const file of vaultRingFiles(this.app, plugin.folder).sort((a, b) => a.path.localeCompare(b.path))) rings[file.path] = file.basename;
    new Setting(el).setName('Ring').setDesc('Rings in the Rings folder are listed too.')
      .addDropdown((dropdown) => dropdown.addOptions(rings).setValue(settings.ring in rings ? settings.ring : RINGS[0].id)
        .onChange((value) => { settings.ring = value; void save(); }));
    new Setting(el).setName('Ring colour').setDesc("Used when the token isn't placed on a map with an Atlas ring colour.")
      .addColorPicker((picker) => picker.setValue(settings.ringColour).onChange((value) => { settings.ringColour = value; void save(); }));
    new Setting(el).setName('Ring share').setDesc("The ring's width in the token image.")
      .addSlider((slider) => slider.setLimits(0.6, 1, 0.01).setValue(settings.ringShare).setDynamicTooltip()
        .onChange((value) => { settings.ringShare = value; void save(); }));
    const presets: Record<string, string> = { none: 'Off' };
    for (const preset of Object.keys(PRESET_LINES)) presets[preset] = preset[0].toUpperCase() + preset.slice(1);
    new Setting(el).setName('Pop-out').setDesc('Where the subject pops out over the ring. Needs art with a transparent background.')
      .addDropdown((dropdown) => dropdown.addOptions(presets).setValue(settings.popOut)
        .onChange((value) => { settings.popOut = value as Settings['popOut']; void save(); }));
  }
}

/** Adds the Ring Studio button to Atlas' token creator and keeps recipes with their token images; returns what stops it. */
function start(plugin: RingStudioPlugin): () => void {
  const { app, settings } = plugin;
  plugin.registerDomEvent(window, 'keydown', holdEscape, true);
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
  // the colour each token image was baked in, read from its recipe once: the bands' check runs every frame a map changes
  const bakedColours = new Map<string, string | null>();
  const marks = markRingColours(app, (imagePath) => {
    if (bakedColours.has(imagePath)) return bakedColours.get(imagePath) ?? null;
    bakedColours.set(imagePath, null);
    void recipeColour(app, studioFolder(), imagePath).then((colour) => {
      bakedColours.set(imagePath, colour);
      if (colour) marks.refresh();
    }, () => undefined);
    return null;
  });
  const recipesChanged = (path: string): void => {
    if (!path.startsWith(`${studioFolder()}/Recipes/`)) return;
    bakedColours.clear();
    marks.refresh();
  };
  const refs: EventRef[] = [
    app.vault.on('modify', (file) => recipesChanged(file.path)),
    app.vault.on('create', (file) => recipesChanged(file.path)),
    app.vault.on('delete', (file) => recipesChanged(file.path)),
    app.vault.on('rename', (file, old) => { recipesChanged(file.path); recipesChanged(old); }),
    app.vault.on('modify', (file) => {
      // the first save of the image after Apply is this bake's, whatever its size: Atlas may re-encode what it was given
      for (const entry of baked) {
        if (waitsForSave(entry, Date.now()) && entry.imagePath === file.path && file instanceof TFile) saved(entry, file);
      }
    }),
    app.vault.on('create', (file) => {
      if (!(file instanceof TFile)) return;
      const waiting = [...baked].filter((entry) => waitsForSave(entry, Date.now()) && !entry.imagePath && entry.bytes.length === file.stat.size);
      if (!waiting.length) return;
      void app.vault.readBinary(file).then((data) => {
        const match = waiting.find((entry) => waitsForSave(entry, Date.now()) && sameBytes(entry.bytes, new Uint8Array(data)));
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

  const removeButtons = addToCreatorCards((card) => {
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
      void openStudio(app, shown, studioFolder(), plugin.backgroundFolder, shownBy.get(shown.element) ?? null, bake, settings, keepRecent);
    });
    return button;
  }, creatorClosed);
  return () => {
    removeButtons();
    marks.stop();
    for (const ref of refs) app.vault.offref(ref);
    baked.clear();
  };
}

/**
 * The card's picture: the file it was made from (the card shows a still preview of an animated one), else in Edit token
 * the stored file (Atlas shows a video token through a `blob:` it has already let go of), else what the card shows.
 */
async function cardImage(app: App, card: CreatorCard): Promise<Blob | null> {
  // Atlas types a vault video it reads as `image/webm`
  if (card.file) {
    const extension = card.file.name.split('.').pop()?.toLowerCase() ?? '';
    return new Blob([card.file], { type: LAYER_EXTENSIONS.has(extension) ? mimeOf(extension) : card.file.type });
  }
  const file = card.imagePath ? app.vault.getFileByPath(card.imagePath) : null;
  if (file) return new Blob([await app.vault.readBinary(file)], { type: mimeOf(file.extension) });
  return card.imageUrl ? (await fetch(card.imageUrl)).blob() : null;
}

async function openStudio(
  app: App, card: CreatorCard, studioFolder: string, backgroundFolder: string, shown: Baked | null, bake: (card: HTMLElement, entry: Omit<Baked, 'saved' | 'closedAt'>) => void,
  settings: Settings, keepRecent: (recent: string[]) => void,
): Promise<void> {
  try {
    // its recipe: still waiting for the creator's save, or saved with the token image unless Replace image gave a new one
    const recipe = shown ?? (card.imagePath && !card.file ? await loadRecipe(app, studioFolder, card.imagePath) : null);
    const image = recipe ? null : await cardImage(app, card);
    if (!recipe && !image) return void new Notice('Ring Studio: this token has no image yet.');
    const subject = await loadSubject(recipe?.subject ?? image!);
    if (!subject) return void new Notice("Ring Studio: can't read this token's image.");
    const start: RecipeLook = recipe?.look ?? {
      ring: settings.ring,
      ringColour: (card.imagePath ? await placedRingColour(app, card.imagePath) : null) ?? settings.ringColour,
      ringShare: settings.ringShare,
      background: null,
      backgroundImage: null,
      mask: settings.popOut,
      framing: { zoom: 1, x: 0, y: 0 },
    };
    const mask = recipe?.mask ? await greyPixels(recipe.mask).catch(() => null) : null;
    const rings = [...RINGS, ...(await vaultRings(app, studioFolder, card.size))];
    // Edit token after an Apply shows the baked image as a `blob:`, so the stored image is the one it was baked for
    const imagePath = card.imagePath ?? shown?.imagePath ?? null;
    const upload = (files: File[]) => uploadRing(app, studioFolder, card.size, files);
    const uploadBackground = async (file: File): Promise<string> => {
      const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!LAYER_EXTENSIONS.has(extension)) throw new Error(`${file.name} isn't an image or a video`);
      const folder = await madeFolder(app, backgroundFolder);
      const name = freeName(file.name.slice(0, -extension.length - 1) || 'background', (candidate) => app.vault.getAbstractFileByPath(`${folder}/${candidate}.${extension}`) !== null);
      return (await app.vault.createBinary(`${folder}/${name}.${extension}`, await file.arrayBuffer())).path;
    };
    new RingStudio(app, subject, start, mask, rings, settings.recentRings, keepRecent, upload, uploadBackground, backgroundFolder, async (token, look, subjectFile, maskFile) => {
      const given = await card.give(token);
      if (!given) {
        new Notice(`Ring Studio: ${card.creating ? 'Create' : 'Edit'} token did not take the baked image.`);
        return false;
      }
      bake(given, { bytes: new Uint8Array(await token.arrayBuffer()), look, subject: subjectFile, mask: maskFile, imagePath });
      return true;
    }, card.name).open();
  } catch (error) {
    new Notice(`Ring Studio: could not open the Ring Studio: ${error instanceof Error ? error.message : String(error)}`);
  }
}

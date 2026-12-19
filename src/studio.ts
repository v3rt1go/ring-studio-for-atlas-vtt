import { ButtonComponent, FuzzySuggestModal, type FuzzyMatch, Modal, Notice, setIcon, Setting, ToggleComponent, type App, type TFile } from 'obsidian';
import { NATIVE_MODAL_CLASSES } from './atlas/dom.ts';
import { hasTransparency } from './background.ts';
import { BAKE_SIZE, bakeSteps, bakeWebm, bakeWebp, loopTimes, type Look } from './bake-webp.ts';
import { zoomAt } from './bake.ts';
import { DEFAULT_STRENGTH, EFFECT_LOOP, EFFECTS, EffectRunner, type EffectKind, type Target } from './effects.ts';
import { FPS, LAYER_EXTENSIONS, loadFrames, mimeOf, type Frames } from './frames.ts';
import { MaskEditor, type CustomMask } from './mask-editor.ts';
import { legacyMaskOf, lineMask, maskPixels, PRESET_LINES, type MaskPreset, type ShownPreset } from './masks.ts';
import { presetFiles, presetNameProblem, readPreset, savePreset } from './presets.ts';
import { lookSummary, recipeText, type RecipeLook } from './recipes.ts';
import { RINGS, type RingDesign } from './ring-library.ts';
import { recentRings, ringBox } from './rings.ts';
import { filesIn } from './vault.ts';

// The size a 1 × 1 token is drawn at on a map, about
const MAP_SIZE = 70;
const POP_OUT_PRESETS = Object.keys(PRESET_LINES) as ShownPreset[];
const APPLIES_TO: Record<Target, string> = { ring: 'Ring', inside: 'Inside', token: 'Token', aura: 'Aura' };
/** The Preset group's icon and title; it has no look summary, so it stands apart from GROUPS. */
const PRESET_GROUP = ['palette', 'Preset'] as const;
/** The Studio's groups, in order: each one's icon and title. */
const GROUPS = { subject: ['user', 'Subject'], ring: ['circle', 'Ring'], background: ['paint-bucket', 'Background'], effects: ['sparkles', 'Effects'] } as const;
type Group = keyof typeof GROUPS;

/** A subject ready to bake: its file and its frames (one for a still). */
export interface Subject {
  file: Blob;
  frames: Frames;
}

/** Decodes a subject; null where the browser can't. */
export async function loadSubject(file: Blob): Promise<Subject | null> {
  const frames = await loadFrames(file);
  return frames && { file, frames };
}

/** Saves a file with the browser's download. */
function download(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  createEl('a', { attr: { href: url, download: name } }).click();
  // the download has read it by then
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Upload and Vault, the same in every section. */
function fileButtons(setting: Setting, upload: string, onUpload: () => void, vault: string, onVault: () => void): void {
  setting.addButton((button) => labelled(button, 'upload', 'Upload').setTooltip(upload).onClick(onUpload));
  setting.addButton((button) => labelled(button, 'vault', 'Vault').setTooltip(vault).onClick(onVault));
}

/** Shows a summary, a swatch before each colour in it; only when it differs, as the previews draw many times a second. */
function showSummary(el: HTMLElement, text: string): void {
  if (el.textContent === text) return;
  el.empty();
  for (const part of text.split(/(#[0-9a-f]{6})/i)) {
    if (/^#[0-9a-f]{6}$/i.test(part)) el.createSpan({ cls: 'ring-studio__swatch' }).setCssProps({ '--ring-studio-swatch': part });
    el.appendText(part);
  }
}

/** A button's icon before its text. */
function labelled(button: ButtonComponent, icon: string, text: string): ButtonComponent {
  button.buttonEl.empty();
  button.buttonEl.addClass('ring-studio__labelled');
  setIcon(button.buttonEl.createSpan({ cls: 'ring-studio__icon' }), icon);
  button.buttonEl.createSpan({ text });
  return button;
}

/** A typed value, read with a comma as a decimal point too (`.8` and `0,8` are 0.8); null for none. */
function typedNumber(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) ? value : null;
}

/**
 * A slider with a box to type its value in, kept in step with each other; a typed value is rounded to the slider's
 * step and kept in its limits. Returns what shows a value set from elsewhere.
 */
function numberSlider(setting: Setting, min: number, max: number, value: number, change: (value: number) => void, label = setting.nameEl.textContent ?? ''): (value: number) => void {
  const shown = (value: number): string => value.toFixed(2);
  let box!: HTMLInputElement;
  let set!: (value: number) => void;
  setting.addText((text) => {
    box = text.inputEl;
    box.addClass('ring-studio__number');
    box.setAttrs({ inputmode: 'decimal', 'aria-label': label });
    text.setValue(shown(value));
    // selected on focus, so a value typed replaces it; the click's mouseup would clear the selection
    let focused = false;
    box.addEventListener('focus', () => { focused = true; box.select(); });
    box.addEventListener('mouseup', (event) => { if (focused) event.preventDefault(); focused = false; });
    box.addEventListener('change', () => {
      const typed = typedNumber(box.value);
      const next = typed === null ? null : Math.min(max, Math.max(min, Math.round(typed * 100) / 100));
      if (next !== null) {
        set(next);
        change(next);
      }
      box.value = shown(next ?? value);
    });
  });
  setting.addSlider((slider) => {
    slider.setLimits(min, max, 0.01).setValue(value).onChange((next) => {
      value = next;
      box.value = shown(next);
      change(next);
    });
    set = (next) => {
      value = next;
      slider.setValue(next);
      box.value = shown(next);
    };
  });
  // the box after the slider
  setting.controlEl.appendChild(box);
  setting.controlEl.addClass('ring-studio__number-control');
  return set;
}

function pixelsOf(image: ImageBitmap): ImageData {
  const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
}

/** A mask as a small picture: the accent colour where the subject pops out, with the ring's circle over it. */
function maskPicture(mask: MaskPreset | Uint8Array, size: number): HTMLCanvasElement {
  const canvas = createEl('canvas', { attr: { width: size, height: size, 'aria-hidden': 'true' } });
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const image = context.createImageData(size, size);
  const preset = typeof mask === 'string' ? maskPixels(mask, size) : null;
  const step = BAKE_SIZE / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = preset ? preset[y * size + x] : (mask as Uint8Array)[Math.floor(y * step) * BAKE_SIZE + Math.floor(x * step)];
      image.data.set(value >= 128 ? [138, 92, 246, 255] : [128, 128, 128, 80], (y * size + x) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  context.strokeStyle = '#ffffff';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(size / 2, size / 2, size * 0.35, 0, Math.PI * 2);
  context.stroke();
  return canvas;
}

/** A greyscale mask PNG as `BAKE_SIZE` × `BAKE_SIZE` bytes, the canvas the mask is fixed to. */
export async function greyPixels(png: Blob): Promise<Uint8Array> {
  const image = await createImageBitmap(png);
  const context = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE).getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  context.drawImage(image, 0, 0, BAKE_SIZE, BAKE_SIZE);
  image.close();
  const { data } = context.getImageData(0, 0, BAKE_SIZE, BAKE_SIZE);
  return Uint8Array.from({ length: BAKE_SIZE * BAKE_SIZE }, (_, i) => data[i * 4]);
}

/** A custom mask as the greyscale PNG its recipe keeps. */
function maskPng(mask: Uint8Array): Promise<Blob> {
  const pixels = new ImageData(BAKE_SIZE, BAKE_SIZE);
  mask.forEach((value, i) => pixels.data.set([value, value, value, 255], i * 4));
  return pngOf(pixels);
}

/** Asks before something is lost; true when the user agrees. */
function asked(app: App, title: string, text: string, yes: string): Promise<boolean> {
  return new Promise((resolve) => {
    const modal = new Modal(app);
    modal.containerEl.addClass('ring-studio-over');
    let agreed = false;
    modal.setTitle(title);
    modal.contentEl.createEl('p', { text });
    new Setting(modal.contentEl)
      .addButton((button) => button.setButtonText('Cancel').onClick(() => modal.close()))
      .addButton((button) => button.setButtonText(yes).setDestructive().onClick(() => { agreed = true; modal.close(); }));
    modal.onClose = () => resolve(agreed);
    modal.open();
  });
}

/** A ring's thumbnail: its frame only (`ringBox`), since a ring set holds all its sizes in one image; a badge on a ring with its own background. */
function ringPicture(design: RingDesign, size: number): HTMLElement {
  const picture = createDiv({ cls: 'ring-studio__ring-picture' });
  if (!design.url) {
    picture.createDiv({ cls: 'ring-studio__plain-band' });
    return picture;
  }
  const canvas = picture.createEl('canvas', { attr: { width: size, height: size, 'aria-hidden': 'true' } });
  const frame = ringBox(design.shape);
  const image = new Image();
  image.onload = () => canvas.getContext('2d')?.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, size, size);
  image.src = design.url;
  if (design.shape.background) picture.createDiv({ cls: 'ring-studio__ring-badge', attr: { title: 'Brings its own background' } });
  return picture;
}

const ringLabel = (design: RingDesign): string => (design.url && design.shape.background ? `${design.name}, with its own background` : design.name);

/** From the vault…: picks one of the vault's rings, filtered by typing, over the Ring Studio. */
class VaultRingPicker extends FuzzySuggestModal<RingDesign> {
  constructor(app: App, private readonly rings: readonly RingDesign[], private readonly chosen: (ring: RingDesign) => void) {
    super(app);
    this.containerEl.addClass('ring-studio-over');
    this.setPlaceholder('Choose a ring of the Rings folder');
  }

  getItems(): RingDesign[] {
    return [...this.rings];
  }

  getItemText(ring: RingDesign): string {
    return ring.name;
  }

  renderSuggestion(match: FuzzyMatch<RingDesign>, el: HTMLElement): void {
    el.addClass('ring-studio__ring-suggestion');
    el.appendChild(ringPicture(match.item, 40));
    super.renderSuggestion(match, el.createDiv());
  }

  onChooseItem(ring: RingDesign): void {
    this.chosen(ring);
  }
}

/** Picks an image or a video of one Ring Studio folder, each with a small picture, over the Ring Studio. */
class VaultImagePicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private readonly chosen: (file: TFile) => void, placeholder: string, private readonly folder: string) {
    super(app);
    this.containerEl.addClass('ring-studio-over');
    this.setPlaceholder(placeholder);
    this.emptyStateText = `No images in ${folder} yet. Close this and choose Upload.`;
  }

  getItems(): TFile[] {
    return filesIn(this.app, this.folder).filter((file) => LAYER_EXTENSIONS.has(file.extension.toLowerCase()));
  }

  renderSuggestion(match: FuzzyMatch<TFile>, el: HTMLElement): void {
    el.addClass('ring-studio__ring-suggestion');
    const src = this.app.vault.getResourcePath(match.item);
    // a video shows its first frame
    if (mimeOf(match.item.extension).startsWith('video/')) el.createEl('video', { cls: 'ring-studio__thumb', attr: { src, muted: '', preload: 'metadata', 'aria-hidden': 'true' } });
    else el.createEl('img', { cls: 'ring-studio__thumb', attr: { src, alt: '', loading: 'lazy' } });
    super.renderSuggestion(match, el.createDiv());
  }

  getItemText(file: TFile): string {
    return file.path.slice(this.folder.length + 1);
  }

  onChooseItem(file: TFile): void {
    this.chosen(file);
  }
}

/**
 * Add effect…: picks one of the shipped effects, filtered by typing, over the Ring Studio. Only the focused row plays:
 * the current token with that effect on its default target, drawn by the Studio's runner.
 */
class EffectPicker extends FuzzySuggestModal<EffectKind> {
  private readonly rows = new WeakMap<HTMLElement, EffectKind>();

  constructor(app: App, private readonly runner: () => EffectRunner, private readonly chosen: (kind: EffectKind) => void, private readonly closed: () => void) {
    super(app);
    this.containerEl.addClass('ring-studio-over');
    this.setPlaceholder('Choose an effect');
  }

  getItems(): EffectKind[] {
    return [...EFFECTS];
  }

  getItemText(kind: EffectKind): string {
    return kind.name;
  }

  renderSuggestion(match: FuzzyMatch<EffectKind>, el: HTMLElement): void {
    el.addClass('ring-studio__effect-suggestion');
    setIcon(el.createSpan({ cls: 'ring-studio__icon' }), match.item.icon);
    super.renderSuggestion(match, el.createDiv());
    el.createEl('canvas', { attr: { width: 64, height: 64, 'aria-hidden': 'true' } });
    this.rows.set(el, match.item);
  }

  onOpen(): void {
    void super.onOpen();
    void this.play();
  }

  onClose(): void {
    super.onClose();
    this.closed();
  }

  private async play(): Promise<void> {
    const start = performance.now();
    const frame = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE);
    while (this.modalEl.isConnected) {
      const row = this.modalEl.querySelector<HTMLElement>('.suggestion-item.is-selected');
      const kind = row && this.rows.get(row);
      const context = row?.querySelector('canvas')?.getContext('2d');
      if (kind && context) {
        const effect = { id: kind.id, target: kind.target, colour: kind.colour, strength: DEFAULT_STRENGTH };
        frame.getContext('2d')?.putImageData(this.runner().render([effect], (performance.now() - start) % EFFECT_LOOP, EFFECT_LOOP), 0, 0);
        context.clearRect(0, 0, 64, 64);
        context.drawImage(frame, 0, 0, 64, 64);
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000 / FPS));
    }
  }

  onChooseItem(kind: EffectKind): void {
    this.chosen(kind);
  }
}

/** A preset's picture in the preset picker, and its look in words, a line a group, as the Studio's closed groups say it. */
interface PresetPreview {
  image: ImageBitmap;
  summary: Record<Group, string>;
}

/** Preset: picks a saved look, filtered by typing, over the Ring Studio; each with the subject as that preset bakes it. */
class PresetPicker extends FuzzySuggestModal<TFile> {
  /** By path, each baked once while the picker is open: typing renders the rows again. */
  private readonly previews = new Map<string, Promise<PresetPreview | null>>();

  constructor(app: App, private readonly folder: string, private readonly preview: (file: TFile) => Promise<PresetPreview | null>, private readonly chosen: (file: TFile) => void) {
    super(app);
    this.containerEl.addClass('ring-studio-over');
    this.setPlaceholder('Choose a preset');
    this.emptyStateText = 'No presets yet. Close this and choose Save as preset….';
  }

  getItems(): TFile[] {
    return presetFiles(this.app, this.folder);
  }

  getItemText(file: TFile): string {
    return file.basename;
  }

  renderSuggestion(match: FuzzyMatch<TFile>, el: HTMLElement): void {
    el.addClass('ring-studio__ring-suggestion', 'ring-studio__preset-suggestion');
    const canvas = el.createEl('canvas', { cls: 'ring-studio__thumb', attr: { width: 112, height: 112, 'aria-hidden': 'true' } });
    const text = el.createDiv({ cls: 'ring-studio__preset-text' });
    super.renderSuggestion(match, text.createDiv({ cls: 'ring-studio__preset-name' }));
    const lines = text.createDiv({ cls: 'ring-studio__preset-summary' });
    const { path } = match.item;
    if (!this.previews.has(path)) this.previews.set(path, this.preview(match.item).catch(() => null));
    void this.previews.get(path)?.then((preview) => {
      if (!preview) return void lines.setText("Can't read this preset.");
      canvas.getContext('2d')?.drawImage(preview.image, 0, 0, canvas.width, canvas.height);
      for (const [group, [icon, title]] of Object.entries(GROUPS) as [Group, (typeof GROUPS)[Group]][]) {
        const line = lines.createDiv({ attr: { 'aria-label': title } });
        setIcon(line.createSpan({ cls: 'ring-studio__icon' }), icon);
        showSummary(line.createSpan(), preview.summary[group]);
      }
    });
  }

  onClose(): void {
    super.onClose();
    void Promise.all(this.previews.values()).then((previews) => previews.forEach((preview) => preview?.image.close()));
  }

  onChooseItem(file: TFile): void {
    this.chosen(file);
  }
}

/** Save as preset…: a name for the look and what the preset keeps; `save` is false when it didn't save, so the name can change. */
class SavePresetModal extends Modal {
  constructor(app: App, private readonly name: string, private readonly kept: [string, string][], private readonly save: (name: string) => Promise<boolean>) {
    super(app);
    this.containerEl.addClass('ring-studio-over');
  }

  onOpen(): void {
    const { contentEl } = this;
    this.setTitle('Save as preset');
    let name = this.name;
    const problem = createEl('p', { cls: 'mod-warning', attr: { 'aria-live': 'polite' } });
    const submit = async (): Promise<void> => {
      const why = presetNameProblem(name);
      problem.setText(why ?? '');
      if (!why && await this.save(name.trim())) this.close();
    };
    new Setting(contentEl).setName('Name').addText((text) => {
      text.setPlaceholder('Goblin raiders').setValue(name).onChange((value) => { name = value; problem.setText(''); });
      text.inputEl.setAttr('aria-label', 'Preset name');
      text.inputEl.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void submit();
      });
      window.setTimeout(() => text.inputEl.select());
    });
    contentEl.appendChild(problem);
    const list = contentEl.createEl('dl', { cls: 'ring-studio__kept' });
    for (const [label, value] of this.kept) {
      list.createEl('dt', { text: label });
      list.createEl('dd', { text: value });
    }
    contentEl.createEl('p', { cls: 'setting-item-description', text: "The subject isn't kept: a preset starts any subject. A painted mask is kept as its cut line, since the painting only fits this art." });
    new Setting(contentEl)
      .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((button) => button.setButtonText('Save preset').setCta().onClick(() => void submit()));
  }
}

/**
 * Esc while the Studio is open is the Studio's alone. Obsidian's modal handles it first (`onEscapeKey`); Atlas' creator
 * below listens on the window too and would close, leaving the Studio nothing to apply to. Registered when the plugin
 * starts, so it runs after Obsidian's listener and before any creator's, which each creator adds when it opens.
 */
export function holdEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape' && RingStudio.shown) event.stopImmediatePropagation();
}

/** The Ring Studio: sets up a dynamic token from the card's image, or from its recipe, and bakes it. */
export class RingStudio extends Modal {
  /** The open Studio, kept until the Esc that closed it has passed. */
  static shown: RingStudio | null = null;
  private look!: Look;
  private subject: Subject;
  /** Whether the subject as baked has a transparent background; worked out when first asked. */
  private cutOut: boolean | null = null;
  private popOut!: boolean;
  private maskPreset!: ShownPreset;
  /** The mask shaped in the editor; while its pixels are null, the mask preset is the mask. */
  private readonly mask: CustomMask;
  private editor!: MaskEditor;
  /** The mask row: the mask presets, and the Custom thumbnail. */
  private maskButtons: (readonly [ShownPreset, HTMLButtonElement])[] = [];
  private customButton!: HTMLButtonElement;
  private backgroundColour!: string;
  /** The background image's vault path, or `ring` for the ring's own; kept while another background is chosen. */
  private backgroundPath!: string | null;
  /** The settings, drawn again when a preset is applied. */
  private controls!: HTMLElement;
  /** The groups open, by title: kept while Obsidian runs, so the Studio opens again as it was left. */
  private static readonly openGroups = new Set(['Preset', 'Ring']);
  /** Each group's one-line summary of its settings, shown beside its title. */
  private hints: (readonly [HTMLElement, Group])[] = [];
  private presetButton!: ButtonComponent;
  private presetLabel!: HTMLElement;
  /** The chosen preset's name beside the Preset title, so a closed group still says it. */
  private presetHint!: HTMLElement;
  private savePresetButton!: ButtonComponent;
  /** The preset last applied or saved, and the look it gave (`lookKey`): the look changed since shows as "· changed". */
  private chosenPreset: { name: string; given: string } | null = null;
  private large!: HTMLCanvasElement;
  /** The steps under the large preview: the subject as given, its layer once masked, the token at map size. */
  private original!: HTMLCanvasElement;
  private layer!: HTMLCanvasElement;
  private small!: HTMLCanvasElement;
  private applyButton!: ButtonComponent;
  private downloadButton!: ButtonComponent;
  private popOutToggle!: ToggleComponent;
  private showZoom!: (zoom: number) => void;
  private note!: HTMLElement;
  /** Shown in the note's place while an animated token bakes. */
  private progress!: { el: HTMLElement; label: HTMLElement; bar: HTMLProgressElement };
  private warning!: HTMLElement;
  /** Draws the effects, and the effect picker's previews; made when first needed, lost when the Studio closes. */
  private runner: EffectRunner | null = null;
  /** The previews' clock in ms, which the effects are drawn at. */
  private time = 0;
  /** Whether Add effect… is open: its previews show Aura effects, so the Aura's shape is worked out. */
  private picking = false;
  private closed = false;
  /** Whether the runner holds the layers of the look as it is: true once a bake gave them, false again on a change. */
  private layersSet = false;
  private drawing = false;
  private redraw = false;
  private applying = false;
  /** The background image loading, which Apply waits for; counted, so a load overtaken by a later choice is dropped. */
  private backgroundLoad: Promise<void> = Promise.resolve();
  private backgroundRun = 0;
  /** An animated background image's frames; null for a still one or none. */
  private backgroundFrames: Frames | null = null;
  /** A still background image's one frame, closed with the Studio. */
  private stillBackground: Frames | null = null;
  private playing = false;

  constructor(
    app: App,
    subject: Subject,
    start: RecipeLook,
    /** A custom mask's pixels, from its recipe's PNG; null for none, or when the PNG is gone (its line is used). */
    startMask: Uint8Array | null,
    private readonly rings: RingDesign[],
    /** The vault rings last baked with, newest first (`recentRings`), and where the Studio keeps them when they change. */
    private recent: readonly string[],
    private readonly keepRecent: (recent: string[]) => void,
    /** Upload ring…: copies the files chosen into the Rings folder; the ring, if one was found, and what was found. */
    private readonly upload: (files: File[]) => Promise<{ ring: RingDesign | null; message: string }>,
    /** Upload for a subject or a background: copies the image into that folder; its vault path. */
    private readonly uploadLayer: (file: File, folder: string) => Promise<string>,
    /** The Ring Studio folder: its Subjects and Backgrounds are what Vault offers and where Upload puts an image. */
    private readonly studioFolder: string,
    /** Hands the baked token (a WebP, or a WebM when animated) to the creator, with what made it; false when the creator didn't take it. */
    private readonly apply: (token: Blob, look: RecipeLook, subject: Blob, mask: Blob | null) => Promise<boolean>,
    /** The card's name, which a download is named after. */
    private readonly name: string,
  ) {
    super(app);
    this.subject = subject;
    this.mask = { line: { ...PRESET_LINES.top }, pixels: null, painted: false };
    this.setLook(start, startMask);
  }

  /** Takes on a recipe's or a preset's look, all but the subject; a custom mask's pixels, or null for its cut line. */
  private setLook(start: RecipeLook, startMask: Uint8Array | null): void {
    const ring = this.rings.find((design) => design.id === start.ring) ?? this.rings[0];
    const { backgroundImage, mask, maskLine, ...look } = start;
    this.popOut = mask !== 'none';
    this.maskPreset = mask in PRESET_LINES ? (mask as ShownPreset) : 'top';
    // an older recipe's top-left or top-right, no longer offered, opens as a custom mask
    const legacy = mask === 'top-left' || mask === 'top-right';
    const line = { ...(maskLine ?? PRESET_LINES[this.maskPreset]) };
    // in place: the mask editor holds it
    Object.assign(this.mask, {
      line,
      pixels: mask === 'custom' ? startMask ?? lineMask(line, BAKE_SIZE) : legacy ? maskPixels(mask, BAKE_SIZE) : null,
      painted: mask === 'custom' ? Boolean(startMask) : legacy,
    });
    this.look = {
      ...look, mask: 'none', framing: { ...start.framing }, subject: this.subject.frames.first, ring, backgroundImage: backgroundImage === 'ring' ? 'ring' : null,
      effects: (start.effects ?? []).map((effect) => ({ ...effect })),
    };
    this.look.mask = this.maskNow();
    this.backgroundPath = backgroundImage ?? null;
    this.backgroundColour = start.background ?? '#2e3440';
  }

  onOpen(): void {
    const { contentEl } = this;
    this.modalEl.addClass(...NATIVE_MODAL_CLASSES, 'ring-studio');
    this.containerEl.addClass('ring-studio-container');
    // a click outside (or a preview drag let go outside) would close the Studio and lose the work: Esc, ✕ and Cancel close it
    this.containerEl.addEventListener('click', (event) => {
      if (event.target instanceof HTMLElement && event.target.hasClass('modal-bg')) event.stopPropagation();
    }, { capture: true });
    RingStudio.shown = this;
    this.setTitle('Ring Studio');
    const previews = contentEl.createDiv({ cls: 'ring-studio__previews' });
    this.large = previews.createEl('canvas', {
      cls: 'ring-studio__large', attr: { width: BAKE_SIZE, height: BAKE_SIZE, role: 'img', 'aria-label': 'Preview; drag to move the subject, scroll or pinch to zoom', title: 'Drag to move, scroll or pinch to zoom' },
    });
    const steps = previews.createDiv({ cls: 'ring-studio__steps' });
    const step = (caption: string, label: string): HTMLCanvasElement => {
      const figure = steps.createEl('figure');
      const canvas = figure.createEl('canvas', { cls: 'ring-studio__small', attr: { width: MAP_SIZE * 2, height: MAP_SIZE * 2, role: 'img', 'aria-label': label } });
      figure.createEl('figcaption', { text: caption });
      return canvas;
    };
    this.original = step('Subject', 'The subject as given');
    this.layer = step('Masked', 'The subject inside the ring and where it pops out');
    this.small = step('Map size', 'Preview at map size');
    const backdrop = previews.createEl('label', { cls: 'ring-studio__backdrop', text: 'Black backdrop' });
    new ToggleComponent(backdrop).setTooltip('Shows auras and glows against black').onChange((dark) => previews.toggleClass('is-dark', dark));
    this.editor = new MaskEditor(previews, this.mask, () => this.look, () => this.setMask(), () => {
      this.editor.close();
      this.setMask();
    });
    this.dragToMove();
    this.controls = contentEl.createDiv({ cls: 'ring-studio__controls' });
    this.drawControls();

    const footer = contentEl.createDiv({ cls: 'ring-studio__footer' });
    this.note = footer.createEl('p', { cls: 'ring-studio__note' });
    const progress = footer.createDiv({ cls: 'ring-studio__progress' });
    this.progress = { el: progress, label: progress.createDiv({ attr: { 'aria-live': 'polite' } }), bar: progress.createEl('progress', { attr: { max: 1, value: 0 } }) };
    progress.hide();
    this.downloadButton = labelled(new ButtonComponent(footer), 'download', 'Download').setTooltip('Save the token image to your computer');
    this.downloadButton.onClick(() => this.busy(async (token) => {
      download(token, `${this.name || 'token'}.${token.type === 'video/webm' ? 'webm' : 'webp'}`);
    }));
    new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());
    this.applyButton = new ButtonComponent(footer).setButtonText('Apply').setCta();
    this.applyButton.onClick(() => this.busy(async (token, baked) => {
      const custom = typeof baked.mask === 'string' ? null : baked.mask;
      if (!(await this.apply(token, this.recipeLook(baked), this.subject.file, custom && await maskPng(custom)))) return false;
      this.remember(baked.ring);
      this.close();
      return true;
    }));
    this.showState();
    this.draw();
    void this.play();
  }

  /** The settings, drawn from the look as it is. */
  private drawControls(): void {
    this.controls.empty();
    this.hints = [];
    this.addPresetControls(this.group('preset'));
    const subject = this.group('subject');
    this.addSubjectSource(subject);
    this.addSubjectControls(subject);
    this.addRingControls(this.group('ring'));
    this.addBackgroundControls(this.group('background'));
    this.addEffectControls(this.group('effects'));
    this.showHints();
  }

  /** A group of settings the user opens and closes, its title and summary always shown; returns where its settings go. */
  private group(group: Group | 'preset'): HTMLElement {
    const [icon, title] = group === 'preset' ? PRESET_GROUP : GROUPS[group];
    const details = this.controls.createEl('details', { cls: 'ring-studio__group' });
    details.open = RingStudio.openGroups.has(title);
    details.addEventListener('toggle', () => {
      if (details.open) RingStudio.openGroups.add(title);
      else RingStudio.openGroups.delete(title);
    });
    const summary = details.createEl('summary');
    setIcon(summary.createSpan({ cls: 'ring-studio__icon' }), icon);
    summary.createSpan({ cls: 'ring-studio__group-title', text: title });
    const hint = summary.createSpan({ cls: 'ring-studio__hint' });
    if (group === 'preset') this.presetHint = hint;
    else this.hints.push([hint, group]);
    setIcon(summary.createSpan({ cls: 'ring-studio__icon ring-studio__chevron' }), 'chevron-right');
    return details.createDiv({ cls: 'ring-studio__group-body' });
  }

  private showHints(): void {
    const summary = lookSummary(this.recipeLook(this.look), this.look.ring.name);
    // the warning is inside the Subject group, hidden while it is closed
    if (this.popOut && this.cutOut === false) summary.subject += ' · not cut out';
    for (const [el, group] of this.hints) showSummary(el, summary[group]);
  }

  /** The look as a recipe or a preset keeps it: a vault ring and background image by path, a custom mask as its cut line. */
  private recipeLook({ subject: _, ring, backgroundImage, mask, ...look }: Look): RecipeLook {
    const custom = typeof mask !== 'string';
    return {
      ...look, ring: ring.id, backgroundImage: backgroundImage && this.backgroundPath,
      mask: custom ? 'custom' : mask, maskLine: custom ? { ...this.mask.line } : undefined,
    };
  }

  /** The look as one string, to tell whether it changed since a preset was applied; painting changes no cut line, so it counts too. */
  private lookKey(): string {
    return recipeText(this.recipeLook(this.look)) + String(this.mask.painted);
  }

  /** The look a preset keeps: an older recipe's top-left or top-right mask, still as it was, by its name, as no cut line draws it. */
  private presetLook(): RecipeLook {
    const look = this.recipeLook(this.look);
    const legacy = look.mask === 'custom' && this.legacyMask();
    return legacy ? { ...look, mask: legacy, maskLine: undefined } : look;
  }

  /** The older recipe's top-left or top-right mask the custom one still is, if any. */
  private legacyMask(): 'top-left' | 'top-right' | undefined {
    const pixels = this.mask.pixels;
    return pixels ? legacyMaskOf(pixels, BAKE_SIZE) : undefined;
  }

  /** Remembers the preset as giving the look as it is now. */
  private markPreset(name: string): void {
    this.chosenPreset = { name, given: this.lookKey() };
    this.showPresetChanged();
  }

  /** Preset: a saved look to start from, picked with a picture of each, the subject kept; Save as preset… keeps the look as it is. */
  private addPresetControls(body: HTMLElement): void {
    const row = body.createDiv({ cls: 'ring-studio__preset-row' });
    // looks like a menu: it opens the picker, with the chosen preset's name on it
    this.presetButton = new ButtonComponent(row).setTooltip('Choose a preset').onClick(() => new PresetPicker(
      this.app, this.studioFolder, (file) => this.presetPreview(file), (file) => void this.applyPreset(file),
    ).open());
    this.presetButton.buttonEl.addClass('ring-studio__preset-choose');
    this.presetButton.buttonEl.setAttr('aria-haspopup', 'dialog');
    this.presetLabel = this.presetButton.buttonEl.createSpan({ cls: 'ring-studio__preset-label' });
    setIcon(this.presetButton.buttonEl.createSpan({ cls: 'ring-studio__icon' }), 'chevrons-up-down');
    this.savePresetButton = labelled(new ButtonComponent(row), 'save', 'Save as preset…').onClick(() => this.savePreset());
    body.createEl('p', { cls: 'ring-studio__preset-help', text: 'Start from a saved look; the subject stays. Presets are kept in the Presets folder of the Ring Studio folder.' });
    this.showPresetChanged();
  }

  /** The chosen preset's name on its button, marked once the look is no longer what it gave. */
  private showPresetChanged(): void {
    const chosen = this.chosenPreset;
    const text = !chosen ? 'Choose a preset…' : this.lookKey() === chosen.given ? chosen.name : `${chosen.name} · changed`;
    if (this.presetLabel && this.presetLabel.textContent !== text) this.presetLabel.setText(text);
    const hint = chosen ? text : 'None';
    if (this.presetHint && this.presetHint.textContent !== hint) this.presetHint.setText(hint);
  }

  /** A preset's look on the subject's first frame, still and without effects, for the preset picker; its look in words, effects included. */
  private async presetPreview(file: TFile): Promise<PresetPreview | null> {
    const preset = readPreset(await this.app.vault.read(file));
    if (!preset) return null;
    const { ring: ringId, mask, maskLine, backgroundImage, ...look } = preset;
    const ring = this.rings.find((design) => design.id === ringId) ?? this.rings[0];
    const backgroundFile = backgroundImage && backgroundImage !== 'ring' ? this.app.vault.getFileByPath(backgroundImage) : null;
    const background = backgroundFile && await loadFrames(new Blob([await this.app.vault.readBinary(backgroundFile)], { type: mimeOf(backgroundFile.extension) }));
    try {
      const { baked } = await bakeSteps({
        ...look, subject: this.subject.frames.first, ring, effects: [],
        // a custom mask as its cut line, as applying the preset gives it
        mask: mask === 'custom' ? lineMask(maskLine ?? PRESET_LINES.top, BAKE_SIZE) : mask,
        backgroundImage: backgroundImage === 'ring' ? 'ring' : background?.first ?? null,
      }, false);
      return { image: await createImageBitmap(baked), summary: lookSummary(preset, ring.name) };
    } finally {
      background?.close();
    }
  }

  /** Everything but the subject from the preset in that file, asking first where a mask was painted. */
  private async applyPreset(file: TFile): Promise<void> {
    const look = readPreset(await this.app.vault.read(file));
    if (!look) return void new Notice(`Ring Studio: can't read the preset ${file.path}.`);
    if (this.mask.pixels && this.mask.painted
      && !(await asked(this.app, 'Replace the painted mask?', `The ${file.basename} preset replaces the mask painted in the editor.`, 'Replace'))) return;
    // a background image no longer in the vault: none
    if (look.backgroundImage && look.backgroundImage !== 'ring' && !this.app.vault.getFileByPath(look.backgroundImage)) look.backgroundImage = null;
    this.editor.close();
    this.setLook(look, null);
    this.drawControls();
    // the Background setting loads an image; none or the ring set's is set here
    if (this.backgroundPath === null || this.backgroundPath === 'ring') this.setBackgroundImage(this.backgroundPath === 'ring');
    this.showState();
    void this.play();
    // the look as the preset gave it, its background loaded
    await this.backgroundLoad;
    this.markPreset(file.basename);
  }

  /** What a preset of the look as it is keeps, for Save as preset…. */
  private keptLines(): [string, string][] {
    const { ring, ringColour, ringShare, framing, effects } = this.look;
    const mask = this.legacyMask() ?? (this.mask.pixels ? 'custom, as its cut line' : this.maskPreset);
    return [
      ['Ring', ringColour.toLowerCase() === '#ffffff' ? ring.name : `${ring.name}, tinted ${ringColour}`],
      ['Ring share', ringShare.toFixed(2)],
      ['Background', lookSummary(this.recipeLook(this.look), ring.name).background],
      ['Pop-out', !this.popOut ? 'Off' : mask[0].toUpperCase() + mask.slice(1)],
      ['Effects', effects.map((effect) => `${EFFECTS.find((kind) => kind.id === effect.id)?.name ?? effect.id} on ${APPLIES_TO[effect.target]}`).join(', ') || 'None'],
      ['Framing', `Zoom ${framing.zoom.toFixed(2)}, position ${framing.x.toFixed(2)}, ${framing.y.toFixed(2)}`],
    ];
  }

  private savePreset(): void {
    new SavePresetModal(this.app, this.chosenPreset?.name ?? '', this.keptLines(), async (name) => {
      // the disk may ignore case, so "goblins" is the "Goblins" there: replacing it keeps that file's name
      const existing = presetFiles(this.app, this.studioFolder).find((file) => file.basename.toLowerCase() === name.toLowerCase());
      if (existing && !(await asked(this.app, `Replace “${existing.basename}”?`, 'A preset with this name exists. Replacing it changes what it applies from now on; tokens already baked with it keep their look.', 'Replace'))) return false;
      name = existing?.basename ?? name;
      try {
        await savePreset(this.app, this.studioFolder, name, this.presetLook());
      } catch (error) {
        new Notice(`Ring Studio: could not save the preset: ${error instanceof Error ? error.message : String(error)}`);
        return false;
      }
      this.markPreset(name);
      return true;
    }).open();
  }

  private get animated(): boolean {
    return this.subject.frames.duration > 0 || Boolean(this.backgroundFrames) || this.look.effects.length > 0;
  }

  private effectRunner(): EffectRunner {
    this.runner ??= new EffectRunner(BAKE_SIZE);
    return this.runner;
  }

  /** The token as it would be baked: a WebP, or a WebM recorded in real time when a layer is animated (ADR 0007). */
  private async bake(progress: (share: number) => void): Promise<{ token: Blob; look: Look }> {
    await this.backgroundLoad;
    // as it is now: the controls stay live while a recording bakes, and framing and mask are changed in place
    const { mask, framing } = this.look;
    const look = { ...this.look, framing: { ...framing }, mask: typeof mask === 'string' ? mask : mask.slice(), effects: this.look.effects.map((effect) => ({ ...effect })) };
    const runner = look.effects.length ? this.effectRunner() : null;
    return { token: await (this.animated ? bakeWebm(look, this.subject.frames, this.backgroundFrames, runner, progress) : bakeWebp(look)), look };
  }

  /**
   * Bakes the token and hands it to `use` with the look it was baked from; meanwhile the previews hold still, the
   * buttons are off and an animated token's progress shows in the note's place. True from `use` means the Studio closed.
   */
  private async busy(use: (token: Blob, look: Look) => Promise<boolean | void>): Promise<void> {
    this.applying = true;
    this.showState();
    this.showProgress(this.animated ? 0 : null);
    try {
      const { token, look } = await this.bake((share) => this.showProgress(share));
      // cancelled while it recorded
      if (!this.large.isConnected) return;
      if (await use(token, look)) return;
    } catch (error) {
      new Notice(`Ring Studio: could not bake the token: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.showProgress(null);
    this.applying = false;
    this.showState();
    void this.play();
  }

  /** The bake's progress, 0 to 1: baking the frames is the first half, recording them the second; null hides it. */
  private showProgress(share: number | null): void {
    const { el, label, bar } = this.progress;
    el.toggle(share !== null);
    this.note.toggle(share === null);
    if (share === null) return;
    bar.value = share;
    label.setText(`${share < 0.5 ? 'Baking frames' : 'Recording'}… ${Math.round(share * 100)}%`);
  }

  /** Plays the animated layers in the previews, about `FPS` frames a second, while the Studio is open and not baking. */
  private async play(): Promise<void> {
    if (this.playing) return;
    this.playing = true;
    const start = performance.now();
    while (this.large?.isConnected && this.animated && !this.applying) {
      const t = performance.now() - start;
      this.time = t;
      const { frames } = this.subject;
      const background = this.backgroundFrames;
      try {
        const [subject, backgroundImage] = await Promise.all([frames.at(t), background?.at(t)]);
        // a layer chosen again while its frame was read: the new one shows from the next turn
        if (frames === this.subject.frames) this.look.subject = subject;
        if (background && background === this.backgroundFrames && backgroundImage) this.look.backgroundImage = backgroundImage;
        // still layers: only the effects move, drawn from the layers the last bake gave the runner
        this.draw(!frames.duration && !background);
      } catch {
        // a layer closed while its frame was read: the next turn reads the one in its place
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000 / FPS));
    }
    this.playing = false;
  }

  /** The subject's image: "Choose another image…" from the computer (kept in the Subjects folder) or from that folder. */
  private addSubjectSource(el: HTMLElement): void {
    const folder = `${this.studioFolder}/Subjects`;
    const input = el.createEl('input', { attr: { type: 'file', accept: 'image/*,video/webm,video/mp4,.webm,.mp4', hidden: '' } });
    input.addEventListener('change', () => void (async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        await this.uploadLayer(file, folder);
      } catch (error) {
        return void new Notice(`Ring Studio: could not add the subject: ${error instanceof Error ? error.message : String(error)}`);
      }
      await this.setSubject(file);
    })());
    const subject = new Setting(el).setName('Image').setDesc('Best with art already cut out from its background in another tool. A still token is saved as a WebP; a GIF, animated WebP, WebM or MP4 makes an animated WebM.');
    fileButtons(subject, 'Upload an image or a video into the Subjects folder', () => input.click(), 'Choose an image or a video from the Subjects folder', () => new VaultImagePicker(this.app, (file) => {
      void this.app.vault.readBinary(file).then((data) => this.setSubject(new Blob([data], { type: mimeOf(file.extension) })));
    }, 'Choose a subject', folder).open());
  }

  private async setSubject(file: Blob): Promise<void> {
    const subject = await loadSubject(file);
    if (!subject) return void new Notice("Ring Studio: can't read this image.");
    this.subject.frames.close();
    this.subject = subject;
    this.look.subject = subject.frames.first;
    this.cutOut = null;
    this.showState();
    this.draw();
    void this.play();
  }

  /** The shipped rings, then the recent ones and the one chosen; From the vault… and Upload ring…. */
  private addRingControls(el: HTMLElement): void {
    const ring = new Setting(el).setName('Design').setDesc('Rings come from the Rings folder of the Ring Studio folder.');
    ring.settingEl.addClass('ring-studio__ring-setting');
    const designs = ring.settingEl.createDiv({ cls: 'ring-studio__rings' });
    const found = ring.descEl.createDiv({ cls: 'ring-studio__ring-found', attr: { 'aria-live': 'polite' } });
    const drawRow = (): void => {
      designs.empty();
      const vault = this.vaultRings;
      const recent = recentRings(this.recent, null, new Set(vault.map((design) => design.id)));
      if (!RINGS.includes(this.look.ring) && !recent.includes(this.look.ring.id)) recent.push(this.look.ring.id);
      for (const design of [...RINGS, ...recent.flatMap((id) => vault.filter((design) => design.id === id))]) {
        const button = designs.createEl('button', { cls: 'ring-studio__ring', attr: { 'aria-label': ringLabel(design), title: ringLabel(design), type: 'button' } });
        button.appendChild(ringPicture(design, 40));
        button.toggleClass('is-active', design === this.look.ring);
        button.addEventListener('click', () => choose(design));
      }
    };
    const choose = (design: RingDesign): void => {
      this.look.ring = design;
      drawRow();
      this.draw();
    };
    const input = el.createEl('input', { attr: { type: 'file', multiple: '', accept: '.png,.webp,.json,image/png,image/webp,application/json', hidden: '' } });
    input.addEventListener('change', () => void (async () => {
      const files = [...(input.files ?? [])];
      input.value = '';
      if (!files.length) return;
      try {
        const { ring: uploaded, message } = await this.upload(files);
        found.setText(message);
        if (!uploaded) return;
        this.rings.push(uploaded);
        this.remember(uploaded);
        choose(uploaded);
      } catch (error) {
        found.setText(`Could not add the ring: ${error instanceof Error ? error.message : String(error)}`);
      }
    })());
    fileButtons(ring, 'Upload a ring: one image, or a ring set (its image and its .json)', () => input.click(), 'Choose a ring from the vault', () => new VaultRingPicker(this.app, this.vaultRings, (design) => {
      this.remember(design);
      choose(design);
    }).open());
    drawRow();
    new Setting(el).setName('Colour').setDesc('Tints the whole ring. White leaves it as drawn.')
      .addColorPicker((picker) => picker.setValue(this.look.ringColour).onChange((value) => { this.look.ringColour = value; this.draw(); }));
    numberSlider(new Setting(el).setName('Share').setDesc("The ring's width in the token image."), 0.6, 1, this.look.ringShare, (value) => {
      this.look.ringShare = value;
      this.showState();
      this.draw();
    }, 'Ring share');
  }

  /** Background: none, a colour, an image of the Backgrounds folder, or the ring set's own. */
  private addBackgroundControls(el: HTMLElement): void {
    const background = new Setting(el).setName('Source').setDesc("Shows through a cut-out subject. A ring set's background comes with a Foundry ring set.");
    let colourEl!: HTMLElement;
    let imageButtons!: HTMLElement[];
    const mode = this.backgroundPath === 'ring' ? 'ring' : this.backgroundPath ? 'image' : this.look.background ? 'colour' : 'none';
    const show = (value: string): void => {
      colourEl.toggle(value === 'colour');
      for (const button of imageButtons) button.toggle(value === 'image');
    };
    background.addDropdown((dropdown) => dropdown.addOptions({ none: 'None', colour: 'Colour', image: 'Image', ring: "Ring set's" }).setValue(mode).onChange((value) => {
      this.look.background = value === 'colour' ? this.backgroundColour : null;
      if (value === 'ring') this.backgroundPath = 'ring';
      else if (this.backgroundPath === 'ring') this.backgroundPath = null;
      show(value);
      // none until one is chosen: the picker may be cancelled
      if (value === 'image' && !this.backgroundPath) this.chooseBackground();
      this.setBackgroundImage((value === 'image' && Boolean(this.backgroundPath)) || value === 'ring');
    }));
    background.addColorPicker((picker) => {
      colourEl = background.controlEl.lastElementChild as HTMLElement;
      picker.setValue(this.backgroundColour).onChange((value) => {
        this.backgroundColour = value;
        if (this.look.background) this.look.background = value;
        this.draw();
      });
    });
    const backgroundInput = el.createEl('input', { attr: { type: 'file', accept: 'image/*,video/webm,video/mp4,.webm,.mp4', hidden: '' } });
    backgroundInput.addEventListener('change', () => void (async () => {
      const file = backgroundInput.files?.[0];
      backgroundInput.value = '';
      if (!file) return;
      try {
        this.backgroundPath = await this.uploadLayer(file, `${this.studioFolder}/Backgrounds`);
        this.setBackgroundImage(true);
      } catch (error) {
        new Notice(`Ring Studio: could not add the background: ${error instanceof Error ? error.message : String(error)}`);
      }
    })());
    fileButtons(background, 'Upload a background image or video', () => backgroundInput.click(), 'Choose a background from the vault', () => this.chooseBackground());
    imageButtons = [...background.controlEl.querySelectorAll('button')];
    show(mode);
    if (mode === 'image') this.setBackgroundImage(true);
  }

  /** Effects: a line each, in drawing order, then Add effect… and Clear all. */
  private addEffectControls(el: HTMLElement): void {
    const actions = new Setting(el).setDesc('Animated, drawn in this order, the later over the earlier. Any effect makes the token a looping WebM.');
    const list = el.createDiv({ cls: 'ring-studio__effects' });
    const changed = (): void => {
      drawList();
      this.showState();
      this.draw();
      void this.play();
    };
    const drawList = (): void => {
      list.empty();
      for (const effect of this.look.effects) {
        const kind = EFFECTS.find((k) => k.id === effect.id);
        if (!kind) continue;
        const line = new Setting(list).setName(kind.name);
        line.settingEl.addClass('ring-studio__effect');
        setIcon(line.nameEl.createSpan({ cls: 'ring-studio__icon', prepend: true }), kind.icon);
        line.addDropdown((dropdown) => {
          dropdown.selectEl.setAttrs({ 'aria-label': `${kind.name}: applies to`, title: 'Applies to' });
          dropdown.addOptions(APPLIES_TO).setValue(effect.target).onChange((value) => {
            effect.target = value as Target;
            this.showState();
            this.draw();
          });
        });
        line.addColorPicker((picker) => picker.setValue(effect.colour).onChange((value) => { effect.colour = value; this.draw(); }));
        numberSlider(line, 0, 1, effect.strength, (value) => { effect.strength = value; this.draw(); }, `${kind.name}: strength`);
        line.addExtraButton((button) => button.setIcon('x').setTooltip(`Remove ${kind.name}`).onClick(() => {
          this.look.effects.splice(this.look.effects.indexOf(effect), 1);
          changed();
        }));
      }
    };
    actions
      .addButton((button) => labelled(button, 'plus', 'Add effect…').onClick(() => {
        // the picker's previews draw the token as it is now
        this.picking = true;
        this.effectRunner();
        this.draw();
        new EffectPicker(this.app, () => this.effectRunner(), (kind) => {
          this.look.effects.push({ id: kind.id, target: kind.target, colour: kind.colour, strength: DEFAULT_STRENGTH });
          changed();
        }, () => { this.picking = false; }).open();
      }))
      .addButton((button) => button.setButtonText('Clear all').onClick(() => {
        this.look.effects.length = 0;
        changed();
      }));
    drawList();
  }

  private get vaultRings(): RingDesign[] {
    return this.rings.filter((design) => !RINGS.includes(design));
  }

  /** Puts a vault ring first among the recent ones and keeps the list; a shipped ring is never recent. */
  private remember(ring: RingDesign): void {
    this.recent = recentRings(this.recent, ring.id, new Set(this.vaultRings.map((design) => design.id)));
    this.keepRecent([...this.recent]);
  }

  private chooseBackground(): void {
    new VaultImagePicker(this.app, (file) => {
      this.backgroundPath = file.path;
      this.setBackgroundImage(true);
    }, 'Choose a background', `${this.studioFolder}/Backgrounds`).open();
  }

  private setBackgroundImage(on: boolean): void {
    this.backgroundLoad = this.loadBackgroundImage(on, ++this.backgroundRun);
  }

  /** Draws the background image chosen, or none; a vault image that can't be read leaves none. */
  private async loadBackgroundImage(on: boolean, run: number): Promise<void> {
    let frames: Frames | null = null;
    if (on && this.backgroundPath && this.backgroundPath !== 'ring') {
      const path = this.backgroundPath;
      const file = this.app.vault.getFileByPath(path);
      frames = file && await loadFrames(new Blob([await this.app.vault.readBinary(file)], { type: mimeOf(file.extension) }));
      // another background was chosen while this one loaded
      if (run !== this.backgroundRun) return void frames?.close();
      if (!frames) new Notice(`Ring Studio: can't read the background image ${path}.`);
    }
    this.closeBackground();
    this.look.backgroundImage = on && this.backgroundPath === 'ring' ? 'ring' : frames?.first ?? null;
    if (frames?.duration) this.backgroundFrames = frames;
    else this.stillBackground = frames;
    this.showState();
    this.draw();
    void this.play();
  }

  private addSubjectControls(el: HTMLElement): void {
    this.showZoom = numberSlider(new Setting(el).setName('Zoom').setDesc('Or scroll or pinch on the preview. Drag the preview to move the subject.'), 0.5, 3, this.look.framing.zoom, (value) => {
      this.look.framing.zoom = value;
      this.draw();
    });
    new Setting(el).setName('Pop-out').setDesc('Draws the subject over the ring where the picture below says. Needs art with a transparent background.')
      .addToggle((t) => { this.popOutToggle = t.setValue(this.popOut); });
    this.warning = el.createEl('p', {
      cls: 'ring-studio__warning mod-warning',
      text: 'This image has no transparent background; pop-out will cover the ring. Remove the background in another tool first.',
    });
    const row = el.createDiv({ cls: 'ring-studio__mask-row' });
    row.toggle(this.popOut);
    const presets = row.createDiv({ cls: 'ring-studio__presets', attr: { role: 'radiogroup', 'aria-label': 'Where the subject pops out' } });
    this.maskButtons = POP_OUT_PRESETS.map((preset) => {
      const button = presets.createEl('button', { attr: { type: 'button', role: 'radio', 'aria-label': preset } });
      button.appendChild(maskPicture(preset, 32));
      button.addEventListener('click', () => void this.chooseMaskPreset(preset));
      return [preset, button] as const;
    });
    this.customButton = presets.createEl('button', { attr: { type: 'button', role: 'radio', 'aria-label': 'Custom', title: 'Custom' } });
    this.customButton.addEventListener('click', () => this.editor.open());
    labelled(new ButtonComponent(row), 'brush', 'Edit mask').onClick(() => this.editor.open());
    this.popOutToggle.onChange((on) => {
      this.popOut = on;
      row.toggle(on);
      if (!on) this.editor.close();
      this.setMask();
      this.showState();
    });
    this.setMask();
  }

  /** A preset in place of the custom mask, asking first where it was painted. */
  private async chooseMaskPreset(preset: ShownPreset): Promise<void> {
    if (this.mask.pixels && this.mask.painted
      && !(await asked(this.app, 'Replace the painted mask?', `The ${preset} preset replaces the mask painted in the editor.`, 'Replace'))) return;
    this.maskPreset = preset;
    Object.assign(this.mask, { line: { ...PRESET_LINES[preset] }, pixels: null, painted: false });
    this.editor.close();
    this.setMask();
  }

  /** The mask the bake takes: none while pop-out is off, the custom one, or the preset. */
  private maskNow(): MaskPreset | Uint8Array {
    return this.popOut ? this.mask.pixels ?? this.maskPreset : 'none';
  }

  /** The buttons while baking; the note on an animated token; the warning on a subject that isn't cut out. */
  private showState(): void {
    if (!this.note) return;
    this.applyButton.setDisabled(this.applying);
    this.downloadButton.setDisabled(this.applying);
    // a preset taken while a recording bakes would give its recipe the new background and mask line
    this.presetButton.setDisabled(this.applying);
    this.savePresetButton.setDisabled(this.applying);
    this.note.setText(`${this.animated ? 'Animated: recorded as a looping WebM (up to 10 s) in as long as the loop runs; keep Obsidian in front meanwhile. ' : ''}`
      + "Apply turns this token's Atlas ring off, here and on its maps; turning it back on draws a second ring.");
    if (this.popOut) this.cutOut ??= hasTransparency(pixelsOf(this.subject.frames.first));
    this.warning.toggle(this.popOut && this.cutOut === false);
    // the Subject group's summary says so too, as the warning is hidden while the group is closed
    this.showHints();
  }

  private closeBackground(): void {
    this.backgroundFrames?.close();
    this.stillBackground?.close();
    this.backgroundFrames = this.stillBackground = null;
  }

  /** Bakes the mask as it is and shows it in the mask row: a mask preset, or the Custom thumbnail. */
  private setMask(): void {
    this.look.mask = this.maskNow();
    const custom = this.mask.pixels;
    for (const [preset, button] of this.maskButtons) {
      button.toggleClass('is-active', !custom && preset === this.maskPreset);
      button.setAttr('aria-checked', String(!custom && preset === this.maskPreset));
    }
    this.customButton.toggle(Boolean(custom));
    this.customButton.toggleClass('is-active', Boolean(custom));
    this.customButton.setAttr('aria-checked', String(Boolean(custom)));
    if (custom) this.customButton.replaceChildren(maskPicture(custom, 32));
    this.draw();
  }

  /** Dragging the large preview moves the subject, as the creator's crop does. */
  private dragToMove(): void {
    let last: { x: number; y: number } | null = null;
    this.large.addEventListener('pointerdown', (event) => {
      last = { x: event.clientX, y: event.clientY };
      this.large.setPointerCapture(event.pointerId);
    });
    this.large.addEventListener('pointermove', (event) => {
      if (!last) return;
      const width = this.large.getBoundingClientRect().width || 1;
      this.look.framing.x += (event.clientX - last.x) / width;
      this.look.framing.y += (event.clientY - last.y) / width;
      last = { x: event.clientX, y: event.clientY };
      this.draw();
    });
    const stop = (): void => { last = null; };
    this.large.addEventListener('pointerup', stop);
    this.large.addEventListener('pointercancel', stop);
    // A trackpad pinch arrives as a wheel event with ctrlKey and small deltas, so it gets a larger step.
    this.large.addEventListener('wheel', (event) => {
      event.preventDefault();
      const box = this.large.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
      this.look.framing = zoomAt(this.look.framing, factor, (event.clientX - box.left) / (box.width || 1), (event.clientY - box.top) / (box.height || 1));
      this.showZoom(this.look.framing.zoom);
      this.draw();
    }, { passive: false });
  }

  /**
   * Bakes the previews; a change while one bakes draws again once it's done. `onlyTime`: nothing but the clock moved,
   * so only the effects are drawn again, over the layers the runner holds.
   */
  private draw(onlyTime = false): void {
    // closed: a draw now would make a runner nobody disposes
    if (!this.large || this.closed) return;
    if (!onlyTime) {
      this.showPresetChanged();
      this.showHints();
    }
    if (this.look.effects.length) this.effectRunner();
    const loop = this.runner && (({ times, step }) => times.length * step)(loopTimes(this.look, this.subject.frames, this.backgroundFrames));
    const aura = this.picking || this.look.effects.some((effect) => effect.target === 'aura');
    const clock = this.runner ? { runner: this.runner, t: this.time % (loop || EFFECT_LOOP), loop: loop || EFFECT_LOOP, aura } : undefined;
    // a bake on its way shows the clock's next frame
    if (onlyTime && this.drawing) return;
    if (onlyTime && clock && this.layersSet && this.look.effects.length) return this.showBaked(clock.runner.render(this.look.effects, clock.t, clock.loop));
    if (!onlyTime) this.layersSet = false;
    this.editor.redraw();
    if (this.drawing) return void (this.redraw = true);
    this.drawing = true;
    void bakeSteps(this.look, true, clock).then(({ baked, layer }) => {
      this.layersSet = Boolean(clock) && !this.redraw;
      this.showBaked(baked);
      const { subject } = this.look;
      const fit = Math.min(this.original.width / subject.width, this.original.height / subject.height);
      const original = this.original.getContext('2d');
      original?.clearRect(0, 0, this.original.width, this.original.height);
      original?.drawImage(subject, (this.original.width - subject.width * fit) / 2, (this.original.height - subject.height * fit) / 2, subject.width * fit, subject.height * fit);
      const masked = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE);
      masked.getContext('2d')?.putImageData(layer, 0, 0);
      const context = this.layer.getContext('2d');
      context?.clearRect(0, 0, this.layer.width, this.layer.height);
      context?.drawImage(masked, 0, 0, this.layer.width, this.layer.height);
    }).catch((error) => {
      // closed while it baked, its subject is gone: nothing to say
      if (this.large.isConnected) console.error('Ring Studio: could not draw the preview', error);
    }).finally(() => {
      this.drawing = false;
      if (this.redraw) {
        this.redraw = false;
        this.draw();
      }
    });
  }

  /** The token in the large preview, and at map size. */
  private showBaked(baked: ImageData): void {
    this.large.getContext('2d')?.putImageData(baked, 0, 0);
    const context = this.small.getContext('2d');
    context?.clearRect(0, 0, this.small.width, this.small.height);
    context?.drawImage(this.large, 0, 0, this.small.width, this.small.height);
  }

  /**
   * Esc drops a polygon being drawn in the mask editor, else closes the Studio as usual. Obsidian's Modal calls this on
   * Esc, before any listener of ours could see the key; it isn't in Obsidian's typings, so an Obsidian without it just closes.
   */
  onEscapeKey(event: KeyboardEvent): void {
    if (this.editor?.dropPolygon()) return void event.preventDefault();
    (Modal.prototype as unknown as { onEscapeKey?: (event: KeyboardEvent) => void }).onEscapeKey?.call(this, event);
  }

  onClose(): void {
    // after the key that closed it: Esc is still on its way to the creator's listener
    window.setTimeout(() => { if (RingStudio.shown === this) RingStudio.shown = null; });
    this.closed = true;
    this.editor?.destroy();
    this.contentEl.empty();
    this.subject.frames.close();
    this.closeBackground();
    this.runner?.dispose();
    this.runner = null;
  }
}

/** Pixels as a PNG. */
function pngOf(pixels: ImageData): Promise<Blob> {
  const canvas = new OffscreenCanvas(pixels.width, pixels.height);
  canvas.getContext('2d')?.putImageData(pixels, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

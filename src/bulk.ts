// Bulk (docs/design.md, "Bulk"): a preset applied to every image of a vault folder, each baked into a token and added to
// Create token as a card under one tag. Bakes one image at a time, as the Studio would.
import { ButtonComponent, Modal, Notice, Setting, TFile, type App } from 'obsidian';
import { NATIVE_MODAL_CLASSES } from './atlas/dom.ts';
import type { CreatorRail } from './atlas/internals.ts';
import { hasTransparency } from './background.ts';
import { BAKE_SIZE, bakeWebm, bakeWebp, lookOf } from './bake-webp.ts';
import { EffectRunner } from './effects.ts';
import { LAYER_EXTENSIONS, mimeOf, vaultFrames, type Frames } from './frames.ts';
import { presetFiles, readPreset } from './presets.ts';
import type { RecipeLook } from './recipes.ts';
import type { RingDesign } from './ring-library.ts';
import { escapeHolders, loadSubject, maskPng, pixelsOf, releaseEscape } from './studio.ts';

/** A token baked from a folder's image, with what its recipe needs once Create token saves it. */
export interface BulkToken {
  file: File;
  look: RecipeLook;
  subject: Blob;
  mask: Blob | null;
}

/** A folder's own images and videos, not its subfolders', by name. */
function imagesIn(app: App, folder: string): TFile[] {
  return (app.vault.getFolderByPath(folder)?.children ?? [])
    .filter((file): file is TFile => file instanceof TFile && LAYER_EXTENSIONS.has(file.extension.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** A text box offering `options` as the user types: a native list, which shows over Atlas' creator. */
function offered(input: HTMLInputElement, options: readonly string[]): void {
  const list = createEl('datalist', { attr: { id: `ring-studio-${Math.random().toString(36).slice(2)}` } });
  input.after(list);
  for (const option of options) list.createEl('option', { attr: { value: option } });
  input.setAttr('list', list.id);
}

export class BulkModal extends Modal {
  private folder = '';
  private preset: TFile | null = null;
  private tag = '';
  private baking = false;
  private stopped = false;
  private count!: HTMLElement;
  private tagInput!: HTMLInputElement;
  private bakeButton!: ButtonComponent;
  private progress!: { el: HTMLElement; label: HTMLElement; bar: HTMLProgressElement };

  constructor(
    app: App,
    /** Create token's rail, read again when the cards go in: null once the creator is gone. */
    private readonly rail: () => CreatorRail | null,
    private readonly studioFolder: string,
    private readonly rings: () => Promise<RingDesign[]>,
    /** Keeps each bake for its recipe, as its card is added. */
    private readonly baked: (token: BulkToken) => Promise<void>,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass(...NATIVE_MODAL_CLASSES, 'ring-studio-bulk');
    this.containerEl.addClass('ring-studio-container');
    escapeHolders.add(this);
    this.setTitle('Ring Studio: from folder');
    const { contentEl } = this;
    contentEl.createEl('p', { cls: 'setting-item-description', text: "Bakes every image in a folder with a preset, then adds each as a card here, ring off, under one tag. Review them, then click Create." });

    const folder = new Setting(contentEl).setName('Folder').addText((text) => {
      offered(text.inputEl, this.app.vault.getAllFolders().map((each) => each.path).sort());
      text.setPlaceholder('Tokens/Goblins').onChange((value) => this.setFolder(value));
    });
    this.count = folder.descEl;
    this.count.setText('Its own images, not its subfolders.');

    const presets = presetFiles(this.app, this.studioFolder);
    this.preset = presets[0] ?? null;
    new Setting(contentEl).setName('Preset').setDesc(presets.length ? 'The look every token gets; each image is the subject.' : 'No presets yet: save one in the Ring Studio first (Save as preset…).')
      .addDropdown((dropdown) => {
        for (const file of presets) dropdown.addOption(file.path, file.basename);
        dropdown.setDisabled(!presets.length).onChange((path) => { this.preset = presets.find((file) => file.path === path) ?? null; });
      });

    new Setting(contentEl).setName('Tag').setDesc("Every card gets it, so the tokens stay together. A new one is made in this collection. Empty: no tag.").addText((text) => {
      this.tagInput = text.inputEl;
      offered(text.inputEl, this.rail()?.tags ?? []);
      text.onChange((value) => { this.tag = value; });
    });

    const footer = contentEl.createDiv({ cls: 'ring-studio__footer' });
    const progress = footer.createDiv({ cls: 'ring-studio__progress' });
    this.progress = { el: progress, label: progress.createDiv({ attr: { 'aria-live': 'polite' } }), bar: progress.createEl('progress', { attr: { max: 1, value: 0 } }) };
    // animated tokens record in real time, and a window in the background gets slowed timers
    progress.createDiv({ cls: 'setting-item-description', text: 'Keep Obsidian in front while it bakes.' });
    progress.hide();
    new ButtonComponent(footer).setButtonText('Cancel').onClick(() => (this.baking ? this.stop() : this.close()));
    this.bakeButton = new ButtonComponent(footer).setButtonText('Bake').setCta().setDisabled(true).onClick(() => void this.bake());
  }

  /** The folder typed; the tag follows its name until the user types one of their own. */
  private setFolder(value: string): void {
    const name = (path: string): string => path.split('/').pop() ?? '';
    if (!this.tag || this.tag === name(this.folder)) this.tagInput.value = this.tag = name(value.trim());
    this.folder = value.trim();
    const count = this.app.vault.getFolderByPath(this.folder) ? imagesIn(this.app, this.folder).length : null;
    this.count.setText(count === null ? 'No such folder.' : `${count} image${count === 1 ? '' : 's'}, not counting subfolders.`);
    this.bakeButton.setDisabled(!count || !this.preset);
  }

  /** Cancel while baking: stops after the image being baked; what was baked still goes in. */
  private stop(): void {
    this.stopped = true;
    this.progress.label.setText('Stopping after this image…');
  }

  private showProgress(text: string, share: number): void {
    this.progress.label.setText(text);
    this.progress.bar.value = share;
  }

  private async bake(): Promise<void> {
    const look = this.preset && readPreset(await this.app.vault.read(this.preset));
    if (!look) return void new Notice(`Ring Studio: can't read the preset ${this.preset?.path ?? ''}.`);
    const images = imagesIn(this.app, this.folder);
    this.baking = true;
    this.bakeButton.setDisabled(true);
    this.contentEl.findAll('input, select').forEach((el) => el.setAttr('disabled', ''));
    this.progress.el.show();
    const tokens: BulkToken[] = [];
    const failed: string[] = [];
    let notCutOut = 0;
    let background: Frames | null = null;
    try {
      const rings = await this.rings();
      const path = look.backgroundImage !== 'ring' ? look.backgroundImage : null;
      background = path ? await vaultFrames(this.app, path) : null;
      if (path && !background) new Notice(`Ring Studio: can't read the background image ${path}; baking without it.`);
      // what the recipe keeps: the ring and background the tokens were baked with
      const ring = rings.find((design) => design.id === look.ring) ?? rings[0];
      const kept: RecipeLook = { ...look, ring: ring.id, backgroundImage: look.backgroundImage === 'ring' || background ? look.backgroundImage : null };
      const runner = look.effects?.length ? new EffectRunner(BAKE_SIZE) : null;
      for (const [i, image] of images.entries()) {
        if (this.stopped) break;
        const status = (share: number): void => this.showProgress(`Baking ${i + 1} of ${images.length}: ${image.name}`, (i + share) / images.length);
        status(0);
        try {
          const subjectFile = new Blob([await this.app.vault.readBinary(image)], { type: mimeOf(image.extension) });
          const subject = await loadSubject(subjectFile);
          if (!subject) throw new Error("can't be read");
          try {
            const frames = subject.frames;
            const baking = lookOf(kept, frames.first, rings, background?.first ?? null);
            if (look.mask !== 'none' && !hasTransparency(pixelsOf(frames.first))) notCutOut++;
            const animated = frames.duration > 0 || Boolean(background?.duration) || baking.effects.length > 0;
            const token = animated ? await bakeWebm(baking, frames, background?.duration ? background : null, runner, status) : await bakeWebp(baking);
            const file = new File([token], `${image.basename}.${animated ? 'webm' : 'webp'}`, { type: token.type });
            // a custom mask's cut line as its recipe keeps it, as the Studio's Apply does
            tokens.push({ file, look: kept, subject: subjectFile, mask: typeof baking.mask === 'string' ? null : await maskPng(baking.mask) });
          } finally {
            subject.frames.close();
          }
        } catch (error) {
          console.error(`Ring Studio: could not bake ${image.path}`, error);
          failed.push(image.name);
        }
      }
    } catch (error) {
      // before any image: no WebGL2 for the effects, the rings unreadable
      new Notice(`Ring Studio: could not bake: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      background?.close();
    }
    await this.addCards(tokens, failed, notCutOut, images.length);
    this.baking = false;
    this.close();
  }

  private async addCards(tokens: BulkToken[], failed: string[], notCutOut: number, total: number): Promise<void> {
    const rail = this.rail();
    if (tokens.length && !rail) return void new Notice('Ring Studio: Create token closed, so the baked tokens were not added.');
    let tag = this.tag.trim();
    try {
      if (rail && tag) tag = rail.tags.find((each) => each.toLowerCase() === tag.toLowerCase()) ?? await rail.createTag(tag);
    } catch (error) {
      new Notice(`Ring Studio: could not make the tag ${tag}: ${error instanceof Error ? error.message : String(error)}`);
      tag = '';
    }
    // kept for their recipes only once their cards are in: a bake whose creator closed has nothing to wait for
    if (rail) for (const token of tokens) await this.baked(token);
    rail?.addCards(tokens.map(({ file }) => ({ file, name: file.name.replace(/\.[^.]+$/, ''), tags: tag ? [tag] : [] })));
    const lines = [`Ring Studio: added ${tokens.length} of ${total} token${total === 1 ? '' : 's'}${tag ? ` tagged ${tag}` : ''}. Review them, then click Create.`];
    if (failed.length) lines.push(`Could not read: ${failed.join(', ')}.`);
    if (notCutOut) lines.push(`${notCutOut} ${notCutOut === 1 ? "isn't" : "aren't"} cut out, so the pop-out covers the ring.`);
    new Notice(lines.join('\n'), failed.length || notCutOut ? 0 : undefined);
  }

  onClose(): void {
    releaseEscape(this);
    // ✕ or Esc while baking: as Cancel, the bake ends and adds what it has
    if (this.baking) this.stop();
    this.contentEl.empty();
  }
}

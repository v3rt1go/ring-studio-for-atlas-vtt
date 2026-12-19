// Recipes (docs/design.md, "Editing it again"): the choices that rebuild a dynamic token, in `<Ring Studio folder>/Recipes/`,
// keyed by the token image's path, with a copy of the subject and any custom mask beside them. Only type imports from Obsidian, so it is tested.
import type { App, TFile } from 'obsidian';
import type { Framing } from './bake.ts';
import { EFFECTS, TARGETS, type Effect } from './effects.ts';
import { mimeOf } from './frames.ts';
import { MASK_PRESETS, type MaskLine, type MaskPreset } from './masks.ts';

export interface Recipe {
  /** The token image it was baked into. */
  image: string;
  /** The subject copy's file name, beside the recipe. */
  subject: string;
  /** The ring's id: `atlas`, `plain` or a ring image's vault path. */
  ring: string;
  ringColour: string;
  ringShare: number;
  background: string | null;
  /** A vault image's path, `ring` for the ring's own background (a Foundry ring set's), or null; missing in older recipes. */
  backgroundImage?: string | null;
  /** 'none' while pop-out is off; 'custom' for one shaped in the mask editor. */
  mask: MaskPreset | 'custom';
  /** A custom mask's cut line, which its painting started from. */
  maskLine?: MaskLine;
  /** A custom mask's greyscale PNG's file name, beside the recipe. */
  maskImage?: string;
  framing: Framing;
  /** In drawing order; missing in older recipes, read as none. */
  effects?: Effect[];
}

/** A recipe's choices, without what ties it to a saved token image or its files. */
export type RecipeLook = Omit<Recipe, 'image' | 'subject' | 'maskImage'>;

/** A recipe's file name, without its extension: the token image's whole path, safe as a file name. */
export function recipeName(imagePath: string): string {
  return encodeURIComponent(imagePath).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** A look in a line for each of the Studio's groups: what a closed group and the preset picker say of it. */
export function lookSummary(look: RecipeLook, ringName: string): Record<'subject' | 'ring' | 'background' | 'effects', string> {
  const { framing, mask, ringShare, ringColour, background, backgroundImage, effects = [] } = look;
  return {
    subject: `Zoom ${framing.zoom.toFixed(2)} · pop-out ${mask === 'none' ? 'off' : mask}`,
    ring: `${ringName} · ${ringShare.toFixed(2)}${ringColour.toLowerCase() === '#ffffff' ? '' : ` · ${ringColour}`}`,
    background: backgroundImage === 'ring' ? "The ring set's" : backgroundImage ? backgroundImage.split('/').pop() ?? '' : background ? `Colour ${background}` : 'None',
    effects: effects.map((effect) => EFFECTS.find((kind) => kind.id === effect.id)?.name ?? effect.id).join(', ') || 'None',
  };
}

/** A recipe's or a preset's file text. */
export function recipeText(recipe: Recipe | RecipeLook): string {
  return JSON.stringify(recipe, null, 2);
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isColour = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

/** A recipe's effects as checked: one of an unknown effect or target, or a bad colour or strength, is dropped; a strength held to 0 to 1. */
function readEffects(value: unknown): Effect[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((e: Partial<Effect> | null) => (
    typeof e === 'object' && e !== null && EFFECTS.some((kind) => kind.id === e.id) && TARGETS.includes(e.target as Effect['target'])
      && isColour(e.colour) && isNumber(e.strength)
      ? [{ id: e.id as string, target: e.target as Effect['target'], colour: e.colour, strength: Math.min(1, Math.max(0, e.strength)) }]
      : []));
}

/** A recipe or preset file's JSON, unchecked; null where it isn't JSON. */
export function parsed(text: string): Partial<Recipe> | null {
  try {
    return JSON.parse(text) as Partial<Recipe> | null;
  } catch {
    return null;
  }
}

/** The look part of a recipe or a preset as checked, or null where it isn't good; a custom mask needs a good cut line. */
export function readLook(r: Partial<Recipe>): RecipeLook | null {
  const f = r.framing;
  const line = r.maskLine;
  const custom = r.mask === 'custom'
    && typeof line === 'object' && line !== null && isNumber(line.angle) && isNumber(line.offset) && isNumber(line.softness);
  const valid = typeof r.ring === 'string' && isColour(r.ringColour) && isNumber(r.ringShare)
    && (r.background === null || isColour(r.background)) && (r.backgroundImage == null || typeof r.backgroundImage === 'string') && (MASK_PRESETS.includes(r.mask as MaskPreset) || custom)
    && typeof f === 'object' && f !== null && isNumber(f.zoom) && isNumber(f.x) && isNumber(f.y);
  if (!valid) return null;
  return r.effects === undefined ? (r as RecipeLook) : { ...(r as RecipeLook), effects: readEffects(r.effects) };
}

/**
 * The recipe of this token image, or null: unreadable, another image's, or the image gone. Not checked against the
 * image's bytes: Atlas saves the image again (re-encoded) on later edits, and that must not lose the original subject.
 * shortcut: art dropped over the token image outside the Studio keeps the old recipe; the Studio then opens on the old
 * subject until another is chosen. Upgrade to a small image fingerprint if that confuses anyone.
 */
export function readRecipe(text: string, imagePath: string | null): Recipe | null {
  const { imageSize: _, ...r } = (parsed(text) ?? {}) as Partial<Recipe> & { imageSize?: unknown };
  const look = readLook(r);
  const valid = look && imagePath !== null && r.image === imagePath && typeof r.subject === 'string' && (r.mask !== 'custom' || typeof r.maskImage === 'string');
  return valid ? { ...(r as Recipe), ...look } : null;
}

/** Makes the folder and its parents when missing. */
export async function madeFolder(app: App, path: string): Promise<string> {
  if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
  return path;
}

export async function write(app: App, path: string, data: string | ArrayBuffer): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (typeof data === 'string') await (file ? app.vault.modify(file, data) : app.vault.create(path, data));
  else await (file ? app.vault.modifyBinary(file, data) : app.vault.createBinary(path, data));
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png', 'image/apng': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'video/webm': 'webm', 'video/mp4': 'mp4',
};

/** Saves the recipe of the token image just saved, with a copy of its subject and its custom mask's PNG, if any. */
export async function saveRecipe(
  app: App, studioFolder: string, image: TFile, look: RecipeLook, subject: Blob, mask: Blob | null,
): Promise<void> {
  const folder = await madeFolder(app, `${studioFolder}/Recipes`);
  const name = recipeName(image.path);
  const subjectName = `${name}.subject.${EXTENSIONS[subject.type] ?? 'png'}`;
  const maskName = mask ? `${name}.mask.png` : undefined;
  const old = app.vault.getFileByPath(`${folder}/${name}.json`);
  const oldRecipe = old && parsed(await app.vault.read(old));
  await write(app, `${folder}/${subjectName}`, await subject.arrayBuffer());
  if (mask && maskName) await write(app, `${folder}/${maskName}`, await mask.arrayBuffer());
  await write(app, `${folder}/${name}.json`, recipeText({ ...look, image: image.path, subject: subjectName, maskImage: maskName }));
  // the copy of an earlier subject in another format, and a mask no longer used
  for (const [was, now] of [[oldRecipe?.subject, subjectName], [oldRecipe?.maskImage, maskName]]) {
    const stale = typeof was === 'string' && was !== now && app.vault.getFileByPath(`${folder}/${was}`);
    if (stale) await app.fileManager.trashFile(stale);
  }
}

/** The token image's recipe, its subject and its custom mask's PNG (null when gone), or null where it has none that is still good. */
export async function loadRecipe(app: App, studioFolder: string, imagePath: string): Promise<{ look: RecipeLook; subject: Blob; mask: Blob | null } | null> {
  const folder = `${studioFolder}/Recipes`;
  const file = app.vault.getFileByPath(`${folder}/${recipeName(imagePath)}.json`);
  const image = app.vault.getFileByPath(imagePath);
  if (!file || !image) return null;
  const recipe = readRecipe(await app.vault.read(file), image.path);
  const subject = recipe && app.vault.getFileByPath(`${folder}/${recipe.subject}`);
  if (!recipe || !subject) return null;
  const { image: _, subject: __, maskImage, ...look } = recipe;
  const mask = maskImage && app.vault.getFileByPath(`${folder}/${maskImage}`);
  return {
    look,
    subject: new Blob([await app.vault.readBinary(subject)], { type: mimeOf(subject.extension) }),
    mask: mask ? new Blob([await app.vault.readBinary(mask)], { type: 'image/png' }) : null,
  };
}

/** Moves a recipe to its token image's new path, as Edit token renames an image whose format changed. */
export async function moveRecipe(app: App, studioFolder: string, from: string, to: string): Promise<void> {
  const folder = `${studioFolder}/Recipes`;
  const file = app.vault.getFileByPath(`${folder}/${recipeName(from)}.json`);
  if (!file) return;
  const text = await app.vault.read(file);
  const recipe = parsed(text);
  await write(app, `${folder}/${recipeName(to)}.json`, recipe ? recipeText({ ...recipe, image: to } as Recipe) : text);
  await app.fileManager.trashFile(file);
}

/** The ring colour the token image was baked in, from its recipe; null where it has none that is good. */
export async function recipeColour(app: App, studioFolder: string, imagePath: string): Promise<string | null> {
  const file = app.vault.getFileByPath(`${studioFolder}/Recipes/${recipeName(imagePath)}.json`);
  return file ? (readRecipe(await app.vault.cachedRead(file), imagePath)?.ringColour ?? null) : null;
}

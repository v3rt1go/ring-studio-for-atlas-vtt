// Presets (docs/design.md, "Presets"): a token's look under a name, without its subject, in `<Ring Studio folder>/Presets/`,
// to start another subject from. Only type imports from Obsidian, so it is tested.
import type { App, TFile } from 'obsidian';
import { madeFolder, parsed, readLook, recipeText, write, type RecipeLook } from './recipes.ts';

const presetFolder = (studioFolder: string): string => `${studioFolder}/Presets`;

/** The file a preset of this name is kept in. */
export const presetPath = (studioFolder: string, name: string): string => `${presetFolder(studioFolder)}/${name.trim()}.json`;

/** The presets' files, by name: the Presets folder's own `.json` files. */
export function presetFiles(app: App, studioFolder: string): TFile[] {
  const children = app.vault.getFolderByPath(presetFolder(studioFolder))?.children ?? [];
  return children
    .filter((file): file is TFile => 'extension' in file && file.extension === 'json')
    .sort((a, b) => a.basename.localeCompare(b.basename));
}

/** What a preset keeps: anything else in its file, such as what ties a recipe copied in to its token, is dropped. */
const LOOK_KEYS = ['ring', 'ringColour', 'ringShare', 'background', 'backgroundImage', 'mask', 'maskLine', 'framing', 'effects'] as const satisfies readonly (keyof RecipeLook)[];

/** A preset file's look, or null where it isn't good. */
export function readPreset(text: string): RecipeLook | null {
  const file = parsed(text);
  if (typeof file !== 'object' || file === null) return null;
  return readLook(Object.fromEntries(LOOK_KEYS.filter((key) => key in file).map((key) => [key, file[key]])));
}

/** Why a name can't be a preset's, or null when it can: it is the file's name. */
export function presetNameProblem(name: string): string | null {
  if (!name.trim()) return 'Give the preset a name.';
  if (/[\\/:*?"<>|]/.test(name) || name.trim().startsWith('.')) return 'A name can\'t have \\ / : * ? " < > | in it or start with a dot.';
  return null;
}

/** Saves the look as the preset of that name, replacing one there. */
export async function savePreset(app: App, studioFolder: string, name: string, look: RecipeLook): Promise<void> {
  await madeFolder(app, presetFolder(studioFolder));
  await write(app, presetPath(studioFolder, name), recipeText(look));
}

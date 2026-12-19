// Presets (docs/design.md, "Presets"): a token's look under a name, without its subject, in `<Ring Studio folder>/Presets/`,
// to start another subject from. Only type imports from Obsidian, so it is tested.
import type { App, TFile } from 'obsidian';
import { madeFolder, parsed, readLook, write, type RecipeLook } from './recipes.ts';

const presetFolder = (studioFolder: string): string => `${studioFolder}/Presets`;

/** The file a preset of this name is kept in. */
export const presetPath = (studioFolder: string, name: string): string => `${presetFolder(studioFolder)}/${name.trim()}.json`;

/** The presets' files, by name: the Presets folder's own `.json` files. */
export function presetFiles(app: App, studioFolder: string): TFile[] {
  const children = app.vault.getFolderByPath(presetFolder(studioFolder))?.children ?? [];
  return children
    .filter((file): file is TFile => (file as TFile).extension === 'json')
    .sort((a, b) => a.basename.localeCompare(b.basename));
}

export function presetText(look: RecipeLook): string {
  return JSON.stringify(look, null, 2);
}

/** A preset file's look, or null where it isn't good; what ties a recipe to its token, if copied in, is dropped. */
export function readPreset(text: string): RecipeLook | null {
  const { image: _, subject: __, maskImage: ___, ...look } = parsed(text) ?? {};
  return readLook(look);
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
  await write(app, presetPath(studioFolder, name), presetText(look));
}

import { TFile, Vault, type App } from 'obsidian';

/** The files under a vault folder, at any depth; none when it isn't there. Reads that folder only, never the whole vault. */
export function filesIn(app: App, folder: string): TFile[] {
  const root = app.vault.getFolderByPath(folder);
  const files: TFile[] = [];
  if (root) Vault.recurseChildren(root, (file) => { if (file instanceof TFile) files.push(file); });
  return files;
}

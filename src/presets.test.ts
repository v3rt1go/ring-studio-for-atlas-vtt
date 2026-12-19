import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { App } from 'obsidian';
import { presetFiles, presetNameProblem, presetPath, readPreset, savePreset } from './presets.ts';
import { recipeText, type RecipeLook } from './recipes.ts';

const LOOK: RecipeLook = {
  ring: 'Ring Studio/Rings/gold.webp',
  ringColour: '#ffffff',
  ringShare: 0.8,
  background: '#34495e',
  backgroundImage: null,
  mask: 'top',
  framing: { zoom: 1.2, x: 0, y: -0.05 },
  effects: [{ id: 'fire', target: 'aura', colour: '#ff7a1a', strength: 0.6 }],
};

void test('a preset written and read back is the same look', () => {
  assert.deepEqual(readPreset(recipeText(LOOK)), LOOK);
});

void test('a preset keeps a painted mask as its cut line: no mask image needed', () => {
  const custom = { ...LOOK, mask: 'custom' as const, maskLine: { angle: 0.2, offset: -0.1, softness: 0.05 } };
  assert.deepEqual(readPreset(recipeText(custom)), custom);
  assert.equal(readPreset(JSON.stringify({ ...LOOK, mask: 'custom' })), null);
});

void test('a recipe copied in as a preset loses what tied it to its token, and anything else not a look', () => {
  const recipe = { ...LOOK, image: 'atlas-vtt/assets/a.webp', subject: 'a.subject.png', maskImage: 'a.mask.png', imageSize: 400, note: 'x' };
  assert.deepEqual(readPreset(JSON.stringify(recipe)), LOOK);
});

void test('a preset that is no good is left out', () => {
  assert.equal(readPreset('not json'), null);
  assert.equal(readPreset('null'), null);
  assert.equal(readPreset('5'), null);
  assert.equal(readPreset(JSON.stringify({ ...LOOK, ringShare: 'wide' })), null);
});

void test('a preset name must work as a file name', () => {
  assert.equal(presetNameProblem('Goblin raiders'), null);
  assert.notEqual(presetNameProblem('  '), null);
  assert.notEqual(presetNameProblem('a/b'), null);
  assert.notEqual(presetNameProblem('.hidden'), null);
});

void test('presets are saved in the Presets folder and listed from it by name', async () => {
  const files: Record<string, string> = {};
  const fileAt = (path: string) => (path in files ? { path, basename: path.split('/').pop()!.replace(/\.json$/, ''), extension: path.split('.').pop() } : null);
  const app = {
    vault: {
      getAbstractFileByPath: fileAt,
      getFileByPath: fileAt,
      getFolderByPath: (folder: string) => ({ children: Object.keys(files).filter((p) => p.startsWith(`${folder}/`) && !p.slice(folder.length + 1).includes('/')).map(fileAt) }),
      createFolder: async () => {},
      create: async (path: string, data: string) => { files[path] = data; },
      modify: async (file: { path: string }, data: string) => { files[file.path] = data; },
    },
  } as unknown as App;
  await savePreset(app, 'RS', 'Zombies ', LOOK);
  await savePreset(app, 'RS', 'Goblins', LOOK);
  await savePreset(app, 'RS', 'Goblins', { ...LOOK, ringShare: 0.9 });
  files['RS/Presets/notes.md'] = '';
  assert.deepEqual(presetFiles(app, 'RS').map((file) => file.basename), ['Goblins', 'Zombies']);
  assert.equal(readPreset(files[presetPath('RS', 'Goblins')])?.ringShare, 0.9);
});

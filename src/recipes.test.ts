import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { App, TFile } from 'obsidian';
import { loadRecipe, lookSummary, moveRecipe, readRecipe, recipeName, recipeText, saveRecipe, type Recipe } from './recipes.ts';

const RECIPE: Recipe = {
  image: 'atlas-vtt/assets/Goblin_1764950000000_ab12cd.webp',
  subject: 'atlas-vtt%2Fassets%2FGoblin_1764950000000_ab12cd.webp.subject.png',
  ring: 'Ring Studio/Rings/gold.webp',
  ringColour: '#ffcc00',
  ringShare: 0.85,
  background: '#2e3440',
  mask: 'top-left',
  framing: { zoom: 1.4, x: 0.05, y: -0.1 },
};

void test('a look summed up as the Studio groups say it', () => {
  assert.deepEqual(lookSummary({ ...RECIPE, backgroundImage: 'Ring Studio/Backgrounds/cave.webp', effects: [{ id: 'fire', target: 'ring', colour: '#ff6a00', strength: 0.6 }] }, 'Gold'), {
    subject: 'Zoom 1.40 · pop-out top-left',
    ring: 'Gold · 0.85 · #ffcc00',
    background: 'cave.webp',
    effects: 'Fire',
  });
  assert.deepEqual(lookSummary({ ...RECIPE, mask: 'none', ringColour: '#FFFFFF' }, 'Gold'), {
    subject: 'Zoom 1.40 · pop-out off', ring: 'Gold · 0.85', background: 'Colour #2e3440', effects: 'None',
  });
});

void test('a recipe written and read back is the same recipe', () => {
  assert.deepEqual(readRecipe(recipeText(RECIPE), RECIPE.image), RECIPE);
});

void test('a recipe with a background image reads back with it; one with a background image that is not a path is ignored', () => {
  const withImage = { ...RECIPE, background: null, backgroundImage: 'Art/forest.webp' };
  assert.deepEqual(readRecipe(recipeText(withImage), RECIPE.image), withImage);
  assert.equal(readRecipe(JSON.stringify({ ...RECIPE, backgroundImage: 7 }), RECIPE.image), null);
});

void test('a recipe whose token image is gone, or is another image\'s, is ignored', () => {
  const text = recipeText(RECIPE);
  assert.equal(readRecipe(text, null), null);
  assert.equal(readRecipe(text, 'atlas-vtt/assets/Orc.webp'), null);
  assert.equal(readRecipe('not json', RECIPE.image), null);
  assert.equal(readRecipe('null', RECIPE.image), null);
});

void test('a recipe outlives its token image being saved again: an older recipe\'s image size is dropped, not checked', () => {
  assert.deepEqual(readRecipe(JSON.stringify({ ...RECIPE, imageSize: 999 }), RECIPE.image), RECIPE);
});

void test('a recipe is named after its token image\'s whole path, so images of the same name in two folders keep two', () => {
  assert.notEqual(recipeName('a/goblin.webp'), recipeName('b/goblin.webp'));
  assert.doesNotMatch(recipeName('a/b c/goblin.webp'), /[/\\:*?"<>|#^[\]]/);
});

/** A vault in memory, with only what recipes use. */
function memoryApp(files: Record<string, string | ArrayBuffer>): App {
  const file = (path: string) => path in files
    ? { path, extension: path.split('.').pop(), stat: { size: typeof files[path] === 'string' ? files[path].length : files[path].byteLength } }
    : null;
  const put = async (f: { path: string } | string, data: string | ArrayBuffer) => { files[typeof f === 'string' ? f : f.path] = data; };
  return {
    vault: {
      getAbstractFileByPath: (path: string) => file(path) ?? (Object.keys(files).some((p) => p.startsWith(`${path}/`)) ? { path } : null),
      getFileByPath: file,
      createFolder: async () => {},
      read: async (f: TFile) => files[f.path] as string,
      readBinary: async (f: TFile) => files[f.path] as ArrayBuffer,
      create: put, modify: put, createBinary: put, modifyBinary: put,
    },
    fileManager: { trashFile: async (f: TFile) => { delete files[f.path]; } },
  } as unknown as App;
}

void test('a recipe file that is not JSON is written over, and moved as it is', async () => {
  const { image, subject: _, ...look } = RECIPE;
  const files: Record<string, string | ArrayBuffer> = { [image]: 'x'.repeat(10), [`Studio/Recipes/${recipeName(image)}.json`]: 'not json' };
  const app = memoryApp(files);
  await saveRecipe(app, 'Studio', app.vault.getFileByPath(image)!, look, new Blob(['subject'], { type: 'image/png' }), null);
  assert.deepEqual((await loadRecipe(app, 'Studio', image))?.look, look);

  files[`Studio/Recipes/${recipeName('a/orc.webp')}.json`] = 'not json';
  await moveRecipe(app, 'Studio', 'a/orc.webp', 'a/orc2.webp');
  assert.equal(files[`Studio/Recipes/${recipeName('a/orc2.webp')}.json`], 'not json');
  assert.equal(`Studio/Recipes/${recipeName('a/orc.webp')}.json` in files, false);
});

const CUSTOM: Recipe = { ...RECIPE, mask: 'custom', maskLine: { angle: 0.3, offset: -0.1, softness: 0.05 }, maskImage: `${recipeName(RECIPE.image)}.mask.png` };

void test('a recipe with a custom mask reads back with its line and its mask image; one missing either is ignored', () => {
  assert.deepEqual(readRecipe(recipeText(CUSTOM), CUSTOM.image), CUSTOM);
  const { maskImage: _, ...noImage } = CUSTOM;
  assert.equal(readRecipe(JSON.stringify(noImage), CUSTOM.image), null);
  assert.equal(readRecipe(JSON.stringify({ ...CUSTOM, maskLine: { angle: 0.3 } }), CUSTOM.image), null);
});

void test('an older recipe with the top-left or top-right preset still reads', () => {
  for (const mask of ['top-left', 'top-right'] as const) assert.equal(readRecipe(recipeText({ ...RECIPE, mask }), RECIPE.image)?.mask, mask);
});

void test('a custom mask is saved beside its recipe and loaded with it; a preset baked later removes it', async () => {
  const { image, subject: _, maskImage: __, ...look } = CUSTOM;
  const files: Record<string, string | ArrayBuffer> = { [image]: 'x'.repeat(10) };
  const app = memoryApp(files);
  const file = app.vault.getFileByPath(image)!;
  await saveRecipe(app, 'Studio', file, look, new Blob(['subject'], { type: 'image/png' }), new Blob(['mask'], { type: 'image/png' }));
  const loaded = await loadRecipe(app, 'Studio', image);
  assert.deepEqual(loaded?.look, look);
  assert.equal(await loaded?.mask?.text(), 'mask');

  const { maskLine: ___, ...top } = { ...look, mask: 'top' as const };
  await saveRecipe(app, 'Studio', file, top, new Blob(['subject'], { type: 'image/png' }), null);
  assert.equal(`Studio/${CUSTOM.maskImage}` in files || `Studio/Recipes/${CUSTOM.maskImage}` in files, false);
  assert.equal((await loadRecipe(app, 'Studio', image))?.mask, null);
});

void test('a recipe\'s effects read back in order, the same effect twice included; an older recipe has none', () => {
  const effects = [
    { id: 'fire', target: 'ring' as const, colour: '#ff5a14', strength: 0.6 },
    { id: 'fire', target: 'aura' as const, colour: '#3080ff', strength: 1 },
  ];
  assert.deepEqual(readRecipe(recipeText({ ...RECIPE, effects }), RECIPE.image)?.effects, effects);
  assert.equal(readRecipe(recipeText(RECIPE), RECIPE.image)?.effects, undefined);
});

void test('a recipe\'s bad effects are dropped and a strength past 0 to 1 is held to it, the recipe still read', () => {
  const effects = [
    { id: 'fire', target: 'ring', colour: '#ff5a14', strength: 1.5 },
    { id: 'nope', target: 'ring', colour: '#ff5a14', strength: 0.6 },
    { id: 'fire', target: 'floor', colour: '#ff5a14', strength: 0.6 },
    { id: 'fire', target: 'inside', colour: 'red', strength: 0.6 },
    { id: 'fire', target: 'inside', colour: '#00ff00', strength: 'lots' },
    null,
    { id: 'fire', target: 'token', colour: '#00ff00', strength: -1 },
  ];
  assert.deepEqual(readRecipe(JSON.stringify({ ...RECIPE, effects }), RECIPE.image)?.effects, [
    { id: 'fire', target: 'ring', colour: '#ff5a14', strength: 1 },
    { id: 'fire', target: 'token', colour: '#00ff00', strength: 0 },
  ]);
  assert.deepEqual(readRecipe(JSON.stringify({ ...RECIPE, effects: 'fire' }), RECIPE.image)?.effects, []);
});

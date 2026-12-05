import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapWithoutRing, ringColourIn } from './maps.ts';

// A map file as Atlas 0.22.1 writes it: `{ state: { objects: { tokens } }, version }`
const map = (tokens: Record<string, object>) => JSON.stringify({ state: { schema: 1, objects: { tokens } }, version: 4 }, null, 2);
const GOBLIN = 'atlas-vtt/assets/Goblin.webp';

test('every token placed with the image loses its Atlas ring; the others keep theirs', () => {
  const out = mapWithoutRing(map({
    a: { imagePath: GOBLIN, showRing: true, hp: { current: 3, max: 7 } },
    b: { imagePath: GOBLIN },
    c: { imagePath: 'atlas-vtt/assets/Orc.webp', showRing: true },
  }), GOBLIN);
  assert.deepEqual(JSON.parse(out ?? 'null').state.objects.tokens, {
    a: { imagePath: GOBLIN, showRing: false, hp: { current: 3, max: 7 } },
    b: { imagePath: GOBLIN, showRing: false },
    c: { imagePath: 'atlas-vtt/assets/Orc.webp', showRing: true },
  });
});

test('a map with nothing to change, or that is no map, is left alone', () => {
  assert.equal(mapWithoutRing(map({ a: { imagePath: GOBLIN, showRing: false } }), GOBLIN), null);
  assert.equal(mapWithoutRing(JSON.stringify({ state: { objects: { tokens: [] } }, version: 'x' }), GOBLIN), null);
  assert.equal(mapWithoutRing('[]', GOBLIN), null);
});

test('the Atlas ring colour of a token placed with the image, white when it has none', () => {
  assert.equal(ringColourIn(map({ a: { imagePath: 'x.webp', ringColor: '#ff0000' }, b: { imagePath: GOBLIN, ringColor: '#00ff00' } }), GOBLIN), '#00ff00');
  assert.equal(ringColourIn(map({ b: { imagePath: GOBLIN, ringColor: null } }), GOBLIN), '#ffffff');
  assert.equal(ringColourIn(map({ a: { imagePath: 'x.webp' } }), GOBLIN), null);
});

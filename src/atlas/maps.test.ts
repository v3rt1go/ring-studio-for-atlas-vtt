import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapWithoutRing } from './maps.ts';

// A map file as Atlas 0.22.1 writes it: `{ state: { objects: { tokens } }, version }`
const map = (tokens: Record<string, object>) => JSON.stringify({ state: { schema: 1, objects: { tokens } }, version: 4 }, null, 2);
const GOBLIN = 'atlas-vtt/assets/Goblin.webp';

void test('every token placed with the image loses its Atlas ring; the others keep theirs', () => {
  const out = mapWithoutRing(map({
    a: { imagePath: GOBLIN, showRing: true, hp: { current: 3, max: 7 } },
    b: { imagePath: GOBLIN },
    c: { imagePath: 'atlas-vtt/assets/Orc.webp', showRing: true },
  }), GOBLIN);
  assert.deepEqual((JSON.parse(out ?? 'null') as { state: { objects: { tokens: unknown } } }).state.objects.tokens, {
    a: { imagePath: GOBLIN, showRing: false, hp: { current: 3, max: 7 } },
    b: { imagePath: GOBLIN, showRing: false },
    c: { imagePath: 'atlas-vtt/assets/Orc.webp', showRing: true },
  });
});

void test('a map with nothing to change, or that is no map, is left alone', () => {
  assert.equal(mapWithoutRing(map({ a: { imagePath: GOBLIN, showRing: false } }), GOBLIN), null);
  assert.equal(mapWithoutRing(JSON.stringify({ state: { objects: { tokens: [] } }, version: 'x' }), GOBLIN), null);
  assert.equal(mapWithoutRing('[]', GOBLIN), null);
});

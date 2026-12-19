import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAKE_SIZE, lookOf } from './bake-webp.ts';
import { lineMask } from './masks.ts';
import type { RecipeLook } from './recipes.ts';
import type { RingDesign } from './ring-library.ts';

const RINGS = [{ id: 'atlas' }, { id: 'plain' }] as unknown as RingDesign[];
const SUBJECT = {} as ImageBitmap;
const PRESET: RecipeLook = {
  ring: 'Ring Studio/Rings/gone.webp', ringColour: '#ffffff', ringShare: 0.8, background: null, backgroundImage: 'ring',
  mask: 'custom', maskLine: { angle: 90, offset: 0.1, softness: 0.05 }, framing: { zoom: 1.2, x: 0, y: 0 },
};

void test('a preset on a subject: a gone ring is the first, a custom mask its cut line, the ring set background kept', () => {
  const look = lookOf(PRESET, SUBJECT, RINGS, null);
  assert.equal(look.ring.id, 'atlas');
  assert.deepEqual(look.mask, lineMask(PRESET.maskLine!, BAKE_SIZE));
  assert.equal(look.backgroundImage, 'ring');
  assert.deepEqual(look.effects, []);
  // its own framing: the bake must not change the preset's
  assert.notEqual(look.framing, PRESET.framing);
});

void test('a preset with a background image takes the picture given', () => {
  const picture = {} as ImageBitmap;
  const look = lookOf({ ...PRESET, ring: 'plain', mask: 'top', backgroundImage: 'Backgrounds/fog.webp' }, SUBJECT, RINGS, picture);
  assert.equal(look.ring.id, 'plain');
  assert.equal(look.mask, 'top');
  assert.equal(look.backgroundImage, picture);
});

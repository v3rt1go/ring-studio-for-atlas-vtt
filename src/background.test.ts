import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasTransparency } from './background.ts';

const image = (alpha: number) => ({ width: 2, height: 1, data: new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, alpha]) });

void test('art with no see-through pixel is not cut out; art with one is', () => {
  assert.equal(hasTransparency(image(255)), false);
  assert.equal(hasTransparency(image(0)), true);
});

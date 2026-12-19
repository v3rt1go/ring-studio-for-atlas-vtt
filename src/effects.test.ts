import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EFFECT_LOOP, seamless } from './effects.ts';
import { frameTimes } from './frames.ts';

void test('effects loop over 4 s at 20 frames a second, or over a longer animated layer, at most 10 s', () => {
  assert.equal(frameTimes([0, 0, EFFECT_LOOP]).times.length, 80);
  assert.equal(frameTimes([0, 0, EFFECT_LOOP]).step, 50);
  assert.equal(frameTimes([6000, 0, EFFECT_LOOP]).times.length * frameTimes([6000, 0, EFFECT_LOOP]).step, 6000);
  assert.equal(frameTimes([1000, 0, EFFECT_LOOP]).times.length, 80);
  assert.equal(frameTimes([0, 12_000, EFFECT_LOOP]).times.length, 200);
});

void test('the loop is seamless: the picture at the loop\'s end is the one at its start', () => {
  // seconds: the effect is drawn at `now` and at `earlier`, the second weighed `weight`
  assert.deepEqual(seamless(0, 4000), { now: 0, earlier: -4, weight: 0 });
  assert.deepEqual(seamless(4000, 4000), { now: 4, earlier: 0, weight: 1 });
  assert.deepEqual(seamless(1000, 4000), { now: 1, earlier: -3, weight: 0.25 });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameTimes, LONGEST } from './frames.ts';

void test('frame times run across the longest layer at about 20 a second, at most 10 s, and none for stills', () => {
  assert.deepEqual(frameTimes([0, 0]), { times: [], step: 0 });
  // a 1 s GIF: 20 frames of 50 ms
  const gif = frameTimes([1000, 0]);
  assert.equal(gif.times.length, 20);
  assert.equal(gif.step, 50);
  // the longer layer sets the loop; the shorter loops inside it
  assert.equal(frameTimes([1000, 3000]).times.length, 60);
  // an exact loop when the length isn't a whole number of 50 ms steps: the steps fill it
  const odd = frameTimes([1234]);
  assert.equal(odd.times.length * odd.step, 1234);
  // capped, and a video of unknown length counts as the cap
  assert.equal(frameTimes([60_000]).times.length * frameTimes([60_000]).step, LONGEST);
  assert.equal(frameTimes([Infinity]).times.length, 200);
});

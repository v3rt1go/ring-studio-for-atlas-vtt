import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineMask, maskPixels, paintStroke, PRESET_LINES } from './masks.ts';

// Each preset on a 4 × 4 canvas, row by row: 1 where the subject pops out over the ring.
const rows = (mask: Uint8Array) => Array.from({ length: 4 }, (_, y) => Array.from(mask.subarray(y * 4, y * 4 + 4), (v) => (v === 255 ? 1 : v)).join(''));

test('pop-out mask presets', () => {
  assert.deepEqual(rows(maskPixels('top', 4)), ['1111', '1111', '0000', '0000']);
  assert.deepEqual(rows(maskPixels('bottom', 4)), ['0000', '0000', '1111', '1111']);
  assert.deepEqual(rows(maskPixels('left', 4)), ['1100', '1100', '1100', '1100']);
  assert.deepEqual(rows(maskPixels('right', 4)), ['0011', '0011', '0011', '0011']);
  // both halves together: only the opposite quarter stays behind the ring
  assert.deepEqual(rows(maskPixels('top-left', 4)), ['1111', '1111', '1100', '1100']);
  assert.deepEqual(rows(maskPixels('top-right', 4)), ['1111', '1111', '0011', '0011']);
  assert.deepEqual(rows(maskPixels('all', 4)), ['1111', '1111', '1111', '1111']);
  assert.deepEqual(rows(maskPixels('none', 4)), ['0000', '0000', '0000', '0000']);
});

test('the shown presets are cut lines: each line mask is its preset', () => {
  for (const preset of ['top', 'bottom', 'left', 'right', 'all'] as const) assert.deepEqual(lineMask(PRESET_LINES[preset], 4), maskPixels(preset, 4), preset);
});

test('a line mask from position, angle and softness', () => {
  // moved down a quarter of the canvas: three rows of four pop out
  assert.deepEqual(rows(lineMask({ angle: 0, offset: -0.25, softness: 0 }, 4)), ['1111', '1111', '1111', '0000']);
  // turned a quarter clockwise from top: pops out on the right
  assert.deepEqual(rows(lineMask({ angle: Math.PI / 2, offset: 0, softness: 0 }, 4)), ['0011', '0011', '0011', '0011']);
  // feathered over the whole canvas: from 7/8 in on the top row to 1/8 on the bottom, the same across each row
  const column = (mask: Uint8Array) => Array.from({ length: 4 }, (_, y) => mask[y * 4]);
  assert.deepEqual(column(lineMask({ angle: 0, offset: 0, softness: 1 }, 4)), [223, 159, 96, 32]);
});

// Brush strokes on a 20 × 20 mask; pixel (x, y) is mask[y * 20 + x], its centre at (x + 0.5, y + 0.5).
const at = (mask: Uint8Array, x: number, y: number) => mask[y * 20 + x];

test('a paint stroke fills its path; an erase stroke clears it', () => {
  const mask = new Uint8Array(400);
  paintStroke(mask, 20, { x: 2.5, y: 2.5 }, { x: 16.5, y: 2.5 }, { radius: 1.5, softness: 0, erase: false }, 0);
  assert.deepEqual([at(mask, 2, 2), at(mask, 9, 2), at(mask, 16, 2), at(mask, 9, 4), at(mask, 18, 2)], [255, 255, 255, 0, 0]);
  paintStroke(mask, 20, { x: 9.5, y: 2.5 }, { x: 9.5, y: 2.5 }, { radius: 1.5, softness: 0, erase: true }, 0);
  assert.deepEqual([at(mask, 9, 2), at(mask, 2, 2)], [0, 255]);
});

test('a soft brush feathers its edge, and a stroke over the same place does not build it up', () => {
  const mask = new Uint8Array(400);
  const soft = { radius: 4, softness: 1, erase: false };
  paintStroke(mask, 20, { x: 10.5, y: 10.5 }, { x: 10.5, y: 10.5 }, soft, 0);
  // full at the centre, half way out half in, nothing past the radius
  assert.deepEqual([at(mask, 10, 10), at(mask, 12, 10), at(mask, 15, 10)], [255, 128, 0]);
  paintStroke(mask, 20, { x: 10.5, y: 10.5 }, { x: 10.5, y: 10.5 }, soft, 0);
  assert.equal(at(mask, 12, 10), 128);
  // a soft erase leaves the edge half there
  mask.fill(255);
  paintStroke(mask, 20, { x: 10.5, y: 10.5 }, { x: 10.5, y: 10.5 }, { ...soft, erase: true }, 0);
  assert.deepEqual([at(mask, 10, 10), at(mask, 12, 10), at(mask, 15, 10)], [0, 127, 255]);
});

test('the inside of the ring is never painted', () => {
  const mask = new Uint8Array(400);
  paintStroke(mask, 20, { x: 10, y: 10 }, { x: 10, y: 10 }, { radius: 9, softness: 0, erase: false }, 5);
  // the ring's inner circle, 5 px about the centre, is left; the band out to the brush's edge is painted
  assert.deepEqual([at(mask, 10, 10), at(mask, 13, 10), at(mask, 16, 10), at(mask, 10, 3)], [0, 0, 255, 255]);
});

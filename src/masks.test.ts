import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillPolygon, legacyMaskOf, lineMask, maskPixels, paintStroke, PRESET_LINES } from './masks.ts';

// Each preset on a 4 × 4 canvas, row by row: 1 where the subject pops out over the ring.
const rows = (mask: Uint8Array) => Array.from({ length: 4 }, (_, y) => Array.from(mask.subarray(y * 4, y * 4 + 4), (v) => (v === 255 ? 1 : v)).join(''));

void test('pop-out mask presets', () => {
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

void test('the shown presets are cut lines: each line mask is its preset', () => {
  for (const preset of ['top', 'bottom', 'left', 'right', 'all'] as const) assert.deepEqual(lineMask(PRESET_LINES[preset], 4), maskPixels(preset, 4), preset);
});

void test('a line mask from position, angle and softness', () => {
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

void test('a paint stroke fills its path; an erase stroke clears it', () => {
  const mask = new Uint8Array(400);
  paintStroke(mask, 20, { x: 2.5, y: 2.5 }, { x: 16.5, y: 2.5 }, { radius: 1.5, softness: 0, erase: false });
  assert.deepEqual([at(mask, 2, 2), at(mask, 9, 2), at(mask, 16, 2), at(mask, 9, 4), at(mask, 18, 2)], [255, 255, 255, 0, 0]);
  paintStroke(mask, 20, { x: 9.5, y: 2.5 }, { x: 9.5, y: 2.5 }, { radius: 1.5, softness: 0, erase: true });
  assert.deepEqual([at(mask, 9, 2), at(mask, 2, 2)], [0, 255]);
});

void test('a soft brush feathers its edge, and a stroke over the same place does not build it up', () => {
  const mask = new Uint8Array(400);
  const soft = { radius: 4, softness: 1, erase: false };
  paintStroke(mask, 20, { x: 10.5, y: 10.5 }, { x: 10.5, y: 10.5 }, soft);
  // full at the centre, half way out half in, nothing past the radius
  assert.deepEqual([at(mask, 10, 10), at(mask, 12, 10), at(mask, 15, 10)], [255, 128, 0]);
  paintStroke(mask, 20, { x: 10.5, y: 10.5 }, { x: 10.5, y: 10.5 }, soft);
  assert.equal(at(mask, 12, 10), 128);
  // a soft erase leaves the edge half there
  mask.fill(255);
  paintStroke(mask, 20, { x: 10.5, y: 10.5 }, { x: 10.5, y: 10.5 }, { ...soft, erase: true });
  assert.deepEqual([at(mask, 10, 10), at(mask, 12, 10), at(mask, 15, 10)], [0, 127, 255]);
});

void test('a polygon fills inside, antialiases its edge, raises only when painting and lowers when erasing', () => {
  // a square over the middle 2 × 2 pixels of a 4 × 4 canvas, its right edge halfway through a column
  const mask = new Uint8Array(16);
  mask[0] = 200;
  fillPolygon(mask, 4, [{ x: 1, y: 1 }, { x: 3.5, y: 1 }, { x: 3.5, y: 3 }, { x: 1, y: 3 }], false);
  // the right column half covered: 128; the painted pixel outside kept
  assert.deepEqual(rows(mask), ['200000', '011128', '011128', '0000']);
  // painting never lowers: a full mask stays full
  const full = new Uint8Array(16).fill(255);
  fillPolygon(full, 4, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], false);
  assert.ok(full.every((v) => v === 255));
  // erasing the same square from a full mask
  fillPolygon(full, 4, [{ x: 1, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 3 }, { x: 1, y: 3 }], true);
  assert.deepEqual(rows(full), ['1111', '1001', '1001', '1111']);
  // fewer than three corners: nothing
  const empty = new Uint8Array(16);
  fillPolygon(empty, 4, [{ x: 0, y: 0 }, { x: 4, y: 4 }], false);
  assert.ok(empty.every((v) => v === 0));
});

void test('an older top-left or top-right mask is told by its pixels, until they change', () => {
  assert.equal(legacyMaskOf(maskPixels('top-left', 8), 8), 'top-left');
  assert.equal(legacyMaskOf(maskPixels('top-right', 8), 8), 'top-right');
  assert.equal(legacyMaskOf(lineMask(PRESET_LINES.top, 8), 8), undefined);
  const painted = maskPixels('top-left', 8);
  painted[63] = 255;
  assert.equal(legacyMaskOf(painted, 8), undefined);
});

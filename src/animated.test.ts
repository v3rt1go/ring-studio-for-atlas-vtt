import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAnimated } from './animated.ts';

const bytes = (...parts: (string | readonly number[])[]) =>
  new Blob(parts.map((part) => (typeof part === 'string' ? new TextEncoder().encode(part) : Uint8Array.from(part as number[]))));
const chunk = (type: string, length = 0) => [[0, 0, 0, length], type, new Array<number>(length + 4).fill(0)] as const;

void test('a WebP is animated when its extended header has the animation flag', async () => {
  assert.equal(await isAnimated(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8X', [10, 0, 0, 0, 0x02, 0, 0, 0])), true);
  assert.equal(await isAnimated(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8X', [10, 0, 0, 0, 0x10, 0, 0, 0])), false);
  assert.equal(await isAnimated(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8 ', new Array(12).fill(0))), false);
});

void test('a PNG is animated when an animation chunk comes before its image data', async () => {
  const png = [0x89, ...new TextEncoder().encode('PNG\r\n\x1a\n')];
  assert.equal(await isAnimated(bytes(png, ...chunk('IHDR', 13), ...chunk('acTL', 8), ...chunk('IDAT'))), true);
  assert.equal(await isAnimated(bytes(png, ...chunk('IHDR', 13), ...chunk('IDAT'))), false);
});

void test('a GIF is animated with more than one frame', async () => {
  const head = ['GIF89a', [1, 0, 1, 0, 0, 0, 0]] as const; // 1 × 1, no colour table
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0]; // image descriptor, LZW size, one sub-block, end
  assert.equal(await isAnimated(bytes(...head, frame, frame, [0x3b])), true);
  assert.equal(await isAnimated(bytes(...head, frame, [0x3b])), false);
});

void test('a cut-short or broken file is not animated, and reading it does not throw', async () => {
  const head = ['GIF89a', [1, 0, 1, 0, 0, 0, 0]] as const;
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0];
  assert.equal(await isAnimated(bytes(...head, frame.slice(0, 6))), false); // GIF cut in its first frame
  assert.equal(await isAnimated(bytes(...head, [0x21, 0xf9, 4, 0, 0])), false); // GIF cut in an extension
  const png = [0x89, ...new TextEncoder().encode('PNG\r\n\x1a\n')];
  assert.equal(await isAnimated(bytes(png, [0xff, 0xff, 0xff, 0xff], 'IHDR')), false); // a chunk longer than the file
  assert.equal(await isAnimated(bytes('RIFF', [0, 0, 0, 0], 'WEBP')), false); // WebP header alone
  assert.equal(await isAnimated(bytes('not an image')), false);
});

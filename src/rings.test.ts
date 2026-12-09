import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { plainBand } from './bake.ts';
import type { Rgba } from './bake.ts';
import { foundryFootprint, freeName, recentRings, ringBox, ringEdges, ringOpening, uploadKind, ringJson, ringShape } from './rings.ts';

// Hand-built in the layout Foundry ring sets use (docs/design.md, "Rings"); no Foundry or third-party ring is in git.
const FOUNDRY = JSON.parse(readFileSync(new URL('./fixtures/foundry-ring.json', import.meta.url), 'utf8'));
const near = (actual: number, expected: number, by = 0.001): void => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not ${expected}`);

test('a Foundry ring set: the largest ring frame, its inner edge two thirds out, its outer edge a ring thickness further', () => {
  const shape = ringShape(FOUNDRY);
  assert.deepEqual(shape?.frame, { x: 2048, y: 0, w: 1024, h: 1024 });
  near(shape!.outer, 2 / 3 + 0.1);
  near(shape!.inner, 2 / 3 / (2 / 3 + 0.1));
});

test('a Foundry ring set: the ring background is the background frame of the same size as the ring', () => {
  assert.deepEqual(ringShape(FOUNDRY)?.background, { x: 1024, y: 0, w: 1024, h: 1024 });
});

test('a Foundry ring set: the ring frame drawn for the token\'s size, by its gridTarget, with that size\'s background', () => {
  assert.deepEqual(ringShape(FOUNDRY, 1)?.frame, { x: 512, y: 0, w: 512, h: 512 });
  assert.deepEqual(ringShape(FOUNDRY, 1)?.background, { x: 0, y: 0, w: 512, h: 512 });
  assert.deepEqual(ringShape(FOUNDRY, 2)?.frame, { x: 2048, y: 0, w: 1024, h: 1024 });
  assert.deepEqual(ringShape(FOUNDRY, 4)?.frame, { x: 2048, y: 0, w: 1024, h: 1024 }); // none bigger: the nearest
  assert.deepEqual(ringShape(FOUNDRY, 0.5)?.frame, { x: 512, y: 0, w: 512, h: 512 });
});

test('Atlas\' token sizes as the footprints Foundry ring sets are drawn for', () => {
  // Atlas: tiny 0.75, small 0.875, medium 1, large 1.5, huge 2, gargantuan 2.5 cells; Foundry: 0.5, 1, 1, 2, 3, 4
  assert.deepEqual([0.75, 0.875, 1, 1.5, 2, 2.5].map(foundryFootprint), [0.5, 1, 1, 2, 3, 4]);
  assert.equal(foundryFootprint(3), 3); // a size Atlas may add later: as it is
});

test('not a ring file: no shape', () => {
  assert.equal(ringShape({ frames: { 'med-ring-bkg': { frame: { x: 0, y: 0, w: 8, h: 8 } } } }), null);
  assert.equal(ringShape('ring'), null);
});

test('a ring image without its file: edges from its transparency, written as a ring file that reads back the same', () => {
  // the plain band on 100 px at ring share 0.8: outer edge 40 px from the centre, inner edge 34 px
  const edges = ringEdges(plainBand(100, 0.8).pixels);
  near(edges!.outer, 40, 1);
  near(edges!.inner, 34, 1);
  const shape = ringShape(JSON.parse(JSON.stringify(ringJson(edges!))));
  const half = shape!.frame.w / 2;
  near(shape!.frame.x + half, 50, 0.1); // centred on the image
  near(shape!.outer * half, edges!.outer, 0.1);
  near(shape!.inner * shape!.outer * half, edges!.inner, 0.1);
});

/** A frame as users upload them: a band of radii 20 to 26 about (50, 40) on 100 px, a block hanging from it down to y = 90. */
function frameWithPendant(): Rgba {
  const size = 100;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - 50, y + 0.5 - 40);
      if ((r >= 20 && r < 26) || (Math.abs(x + 0.5 - 50) < 5 && y >= 60 && y < 90)) data[(y * size + x) * 4 + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

test('a frame with art past its band, its opening off the image\'s centre: centred on the opening, all its art inside its outer edge', () => {
  const edges = ringEdges(frameWithPendant())!;
  near(edges.x, 50, 0.5);
  near(edges.y, 40, 0.5);
  near(edges.inner, 20, 1);
  near(edges.outer, 50, 0.5); // the pendant's end, 50 px under the opening's centre
  // the square the ring is drawn from holds the pendant, though Foundry's frame (1.5 × the inner edge) ends above it
  const shape = ringShape(ringJson(edges))!;
  assert.ok(shape.frame.y + shape.frame.h < 90);
  const box = ringBox(shape);
  near(box.y + box.h, 90, 0.5);
  near(box.x + box.w / 2, 50, 0.5);
  assert.deepEqual(ringBox(ringShape(FOUNDRY)!), ringShape(FOUNDRY)!.frame); // a ring inside its frame: the frame
});

test('a ring\'s opening: the see-through pixels round the centre, grown under the ring; none where the ring is not closed', () => {
  const frame = frameWithPendant();
  const at = (open: Uint8Array, x: number, y: number): number => open[y * 100 + x];
  const open = ringOpening(frame)!;
  assert.equal(at(open, 50, 50), 1);
  assert.equal(at(open, 50, 22), 1); // just inside the band
  assert.equal(at(open, 50, 18), 0); // on the band
  assert.equal(at(open, 50, 5), 0); // see-through, but outside the ring
  assert.equal(at(ringOpening(frame, 2)!, 50, 18), 1);
  assert.equal(at(ringOpening(frame, 2)!, 50, 16), 0);
  // a gap in the band lets the opening out to the image's edge
  const gapped = plainBand(100, 0.8).pixels;
  for (let y = 0; y < 30; y++) gapped.data[(y * 100 + 50) * 4 + 3] = 0;
  assert.equal(ringOpening(gapped), null);
  near(ringEdges(gapped)!.inner, 34, 1); // still a ring, by its band about the image's centre
  near(ringEdges(gapped)!.outer, 40, 1);
  assert.equal(ringOpening({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(255) }), null); // opaque at the centre
});

test('art over the middle of the opening\'s box: centred on the image, where the opening is, so the ring file has a frame', () => {
  // a band of radii 30 to 36 about (50, 40), a block over its middle; the image's centre, under the block, is see-through
  const size = 100;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - 50, y + 0.5 - 40);
      if ((r >= 30 && r < 36) || (Math.abs(x + 0.5 - 50) < 4 && Math.abs(y + 0.5 - 40) < 4)) data[(y * size + x) * 4 + 3] = 255;
    }
  }
  const edges = ringEdges({ width: size, height: size, data })!;
  assert.deepEqual([edges.x, edges.y], [50, 50]);
  assert.ok(edges.inner >= 5);
  assert.notEqual(ringShape(JSON.parse(JSON.stringify(ringJson(edges)))), null);
});

test('an image with no ring in it: no edges', () => {
  assert.equal(ringEdges({ width: 4, height: 4, data: new Uint8ClampedArray(64) }), null);
});

test('an image opaque to its centre, a filled disk: no ring, so no ring file a frame of no size', () => {
  const size = 20;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) < 8) data[(y * size + x) * 4 + 3] = 255;
  }
  assert.equal(ringEdges({ width: size, height: size, data }), null);
});

test('recent rings: the ring baked with first, each once, three at most, without the rings no longer in the vault', () => {
  const vault = new Set(['a', 'b', 'c', 'd']);
  assert.deepEqual(recentRings([], 'a', vault), ['a']);
  assert.deepEqual(recentRings(['a', 'b', 'c'], 'c', vault), ['c', 'a', 'b']);
  assert.deepEqual(recentRings(['a', 'b', 'c'], 'd', vault), ['d', 'a', 'b']);
  assert.deepEqual(recentRings(['gone', 'a', 'b'], 'c', vault), ['c', 'a', 'b']);
  assert.deepEqual(recentRings(['a', 'gone'], null, vault), ['a']); // shown, nothing baked
  assert.deepEqual(recentRings(['a'], 'atlas', vault), ['a']); // a shipped ring is never recent
});

const blank = (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });

test('an upload with a Foundry ring file is a ring set: its sizes and whether it brings backgrounds', () => {
  assert.deepEqual(uploadKind(FOUNDRY, blank(30, 10)), { kind: 'set', sizes: 2, backgrounds: true });
  // the README's example ring set is read as one
  const example = JSON.parse(readFileSync(new URL('../docs/example-ring-set/example-rings.json', import.meta.url), 'utf8'));
  assert.deepEqual(uploadKind(example, blank(30, 10)), { kind: 'set', sizes: 2, backgrounds: true });
  assert.deepEqual(uploadKind({ frames: { ring: { frame: { x: 0, y: 0, w: 8, h: 8 }, ringThickness: 0.1 } } }, blank(8, 8)), { kind: 'set', sizes: 1, backgrounds: false });
});

test('an upload with a file that is not a ring file: nothing found', () => {
  assert.deepEqual(uploadKind({ frames: {} }, blank(8, 8)), { kind: 'none' });
});

test('an image alone with a ring in it: a ring, its inner edge as a share of the image', () => {
  const found = uploadKind(undefined, plainBand(100, 0.8).pixels);
  assert.equal(found.kind, 'ring');
  near((found as { inner: number }).inner, 0.68, 0.02); // inner edge 34 px of 50
});

test('a wide image alone is a ring set\'s sprite sheet without its ring file; a square one with no ring is nothing', () => {
  assert.deepEqual(uploadKind(undefined, blank(40, 10)), { kind: 'sheet' });
  assert.deepEqual(uploadKind(undefined, blank(10, 10)), { kind: 'none' });
});

test('an upload named as a ring already in the vault gets the first free name, so nothing is overwritten', () => {
  assert.equal(freeName('gold', () => false), 'gold');
  const taken = new Set(['gold', 'gold 1']);
  assert.equal(freeName('gold', (name) => taken.has(name)), 'gold 2');
});

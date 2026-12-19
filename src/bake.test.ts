import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auraPixels, bakeLayerPixels, bakePixels, layOver, plainBand, clearTop, subjectBox, zoomAt, type Rgba } from './bake.ts';
import { maskPixels, paintStroke } from './masks.ts';

// A 100 × 100 canvas: at ring share 0.8 the plain band's outer edge is 40 px from the centre (50, 50).
const SIZE = 100;
const flat = (rgba: [number, number, number, number]): Rgba =>
  ({ width: SIZE, height: SIZE, data: Uint8ClampedArray.from({ length: SIZE * SIZE * 4 }, (_, i) => rgba[i % 4]) });
const at = (image: Uint8ClampedArray, x: number, y: number) => Array.from(image.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4));

const RED = [255, 0, 0, 255];
const RING = [0, 0, 255, 255]; // #0000ff
const CLEAR = [0, 0, 0, 0];
const PLAIN = plainBand(SIZE, 0.8);

void test('top mask: above the ring is the subject\'s, on the ring below the centre is the ring\'s', () => {
  const image = bakePixels({ subject: flat([255, 0, 0, 255]), mask: maskPixels('top', SIZE), ring: PLAIN, ringShare: 0.8, ringColour: '#0000ff', background: null });
  assert.deepEqual(at(image, 50, 7), RED); // past the ring, top: pops out
  assert.deepEqual(at(image, 50, 12), RED); // on the ring, top: over the ring
  assert.deepEqual(at(image, 50, 87), RING); // on the ring, bottom
  assert.deepEqual(at(image, 50, 93), CLEAR); // past the ring, bottom: clipped
  assert.deepEqual(at(image, 50, 50), RED); // inside the ring
});

void test('no mask: the subject stays inside the ring', () => {
  const image = bakePixels({ subject: flat([255, 0, 0, 255]), mask: maskPixels('none', SIZE), ring: PLAIN, ringShare: 0.8, ringColour: '#0000ff', background: null });
  assert.deepEqual(at(image, 50, 12), RING);
  assert.deepEqual(at(image, 50, 7), CLEAR);
  assert.deepEqual(at(image, 50, 50), RED);
});

void test('the background shows through a cut-out subject inside the ring, not past it', () => {
  const image = bakePixels({ subject: flat([0, 0, 0, 0]), mask: maskPixels('all', SIZE), ring: PLAIN, ringShare: 0.8, ringColour: '#0000ff', background: '#00ff00' });
  assert.deepEqual(at(image, 50, 50), [0, 255, 0, 255]);
  assert.deepEqual(at(image, 50, 3), CLEAR);
  assert.deepEqual(at(image, 50, 12), RING);
});

void test('a background image shows through a cut-out subject inside the ring, tucked under it, not past it', () => {
  const image = bakePixels({ subject: flat([0, 0, 0, 0]), mask: maskPixels('all', SIZE), ring: PLAIN, ringShare: 0.8, ringColour: '#0000ff', background: flat([0, 255, 0, 255]) });
  assert.deepEqual(at(image, 50, 50), [0, 255, 0, 255]);
  assert.deepEqual(at(image, 50, 3), CLEAR);
  assert.deepEqual(at(image, 50, 12), RING);
});

void test('no seam where the mask\'s edge crosses the inside of the ring', () => {
  // half-transparent subject over a background: drawn twice it would be darker on one side of the line
  const image = bakePixels({ subject: flat([255, 0, 0, 128]), mask: maskPixels('top', SIZE), ring: PLAIN, ringShare: 0.8, ringColour: '#0000ff', background: '#00ff00' });
  assert.deepEqual(at(image, 30, 49), at(image, 30, 50));
  assert.deepEqual(at(image, 30, 49), [128, 127, 0, 255]);
});

void test('no see-through hairline where an opaque subject pops out over the ring\'s soft edge', () => {
  // the subject split across Inside and pop-out, the half-transparent ring between them: each part alone lets light through
  const opening = new Uint8Array(SIZE * SIZE).fill(1);
  const subject = flat([255, 0, 0, 255]);
  for (const ring of [{ pixels: flat([255, 255, 255, 128]), inner: 0.5, opening }, PLAIN]) {
    const image = bakePixels({ subject, mask: maskPixels('all', SIZE), ring, ringShare: 0.8, ringColour: '#0000ff', background: null });
    for (let i = 0; i < SIZE * SIZE; i++) if (image[i * 4 + 3] > 0) assert.equal(image[i * 4 + 3], 255);
  }
});

void test('a ring\'s own opening is filled where it reaches past the inner circle, by the subject and the background', () => {
  // a see-through ring image: only the opening says where the subject may be
  const opening = new Uint8Array(SIZE * SIZE);
  for (let y = 10; y < 90; y++) opening.fill(1, y * SIZE + 10, y * SIZE + 90); // a square, its corners past the inner circle
  const ring = { pixels: flat([0, 0, 0, 0]), inner: 0.5, opening };
  const layers = { mask: maskPixels('none', SIZE), ring, ringShare: 0.8, ringColour: '#0000ff' };
  assert.deepEqual(at(bakePixels({ ...layers, subject: flat([255, 0, 0, 255]), background: null }), 12, 12), RED);
  assert.deepEqual(at(bakePixels({ ...layers, subject: flat([255, 0, 0, 255]), background: null }), 5, 5), CLEAR);
  assert.deepEqual(at(bakePixels({ ...layers, subject: flat([0, 0, 0, 0]), background: '#00ff00' }), 12, 12), [0, 255, 0, 255]);
});

void test('a ring with an opening: the background fills the opening, not the circle halfway into the band', () => {
  // a small square opening, and a see-through gap in the ring's art at (50, 25): inside the halfway circle (30 px), outside the opening
  const opening = new Uint8Array(SIZE * SIZE);
  for (let y = 35; y < 65; y++) opening.fill(1, y * SIZE + 35, y * SIZE + 65);
  const ring = { pixels: flat([0, 0, 0, 0]), inner: 0.5, opening };
  const image = bakePixels({ subject: flat([0, 0, 0, 0]), mask: maskPixels('none', SIZE), ring, ringShare: 0.8, ringColour: '#0000ff', background: '#00ff00' });
  assert.deepEqual(at(image, 50, 50), [0, 255, 0, 255]);
  assert.deepEqual(at(image, 50, 25), CLEAR);
});

void test('the ring image is tinted with the ring colour, as Atlas tints its ring', () => {
  const grey = { pixels: flat([128, 128, 128, 255]), inner: 0.5 }; // a ring image opaque over the whole canvas
  const image = bakePixels({ subject: flat([0, 0, 0, 0]), mask: maskPixels('none', SIZE), ring: grey, ringShare: 0.8, ringColour: '#ff8000', background: null });
  assert.deepEqual(at(image, 50, 3), [128, 64, 0, 255]);
});

void test('a brush stroke inside the ring\'s inner edge lifts the subject over ring art that reaches in there', () => {
  // ring art opaque over the whole canvas, its measured inner edge 20 px out: (50, 40) is inside it, on the art
  const ring = { pixels: flat([255, 255, 255, 255]), inner: 0.5 };
  const layers = { subject: flat([255, 0, 0, 255]), ring, ringShare: 0.8, ringColour: '#0000ff', background: null };
  const mask = maskPixels('none', SIZE);
  assert.deepEqual(at(bakePixels({ ...layers, mask }), 50, 40), RING);
  paintStroke(mask, SIZE, { x: 50.5, y: 40.5 }, { x: 50.5, y: 40.5 }, { radius: 3, softness: 0, erase: false });
  assert.deepEqual(at(bakePixels({ ...layers, mask }), 50, 40), RED);
});

void test('the bake splits into layers an effect can fill: Ring only the band, Inside only the opening, pop-out only the mask over the ring', () => {
  const { inside, ring, popOut } = bakeLayerPixels({ subject: flat([255, 0, 0, 255]), mask: maskPixels('top', SIZE), ring: PLAIN, ringShare: 0.8, ringColour: '#0000ff', background: '#00ff00' });
  const alpha = (layer: Float64Array, x: number, y: number) => layer[(y * SIZE + x) * 4 + 3];
  // (50, 12) on the band, top: popping out; (50, 87) on the band, bottom; (50, 50) the opening, below the mask's line; (50, 7) past the band
  assert.deepEqual([12, 87, 50, 7].map((y) => alpha(ring, 50, y)), [1, 1, 0, 0]);
  assert.deepEqual([12, 87, 70, 7].map((y) => alpha(inside, 50, y)), [0, 0, 1, 0]);
  assert.deepEqual([7, 12, 87, 70].map((y) => alpha(popOut, 50, y)), [1, 1, 0, 0]);
  // (50, 30) in the clear opening, in the mask: Inside's, so an Inside effect covers the whole subject there
  assert.deepEqual([alpha(inside, 50, 30), alpha(popOut, 50, 30)], [1, 0]);
  // laid over each other they are the bake
  assert.deepEqual(at(layOver(inside, ring, popOut), 50, 12), RED);
  assert.deepEqual(at(layOver(inside, ring, popOut), 50, 87), RING);
  assert.deepEqual(at(layOver(inside, ring, popOut), 50, 70), RED);
});

void test('the Aura is the token\'s outline grown into the margin: none on the token, fading out, none at the edge', () => {
  const look = { subject: flat([255, 0, 0, 255]), mask: maskPixels('none', SIZE), ring: PLAIN, ringColour: '#0000ff', background: null };
  // ring share 0.8: the band's outer edge 10 px from the top
  const aura = auraPixels(bakeLayerPixels({ ...look, ringShare: 0.8 }));
  const a = (x: number, y: number) => aura[y * SIZE + x];
  assert.equal(a(50, 50), 0);
  assert.equal(a(50, 12), 0);
  assert.ok(a(50, 8) > a(50, 5) && a(50, 5) > a(50, 2) && a(50, 2) > 0);
  assert.ok(a(50, 8) > 0.5);
  assert.equal(a(50, 0), 0);
  assert.equal(a(0, 0), 0);
});

void test('the Aura reaches into the room the art leaves, not only the ring share\'s margin', () => {
  // a ring drawn at 0.6 of the canvas, the share set at 0.95: 20 px of room past the band, though the share leaves 2.5
  const look = { subject: flat([0, 0, 0, 0]), mask: maskPixels('none', SIZE), ring: plainBand(SIZE, 0.6), ringColour: '#0000ff', background: null, ringShare: 0.95 };
  const aura = auraPixels(bakeLayerPixels(look));
  assert.ok(aura[17 * SIZE + 50] > 0.5);
});

void test('the subject fits the canvas by its longest side, then zooms about the centre and moves by its offset', () => {
  assert.deepEqual(subjectBox(200, 100, 400, { zoom: 1, x: 0, y: 0 }), { x: 0, y: 100, width: 400, height: 200 });
  assert.deepEqual(subjectBox(200, 100, 400, { zoom: 2, x: 0.1, y: -0.1 }), { x: -160, y: -40, width: 800, height: 400 });
});

void test('zooming at a point keeps the subject under that point, within 0.5 to 3', () => {
  const before = subjectBox(400, 400, 400, { zoom: 1, x: 0, y: 0 });
  const after = subjectBox(400, 400, 400, zoomAt({ zoom: 1, x: 0, y: 0 }, 2, 0.25, 0.75));
  // the canvas point (100, 300) was a quarter in and three quarters down the subject, and still is
  assert.equal((100 - before.x) / before.width, (100 - after.x) / after.width);
  assert.equal((300 - before.y) / before.height, (300 - after.y) / after.height);
  assert.equal(zoomAt({ zoom: 2, x: 0, y: 0 }, 10, 0.5, 0.5).zoom, 3);
  assert.deepEqual(zoomAt({ zoom: 0.5, x: 0.1, y: 0 }, 0.5, 0, 0), { zoom: 0.5, x: 0.1, y: 0 });
});

void test('clearTop moves a subject whose art starts above the canvas down to its top, and leaves one inside alone', () => {
  // 1 × 4, the top row see-through: fitted on 400 by height, rows are 100 px; zoom 2 puts the box at -200
  const subject = { width: 1, height: 4, data: new Uint8ClampedArray([0, 0, 0, 0, 9, 9, 9, 255, 9, 9, 9, 255, 9, 9, 9, 255]) };
  // art from row 1: at -200 + 200 = 0 already
  assert.deepEqual(clearTop(subject, 400, { zoom: 2, x: 0, y: 0 }), { zoom: 2, x: 0, y: 0 });
  // moved up 0.1 (40 px): moved back down
  assert.ok(Math.abs(clearTop(subject, 400, { zoom: 2, x: 0.2, y: -0.1 }).y) < 1e-12);
  assert.equal(clearTop(subject, 400, { zoom: 2, x: 0.2, y: -0.1 }).x, 0.2);
  assert.deepEqual(clearTop({ width: 1, height: 1, data: new Uint8ClampedArray(4) }, 400, { zoom: 2, x: 0, y: -0.3 }), { zoom: 2, x: 0, y: -0.3 });
});

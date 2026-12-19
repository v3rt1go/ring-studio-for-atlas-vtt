import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARK_LABEL, markColour, syncMarks, type MarkedToken, type PixiNode, type TokenGroup } from './ring-marks.ts';

/** A PIXI Graphics as far as Ring Studio uses it: it keeps what was drawn. */
class FakeGraphics implements PixiNode {
  label = '';
  children: PixiNode[] = [];
  drawn: { radius?: number; width?: number; color?: number } = {};
  destroyed = false;
  getChildByLabel(label: string): PixiNode | null { return this.children.find((child) => child.label === label) ?? null; }
  addChild(child: PixiNode): void { this.children.push(child); }
  removeChild(child: PixiNode): void { this.children = this.children.filter((c) => c !== child); }
  destroy(): void { this.destroyed = true; }
  circle(_x: number, _y: number, radius: number): this { this.drawn.radius = radius; return this; }
  stroke(style: { width: number; color: number }): this { Object.assign(this.drawn, style); return this; }
}

function group(token: MarkedToken): TokenGroup & FakeGraphics {
  const g = Object.assign(new FakeGraphics(), { tokenData: token, tokenSize: 66, strokeWidth: 2 });
  g.addChild(Object.assign(new FakeGraphics(), { label: 'tokenBackground' }));
  return g;
}

const baked = (path: string): string | null => (path === 'goblin.webp' ? '#ffffff' : null);
const band = (g: FakeGraphics): FakeGraphics | null => g.getChildByLabel(MARK_LABEL) as FakeGraphics | null;

void test('a baked token with its own Ring Color gets a band in it, at the ring\'s outer edge', () => {
  const g = group({ imagePath: 'goblin.webp', showRing: false, ringColor: '#ff0000' });
  assert.equal(syncMarks([g], baked), true);
  assert.deepEqual(band(g)?.drawn, { radius: 34, width: 2, color: 0xff0000, alignment: 0.5 });
});

void test('no band where Atlas draws its own ring, Ring Studio did not bake the image, or the colour is the baked one', () => {
  assert.equal(markColour({ imagePath: 'goblin.webp', showRing: true, ringColor: '#ff0000' }, baked), null);
  assert.equal(markColour({ imagePath: 'orc.webp', showRing: false, ringColor: '#ff0000' }, baked), null);
  assert.equal(markColour({ imagePath: 'goblin.webp', showRing: false, ringColor: '#FFFFFF' }, baked), null);
  assert.equal(markColour({ imagePath: 'goblin.webp', showRing: false }, baked), null);
});

void test('one band, redrawn when the colour changes and gone with Default', () => {
  const token: MarkedToken = { imagePath: 'goblin.webp', showRing: false, ringColor: '#ff0000' };
  const g = group(token);
  syncMarks([g], baked);
  const first = band(g);
  assert.equal(syncMarks([g], baked), false);
  token.ringColor = '#0000ff';
  syncMarks([g], baked);
  assert.equal(first?.destroyed, true);
  assert.equal(band(g)?.drawn.color, 0x0000ff);
  assert.equal(g.children.filter((child) => child.label === MARK_LABEL).length, 1);
  token.ringColor = undefined;
  syncMarks([g], baked);
  assert.equal(band(g), null);
});

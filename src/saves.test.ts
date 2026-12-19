import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAVE_GRACE_MS, waitsForSave } from './saves.ts';

void test('a baked image waits for its save while the creator is open, and only briefly after it closes', () => {
  assert.equal(waitsForSave({ saved: false, closedAt: null }, 1e9), true); // Apply, creator still open
  assert.equal(waitsForSave({ saved: false, closedAt: 1000 }, 1000 + SAVE_GRACE_MS), true); // Update: its write lands just after the close
  assert.equal(waitsForSave({ saved: false, closedAt: 1000 }, 1001 + SAVE_GRACE_MS), false); // Cancel: a later save of the image isn't this bake's
  assert.equal(waitsForSave({ saved: true, closedAt: null }, 0), false); // already saved once
});

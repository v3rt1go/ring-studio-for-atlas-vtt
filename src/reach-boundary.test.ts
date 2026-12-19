// Every reach into Atlas lives in src/atlas/. This fails on an Atlas DOM name or internal
// outside it. Tests are left out: they model Atlas' DOM to test against it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const SRC = import.meta.dirname;
const REACHES = [
  /['"`.]atlas-[a-z]/, // Atlas' class names and selectors
  /\bserviceManager\b|\batlasStore\b|\bsettingsService\b/, // Atlas' internals on a view or the plugin
  /\bplugins\.plugins\b/, // another plugin's instance
  /getLeavesOfType\(/, // Atlas' views
];

void test('reaches into Atlas stay in src/atlas/', () => {
  const found: string[] = [];
  for (const file of readdirSync(SRC, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file.startsWith('atlas/')) continue;
    readFileSync(join(SRC, file), 'utf8').split('\n').forEach((line, index) => {
      if (REACHES.some((reach) => reach.test(line))) found.push(`src/${file}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], 'move these into src/atlas/');
});

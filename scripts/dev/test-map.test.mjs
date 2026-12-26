// The test selection (../test-map.mjs): a change picks its tests, and nothing slips through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { selectTests } from '../test-map.mjs';

const all = readdirSync(new URL('./', import.meta.url)).filter((f) => f.endsWith('.test.mjs')).map((f) => f.slice(0, -'.test.mjs'.length));
const fast = all.filter((t) => t !== 'golden');

test('text and page changes stay small', () => {
  assert.deepEqual(selectTests(['src/locales/de.js', 'src/css/style.css', 'README.md'], all), ['i18n']);
  assert.deepEqual(selectTests(['docs/active-ragdoll.md'], all), []);
});

test('a test file picks itself, the golden run is never picked', () => {
  assert.deepEqual(selectTests(['scripts/dev/rope.test.mjs'], all), ['rope']);
  assert.deepEqual(selectTests(['scripts/dev/golden.json', 'scripts/dev/golden.test.mjs'], all), []);
});

test('an unknown source file or a changed test helper runs all but the golden run', () => {
  assert.deepEqual(selectTests(['src/js/new-thing.js'], all), fast);
  assert.deepEqual(selectTests(['scripts/dev/load-game.mjs'], all), fast);
});

test('every selected name is an existing test', () => {
  const sources = readdirSync(new URL('../../src/js/', import.meta.url), { recursive: true }).map((f) => 'src/js/' + f);
  for (const source of sources) for (const name of selectTests([source], all)) assert.ok(all.includes(name), source + ' → ' + name);
});

// Caution signs (signs.js): their texts exist, a signpost stands on the floor or on an obstacle, and a long message wraps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BR } from './load-game.mjs';

const level = BR.levels[0], floorY = level.h - BR.FLOOR;

test('every sign has its message in every language, and every sign placed is one there is', () => {
  for (const name of Object.keys(BR.signs.SIGNS)) for (const lang of ['en', 'de']) assert.ok(BR.locales[lang]['sign.' + name], lang + ' ' + name);
  for (const sign of level.signs) assert.ok(BR.signs.SIGNS[sign.name], sign.name);
});

test('every signpost stands on the floor or on an obstacle', () => {
  const shapes = BR.shapesOf(level);
  for (const sign of level.signs.filter((s) => s.post)) {
    const under = shapes.some((s) => BR.polygon.surfaceY(s, sign.x, sign.y - 0.01) === sign.y);
    assert.ok(sign.y === floorY || under, sign.name);
    assert.ok(!shapes.some((s) => BR.polygon.surfaceY(s, sign.x, sign.y - 0.5) < sign.y), sign.name + ' stands inside an obstacle');
  }
});

test('a long message wraps into lines that fit', () => {
  const measure = (s) => s.length;
  assert.deepEqual(BR.signs.wrap('WEAR SAFETY HELMET', 11, measure), ['WEAR SAFETY', 'HELMET']);
  assert.deepEqual(BR.signs.wrap('SCHUTZHELM TRAGEN', 6, measure), ['SCHUTZHELM', 'TRAGEN']);
});

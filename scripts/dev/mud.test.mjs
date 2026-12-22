// The mud surface is rounded, keeps prints and heals back to its rest shape; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/levels.js';
import '../../src/js/mud.js';
const BR = globalThis.BR, { SUB } = BR.PHYS;

const box = (x0, x1, y0, y1, mat) => Object.assign(BR.polygon.box({ x0, x1, y0, y1 }), { mat });
const area = (bed) => bed.height.reduce((a, v) => a + v * bed.width, 0);
const free = () => BR.mud.make([box(0, 4, 9.75, 10, 'mud')], []);
/** A ball of the size of a foot resting in the mud. */
const foot = (x, y) => ({ x: [x], y: [y] });
const run = (mud, seconds, body) => { for (let s = 0; s < seconds / SUB; s++) mud.step(body || { x: [], y: [] }); };

test('free ends are rounded, ends against a wall are flat', () => {
  const bed = free().beds[0];
  assert.ok(bed.rest[0] < bed.rest[5] && bed.rest[5] < bed.rest[20]);
  const hole = BR.mud.make([box(0, 3, 9, 10, 'mud')], [box(-2, 0, 9, 10, 'earth'), box(3, 5, 9, 10, 'earth')]).beds[0];
  assert.ok(Math.abs(hole.rest[0] - 1) < 0.02 && Math.abs(hole.rest[hole.n - 1] - 1) < 0.02);
});

test('something in the surface leaves a print with a swell beside it, then the mud flows back', () => {
  const mud = free(), bed = mud.beds[0], before = area(bed), i = Math.floor(2 / bed.width);
  run(mud, 0.5, foot(2, 9.9));
  assert.ok(bed.height[i] < bed.rest[i] - 0.05, 'print');
  const swell = Math.max(...bed.height.map((v, k) => v - bed.rest[k]));
  assert.ok(swell > 0.002 && swell < (bed.rest[i] - bed.height[i]) / 3, 'a small swell ' + swell);
  assert.ok(area(bed) < before - 0.01, 'pressed down more than pushed aside');
  run(mud, 1);
  assert.ok(bed.height[i] < bed.rest[i] - 0.02, 'still to be seen');
  run(mud, 30);
  for (let k = 0; k < bed.n; k++) assert.ok(Math.abs(bed.height[k] - bed.rest[k]) < 0.005);
  assert.ok(Math.abs(area(bed) - before) < 0.01);
});

test('the mud closes over what is deep inside, and nothing above it is touched', () => {
  const mud = BR.mud.make([box(0, 3, 9, 10, 'mud')], []), bed = mud.beds[0];
  run(mud, 0.5, { x: [1.5, 1.5], y: [9.7, 8] });
  assert.deepEqual([...bed.height], [...bed.rest]);
});

test('the same steps give the same surface', () => {
  const a = free(), b = free();
  for (const mud of [a, b]) run(mud, 1, foot(1.3, 9.85));
  assert.deepEqual([...a.beds[0].height], [...b.beds[0].height]);
});

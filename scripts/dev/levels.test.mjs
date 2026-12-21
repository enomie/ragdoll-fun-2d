// The test spots of the first level do what they are there for; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/levels.js';
import '../../src/js/skeleton.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, I, SOLE, N } = BR.PHYS, keys = BR.control.keys;
const level = BR.levels[0], shapes = BR.shapesOf(level), floorY = level.h - BR.FLOOR;

/** Start at a spot, hold the keys and watch: the states passed through, the highest and last hip position. */
function play(spot, held, seconds) {
  const at = level.spots[spot], d = new BR.Ragdoll(70, at.x, at.y - SOLE), t = BR.skel.makeTargets();
  const env = { polys: shapes, left: () => -level.w / 2, right: () => level.w / 2, floor: () => floorY, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: (x, y) => BR.groundUnder(shapes, floorY, x, y) };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  Object.assign(keys, held);
  const modes = new Set();
  let top = Infinity;
  for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); modes.add(BR.control.mode()); top = Math.min(top, d.y[I.HIPA]); }
  keys.left = keys.right = keys.run = false;
  return { d, modes, top, x: d.x[I.HIPA], y: d.y[I.HIPA] };
}

test('every spot is inside the level and free of obstacles', () => {
  for (const [name, at] of Object.entries(level.spots)) {
    assert.ok(Math.abs(at.x) < level.w / 2 && at.y <= floorY, name);
    const out = {};
    assert.equal(shapes.some((s) => BR.polygon.push(s, at.x, at.y - 0.5, 0.2, out)), false, name);
  }
});

test('the stairs can be walked up and down', () => {
  const r = play('stairs', { right: true }, 4);
  assert.deepEqual([...r.modes], ['stand']);
  assert.ok(r.top < floorY - 1.5 && r.x > 3, 'hips got to ' + r.top.toFixed(2) + ', x ' + r.x.toFixed(2));
});

test('the slope leads up and off its end', () => {
  const r = play('slope', { right: true }, 6);
  assert.ok(r.top < floorY - 3 && r.modes.has('air'), [...r.modes].join(' ') + ' ' + r.top.toFixed(2));
});

test('the post stops the walk', () => {
  const r = play('post', { left: true }, 2);
  assert.ok(r.x > -14.4, 'x ' + r.x.toFixed(2));
});

test('the ledge leads over the edge and the spike cannot be stood on', () => {
  assert.ok(play('ledge', { right: true }, 2).modes.has('air'));
  assert.ok(play('spike', {}, 3).modes.has('limp'));
});

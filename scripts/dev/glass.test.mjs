// Glass breaks on a hard fall and only then; the rope lets go of a broken pane; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/levels.js';
import '../../src/js/rope.js';
import '../../src/js/skeleton.js';
import '../../src/js/ledge.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, SOLE, N, I } = BR.PHYS, keys = BR.control.keys;
const PANE = { x0: -3, y0: 9, x1: 3, y1: 9.3, mat: 'glass' };

/** Standing at height y over (or on) a glass pane. */
function setup(y) {
  const solids = BR.shapesOf({ boxes: [PANE], polys: [] }), broken = [];
  const d = new BR.Ragdoll(70, 0, y - SOLE), t = BR.skel.makeTargets();
  const env = { polys: solids, left: () => -10, right: () => 10, floor: () => 15, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: (x, at) => BR.groundUnder(solids, 15, x, at), shatter: (pane) => { solids.splice(solids.indexOf(pane), 1); broken.push(pane); } };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  const run = (seconds, held) => { Object.assign(keys, held); for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } keys.left = keys.right = keys.run = false; };
  return { d, run, broken };
}

test('walking, running and jumping on glass do not break it', () => {
  const r = setup(9); r.run(0.5, {}); r.run(0.5, { right: true, run: true });
  BR.control.jump(); r.run(1.5, {}); BR.control.jump(); r.run(0.6, { left: true }); r.run(1.5, {});
  assert.equal(r.broken.length, 0);
});

test('a fall from high up breaks the pane and goes through it', () => {
  const r = setup(4); r.run(3, {});
  assert.equal(r.broken.length, 1);
  assert.ok(r.d.y[I.HIPA] > PANE.y1 + 1, 'hips at ' + r.d.y[I.HIPA].toFixed(2));
});

test('a rope lets go of the corners of a shape that is gone', () => {
  const pane = BR.polygon.box(PANE), rope = BR.makeRope(0, 5, 8, 1000, 70, I.HNA);
  rope.px[1] = PANE.x1; rope.py[1] = PANE.y0; rope.n = 2; rope.ax = PANE.x1; rope.ay = PANE.y0; rope.pre = Math.hypot(3, 4);
  BR.rope.drop(rope, pane);
  assert.deepEqual([rope.n, rope.ax, rope.ay, rope.pre], [1, 0, 5, 0]);
});

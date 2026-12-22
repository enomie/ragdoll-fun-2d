// The arm on a rope: it reaches up to the anchor and does not fold while the rope is taut; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/physics.js';
import '../../src/js/rope.js';
import '../../src/js/skeleton.js';
import '../../src/js/ledge.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, I, SOLE, N, G } = BR.PHYS;
const MASS = 70, FLOOR = 15, ELASTIC = 4 * MASS * G, NORMAL = 400 * MASS * G;
const FOLDED = 0.35; // m from hand to shoulder under which the arm counts as folded

/** Stand, hang a rope from high above on the hand, walk for two seconds, wait. */
function walkAway(K, anchorX, height, key) {
  const d = new BR.Ragdoll(MASS, 0, FLOOR - SOLE), t = BR.skel.makeTargets();
  const env = { ropes: [], left: () => -20, right: () => 20, floor: () => FLOOR, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: () => FLOOR };
  const step = () => { BR.control.update(d, env, SUB); d.step(SUB, env); BR.reelIn(env.ropes, d, MASS, SUB, false); };
  const run = (seconds, each) => { for (let s = 0; s < seconds / SUB; s++) { step(); if (each) each(); } };
  BR.control.keys.left = BR.control.keys.right = false;
  BR.control.reset(d, env);
  run(0.3);
  const rope = BR.makeRope(anchorX, FLOOR - height, Math.hypot(anchorX - d.x[I.HNA], FLOOR - height - d.y[I.HNA]), K, MASS, I.HNA);
  env.ropes.push(rope);
  BR.control.keys[key] = true;
  run(2);
  BR.control.keys[key] = false;
  let folded = 0, longest = 0;
  run(6, () => {
    const taut = Math.hypot(d.x[I.HNA] - rope.ax, d.y[I.HNA] - rope.ay) > rope.L - 0.01;
    folded = taut && Math.hypot(d.x[I.HNA] - d.x[I.SHA], d.y[I.HNA] - d.y[I.SHA]) < FOLDED ? folded + SUB : 0;
    longest = Math.max(longest, folded);
  });
  return longest;
}

test('the arm on a rope does not stay folded after walking away from the anchor', () => {
  for (const [name, K, anchorX, height, key] of [['elastic', ELASTIC, -0.5, 6, 'right'], ['elastic', ELASTIC, 0.5, 6, 'left'], ['normal', NORMAL, 0.5, 6, 'left'], ['normal', NORMAL, -0.5, 3, 'left'], ['normal', NORMAL, -0.5, 6, 'right']]) {
    const longest = walkAway(K, anchorX, height, key);
    assert.ok(longest < 1.5, `${name} rope at ${anchorX}, ${height}, walking ${key}: folded for ${longest.toFixed(1)} s`);
  }
});

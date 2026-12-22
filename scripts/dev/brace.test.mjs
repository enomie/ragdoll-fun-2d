// Bracing against a rope: it stands and gets up while its feet can hold against the pull, judged by the direction; run with npm test.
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
const MASS = 70, K = 4 * MASS * G, FLOOR = 15, FAR = 30; // FAR: m to the anchor, so the pull hardly changes with the pose

/** A standing ragdoll (facing right) on a floor of the given grip. */
function scene(grip = 1) {
  const d = new BR.Ragdoll(MASS, 0, FLOOR - SOLE), t = BR.skel.makeTargets();
  const env = { ropes: [], left: () => -40, right: () => 40, floor: () => FLOOR, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: () => FLOOR,
    surfaceAt: () => ({ id: 'concrete', grip }) };
  const seen = { falls: 0 };
  const run = (seconds) => {
    for (let s = 0; s < seconds / SUB; s++) {
      const before = BR.control.mode();
      BR.control.update(d, env, SUB); d.step(SUB, env);
      if (before !== 'limp' && BR.control.mode() === 'limp') seen.falls++;
    }
  };
  /** Elastic rope on a hand pulling with about `share` of the body weight, `deg` above the floor, towards side (-1 left, 1 right). */
  const pull = (side, deg, share, hand = I.HNA) => {
    const a = deg * Math.PI / 180, x = d.x[hand] + side * FAR * Math.cos(a), y = d.y[hand] - FAR * Math.sin(a);
    env.ropes.push(BR.makeRope(x, y, FAR / (1 + share / 4), K, MASS, hand));
  };
  BR.control.keys.left = BR.control.keys.right = false;
  BR.control.reset(d, env);
  run(0.3);
  const hipX = () => (d.x[I.HIPA] + d.x[I.HIPB]) / 2, lean = () => (d.x[I.SHA] + d.x[I.SHB]) / 2 - hipX();
  return { d, env, run, pull, seen, hipX, lean };
}

test('stands against a flat rope and leans away from the anchor', () => {
  for (const side of [-1, 1]) {
    const s = scene();
    s.pull(side, 20, 0.7); s.run(5);
    assert.equal(BR.control.mode(), 'stand');
    assert.equal(s.seen.falls, 0);
    assert.ok(s.lean() * side < -0.08, 'leans away: ' + s.lean().toFixed(2));
    const feet = (s.d.x[I.ANKA] + s.d.x[I.ANKB]) / 2;
    assert.ok((feet - s.hipX()) * side > 0.05, 'the feet are towards the anchor: ' + (feet - s.hipX()).toFixed(2));
  }
});

test('a rope too strong for the feet, or lifting, throws one over', () => {
  for (const [deg, share, grip] of [[10, 1.8, 1], [85, 1.2, 1], [20, 0.7, 0.07]]) {
    const s = scene(grip);
    s.pull(-1, deg, share); s.run(0.6);
    assert.ok(s.seen.falls >= 1, `${share} at ${deg} deg, grip ${grip}`);
  }
});

test('two ropes against each other cancel: no lean', () => {
  const s = scene();
  s.pull(-1, 20, 0.7, I.HNA); s.pull(1, 20, 0.7, I.HNB); s.run(4);
  assert.equal(BR.control.mode(), 'stand');
  assert.ok(Math.abs(s.lean()) < 0.12, 'upright: ' + s.lean().toFixed(2));
});

test('lying on a taut rope it gets up once and stays up', () => {
  for (const [deg, share] of [[10, 0.9], [45, 0.6], [70, 0.6]]) {
    const s = scene();
    BR.control.knock(); s.run(3);
    s.pull(-1, deg, share); s.seen.falls = 0; s.run(9);
    assert.equal(BR.control.mode(), 'stand', `${share} at ${deg} deg`);
    assert.equal(s.seen.falls, 0, `${share} at ${deg} deg`);
  }
});

test('walking away from the anchor is slower than without a rope', () => {
  const way = (share) => {
    const s = scene();
    if (share) s.pull(-1, 20, share);
    s.run(1);
    const from = s.hipX();
    BR.control.keys.right = true; s.run(1.5); BR.control.keys.right = false;
    return s.hipX() - from;
  };
  const free = way(0), held = way(0.7);
  assert.ok(held > 0.3 && held < free * 0.8, `${held.toFixed(2)} of ${free.toFixed(2)} m`);
});

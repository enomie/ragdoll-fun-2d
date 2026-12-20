// Physics must stay deterministic and the rope must hold: run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/js/palette.js';
import '../../src/js/util.js';
import '../../src/js/physics.js';
const BR = globalThis.BR, { SUB, G } = BR.PHYS;

function run(seconds) {
  const m = 70, rope = BR.makeRope(0, 1, 7, 4 * m * G, m);
  const d = new BR.Ragdoll(m, 0, 4);
  d.pose({ rot: Math.PI, arms: [[0.4, 0.5], [-0.4, -0.5]], legs: [[0.05, 0], [-0.05, 0]] }, 1);
  const env = { rope, left: () => -4, right: () => 4, floor: () => 15, events: [], aero: 0 };
  for (let t = 0; t < seconds; t += SUB) { env.events.length = 0; d.step(SUB, env); }
  return d;
}

test('same setup gives the same result', () => {
  assert.deepEqual(Array.from(run(3).y), Array.from(run(3).y));
});

test('the rope catches the body above the floor', () => {
  const d = run(10);
  for (let i = 0; i < d.y.length; i++) assert.ok(d.y[i] < 15 && isFinite(d.y[i]));
});

test('a normal rope barely stretches, an elastic rope stretches a lot', () => {
  const m = 70, peak = (K) => {
    const rope = BR.makeRope(0, 1, 6, K, m);
    const d = new BR.Ragdoll(m, 3, 5);
    const env = { rope, left: () => -20, right: () => 20, floor: () => 40, events: [], aero: 0 };
    let max = 0;
    for (let t = 0; t < 6; t += SUB) { env.events.length = 0; d.step(SUB, env); if (d.stretch > max) max = d.stretch; }
    return max / 6;
  };
  const normal = peak(400 * m * G), elastic = peak(4 * m * G);
  assert.ok(normal < 0.1, 'normal stretch ' + normal);
  assert.ok(elastic > 3 * normal, 'elastic ' + elastic);
});

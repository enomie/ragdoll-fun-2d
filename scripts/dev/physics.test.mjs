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

test('a slack second rope winds in while the first one carries the body', () => {
  const m = 70, d = new BR.Ragdoll(m, 0, 6), I = BR.PHYS.I;
  const ropes = [BR.makeRope(-2, 0, 3, 4 * m * G, m, I.HNA), BR.makeRope(2, 0, 9, 4 * m * G, m, I.HNB)];
  ropes[0].on = ropes[1].on = true;
  const env = { ropes, left: () => -20, right: () => 20, floor: () => 40, events: [], aero: 0 };
  for (let t = 0; t < 8; t += SUB) { env.events.length = 0; BR.reelIn(ropes, d, m, SUB); d.step(SUB, env); }
  const dist = Math.hypot(d.x[I.HNB] - 2, d.y[I.HNB]);
  assert.ok(ropes[1].L < 9 && ropes[1].L - dist < 0.6, 'second rope length ' + ropes[1].L + ' distance ' + dist);
});

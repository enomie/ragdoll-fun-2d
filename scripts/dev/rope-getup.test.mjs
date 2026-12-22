// Lying on the floor with an elastic rope that pulls a part of the body weight, the ragdoll gets up and stays up; run with npm test.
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
const MASS = 70, K = 4 * MASS * G, FLOOR = 15;

test('gets up with a stretched elastic rope on the hand and stays up', () => {
  for (const extra of [0.4, 0.8]) { // m the rope is shorter than the distance to its anchor
    const d = new BR.Ragdoll(MASS, 0, FLOOR - SOLE), t = BR.skel.makeTargets(), rope = BR.makeRope(0.6, FLOOR - 10, 1, K, MASS, I.HNA);
    const env = { ropes: [rope], left: () => -20, right: () => 20, floor: () => FLOOR, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: () => FLOOR };
    const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } };
    BR.control.reset(d, env);
    rope.on = false; BR.control.setHold(true); run(SUB); d.kick(2, -2); BR.control.setHold(false); run(0.6); // knocked over
    rope.L = Math.hypot(d.x[I.HNA] - rope.ax, d.y[I.HNA] - rope.ay) - extra; rope.k = K / rope.L; rope.c = 0.1 * Math.sqrt(rope.k * MASS); rope.on = true;
    run(0.5);
    assert.ok(d.stretch > 0.15, 'the rope pulls while it lies: ' + d.stretch.toFixed(2));
    run(8);
    assert.equal(BR.control.mode(), 'stand', 'shortened by ' + extra);
  }
});

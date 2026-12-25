// Crouching with Arrow Down, the low passage of the test ground, and standing while a rope is in the hand; run with npm test.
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
const BR = globalThis.BR, { SUB, I, SOLE, N, G } = BR.PHYS, keys = BR.control.keys;
const MASS = 70, FLOOR = 15;

/** A ragdoll standing at x = 0 on the floor, with a slab whose underside is `under` m above it from x = 1 to 4. */
function scene(under) {
  const d = new BR.Ragdoll(MASS, 0, FLOOR - SOLE), t = BR.skel.makeTargets();
  const polys = under ? [BR.polygon.box({ x0: 1, y0: FLOOR - under - 0.5, x1: 4, y1: FLOOR - under })] : [];
  const env = { polys, ropes: [], left: () => -20, right: () => 20, floor: () => FLOOR, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: () => FLOOR };
  const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } };
  keys.left = keys.right = keys.run = keys.up = keys.down = false;
  BR.control.reset(d, env); run(0.3);
  return { d, env, run, height: () => FLOOR - d.y[I.HEAD], x: () => (d.x[I.HIPA] + d.x[I.HIPB]) / 2 };
}

test('Arrow Down crouches, letting go stands up again', () => {
  const s = scene();
  const tall = s.height();
  keys.down = true; s.run(1);
  assert.ok(BR.control.crouching() && s.height() < tall - 0.4, s.height().toFixed(2));
  keys.down = false; s.run(1);
  assert.ok(Math.abs(s.height() - tall) < 0.08 && BR.control.mode() === 'stand');
});

test('the low passage stops an upright walk and lets a crouched one through', () => {
  const up = scene(1.5);
  keys.right = true; up.run(2);
  assert.ok(up.x() < 1.1 && BR.control.mode() === 'stand', 'x ' + up.x().toFixed(2));
  const low = scene(1.5);
  keys.down = keys.right = true; low.run(6);
  assert.ok(low.x() > 4.5 && BR.control.mode() === 'stand', 'x ' + low.x().toFixed(2) + ' ' + BR.control.mode());
});

test('under the slab one stays crouched until there is room', () => {
  const s = scene(1.5);
  keys.down = keys.right = true; s.run(2.2);
  keys.down = keys.right = false; s.run(1);
  assert.ok(s.x() > 1.2 && s.x() < 3.8 && BR.control.crouching() && s.height() < 1.4, s.x().toFixed(2) + ' ' + s.height().toFixed(2));
  keys.right = true; s.run(4); keys.right = false; s.run(0.5);
  assert.ok(!BR.control.crouching() && s.height() > 1.6);
});

/** Hang the right hand on a rope from straight above, `hand` m above the floor at rest, and let go of everything. */
function onRope(s, hand, elastic) {
  const top = FLOOR - 8, L = FLOOR - hand - top, k = elastic ? 4 * MASS * G / L : 40 * MASS * G / L;
  s.env.ropes.push(BR.makeRope(s.d.x[I.HNA], top, L, k, MASS, I.HNA));
}

test('a rope in reach of a standing figure: dangling with the feet down, it stands', () => {
  for (const hand of [1.2, 1.9]) {
    const s = scene();
    onRope(s, hand);
    BR.control.knock(); s.run(3);
    assert.equal(BR.control.mode(), 'stand', 'hand at ' + hand);
  }
});

test('a rope out of reach keeps one hanging; let down with Arrow Down, one stands and then crouches', () => {
  const s = scene();
  onRope(s, 2.7);
  s.env.ropes[0].full += 2; // rope left to let out
  BR.control.knock(); s.run(3);
  assert.notEqual(BR.control.mode(), 'stand');
  keys.down = true; s.run(3); keys.down = false;
  assert.equal(BR.control.mode(), 'stand');
  keys.down = true; s.run(1);
  assert.ok(BR.control.crouching(), BR.control.mode());
});

test('crouching on a rope that ends above gives rope instead of pulling one off the feet', () => {
  const s = scene();
  onRope(s, 1.9);
  s.run(0.5); keys.down = true; s.run(2);
  assert.ok(BR.control.crouching(), BR.control.mode());
});

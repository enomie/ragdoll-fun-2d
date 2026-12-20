// The ragdoll stands on a platform, walks, turns and jumps (keyboard control); run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs'; // control.js registers key listeners on the global object
import '../../src/js/palette.js';
import '../../src/js/util.js';
import '../../src/js/physics.js';
import '../../src/js/skeleton.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, I } = BR.PHYS, keys = BR.control.keys;

const BOX = { x0: -19.5, y0: 5, x1: -5, y1: 5.6 };
function setup(startX = -15) {
  const d = new BR.Ragdoll(70, startX, 5 - BR.PHYS.RADIUS[I.FTA]);
  const t = BR.skel.makeTargets();
  const env = {
    rope: { on: false }, boxes: [BOX], left: () => -20, right: () => 20, floor: () => 15.4, events: [], aero: 0,
    stand: false, walkV: 0, legMin: [1, 1], tx: t.tx, ty: t.ty, mus: new Float64Array(BR.PHYS.N),
    groundAt: (x, y) => (x >= BOX.x0 && x <= BOX.x1 && BOX.y0 >= y - 0.4 ? BOX.y0 : 15.4),
  };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } };
  return { d, env, run };
}

test('stands upright on the platform', () => {
  const { d, run } = setup(); run(2);
  assert.equal(BR.control.mode(), 'stand');
  assert.ok(Math.abs(d.com().x + 15) < 0.1 && d.y[I.HEAD] < d.y[I.HIPA] - 0.6);
});

test('walks right, turns around and walks left', () => {
  const { d, run } = setup(); run(0.5);
  keys.right = true; run(1); const right = d.com().x;
  assert.ok(right > -14 && d.face === 1);
  keys.right = false; keys.left = true; run(1.5);
  assert.ok(d.com().x < right - 1 && d.face === -1 && BR.control.mode() === 'stand');
});

test('running is faster than walking', () => {
  const a = setup(); keys.right = true; a.run(1); const walk = a.d.com().x + 15;
  const b = setup(); keys.right = true; keys.run = true; b.run(1); const runDist = b.d.com().x + 15;
  assert.ok(runDist > walk * 1.5);
});

test('jumps straight up and forward, and lands on its feet', () => {
  const up = setup(); up.run(0.5); const h0 = up.d.y[I.HIPA]; BR.control.jump(); let peak = h0;
  for (let s = 0; s < 2.5 / SUB; s++) { BR.control.update(up.d, up.env, SUB); up.d.step(SUB, up.env); peak = Math.min(peak, up.d.y[I.HIPA]); }
  assert.ok(h0 - peak > 0.8 && BR.control.mode() === 'stand' && Math.abs(up.d.com().x + 15) < 0.6);
  const fw = setup(); fw.run(0.5); keys.right = true; BR.control.jump(); fw.run(0.6);
  assert.equal(BR.control.mode(), 'air'); assert.ok(fw.d.com().x > -14.5);
});

test('thrown by the pointer it goes limp, lies still, then gets up and stands again', () => {
  const { d, env, run } = setup(); run(0.5);
  BR.control.setHold(true); run(0.02); d.kick(2, -11); BR.control.setHold(false); // the pointer lets go mid-air
  run(0.1); assert.equal(BR.control.mode(), 'limp');
  const seen = new Set();
  for (let s = 0; s < 9 / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); seen.add(BR.control.mode()); }
  assert.ok(seen.has('getup') && BR.control.mode() === 'stand');
  assert.ok(d.y[I.HEAD] < d.y[I.HIPA] - 0.6);
});

test('walking off a platform edge ends in the air, a long fall is limp', () => {
  const { d, run } = setup(-6); keys.right = true; run(1.5);
  assert.ok(BR.control.mode() === 'air' || BR.control.mode() === 'limp');
});

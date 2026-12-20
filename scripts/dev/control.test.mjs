// The ragdoll stands on a platform, walks, turns and jumps (keyboard control); run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs'; // control.js registers key listeners on the global object
import '../../src/js/palette.js';
import '../../src/js/util.js';
import '../../src/js/physics.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, I } = BR.PHYS, keys = BR.control.keys;

function setup() {
  const d = new BR.Ragdoll(70, -15, 5 - BR.PHYS.RADIUS[I.FTA]);
  const env = {
    rope: { on: false }, boxes: [{ x0: -19.5, y0: 5, x1: -5, y1: 5.6 }], left: () => -20, right: () => 20, floor: () => 15.4, events: [], aero: 0,
    upright: 0, stand: false, walkV: 0, legMin: [1, 1], legLift: [0, 0], legPush: [0, 0],
  };
  keys.left = keys.right = keys.run = false;
  const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } };
  return { d, env, run };
}

test('stands upright on the platform', () => {
  const { d, run } = setup(); run(2);
  assert.ok(d.onGround);
  assert.ok(Math.abs(d.com().x + 15) < 0.1 && d.y[I.HEAD] < d.y[I.HIPA] - 0.6);
});

test('walks right, turns around and walks left', () => {
  const { d, run } = setup(); run(0.5);
  keys.right = true; run(1); const right = d.com().x;
  assert.ok(right > -14 && d.face === 1);
  keys.right = false; keys.left = true; run(1.5);
  assert.ok(d.com().x < right - 1 && d.face === -1 && d.onGround);
});

test('running is faster than walking', () => {
  const a = setup(); keys.right = true; a.run(1); const walk = a.d.com().x + 15;
  const b = setup(); keys.right = true; keys.run = true; b.run(1); const runDist = b.d.com().x + 15;
  assert.ok(runDist > walk * 1.5);
});

test('jumps straight up and forward, and lands on its feet', () => {
  const up = setup(); up.run(0.5); const y0 = up.d.y[I.FTA]; BR.control.jump(); let peak = y0;
  for (let s = 0; s < 2 / SUB; s++) { BR.control.update(up.d, up.env, SUB); up.d.step(SUB, up.env); peak = Math.min(peak, up.d.y[I.FTA]); }
  assert.ok(y0 - peak > 1 && up.d.onGround && Math.abs(up.d.com().x + 15) < 0.3);
  const fw = setup(); fw.run(0.5); keys.right = true; BR.control.jump(); fw.run(0.6);
  assert.ok(!fw.d.onGround && fw.d.com().x > -13.5);
});

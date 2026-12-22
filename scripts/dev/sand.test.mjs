// Sand slides to its angle of repose, loses nothing while pouring, carries and buries the ragdoll; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/levels.js';
import '../../src/js/skeleton.js';
import '../../src/js/ledge.js';
import '../../src/js/control.js';
import '../../src/js/sound-bank.js';
import '../../src/js/sand.js';
const BR = globalThis.BR, { SUB, SOLE, N, I, G } = BR.PHYS, keys = BR.control.keys;
const area = (sand) => sand.beds.reduce((sum, b) => sum + b.height.reduce((a, v) => a + v * BR.sand.CELL, 0), 0);

test('a tower of sand slides into a heap and keeps its volume', () => {
  const sand = BR.sand.make({ sand: [{ x0: 0, x1: 6, y: 10, heap: [[2.8, 2], [3.2, 2]] }] }), before = area(sand);
  for (let s = 0; s < 3 / SUB; s++) sand.step(SUB, G);
  const h = sand.beds[0].height;
  assert.ok(Math.abs(area(sand) - before) < 1e-9);
  for (let i = 1; i < h.length; i++) assert.ok(Math.abs(h[i] - h[i - 1]) < 0.65 * BR.sand.CELL + 0.01);
});

test('a hopper empties into its bed and no sand is lost', () => {
  const sand = BR.sand.make({ sand: [{ x0: 0, x1: 6, y: 10 }], hoppers: [{ x: 3, y: 5, bed: 0, amount: 2 }] });
  assert.ok(!sand.toggle(0, 0) && sand.toggle(3, 5.1));
  for (let s = 0; s < 6 / SUB; s++) sand.step(SUB, G);
  assert.equal(sand.flying(), 0);
  assert.ok(Math.abs(area(sand) - 2) < 0.02, 'area ' + area(sand));
});

/** The ragdoll on or in a bed of sand, wired as in game.js. */
function setup(depth, feet) {
  const sand = BR.sand.make({ sand: [{ x0: -5, x1: 5, y: 10, heap: [[-5, depth], [5, depth]] }] });
  const d = new BR.Ragdoll(70, 0, feet - SOLE), t = BR.skel.makeTargets();
  const env = {
    sand, polys: [], left: () => -5, right: () => 5, floor: () => 10, tx: t.tx, ty: t.ty, mus: new Float64Array(N), ropes: [],
    groundAt: (x, y) => { const s = sand.surface(x, y - 0.4) + sand.SINK; return s < 10 && s >= y - 0.4 ? s : 10; },
    wadeAt: () => ({ depth: 0, speed: 1, jump: 1 }), wet: (doll) => doll.y.some((v, i) => v > sand.surface(doll.x[i], v) + sand.SINK),
  };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); sand.step(SUB, G, d); } };
  return { d, sand, run, env };
}

test('stands in sand with the feet sunk a little, and jumps out of the print', () => {
  const r = setup(1, 9.1); r.run(1);
  assert.equal(BR.control.mode(), 'stand');
  const ankle = r.d.y[I.ANKA]; assert.ok(ankle > 8.9 && ankle < 9.15, 'ankle ' + ankle.toFixed(2));
  const hips = r.d.y[I.HIPA]; BR.control.jump(); let top = hips;
  for (let i = 0; i < 40; i++) { r.run(0.02); top = Math.min(top, r.d.y[I.HIPA]); }
  assert.ok(hips - top > 0.3, 'jumped ' + (hips - top).toFixed(2));
});

test('a fall into sand is soft, and a body in it stays where it stopped', () => {
  const r = setup(1.5, 5); r.run(3);
  assert.ok(r.d.y[I.HIPA] < 10 - 0.6, 'hips ' + r.d.y[I.HIPA].toFixed(2));
});

test('sand heaped over the hips buries: no getting up', () => {
  const r = setup(0.2, 9.9); r.run(0.5);
  r.sand.beds[0].height.fill(2); r.run(3);
  assert.equal(BR.control.mode(), 'limp');
  assert.ok(BR.control.stuck());
});

test('a rope pulls a buried body out of the sand', () => {
  const r = setup(0.2, 9.9); r.run(0.5);
  r.sand.beds[0].height.fill(2); r.run(2);
  const d = r.d, hx = d.x[I.HNA], hy = d.y[I.HNA], rope = BR.makeRope(hx + 1, hy - 8, Math.hypot(1, 8), 400 * 70 * G, 70, I.HNA);
  r.env.ropes.push(rope);
  for (let s = 0; s < 8 / SUB; s++) { BR.reelIn(r.env.ropes, d, 70, SUB, BR.control.stuck()); BR.control.update(d, r.env, SUB); d.step(SUB, r.env); }
  assert.ok(d.y[I.HIPA] < 10 - 2, 'hips ' + d.y[I.HIPA].toFixed(2));
});

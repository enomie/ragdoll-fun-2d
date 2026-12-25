// The mounts hold the level's obstacles and take rope anchors; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/sand.js';
import '../../src/js/levels.js';
import '../../src/js/mounts.js';
const BR = globalThis.BR;
const level = BR.levels[0], floorY = level.h - BR.FLOOR, left = -level.w / 2;
const shapes = BR.solidsOf(BR.shapesOf(level).concat(BR.sand.hopperShapes(level)));
const touch = (a, b) => a.x0 <= b.x1 + 0.01 && b.x0 <= a.x1 + 0.01 && a.y0 <= b.y1 + 0.01 && b.y0 <= a.y1 + 0.01;
const anchor = (x, height) => BR.mounts.anchor(level, floorY, left + x, floorY - height);

test('nothing floats: every obstacle and mount leads down to the floor, a house, a wall or the plate', () => {
  const houses = level.facades.map((f) => ({ x0: f.x0, x1: f.x1, y0: floorY - f.storeys * BR.STOREY, y1: floorY }));
  const rest = shapes.concat(level.mounts);
  const held = rest.filter((s) => s.y1 >= floorY - 0.01 || s.y0 <= BR.CEILING + 0.01 || houses.some((h) => touch(s, h)));
  for (let i = 0; i < held.length; i++) for (const s of rest) if (!held.includes(s) && touch(s, held[i])) held.push(s);
  assert.deepEqual(rest.filter((s) => !held.includes(s)).map((s) => 'x ' + (s.x0 - left) + ' height ' + (floorY - s.y1)), []);
});

test('the mounts are built on the grid, cables aside', () => {
  const off = (v) => Math.abs(v / BR.GRID - Math.round(v / BR.GRID)) > 1e-6;
  for (const m of level.mounts) if (m.kind !== 'tie') for (const v of [m.x0 - left, m.x1 - left, floorY - m.y0, floorY - m.y1]) assert.ok(!off(v), m.kind + ' at ' + (m.x0 - left));
});

test('a rope holds on the drawn pieces of the layer, just where one clicks, and nowhere else', () => {
  const at = anchor(20.13, 8.1); // the lower chord of a jib
  assert.ok(at && Math.abs(at.x - left - 20.13) < 1e-9 && Math.abs(floorY - at.y - 8.1) < 1e-9);
  assert.ok(anchor(451.3, 10.2), 'a house front');
  for (const [x, height, what] of [[20, 4, 'open air'], [361, 11.5, 'an obstacle'], [100, 200, 'above the plate'], [20, 0, 'the floor']]) assert.equal(anchor(x, height), null, what);
  assert.equal(anchor(5.5, 3.25), null, 'the gap inside a mast');
});

const DT = 1 / 480;
const run = (seconds, ropes) => { for (let t = 0; t < seconds; t += DT) BR.mounts.step(level.hangs, ropes, DT); };

test('every load hangs under a jib, clear of the floor, and gets a push at the start that dies down', () => {
  assert.ok(level.hangs.length > 8 && new Set(level.hangs.map((h) => h.load)).size === Object.keys(BR.mounts.LOADS).length);
  for (const h of level.hangs) {
    assert.ok(level.mounts.some((m) => m.kind === 'lattice' && h.x > m.x0 && h.x < m.x1 && Math.abs(m.y1 - h.y) < 1e-9), 'no jib at x ' + (h.x - left));
    assert.ok(h.y + h.drop + BR.mounts.PIVOT + BR.mounts.LOADS[h.load].h < floorY - 0.5, 'on the floor at x ' + (h.x - left));
  }
  BR.mounts.reset(level.hangs, DT);
  run(0.7);
  const first = level.hangs.map((h) => BR.mounts.swing(h));
  assert.ok(first.every((a) => a !== 0 && Math.abs(a) < 0.2));
  BR.mounts.reset(level.hangs, DT);
  run(0.7);
  assert.deepEqual(level.hangs.map((h) => BR.mounts.swing(h)), first, 'the same in every run');
  run(90);
  for (const h of level.hangs) assert.ok(Math.abs(BR.mounts.swing(h)) < 2e-3 && Math.abs(BR.mounts.turn(h)) < 5e-3, 'still swinging');
});

test('a pull moves a light hang further than a heavy one', () => {
  const lean = (load) => {
    const h = level.hangs.find((o) => o.load === load);
    BR.mounts.reset(level.hangs, 0);
    run(30, [{ on: true, hang: h, onLoad: false, u: 0, v: h.drop, fx: 700, fy: 0 }]);
    return -BR.mounts.swing(h);
  };
  assert.ok(lean('hook') > 0.4, 'the hook gives way');
  assert.ok(lean('bucket') > 0 && lean('bucket') < 0.1, 'a full bucket hardly does');
});

test('a rope holds on a load and on a hook and moves with them', () => {
  for (const h of level.hangs) {
    BR.mounts.reset(level.hangs, DT);
    run(1);
    const l = BR.mounts.LOADS[h.load], bare = h.load === 'hook';
    const p = bare ? BR.mounts.place(h, 0, h.drop + 0.1) : BR.mounts.place(h, 0, l.h - 0.05, true), x = p.x, y = p.y;
    const on = BR.mounts.anchor(level, floorY, x, y);
    assert.ok(on && on.hang === h, h.load + ' at ' + (h.x - left));
    const rope = BR.makeRope(x, y, 3, 1000, 70);
    Object.assign(rope, { hang: on.hang, u: on.u, v: on.v, onLoad: on.onLoad });
    BR.mounts.follow(rope);
    assert.ok(Math.hypot(rope.ax - x, rope.ay - y) < 1e-9);
    run(1);
    BR.mounts.follow(rope);
    assert.ok(Math.hypot(rope.ax - x, rope.ay - y) > 1e-3 && rope.px[0] === rope.ax);
  }
});

test('a load and the body push each other by their weights and keep the momentum', () => {
  const h = level.hangs.find((o) => o.load === 'pipes');
  BR.mounts.reset(level.hangs, 0);
  const s = h.state, d = new BR.Ragdoll(75, s.x0 - 0.65, s.y0 + 1.6);
  d.kick(3, 0); // flying at the pipes from the left
  const momentum = () => d.m.reduce((sum, m, i) => sum + m * (d.x[i] - d.ox[i]), 0) + s.m0 * (s.x0 - s.px0) + s.m1 * (s.x1 - s.px1);
  const before = momentum();
  assert.equal(BR.mounts.collide(level.hangs, d, [], DT, false), 0);
  assert.ok(s.x1 > s.px1, 'the pipes are pushed on');
  assert.ok(Math.abs(momentum() - before) < 1e-6 * Math.abs(before));
});

test('a crate, a beam and a toilet can be stood on: their obstacle moves with them and gives way to weight', () => {
  const decks = BR.mounts.decks(level.hangs);
  assert.ok(decks.length > 1 && decks.every((o) => ['crate', 'beam', 'toilet'].includes(o.hang.load) && BR.materials[o.mat]));
  const o = decks[0], h = o.hang;
  BR.mounts.reset(level.hangs, DT);
  const x = o.x[0];
  run(1);
  assert.notEqual(o.x[0], x, 'it swings along');
  assert.ok(BR.mounts.deckAt(level.hangs, o.x[0] + 0.1, o.y[0]) === h);
  BR.mounts.reset(level.hangs, 0);
  const y = o.y[0];
  for (let t = 0; t < 1; t += DT) { BR.mounts.load({ x: [], mass: 75 }, h, level.hangs, DT); BR.mounts.step(level.hangs, [], DT); }
  assert.ok(o.y[0] >= y - 1e-6, 'a rider never lifts it');
});

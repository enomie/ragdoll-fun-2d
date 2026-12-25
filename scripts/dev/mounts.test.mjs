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
import '../../src/js/skeleton.js';
import '../../src/js/ledge.js';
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

test('the weights of the cranes are obstacles of concrete, the only mounts that are', () => {
  const weights = BR.mounts.weights(level.mounts), drawn = level.mounts.filter((m) => m.kind === 'weight');
  assert.ok(drawn.length > 0 && weights.length === drawn.length);
  weights.forEach((w, i) => {
    assert.deepEqual([w.x0, w.y0, w.x1, w.y1, w.mat], [drawn[i].x0, drawn[i].y0, drawn[i].x1, drawn[i].y1, 'concrete']);
    assert.ok(w.friction > 0 && BR.polygon.push(w, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0, {}));
  });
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
  assert.ok(level.hangs.length > 8 && new Set(level.hangs.map((h) => h.load)).size === Object.keys(BR.mounts.LOADS).length - 1, 'every load but the bare hook');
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

test('every crane is driven and has something on its hook, hanging clear of obstacles and floor', () => {
  assert.equal(level.hangs.length, level.mounts.filter((m) => m.kind === 'foot').length);
  BR.mounts.reset(level.hangs, 0);
  for (const h of level.hangs) {
    const l = BR.mounts.LOADS[h.load];
    assert.ok(h.box && h.load !== 'hook', 'at x ' + (h.x - left));
    assert.ok(h.x > h.jib[0] && h.x < h.jib[1], 'off its jib at x ' + (h.x - left));
    for (let u = -l.w; u <= l.w; u += l.w / 8) for (let v = l.top; v <= l.h; v += 0.125) {
      const p = BR.mounts.place(h, u, v, true), x = p.x, y = p.y;
      assert.ok(y < floorY && !shapes.some((s) => BR.polygon.push(s, x, y, 0.1, {})), h.load + ' in an obstacle at x ' + (h.x - left));
    }
  }
});

test('a pull moves a light hang further than a heavy one', () => {
  const lean = (load) => {
    const h = level.hangs.find((o) => o.load === load);
    BR.mounts.reset(level.hangs, 0);
    run(30, [{ on: true, hang: h, onLoad: false, u: 0, v: h.drop, fx: 700, fy: 0 }]);
    return -BR.mounts.swing(h);
  };
  assert.ok(lean('toilet') > 2 * lean('bucket'), 'a light load gives way');
  assert.ok(lean('bucket') > 0 && lean('bucket') < 0.1, 'a full bucket hardly does');
});

test('a rope holds on a load and on a hook and moves with them', () => {
  for (const h of level.hangs) {
    BR.mounts.reset(level.hangs, DT);
    run(1);
    const l = BR.mounts.LOADS[h.load], bare = h.load === 'hook';
    const p = bare ? BR.mounts.place(h, 0, h.drop + 0.1) : BR.mounts.place(h, 0, (l.points ? l.points.reduce((sum, q) => sum + q[1], 0) / l.points.length : l.h - 0.05), true), x = p.x, y = p.y;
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
  assert.ok(decks.length > 1 && decks.every((o) => ['crate', 'beam', 'toilet', 'container', 'pallet', 'platform', 'slab', 'drum'].includes(o.hang.load) && BR.materials[o.mat]));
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

test('one holds on to upper edges only, and to nothing round', () => {
  const decks = BR.mounts.decks(level.hangs);
  BR.mounts.reset(level.hangs, 0);
  const env = { polys: decks, floor: () => floorY, groundAt: (x, y) => BR.groundUnder(decks, floorY, x, y) };
  for (const d of decks) {
    let held = 0;
    for (let i = 0; i < d.n; i++) for (const s of [-1, 1]) {
      if (!BR.ledge.is(env, d.x[i], d.y[i], s)) continue;
      held++;
      assert.ok(d.y[i] < BR.polygon.surfaceY(d, d.x[i] + s * 0.08, -Infinity) + 0.1, d.hang.load + ': a lower edge');
    }
    assert.equal(held > 0, !d.round, d.hang.load + ': ' + held + ' edges');
  }
});

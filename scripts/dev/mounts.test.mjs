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
  assert.ok(anchor(405.3, 10.2), 'a house front');
  for (const [x, height, what] of [[20, 4, 'open air'], [315, 11.5, 'an obstacle'], [100, 200, 'above the plate'], [20, 0, 'the floor']]) assert.equal(anchor(x, height), null, what);
  assert.equal(anchor(5.5, 3.25), null, 'the gap inside a mast');
});

test('every load hangs under a jib, clear of the floor, and swings the same way every time', () => {
  assert.ok(level.hangs.length > 8 && new Set(level.hangs.map((h) => h.load)).size === Object.keys(BR.mounts.LOADS).length);
  for (const h of level.hangs) {
    assert.ok(level.mounts.some((m) => m.kind === 'lattice' && h.x > m.x0 && h.x < m.x1 && Math.abs(m.y1 - h.y) < 1e-9), 'no jib at x ' + (h.x - left));
    assert.ok(h.y + h.drop + BR.mounts.PIVOT + BR.mounts.LOADS[h.load].h < floorY - 0.5, 'on the floor at x ' + (h.x - left));
    const a = BR.mounts.swing(h, 0), b = BR.mounts.swing(h, 0.7);
    assert.ok(a !== b && Math.abs(a) < 0.2 && b === BR.mounts.swing(h, 0.7));
  }
});

test('a rope holds on a load and on a hook and moves with them', () => {
  for (const h of level.hangs) {
    const l = BR.mounts.LOADS[h.load], bare = h.load === 'hook';
    const p = bare ? BR.mounts.place(h, 0, h.drop + 0.1, 1) : BR.mounts.place(h, 0, l.h - 0.05, 1, true), x = p.x, y = p.y;
    const on = BR.mounts.anchor(level, floorY, x, y, 1);
    assert.ok(on && on.hang === h, h.load + ' at ' + (h.x - left));
    const rope = BR.makeRope(x, y, 3, 1000, 70);
    Object.assign(rope, { hang: on.hang, u: on.u, v: on.v, onLoad: on.onLoad });
    BR.mounts.follow(rope, 1);
    assert.ok(Math.hypot(rope.ax - x, rope.ay - y) < 1e-9);
    BR.mounts.follow(rope, 2);
    assert.ok(Math.hypot(rope.ax - x, rope.ay - y) > 1e-3 && rope.px[0] === rope.ax);
  }
});

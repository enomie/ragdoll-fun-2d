// The rope bends around the corners of any obstacle and unwraps again; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/js/palette.js';
import '../../src/js/util.js';
import '../../src/js/physics.js';
import '../../src/js/rope.js';
const BR = globalThis.BR, H = BR.PHYS.I.HNA;

const poly = (pts) => ({ n: pts.length, x: pts.map((p) => p[0]), y: pts.map((p) => p[1]) });
const BOX = poly([[0, 0], [4, 0], [4, 1], [0, 1]]);
const TRIANGLE = poly([[0, 0], [4, 0], [2, 3]]);
const HOOK = poly([[0, 0], [4, 0], [4, 3], [3, 3], [3, 1], [1, 1], [1, 3], [0, 3]]); // concave: a bridge with two legs

/** A hand that moves along a list of points in small steps (the rope sees the previous and the current position). */
function drag(rope, shapes, path) {
  const doll = { x: [], y: [], ox: [], oy: [] };
  doll.x[H] = path[0][0]; doll.y[H] = path[0][1]; doll.ox[H] = path[0][0]; doll.oy[H] = path[0][1];
  for (let k = 1; k < path.length; k++) {
    const [x0, y0] = path[k - 1], [x1, y1] = path[k], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.05);
    for (let s = 1; s <= n; s++) {
      doll.ox[H] = doll.x[H]; doll.oy[H] = doll.y[H];
      doll.x[H] = x0 + ((x1 - x0) * s) / n; doll.y[H] = y0 + ((y1 - y0) * s) / n;
      BR.rope.wrap(rope, doll, shapes);
    }
  }
  return doll;
}
const pivots = (r) => Array.from({ length: r.n }, (_, i) => [r.px[i], r.py[i]]);

test('blocked: a line through a shape, or an end inside it, cannot hold a rope', () => {
  assert.equal(BR.rope.blocked([BOX], 2, -3, 2, 3), true);
  assert.equal(BR.rope.blocked([BOX], 2, -3, 6, -3), false);
  assert.equal(BR.rope.blocked([BOX], 2, -3, 2, 0.5), true);
  assert.equal(BR.rope.blocked([TRIANGLE], 4.5, 2, 4.5, -1), false); // beside the triangle
  assert.equal(BR.rope.blocked([TRIANGLE], 3.5, 2, 3.5, -1), true); // cuts its corner
});

test('a rope bends around the corner of a box and unwraps when the hand swings back', () => {
  const rope = BR.makeRope(2, -5, 12, 1000, 70, H);
  drag(rope, [BOX], [[-3, -1], [-3, 3]]);
  assert.equal(rope.n, 1, 'still straight left of the box');
  drag(rope, [BOX], [[-3, 3], [2, 3]]);
  assert.deepEqual(pivots(rope), [[2, -5], [0, 0], [0, 1]], 'down along the left wall: the top left corner, then the lower one');
  assert.ok(Math.abs(rope.pre - (Math.hypot(2, 5) + 1)) < 1e-9);
  drag(rope, [BOX], [[2, 3], [-3, 3]]);
  assert.equal(rope.n, 1, 'straight again');
  assert.ok(Math.abs(rope.pre) < 1e-9);
});

test('a rope bends around the slanted corners of a triangle', () => {
  const rope = BR.makeRope(2, -5, 14, 1000, 70, H);
  drag(rope, [TRIANGLE], [[-2, -1], [-2, 2]]);
  drag(rope, [TRIANGLE], [[-2, 2], [2, 5]]);
  assert.deepEqual(pivots(rope), [[2, -5], [0, 0]], 'below the apex the rope only touches the top left corner');
  const doll = drag(rope, [TRIANGLE], [[2, 5], [4, 4]]);
  assert.deepEqual(pivots(rope), [[2, -5], [0, 0], [2, 3]], 'then it slides around the apex');
  assert.ok(BR.rope.pathLength(rope, doll) > 0);
});

test('a rope bends around concave shapes and never ends inside a shape', () => {
  const rope = BR.makeRope(2, -6, 20, 1000, 70, H);
  drag(rope, [HOOK], [[-1, -1], [-1, 4], [2, 4], [2, 2]]);
  assert.ok(rope.n >= 3, 'wrapped around the outer corner, then into the notch: ' + rope.n);
  const doll = drag(rope, [HOOK], [[2, 2], [2.5, 2]]);
  for (let i = 1; i < rope.n; i++) assert.equal(BR.rope.crossesAny([HOOK], rope.px[i - 1], rope.py[i - 1], rope.px[i], rope.py[i]), false, 'segment ' + i + ' passes through the shape');
  assert.equal(BR.rope.crossesAny([HOOK], rope.ax, rope.ay, doll.x[H], doll.y[H]), false, 'the last segment is free');
});

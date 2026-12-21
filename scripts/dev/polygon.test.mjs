// The ragdoll collides with slopes, triangles and other polygons; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/physics.js';
const BR = globalThis.BR, { SUB, RADIUS, N } = BR.PHYS;
const out = { x: 0, y: 0, nx: 0, ny: 0 };

test('a circle is pushed out of a polygon along the nearest face or corner', () => {
  const tri = BR.polygon.make([0, 4, 0], [10, 10, 6]); // slope from (0,6) down to (4,10), floor side at y = 10
  assert.equal(BR.polygon.push(tri, 1, 5, 0.1, out), false, 'above the slope');
  assert.equal(BR.polygon.push(tri, 1, 7.5, 0.1, out), true, 'inside');
  assert.ok(Math.abs(out.nx * out.nx + out.ny * out.ny - 1) < 1e-9);
  assert.ok(out.ny < 0 && out.nx > 0, 'normal points up and out, away from the slope');
  assert.equal(BR.polygon.push(tri, -0.05, 5.95, 0.2, out), true, 'near the corner');
  assert.ok(Math.hypot(out.x - 0, out.y - 6) - 0.2 < 1e-9 && Math.hypot(out.x, out.y - 6) > 0.19, 'pushed to radius distance from the corner');
});

test('surfaceY gives the slope height under x', () => {
  const tri = BR.polygon.make([0, 4, 0], [10, 10, 6]);
  assert.ok(Math.abs(BR.polygon.surfaceY(tri, 2, 0) - 8) < 1e-9);
  assert.equal(BR.polygon.surfaceY(tri, 5, 0), Infinity);
  assert.ok(Math.abs(BR.polygon.surfaceY(tri, 2, 8.1) - 10) < 1e-9, 'below the slope: the next surface down');
});

/** A limp ragdoll dropped from above onto a triangle whose slope rises at the given angle (degrees). */
function drop(angle, seconds) {
  const run = 8, rise = run * Math.tan((angle * Math.PI) / 180);
  const poly = BR.polygon.make([0, run, run], [15, 15, 15 - rise]); // hill: the slope rises to the right, a wall on its right side
  const d = new BR.Ragdoll(70, 3, 15 - rise * 0.4 - 3);
  const env = { polys: [poly], left: () => -10, right: () => 30, floor: () => 15 };
  let inside = 0;
  for (let t = 0; t < seconds; t += SUB) {
    d.step(SUB, env);
    for (let i = 0; i < N; i++) if (BR.polygon.push(poly, d.x[i], d.y[i], RADIUS[i] - 0.05, out)) inside++;
  }
  return { d, inside, poly, env };
}

test('a ragdoll lands on a gentle slope, stays outside it and comes to rest', () => {
  const { d, inside } = drop(20, 6);
  assert.equal(inside, 0, 'no particle sank into the polygon');
  assert.ok(d.comSpeed(SUB) < 0.5, 'rests: ' + d.comSpeed(SUB));
});

test('a ragdoll slides down a steep slope and never passes through it', () => {
  const { d, inside } = drop(60, 6);
  assert.equal(inside, 0);
  assert.ok(d.com().x < 3.5 || d.com().y > 13, 'slid off the slope: ' + JSON.stringify(d.com()));
});

test('same drop, same result (deterministic)', () => {
  assert.deepEqual(Array.from(drop(35, 3).d.y), Array.from(drop(35, 3).d.y));
});

test('a corner does not poke through the sole of a foot', () => {
  const { FEET, RADIUS } = BR.PHYS, [, heel, ball] = FEET[0];
  const d = new BR.Ragdoll(70, 0, 5);
  const x = (d.x[heel] + d.x[ball]) / 2, top = d.y[heel] + RADIUS[heel] + 0.05;
  const spike = BR.polygon.make([x - 0.02, x + 0.02, x + 0.02, x - 0.02], [top, top, top + 2, top + 2]);
  const env = { polys: [spike], left: () => -10, right: () => 10, floor: () => 30 };
  for (let s = 0; s < 0.15 / SUB; s++) d.step(SUB, env); // later the body tips off the spike
  const t = (x - d.x[heel]) / (d.x[ball] - d.x[heel]);
  assert.ok(t > 0 && t < 1, 'still over the sole');
  assert.ok(d.y[heel] + (d.y[ball] - d.y[heel]) * t < top, 'the sole stays on top of the corner');
});

test('a ragdoll thrown onto a slope lies still with its feet: no jitter', () => {
  const slope = BR.polygon.make([-10, 10, 10], [12, 12, 8]);
  const d = new BR.Ragdoll(70, 0, 7);
  const env = { polys: [slope], left: () => -10, right: () => 10, floor: () => 15 };
  for (let s = 0; s < 8 / SUB; s++) d.step(SUB, env);
  assert.ok(d.comSpeed(SUB) < 0.6, 'speed ' + d.comSpeed(SUB).toFixed(2));
  for (const [, heel, ball, toe] of BR.PHYS.FEET) {
    for (const i of [heel, ball, toe]) assert.ok(Math.hypot(d.x[i] - d.ox[i], d.y[i] - d.oy[i]) / SUB < 1, 'particle ' + i + ' is quiet');
  }
});

/** Distance from the point to the segment between particles a and b. */
function gap(d, a, b, x, y) {
  const ex = d.x[b] - d.x[a], ey = d.y[b] - d.y[a];
  const t = Math.max(0, Math.min(1, ((x - d.x[a]) * ex + (y - d.y[a]) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(x - d.x[a] - t * ex, y - d.y[a] - t * ey);
}

test('corners do not poke through legs or torso of a ragdoll falling over an edge', () => {
  const { I } = BR.PHYS;
  const parts = [[I.HIPA, I.KNA], [I.KNA, I.ANKA], [I.HIPB, I.KNB], [I.KNB, I.ANKB], [I.SHA, I.HIPA], [I.SHB, I.HIPB]];
  for (const [dx, dy, spin] of [[0, 8.2, 3], [0.25, 8.2, -3], [-0.2, 7, 6], [0.1, 4, 0]]) {
    const post = BR.polygon.make([dx, dx + 0.08, dx + 0.08, dx], [10, 10, 14, 14]);
    const d = new BR.Ragdoll(70, 0, dy);
    for (let i = 0; i < d.x.length; i++) { d.ox[i] = d.x[i] + spin * (d.y[i] - dy + 0.8) * SUB; d.oy[i] = d.y[i] - spin * d.x[i] * SUB; }
    const env = { polys: [post], left: () => -10, right: () => 10, floor: () => 30 };
    let closest = 1;
    for (let s = 0; s < 3 / SUB; s++) {
      d.step(SUB, env);
      for (const [a, b] of parts) for (const x of [dx, dx + 0.08]) closest = Math.min(closest, gap(d, a, b, x, 10));
    }
    assert.ok(closest > 0.03, dx + ',' + dy + ': a corner came within ' + closest.toFixed(3) + ' of a limb centre');
  }
});

test('a ragdoll draped over a narrow post stays quiet or slides off', () => {
  const post = BR.polygon.make([-0.15, 0.15, 0.15, -0.15], [10, 10, 14, 14]);
  const d = new BR.Ragdoll(70, 0, 9.5);
  const N = d.x.length;
  for (let i = 0; i < N; i++) { const x = d.x[i], y = d.y[i]; d.x[i] = d.ox[i] = y - 8.65; d.y[i] = d.oy[i] = 9.6 - x; } // lying flat above it
  const env = { polys: [post], left: () => -10, right: () => 10, floor: () => 15 };
  for (let s = 0; s < 8 / SUB; s++) d.step(SUB, env);
  assert.ok(d.comSpeed(SUB) < 0.3, 'speed ' + d.comSpeed(SUB).toFixed(2));
});

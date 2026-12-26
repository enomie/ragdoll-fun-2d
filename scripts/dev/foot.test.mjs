// The feet keep their shape: a mirrored foot would be drawn around a corner and hang there; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load-game.mjs';
const BR = globalThis.BR, { SUB, I, N, FEET } = BR.PHYS;

// a figure found hanging head down by one foot, mirrored inside, from the upper left corner of a block (x from that corner, height above the floor)
const X = [-0.287, -0.394, -0.216, -0.454, -0.336, -0.454, -0.51, -0.282, -0.344, -0.68, -0.913, -0.319, 0.072, -0.981, -0.876, -0.839, 0.141, -0.031, -0.049];
const Y = [1.009, 1.269, 1.3, 1.786, 1.807, 0.975, 0.701, 1.007, 0.734, 1.433, 1.071, 2.227, 2.047, 1.089, 0.943, 0.872, 2.032, 1.945, 1.877];

test('a figure hanging by a mirrored foot from a corner gets it the right way round and drops', () => {
  const floorY = 10, block = BR.polygon.box({ x0: 0, x1: 3, y0: floorY - 2, y1: floorY });
  const d = new BR.Ragdoll(70, -1, floorY), tg = BR.skel.makeTargets();
  for (let i = 0; i < N; i++) { d.x[i] = d.ox[i] = X[i]; d.y[i] = d.oy[i] = floorY - Y[i]; }
  const env = { ropes: [], polys: [block], left: () => -20, right: () => 20, floor: () => floorY, tx: tg.tx, ty: tg.ty, mus: new Float64Array(N) };
  for (let t = 0; t < 3; t += SUB) d.step(SUB, env);
  for (const [ankle, heel, ball] of FEET) {
    const cross = (d.x[ball] - d.x[heel]) * (d.y[ankle] - d.y[heel]) - (d.y[ball] - d.y[heel]) * (d.x[ankle] - d.x[heel]);
    assert.ok(cross * d.face < 0, 'a foot is mirrored');
  }
  assert.ok(floorY - d.y[I.HIPA] < 0.5, 'still hanging, the hips ' + (floorY - d.y[I.HIPA]).toFixed(2) + ' m up');
});

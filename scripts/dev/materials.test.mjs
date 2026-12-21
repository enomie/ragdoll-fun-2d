// Every obstacle and floor has a known material, and the construction site can be walked; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/levels.js';
import '../../src/js/skeleton.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, I, SOLE, N } = BR.PHYS, keys = BR.control.keys;
const site = BR.levels.find((l) => l.spots && l.spots.ice), shapes = BR.shapesOf(site), floorY = site.h - BR.FLOOR;

test('every obstacle and floor has a known material', () => {
  for (const level of BR.levels) {
    assert.ok(BR.materials[level.floor || 'earth']);
    for (const s of BR.shapesOf(level)) assert.ok(BR.materials[s.mat], s.mat);
  }
});

test('the construction site shows every material and its spots are free', () => {
  const used = new Set(shapes.map((s) => s.mat).concat(site.floor));
  assert.deepEqual([...used].sort(), Object.keys(BR.materials).sort());
  for (const [name, at] of Object.entries(site.spots)) assert.equal(shapes.some((s) => BR.polygon.push(s, at.x, at.y - 0.5, 0.2, {})), false, name);
});

test('each spot leads onto its patch, walking right', () => {
  for (const [name, at] of Object.entries(site.spots)) {
    const d = new BR.Ragdoll(70, at.x, at.y - SOLE), t = BR.skel.makeTargets();
    const env = { polys: shapes, left: () => -site.w / 2, right: () => site.w / 2, floor: () => floorY, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: (x, y) => BR.groundUnder(shapes, floorY, x, y) };
    BR.control.reset(d, env);
    keys.right = true;
    for (let s = 0; s < 2 / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); }
    keys.right = false;
    assert.equal(BR.control.mode(), 'stand', name);
    assert.ok(d.x[I.HIPA] > at.x + 2.5, name + ' x ' + d.x[I.HIPA].toFixed(2));
  }
});

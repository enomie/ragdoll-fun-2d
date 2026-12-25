// Which crack a hard impact makes, and how it sounds; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/materials.js';
import '../../src/js/physics.js';
import '../../src/js/injuries.js';
import '../../src/js/sound-bank.js';
const BR = globalThis.BR, { SUB, I, N } = BR.PHYS;

/** An upright figure facing right with one particle hitting a surface at speed v; runs until the injury is reported. */
function hit(i, v, nx, ny, mode = 'limp') {
  const d = { x: new Float64Array(N), y: new Float64Array(N), face: 1, hitV: new Float64Array(N), hitNX: new Float64Array(N), hitNY: new Float64Array(N) };
  d.y[I.HEAD] = -0.3;
  d.hitV[i] = v; d.hitNX[i] = nx; d.hitNY[i] = ny;
  const injuries = BR.injuries.make();
  for (let s = 0; s < 0.2 / SUB; s++) { const hurt = injuries.step(d, mode, SUB); if (hurt) return hurt.name; d.hitV[i] = 0; }
  return null;
}

test('the part and the side that hit decide the injury', () => {
  assert.equal(hit(I.HEAD, 5, 0, 1), 'helmetClonk');
  assert.equal(hit(I.HEAD, 7, -1, 0), 'faceSmack');
  assert.equal(hit(I.HEAD, 11, 0, 1), 'neckSnap');
  assert.equal(hit(I.SHA, 9, 1, 0), 'spineCrack');
  assert.equal(hit(I.SHA, 9, -1, 0), 'ribCrunch');
  assert.equal(hit(I.HIPA, 5, -1, 0), 'winded');
  assert.equal(hit(I.KNA, 11, 0, -1), 'kneePop');
  assert.equal(hit(I.ELA, 9, 0, -1), 'limbSnap');
});

test('soft hits and the posed figure stay unhurt', () => {
  assert.equal(hit(I.HEAD, 2.5, 0, 1), null);
  assert.equal(hit(I.KNA, 6, 0, -1), null);
  assert.equal(hit(I.HEAD, 12, 0, 1, 'stand'), null);
});

test('a fall on the head is reported once, from the physics', () => {
  const d = new BR.Ragdoll(70, 0, 0), env = { floor: () => 8, left: () => -20, right: () => 20, polys: [] }, injuries = BR.injuries.make(), heard = [];
  for (let i = 0; i < N; i++) { d.y[i] = -d.y[i]; d.oy[i] = d.y[i]; } // upside down
  for (let s = 0; s < 2 / SUB; s++) { d.step(SUB, env); const hurt = injuries.step(d, 'limp', SUB); if (hurt) heard.push(hurt.name); }
  assert.ok(heard.includes('neckSnap'), heard.join(' '));
});

test('every injury sounds: finite, within range, deterministic, silent at both ends', () => {
  assert.deepEqual([...BR.soundBank.injuries].sort(), [...BR.injuries.NAMES].sort());
  for (const name of BR.soundBank.injuries) {
    const a = BR.soundBank.renderInjury(name, 0, 24000);
    assert.ok(a.every((v) => Number.isFinite(v) && Math.abs(v) <= 1) && a.some((v) => Math.abs(v) > 0.1), name);
    assert.ok(a[0] === 0 && a[a.length - 1] === 0, name);
    assert.deepEqual(a, BR.soundBank.renderInjury(name, 0, 24000));
  }
});

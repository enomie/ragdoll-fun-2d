// Sound synthesis, the event ring and the events the walking ragdoll makes; run with npm test.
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
import '../../src/js/sound-events.js';
import '../../src/js/sound-bank.js';
const BR = globalThis.BR, { SUB, SOLE, N } = BR.PHYS, keys = BR.control.keys, KINDS = BR.soundEvents.KINDS;

test('every material has every sound: finite, within range, deterministic, silent at both ends', () => {
  assert.deepEqual([...BR.soundBank.materials].sort(), Object.keys(BR.materials).sort());
  for (const mat of BR.soundBank.materials) for (const kind of KINDS) {
    const a = BR.soundBank.render(mat, kind, 0, 24000);
    assert.ok(a.every((v) => Number.isFinite(v) && Math.abs(v) <= 1) && a.some((v) => Math.abs(v) > 0.1), mat + ' ' + kind);
    assert.ok(a[0] === 0 && a[a.length - 1] === 0, mat + ' ' + kind + ' clicks');
    assert.deepEqual(a, BR.soundBank.render(mat, kind, 0, 24000));
    assert.notDeepEqual(a, BR.soundBank.render(mat, kind, 1, 24000));
  }
});

test('the event ring keeps the newest events in order and empties when read', () => {
  const ring = BR.soundEvents.make(), seen = [];
  for (let i = 0; i < 40; i++) ring.push('step', 'ice', 2, i);
  ring.drain((kind, mat, strength, x) => { assert.equal(strength, 1); seen.push(x); });
  assert.deepEqual([seen[0], seen[seen.length - 1], seen.length], [8, 39, 32]);
  ring.drain(() => assert.fail('not empty'));
});

test('walking makes heel and toe sounds of the material under the feet, a jump a landing', () => {
  const level = BR.levels.find((l) => l.spots && l.spots.ice), shapes = BR.shapesOf(level), solids = BR.solidsOf(shapes), soft = BR.softOf(shapes), floorY = level.h - BR.FLOOR;
  for (const name of ['metal', 'glass', 'mud', 'wood']) {
    const at = level.spots[name], d = new BR.Ragdoll(70, at.x, at.y - SOLE), t = BR.skel.makeTargets(), events = BR.soundEvents.make();
    const env = {
      events, polys: solids, soft, left: () => -level.w / 2, right: () => level.w / 2, floor: () => floorY, tx: t.tx, ty: t.ty, mus: new Float64Array(N),
      groundAt: (x, y) => BR.groundUnder(solids, floorY, x, y), surfaceAt: (x, y) => BR.materials[BR.materialUnder(solids, floorY, level.floor, x, y)],
      wadeAt: (x, y) => BR.wadeAt(soft, x, y), wet: (doll) => BR.wet(soft, doll),
    };
    const heard = new Set();
    const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); events.drain((kind, mat) => heard.add(kind + ':' + mat)); } };
    BR.control.reset(d, env);
    keys.right = true; run(2); keys.right = false;
    for (const kind of ['step', 'toe']) assert.ok(heard.has(kind + ':' + name), name + ': ' + [...heard].join(' '));
    if (name === 'mud') assert.ok(heard.has('lift:mud'));
    run(1); BR.control.jump(); run(2);
    assert.ok([...heard].some((e) => e.startsWith('land:')), name + ': ' + [...heard].join(' '));
  }
});

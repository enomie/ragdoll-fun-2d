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
import '../../src/js/ledge.js';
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
  const used = new Set(shapes.map((s) => s.mat).concat(site.floor, site.sand.length ? 'sand' : []));
  assert.deepEqual([...used].sort(), Object.keys(BR.materials).sort());
  for (const [name, at] of Object.entries(site.spots)) assert.equal(shapes.some((s) => BR.polygon.push(s, at.x, at.y - 0.5, 0.2, {})), false, name);
});

const solids = BR.solidsOf(shapes), soft = BR.softOf(shapes);
/** The ragdoll standing on the construction site at a spot, set up as in game.js. */
function setup(name) {
  const at = site.spots[name], d = new BR.Ragdoll(70, at.x, at.y - SOLE), t = BR.skel.makeTargets();
  const env = {
    polys: solids, soft, left: () => -site.w / 2, right: () => site.w / 2, floor: () => floorY, tx: t.tx, ty: t.ty, mus: new Float64Array(N),
    groundAt: (x, y) => BR.groundUnder(solids, floorY, x, y), surfaceAt: (x, y) => BR.materials[BR.materialUnder(solids, floorY, site.floor, x, y)],
    wadeAt: (x, y) => BR.wadeAt(soft, x, y), wet: (doll) => BR.wet(soft, doll), ropes: [],
  };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  const modes = new Set();
  const run = (seconds, held) => {
    Object.assign(keys, held);
    for (let s = 0; s < seconds / SUB; s++) { BR.reelIn(env.ropes, d, 70, SUB, BR.control.stuck()); BR.control.update(d, env, SUB); d.step(SUB, env); modes.add(BR.control.mode()); }
    keys.left = keys.right = keys.run = false;
  };
  return { at, d, env, run, modes };
}

test('each patch can be walked onto from the earth next to it', () => {
  for (const name of ['concrete', 'metal', 'glass', 'earth', 'mud', 'ice', 'wood', 'plastic']) {
    const r = setup(name); r.run(2, { right: true });
    assert.equal(BR.control.mode(), 'stand', name);
    assert.ok(r.d.x[I.HIPA] > r.at.x + 1.4, name + ' x ' + r.d.x[I.HIPA].toFixed(2));
  }
});

test('the plastic slope is climbed and left over its end', () => {
  const r = setup('chute'); r.run(10, { right: true });
  assert.ok(r.modes.has('scramble') && r.d.x[I.HIPA] > r.at.x + 9.5, [...r.modes].join(' ') + ' x ' + (r.d.x[I.HIPA] - r.at.x).toFixed(2));
});

test('mud slows the walk', () => {
  const dry = setup('earth'), mud = setup('mud'); mud.run(1.5, { right: true }); const before = mud.d.x[I.HIPA]; mud.run(1.5, { right: true });
  dry.run(1.5, {}); assert.ok(mud.d.x[I.HIPA] - before < 1.8 * 1.5 * 0.7);
});

test('on ice, setting off hard ends on the back; a short tap only glides', () => {
  const push = setup('ice'); push.run(0.8, { right: true }); // onto the ice
  push.run(2.5, {}); push.modes.clear();
  push.run(1.2, { left: true });
  assert.ok(push.modes.has('limp'), [...push.modes].join(' '));
  const tap = setup('ice'); tap.run(1, { right: true }); const x = tap.d.x[I.HIPA]; tap.run(1.5, {});
  assert.equal(BR.control.mode(), 'stand');
  assert.ok(tap.d.x[I.HIPA] > x + 1.2, 'glided ' + (tap.d.x[I.HIPA] - x).toFixed(2));
});

test('the deep mud hole holds until a rope pulls the body out', () => {
  const r = setup('hole'); r.run(1.2, { right: true }); r.run(4, {});
  assert.ok(BR.control.stuck());
  const x = r.d.x[I.HIPA], y = r.d.y[I.HIPA]; r.run(2, { right: true }); BR.control.jump(); r.run(1, {});
  assert.ok(Math.abs(r.d.x[I.HIPA] - x) < 0.6 && r.d.y[I.HIPA] > y - 0.4 && BR.control.stuck(), 'stays in');
  const hx = r.d.x[I.HNA], hy = r.d.y[I.HNA], rope = BR.makeRope(hx + 2, hy - 8, Math.hypot(2, 8), 400 * 70 * BR.PHYS.G, 70, I.HNA);
  r.env.ropes.push(rope); r.run(6, {});
  assert.ok(!BR.control.stuck(), 'out');
  assert.ok(r.d.y[I.HIPA] < floorY - 1.5, 'hips at ' + r.d.y[I.HIPA].toFixed(2));
});

test('a thrown body slides much further on ice than on concrete', () => {
  const slide = (name, dx) => { const r = setup(name); r.d.x.forEach((v, i) => { r.d.x[i] += dx; r.d.ox[i] += dx; r.d.y[i] -= 0.25; r.d.oy[i] -= 0.25; }); /* up onto the patch */ BR.control.setHold(true); r.run(0.02, {}); r.d.kick(3, 0); BR.control.setHold(false); const x = r.d.x[I.HIPA]; r.run(2, {}); return r.d.x[I.HIPA] - x; };
  const ice = slide('ice', 2), concrete = slide('concrete', 2);
  assert.ok(ice > concrete * 1.6, 'ice ' + ice.toFixed(2) + ', concrete ' + concrete.toFixed(2));
});

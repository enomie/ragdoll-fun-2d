// Crane control (docs/crane-control.md): driving trolley and cable from the foot of a crane; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load-game.mjs';
const BR = globalThis.BR, { SUB, I, N } = BR.PHYS, C = BR.craneControl, keys = BR.control.keys;
const level = BR.levels[0], floorY = level.h - BR.FLOOR, hangs = level.hangs;
const shapes = BR.obstacles.make(BR.shapesOf(level).concat(BR.sand.hopperShapes(level))).solids;
const crane = hangs[0]; // a crate over the first material patches

/** A figure standing at x, with the keys released and the cranes as the level has them. */
function setup(x = (crane.foot[0] + crane.foot[1]) / 2) {
  for (const k in keys) keys[k] = false;
  C.reset(hangs);
  const walk = shapes.concat(BR.mounts.decks(hangs));
  BR.mounts.reset(hangs, SUB);
  const d = new BR.Ragdoll(70, x, floorY - BR.PHYS.SOLE), tg = BR.skel.makeTargets();
  const env = { ropes: [], polys: walk, left: () => -level.w / 2, right: () => level.w / 2, floor: () => floorY, ceiling: BR.CEILING,
    tx: tg.tx, ty: tg.ty, mus: new Float64Array(N), groundAt: (at, y) => BR.groundUnder(walk, floorY, at, y) };
  BR.control.reset(d, env);
  const run = (seconds) => { for (let t = 0; t < seconds; t += SUB) { BR.mounts.step(hangs, [], SUB, env); C.update(hangs, d, env, SUB); d.step(SUB, env); } };
  run(0.5);
  return { d, env, run };
}
const hips = (d) => (d.x[I.HIPA] + d.x[I.HIPB]) / 2;

test('control switches on only at the foot of a crane, and off when the figure is knocked over', () => {
  let s = setup(crane.foot[1] + 2);
  assert.equal(C.toggle(hangs, s.d, floorY), false);
  s = setup();
  assert.equal(C.toggle(hangs, s.d, floorY), true);
  assert.equal(C.active(), crane);
  BR.control.knock(); s.run(0.1);
  assert.equal(C.active(), null);
});

test('the figure stays put while the arrow keys drive the trolley and the cable', () => {
  const s = setup(), x = hips(s.d), from = crane.x, drop = crane.drop;
  C.toggle(hangs, s.d, floorY);
  keys.right = keys.up = true; s.run(1);
  assert.ok(crane.x > from + 1 && crane.drop < drop - 0.5);
  assert.ok(Math.abs(hips(s.d) - x) < 0.05 && BR.control.mode() === 'stand');
  assert.ok(keys.right && keys.up, 'the keys are as they were');
});

test('the trolley stays on the jib', () => {
  const s = setup();
  C.toggle(hangs, s.d, floorY);
  keys.right = true; s.run(20);
  assert.ok(crane.x <= crane.jib[1] && crane.x > crane.jib[1] - 1);
});

test('lowering stops with the load standing on the floor or on an obstacle', () => {
  // at its start the crate hangs over the earth, further left over the metal patch
  C.reset(hangs);
  for (const x of [crane.x, -level.w / 2 + 19]) {
    const s = setup();
    crane.x = x;
    BR.mounts.reset(hangs, SUB); // hanging under the trolley there
    C.toggle(hangs, s.d, floorY);
    keys.down = true; s.run(8);
    const ground = BR.groundUnder(shapes, floorY, x, floorY - 2);
    assert.equal(ground < floorY, x !== crane.home.x);
    const L = BR.mounts.LOADS[crane.load], low = BR.mounts.place(crane, 0, L.h, true).y, q = crane.state;
    assert.ok(Math.abs(low - ground) < 0.03, 'gap ' + (ground - low));
    const was = [q.x1, q.y1];
    assert.ok(Math.abs(BR.mounts.turn(crane)) < 0.02, 'it stands upright');
    const drop = crane.drop;
    s.run(2);
    assert.ok(Math.hypot(q.x1 - was[0], q.y1 - was[1]) < 0.01, 'and stays where it is');
    assert.equal(crane.drop, drop, 'the cable is let out no further');
  }
});

/** How deep the sides of a load are inside an obstacle or the floor, at most. */
function sunk(h) {
  const L = BR.mounts.LOADS[h.load];
  let deepest = 0;
  for (let u = -L.w; u <= L.w + 1e-9; u += L.w / 20) {
    for (const v of [L.top, L.h]) {
      const p = BR.mounts.place(h, u, v, true), out = { x: 0, y: 0 };
      deepest = Math.max(deepest, p.y - floorY);
      for (const s of shapes) if (BR.polygon.push(s, p.x, p.y, 0, out)) deepest = Math.max(deepest, Math.hypot(out.x - p.x, out.y - p.y));
    }
  }
  return deepest;
}

test('no load gets into an obstacle: not at the start, not driven into it, not set down on it', () => {
  const beam = hangs.find((h) => h.load === 'beam');
  for (const [key, then] of [['left', 'down'], ['right', 'down'], ['down', 'left'], ['down', 'right']]) {
    let worst = 0;
    // drive the beam's crane as its operator would
    const at = (beam.foot[0] + beam.foot[1]) / 2, I2 = setup(at);
    C.toggle(hangs, I2.d, floorY);
    const go = (seconds) => { for (let t = 0; t < seconds; t += 0.05) { I2.run(0.05); worst = Math.max(worst, sunk(beam)); } };
    assert.equal(C.active(), beam);
    keys[key] = true; go(5); keys[then] = true; go(8);
    assert.ok(worst < 0.07, key + ' then ' + then + ': ' + worst.toFixed(3) + ' m deep');
  }
});

test('a reset puts trolley and cable back, and the same input gives the same run', () => {
  const once = () => {
    const s = setup(), home = [crane.x, crane.drop];
    C.toggle(hangs, s.d, floorY);
    keys.left = keys.down = true; s.run(2);
    const out = [crane.x, crane.drop, crane.state.x1, crane.state.y1];
    C.reset(hangs);
    assert.deepEqual([crane.x, crane.drop], home);
    return out;
  };
  assert.deepEqual(once(), once());
});

test('every trolley starts and stays between its cab and the tip of that arm', () => {
  const left = -level.w / 2, cabs = level.mounts.filter((m) => m.kind === 'cab');
  for (const h of hangs) {
    const [a, b] = h.jib, mid = (h.foot[0] + h.foot[1]) / 2;
    assert.ok(h.x >= a + 0.5 && h.x <= b - 0.5, `the ${h.load} at ${h.x - left} m starts on the working arm`);
    const cab = cabs.reduce((best, m) => (Math.abs((m.x0 + m.x1) / 2 - mid) < Math.abs((best.x0 + best.x1) / 2 - mid) ? m : best));
    assert.ok(cab.x0 > mid ? a === cab.x1 : b === cab.x0, `the trolley of the ${h.load} at ${h.x - left} m ends at the cab`);
  }
});

test('a released load falls, comes to rest and is taken up again by the hook', () => {
  for (const load of hangs.map((h) => h.load)) {
    const s = setup(), count = hangs.length, h = hangs.find((x) => x.load === load);
    BR.mounts.release(hangs, h, s.env.ropes);
    const free = hangs[hangs.length - 1];
    assert.equal(h.load, 'hook');
    assert.equal(free.load, load);
    s.run(12);
    const q = free.state, x = q.x0, y = q.y0;
    s.run(1);
    assert.ok(Math.hypot(q.x0 - x, q.y0 - y) < 0.03, load + ' rests');
    assert.ok(q.y0 < floorY, load + ' is above the floor');
    BR.mounts.restore(hangs);
    assert.equal(hangs.length, count);
    assert.equal(h.load, load);
  }
});

test('only the driving player releases, and hooks on again within reach', () => {
  const s = setup(), load = crane.load;
  C.hook(hangs, []);
  assert.equal(crane.load, load, 'nothing without the control');
  C.toggle(hangs, s.d, floorY);
  keys.down = true; s.run(12); keys.down = false; s.run(3);
  assert.equal(C.hookState(hangs), 'release');
  C.hook(hangs, []);
  assert.equal(crane.load, 'hook');
  s.run(4);
  keys.down = true; s.run(4); keys.down = false; s.run(3);
  assert.equal(C.hookState(hangs), 'attach');
  const free = hangs.find((h) => h.free), deck = free.deck;
  C.hook(hangs, []);
  assert.equal(crane.load, load);
  assert.equal(crane.deck, deck);
  assert.ok(!hangs.some((h) => h.free));
  const up = crane.state.y0;
  keys.up = true; s.run(3);
  assert.ok(crane.state.y0 < up - 2, 'lifted');
  BR.mounts.restore(hangs);
});

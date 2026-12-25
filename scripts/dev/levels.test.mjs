// The test spots of the first level do what they are there for; run with npm test.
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
const level = BR.levels[0], shapes = BR.shapesOf(level), floorY = level.h - BR.FLOOR;

/** Start at a spot, hold the keys and watch: the states passed through, the highest and last hip position. */
function play(spot, held, seconds) {
  const at = level.spots[spot], d = new BR.Ragdoll(70, at.x, at.y - SOLE), t = BR.skel.makeTargets();
  const env = { polys: shapes, ceiling: BR.CEILING, left: () => -level.w / 2, right: () => level.w / 2, floor: () => floorY, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: (x, y) => BR.groundUnder(shapes, floorY, x, y) };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  Object.assign(keys, held);
  const modes = new Set();
  let top = Infinity;
  for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); modes.add(BR.control.mode()); top = Math.min(top, d.y[I.HIPA]); }
  keys.left = keys.right = keys.run = false;
  return { d, modes, top, x: d.x[I.HIPA], y: d.y[I.HIPA] };
}

test('every spot is inside the level and free of obstacles', () => {
  for (const [name, at] of Object.entries(level.spots)) {
    assert.ok(Math.abs(at.x) < level.w / 2 && at.y <= floorY, name);
    const out = {};
    assert.equal(shapes.some((s) => BR.polygon.push(s, at.x, at.y - 0.5, 0.2, out)), false, name);
  }
});

test('the stairs can be walked up and down', () => {
  const r = play('stairs', { right: true }, 3.5), x = level.spots.stairs.x;
  assert.deepEqual([...r.modes], ['stand']);
  assert.ok(r.top < floorY - 1.5 && r.x > x + 5.6, 'hips got to ' + r.top.toFixed(2) + ', x ' + r.x.toFixed(2));
});

test('the slope leads up and off its end', () => {
  const r = play('slope', { right: true }, 6);
  assert.ok(r.top < floorY - 3 && r.modes.has('air'), [...r.modes].join(' ') + ' ' + r.top.toFixed(2));
});

test('the steep ramp and the earth bank are climbed on all fours', () => {
  for (const [spot, height, seconds] of [['ramp', 2.75, 5], ['bank', 3.5, 6]]) {
    const r = play(spot, { right: true }, seconds);
    assert.ok(r.modes.has('scramble') && r.top < floorY - height - 0.2, spot + ': ' + [...r.modes].join(' ') + ', hips ' + (floorY - r.top).toFixed(2));
  }
});

test('the earth bank is climbed from its steeper far side too, to the left', () => {
  level.spots.behindBank = { x: level.spots.bank.x + (212 - 203.75), y: floorY };
  const r = play('behindBank', { left: true }, 6);
  delete level.spots.behindBank;
  assert.ok(r.modes.has('scramble') && r.top < floorY - 3.7, [...r.modes].join(' ') + ', hips ' + (floorY - r.top).toFixed(2));
});

test('over the top of the steep ramp one stands up on the plateau, without being flung', () => {
  const r = play('ramp', { right: true }, 4.9), plateau = level.spots.ramp.x + (93 - 89.25);
  assert.equal(BR.control.mode(), 'stand');
  assert.ok(r.x > plateau && r.x < plateau + 2 && Math.abs(floorY - r.y - 2.75 - 0.9) < 0.3, 'x ' + (r.x - plateau).toFixed(2) + ', hips ' + (floorY - r.y).toFixed(2));
});

test('the spike is climbed over: up one side, over the peak and down the other backwards', () => {
  const x = level.spots.spike.x - 104.25; // the level coordinate 0
  level.spots.beforeSpike = { x: x + 99.5, y: floorY };
  const r = play('beforeSpike', { right: true }, 11.5);
  delete level.spots.beforeSpike;
  assert.ok(r.modes.has('scramble') && !r.modes.has('limp') && r.top < floorY - 3.8, [...r.modes].join(' ') + ', hips ' + (floorY - r.top).toFixed(2));
  assert.ok(r.x > x + 106.2 && BR.control.mode() === 'stand', 'x ' + (r.x - x).toFixed(2));
});

test('the post stops the walk', () => {
  const r = play('post', { right: true }, 2);
  assert.ok(r.x < level.spots.post.x + 1.5, 'x ' + r.x.toFixed(2));
});

test('the ledge leads over the edge and the spike cannot be stood on', () => {
  assert.ok(play('ledge', { right: true }, 2).modes.has('air'));
  assert.ok(play('spike', {}, 3).modes.has('limp'));
});

test('the start is at the left wall, and a small drop keeps one standing while a high one does not', () => {
  assert.ok(level.start.x + level.w / 2 < 4);
  assert.ok(!play('ledge', { right: true }, 1.5).modes.has('limp'));
  assert.ok(play('fall5', { right: true }, 2.5).modes.has('limp'));
});

test('there is one level, much higher than the screen shows', () => {
  assert.equal(BR.levels.length, 1);
  assert.ok(level.h > 4 * BR.VIEW_H && level.w > level.h);
});

test('the high places can be stood on', () => {
  for (const name of ['roof', 'sky', 'space', 'ceiling']) {
    const r = play(name, {}, 1.5);
    assert.deepEqual([...r.modes], ['stand'], name);
    assert.ok(Math.abs(r.y - (level.spots[name].y - 0.9)) < 0.4, name + ' ' + r.y.toFixed(2));
  }
});

test('the ceiling plate throws the body back without turning it', () => {
  const d = new BR.Ragdoll(70, 0, BR.CEILING + 3), env = { ceiling: BR.CEILING, left: () => -20, right: () => 20, floor: () => 60 };
  d.kick(0, -12);
  let top = Infinity, bounced = 0;
  for (let s = 0; s < 0.6 / SUB; s++) { d.step(SUB, env); bounced = Math.max(bounced, d.bounceSpeed); for (let i = 0; i < N; i++) top = Math.min(top, d.y[i]); }
  assert.ok(bounced > 5, 'hit at ' + bounced.toFixed(2));
  assert.ok(top >= BR.CEILING, 'went into the plate: ' + top.toFixed(2));
  assert.ok(d.y[I.HIPA] - d.oy[I.HIPA] > 0 && d.y[I.HIPA] > BR.CEILING + 2, 'flies down again');
});

test('every obstacle is built on the grid and at least one step thick', () => {
  const G = BR.GRID, off = (v) => Math.abs(v / G - Math.round(v / G)) > 1e-6;
  for (const s of shapes) {
    for (let i = 0; i < s.n; i++) assert.ok(!off(s.x[i]) && !off(floorY - s.y[i]), s.mat + ' corner at x ' + s.x[i] + ', height ' + (floorY - s.y[i]).toFixed(3));
    assert.ok(s.x1 - s.x0 >= G - 1e-6 && s.y1 - s.y0 >= G - 1e-6, s.mat);
  }
});

test('the steel beam end on stops the walk and can be stood on', () => {
  const r = play('girder', { right: true }, 2), beam = level.spots.girder.x + 1.5; // the left face of the beam
  assert.ok(r.x < beam, 'x ' + r.x.toFixed(2));
  const d = new BR.Ragdoll(70, beam + 0.5, floorY - 2 - SOLE), env = { polys: shapes, left: () => -level.w / 2, right: () => level.w / 2, floor: () => floorY };
  for (let s = 0; s < 0.6 / SUB; s++) d.step(SUB, env);
  assert.ok(d.y[I.ANKA] < floorY - 0.8 || d.y[I.HIPA] < floorY - 0.8, 'rests on the beam, hips ' + (floorY - d.y[I.HIPA]).toFixed(2));
});

test('every glass pane in the air is held by steel on the left and on the right', () => {
  const panes = shapes.filter((s) => s.mat === 'glass' && s.y1 < floorY - 1);
  assert.ok(panes.length > 2);
  const steel = (x, y) => shapes.some((s) => s.mat === 'metal' && BR.polygon.push(s, x, y, 0.02, {}));
  for (const p of panes) for (const y of [p.y0, p.y1]) { // the web beside it, a flange above and below the notch
    const middle = (p.y0 + p.y1) / 2;
    assert.ok(steel(p.x0, middle) && steel(p.x1, middle), 'pane at x ' + p.x0 + ' touches no web');
    const past = y === p.y0 ? y - 0.1 : y + 0.1;
    assert.ok(steel(p.x0 + 0.1, past) && steel(p.x1 - 0.1, past), 'pane at x ' + p.x0 + ' is not in the notch');
  }
});

test('the foot of every crane stands free: no obstacle and no sand in front of it', () => {
  for (const f of level.mounts.filter((m) => m.kind === 'foot')) {
    const x = (f.x0 + level.w / 2).toFixed(2), over = (s) => s.x0 < f.x1 && s.x1 > f.x0;
    assert.ok(!shapes.some((s) => over(s) && s.y1 > floorY - 3 && s.y0 < floorY), 'obstacle before the foot at ' + x);
    assert.ok(!level.sand.some(over), 'sand before the foot at ' + x);
  }
});

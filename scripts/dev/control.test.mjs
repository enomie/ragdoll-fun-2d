// The ragdoll stands on a platform, walks, turns and jumps (keyboard control); run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs'; // control.js registers key listeners on the global object
import '../../src/js/palette.js';
import '../../src/js/polygon.js';
import '../../src/js/physics.js';
import '../../src/js/skeleton.js';
import '../../src/js/ledge.js';
import '../../src/js/control.js';
const BR = globalThis.BR, { SUB, I } = BR.PHYS, keys = BR.control.keys;

const BOX = { x0: -19.5, y0: 5, x1: -5, y1: 5.6 };
function setup(startX = -15) {
  const d = new BR.Ragdoll(70, startX, 5 - BR.PHYS.SOLE);
  const t = BR.skel.makeTargets();
  const env = {
    polys: [BR.polygon.box(BOX)], left: () => -20, right: () => 20, floor: () => 15.4,
    tx: t.tx, ty: t.ty, mus: new Float64Array(BR.PHYS.N),
    groundAt: (x, y) => (x >= BOX.x0 && x <= BOX.x1 && BOX.y0 >= y - 0.4 ? BOX.y0 : 15.4),
  };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } };
  return { d, env, run };
}

test('stands upright on the platform', () => {
  const { d, run } = setup(); run(2);
  assert.equal(BR.control.mode(), 'stand');
  assert.ok(Math.abs(d.com().x + 15) < 0.1 && d.y[I.HEAD] < d.y[I.HIPA] - 0.6);
});

test('walks right, turns around and walks left', () => {
  const { d, run } = setup(); run(0.5);
  keys.right = true; run(1); const right = d.com().x;
  assert.ok(right > -14 && d.face === 1);
  keys.right = false; keys.left = true; run(1.5);
  assert.ok(d.com().x < right - 1 && d.face === -1 && BR.control.mode() === 'stand');
});

test('running is faster than walking', () => {
  const a = setup(); keys.right = true; a.run(1); const walk = a.d.com().x + 15;
  const b = setup(); keys.right = true; keys.run = true; b.run(1); const runDist = b.d.com().x + 15;
  assert.ok(runDist > walk * 1.5);
});

test('jumps straight up and forward, and lands on its feet', () => {
  const up = setup(); up.run(0.5); const h0 = up.d.y[I.HIPA]; BR.control.jump(); let peak = h0;
  for (let s = 0; s < 2.5 / SUB; s++) { BR.control.update(up.d, up.env, SUB); up.d.step(SUB, up.env); peak = Math.min(peak, up.d.y[I.HIPA]); }
  assert.ok(h0 - peak > 0.8 && BR.control.mode() === 'stand' && Math.abs(up.d.com().x + 15) < 0.6);
  const fw = setup(); fw.run(0.5); keys.right = true; BR.control.jump(); fw.run(0.6);
  assert.equal(BR.control.mode(), 'air'); assert.ok(fw.d.com().x > -14.5);
});

test('thrown by the pointer it goes limp, lies still, then gets up and stands again', () => {
  const { d, env, run } = setup(); run(0.5);
  BR.control.setHold(true); run(0.02); d.kick(2, -11); BR.control.setHold(false); // the pointer lets go mid-air
  run(0.1); assert.equal(BR.control.mode(), 'limp');
  const seen = new Set();
  for (let s = 0; s < 9 / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); seen.add(BR.control.mode()); }
  assert.ok(seen.has('getup') && BR.control.mode() === 'stand');
  assert.ok(d.y[I.HEAD] < d.y[I.HIPA] - 0.6);
});

test('walking off a platform edge ends in the air, a long fall is limp', () => {
  const { d, run } = setup(-6); keys.right = true; run(1.5);
  assert.ok(BR.control.mode() === 'air' || BR.control.mode() === 'limp');
});

for (const [name, obstacle] of [
  ['box', { polys: [BOX, { x0: -13, y0: 1, x1: -12, y1: 5 }].map(BR.polygon.box) }],
  ['polygon', { polys: [BR.polygon.box(BOX), BR.polygon.make([-13, -12, -12, -13], [1, 1, 5, 5])] }],
]) {
  for (const run of [false, true]) {
    test((run ? 'running' : 'walking') + ' stops at a wall (' + name + ') and can walk away again', () => {
      const a = setup(); Object.assign(a.env, obstacle); a.run(0.5);
      keys.right = true; keys.run = run; a.run(3);
      assert.ok(a.d.com().x < -13 && a.d.com().x > -13.8, 'x ' + a.d.com().x);
      assert.equal(BR.control.mode(), 'stand');
      keys.right = false; keys.left = true; a.run(1);
      assert.ok(a.d.com().x < -14, 'x ' + a.d.com().x);
    });
  }
}

// a knee or elbow that wants to bend into the floor must not keep the lying body jittering
for (const startX of [-6, -6.5, -7, -8]) {
  for (const run of [false, true]) {
    test('gets up again after ' + (run ? 'running' : 'walking') + ' off a high platform from x ' + startX, () => {
      const a = setup(startX); keys.right = true; keys.run = run; a.run(3);
      keys.right = keys.run = false; a.run(10);
      assert.equal(BR.control.mode(), 'stand');
    });
  }
}

for (const run of [false, true]) {
  test('stopping after ' + (run ? 'running' : 'walking') + ' eases into idle without whipping the head', () => {
    const a = setup(-18); a.run(0.5); keys.right = true; keys.run = run; a.run(2); keys.right = false;
    let last = a.d.x[I.HEAD] - a.d.x[I.HIPA], fastest = 0;
    for (let s = 0; s < 1 / SUB; s++) { a.run(SUB); const now = a.d.x[I.HEAD] - a.d.x[I.HIPA]; fastest = Math.max(fastest, Math.abs(now - last) / SUB); last = now; }
    assert.ok(fastest < 5, 'head speed against the hips ' + fastest.toFixed(1) + ' m/s');
  });
}

/** How far (rad) the worst joint is outside its limit. */
function worstJoint(d) {
  const L = BR.PHYS.LIMIT, f = d.face, ang = (dx, dy) => Math.atan2(dx * f, dy);
  const seg = (a, b) => ang(d.x[b] - d.x[a], d.y[b] - d.y[a]);
  const torso = ang(d.x[I.HIPA] + d.x[I.HIPB] - d.x[I.SHA] - d.x[I.SHB], d.y[I.HIPA] + d.y[I.HIPB] - d.y[I.SHA] - d.y[I.SHB]);
  let worst = 0;
  for (const s of ['A', 'B']) {
    for (const [rel, lim] of [
      [seg(I['HIP' + s], I['KN' + s]) - torso, L.hip], [seg(I['KN' + s], I['ANK' + s]) - seg(I['HIP' + s], I['KN' + s]), L.knee],
      // no shoulder: it has no limit
      [seg(I['EL' + s], I['HN' + s]) - seg(I['SH' + s], I['EL' + s]), L.elbow],
    ]) {
      const mid = (lim[0] + lim[1]) / 2, t = 2 * Math.PI;
      let r = rel - mid; r -= t * Math.floor(r / t + 0.5);
      worst = Math.max(worst, Math.abs(r) - (lim[1] - lim[0]) / 2);
    }
  }
  return worst;
}

test('joints stay in their limits while thrown around and lying', () => {
  for (const [vx, vy] of [[6, -8], [-6, -8], [3, -12], [-9, -2]]) {
    const a = setup(-12); a.run(0.3); BR.control.setHold(true); a.run(0.02); a.d.kick(vx, vy); a.run(4);
    assert.ok(worstJoint(a.d) < 0.25, 'thrown ' + vx + ',' + vy + ': ' + worstJoint(a.d).toFixed(2));
    BR.control.setHold(false);
  }
});

test('walking or running off a ledge never stretches a leg', () => {
  for (const startX of [-6, -6.3, -6.7, -8]) {
    for (const run of [false, true]) {
      const a = setup(startX); a.run(0.3); keys.right = true; keys.run = run;
      let longest = 0;
      for (let s = 0; s < 4 / SUB; s++) { a.run(SUB); longest = Math.max(longest, ...['A', 'B'].map((k) => Math.hypot(a.d.x[I['ANK' + k]] - a.d.x[I['HIP' + k]], a.d.y[I['ANK' + k]] - a.d.y[I['HIP' + k]]))); }
      assert.ok(longest < BR.PHYS.LEG + 0.1, 'from ' + startX + (run ? ' running: ' : ' walking: ') + longest.toFixed(2));
    }
  }
});


test('goes into the knees before the take-off', () => {
  const a = setup(); a.run(0.5); const hip = a.d.y[I.HIPA];
  BR.control.jump(); a.run(0.1);
  assert.equal(BR.control.mode(), 'stand');
  assert.ok(a.d.y[I.HIPA] > hip + 0.06, 'hips dip ' + (a.d.y[I.HIPA] - hip).toFixed(2));
  a.run(0.15); assert.equal(BR.control.mode(), 'air');
});

test('lands deeper the faster it comes down', () => {
  const dip = (drop) => {
    const a = setup(); a.run(0.3); const hip = a.d.y[I.HIPA];
    BR.control.jump(); a.run(0.2); for (let i = 0; i < a.d.y.length; i++) { a.d.y[i] -= drop; a.d.oy[i] -= drop; }
    let deepest = -1e9, landed = false;
    for (let s = 0; s < 3 / SUB; s++) { a.run(SUB); if (BR.control.mode() === 'stand') landed = true; if (landed) deepest = Math.max(deepest, a.d.y[I.HIPA]); }
    assert.ok(landed && BR.control.mode() === 'stand', 'lands after ' + drop);
    return deepest - hip;
  };
  const soft = dip(0), hard = dip(1.2);
  assert.ok(hard > soft + 0.05, 'dip ' + soft.toFixed(2) + ' then ' + hard.toFixed(2));
});

test('muscles in the air change neither the flight path nor the spin', () => {
  const fly = (muscles) => {
    const d = new BR.Ragdoll(70, 0, 50), t = BR.skel.makeTargets(), N = BR.PHYS.N;
    for (let i = 0; i < N; i++) d.ox[i] = d.x[i] - (2 - 3 * (d.y[i] - 49)) * SUB, d.oy[i] = d.y[i] - 3 * d.x[i] * SUB;
    const env = { left: () => -500, right: () => 500, floor: () => 1000, tx: t.tx, ty: t.ty, mus: new Float64Array(N), musFree: true };
    for (let s = 0; s < 0.6 / SUB; s++) {
      if (muscles) { BR.skel.upper(env, 1, d.x[I.HIPA], d.y[I.HIPA], 0.3, [2, 2.3, 1.6, 2]); BR.skel.legs(env, 1, 0.3, [1, -1.5, 0.4, -1]); env.mus.fill(0.02, 5); }
      d.step(SUB, env);
    }
    let x = 0, y = 0, L = 0; const c = d.com();
    for (let i = 0; i < N; i++) { const m = BR.PHYS.MASS_FRAC[i]; x += m * (d.x[i] - d.ox[i]); y += m * (d.y[i] - d.oy[i]); }
    for (let i = 0; i < N; i++) L += BR.PHYS.MASS_FRAC[i] * ((d.x[i] - c.x) * (d.y[i] - d.oy[i] - y) - (d.y[i] - c.y) * (d.x[i] - d.ox[i] - x));
    return { x: c.x, y: c.y, spin: L / SUB };
  };
  const a = fly(false), b = fly(true);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.1, 'path ' + Math.hypot(a.x - b.x, a.y - b.y).toFixed(3));
  assert.ok(Math.abs(a.spin - b.spin) < 0.15 * Math.abs(a.spin) + 0.05, 'spin ' + a.spin.toFixed(2) + ' / ' + b.spin.toFixed(2));
});

// pressed against a wall, the crouch must not put the knees inside it: the physics would throw the body out
for (const side of [-1, 1]) {
  for (const held of [true, false]) {
    test('jumps straight up at a wall on the ' + (side < 0 ? 'left' : 'right') + (held ? ' with the key held' : ''), () => {
      const a = setup(-12), x = -12 + side * 2;
      a.env.polys.push(BR.polygon.box({ x0: x - 0.5, y0: -2, x1: x + 0.5, y1: 5 }));
      const key = side < 0 ? 'left' : 'right';
      a.run(0.3); keys[key] = true; a.run(2); const from = a.d.com().x;
      BR.control.jump(); if (!held) { a.run(0.02); keys[key] = false; }
      let fastest = 0, farthest = 0;
      for (let s = 0; s < 2 / SUB; s++) { a.run(SUB); fastest = Math.max(fastest, a.d.comSpeed(SUB)); farthest = Math.max(farthest, Math.abs(a.d.com().x - from)); }
      assert.ok(fastest < 9 && farthest < 0.6, 'speed ' + fastest.toFixed(1) + ' m/s, moved ' + farthest.toFixed(2) + ' m');
    });
  }
}

test('jumps straight up at the edge of the level', () => {
  const a = setup(-17), key = 'left';
  a.env.left = () => -19; // the edge of the level, with platform under it
  a.run(0.3); keys[key] = true; a.run(2); const from = a.d.com().x;
  BR.control.jump();
  let fastest = 0, farthest = 0;
  for (let s = 0; s < 2 / SUB; s++) { a.run(SUB); fastest = Math.max(fastest, a.d.comSpeed(SUB)); farthest = Math.max(farthest, Math.abs(a.d.com().x - from)); }
  assert.ok(fastest < 9 && farthest < 0.6, 'speed ' + fastest.toFixed(1) + ' m/s, moved ' + farthest.toFixed(2) + ' m');
});

/** Standing on a slope that rises to the right by `rise` per metre; the floor of the test env is far below. */
function onSlope(rise, x = -10) {
  const slope = BR.polygon.make([-14, -6, -6], [12, 12, 12 - 8 * rise]);
  const d = new BR.Ragdoll(70, x, 12 - (x + 14) * rise - BR.PHYS.SOLE), t = BR.skel.makeTargets();
  const env = { polys: [slope], left: () => -20, right: () => 20, floor: () => 15.4, tx: t.tx, ty: t.ty, mus: new Float64Array(BR.PHYS.N),
    groundAt: (px, py) => Math.min(15.4, BR.polygon.surfaceY(slope, px, py - 0.4)) };
  keys.left = keys.right = keys.run = false;
  BR.control.reset(d, env);
  const run = (seconds) => { for (let s = 0; s < seconds / SUB; s++) { BR.control.update(d, env, SUB); d.step(SUB, env); } };
  return { d, env, run };
}

test('a jump from a slope does not blow up', () => {
  for (const rise of [0.3, 0.55, 0.9]) {
    const a = onSlope(rise); a.run(0.3); BR.control.jump();
    let last = a.d.com(), fastest = 0;
    for (let s = 0; s < 60; s++) { a.run(1 / 60); const c = a.d.com(); if (s > 12) fastest = Math.max(fastest, Math.hypot(c.x - last.x, c.y - last.y) * 60); last = c; }
    assert.ok(fastest < 9, 'rise ' + rise + ': ' + fastest.toFixed(1) + ' m/s');
  }
});

test('a steep face cannot be stood on', () => {
  const a = onSlope(1.5); a.run(0.1);
  assert.notEqual(BR.control.mode(), 'stand');
});

/** Pitch (rad, toes up) of the sole (heel -> ball) and of the toes (ball -> toe) of foot k (0 = A, 1 = B). */
function footAngles(d, k) {
  const [, heel, ball, toe] = BR.PHYS.FEET[k], up = (a, b) => Math.atan2(d.y[a] - d.y[b], (d.x[b] - d.x[a]) * d.face);
  return { sole: up(heel, ball), toes: up(ball, toe) };
}

test('both soles lie flat on flat ground', () => {
  const a = setup(); a.run(1);
  for (const k of [0, 1]) {
    assert.ok(Math.abs(footAngles(a.d, k).sole) < 0.05, 'pitch ' + footAngles(a.d, k).sole.toFixed(2));
    for (const i of BR.PHYS.FEET[k].slice(1)) assert.ok(a.d.y[i] + BR.PHYS.RADIUS[i] < BOX.y0 + 0.02, 'particle ' + i + ' above the ground');
  }
});

test('the soles follow a slope', () => {
  for (const rise of [0.3, 0.55]) {
    const a = onSlope(rise); a.run(1);
    assert.equal(BR.control.mode(), 'stand');
    for (const k of [0, 1]) assert.ok(Math.abs(footAngles(a.d, k).sole - Math.atan(rise) * a.d.face) < 0.1, rise + ': ' + footAngles(a.d, k).sole.toFixed(2));
  }
});

test('walking rolls the feet: toes up at the heel strike, heel up with the toes on the ground', () => {
  const a = setup(-18); a.run(0.3); keys.right = true; a.run(0.5);
  let strike = 0, lift = 0, bent = 0;
  for (let s = 0; s < 2 / SUB; s++) {
    a.run(SUB); const f = footAngles(a.d, 0);
    strike = Math.max(strike, f.sole); lift = Math.min(lift, f.sole); bent = Math.max(bent, f.toes - f.sole);
  }
  assert.ok(strike > 0.15 && lift < -0.3 && bent > 0.3, [strike, lift, bent].map((v) => v.toFixed(2)).join(' '));
});

test('a foot left high in the air comes down to the ground again', () => {
  for (const lift of [0.45, 0.6]) { // m, more than a step: no ground is found under such a foot
    const { d, env, run } = setup(-12);
    for (const i of BR.PHYS.FEET[1]) { d.y[i] -= lift; d.oy[i] -= lift; }
    BR.control.reset(d, env);
    run(1.5);
    assert.ok(5 - BR.PHYS.SOLE - d.y[I.ANKB] < 0.05, `lifted ${lift}: the ankle is still ${(5 - BR.PHYS.SOLE - d.y[I.ANKB]).toFixed(2)} m up`);
  }
});

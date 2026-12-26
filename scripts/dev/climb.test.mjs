// Climbing a rope, hanging on a ledge and pulling oneself up, at the spots of the level; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load-game.mjs';
const BR = globalThis.BR, { SUB, I, SOLE, N, G } = BR.PHYS, keys = BR.control.keys;
const level = BR.levels[0], shapes = BR.shapesOf(level), floorY = level.h - BR.FLOOR, MASS = 70;

function setup(at, polys = shapes) {
  const d = new BR.Ragdoll(MASS, at.x, at.y - SOLE), t = BR.skel.makeTargets();
  const env = { polys, ropes: [], ceiling: BR.CEILING, left: () => -level.w / 2, right: () => level.w / 2, floor: () => floorY, tx: t.tx, ty: t.ty, mus: new Float64Array(N), groundAt: (x, y) => BR.groundUnder(polys, floorY, x, y) };
  keys.left = keys.right = keys.run = keys.up = keys.down = false;
  BR.control.reset(d, env);
  const modes = new Set();
  const run = (seconds, until) => {
    for (let s = 0; s < seconds / SUB; s++) {
      for (const rope of env.ropes) BR.rope.wrap(rope, d, shapes);
      BR.reelIn(env.ropes, d, MASS, SUB, false); BR.control.update(d, env, SUB); d.step(SUB, env); modes.add(BR.control.mode());
      if (until && until()) return true;
    }
    return false;
  };
  return { d, env, run, modes };
}
/** A rope from hand A to a point given in heights above the floor. */
function hangRope(a, x, height, K) {
  const y = floorY - height, L = Math.hypot(x - a.d.x[I.HNA], y - a.d.y[I.HNA]);
  assert.equal(BR.rope.blocked(shapes, a.d.x[I.HNA], a.d.y[I.HNA], x, y), false, 'the rope can be attached');
  a.env.ropes.push(BR.makeRope(x, y, L, K * MASS * G, MASS, I.HNA));
}
const jump = () => { keys.up = true; BR.control.jump(); };
const feet = (d) => floorY - Math.max(d.y[I.ANKA], d.y[I.ANKB]) - SOLE; // height of the soles above the floor
/** The longest bone against its length: the animation must never tear a limb. */
function stretched(d) {
  let worst = 0;
  for (const [a, b] of [['SHA', 'ELA'], ['ELA', 'HNA'], ['SHB', 'ELB'], ['ELB', 'HNB'], ['HIPA', 'KNA'], ['KNA', 'ANKA'], ['HIPB', 'KNB'], ['KNB', 'ANKB'], ['SHA', 'HIPA']]) {
    const rest = Math.hypot(BR.PHYS.REST[I[a]][0] - BR.PHYS.REST[I[b]][0], BR.PHYS.REST[I[a]][1] - BR.PHYS.REST[I[b]][1]);
    worst = Math.max(worst, Math.abs(Math.hypot(d.x[I[a]] - d.x[I[b]], d.y[I[a]] - d.y[I[b]]) - rest));
  }
  return worst;
}

for (const [name, height] of [['girder', 1], ['wall', 2]]) {
  test(`jumping at the ${name} with Arrow Up held ends on top of it`, () => {
    const a = setup(level.spots[name]); a.run(0.1);
    keys.right = true; a.run(1.2); // up to the face
    jump(); let torn = 0;
    const up = a.run(5, () => { torn = Math.max(torn, stretched(a.d)); return a.modes.has('pullup') && BR.control.mode() === 'stand'; });
    assert.ok(up, [...a.modes].join(' '));
    keys.right = keys.up = false; a.run(1);
    assert.equal(BR.control.mode(), 'stand');
    assert.ok(feet(a.d) > height - 0.1, 'feet at ' + feet(a.d).toFixed(2));
    assert.ok(torn < 0.06, 'a bone is off by ' + torn.toFixed(2));
  });
}

test('a jump catches the ledge, hangs there, Arrow Up pulls up', () => {
  const a = setup(level.spots.wall); a.run(0.1); keys.right = true; a.run(1.2);
  BR.control.jump(); // Space: no key stays held
  assert.ok(a.run(2, () => BR.control.mode() === 'hang'), [...a.modes].join(' '));
  keys.right = false; a.run(2);
  assert.equal(BR.control.mode(), 'hang');
  assert.ok(Math.abs(a.d.y[I.HNA] - (floorY - 2 - 0.06)) < 0.05, 'the hand is on the edge');
  jump(); a.run(0.2); keys.up = false; a.run(2);
  assert.equal(BR.control.mode(), 'stand'); assert.ok(feet(a.d) > 1.9);
});

test('Arrow Down lets go of the ledge', () => {
  const a = setup(level.spots.wall); a.run(0.1); keys.right = true; a.run(1.2); BR.control.jump();
  assert.ok(a.run(2, () => BR.control.mode() === 'hang')); keys.right = false;
  keys.down = true; a.run(0.1); keys.down = false; a.run(3);
  assert.ok(feet(a.d) < 0.3, 'feet at ' + feet(a.d).toFixed(2));
});

test('climbing a rope up to the edge of the scaffold and over it', () => {
  const a = setup(level.spots.rope); a.run(0.1);
  hangRope(a, level.spots.rope.x - 0.65, 7.6, 400);
  jump();
  const up = a.run(20, () => a.modes.has('pullup') && BR.control.mode() === 'stand');
  keys.up = false; a.run(1);
  assert.ok(up, [...a.modes].join(' ') + ' feet at ' + feet(a.d).toFixed(2));
  assert.ok(feet(a.d) > 6.4, 'feet at ' + feet(a.d).toFixed(2));
});

for (const [name, K] of [['normal', 400], ['elastic', 4]]) {
  test(`climbing a free ${name} rope goes up, Arrow Down goes down again`, () => {
    const a = setup(level.spots.tower); a.run(0.1);
    hangRope(a, level.spots.tower.x, 9, K);
    jump(); a.run(12); keys.up = false;
    const high = feet(a.d);
    assert.ok(high > 5.5, 'climbed to ' + high.toFixed(2));
    a.run(3); assert.ok(feet(a.d) > high - 1.5, 'stays up: ' + feet(a.d).toFixed(2));
    keys.down = true; a.run(8); keys.down = false; a.run(1);
    assert.ok(feet(a.d) < 1, 'let down to ' + feet(a.d).toFixed(2));
  });
}

test('on a rope Arrow Up jumps first, and back on the ground the figure stands', () => {
  const a = setup(level.spots.tower); a.run(0.1);
  hangRope(a, level.spots.tower.x + 3, 6, 4);
  jump(); a.run(0.1);
  assert.equal(BR.control.mode(), 'stand', 'still going into the knees');
  a.run(1); keys.up = false;
  assert.ok(a.modes.has('climb'), [...a.modes].join(' '));
  keys.down = true; a.run(8); keys.down = false; a.run(3);
  assert.equal(BR.control.mode(), 'stand'); assert.ok(feet(a.d) < 0.1);
});

test('the height ladder: every block up to the highest catchable edge is climbed, the last is too high', () => {
  for (const [name, height] of [['block3', 3], ['block375', 3.75], ['tooHigh', 4.5]]) {
    const a = setup(level.spots[name]); a.run(0.1); keys.right = true; a.run(1.2); jump(); a.run(3);
    keys.right = keys.up = false;
    assert.equal(a.modes.has('pullup'), name !== 'tooHigh', name + ' ' + [...a.modes].join(' '));
  }
});

test('walking off an edge does not catch it behind one\'s back', () => {
  const a = setup(level.spots.ledge); keys.right = true; a.run(3); keys.right = false;
  assert.ok(a.modes.has('air') && !a.modes.has('hang'), [...a.modes].join(' '));
});

test('the same climb twice gives the same result', () => {
  const play = () => { const a = setup(level.spots.wall); a.run(0.1); keys.right = true; a.run(1.2); jump(); a.run(4); keys.right = keys.up = false; return Array.from(a.d.x).concat(Array.from(a.d.y)); };
  assert.deepEqual(play(), play());
});

// jumping at an edge from any distance, not only from right at the face
const block = (h) => [BR.polygon.box({ x0: 0, y0: floorY - h, x1: 8, y1: floorY })];
/** Walk towards a block of height h from `dist` before its face, jump with the direction held. Returns whether one ends up on top, and the worst bone. */
function jumpAt(h, dist, run) {
  const a = setup({ x: -dist, y: floorY }, []); // none of the level: set up in open space, then the block alone
  a.env.polys = block(h); a.env.groundAt = (x, y) => BR.groundUnder(a.env.polys, floorY, x, y);
  a.run(0.1); keys.right = true; keys.run = !!run; a.run(0.15); BR.control.jump();
  let top = false, torn = 0;
  a.run(4, () => {
    const m = BR.control.mode();
    if (m === 'hang') keys.right = false;
    if (m === 'hang' || m === 'pullup') torn = Math.max(torn, stretched(a.d));
    if (m === 'stand' && a.d.y[I.HIPA] < floorY - h - 0.5) { top = true; keys.right = false; }
  });
  if (!top && BR.control.mode() === 'hang') { keys.right = false; BR.control.jump(); a.run(3); top = BR.control.mode() === 'stand' && a.d.y[I.HIPA] < floorY - h - 0.5; }
  keys.right = keys.run = false;
  return { top, torn };
}
for (const [run, heights, dists] of [[false, [0.75, 1.5, 2, 2.5], [0.3, 0.5, 0.8, 1.1]], [true, [0.75, 1.5], [0.3, 0.5, 0.8]]]) {
  test(`${run ? 'running' : 'walking'} up and jumping at an edge ends on top of it, from any distance`, () => {
    for (const h of heights) {
      for (const dist of dists) {
        const r = jumpAt(h, dist, run);
        assert.ok(r.top, `height ${h} from ${dist}`);
        assert.ok(r.torn < 0.06, `height ${h} from ${dist}: a bone is off by ${r.torn.toFixed(2)}`);
      }
    }
  });
}

test('an edge out of reach stays out of reach', () => {
  for (const dist of [0.3, 0.8, 1.5]) assert.equal(jumpAt(4.5, dist).top, false, 'from ' + dist);
});

test('beside the girder on its post the figure neither flickers between standing and limp nor hangs in the notch', () => {
  const x = -level.w / 2 + 412.15, a = setup({ x, y: floorY - 3.98 }); // the legs below the top of the girder, the hips above it
  hangRope(a, -level.w / 2 + 413.65, 11, 0);
  let last = BR.control.mode(), changes = 0;
  a.run(3, () => { if (BR.control.mode() !== last) { changes++; last = BR.control.mode(); } });
  assert.ok(changes < 8, changes + ' changes of state');
  assert.equal(BR.ledge.is(a.env, -level.w / 2 + 411.25, floorY - 4, 1), false, 'the notch');
  assert.equal(BR.ledge.is(a.env, -level.w / 2 + 411.25, floorY - 4.75, 1), true, 'the top');
});

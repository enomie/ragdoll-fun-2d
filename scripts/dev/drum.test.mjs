// Jumping onto a swinging load: a jump from the block beside the cable drum; run with npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load-game.mjs';
const BR = globalThis.BR, { SUB, I, N } = BR.PHYS;

test('coming down on the edge of the cable drum, legs still beside it, does not tear the figure apart', () => {
  const level = BR.levels[0], floorY = level.h - BR.FLOOR, keys = BR.control.keys;
  const view = { left: -level.w / 2, right: level.w / 2, floorY, floorMat: level.floor, ceiling: BR.CEILING, aim: { on: false } };
  const world = BR.world.make(view); world.setLevel(level);
  const drum = level.hangs.find((h) => h.load === 'drum' && Math.abs(h.x - view.left - 168) < 1);
  for (const k in keys) keys[k] = false;
  world.state.spot = { x: drum.x + 4.81, y: floorY - 2 }; world.reset();
  // the drum at rest, as it is after a while
  const s = drum.state, y0 = drum.y + drum.drop + BR.mounts.PIVOT;
  Object.assign(s, { x0: drum.x, px0: drum.x, x1: drum.x, px1: drum.x, y0, py0: y0, y1: y0 + s.com, py1: y0 + s.com });
  const d = world.state.doll, hips = () => (d.x[I.HIPA] + d.x[I.HIPB]) / 2;
  if (d.face !== -1) { d.flip(hips()); BR.control.reset(d, world.state.env); }
  keys.left = true;
  let jumped = false, fastest = 0;
  for (let t = 0; t < 2; t += SUB) {
    if (!jumped && hips() <= drum.x + 4.3) { BR.control.jump(); jumped = true; }
    world.tick();
    if (BR.control.mode() !== 'stand' && BR.control.mode() !== 'air') keys.left = false;
    if (t > 0.6) for (let i = 0; i < N; i++) fastest = Math.max(fastest, Math.hypot(d.x[i] - d.ox[i], d.y[i] - d.oy[i]) / SUB);
  }
  keys.left = false;
  assert.ok(fastest < 30, 'a part moved at ' + fastest.toFixed(0) + ' m/s');
});

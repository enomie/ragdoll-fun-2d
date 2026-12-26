// Obstacles that come and go while the game runs, and a load that breaks; run with npm test.
import './load-game.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const BR = globalThis.BR;

const box = (x, mat) => BR.obstacles.of(BR.polygon.box({ x0: x, y0: 0, x1: x + 1, y1: 1 }), mat);

test('a world keeps its lists in step when obstacles are added, hidden and removed', () => {
  const weight = box(0, 'concrete'), world = BR.obstacles.make([box(2, 'wood'), box(4, 'mud')], [weight]);
  const { shapes, solids, soft, walk } = world, ink = box(6, 'metal'), puddle = box(8, 'mud');
  assert.deepEqual([shapes.length, solids.length, soft.length, walk.length], [2, 1, 1, 2]);
  world.add(ink); world.add(puddle);
  assert.ok(solids.includes(ink) && walk.includes(ink) && soft.includes(puddle) && !walk.includes(puddle));
  world.hide(weight); assert.ok(!walk.includes(weight)); world.show(weight); assert.ok(walk.includes(weight));
  world.remove(weight); world.remove(ink); world.remove(puddle);
  assert.deepEqual([shapes.length, solids.length, soft.length, walk.length], [2, 1, 1, 1], 'nothing else went with them');
});

test('a load that breaks leaves the hook, lets the ropes on it go and is whole again after a reset', () => {
  const hang = { x: 0, y: 0, drop: 2, load: 'crate' }, rope = { on: true, hang, onLoad: true }, onHook = { on: true, hang, onLoad: false };
  BR.mounts.decks([hang]); BR.mounts.reset([hang], BR.PHYS.SUB);
  BR.mounts.shatter(hang, [rope, onHook]);
  assert.ok(hang.load === 'hook' && !hang.deck && !rope.on && onHook.on);
  BR.mounts.step([hang], [], BR.PHYS.SUB);
  assert.equal(BR.mounts.decks([hang]).length, 1);
  assert.equal(hang.load, 'crate');
});

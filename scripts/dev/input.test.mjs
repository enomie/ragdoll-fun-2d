// The arrow buttons on the screen (input.js): tapped and at once held, one runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BR } from './load-game.mjs';

/** Plays [name, down, ms] at the buttons and gives the keys held after each. */
function play(events) {
  const held = new Set();
  const pad = BR.input.doubleTap((name, down) => { if (down) held.add(name); else held.delete(name); });
  return events.map(([name, down, time]) => { pad(name, down, time); return [...held].sort().join(' '); });
}

test('a tap and at once a hold runs until it is let go', () => {
  assert.deepEqual(play([['left', true, 0], ['left', false, 100], ['left', true, 200], ['left', false, 3000]]), ['left', '', 'left run', '']);
});

test('a late second press, a long first one or another button only walk', () => {
  assert.equal(play([['left', true, 0], ['left', false, 100], ['left', true, 900]])[2], 'left');
  assert.equal(play([['left', true, 0], ['left', false, 900], ['left', true, 1000]])[2], 'left');
  assert.equal(play([['left', true, 0], ['left', false, 100], ['right', true, 200]])[2], 'right');
});

test('the run goes on while any double tapped button is held', () => {
  const held = play([['up', true, 0], ['up', false, 100], ['right', true, 120], ['right', false, 200], ['up', true, 250], ['right', true, 300], ['up', false, 2000], ['right', false, 2100]]);
  assert.deepEqual(held.slice(-3), ['right run up', 'right run', '']);
});

test('run on the buttons is Shift', () => {
  BR.control.press('run', true); assert.ok(BR.control.keys.run);
  BR.control.press('run', false); assert.ok(!BR.control.keys.run);
});

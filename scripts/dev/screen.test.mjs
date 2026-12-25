// The browser controls around the game (screen.js): which keys the browser must not act on, and keys meant for the browser not reaching the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import './stub-listeners.mjs';
import '../../src/js/screen.js';
const BR = globalThis.BR;
const key = (k, mods) => Object.assign({ key: k }, mods);

test('zoom shortcuts are always swallowed', () => {
  for (const k of ['+', '-', '=', '0']) assert.ok(BR.screen.swallows(key(k, { ctrlKey: true }), false));
});

test('other browser shortcuts are swallowed while immersive only', () => {
  for (const e of [key('r', { metaKey: true }), key('f', { ctrlKey: true }), key('ArrowLeft', { altKey: true }), key('F5')]) {
    assert.ok(BR.screen.swallows(e, true), e.key);
    assert.ok(!BR.screen.swallows(e, false), e.key);
  }
});

test('the keys of the game and of the developer are left alone', () => {
  for (const k of ['ArrowLeft', 'ArrowUp', ' ', 'Shift', 'r', 'c', 'Escape', 'F11', 'F12']) assert.ok(!BR.screen.swallows(key(k), true), k);
});

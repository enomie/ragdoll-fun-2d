/* Ragdoll Fun — the keys of the character: arrow keys, Shift and Space, and the arrow buttons on the screen. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { keys } = BR.controlParts;

  function setKey(e, down) {
    const k = e.key;
    if (down && (e.ctrlKey || e.metaKey || e.altKey || (BR.screen && BR.screen.blocked()))) return; // a browser shortcut, or the game stands still
    if (k === 'ArrowLeft') keys.left = down;
    else if (k === 'ArrowRight') keys.right = down;
    else if (k === 'Shift') keys.run = down;
    else if (k === 'ArrowDown') keys.down = down;
    else if (k === 'ArrowUp') { keys.up = down; if (down && !e.repeat) BR.control.jump(); }
    else if (k === ' ' && down && !e.repeat) BR.control.jump();
    else return;
    if (k !== 'Shift') e.preventDefault(); // no page scroll, no button activation by Space
  }
  const PRESS_KEYS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', run: 'Shift' };
  /** A button on the screen: the same as holding that arrow key, run the same as holding Shift. */
  function press(name, down) { setKey({ key: PRESS_KEYS[name], preventDefault: function () {} }, down); }
  root.addEventListener('keydown', function (e) { setKey(e, true); });
  root.addEventListener('keyup', function (e) { setKey(e, false); });
  function releaseKeys() { keys.left = keys.right = keys.run = keys.up = keys.down = false; }
  root.addEventListener('blur', releaseKeys);

  Object.assign(BR.controlParts, { press, releaseKeys });
})(typeof window !== 'undefined' ? window : globalThis);

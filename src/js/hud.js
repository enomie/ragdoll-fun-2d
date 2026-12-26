/* Ragdoll Fun — HUD: what the buttons on the screen show (index.html). What they do: input.js. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const ATTACH = ['btn-attach-right', 'btn-attach-left']; // by slot, as the ropes of the world
  const ropeTypeButtons = () => Array.from(document.getElementsByName('rope-type')); // normal, elastic
  const pads = () => Array.prototype.slice.call(document.querySelectorAll('[data-press]'));

  function label(el, key) { el.title = BR.t(key); el.setAttribute('aria-label', el.title); }

  const PRESS_LABELS = { left: 'hud.walkLeft', right: 'hud.walkRight', up: 'hud.jump', down: 'hud.crouch' };
  /** Show what the buttons do now. S: the state of the world (world.js), view.aim: the rope being aimed. */
  function update(S, view) {
    // each hand has one slot in the bar: attach while it is free, cut once its rope is on
    ATTACH.forEach(function (id, k) {
      const b = document.getElementById(id);
      const aiming = view.aim.on && view.aim.slot === k;
      b.classList.toggle('aiming', aiming);
      label(b, aiming ? 'hud.cancel' : k ? 'hud.attachLeft' : 'hud.attachRight');
      b.hidden = S.ropes[k].on;
    });
    document.getElementById('btn-cut-right').hidden = !S.ropes[0].on;
    document.getElementById('btn-cut-left').hidden = !S.ropes[1].on;
    label(document.getElementById('btn-cut-right'), 'hud.cutRight');
    label(document.getElementById('btn-cut-left'), 'hud.cutLeft');
    const ropeTypes = ropeTypeButtons();
    ropeTypes[S.elastic ? 1 : 0].checked = true;
    ropeTypes.forEach(function (r) { const key = r.value === 'elastic' ? 'hud.elastic' : 'hud.normal'; label(r.parentNode, key); r.setAttribute('aria-label', BR.t(key)); });
    const lang = document.getElementById('btn-lang');
    lang.textContent = BR.getLang().toUpperCase();
    label(lang, 'hud.language');
    // icon buttons: their text is only the label (tooltip, screen reader)
    const sound = document.getElementById('btn-sound'), muted = BR.audio.muted();
    sound.classList.toggle('muted', muted);
    label(sound, muted ? 'hud.soundOff' : 'hud.soundOn');
    label(document.getElementById('btn-reset'), 'hud.reset');
    pads().forEach(function (b) { label(b, PRESS_LABELS[b.getAttribute('data-press')]); });
  }

  let craneShown = ''; // state of the crane button
  let hookShown = null;
  /** The hook button: shown while a crane is driven, off while there is nothing to release or take. */
  function updateHook(hangs) {
    const state = BR.craneControl.hookState(hangs);
    if (state === hookShown) return;
    hookShown = state;
    const b = document.getElementById('btn-hook');
    b.hidden = !state; b.disabled = state === 'none';
    if (state) label(b, state === 'release' ? 'hud.release' : 'hud.hookOn');
  }

  /** The crane button shows up at the foot of a crane and while one is driven. */
  function updateCrane(hangs, doll, floorY) {
    updateHook(hangs);
    const on = !!BR.craneControl.active(), state = on ? 'on' : BR.craneControl.near(hangs, doll, floorY) ? 'near' : 'away';
    if (state === craneShown) return;
    craneShown = state;
    const b = document.getElementById('btn-crane');
    b.hidden = state === 'away'; b.setAttribute('aria-pressed', on);
    label(b, on ? 'hud.craneOff' : 'hud.craneOn');
  }

  /** After a change of language: the crane button takes its label anew at the next frame. */
  function relabel() { craneShown = ''; hookShown = null; }

  BR.hud = { update, updateCrane, relabel, ATTACH, ropeTypeButtons, pads };
})(typeof window !== 'undefined' ? window : globalThis);

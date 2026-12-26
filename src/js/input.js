/* Ragdoll Fun — input: pointer on the level, keys of the game and the buttons on the screen; each calls an action of game.js.
 * The arrow keys and Space go to the character (control/). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  /** game: { canvas, view, world, toWorld(event), reset(), toggleRope(slot), cutRope(slot), attachRope(x, y), setElastic(on), toggleSound(), toggleCrane(), toggleLang() } */
  function bind(game) {
    const cv = game.canvas, view = game.view, world = game.world, S = world.state;

    cv.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return; // only the main button (or a finger) plays
      const p = game.toWorld(e);
      if (view.aim.on) { game.attachRope(p.x, p.y); e.preventDefault(); return; }
      if (world.toggleFlap(p.x, p.y)) { e.preventDefault(); return; } // the flap of a hopper
      if (world.grab(p.x, p.y)) { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ } }
      e.preventDefault();
    });
    cv.addEventListener('pointermove', function (e) {
      const p = game.toWorld(e);
      if (view.aim.on) world.aimAt(p.x, p.y);
      world.drag(p.x, p.y);
    });
    cv.addEventListener('pointerup', world.release); cv.addEventListener('pointercancel', world.release);

    const click = (id, action) => document.getElementById(id).addEventListener('click', function () { action(); this.blur(); });
    click('btn-reset', game.reset);
    BR.hud.ATTACH.forEach(function (id, k) { click(id, () => game.toggleRope(k)); });
    click('btn-cut-right', () => game.cutRope(0));
    click('btn-cut-left', () => game.cutRope(1));
    BR.hud.ropeTypeButtons().forEach(function (r) { r.addEventListener('change', function () { game.setElastic(r.value === 'elastic'); r.blur(); }); }); // blur: the arrow keys walk, they do not change the choice
    click('btn-sound', game.toggleSound);
    click('btn-crane', game.toggleCrane);
    click('btn-lang', game.toggleLang);

    root.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || BR.screen.blocked()) return; // Cmd+R reloads, it does not also reset
      if (e.key === 'm' || e.key === 'M') game.toggleSound();
      if (e.key === 'n' || e.key === 'N') game.reset();
      // L and R do what the button of that hand does: attach its rope (again: cancel), or cut it
      const hand = e.key === 'r' || e.key === 'R' ? 0 : e.key === 'l' || e.key === 'L' ? 1 : -1;
      if (hand >= 0 && !e.repeat) { if (S.ropes[hand].on) game.cutRope(hand); else game.toggleRope(hand); }
      // at the foot of a crane C takes its control, elsewhere it attaches a rope
      if ((e.key === 'c' || e.key === 'C') && !e.repeat && !view.aim.on && game.toggleCrane()) return;
      if (e.key === 'Escape') BR.craneControl.off();
      if (e.key === 'c' || e.key === 'C') { const k = view.aim.on ? view.aim.slot : world.freeHand(); if (k >= 0) game.toggleRope(k); } // the first free hand
      if (e.key === 't' || e.key === 'T') game.setElastic(!S.elastic);
      if (e.key === 'x' || e.key === 'X') game.cutRope(0);
      if (e.key === 'z' || e.key === 'Z') game.cutRope(1);
      if (e.key === 'Escape' && view.aim.on) game.toggleRope(view.aim.slot);
    });

    // arrow buttons: held as long as the finger (or mouse button) is down, several at once
    BR.hud.pads().forEach(function (b) {
      const name = b.getAttribute('data-press');
      const lift = function () { if (!b.classList.contains('pressed')) return; b.classList.remove('pressed'); BR.control.press(name, false); };
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        if (e.button > 0) return;
        try { b.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ }
        b.classList.add('pressed'); BR.control.press(name, true);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, lift);
    });
  }

  BR.input = { bind };
})(typeof window !== 'undefined' ? window : globalThis);

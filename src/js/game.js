/* Ragdoll Fun — the game on the page: the screen, the loop and the actions of the player. The simulation is world.js, the camera camera.js,
 * buttons hud.js and input.js. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB } = BR.PHYS;
  const levels = BR.levels; // levels.js
  const cv = document.getElementById('view'), ctx = cv.getContext('2d');
  const view = { w: 1, h: 1, dpr: 1, ppm: 1, left: -20, right: 20, levelW: 40, levelH: BR.LEVEL_H, viewH: BR.VIEW_H, camX: 0, camY: 0, zoom: 1, ceiling: BR.CEILING, facades: null, mounts: null, hangs: null, signs: null, floorY: 15.4, floorMat: 'earth', aim: { on: false, x: 0, y: 0, elastic: true, slot: 0, hold: 0, blocked: false } };
  const world = BR.world.make(view);
  const S = Object.assign(world.state, { acc: 0, last: 0, level: 0, speed: 1, paused: false });

  function resize() {
    view.dpr = Math.min(root.devicePixelRatio || 1, 2);
    view.w = root.innerWidth; view.h = root.innerHeight;
    cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
    view.ppm = (view.h / view.viewH) * view.zoom;
    // the ground on the screen frames the bottom buttons: as much of it above them as there is screen below them
    const tile = document.querySelector('#pad-walk button').getBoundingClientRect();
    view.groundPx = view.h - tile.top + (view.h - tile.bottom);
  }

  function setLevel(i) {
    S.level = ((i % levels.length) + levels.length) % levels.length;
    const lv = levels[S.level];
    view.levelW = lv.w; view.levelH = lv.h; view.left = -lv.w / 2; view.right = lv.w / 2; view.floorY = lv.h - BR.FLOOR; view.floorMat = lv.floor || 'earth'; view.facades = lv.facades || null; view.mounts = lv.mounts || null; view.hangs = lv.hangs || null; view.signs = lv.signs || null; S.spot = null;
    world.setLevel(lv); resize(); reset(); updateCamera(true);
  }

  const updateCamera = (snap, dt) => BR.camera.update(view, S.doll, snap, dt);
  const updateHud = () => BR.hud.update(S, view);

  /** Start again at a test spot of the level (levels.js), or at its start. */
  function start(spot) { const spots = world.level().spots; S.spot = (spots && spots[spot]) || null; reset(); }

  function reset() {
    world.reset();
    S.acc = 0;
    updateHud();
    updateCamera(true);
  }

  // what the player does
  const act = (change) => (...args) => { change(...args); updateHud(); };
  const toggleCrane = () => BR.craneControl.toggle(world.level().hangs, S.doll, view.floorY);
  const hookLoad = () => BR.craneControl.hook(world.level().hangs, S.ropes);
  function toWorld(e) { return { x: (e.clientX - view.w / 2) / view.ppm + view.camX, y: e.clientY / view.ppm + view.camY }; }
  BR.input.bind({
    canvas: cv, view, world, toWorld, reset, toggleCrane, hookLoad,
    attachRope: act(world.attachRope), toggleRope: act(world.toggleRope), cutRope: act(world.cutRope), setElastic: act(world.setElastic),
    toggleSound: act(() => BR.audio.setMuted(!BR.audio.muted())),
    toggleLang: act(() => { BR.nextLang(); BR.hud.relabel(); BR.screen.relabel(); }),
  });
  root.addEventListener('resize', resize);

  /** Play what happened, panned by where it is on the screen. */
  function playEvent(kind, mat, strength, x) { BR.audio.play(mat, kind, strength, (x - view.camX) / (view.w / view.ppm / 2)); }

  /** A view of w x h pixels that shows `metres` of height (less where it is narrow) with the ragdoll in the middle (test tools). */
  function viewFor(w, h, dpr, metres) {
    const ppm = Math.min(h, w / 0.6) / metres, c = S.doll.com();
    return Object.assign({}, view, { w, h, dpr, ppm, camX: c.x, camY: c.y - h / ppm / 2 });
  }

  function frame(t) {
    root.requestAnimationFrame(frame);
    const dt = Math.min((t - S.last) / 1000 || 0, 0.05); S.last = t;
    if (S.paused) return;
    if (BR.screen.blocked()) { if (S.grab >= 0) world.release(); return; } // held upright: the game stands still
    S.acc += dt * S.speed;
    while (S.acc >= SUB) { S.acc -= SUB; world.tick(); }
    world.events.drain(playEvent);
    const sand = world.sand(), hopper = sand.hoppers[0];
    BR.audio.pour(sand.poured() / 4, hopper ? (hopper.x - view.camX) / (view.w / view.ppm / 2) : 0);
    BR.hud.updateCrane(world.level().hangs, S.doll, view.floorY);
    updateCamera(false, dt);
    world.draw(ctx, view);
  }

  let spot = null;
  try { // test tools (dev.js): ?spot=<name>, ?zoom=<n>, ?slow=<n>, ?storeys=<n> (how many storeys of height the screen shows)
    const url = new URLSearchParams(root.location.search);
    spot = url.get('spot');
    view.viewH = (parseFloat(url.get('storeys')) || 0) * BR.STOREY || BR.VIEW_H;
    view.zoom = Math.max(1, parseFloat(url.get('zoom')) || 1);
    S.speed = 1 / Math.max(1, parseFloat(url.get('slow')) || 1);
  } catch (_) { /* old browsers */ }
  setLevel(0);
  if (spot) start(spot);
  root.requestAnimationFrame(frame);
  BR.game = { reset, start, setLevel, tick: world.tick, draw: world.draw, viewFor, S, view };
})(typeof window !== 'undefined' ? window : globalThis);

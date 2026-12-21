/* Ragdoll Fun — game loop, input, world setup. Physics is deterministic: fixed 480 Hz sub-steps (BR.PHYS.SUB). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB, I, N, G } = BR.PHYS;

  const levels = BR.levels; // levels.js
  const MASS = 70;          // kg
  const ROPE_K = { elastic: 4 * MASS * G, normal: 400 * MASS * G }; // rope constant (N) per rope type: elastic static stretch = L/4, normal practically none
  const ROPE_MIN = 0.5;     // m, shortest rope
  const GRAB_R = 0.7;       // m, how close a pointer must be to grab a body part

  const cv = document.getElementById('view'), ctx = cv.getContext('2d');
  const view = { w: 1, h: 1, dpr: 1, ppm: 1, left: -20, right: 20, levelW: 40, levelH: 16, camX: 0, camY: 0, zoom: 1, floorY: 15.4, floorMat: 'earth', aim: { on: false, x: 0, y: 0, elastic: true, slot: 0, hold: 0, blocked: false } };
  let level = levels[0];
  let shapes = []; // all obstacles of the level as polygons: every platform box, then the level's polys [{ x: [], y: [] }]. The ragdoll and the rope collide with them.
  const S = { doll: null, ropes: [], env: null, acc: 0, last: 0, grab: -1, tx: 0, ty: 0, level: 0, elastic: true, spot: null, speed: 1, paused: false };

  function resize() {
    view.dpr = Math.min(root.devicePixelRatio || 1, 2);
    view.w = root.innerWidth; view.h = root.innerHeight;
    cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
    view.ppm = (view.h / view.levelH) * view.zoom;
  }

  function setLevel(i) {
    S.level = ((i % levels.length) + levels.length) % levels.length;
    const lv = levels[S.level];
    view.levelW = lv.w; view.levelH = lv.h; view.left = -lv.w / 2; view.right = lv.w / 2; view.floorY = lv.h - BR.FLOOR; view.floorMat = lv.floor || 'earth'; S.spot = null;
    level = lv; shapes = BR.shapesOf(lv); resize(); reset(); updateCamera(true);
  }

  function groundAt(x, y) { return BR.groundUnder(shapes, view.floorY, x, y); }

  /** Start again at a test spot of the level (levels.js), or at its start. */
  function start(spot) { S.spot = (level.spots && level.spots[spot]) || null; reset(); }

  function reset() {
    view.aim.on = false;
    // one rope slot per hand; the ragdoll starts standing on its platform without ropes, they are attached on demand
    const ropes = [BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNA), BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNB)];
    ropes[0].on = ropes[1].on = false;
    const at = S.spot || level.start, d = new BR.Ragdoll(MASS, at.x, at.y - BR.PHYS.SOLE);
    S.doll = d; S.ropes = ropes; S.grab = -1; S.acc = 0;
    const tg = BR.skel.makeTargets();
    S.env = {
      ropes, shapes, polys: shapes, left: () => view.left, right: () => view.right, floor: () => view.floorY,
      tx: tg.tx, ty: tg.ty, mus: new Float64Array(N), groundAt,
    };
    BR.control.reset(d, S.env);
    updateHud();
    updateCamera(true);
  }

  // camera: scrolls only when the ragdoll would leave the screen (dead zone: 70 % of the width), clamped to the level; a level narrower than the screen stays centred.
  // Magnified (test tools, view.zoom > 1) it keeps the ragdoll in the middle, in both directions.
  function updateCamera(snap, dt) {
    const half = view.w / view.ppm / 2, c = S.doll ? S.doll.com() : { x: 0, y: 0 };
    if (view.zoom > 1) { view.camX = c.x; view.camY = c.y - view.h / view.ppm / 2; return; }
    const lim = view.levelW / 2 - half, dz = snap ? 0 : half * 0.7;
    let tgt = view.camX;
    if (c.x > tgt + dz) tgt = c.x - dz; else if (c.x < tgt - dz) tgt = c.x + dz;
    tgt = lim <= 0 ? 0 : Math.max(-lim, Math.min(lim, tgt));
    view.camX = snap ? tgt : view.camX + (tgt - view.camX) * Math.min(1, dt * 8);
    view.camY = 0;
  }

  function toWorld(e) { return { x: (e.clientX - view.w / 2) / view.ppm + view.camX, y: e.clientY / view.ppm + view.camY }; }

  /** The first hand without a rope (hand A, the one turned to the screen, first), or -1. */
  function freeHand() { for (let k = 0; k < S.ropes.length; k++) if (!S.ropes[k].on) return k; return -1; }

  function updateHud() {
    const attach = document.getElementById('btn-rope');
    attach.textContent = BR.t(view.aim.on ? 'hud.cancel' : 'hud.attach');
    attach.disabled = !view.aim.on && freeHand() < 0;
    document.getElementById('btn-cut-right').hidden = !S.ropes[0].on;
    document.getElementById('btn-cut-left').hidden = !S.ropes[1].on;
    document.getElementById('btn-rope-type').textContent = BR.t(S.elastic ? 'hud.elastic' : 'hud.normal');
    document.getElementById('hint').textContent = BR.t(view.aim.on ? 'hud.aim' : 'hud.hint');
  }

  /** The player clicked the loose end: the rope hangs from the aimed hand to (x, y), as long as that distance. */
  function attachRope(x, y) {
    const d = S.doll, k = view.aim.slot, hold = S.ropes[k].hold;
    if (BR.rope.blocked(shapes, d.x[hold], d.y[hold], x, y)) return; // not through an obstacle
    const L = Math.max(ROPE_MIN, Math.hypot(x - d.x[hold], y - d.y[hold]));
    const rope = BR.makeRope(x, y, L, S.elastic ? ROPE_K.elastic : ROPE_K.normal, MASS, hold);
    rope.elastic = S.elastic; S.ropes[k] = rope; view.aim.on = false; updateHud();
  }

  /** Attach: start aiming from the first free hand; while aiming: cancel. */
  function toggleRope() {
    if (view.aim.on) { view.aim.on = false; } else {
      const k = freeHand();
      if (k < 0) return;
      const d = S.doll, h = S.ropes[k].hold;
      view.aim.on = true; view.aim.slot = k; view.aim.hold = h; // slot = hand index, hold = its particle
      view.aim.x = d.x[h]; view.aim.y = d.y[h] - 3; view.aim.blocked = BR.rope.blocked(shapes, d.x[h], d.y[h], view.aim.x, view.aim.y);
    }
    updateHud();
  }

  /** Cut the rope on one hand: slot 0 = right hand (hand A), 1 = left hand (hand B). While aiming: cancel. */
  function cutRope(slot) {
    if (view.aim.on) { toggleRope(); return; }
    S.ropes[slot].on = false; updateHud();
  }

  cv.addEventListener('pointerdown', function (e) {
    const p = toWorld(e), d = S.doll;
    if (view.aim.on) { attachRope(p.x, p.y); e.preventDefault(); return; }
    let best = -1, bd = GRAB_R;
    for (let i = 0; i < N; i++) { const r = Math.hypot(d.x[i] - p.x, d.y[i] - p.y); if (r < bd) { bd = r; best = i; } }
    S.grab = best; S.tx = p.x; S.ty = p.y; BR.control.setHold(best >= 0);
    if (best >= 0) { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ } }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) {
    const p = toWorld(e);
    if (view.aim.on) {
      const d = S.doll, h = view.aim.hold;
      view.aim.x = p.x; view.aim.y = p.y; view.aim.blocked = BR.rope.blocked(shapes, d.x[h], d.y[h], p.x, p.y);
    }
    if (S.grab >= 0) { S.tx = p.x; S.ty = p.y; }
  });
  const release = function () { S.grab = -1; BR.control.setHold(false); };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

  document.getElementById('btn-reset').addEventListener('click', function () { reset(); this.blur(); });
  document.getElementById('btn-rope').addEventListener('click', function () { toggleRope(); this.blur(); });
  document.getElementById('btn-cut-right').addEventListener('click', function () { cutRope(0); this.blur(); });
  document.getElementById('btn-cut-left').addEventListener('click', function () { cutRope(1); this.blur(); });
  document.getElementById('btn-rope-type').addEventListener('click', function () { S.elastic = view.aim.elastic = !S.elastic; updateHud(); this.blur(); });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'r' || e.key === 'R') reset();
    if (e.key === 'n' || e.key === 'N') setLevel(S.level + 1);
    if (e.key === 'c' || e.key === 'C') toggleRope();
    if (e.key === 't' || e.key === 'T') document.getElementById('btn-rope-type').click();
    if (e.key === 'x' || e.key === 'X') cutRope(0);
    if (e.key === 'z' || e.key === 'Z') cutRope(1);
    if (e.key === 'Escape' && view.aim.on) toggleRope();
  });
  root.addEventListener('resize', resize);

  /** One physics sub-step of the whole game. */
  function tick() {
    const d = S.doll;
    if (S.grab >= 0) { // pull the grabbed part towards the pointer (Verlet turns the position change into velocity)
      const g = S.grab; d.x[g] += (S.tx - d.x[g]) * 0.04; d.y[g] += (S.ty - d.y[g]) * 0.04;
    }
    for (let k = 0; k < S.ropes.length; k++) BR.rope.wrap(S.ropes[k], d, shapes);
    BR.reelIn(S.ropes, d, MASS, SUB);
    BR.control.update(d, S.env, SUB);
    d.step(SUB, S.env);
  }

  function draw(context, of) { BR.drawScene(context, of, S.doll, S.ropes, shapes); }

  /** A view of w x h pixels that shows `metres` of height (less where it is narrow) with the ragdoll in the middle (test tools). */
  function viewFor(w, h, dpr, metres) {
    const ppm = Math.min(h, w / 0.6) / metres, c = S.doll.com();
    return Object.assign({}, view, { w, h, dpr, ppm, camX: c.x, camY: c.y - h / ppm / 2 });
  }

  function frame(t) {
    root.requestAnimationFrame(frame);
    const dt = Math.min((t - S.last) / 1000 || 0, 0.05); S.last = t;
    if (S.paused) return;
    S.acc += dt * S.speed;
    while (S.acc >= SUB) { S.acc -= SUB; tick(); }
    updateCamera(false, dt);
    draw(ctx, view);
  }

  let q = 0, spot = null;
  try { // ?level=<index>; test tools (dev.js): ?spot=<name>, ?zoom=<n>, ?slow=<n>
    const url = new URLSearchParams(root.location.search);
    q = parseInt(url.get('level'), 10) || 0; spot = url.get('spot');
    view.zoom = Math.max(1, parseFloat(url.get('zoom')) || 1);
    S.speed = 1 / Math.max(1, parseFloat(url.get('slow')) || 1);
  } catch (_) { /* old browsers */ }
  setLevel(q);
  if (spot) start(spot);
  root.requestAnimationFrame(frame);
  BR.game = { reset, start, setLevel, tick, draw, viewFor, S, view };
})(typeof window !== 'undefined' ? window : globalThis);

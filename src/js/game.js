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
  const view = { w: 1, h: 1, dpr: 1, ppm: 1, left: -20, right: 20, levelW: 40, levelH: BR.LEVEL_H, viewH: BR.VIEW_H, camX: 0, camY: 0, zoom: 1, ceiling: BR.CEILING, facades: null, mounts: null, hangs: null, time: 0, floorY: 15.4, floorMat: 'earth', aim: { on: false, x: 0, y: 0, elastic: true, slot: 0, hold: 0, blocked: false } };
  let level = levels[0];
  let shapes = []; // everything of the level as polygons (BR.shapesOf), for drawing
  let solids = [], soft = []; // the obstacles the ragdoll and the rope collide with; the volumes to wade in (mud)
  const events = BR.soundEvents.make();
  let shards = null, sand = null, mud = null;
  let struck = 0; // grains that hit the ragdoll lately
  const KNOCK = 12; // that many at once knock it over
  const HIT_SPEED = [1.5, 8], HIT_PAUSE = 0.1; // m/s of a body hit: faintest heard and loudest; s until the next one
  const S = { hitWait: 0, wet: false, time: 0, doll: null, ropes: [], env: null, acc: 0, last: 0, grab: -1, tx: 0, ty: 0, level: 0, elastic: true, spot: null, speed: 1, paused: false };

  function resize() {
    view.dpr = Math.min(root.devicePixelRatio || 1, 2);
    view.w = root.innerWidth; view.h = root.innerHeight;
    cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
    view.ppm = (view.h / view.viewH) * view.zoom;
  }

  function setLevel(i) {
    S.level = ((i % levels.length) + levels.length) % levels.length;
    const lv = levels[S.level];
    view.levelW = lv.w; view.levelH = lv.h; view.left = -lv.w / 2; view.right = lv.w / 2; view.floorY = lv.h - BR.FLOOR; view.floorMat = lv.floor || 'earth'; view.facades = lv.facades || null; view.mounts = lv.mounts || null; view.hangs = lv.hangs || null; S.spot = null;
    level = lv; resize(); reset(); updateCamera(true);
  }

  /** The ground under x: obstacles and floor, or the sand lying higher, which feet sink into a little. */
  function groundAt(x, y) { const g = BR.groundUnder(solids, view.floorY, x, y), s = sand.surface(x, y - 0.4) + sand.SINK; return s < g && s >= y - 0.4 ? s : g; }
  const onSand = (x, y) => sand.surface(x, y - 0.4) + sand.SINK <= groundAt(x, y) + 0.01;
  function surfaceAt(x, y) { return onSand(x, y) ? BR.materials.sand : BR.materials[BR.materialUnder(solids, view.floorY, view.floorMat, x, y)]; }
  const loose = { depth: 0, speed: 1, jump: 1, mat: 'sand' };
  function wadeAt(x, groundY) {
    const wade = BR.wadeAt(soft, x, groundY), m = BR.materials.sand;
    if (wade.depth > 0 || !(sand.surface(x, groundY - sand.SINK) + sand.SINK <= groundY + 0.01)) return wade;
    loose.depth = sand.SINK; loose.speed = m.speed; loose.jump = m.jump; return loose;
  }
  function wet(doll) {
    for (let i = 0; i < N; i++) if (doll.y[i] > sand.surface(doll.x[i], doll.y[i]) + sand.SINK) return true;
    return BR.wet(soft, doll);
  }

  /** A pane breaks: gone for the ragdoll, the rope and the eye at once; shards and a crash remain. */
  function shatter(pane, vx, vy) {
    solids.splice(solids.indexOf(pane), 1); shapes.splice(shapes.indexOf(pane), 1);
    for (let k = 0; k < S.ropes.length; k++) BR.rope.drop(S.ropes[k], pane);
    shards.burst(pane, vx, vy);
    events.push('shatter', pane.mat, 1, (pane.x0 + pane.x1) / 2);
  }

  /** Start again at a test spot of the level (levels.js), or at its start. */
  function start(spot) { S.spot = (level.spots && level.spots[spot]) || null; reset(); }

  function reset() {
    view.aim.on = false;
    shapes = BR.shapesOf(level).concat(BR.sand.hopperShapes(level)); solids = BR.solidsOf(shapes); soft = BR.softOf(shapes); // anew: broken glass is whole again
    sand = BR.sand.make(level); mud = BR.mud.make(soft, solids); struck = 0;
    shards = BR.shards.make();
    // one rope slot per hand; the ragdoll starts standing on its platform without ropes, they are attached on demand
    const ropes = [BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNA), BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNB)];
    ropes[0].on = ropes[1].on = false;
    const at = S.spot || level.start, d = new BR.Ragdoll(MASS, at.x, at.y - BR.PHYS.SOLE);
    S.doll = d; S.ropes = ropes; S.grab = -1; S.acc = 0; S.time = 0;
    const tg = BR.skel.makeTargets();
    S.env = {
      ropes, events, shatter, sand, polys: solids, soft, surfaceAt, wadeAt, wet, floorKeep: BR.materials[view.floorMat].floorKeep, left: () => view.left, right: () => view.right, floor: () => view.floorY, ceiling: view.ceiling,
      tx: tg.tx, ty: tg.ty, mus: new Float64Array(N), groundAt,
    };
    BR.control.reset(d, S.env);
    updateHud();
    updateCamera(true);
  }

  // camera: follows only when the ragdoll would leave the dead zone in the middle of the screen, clamped to the level and its walls.
  // Falling fast, it looks ahead: the ragdoll moves up on the screen to show what is coming, and the camera keeps pace with the fall.
  // The ragdoll is also held inside the screen's margins. A level narrower than the screen stays centred.
  // Magnified (test tools, view.zoom > 1) it keeps the ragdoll in the middle.
  const DEAD_X = 0.7, DEAD_TOP = 0.35, DEAD_BOTTOM = 0.7, KEEP_TOP = 0.15, KEEP_BOTTOM = 0.82; // shares of half the width / of the screen height
  const LEAD_AT = 0.3, LEAD_FROM = 7, LEAD_FULL = 16; // where on the screen it falls (share from the top); m/s of falling where looking ahead starts / is complete
  const LEAD_RATE = 3; // 1/s, how fast it starts and ends looking ahead
  const fall = { y: 0, lead: 0 }; // last height of the ragdoll; 0..1, how far the camera looks ahead
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function updateCamera(snap, dt) {
    const half = view.w / view.ppm / 2, tall = view.h / view.ppm, c = S.doll ? S.doll.com() : { x: 0, y: 0 };
    if (view.zoom > 1) { view.camX = c.x; view.camY = c.y - tall / 2; return; }
    const lim = view.levelW / 2 + BR.scenery.WALL - half, bottom = view.levelH - tall, dz = half * DEAD_X;
    let tx = view.camX, ty = view.camY, speed = 0;
    if (snap) { fall.lead = 0; fall.y = c.y; tx = c.x; ty = c.y - tall * DEAD_BOTTOM; } else {
      speed = dt > 0 ? (c.y - fall.y) / dt : 0; fall.y = c.y;
      fall.lead += (clamp((speed - LEAD_FROM) / (LEAD_FULL - LEAD_FROM), 0, 1) - fall.lead) * Math.min(1, dt * LEAD_RATE);
      if (c.x > tx + dz) tx = c.x - dz; else if (c.x < tx - dz) tx = c.x + dz;
      const low = DEAD_BOTTOM + (LEAD_AT - DEAD_BOTTOM) * fall.lead, high = Math.min(DEAD_TOP, low); // the dead zone moves up while falling
      if (c.y < ty + tall * high) ty = c.y - tall * high; else if (c.y > ty + tall * low) ty = c.y - tall * low;
    }
    tx = lim <= 0 ? 0 : clamp(tx, -lim, lim);
    ty = bottom <= 0 ? bottom : clamp(ty, 0, bottom);
    if (snap) { view.camX = tx; view.camY = ty; return; }
    const ease = Math.min(1, dt * 8);
    view.camX += (tx - view.camX) * ease;
    view.camY += Math.max(0, speed) * dt * fall.lead; // keep pace, else the easing trails far behind a fast fall
    view.camY += (ty - view.camY) * ease;
    if (bottom > 0) view.camY = clamp(clamp(view.camY, c.y - tall * KEEP_BOTTOM, c.y - tall * KEEP_TOP), 0, bottom);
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
    document.getElementById('btn-sound').textContent = BR.t(BR.audio.muted() ? 'hud.soundOff' : 'hud.soundOn');
    document.getElementById('hint').textContent = BR.t(view.aim.on ? 'hud.aim' : 'hud.hint');
  }

  /** Aim the loose end at (x, y): the aim is blocked if the mount layer has nothing there to hold it or an obstacle is in the way. */
  function aimAt(x, y) {
    const d = S.doll, h = view.aim.hold, at = BR.mounts.anchor(level, view.floorY, x, y, S.time);
    view.aim.x = at ? at.x : x; view.aim.y = at ? at.y : y;
    view.aim.blocked = !at || BR.rope.blocked(solids, d.x[h], d.y[h], view.aim.x, view.aim.y);
  }

  /** The player clicked the loose end: the rope hangs from the aimed hand to the anchor there, as long as that distance. */
  function attachRope(px, py) {
    aimAt(px, py);
    if (view.aim.blocked) return;
    const d = S.doll, k = view.aim.slot, hold = S.ropes[k].hold, x = view.aim.x, y = view.aim.y;
    const L = Math.max(ROPE_MIN, Math.hypot(x - d.x[hold], y - d.y[hold]));
    const rope = BR.makeRope(x, y, L, S.elastic ? ROPE_K.elastic : ROPE_K.normal, MASS, hold);
    rope.elastic = S.elastic; S.ropes[k] = rope;
    const on = BR.mounts.anchor(level, view.floorY, x, y, S.time); // on a swinging load the anchor moves with it
    if (on && on.hang) { rope.hang = on.hang; rope.u = on.u; rope.v = on.v; rope.onLoad = on.onLoad; } view.aim.on = false; updateHud();
  }

  /** Attach: start aiming from the first free hand; while aiming: cancel. */
  function toggleRope() {
    if (view.aim.on) { view.aim.on = false; } else {
      const k = freeHand();
      if (k < 0) return;
      const d = S.doll, h = S.ropes[k].hold;
      view.aim.on = true; view.aim.slot = k; view.aim.hold = h; // slot = hand index, hold = its particle
      aimAt(d.x[h], d.y[h] - 3);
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
    if (sand.toggle(p.x, p.y)) { e.preventDefault(); return; } // the flap of a hopper
    let best = -1, bd = GRAB_R;
    for (let i = 0; i < N; i++) { const r = Math.hypot(d.x[i] - p.x, d.y[i] - p.y); if (r < bd) { bd = r; best = i; } }
    S.grab = best; S.tx = p.x; S.ty = p.y; BR.control.setHold(best >= 0);
    if (best >= 0) { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ } }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) {
    const p = toWorld(e);
    if (view.aim.on) aimAt(p.x, p.y);
    if (S.grab >= 0) { S.tx = p.x; S.ty = p.y; }
  });
  const release = function () { S.grab = -1; BR.control.setHold(false); };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

  document.getElementById('btn-reset').addEventListener('click', function () { reset(); this.blur(); });
  document.getElementById('btn-rope').addEventListener('click', function () { toggleRope(); this.blur(); });
  document.getElementById('btn-cut-right').addEventListener('click', function () { cutRope(0); this.blur(); });
  document.getElementById('btn-cut-left').addEventListener('click', function () { cutRope(1); this.blur(); });
  document.getElementById('btn-rope-type').addEventListener('click', function () { S.elastic = view.aim.elastic = !S.elastic; updateHud(); this.blur(); });
  document.getElementById('btn-sound').addEventListener('click', function () { toggleSound(); this.blur(); });
  function toggleSound() { BR.audio.setMuted(!BR.audio.muted()); updateHud(); }
  root.addEventListener('keydown', function (e) {
    if (e.key === 'm' || e.key === 'M') toggleSound();
    if (e.key === 'r' || e.key === 'R') reset();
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
    S.time += SUB;
    if (S.grab >= 0) { // pull the grabbed part towards the pointer (Verlet turns the position change into velocity)
      const g = S.grab; d.x[g] += (S.tx - d.x[g]) * 0.04; d.y[g] += (S.ty - d.y[g]) * 0.04;
    }
    for (let k = 0; k < S.ropes.length; k++) { BR.mounts.follow(S.ropes[k], S.time); BR.rope.wrap(S.ropes[k], d, solids); }
    BR.reelIn(S.ropes, d, MASS, SUB, BR.control.stuck());
    BR.control.update(d, S.env, SUB);
    d.step(SUB, S.env);
    shards.step(SUB, G, groundAt);
    struck = struck * 0.99 + sand.step(SUB, G, d);
    if (struck > KNOCK) BR.control.knock();
    mud.step(d);
    listen(d);
  }

  /** Sound events of the body itself (footsteps and landings come from control.js): hits while limp or in the air, and dropping into something soft. */
  function listen(d) {
    const wet = BR.wet(soft, d), mode = BR.control.mode();
    if (wet && !S.wet && soft.length) { const speed = d.comSpeed(SUB); if (speed > HIT_SPEED[0]) events.push('land', soft[0].mat, speed / HIT_SPEED[1], d.x[I.HIPA]); }
    S.wet = wet;
    S.hitWait = Math.max(0, S.hitWait - SUB);
    if (S.hitWait > 0 || (mode !== 'limp' && mode !== 'air')) return;
    if (d.bounceSpeed > HIT_SPEED[0]) { events.push('hit', 'metal', d.bounceSpeed / HIT_SPEED[1], d.x[I.HEAD]); S.hitWait = HIT_PAUSE; return; }
    const speed = Math.max(d.impactBody, d.impactWall, mode === 'limp' ? d.impactFoot : 0);
    if (speed < HIT_SPEED[0]) return;
    events.push('hit', d.hitMat || view.floorMat, speed / HIT_SPEED[1], d.hitX);
    S.hitWait = HIT_PAUSE;
  }

  /** Play what happened, panned by where it is on the screen. */
  function playEvent(kind, mat, strength, x) { BR.audio.play(mat, kind, strength, (x - view.camX) / (view.w / view.ppm / 2)); }

  function draw(context, of) {
    of.time = S.time;
    BR.drawScene(context, of, S.doll, S.ropes, shapes);
    mud.draw(context); // lies over whatever is in it
    sand.draw(context, BR.materials.sand.color, BR.PAL.c20, BR.PAL.c4);
    shards.draw(context, BR.materials.glass.color); // drawScene leaves the world transform set
  }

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
    events.drain(playEvent);
    const hopper = sand.hoppers[0];
    BR.audio.pour(sand.poured() / 4, hopper ? (hopper.x - view.camX) / (view.w / view.ppm / 2) : 0);
    updateCamera(false, dt);
    draw(ctx, view);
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
  BR.game = { reset, start, setLevel, tick, draw, viewFor, S, view };
})(typeof window !== 'undefined' ? window : globalThis);

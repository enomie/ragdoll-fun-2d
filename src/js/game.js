/* Ragdoll Fun — game loop, input, world setup. Physics is deterministic: fixed 480 Hz sub-steps (BR.PHYS.SUB). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB, I, N, G } = BR.PHYS;

  const levels = BR.levels; // levels.js
  const MASS = 70;          // kg
  const ROPE_K = { elastic: 4 * MASS * G, normal: 400 * MASS * G }; // rope constant (N) per rope type: elastic static stretch = L/4, normal practically none
  const ROPE_MIN = 0.5;     // m, shortest rope
  const ATTACH = ['btn-attach-right', 'btn-attach-left']; // by slot, as S.ropes
  const ropeTypes = Array.from(document.getElementsByName('rope-type')); // normal, elastic
  const GRAB_R = 0.7;       // m, how close a pointer must be to grab a body part

  const cv = document.getElementById('view'), ctx = cv.getContext('2d');
  const view = { w: 1, h: 1, dpr: 1, ppm: 1, left: -20, right: 20, levelW: 40, levelH: BR.LEVEL_H, viewH: BR.VIEW_H, camX: 0, camY: 0, zoom: 1, ceiling: BR.CEILING, facades: null, mounts: null, hangs: null, floorY: 15.4, floorMat: 'earth', aim: { on: false, x: 0, y: 0, elastic: true, slot: 0, hold: 0, blocked: false } };
  let level = levels[0];
  let walk = []; // what the body stands on and runs into: the obstacles, and the weights and decks of the cranes, which ropes pass
  let shapes = []; // everything of the level as polygons (BR.shapesOf), for drawing
  let solids = [], soft = []; // the obstacles the ragdoll and the rope collide with; the volumes to wade in (mud)
  const events = BR.soundEvents.make();
  const injuries = BR.injuries.make();
  let shards = null, sand = null, mud = null;
  let struck = 0; // grains that hit the ragdoll lately
  const KNOCK = 12; // that many at once knock it over
  const HIT_SPEED = [1.5, 8], HIT_PAUSE = 0.1; // m/s of a body hit: faintest heard and loudest; s until the next one
  const S = { hitWait: 0, wet: false, doll: null, ropes: [], env: null, acc: 0, last: 0, grab: -1, tx: 0, ty: 0, level: 0, elastic: true, spot: null, speed: 1, paused: false };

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
    view.levelW = lv.w; view.levelH = lv.h; view.left = -lv.w / 2; view.right = lv.w / 2; view.floorY = lv.h - BR.FLOOR; view.floorMat = lv.floor || 'earth'; view.facades = lv.facades || null; view.mounts = lv.mounts || null; view.hangs = lv.hangs || null; S.spot = null;
    level = lv; resize(); reset(); updateCamera(true);
  }

  /** The ground under x: obstacles and floor, or the sand lying higher, which feet sink into a little. */
  function groundAt(x, y) { const g = BR.groundUnder(walk, view.floorY, x, y), s = sand.surface(x, y - 0.4) + sand.SINK; return s < g && s >= y - 0.4 ? s : g; }
  const onSand = (x, y) => sand.surface(x, y - 0.4) + sand.SINK <= groundAt(x, y) + 0.01;
  function surfaceAt(x, y) { return onSand(x, y) ? BR.materials.sand : BR.materials[BR.materialUnder(walk, view.floorY, view.floorMat, x, y)]; }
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
    solids.splice(solids.indexOf(pane), 1); walk.splice(walk.indexOf(pane), 1); shapes.splice(shapes.indexOf(pane), 1);
    for (let k = 0; k < S.ropes.length; k++) BR.rope.drop(S.ropes[k], pane);
    shards.burst(pane, vx, vy);
    events.push('shatter', pane.mat, 1, (pane.x0 + pane.x1) / 2);
  }

  /** Start again at a test spot of the level (levels.js), or at its start. */
  function start(spot) { S.spot = (level.spots && level.spots[spot]) || null; reset(); }

  function reset() {
    view.aim.on = false;
    BR.craneControl.reset(level.hangs); // before the decks are shaped
    shapes = BR.shapesOf(level).concat(BR.sand.hopperShapes(level)); solids = BR.solidsOf(shapes); walk = solids.concat(BR.mounts.weights(level.mounts), BR.mounts.decks(level.hangs)); soft = BR.softOf(shapes); // anew: broken glass is whole again
    injuries.reset(); sand = BR.sand.make(level); mud = BR.mud.make(soft, solids); struck = 0;
    shards = BR.shards.make();
    // one rope slot per hand; the ragdoll starts standing on its platform without ropes, they are attached on demand
    const ropes = [BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNA), BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNB)];
    ropes[0].on = ropes[1].on = false;
    const at = S.spot || level.start, d = new BR.Ragdoll(MASS, at.x, at.y - BR.PHYS.SOLE);
    S.doll = d; S.ropes = ropes; S.grab = -1; S.acc = 0; snag.hang = null;
    BR.mounts.reset(level.hangs, SUB);
    const tg = BR.skel.makeTargets();
    S.env = {
      ropes, events, shatter, sand, polys: walk, soft, surfaceAt, wadeAt, wet, floorKeep: BR.materials[view.floorMat].floorKeep, left: () => view.left, right: () => view.right, floor: () => view.floorY, ceiling: view.ceiling,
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
  const DEAD_X = 1 / 3, DEAD_TOP = 0.35, DEAD_BOTTOM = 0.7, KEEP_TOP = 0.15, KEEP_BOTTOM = 0.82; // shares of half the width / of the screen height
  const LEAD_AT = 0.3, LEAD_FROM = 7, LEAD_FULL = 16; // where on the screen it falls (share from the top); m/s of falling where looking ahead starts / is complete
  const LEAD_RATE = 3; // 1/s, how fast it starts and ends looking ahead
  const fall = { y: 0, lead: 0 }; // last height of the ragdoll; 0..1, how far the camera looks ahead
  let followed = null; // the crane the camera follows
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function updateCamera(snap, dt) {
    const half = view.w / view.ppm / 2, tall = view.h / view.ppm, driven = BR.craneControl.active();
    // driving a crane the camera follows what hangs there
    const c = driven ? BR.mounts.place(driven, 0, driven.drop + 0.7) : S.doll ? S.doll.com() : { x: 0, y: 0 };
    if (driven !== followed) { followed = driven; fall.y = c.y; fall.lead = 0; }
    if (view.zoom > 1) { view.camX = c.x; view.camY = c.y - tall / 2; return; }
    const lim = view.levelW / 2 + BR.scenery.WALL - half, bottom = view.floorY + view.groundPx / view.ppm - tall, dz = half * DEAD_X;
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

  function label(el, key) { el.title = BR.t(key); el.setAttribute('aria-label', el.title); }

  const PRESS_LABELS = { left: 'hud.walkLeft', right: 'hud.walkRight', up: 'hud.jump', down: 'hud.crouch' };
  function updateHud() {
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
    ropeTypes[S.elastic ? 1 : 0].checked = true;
    ropeTypes.forEach(function (r) { const key = r.value === 'elastic' ? 'hud.elastic' : 'hud.normal'; label(r.parentNode, key); r.setAttribute('aria-label', BR.t(key)); });
    // icon buttons: their text is only the label (tooltip, screen reader)
    const sound = document.getElementById('btn-sound'), muted = BR.audio.muted();
    sound.classList.toggle('muted', muted);
    label(sound, muted ? 'hud.soundOff' : 'hud.soundOn');
    label(document.getElementById('btn-reset'), 'hud.reset');
    pads.forEach(function (b) { label(b, PRESS_LABELS[b.getAttribute('data-press')]); });
  }

  /** Aim the loose end at (x, y): the aim is blocked if the mount layer has nothing there to hold it or an obstacle is in the way. */
  function aimAt(x, y) {
    const d = S.doll, h = view.aim.hold, at = BR.mounts.anchor(level, view.floorY, x, y);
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
    const on = BR.mounts.anchor(level, view.floorY, x, y); // on a swinging load the anchor moves with it
    if (on && on.hang) { rope.hang = on.hang; rope.u = on.u; rope.v = on.v; rope.onLoad = on.onLoad; } view.aim.on = false; updateHud();
  }

  /** Attach the rope of a hand (slot as in cutRope): start aiming from it; again while aiming it: cancel; the other slot takes the aim over. */
  function toggleRope(k) {
    if (view.aim.on && view.aim.slot === k) view.aim.on = false;
    else {
      if (S.ropes[k].on) return;
      const d = S.doll, h = S.ropes[k].hold;
      view.aim.on = true; view.aim.slot = k; view.aim.hold = h; // slot = hand index, hold = its particle
      aimAt(d.x[h], d.y[h] - 3);
    }
    updateHud();
  }

  /** Cut the rope on one hand: slot 0 = right hand (hand A), 1 = left hand (hand B). While aiming: cancel. */
  function cutRope(slot) {
    if (view.aim.on) { toggleRope(view.aim.slot); return; }
    S.ropes[slot].on = false; updateHud();
  }

  cv.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return; // only the main button (or a finger) plays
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
  ATTACH.forEach(function (id, k) { document.getElementById(id).addEventListener('click', function () { toggleRope(k); this.blur(); }); });
  document.getElementById('btn-cut-right').addEventListener('click', function () { cutRope(0); this.blur(); });
  document.getElementById('btn-cut-left').addEventListener('click', function () { cutRope(1); this.blur(); });
  ropeTypes.forEach(function (r) { r.addEventListener('change', function () { setElastic(r.value === 'elastic'); r.blur(); }); }); // blur: the arrow keys walk, they do not change the choice
  function setElastic(on) { S.elastic = view.aim.elastic = on; updateHud(); }
  document.getElementById('btn-sound').addEventListener('click', function () { toggleSound(); this.blur(); });
  function toggleSound() { BR.audio.setMuted(!BR.audio.muted()); updateHud(); }
  root.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || BR.screen.blocked()) return; // Cmd+R reloads, it does not also reset
    if (e.key === 'm' || e.key === 'M') toggleSound();
    if (e.key === 'n' || e.key === 'N') reset();
    // L and R do what the button of that hand does: attach its rope (again: cancel), or cut it
    const hand = e.key === 'r' || e.key === 'R' ? 0 : e.key === 'l' || e.key === 'L' ? 1 : -1;
    if (hand >= 0 && !e.repeat) { if (S.ropes[hand].on) cutRope(hand); else toggleRope(hand); }
    // at the foot of a crane C takes its control, elsewhere it attaches a rope
    if ((e.key === 'c' || e.key === 'C') && !e.repeat && !view.aim.on && toggleCrane()) return;
    if (e.key === 'Escape') BR.craneControl.off();
    if (e.key === 'c' || e.key === 'C') { const k = view.aim.on ? view.aim.slot : freeHand(); if (k >= 0) toggleRope(k); } // the first free hand
    if (e.key === 't' || e.key === 'T') setElastic(!S.elastic);
    if (e.key === 'x' || e.key === 'X') cutRope(0);
    if (e.key === 'z' || e.key === 'Z') cutRope(1);
    if (e.key === 'Escape' && view.aim.on) toggleRope(view.aim.slot);
  });
  document.getElementById('btn-crane').addEventListener('click', function () { toggleCrane(); this.blur(); });
  function toggleCrane() { return BR.craneControl.toggle(level.hangs, S.doll, view.floorY); }
  let craneShown = ''; // state of the crane button
  function updateCraneButton() {
    const on = !!BR.craneControl.active(), state = on ? 'on' : BR.craneControl.near(level.hangs, S.doll, view.floorY) ? 'near' : 'away';
    if (state === craneShown) return;
    craneShown = state;
    const b = document.getElementById('btn-crane');
    b.hidden = state === 'away'; b.setAttribute('aria-pressed', on);
    label(b, on ? 'hud.craneOff' : 'hud.craneOn');
  }
  // arrow buttons: held as long as the finger (or mouse button) is down, several at once
  const pads = Array.prototype.slice.call(document.querySelectorAll('[data-press]'));
  pads.forEach(function (b) {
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
  root.addEventListener('resize', resize);

  const KNOCK_SPEED = 1.2; // m/s, a hook or load coming at the standing figure this fast knocks it over

  // Arrow Down frees a loose body caught on a hook or load: for a moment it falls through that one
  const LOOSE_TIME = 0.8; // s
  const snag = { hang: null, t: 0 };
  function letLoose(d) {
    if (snag.hang) {
      snag.t -= SUB;
      if (snag.t > 0) return;
      if (snag.hang.deck) walk.push(snag.hang.deck);
      snag.hang = null;
    }
    const mode = BR.control.mode();
    if (!BR.control.keys.down || (mode !== 'limp' && mode !== 'air')) return;
    const h = BR.mounts.snagged(level.hangs, d);
    if (!h) return;
    snag.hang = h; snag.t = LOOSE_TIME;
    if (h.deck) walk.splice(walk.indexOf(h.deck), 1);
  }

  /** One physics sub-step of the whole game. */
  function tick() {
    const d = S.doll;
    letLoose(d);
    // what the posed figure stands on or hangs from takes it along
    const at = BR.control.footing(d), rider = at && BR.mounts.deckAt(level.hangs, at.x, at.y);
    let u = 0, v = 0;
    if (rider) {
      const h = rider.state, a = BR.mounts.turn(rider), dx = at.x - h.x0, dy = at.y - h.y0;
      u = dx * Math.cos(a) + dy * Math.sin(a); v = dy * Math.cos(a) - dx * Math.sin(a);
    }
    BR.mounts.step(level.hangs, S.ropes, SUB, S.env);
    if (rider) { const p = BR.mounts.place(rider, u, v, true); BR.control.carry(d, p.x - at.x, p.y - at.y); }
    if (S.grab >= 0) { // pull the grabbed part towards the pointer (Verlet turns the position change into velocity)
      const g = S.grab; d.x[g] += (S.tx - d.x[g]) * 0.04; d.y[g] += (S.ty - d.y[g]) * 0.04;
    }
    for (let k = 0; k < S.ropes.length; k++) { BR.mounts.follow(S.ropes[k], SUB); BR.rope.wrap(S.ropes[k], d, solids); }
    BR.reelIn(S.ropes, d, MASS, SUB, BR.control.stuck());
    BR.craneControl.update(level.hangs, d, S.env, SUB);
    d.step(SUB, S.env);
    BR.mounts.load(d, rider, level.hangs, SUB);
    if (BR.mounts.collide(level.hangs, d, S.ropes, SUB, S.env.posed, rider || snag.hang) > KNOCK_SPEED) BR.control.knock();
    shards.step(SUB, G, groundAt);
    struck = struck * 0.99 + sand.step(SUB, G, d);
    if (struck > KNOCK) BR.control.knock();
    mud.step(d);
    listen(d);
  }

  /** Sound events of the body itself (footsteps and landings come from control.js): hits while limp or in the air, and dropping into something soft. */
  function listen(d) {
    const wet = BR.wet(soft, d), mode = BR.control.mode(), hurt = injuries.step(d, mode, SUB);
    if (hurt) events.push(hurt.name, 'injury', hurt.strength, hurt.x); // on top of the sound of what was hit
    if (wet && !S.wet && soft.length) { const speed = d.comSpeed(SUB); if (speed > HIT_SPEED[0]) events.push('land', soft[0].mat, speed / HIT_SPEED[1], d.x[I.HIPA]); }
    S.wet = wet;
    S.hitWait = Math.max(0, S.hitWait - SUB);
    if (S.hitWait > 0 || (mode !== 'limp' && mode !== 'air')) return;
    if (d.bounceSpeed > HIT_SPEED[0]) { events.push('hit', 'metal', d.bounceSpeed / HIT_SPEED[1], d.x[I.HEAD]); S.hitWait = HIT_PAUSE; return; }
    const speed = Math.max(d.impactBody, d.impactWall, mode === 'limp' ? d.impactFoot : 0), load = d.loadV || 0;
    if (Math.max(speed, load) < HIT_SPEED[0]) return;
    if (load > speed) events.push('hit', d.loadMat, load / HIT_SPEED[1], d.loadX);
    else events.push('hit', d.hitMat || view.floorMat, speed / HIT_SPEED[1], d.hitX);
    S.hitWait = HIT_PAUSE;
  }

  /** Play what happened, panned by where it is on the screen. */
  function playEvent(kind, mat, strength, x) { BR.audio.play(mat, kind, strength, (x - view.camX) / (view.w / view.ppm / 2)); }

  function draw(context, of) {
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
    if (BR.screen.blocked()) { if (S.grab >= 0) release(); return; } // held upright: the game stands still
    S.acc += dt * S.speed;
    while (S.acc >= SUB) { S.acc -= SUB; tick(); }
    events.drain(playEvent);
    const hopper = sand.hoppers[0];
    BR.audio.pour(sand.poured() / 4, hopper ? (hopper.x - view.camX) / (view.w / view.ppm / 2) : 0);
    updateCraneButton();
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

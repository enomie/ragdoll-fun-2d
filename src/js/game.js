/* Ragdoll Fun — game loop, input, world setup. Physics is deterministic: fixed 480 Hz sub-steps (BR.PHYS.SUB). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB, I, N, G } = BR.PHYS;

  // Levels: w = width, h = height in metres. The level height always maps to the screen height (zoom = screen height / h),
  // so a taller level is shown smaller; wider than the screen -> the camera scrolls horizontally.
  // start = where the ragdoll stands (feet on the platform top), boxes = platforms { x0, y0, x1, y1 } (x from the level centre, y from the top).
  const levels = [
    { w: 40, h: 16, start: { x: -17, y: 5 }, boxes: [{ x0: -19.5, y0: 5, x1: -11, y1: 5.6 }, { x0: -5, y0: 9, x1: 3, y1: 9.6 }, { x0: 9, y0: 6.5, x1: 18, y1: 7.1 }] },
    { w: 24, h: 13, start: { x: -9, y: 4 }, boxes: [{ x0: -11.5, y0: 4, x1: -5, y1: 4.6 }, { x0: 2, y0: 7, x1: 9, y1: 7.6 }] },
    { w: 70, h: 24, start: { x: -32, y: 6 }, boxes: [{ x0: -34.5, y0: 6, x1: -26, y1: 6.6 }, { x0: -18, y0: 10, x1: -8, y1: 10.6 }, { x0: 0, y0: 14, x1: 12, y1: 14.6 }, { x0: 18, y0: 9, x1: 28, y1: 9.6 }] },
  ];
  const MASS = 70;          // kg
  const ROPE_LEN = 7;       // m
  const ROPE_K = 4 * MASS * G; // rope constant (N): static stretch = L/4
  const GRAB_R = 0.7;       // m, how close a pointer must be to grab a body part

  const cv = document.getElementById('view'), ctx = cv.getContext('2d');
  const view = { w: 1, h: 1, dpr: 1, ppm: 1, left: -20, right: 20, levelW: 40, levelH: 16, camX: 0, floorY: 15.4, ax: 0, ay: 1 };
  let level = levels[0];
  const S = { doll: null, rope: null, env: null, acc: 0, last: 0, grab: -1, tx: 0, ty: 0, level: 0 };

  function resize() {
    view.dpr = Math.min(root.devicePixelRatio || 1, 2);
    view.w = root.innerWidth; view.h = root.innerHeight;
    cv.width = Math.round(view.w * view.dpr); cv.height = Math.round(view.h * view.dpr);
    view.ppm = view.h / view.levelH;
  }

  function setLevel(i) {
    S.level = ((i % levels.length) + levels.length) % levels.length;
    const lv = levels[S.level];
    view.levelW = lv.w; view.levelH = lv.h; view.left = -lv.w / 2; view.right = lv.w / 2; view.floorY = lv.h - 0.6;
    level = lv; view.ax = lv.start.x + 6; resize(); reset(); updateCamera(true);
  }

  /** y of the surface under x for something at height y (the highest platform top below it, else the floor). */
  function groundAt(x, y) {
    let g = view.floorY;
    for (let k = 0; k < level.boxes.length; k++) {
      const b = level.boxes[k];
      if (x >= b.x0 - 0.05 && x <= b.x1 + 0.05 && b.y0 >= y - 0.4 && b.y0 < g) g = b.y0;
    }
    return g;
  }

  function reset() {
    const rope = BR.makeRope(view.ax, view.ay, ROPE_LEN, ROPE_K, MASS);
    rope.on = false; // the ragdoll starts standing on its platform; the rope is attached on demand
    const d = new BR.Ragdoll(MASS, level.start.x, level.start.y - BR.PHYS.RADIUS[I.FTA]);
    S.doll = d; S.rope = rope; S.grab = -1; S.acc = 0;
    const tg = BR.skel.makeTargets();
    S.env = {
      rope, boxes: level.boxes, left: () => view.left, right: () => view.right, floor: () => view.floorY, events: [], aero: 0,
      stand: false, walkV: 0, legMin: [1, 1], tx: tg.tx, ty: tg.ty, mus: new Float64Array(N), groundAt,
    };
    BR.control.reset(d, S.env);
    document.getElementById('btn-rope').textContent = BR.t('hud.attach');
    updateCamera(true);
  }

  // camera: scrolls only when the ragdoll would leave the screen (dead zone: 70 % of the width), clamped to the level; a level narrower than the screen stays centred
  function updateCamera(snap, dt) {
    const half = view.w / view.ppm / 2, c = S.doll ? S.doll.com() : { x: 0 };
    const lim = view.levelW / 2 - half, dz = snap ? 0 : half * 0.7;
    let tgt = view.camX;
    if (c.x > tgt + dz) tgt = c.x - dz; else if (c.x < tgt - dz) tgt = c.x + dz;
    tgt = lim <= 0 ? 0 : Math.max(-lim, Math.min(lim, tgt));
    view.camX = snap ? tgt : view.camX + (tgt - view.camX) * Math.min(1, dt * 8);
  }

  function toWorld(e) { return { x: (e.clientX - view.w / 2) / view.ppm + view.camX, y: e.clientY / view.ppm }; }

  cv.addEventListener('pointerdown', function (e) {
    const p = toWorld(e), d = S.doll;
    let best = -1, bd = GRAB_R;
    for (let i = 0; i < N; i++) { const r = Math.hypot(d.x[i] - p.x, d.y[i] - p.y); if (r < bd) { bd = r; best = i; } }
    S.grab = best; S.tx = p.x; S.ty = p.y; BR.control.setHold(best >= 0);
    if (best >= 0) { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ } }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) { if (S.grab >= 0) { const p = toWorld(e); S.tx = p.x; S.ty = p.y; } });
  const release = function () { S.grab = -1; BR.control.setHold(false); };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

  document.getElementById('btn-reset').addEventListener('click', function () { reset(); this.blur(); });
  document.getElementById('btn-rope').addEventListener('click', function () {
    S.rope.on = !S.rope.on; this.textContent = BR.t(S.rope.on ? 'hud.cut' : 'hud.attach'); this.blur();
  });
  root.addEventListener('keydown', function (e) {
    if (e.key === 'r' || e.key === 'R') reset();
    if (e.key === 'n' || e.key === 'N') setLevel(S.level + 1);
    if (e.key === 'c' || e.key === 'C') document.getElementById('btn-rope').click();
  });
  root.addEventListener('resize', resize);

  function frame(t) {
    root.requestAnimationFrame(frame);
    const dt = Math.min((t - S.last) / 1000 || 0, 0.05); S.last = t;
    S.acc += dt;
    const d = S.doll;
    while (S.acc >= SUB) {
      S.acc -= SUB;
      if (S.grab >= 0) { // pull the grabbed part towards the pointer (Verlet turns the position change into velocity)
        const g = S.grab; d.x[g] += (S.tx - d.x[g]) * 0.04; d.y[g] += (S.ty - d.y[g]) * 0.04;
      }
      BR.control.update(d, S.env, SUB);
      S.env.events.length = 0;
      d.step(SUB, S.env);
    }
    updateCamera(false, dt);
    BR.drawScene(ctx, view, d, S.rope, level.boxes);
  }

  let q = 0; try { q = parseInt(new URLSearchParams(root.location.search).get('level'), 10) || 0; } catch (_) { /* old browsers */ }
  setLevel(q);
  root.requestAnimationFrame(frame);
  BR.game = { reset, setLevel, S, view };
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — game loop, input, world setup. Physics is deterministic: fixed 480 Hz sub-steps (BR.PHYS.SUB). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB, I, N, G } = BR.PHYS;

  // Levels: w = width, h = height in metres. The level height always maps to the screen height (zoom = screen height / h),
  // so a taller level is shown smaller; wider than the screen -> the camera scrolls horizontally.
  const levels = [{ w: 40, h: 16 }, { w: 24, h: 13 }, { w: 70, h: 24 }];
  const MASS = 70;          // kg
  const ROPE_LEN = 7;       // m
  const ROPE_K = 4 * MASS * G; // rope constant (N): static stretch = L/4
  const GRAB_R = 0.7;       // m, how close a pointer must be to grab a body part

  const cv = document.getElementById('view'), ctx = cv.getContext('2d');
  const view = { w: 1, h: 1, dpr: 1, ppm: 1, left: -20, right: 20, levelW: 40, levelH: 16, camX: 0, floorY: 15.4, ax: 0, ay: 1 };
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
    view.camX = 0; resize(); reset();
  }

  function reset() {
    const rope = BR.makeRope(view.ax, view.ay, ROPE_LEN, ROPE_K, MASS);
    const d = new BR.Ragdoll(MASS, view.ax, view.ay + ROPE_LEN);
    // hang from the hand: right arm straight up, left arm and legs loose
    d.pose({ rot: 0, arms: [[Math.PI, Math.PI], [-0.5, -0.3]], legs: [[0.15, 0.05], [-0.15, -0.05]] }, 1);
    const dx = view.ax - d.x[I.HNA], dy = view.ay + ROPE_LEN - d.y[I.HNA]; // hand starts at rope length below the anchor
    for (let i = 0; i < N; i++) { d.x[i] += dx; d.y[i] += dy; d.ox[i] += dx; d.oy[i] += dy; }
    S.doll = d; S.rope = rope; S.grab = -1; S.acc = 0;
    S.env = { rope, left: () => view.left, right: () => view.right, floor: () => view.floorY, events: [], aero: 0 };
    document.getElementById('btn-rope').textContent = BR.t('hud.cut');
  }

  function toWorld(e) { return { x: (e.clientX - view.w / 2) / view.ppm + view.camX, y: e.clientY / view.ppm }; }

  cv.addEventListener('pointerdown', function (e) {
    const p = toWorld(e), d = S.doll;
    let best = -1, bd = GRAB_R;
    for (let i = 0; i < N; i++) { const r = Math.hypot(d.x[i] - p.x, d.y[i] - p.y); if (r < bd) { bd = r; best = i; } }
    S.grab = best; S.tx = p.x; S.ty = p.y;
    if (best >= 0) { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ } }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) { if (S.grab >= 0) { const p = toWorld(e); S.tx = p.x; S.ty = p.y; } });
  const release = function () { S.grab = -1; };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

  document.getElementById('btn-reset').addEventListener('click', reset);
  document.getElementById('btn-rope').addEventListener('click', function () {
    S.rope.on = !S.rope.on; this.textContent = BR.t(S.rope.on ? 'hud.cut' : 'hud.attach');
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
      S.env.events.length = 0;
      d.step(SUB, S.env);
    }
    // camera: scrolls only when the ragdoll would leave the screen (dead zone: 70 % of the width), clamped to the level; a level narrower than the screen stays centred
    const half = view.w / view.ppm / 2, c = d.com();
    const lim = view.levelW / 2 - half, dz = half * 0.7;
    let tgt = view.camX;
    if (c.x > tgt + dz) tgt = c.x - dz; else if (c.x < tgt - dz) tgt = c.x + dz;
    tgt = lim <= 0 ? 0 : Math.max(-lim, Math.min(lim, tgt));
    view.camX += (tgt - view.camX) * Math.min(1, dt * 8);
    BR.drawScene(ctx, view, d, S.rope);
  }

  let q = 0; try { q = parseInt(new URLSearchParams(root.location.search).get('level'), 10) || 0; } catch (_) { /* old browsers */ }
  setLevel(q);
  root.requestAnimationFrame(frame);
  BR.game = { reset, setLevel, S, view };
})(typeof window !== 'undefined' ? window : globalThis);

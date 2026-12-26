/* Ragdoll Fun — camera: what of the level the screen shows. It only reads the game. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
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
  /** Move the camera of `view` after the ragdoll `doll`, or what a driven crane carries; `snap`: jump there, else dt s of easing. */
  function update(view, doll, snap, dt) {
    const half = view.w / view.ppm / 2, tall = view.h / view.ppm, driven = BR.craneControl.active();
    // driving a crane the camera follows what hangs there
    const c = driven ? BR.mounts.place(driven, 0, driven.drop + 0.7) : doll ? doll.com() : { x: 0, y: 0 };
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

  BR.camera = { update };
})(typeof window !== 'undefined' ? window : globalThis);

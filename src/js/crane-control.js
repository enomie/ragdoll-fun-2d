/* Ragdoll Fun — crane control (docs/crane-control.md): standing at the foot of a crane the arrow keys drive its trolley and cable,
 * and the figure stands still. The crane's data is on its hang (levels.js): jib [x0, x1] the trolley keeps to, foot [x0, x1], box (the
 * control box). Runs every physics sub-step around BR.control.update, reads only key and physics state, allocates nothing. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const TROLLEY = 2, HOIST = 1.4, ACCEL = 2.5; // m/s of trolley and cable, m/s2 both speed up and slow down with
  const SHORTEST = 0.6;                        // m, the cable's end below the trolley
  const MARGIN = 0.5;                          // m the trolley stays short of the jib's ends
  const REACH = 2;                             // m, how high above the floor hips can be to count as standing at the foot
  const BLINK = 0.4;                           // s the lamp is lit, and dark
  const SLACK = 0.03, STRETCH = 0.1;           // m the cable hangs loose when the load stands; m it is overdrawn when the load is stuck
  const held = { left: false, right: false, run: false, up: false, down: false };
  let zone = null; // the crane at whose foot the figure stands
  let on = null, moving = null, vx = 0, vd = 0, time = 0, stood = false; // stood: no more cable until lifted or driven on

  /** Put trolley and cable back where the level has them; the control is off. */
  function reset(hangs) {
    zone = on = moving = null; vx = vd = time = 0; stood = false;
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i];
      if (!h.home) h.home = { x: h.x, drop: h.drop };
      h.x = h.home.x; h.drop = h.home.drop;
    }
  }

  /** The crane at whose foot the figure stands, or null. */
  function near(hangs, d, floorY) {
    if (BR.control.mode() !== 'stand') return null;
    const I = BR.PHYS.I, x = (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, y = (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5;
    if (y < floorY - REACH) return null;
    for (let i = 0; hangs && i < hangs.length; i++) { const h = hangs[i]; if (h.foot && x >= h.foot[0] && x <= h.foot[1]) return h; }
    return null;
  }

  /** Switch off, or on at the crane whose foot the figure stands at. False if there is nothing to switch. */
  function toggle(hangs, d, floorY) {
    if (on) { on = null; return true; }
    const h = near(hangs, d, floorY);
    if (!h) return false;
    if (moving !== h) { vx = vd = 0; stood = false; }
    on = moving = h;
    return true;
  }
  const off = () => { on = null; };

  /** What the hook button would do now: 'release', 'attach', 'none' (nothing in reach), or null while no crane is driven. */
  function hookState(hangs) {
    if (!on) return null;
    return on.load !== 'hook' ? 'release' : BR.mounts.reachable(hangs, on, BR.PHYS.SUB) ? 'attach' : 'none';
  }
  /** Release what hangs on the driven crane, or take the load its bare hook reaches. */
  function hook(hangs, ropes) {
    if (!on) return;
    if (!BR.mounts.release(hangs, on, ropes)) {
      const free = BR.mounts.reachable(hangs, on, BR.PHYS.SUB);
      if (!free) return;
      BR.mounts.hookOn(hangs, on, free, ropes);
    }
    vd = 0; stood = false;
  }

  const toward = (v, goal, step) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));

  /** Move trolley and cable of the driven crane; after switching off they run out. */
  function drive(dt) {
    const h = moving, keys = BR.control.keys;
    if (!h) return;
    vx = toward(vx, on ? ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * TROLLEY : 0, ACCEL * dt);
    vd = toward(vd, on ? ((keys.down ? 1 : 0) - (keys.up ? 1 : 0)) * HOIST : 0, ACCEL * dt);
    // the collider (mounts.js) holds the load back; the cable tells: loose, it stands on something; overdrawn, it is stuck
    const p = h.state, dx = p.x0 - h.x, length = Math.hypot(dx, p.y0 - h.y), over = length - (h.drop + BR.mounts.PIVOT);
    if (vd < 0 || vx !== 0) stood = false; else if (over < -SLACK && p.touch) stood = true;
    if (stood && vd > 0) vd = 0;
    if (over > STRETCH) { if (vd < 0) vd = 0; if (vx * dx < 0) vx = 0; }
    h.drop = Math.max(SHORTEST, h.drop + vd * dt);
    h.x = Math.max(h.jib[0] + MARGIN, Math.min(h.jib[1] - MARGIN, h.x + vx * dt));
    if (!on && vx === 0 && vd === 0) moving = null;
  }

  /** One sub-step: drive, and steer the figure (BR.control.update), which gets no keys while driving. */
  function update(hangs, d, env, dt) {
    time += dt;
    zone = near(hangs, d, env.floor());
    if (on && zone !== on) on = null; // knocked over, grabbed or gone
    drive(dt);
    if (!on) { BR.control.update(d, env, dt); return; }
    const keys = BR.control.keys;
    for (const k in held) { held[k] = keys[k]; keys[k] = false; }
    BR.control.jump(0);
    BR.control.update(d, env, dt);
    for (const k in held) keys[k] = held[k];
  }

  /** The controls on the front of every control box and the lamp on top of it: red, green while the figure
   *  stands in the crane's zone; while driven the upper one blinks orange. */
  function draw(ctx, hangs, view, colors) {
    const G = BR.GRID, x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm;
    for (let i = 0; hangs && i < hangs.length; i++) {
      const b = hangs[i].box;
      if (!b || b.x1 < x0 || b.x0 > x1) continue;
      const x = b.x0, y = b.y0, mid = (b.x0 + b.x1) / 2, lit = on === hangs[i] && time % (2 * BLINK) < BLINK;
      const here = zone === hangs[i] || on === hangs[i]; // in the crane's zone both lamps are green
      ctx.fillStyle = colors.panel; ctx.fillRect(x + G / 4, y + G / 4, G * 1.5, G); // the screen
      ctx.fillRect(x + G / 2, y + G * 1.5, G / 4, G); ctx.fillRect(x + G * 1.25, y + G * 1.5, G / 4, G); // two levers
      ctx.fillStyle = colors.knob;
      ctx.fillRect(x + G / 4, y + G * 1.5, G * 0.75, G / 4); ctx.fillRect(x + G, y + G * 2, G * 0.75, G / 4);
      ctx.fillStyle = here ? colors.ready : colors.stop; ctx.fillRect(x + G * 2.25, y + G / 2, G / 2, G / 2);
      ctx.fillStyle = colors.panel; ctx.fillRect(x + G * 2.25, y + G * 1.5, G / 2, G / 2);
      ctx.fillStyle = colors.panel; ctx.fillRect(mid - G * 0.75, y - G / 4, G * 1.5, G / 4); // the lamp's socket
      ctx.fillStyle = lit ? colors.lampOn : here && !on ? colors.ready : colors.lampOff;
      ctx.beginPath(); ctx.moveTo(mid - G / 2, y - G / 4); ctx.lineTo(mid - G / 2, y - G / 2);
      ctx.arc(mid, y - G / 2, G / 2, Math.PI, 2 * Math.PI); ctx.lineTo(mid + G / 2, y - G / 4); ctx.fill();
      if (!lit) continue;
      ctx.strokeStyle = colors.lampOn; ctx.lineWidth = G / 4; ctx.lineCap = 'round'; ctx.beginPath();
      for (let r = -2; r <= 2; r++) {
        const a = -Math.PI / 2 + r * 0.65, c = Math.cos(a), s = Math.sin(a);
        ctx.moveTo(mid + c * G, y - G / 2 + s * G); ctx.lineTo(mid + c * G * 1.6, y - G / 2 + s * G * 1.6);
      }
      ctx.stroke(); ctx.lineCap = 'butt';
    }
  }

  BR.craneControl = { reset, near, toggle, off, hook, hookState, update, draw, active: () => on };
})(typeof window !== 'undefined' ? window : globalThis);

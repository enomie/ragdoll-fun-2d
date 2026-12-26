/* Ragdoll Fun — catching an edge, hanging on it and pulling up (the poses are in ledge.js). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N } = BR.PHYS, LG = BR.ledge;
  const { SUB_H, G_ACC, HASTE, keys, S, smooth, stopSteps, sound, solid, enterStand } = BR.controlParts;

  // ledges (ledge.js): m from the shoulder within which a hand gets hold, from which the arms reach out; m/s of falling up to which one can hold on
  const GRIP_REACH = 0.72, SEE_REACH = 1.4, GRIP_FALL = 9, GRIP_RISE = 2.5; // GRIP_RISE: m/s upwards from which on one flies past
  const OVER_REACH = 0.6, OVER_SEARCH = 1, OVER_SPEED = 0.5; // m before the edge where the hips may be, m around them the edge is looked for, m/s that count as coming closer
  const OVER_CLEAR = 0.08; // m the ankles must be predicted above an edge to count as clearing it: the toes hang lower
  const REGRAB = 0.45, HANG_WAIT = 0.15, PULL_TIME = 1.1, PULL_BLEND = 0.15, SWING_LEN = 0.9, SWING_DAMP = 2.5, SWING_MOST = 0.7; // s, s, s, m, 1/s, rad

  /** Place the whole body on its targets (hang, pull-up). */
  function snapAll(d, env) {
    for (let i = 0; i < N; i++) {
      d.ox[i] = S.px[i]; d.oy[i] = S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i];
    }
  }
  /** While the hands hold a ledge, a rope on them gives way. */
  function payOut(d, env) {
    const ropes = env.ropes;
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r], L = rope.pre + Math.hypot(d.x[rope.hold] - rope.ax, d.y[rope.hold] - rope.ay);
      if (rope.on && L > rope.L) BR.setRopeLength(rope, L, d.mass);
    }
    d.pull = d.pullX = d.pullUp = 0;
  }
  /** Over the edge from the pose the body has now, towards standing at sx. u: where in the pull-up that pose fits; else it starts from the hang,
   *  or as far in as the ground below leaves room for. */
  function startPull(d, env, sx, u) {
    S.mode = 'pullup'; S.pullU = u !== undefined ? u : LG.from(env.groundAt(S.lx - S.ls * 0.3, S.ly + 0.5) - S.ly); S.pullT = 0; S.lsx = sx; S.jumpBuffer = 0;
    for (let i = 0; i < N; i++) { S.g0.x[i] = d.x[i]; S.g0.y[i] = d.y[i]; }
  }
  /** Get hold of a ledge: hang on it, or swing a leg over right away (sx: where to) where the ground is too near to hang. */
  function grab(d, env, ledge, sx, u) {
    const s = ledge.s;
    S.lx = ledge.x; S.ly = ledge.y; S.ls = s; d.face = s;
    let vx = 0; for (let i = 0; i < N; i++) vx += (d.x[i] - d.ox[i]) * BR.PHYS.MASS_FRAC[i];
    S.omega = Math.max(-4, Math.min(4, (-s * vx) / SUB_H / SWING_LEN)); // the travel speed becomes a swing
    S.theta = 0; S.holdT = 0; S.restT = S.airT = S.windup = S.landT = S.jumpBuffer = 0; S.jumped = false; stopSteps();
    for (let i = 0; i < N; i++) { S.px[i] = S.g0.x[i] = d.x[i]; S.py[i] = S.g0.y[i] = d.y[i]; }
    S.mode = 'hang';
    if (sx !== undefined) startPull(d, env, sx, u);
    sound(env, 'step', 0.7, ledge.x + s * 0.1, ledge.y);
  }
  /** A ledge within reach of the shoulders while flying or climbing: get hold of it. Over the ground one only does so wanting to get up (Arrow Up
   *  or steering towards it). */
  function tryGrab(d, env, s) {
    const shx = (d.x[I.SHA] + d.x[I.SHB]) * 0.5, shy = (d.y[I.SHA] + d.y[I.SHB]) * 0.5;
    const ledge = LG.find(env, shx, shy, s, GRIP_REACH);
    if (!ledge || ledge.y > shy + 0.3 || (ledge.x - shx) * s < -0.15) return false; // too low, or one is already over it
    if (S.mode === 'air' && S.vy < -GRIP_RISE && ledge.y > shy - 0.1) return false; // flying up past it; an edge overhead is caught at any speed
    const low = env.groundAt(ledge.x - s * 0.3, ledge.y + 0.5) - ledge.y < LG.HANG_HEIGHT;
    const sx = low && (keys.up || keys[s > 0 ? 'right' : 'left']) ? LG.standX(env, ledge.x, ledge.y, s) : NaN;
    if (low && Number.isNaN(sx)) return false;
    grab(d, env, ledge, low ? sx : undefined);
    return true;
  }
  /** In the air before an edge that is too low to hang from and that the feet will not clear: hands on it and over, instead of running into it. */
  function tryOver(d, env, s) {
    const hipX = (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, hipY = (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5, shy = (d.y[I.SHA] + d.y[I.SHB]) * 0.5;
    const ledge = LG.find(env, hipX, hipY, s, OVER_SEARCH);
    if (!ledge) return false;
    const gap = (ledge.x - hipX) * s, feet = Math.max(d.y[I.ANKA], d.y[I.ANKB]);
    if (gap < -0.1 || gap > OVER_REACH || ledge.y <= shy + 0.3 || feet <= ledge.y) return false; // not before it, higher up, or already above it
    const vx = ((d.x[I.HIPA] - d.ox[I.HIPA] + d.x[I.HIPB] - d.ox[I.HIPB]) * 0.5 * s) / SUB_H, toward = keys[s > 0 ? 'right' : 'left'];
    if (vx > OVER_SPEED) { // will the feet be above the top when they get there?
      const t = Math.max(0, gap) / vx;
      if (feet + S.vy * t + 0.5 * G_ACC * t * t < ledge.y - OVER_CLEAR) return false;
    } else if (!(toward || keys.up) || (S.vy < -GRIP_RISE && hipY > ledge.y)) return false; // straight up: wait until the hips are up there
    const sx = LG.standX(env, ledge.x, ledge.y, s);
    if (Number.isNaN(sx)) return false;
    grab(d, env, ledge, sx, LG.over(hipY - ledge.y));
    return true;
  }
  /** Flying or falling: get hold of an edge one looks at or steers towards. */
  function catchLedge(d, env, dir) {
    if (keys.down || S.regrab > 0 || S.vy >= GRIP_FALL) return false;
    if (tryGrab(d, env, d.face) || tryOver(d, env, d.face)) return true;
    return dir !== 0 && dir !== d.face && (tryGrab(d, env, dir) || tryOver(d, env, dir));
  }
  function letGo(d) {
    for (let i = 0; i < N; i++) { d.ox[i] = d.x[i] + S.ls * 0.5 * SUB_H; d.oy[i] = d.y[i]; } // a little away from the edge
    S.mode = 'air'; S.airT = S.fallV = 0; S.jumped = false; S.regrab = REGRAB; S.jumpBuffer = 0;
  }
  /** Hanging and pulling up: the body is animation, the grip is the ledge. */
  function onLedge(d, env, h) {
    const s = S.ls;
    if (!LG.is(env, S.lx, S.ly, s)) { letGo(d); return; } // broken away
    env.placed = true;
    if (S.mode === 'hang') {
      S.holdT += h;
      // a damped pendulum below the hands; the surface below the edge stops the swing towards it
      S.omega += (-(G_ACC / SWING_LEN) * Math.sin(S.theta) - SWING_DAMP * S.omega) * h;
      S.theta = Math.min(SWING_MOST, S.theta + S.omega * h);
      const under = Math.min(0, S.theta);
      if (under < 0 && solid(env, S.lx - s * (0.17 + SWING_LEN * Math.sin(under)), S.ly + SWING_LEN, 0.1)) { S.theta = 0; S.omega = Math.max(0, -S.omega * 0.3); }
      else S.theta = Math.max(-SWING_MOST, S.theta);
      LG.hang(env, S.lx, S.ly, s, S.theta);
      if (S.holdT < HANG_WAIT) LG.blend(env, S.g0.x, S.g0.y, smooth(S.holdT / HANG_WAIT)); // no jump into the pose: the hands travel to the edge
      snapAll(d, env); payOut(d, env);
      if (keys.down) { letGo(d); return; }
      if ((keys.up || S.jumpBuffer > 0) && S.holdT >= HANG_WAIT) {
        const sx = LG.standX(env, S.lx, S.ly, s);
        if (!Number.isNaN(sx)) startPull(d, env, sx);
      }
      return;
    }
    S.pullU = Math.min(1, S.pullU + h * (keys.run ? HASTE : 1) / PULL_TIME); S.pullT += h;
    LG.pull(env, S.lx, S.ly, s, S.lsx, S.pullU);
    if (S.pullT < PULL_BLEND) LG.blend(env, S.g0.x, S.g0.y, smooth(S.pullT / PULL_BLEND));
    snapAll(d, env); payOut(d, env);
    if (S.pullU >= 1) {
      S.jumpBuffer = 0; S.upUsed = keys.up; // the held key does not start the next thing
      enterStand(d, env, (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5);
      sound(env, 'step', 0.5, S.rx, S.ly);
    }
  }

  Object.assign(BR.controlParts, { SEE_REACH, REGRAB, tryGrab, catchLedge, onLedge });
})(typeof window !== 'undefined' ? window : globalThis);

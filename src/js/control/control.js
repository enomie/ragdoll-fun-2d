/* Ragdoll Fun — character control: an active ragdoll. The state machine that decides how much of the body the character controls: stand and getup =
 * hips, torso, legs and feet follow an animation (root motion, foot steps, foot and leg IK), head and arms stay soft on muscles (env.mus, env.tx,
 * env.ty from skeleton.js); air = posture muscles only; limp = no control at all = a plain ragdoll; climb = the rope gets shorter, muscles only
 * shape the posture; scramble (all fours on a steep face) and hang and pull-up on a ledge (ledge.js) are animation again. update() runs before
 * every physics sub-step, only reads the key state and the physics state, and allocates nothing, so the simulation stays deterministic.
 * Keyboard: arrow keys walk, Shift runs, Space / Arrow Up jumps; on a rope, off the ground, Arrow Up / Down climbs and lets out, on a ledge Arrow Up / Space
 * pulls up and Arrow Down lets go; standing, Arrow Down crouches. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, SOLE } = BR.PHYS;
  const { STEEP, STEEP_GAP, JUMP_BUFFER, MUS_BRAKE, FALL_SPEED, BODY_HIT, WALL_HIT, AIR_LIMP, REST_SPEED, REST_TIME, LEG_STAND, DROP, ROPE_CARRIES, HASTE, keys, S, STUCK_DEPTH, stopSteps, press, releaseKeys, BRACE_GETUP, slacken, roped, footed, steep, holds, enterStand, digIn, scramble, REGRAB, tryGrab, catchLedge, onLedge, STROKE, OVERHEAD, OVERSWING, overhead, winchRopes, climbPose, startGetup, getup, land, airControl, HANG_SPEED, stand } = BR.controlParts;

  const POSE_SPEED = 8, POSE_RISE = 1.5; // m/s, the fastest a particle of a posed body can be going at all and upwards
  const LIFT_OFF = 0.15, ROPE_HANGS = 0.5; // s without ground before a rope can be climbed; rope pull (share of the weight) that hangs a limp body on it
  const hold = { x: 0, y: 0 };
  /** Deep in something soft or under sand: stuck until out of it again. */
  function sinking(d, env, hx, hy) {
    const ground = env.groundAt(hx, hy), depth = env.wadeAt(hx, ground).depth;
    // buried: the sand stands above the hips. Only a rope helps, as in a deep mud hole
    S.buried = !!env.sand && env.sand.surface(hx, hy) < hy - 0.15;
    if (S.buried || (depth > STUCK_DEPTH && hy > ground - depth - 0.1)) S.stuck = true; else if (S.stuck && !env.wet(d)) S.stuck = false;
    if (S.buried) BR.control.knock();
  }

  /** A posed body is put in place, so what its particles seem to move is no real speed where the pose jumps (a knee at the crest of a slope) or
   *  the physics pushes it out of an obstacle. Cut it down, or going limp from here flings the body away. */
  function calm(d, h) {
    const most = POSE_SPEED * h, rise = POSE_RISE * h;
    for (let i = 0; i < N; i++) {
      const vx = d.x[i] - d.ox[i], vy = d.y[i] - d.oy[i], v = Math.hypot(vx, vy);
      if (v > most) { d.ox[i] = d.x[i] - vx * most / v; d.oy[i] = d.y[i] - vy * most / v; }
      if (d.y[i] - d.oy[i] < -rise) d.oy[i] = d.y[i] + rise; // and it never goes up fast by itself: that would be a push out of a slope
    }
  }

  /** A plain ragdoll: waiting for a chance to stand, get up or dig in. */
  function limp(d, env, h, hx, hy, dir) {
    // dangling on a rope with the feet on the ground: nothing to get up from
    if (!S.hold && !S.stuck && !S.buried && roped(env) && d.onGround && d.comSpeed(h) < HANG_SPEED) slacken(d, env, hx, hy);
    if (!S.hold && !S.stuck && !S.buried && roped(env) && d.comSpeed(h) < HANG_SPEED && footed(d, env, hx, hy)) { enterStand(d, env, hx, hy); return; }
    // lying still on a surface for a while -> get up
    if (d.contactAge < 0.4 && d.comSpeed(h) < REST_SPEED) S.restT += h; else S.restT = 0;
    // sliding or lying on a steep face: a key towards it digs hands and feet in
    if ((keys.up || dir !== 0) && !S.hold && !S.buried && !S.stuck && d.contactAge < 0.2 && d.comSpeed(h) < 3 && d.pull < 0.1) {
      if (digIn(d, env, hx)) return;
    }
    if (S.restT > REST_TIME && !S.buried && !S.stuck) slacken(d, env, hx, hy); // lying: the rope gives way to getting up
    if (S.restT > REST_TIME && !S.buried && (S.stuck ? d.pull < ROPE_CARRIES * BRACE_GETUP : holds(d, env, hx, hy, BRACE_GETUP)) && !S.hold && env.groundAt(hx, hy) - (hy + LEG_STAND * BR.PHYS.LEG) <= DROP && !steep(env, hx, hy, STEEP - STEEP_GAP)) startGetup(d, env, hx, hy);
  }

  BR.control = {
    keys, releaseKeys, press,
    mode: function () { return S.mode; },
    /** True while standing crouched. */
    crouching: function () { return S.mode === 'stand' && S.duck > 0.5; },
    /** Where the posed figure holds on to the world: the edge it hangs on, or under its feet; null when physics carries the body. */
    footing: function (d) {
      if (S.mode === 'hang' || S.mode === 'pullup') { hold.x = S.lx; hold.y = S.ly; return hold; }
      if (S.mode !== 'stand' && S.mode !== 'getup') return null;
      hold.x = S.rx; hold.y = Math.max(d.y[I.ANKA], d.y[I.ANKB]) + SOLE;
      return hold;
    },
    /** What it holds on to has moved by (dx, dy): the body and everything the animation remembers about the world go along. */
    carry: function (d, dx, dy) {
      const G = S.g0;
      for (let i = 0; i < N; i++) { d.x[i] += dx; d.ox[i] += dx; d.y[i] += dy; d.oy[i] += dy; S.px[i] += dx; S.py[i] += dy; G.x[i] += dx; G.y[i] += dy; }
      S.rx += dx; S.ry += dy; S.lx += dx; S.ly += dy; S.lsx += dx; G.hx += dx; G.hy += dy; G.standY += dy;
      for (let k = 0; k < 2; k++) {
        const w = S.swing[k];
        S.P[k].x += dx; S.P[k].y += dy; G.fx[k] += dx; G.fy[k] += dy; w.sx += dx; w.tx += dx; w.sy += dy; w.ey += dy; w.by += dy;
      }
    },
    /** Something knocks the standing figure over (falling sand). */
    knock: function () { if (S.mode === 'stand' || S.mode === 'getup') { S.mode = 'limp'; S.restT = S.windup = 0; S.jumped = false; stopSteps(); } },
    /** True from sinking deep into something soft until the body is out of it again. */
    stuck: function () { return S.stuck; },
    /** Request a jump; it happens as soon as a foot is on the ground (within a short buffer). */
    jump: function (buffer) { S.jumpBuffer = buffer === undefined ? JUMP_BUFFER : buffer; }, // 0 takes the request back
    /** The pointer holds a body part: the muscles let go while it does. */
    setHold: function (on) { S.hold = on; },
    /** Start over: standing on whatever the feet touch. */
    reset: function (d, env) {
      S.restT = S.getT = S.curseT = S.airT = S.landT = S.windup = S.jumpBuffer = 0; S.hold = S.stuck = S.buried = S.upUsed = false; S.since = 9; S.was = 'stand'; S.regrab = S.stroke = S.phase = 0; S.arms.fill(0); S.brace = 0;
      enterStand(d, env, (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5);
    },

    /** Steer the ragdoll for one sub-step h. env needs: tx, ty, mus (Float64Array N), groundAt(x, y), left(), right(); polys (the obstacles) block walking. */
    update: function (d, env, h) {
      const x = d.x, y = d.y, mus = env.mus;
      S.jumpBuffer = Math.max(0, S.jumpBuffer - h);
      S.landT = Math.max(0, S.landT - h);
      S.riseT = Math.max(0, S.riseT - h);
      env.posed = S.mode === 'stand' || S.mode === 'getup' || S.mode === 'scramble' || S.mode === 'hang' || S.mode === 'pullup'; // the animation places the body: its moves break no glass
      S.regrab = Math.max(0, S.regrab - h);
      env.placed = false; // set by onLedge
      if (env.posed && !roped(env)) calm(d, h); // on a rope the speed is real: the rope pulls
      if (!keys.up) S.upUsed = false;
      if (S.mode !== S.was) { S.was = S.mode; S.since = 0; } else S.since += h;
      mus.fill(0); env.musFree = false; env.musBrake = S.mode === 'stand' || S.mode === 'getup' || S.mode === 'scramble' ? MUS_BRAKE : 0;

      let vy = 0; for (let i = 0; i < N; i++) vy += (y[i] - d.oy[i]) * BR.PHYS.MASS_FRAC[i];
      S.vy = vy / h; // downward speed of the centre of mass: a landing is judged by it, not by a swinging foot
      const hx = (x[I.HIPA] + x[I.HIPB]) * 0.5, hy = (y[I.HIPA] + y[I.HIPB]) * 0.5;
      if (env.wadeAt) sinking(d, env, hx, hy);
      const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      // --- ledges: holding on is stronger than a rope or a bump; only the pointer pulls one off
      if (S.mode === 'hang' || S.mode === 'pullup') {
        if (!S.hold) { onLedge(d, env, h); return; }
        S.mode = 'limp'; S.restT = 0; S.regrab = REGRAB;
      }
      // --- climbing a rope: only off the ground. Arrow Up takes it in, Arrow Down lets it out; from the ground Arrow Up jumps first
      const off = S.mode === 'climb' || (S.mode === 'air' && S.airT > LIFT_OFF) || (S.mode === 'limp' && ((d.groundAge > LIFT_OFF && d.contactAge > LIFT_OFF) || d.pull > ROPE_HANGS)); // toes brushing under a rope that bears one are no footing
      const wants = off && !S.hold && !S.stuck && !S.buried && ((keys.up && !S.upUsed) || keys.down)
        && overhead(env, hy, S.mode === 'climb' ? -OVERSWING : OVERHEAD); // swinging high while climbing does not end it
      if (wants && S.mode !== 'climb') { S.mode = 'climb'; S.jumpBuffer = 0; S.windup = S.airT = 0; S.jumped = false; stopSteps(); }
      if (S.mode === 'climb') {
        // feet on the ground under an upright torso, not on the way up: standing (and, with Arrow Down still held, crouching)
        if (!S.hold && !keys.up && d.onGround) slacken(d, env, hx, hy);
        if (!S.hold && !keys.up && footed(d, env, hx, hy)) { enterStand(d, env, hx, hy); return; }
        if (wants) {
          const up = keys.up ? 1 : -1;
          S.jumpBuffer = 0;
          S.stroke += STROKE * h * (keys.run ? HASTE : 1);
          winchRopes(d, env, h, up, hy);
          if (up > 0 && S.regrab <= 0 && (tryGrab(d, env, d.face) || tryGrab(d, env, -d.face))) return;
          climbPose(d, env, hx, hy);
          return;
        }
        // let go of the key in the air: ready to land; a rope that carries the body turns this into hanging limp below
        S.mode = 'air'; S.airT = S.fallV = 0; S.jumped = true;
      }
      // --- hands on an edge: before a bump against it throws the body
      if (S.mode === 'air' && !S.hold && catchLedge(d, env, dir)) return;
      // --- the muscles let go
      // a rope throws one over when the feet cannot hold against it; without footing (air, stuck) when it carries the body
      const torn = (S.mode === 'stand' || S.mode === 'getup' || S.mode === 'scramble') && !S.stuck ? !holds(d, env, hx, hy, 1) : d.pull > ROPE_CARRIES;
      if (S.mode !== 'limp' && (torn || S.hold || (S.mode !== 'getup' && d.impactBody > BODY_HIT) || (S.mode === 'air' && d.impactFoot > 0 && S.vy > FALL_SPEED) || (S.mode === 'air' && d.impactWall > WALL_HIT) || S.airT > AIR_LIMP)) {
        S.mode = 'limp'; S.restT = 0; S.airT = 0; S.windup = 0; S.jumped = false; stopSteps();
      }
      if (S.mode === 'limp') { limp(d, env, h, hx, hy, dir); return; }
      if (S.mode === 'scramble') { scramble(d, env, h, dir); return; }
      if (S.mode === 'getup') { getup(d, env, h); return; }
      if (S.mode === 'air' && land(d, env, h, hx, hy)) return; // landed on the feet, it goes on as standing below
      if (S.mode === 'stand') { stand(d, env, h, dir, hy); return; }
      if (S.mode === 'air') airControl(d, env);
    },
  };

})(typeof window !== 'undefined' ? window : globalThis);

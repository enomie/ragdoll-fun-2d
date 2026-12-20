/* Ragdoll Fun — character control: an active ragdoll. Keyboard: arrow keys walk, Shift runs, Space / Arrow Up jumps.
 * A state machine decides how much of the body the character controls: stand = hips, torso and legs follow an animation (root motion, foot steps,
 * two-bone IK), head and arms stay soft; air and getup = muscles pull the particles towards a pose (env.mus, env.tx, env.ty from skeleton.js);
 * limp = no control at all = a plain ragdoll. update() runs before every physics sub-step,
 * only reads the key state and the physics state, and allocates nothing, so the simulation stays deterministic. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, RADIUS } = BR.PHYS, SK = BR.skel;

  // movement
  const WALK = 1.8, RUN = 4.5;          // m/s body speed
  const JUMP_UP = 6.4;                  // m/s take-off speed
  const JUMP_BUFFER = 0.12;             // s, a jump pressed just before landing still counts
  const GAIT = [                        // per speed: half = how far a foot lands ahead of the hips (m), T = swing time (s), lift = foot height (m), cycle = rad per metre for the arms
    { half: 0.2, reach: 0.3, T: 0.3, lift: 0.12, cycle: 6.5, arm: 0.45, bend: 0.5, lean: 0.06 },
    { half: 0.3, reach: 0.4, T: 0.24, lift: 0.28, cycle: 4.2, arm: 0.9, bend: 1.1, lean: 0.22 },
  ];
  // muscles: blend per sub-step towards the target pose (physics.js)
  const MUS = { torso: 0.05, head: 0.05, arm: 0.04, knee: 0.12, foot: 0.3 };
  // when the muscles let go
  const FALL_SPEED = 8, BODY_HIT = 3, WALL_HIT = 7, AIR_LIMP = 2; // m/s foot landing, m/s other body part, m/s wall, s in the air
  const REST_SPEED = 0.6, REST_TIME = 0.8, GETUP_TIME = 1.8, BRUSH_TIME = 1.6, LAND_CROUCH = 0.18; // s unless noted
  const LEG_STAND = 0.985;
  const ROPE_PULL = 0.15;               // m, rope stretch beyond which the rope really pulls the body (a slack or just taut rope does not)
  const ACCEL = 14;                     // m/s^2, how fast the walk speed changes
  const SUB_H = BR.PHYS.SUB;

  const keys = { left: false, right: false, run: false };
  const newSwing = () => ({ on: false, u: 0, sx: 0, tx: 0, T: 0.3, lift: 0.1 });
  const S = { vy: 0, g0: { hx: 0, hy: 0, phi: 0, standY: 0, fx: [0, 0], fy: [0, 0] }, px: new Float64Array(N), py: new Float64Array(N), rx: 0, ry: 0, vx: 0, P: [{ x: 0, y: 0 }, { x: 0, y: 0 }], mode: 'stand', jumpBuffer: 0, hold: false, restT: 0, getT: 0, brushT: 0, airT: 0, landT: 0, phase: 0, swing: [newSwing(), newSwing()], arms: [0, 0, 0, 0] };

  function setKey(e, down) {
    const k = e.key;
    if (k === 'ArrowLeft') keys.left = down;
    else if (k === 'ArrowRight') keys.right = down;
    else if (k === 'Shift') keys.run = down;
    else if ((k === ' ' || k === 'ArrowUp') && down && !e.repeat) BR.control.jump();
    else return;
    if (k !== 'Shift') e.preventDefault(); // no page scroll, no button activation by Space
  }
  root.addEventListener('keydown', function (e) { setKey(e, true); });
  root.addEventListener('keyup', function (e) { setKey(e, false); });
  root.addEventListener('blur', function () { keys.left = keys.right = keys.run = false; });

  const smooth = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  /** Targets for hips, torso and legs from the root (S.rx, S.ry), the feet (S.P) and the lean; then snap the particles there. */
  function poseHard(d, env, lean) {
    SK.upper(env, d.face, S.rx, S.ry, lean, S.arms);
    for (let k = 0; k < 2; k++) {
      const f = k ? I.FTB : I.FTA, hip = k ? I.HIPB : I.HIPA;
      env.tx[f] = S.P[k].x; env.ty[f] = S.P[k].y;
      SK.knee(env, k, env.tx[hip], env.ty[hip], S.P[k].x, S.P[k].y, d.face);
    }
    snap(d, env);
  }
  function startGetup(d, env, hx, hy) {
    const G = S.g0, dx = d.x[I.HEAD] - hx, dy = d.y[I.HEAD] - hy;
    S.mode = 'getup'; S.getT = 0; G.hx = hx; G.hy = hy; G.phi = Math.atan2(dx, -dy) * d.face; // torso angle from upright
    G.fx[0] = d.x[I.FTA]; G.fy[0] = d.y[I.FTA]; G.fx[1] = d.x[I.FTB]; G.fy[1] = d.y[I.FTB];
    G.standY = env.groundAt(hx, G.hy) - LEG_STAND * BR.PHYS.LEG;
    for (let i = 0; i < N; i++) { S.px[i] = d.x[i]; S.py[i] = d.y[i]; }
    S.swing[0].on = S.swing[1].on = false;
  }
  function startSwing(sw, sx, tx, T, lift) { sw.on = true; sw.u = 0; sw.sx = sx; sw.tx = tx; sw.T = T; sw.lift = lift; }
  function setArms(a1, a2, b1, b2) { S.arms[0] = a1; S.arms[1] = a2; S.arms[2] = b1; S.arms[3] = b2; }
  const HARD = [I.HIPA, I.HIPB, I.SHA, I.SHB, I.KNA, I.KNB, I.FTA, I.FTB]; // particles the animation places exactly (stand, getup)
  /** Put the animated particles on their targets; their velocity is the animation's own step, not what the constraints did to them. */
  function snap(d, env) {
    for (let n = 0; n < HARD.length; n++) {
      const i = HARD[n];
      d.ox[i] = S.px[i]; d.oy[i] = S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i];
    }
  }
  /** Take over from physics: the hips become the root, the feet stand where they are, snapped to the ground. */
  function enterStand(d, env, hx, hy) {
    S.mode = 'stand'; S.rx = hx; S.ry = hy; S.vx = 0; S.swing[0].on = S.swing[1].on = false;
    for (let k = 0; k < 2; k++) { const f = k ? I.FTB : I.FTA; S.P[k].x = d.x[f]; S.P[k].y = env.groundAt(d.x[f], d.y[f]) - RADIUS[f]; }
    for (let i = 0; i < N; i++) { S.px[i] = d.x[i]; S.py[i] = d.y[i]; }
    S.vx = (d.x[I.HIPA] - d.ox[I.HIPA]) / SUB_H;
  }

  BR.control = {
    keys,
    mode: function () { return S.mode; },
    /** Request a jump; it happens as soon as a foot is on the ground (within a short buffer). */
    jump: function () { S.jumpBuffer = JUMP_BUFFER; },
    /** The pointer holds a body part: the muscles let go while it does. */
    setHold: function (on) { S.hold = on; },
    /** Start over: standing on whatever the feet touch. */
    reset: function (d, env) {
      S.restT = S.getT = S.brushT = S.airT = S.landT = S.phase = S.jumpBuffer = 0; S.hold = false;
      enterStand(d, env, (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5, (d.y[I.HIPA] + d.y[I.HIPB]) * 0.5);
    },

    /** Steer the ragdoll for one sub-step h. env needs: rope, tx, ty, mus (Float64Array N), legMin[2], groundAt(x, y), walkV, stand. */
    update: function (d, env, h) {
      const x = d.x, y = d.y, mus = env.mus;
      S.jumpBuffer = Math.max(0, S.jumpBuffer - h);
      S.landT = Math.max(0, S.landT - h);
      mus.fill(0); env.walkV = 0; env.stand = false;

      let vy = 0; for (let i = 0; i < N; i++) vy += (y[i] - d.oy[i]) * BR.PHYS.MASS_FRAC[i];
      S.vy = vy / h; // downward speed of the centre of mass: a landing is judged by it, not by a swinging foot
      const hx = (x[I.HIPA] + x[I.HIPB]) * 0.5, hy = (y[I.HIPA] + y[I.HIPB]) * 0.5;
      // --- the muscles let go
      if (S.mode !== 'limp' && ((env.rope && env.rope.on && d.stretch > ROPE_PULL) || S.hold || (S.mode !== 'getup' && d.impactBody > BODY_HIT) || (S.mode === 'air' && d.impactFoot > 0 && S.vy > FALL_SPEED) || (S.mode !== 'getup' && d.impactWall > WALL_HIT) || S.airT > AIR_LIMP)) {
        S.mode = 'limp'; S.restT = 0; S.swing[0].on = S.swing[1].on = false;
      }
      if (S.mode === 'limp') {
        // lying still on a surface for a while -> get up
        if (d.contactAge < 0.4 && d.comSpeed(h) < REST_SPEED) S.restT += h; else S.restT = 0;
        if (S.restT > REST_TIME && !(env.rope && env.rope.on && d.stretch > ROPE_PULL) && !S.hold) startGetup(d, env, hx, hy);
        return;
      }

      const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), run = keys.run ? 1 : 0, g = GAIT[run], vel = run ? RUN : WALK;
      let lean = 0, u = 1;

      if (S.mode === 'getup') {
        // animation from the lying pose: the torso turns up around the hips, the feet come under the hips, the hips rise
        S.getT += h / GETUP_TIME; u = Math.min(1, S.getT);
        const q = smooth(u / 0.7), r = smooth((u - 0.3) / 0.7), G = S.g0, f = d.face;
        lean = G.phi * f * (1 - q) ;
        S.rx = G.hx; S.ry = G.hy + (G.standY - G.hy) * r - 0.2 * Math.sin(Math.PI * r);
        for (let k = 0; k < 2; k++) {
          const e = smooth(u / 0.8), tx = G.hx + f * (k ? -0.06 : 0.06), ty = env.groundAt(tx, G.fy[k]) - RADIUS[I.FTA];
          S.P[k].x = G.fx[k] + (tx - G.fx[k]) * e; S.P[k].y = G.fy[k] + (ty - G.fy[k]) * e - 0.15 * Math.sin(Math.PI * e);
        }
        setArms(0.9 * (1 - u) + 0.08 * u, 0.5, 0.6 * (1 - u) - 0.05 * u, 0.4);
        poseHard(d, env, lean);
        mus[I.HEAD] = MUS.head * u; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = MUS.arm;
        if (S.getT >= 1) { enterStand(d, env, S.rx, S.ry); S.brushT = BRUSH_TIME; }
        return;
      } else if (S.mode === 'air') {
        // tucked legs, arms up; landing -> stand
        S.airT += h; lean = 0.12; setArms(2.4, 2.6, 2.2, 2.5); // arms up, legs hang loose
        if (d.onGround && d.groundAge === 0 && S.airT > 0.1) { enterStand(d, env, hx, hy); S.landT = LAND_CROUCH; }
      }

      if (S.mode === 'stand') {
        S.airT = 0;
        if (dir !== 0 && d.face !== dir) { d.flip(S.rx); S.P[0].x = 2 * S.rx - S.P[0].x; S.P[1].x = 2 * S.rx - S.P[1].x; S.swing[0].on = S.swing[1].on = false; }
        // root motion: the hips glide at the walk speed
        const want = dir * vel; S.vx += Math.max(-ACCEL * h, Math.min(ACCEL * h, want - S.vx)); S.rx += S.vx * h;
        S.rx = Math.max(env.left() + 0.3, Math.min(env.right() - 0.3, S.rx));
        // gait: a foot behind the hips by more than half a step swings to land half a step ahead
        const sw = S.swing, P = S.P, moving = Math.abs(S.vx) > 0.3;
        if (!sw[0].on && !sw[1].on) {
          if (moving) {
            const sgn = S.vx > 0 ? 1 : -1, b0 = (S.rx - P[0].x) * sgn, b1 = (S.rx - P[1].x) * sgn, k = b0 > b1 ? 0 : 1, behind = k ? b1 : b0, stance = k ? b0 : b1;
            if (behind > g.half || (Math.abs(b0) < 0.12 && Math.abs(b1) < 0.12)) {
              // the standing foot must not trail further than the leg reaches while this one swings
              const T = Math.max(0.12, Math.min(g.T, (g.reach - stance) / Math.max(0.5, Math.abs(S.vx))));
              startSwing(sw[k], P[k].x, S.rx + sgn * (Math.abs(S.vx) * T + g.half), T, g.lift);
            }
          } else {
            // standing: bring a stray foot back under the hips
            const e0 = P[0].x - (S.rx + d.face * 0.06), e1 = P[1].x - (S.rx - d.face * 0.06), k = Math.abs(e0) > Math.abs(e1) ? 0 : 1;
            if (Math.abs(k ? e1 : e0) > 0.2) startSwing(sw[k], P[k].x, S.rx + d.face * (k ? -0.06 : 0.06), 0.3, 0.06);
          }
        }
        let tyHip = -1e9; const reach = (S.landT > 0 ? 0.82 : LEG_STAND) * BR.PHYS.LEG;
        for (let k = 0; k < 2; k++) {
          const f = sw[k];
          if (f.on) {
            f.u += h / f.T;
            const t = Math.min(1, f.u), e = t * t * (3 - 2 * t);
            P[k].x = f.sx + (f.tx - f.sx) * e;
            P[k].y = env.groundAt(P[k].x, P[k].y) - RADIUS[I.FTA] - f.lift * Math.sin(Math.PI * t);
            if (t >= 1) { f.on = false; P[k].y = env.groundAt(P[k].x, P[k].y) - RADIUS[I.FTA]; }
          } else {
            const gy = env.groundAt(P[k].x, P[k].y);
            if (gy - RADIUS[I.FTA] - P[k].y > 0.35) P[k].y = 1e9; // no ground under this foot
            else P[k].y = gy - RADIUS[I.FTA];
            const dx = Math.max(-reach + 0.1, Math.min(reach - 0.1, S.rx - P[k].x));
            tyHip = Math.max(tyHip, P[k].y - Math.sqrt(reach * reach - dx * dx));
          }
        }
        if (P[0].y > 1e8 && P[1].y > 1e8 || tyHip < -1e8) { S.mode = 'air'; S.airT = 0; return; } // walked off an edge
        S.ry += (tyHip - S.ry) * Math.min(1, h * 25);
        // pose: steps, arms, lean
        if (moving) {
          S.phase += Math.abs(S.vx) * h * g.cycle; lean = g.lean;
          const a = g.arm * Math.sin(S.phase);
          setArms(a, a + g.bend, -a, -a + g.bend); S.brushT = 0;
        } else if (S.brushT > 0) {
          S.brushT -= h; setArms(0.5 + 0.3 * Math.sin(S.brushT * 16), 1.7, -0.05, 0.15); // brushing the dust off
        } else setArms(0.08, 0.25, -0.05, 0.15);
        if (S.landT > 0) lean += 0.15;
        poseHard(d, env, lean); // hips, torso and legs follow the animation exactly; head and arms stay soft
        mus[I.HEAD] = MUS.head; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = MUS.arm;
        // jump
        if (S.jumpBuffer > 0) {
          d.kick(dir * (run ? RUN * 1.1 : WALK * 1.9), -JUMP_UP); d.groundAge = 1; S.jumpBuffer = 0; S.mode = 'air'; S.airT = 0;
          sw[0].on = sw[1].on = false;
        }
        return;
      }

      // --- air: muscles pull the torso, head and arms to the jump pose; the legs hang loose
      SK.upper(env, d.face, hx, hy, lean, S.arms);
      mus[I.HIPA] = mus[I.HIPB] = mus[I.SHA] = mus[I.SHB] = MUS.torso; mus[I.HEAD] = MUS.head;
      mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = MUS.arm;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

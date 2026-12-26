/* Ragdoll Fun — on the feet: stand, walk and run (root motion, gait), crouching, bracing against a rope, the take-off of a jump. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I } = BR.PHYS;
  const { STAND_MIN, WALK, RUN, JUMP_UP, WINDUP, WINDUP_DIP, GAIT, UP_SLOW, DOWN_SLOW, SHORT_STEP, UP_LEAN, DOWN_LEAN, STAND_LEAN, SLOPE_DIP, UP_ARM, GRADE_RATE, HIP_X, MUS, CURSE_TIME, CURSE_DOWN, CURSE_LEAN, CURSE_STEP, CURSE_MUS, HEEL_OFF, LEG_STAND, DROP, G_ACC, PLAIN, DRY, keys, sole, S, STUCK_DEPTH, smooth, stopSteps, takeOff, sound, setArms, BRACE_LEAN, BRACE_FOOT, BRACE_DIP, BRACE_RATE, BRACE_SLOW, WALL_AHEAD, solid, wallAt, headroom, roped, steep, slopeAt, braceFor, liftClear, TOE_DOWN, HEEL_STRIKE, ROLL_RATE, PITCH_RATE, TOE_AHEAD, footDown, poseHard, reachForRopes, startSwing, curse, throwHeadBack, slipOver, FACE_DOWN, faceY, faceAt, enterScramble, digIn, winchRopes } = BR.controlParts;

  // crouching (Arrow Down while standing): m/s, leg lengths into the knees, rad of torso lean, shorter steps (share), 1/s into and out of it
  const CROUCH_WALK = 1.1, CROUCH_DIP = 0.42, CROUCH_LEAN = 0.65, CROUCH_STEP = 0.35, CROUCH_RATE = 7;
  const HANG_SPEED = 1.2;  // m/s, fastest a figure dangling on a rope puts its feet down
  const ACCEL = 14;                     // m/s^2, how fast the walk speed changes
  const SLIPPY = 0.2;       // grip under which one can slip and fall
  const SLIP_FALL = 1;      // m of speed difference (integrated) the legs take while pushing on slippery ground, then they fly off
  const SLIP_CALM = 0.6;    // m/s, how fast that wears off while not pushing
  const POSE_RATE = 12; // 1/s, how fast torso lean and arm angles follow their target while standing: a jump of the hard-placed torso would whip the soft head and arms
  const STEP_OFF = 1.8;     // m/s upwards when walking off an edge
  // walls while standing: the animation places the body exactly, so it must not walk into an obstacle
  const FOOT_PROBE = 0.45; // m above the feet: an obstacle this high is a wall for a swinging foot, not a step
  // what one sub-step of standing has worked out, for the pieces below
  const W = { hy: 0, support: null, dir: 0, to: 0, pulled: 0, landing: 0, windup: 0, depth: 0, jumpShare: 1, stuck: false, slippy: false, climb: 0, steepness: 0, footY: 0, moving: false };

  /** One sub-step on the feet: idle, walking, running, crouched, braced against a rope, and going into a jump. */
  function stand(d, env, h, dir, hy) {
    S.airT = 0;
    W.dir = dir; W.hy = hy;
    crouchAndTurn(d, env, h);
    if (ontoFace(d, env)) return;
    if (!rootMotion(d, env, h)) return;
    const hips = steps(d, env, h);
    if (fallsOff(d, env)) return;
    pose(d, env, h, hips);
    jump(d, env, h);
  }

  /** Down with Arrow Down, braced against the pull of a rope, and facing where one goes (or where one is pulled to). */
  function crouchAndTurn(d, env, h) {
    const dir = W.dir;
    const low = keys.down && !S.stuck && S.windup <= 0 && S.riseT <= 0
      || S.duck > 0.05 && !headroom(env, S.rx, env.groundAt(S.rx, S.ry + 0.4), d.face); // no standing up into what is above
    S.duck += ((low ? 1 : 0) - S.duck) * Math.min(1, h * CROUCH_RATE);
    if (S.duck > 0.25) S.jumpBuffer = 0;
    if (keys.down && roped(env)) winchRopes(d, env, h, -1, W.hy, true); // a taut rope gives way to the crouch
    S.brace += ((S.stuck ? 0 : braceFor(d)) - S.brace) * Math.min(1, h * BRACE_RATE);
    const pulled = Math.abs(S.brace), to = Math.sign(S.brace);
    W.to = to; W.pulled = pulled;
    // standing around, one turns towards the pull; not while getting up from all fours, mirroring would tie knots into the blend
    const turn = S.riseT > 0 ? d.face : dir !== 0 ? dir : pulled > 0.25 && S.windup <= 0 ? to : d.face;
    if (d.face !== turn) { d.flip(S.rx); S.P[0].x = 2 * S.rx - S.P[0].x; S.P[1].x = 2 * S.rx - S.P[1].x; stopSteps(); }
  }

  /** A steep face ahead (up) or an edge onto one (down, backwards): on all fours. */
  function ontoFace(d, env) {
    const dir = W.dir;
    if ((dir !== 0 || keys.up) && !S.stuck && S.riseT <= 0 && S.landT <= 0 && S.windup <= 0 && S.duck < 0.2 && S.since >= STAND_MIN) {
      const s = d.face, ref = env.groundAt(S.rx, S.ry + 0.4), face = faceAt(env, S.rx, ref, s);
      if (face > 0) { enterScramble(d, env, s, S.rx, ref); return true; }
      if (face < 0 && dir !== 0) { const x = S.rx + s * FACE_DOWN; enterScramble(d, env, -s, x, faceY(env, x, ref - face * FACE_DOWN)); return true; }
    }
    return false;
  }

  /** The hips glide at the walk speed, as fast as ground, slope, mud, wall and rope let them. False: slipped, the legs are gone. */
  function rootMotion(d, env, h) {
    const dir = W.dir, to = W.to, pulled = W.pulled;
    const run = keys.run ? 1 : 0, vel = run ? RUN : WALK;
    // how far into the knees: a landing holds deep first and then rises, a jump dips before the take-off
    const landing = S.landT > 0 ? S.landDip * smooth((S.landDur - S.landT) / 0.09) * smooth(S.landT / (0.75 * S.landDur)) : 0; // down quickly, up gently
    const windup = S.windup > 0 ? WINDUP_DIP * Math.sin(Math.PI * 0.6 * (1 - S.windup / WINDUP)) : 0;
    const groundY = env.groundAt(S.rx, S.ry + 0.4), wade = env.wadeAt ? env.wadeAt(S.rx, groundY) : DRY;
    const depth = wade.depth, speed = wade.speed, jumpShare = wade.jump, stuck = depth > STUCK_DEPTH;
    const grip = depth > 0 || !env.surfaceAt ? PLAIN.grip : env.surfaceAt(S.rx, S.ry + 0.4).grip, slippy = grip < SLIPPY;
    const drag = dir !== 0 && dir === -to ? Math.max(BRACE_SLOW, 1 - pulled) : 1; // away from the anchor the rope holds back
    S.grade += (-slopeAt(env, S.rx, S.ry + 0.4) * d.face - S.grade) * Math.min(1, h * GRADE_RATE);
    const climb = S.grade, steepness = Math.min(1, Math.abs(climb));
    // the speed is one along the ground, and a slope slows further
    const incline = (1 - steepness * (climb > 0 ? UP_SLOW : DOWN_SLOW)) / Math.hypot(1, climb);
    const want = stuck || S.riseT > 0 ? 0 : dir * (vel + (CROUCH_WALK - vel) * S.duck) * speed * drag * incline * (1 - Math.min(1, landing * 2)); // a hard landing stops the walk for a moment
    S.vx += Math.max(-ACCEL * grip * h, Math.min(ACCEL * grip * h, want - S.vx));
    if (grip < 1) { const k = slopeAt(env, S.rx, S.ry + 0.4); S.vx += G_ACC * (k / Math.sqrt(1 + k * k)) * (1 - grip) * h; }
    // pushing on slippery ground wears the balance down until the feet fly off
    if (slippy && want !== 0) S.slip += Math.abs(want - S.vx) * h; else S.slip = Math.max(0, S.slip - SLIP_CALM * h);
    if (S.slip > SLIP_FALL) { slipOver(d, env, dir); return false; }
    const nextX = Math.max(env.left() + 0.3, Math.min(env.right() - 0.3, S.rx + S.vx * h)), way = Math.sign(nextX - S.rx);
    const footY = Math.min(S.ry + LEG_STAND * BR.PHYS.LEG, env.groundAt(S.rx, S.ry + 0.4));
    if (way !== 0 && wallAt(env, nextX + way * WALL_AHEAD, footY)) S.vx = 0; else S.rx = nextX;
    W.landing = landing; W.windup = windup; W.depth = depth; W.jumpShare = jumpShare; W.stuck = stuck; W.slippy = slippy;
    W.climb = climb; W.steepness = steepness; W.footY = footY;
    return true;
  }

  /** The gait: each foot steps around its own hip. Returns the height of the hips the feet ask for. */
  function steps(d, env, h) {
    const run = keys.run ? 1 : 0, g = GAIT[run];
    const { dir, to, pulled, landing, windup, depth, slippy, climb, steepness, footY } = W;
    const sw = S.swing, P = S.P, moving = Math.abs(S.vx) > 0.3;
    const sliding = slippy && dir === 0 && moving;
    const short = (1 - SHORT_STEP * steepness) * (1 - CROUCH_STEP * S.duck), half = g.half * short;
    if (sliding) { // both feet glide along under the hips, no steps
      sw[0].on = sw[1].on = false; P[0].x += S.vx * h; P[1].x += S.vx * h;
    } else if (!sw[0].on && !sw[1].on) {
      if (moving) {
        const sgn = S.vx > 0 ? 1 : -1, b0 = (S.rx + HIP_X[0] * d.face - P[0].x) * sgn, b1 = (S.rx + HIP_X[1] * d.face - P[1].x) * sgn;
        const k = b0 > b1 ? 0 : 1, behind = k ? b1 : b0, stance = k ? b0 : b1;
        if (behind > half || (Math.abs(b0) < 0.12 && Math.abs(b1) < 0.12)) {
          // the standing foot must not trail further than the leg reaches while this one swings
          const T = Math.max(0.12, Math.min(g.T, (g.reach * short - stance) / Math.max(0.5, Math.abs(S.vx))));
          let tx = S.rx + HIP_X[k] * d.face + sgn * (Math.abs(S.vx) * T + half);
          while ((tx - S.rx) * sgn > 0.1 && solid(env, tx + sgn * TOE_AHEAD, footY - FOOT_PROBE, 0.1)) tx -= sgn * 0.1; // do not step into a wall
          startSwing(env, d.face, sw[k], S.foot[k], P[k].x, P[k].y, tx, T, g.lift + Math.min(depth, 0.2)); // feet come high out of the mud
          if (depth > 0.05) sound(env, 'lift', 0.5, P[k].x, P[k].y);
        }
      } else {
        // standing: bring a stray foot back under the hips
        // braced, the foot on the side of the pull is set out towards it
        const out = to * pulled * BRACE_FOOT, back = 0.06 + (S.curseT > CURSE_DOWN ? CURSE_STEP : 0); // cursing: a step back
        const t0 = S.rx + d.face * 0.06 + (to === d.face ? out : 0), t1 = S.rx - d.face * back + (to === -d.face ? out : 0);
        const e0 = P[0].x - t0, e1 = P[1].x - t1, k = Math.abs(e0) > Math.abs(e1) ? 0 : 1;
        if (Math.abs(k ? e1 : e0) > (pulled > 0.25 ? 0.12 : 0.2)) startSwing(env, d.face, sw[k], S.foot[k], P[k].x, P[k].y, k ? t1 : t0, 0.3, 0.06);
      }
    }
    let tyHip = -1e9; const reach = (LEG_STAND - Math.max(landing, windup, BRACE_DIP * pulled, CROUCH_DIP * S.duck)) * BR.PHYS.LEG;
    let support = 0, supports = 0; // the height the body walks over: between the feet, a swinging one on its way from step to step
    for (let k = 0; k < 2; k++) {
      const f = sw[k], foot = S.foot[k];
      let carries = false, roll = 0, bend = 0, pitch = 0; // a swinging foot or one over a drop carries no weight
      if (f.on) {
        f.u += h / f.T;
        const t = Math.min(1, f.u), e = t * t * (3 - 2 * t);
        P[k].x = f.sx + (f.tx - f.sx) * e;
        f.by = footDown(env, P[k].x, f.by, d.face, h); pitch = sole.pitch;
        const chord = f.sy + (f.ey - f.sy) * e; // straight from step to step, over whatever rises in between
        P[k].y = Math.min(f.by, chord) - f.lift * Math.sin(Math.PI * t);
        support += chord; supports++;
        // from the pushed-off toes to the heel first
        foot.roll = foot.roll0 + ((f.lift >= GAIT[0].lift ? HEEL_STRIKE * (1 - Math.max(0, Math.min(1, climb * 2))) : 0) - foot.roll0) * smooth(t / 0.65);
        foot.bend *= Math.max(0, 1 - h * ROLL_RATE);
        if (t >= 1) { f.on = false; P[k].y = f.by; sound(env, 'step', moving ? (run ? 0.8 : 0.5) : 0.2, P[k].x, f.by); }
      } else {
        P[k].y = footDown(env, P[k].x, P[k].y, d.face, h); pitch = sole.pitch;
        carries = sole.ground;
        const behind = moving ? (S.rx + HIP_X[k] * d.face - P[k].x) * Math.sign(S.vx) : 0; // the heel lifts as the foot falls behind; the toes stay down
        roll = -HEEL_OFF * smooth((behind - 0.04) / half);
        if (foot.roll > TOE_DOWN && foot.roll + (roll - foot.roll) * Math.min(1, h * ROLL_RATE) <= TOE_DOWN) sound(env, 'toe', run ? 0.6 : 0.35, P[k].x, P[k].y); // the sole rolls down onto the toes
        foot.roll += (roll - foot.roll) * Math.min(1, h * ROLL_RATE);
        bend = Math.max(0, -foot.roll); foot.bend = bend;
      }
      foot.pitch += (pitch - foot.pitch) * Math.min(1, h * PITCH_RATE);
      if (carries) {
        support += P[k].y; supports++;
        const dx = Math.max(-reach + 0.1, Math.min(reach - 0.1, S.rx + HIP_X[k] * d.face - P[k].x));
        tyHip = Math.max(tyHip, P[k].y - Math.sqrt(reach * reach - dx * dx));
      }
    }
    W.moving = moving;
    W.support = supports > 0 && tyHip > -1e8 ? support / supports - reach : null;
    return tyHip;
  }

  /** Too steep to stand, or the hips past an edge: off the feet. */
  function fallsOff(d, env) {
    const sw = S.swing;
    if (steep(env, S.rx, S.ry + 0.4)) { // too steep to stand: hands down if there is a hold, else slide
      if (digIn(d, env, S.rx)) return true;
      liftClear(d, env); takeOff(d); S.mode = 'air'; S.airT = S.fallV = 0; sw[0].on = sw[1].on = false; return true; }
    // the hips are past the edge: fall
    if (env.groundAt(S.rx, S.ry + 0.4) - (S.ry + (LEG_STAND - CROUCH_DIP * S.duck) * BR.PHYS.LEG) > DROP) { liftClear(d, env); takeOff(d);
      // walking off: a little hop, so the trailing foot clears the edge instead of catching on it and whipping up behind
      if (Math.abs(S.vx) > 0.3) { d.kick(0, -STEP_OFF); d.groundAge = 1; }
      S.mode = 'air'; S.airT = S.fallV = 0; sw[0].on = sw[1].on = false; return true; }
    return false;
  }

  /** The hips to their height, arms and lean; then the animation places the body. */
  function pose(d, env, h, tyHip) {
    const { dir, landing, windup, slippy, climb, steepness, moving } = W;
    const run = keys.run ? 1 : 0, g = GAIT[run], mus = env.mus;
    let lean = 0;
    S.stride += ((moving ? 1 : 0) - S.stride) * Math.min(1, h * GRADE_RATE);
    // on a slope the hips follow the line between the feet with bent knees, so they neither hang back on the trailing leg nor jump when it lifts
    if (W.support !== null) tyHip = Math.max(tyHip, W.support + SLOPE_DIP * steepness * S.stride * BR.PHYS.LEG);
    if (tyHip < -1e8) tyHip = S.ry; // both feet in the air for a moment
    S.ry += (tyHip - S.ry) * Math.min(1, h * 25);
    // pose: steps, arms, lean
    const ease = Math.min(1, h * POSE_RATE);
    if (slippy && (moving || S.slip > 0.1)) { // arms paddling for balance
      S.phase += h * 14; lean = -0.15;
      const a = 1.4 + 0.8 * Math.sin(S.phase), b = 1.4 - 0.8 * Math.sin(S.phase);
      setArms(a, a + 0.5, b, b + 0.5, ease); S.curseT = 0;
    } else if (moving) {
      S.phase += Math.abs(S.vx) * h * g.cycle; lean = g.lean;
      const a = g.arm * (1 + UP_ARM * Math.max(0, climb)) * Math.sin(S.phase);
      setArms(a, a + g.bend, -a, -a + g.bend, ease); S.curseT = 0;
    } else if (S.windup > 0) setArms(-0.7, -0.4, -0.8, -0.5, ease); // arms swing back
    else setArms(0.08, 0.25, -0.05, 0.15, S.curseT > 0 ? 1 : ease);
    let cursing = 0;
    if (S.curseT > 0) { S.curseT -= h; cursing = curse(CURSE_TIME - S.curseT); lean -= CURSE_LEAN * cursing; }
    lean += climb * (climb > 0 ? UP_LEAN : DOWN_LEAN) * (moving ? 1 : STAND_LEAN);
    lean += landing * 0.8 + windup * 1.4 + S.duck * CROUCH_LEAN - S.brace * d.face * BRACE_LEAN;
    S.lean += (lean - S.lean) * ease;
    poseHard(d, env, S.lean, 1); // hips, torso and legs follow the animation exactly; head and arms stay soft
    mus[I.HEAD] = MUS.head; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = cursing > 0 ? CURSE_MUS : MUS.arm;
    if (cursing > 0) throwHeadBack(env, d.face, cursing);
    reachForRopes(d, env);
  }

  /** A wanted jump: into the knees first, then off. */
  function jump(d, env, h) {
    const { dir, stuck, jumpShare } = W;
    const run = keys.run ? 1 : 0, sw = S.swing;
    if (stuck) S.jumpBuffer = 0;
    if (S.jumpBuffer > 0 && S.windup <= 0 && S.landT <= 0) { S.windup = WINDUP; S.jumpBuffer = 0; S.curseT = 0; }
    if (S.windup > 0 && (S.windup -= h) <= 0) {
      sound(env, 'step', 0.9, S.rx, S.ry + 0.4); // pushing off
      S.windup = 0; S.jumped = true; // against a wall there is no way forward: straight up
      const go = dir !== 0 && !wallAt(env, S.rx + dir * (WALL_AHEAD + 0.15), env.groundAt(S.rx, S.ry + 0.4)) ? dir : 0;
      if (go === 0) S.vx = 0;
      liftClear(d, env); takeOff(d); d.kick(go * (run ? RUN * 1.1 : WALK * 1.9) * jumpShare, -JUMP_UP * jumpShare); d.groundAge = 1; S.jumpBuffer = 0; S.mode = 'air'; S.airT = S.fallV = 0;
      sw[0].on = sw[1].on = false;
    }
  }

  Object.assign(BR.controlParts, { HANG_SPEED, stand });
})(typeof window !== 'undefined' ? window : globalThis);

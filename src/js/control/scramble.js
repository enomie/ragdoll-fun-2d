/* Ragdoll Fun — on all fours on a steep face: feeling for one, getting on it, moving, and off it again. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, RADIUS, FOOT, SOLE, FEET } = BR.PHYS, SK = BR.skel, LG = BR.ledge;
  const { GRADE_RATE, HIP_X, MUS, LEG_STAND, DROP, NONE, FALLBACK, keys, sole, S, TOP_AHEAD, RISE, smooth, stopSteps, takeOff, sound, setArms, liftClear, footOn, toeBend, ankleExcess, snap, enterStand, HASTE } = BR.controlParts;

  // all fours (scramble) on a steep face, per material (materials.js, crawl). Metres along the surface from the point under the hips
  const CRAWL = [1, 1.8], CRAWL_DOWN = 0.8;          // m/s along the surface: climbing (walk, run), backing down
  const SLIDE_ACC = 6, SLIDE_MOST = 4;                // m/s², m/s: sliding down a face (Shift and down), from the speed of backing down
  const CRAWL_HIP = 0.46, CRAWL_RAISE = 0.03;        // m of the hips off the surface; rad the shoulders are higher than the hips
  const HAND_U = 0.74, FOOT_U = -0.24, HAND_OUT = 0.065; // m, where hands and feet work around, and how far a hand's middle is off the surface
  const PACE = 0.42, PLANTED = 0.6, PACE_LIFT = 0.12;   // m a limb stays planted over, the share of the cycle it does, m it is lifted
  const PAIR = [0, 0.5];                             // cycle offset: hand and foot of different sides move together
  const TOE_DIG = 0.9;                              // rad, the heel off the face on all fours, the toes staying on it (within the ankle's limit)
  const CRAWL_SLACK = 1.05;                           // how far past `to` a face still counts: one limit to get on it, to move and to hold on
  const CRAWL_BLEND = 0.25, CRAWL_OFF = 0.75;        // s into the pose; share of `from` below which one stands up again
  const FACE_STEP = 0.15, FACE_SAMPLES = 4;          // m, how a face is felt for: evenly steep all along, so stairs are none
  const FACE_DOWN = 0.45;                            // m below an edge where one starts to back down
  const CREST_OVER = 0.75, CREST_BLEND = 0.55;       // m ahead the other side of a peak is taken hold of, s of getting over
  const LIMB_HARD = [I.ELA, I.HNA, I.ELB, I.HNB];
  /** The surface at x, for something on a face whose height there is about ref. */
  const faceY = (env, x, ref) => env.groundAt(x, ref - 0.7);
  function crawlOf(env, x, ref) { return env.surfaceAt ? env.surfaceAt(x, faceY(env, x, ref) - 0.1).crawl || NONE : FALLBACK; }
  /** An even face to climb starting at x towards s: its grade (positive = rises that way, negative = falls), 0 if there is none. */
  function faceAt(env, x, ref, s) {
    const c = crawlOf(env, x + s * 0.3, ref);
    let last = faceY(env, x, ref), sum = 0, way = 0;
    if (Math.abs(last - ref) > DROP) return 0;
    for (let n = 1; n <= FACE_SAMPLES; n++) {
      const g = faceY(env, x + s * n * FACE_STEP, last), rise = (last - g) / FACE_STEP;
      if (!way) way = Math.sign(rise);
      if (rise * way < c.from * 0.98 || rise * way > c.to * CRAWL_SLACK) return 0;
      sum += rise; last = g;
    }
    return sum / FACE_SAMPLES;
  }
  /** The grade under a body on all fours at x, facing f uphill: from below the feet to the hands. */
  function crawlGrade(env, x, ref, f) { return (faceY(env, x - f * 0.25, ref) - faceY(env, x + f * 0.4, ref)) / 0.65; }
  /** Down on all fours, head uphill (f), over the surface point at x. over: the pose is not mirrored first but turns into the new one. */
  function enterScramble(d, env, f, x, ref, over) {
    if (over) d.face = f; else if (d.face !== f) d.flip((d.x[I.HIPA] + d.x[I.HIPB]) * 0.5);
    S.mode = 'scramble'; S.rx = x; S.ry = faceY(env, x, ref); S.grade = Math.max(0, crawlGrade(env, x, S.ry, f));
    S.crawlT = 0; S.blend = over ? CREST_BLEND : CRAWL_BLEND; S.phase = 0.3; S.stride = 0; S.slide = 0; S.slip = 0; S.jumpBuffer = S.windup = S.airT = S.curseT = 0; S.jumped = S.fresh = false; stopSteps();
    for (let i = 0; i < N; i++) { S.g0.x[i] = S.px[i] = d.x[i]; S.g0.y[i] = S.py[i] = d.y[i]; }
  }
  /** Onto all fours on whatever face lies under x, to either side. */
  function digIn(d, env, x) {
    const ref = env.groundAt(x, d.y[I.HIPA]);
    if (ref - d.y[I.HIPA] > LEG_STAND * BR.PHYS.LEG + DROP) return false;
    for (let s = -1; s <= 1; s += 2) if (faceAt(env, x - s * 0.2, faceY(env, x - s * 0.2, ref), s) > 0) { enterScramble(d, env, s, x, ref); return true; }
    return false;
  }
  function leaveScramble(d, env, to) {
    liftClear(d, env); if (to === 'limp') S.restT = 0;
    S.mode = to; S.airT = S.fallV = 0;
  }
  /** Back on the feet: over the crest onto the flat ahead, or where one is at the foot of the face. The pose turns into the stand (poseHard). */
  function standUp(d, env, f, move) {
    let hx = (d.x[I.HIPA] + d.x[I.HIPB]) * 0.5;
    if (move >= 0) { const ahead = S.rx + f * TOP_AHEAD; if (Math.abs(faceY(env, ahead, S.ry) - S.ry) < TOP_AHEAD) hx = ahead; }
    const ground = faceY(env, hx, S.ry);
    for (let i = 0; i < N; i++) { S.g0.x[i] = d.x[i]; S.g0.y[i] = d.y[i]; }
    enterStand(d, env, hx, ground - LEG_STAND * BR.PHYS.LEG);
    for (let k = 0; k < 2; k++) { S.P[k].x = hx + HIP_X[k] * f; S.P[k].y = footOn(env, S.P[k].x, ground - SOLE, f); S.foot[k].pitch = sole.pitch; }
    S.fresh = false; S.vx = S.lean = 0; S.riseT = RISE; setArms(0.5, 0.9, 0.3, 0.7);
    env.placed = true;
  }
  /** One sub-step on all fours: hands and feet in turn, planted on the surface; dir as in update. */
  function scramble(d, env, h, dir) {
    const f = d.face, c = crawlOf(env, S.rx, S.ry), move = keys.up || dir === f ? 1 : keys.down || dir === -f ? -1 : 0;
    const grade = crawlGrade(env, S.rx, S.ry, f);
    S.jumpBuffer = 0; S.crawlT += h;
    env.placed = true; // hands, feet and knees hug the face and its crest: contacts there would fling the body
    if (grade > c.to * CRAWL_SLACK) { leaveScramble(d, env, 'limp'); return; } // too steep, or nothing to hold on to
    if (grade < c.from * CRAWL_OFF && S.crawlT > S.blend) { // over the crest, or down at the bottom
      // a peak with a face on its far side: over it, and down that one backwards
      const far = S.rx + f * CREST_OVER, ref = faceY(env, far, S.ry);
      if (move > 0 && faceAt(env, far, ref, f) < 0) { enterScramble(d, env, -f, far, ref, true); return; }
      standUp(d, env, f, move);
      return;
    }
    S.grade += (Math.max(0, grade) - S.grade) * Math.min(1, h * GRADE_RATE);
    const a = Math.atan(S.grade), cos = Math.cos(a), sin = Math.sin(a);
    // speed along the surface; loose ground gives way under it
    const sliding = move < 0 && keys.run; // on hands and feet, which stay where they are on the body
    if (sliding && S.slide === 0) sound(env, 'slip', 0.6, S.rx, S.ry);
    S.slide = sliding ? Math.min(SLIDE_MOST, Math.max(CRAWL_DOWN, S.slide) + SLIDE_ACC * h) : 0;
    const speed = sliding ? -S.slide : move > 0 ? CRAWL[keys.run ? 1 : 0] - c.slip : move < 0 ? -CRAWL_DOWN - c.slip : -c.slip;
    let step = speed * h, nx = Math.max(env.left() + 0.3, Math.min(env.right() - 0.3, S.rx + f * step * cos));
    if (step > 0 && crawlGrade(env, nx, S.ry, f) > c.to * CRAWL_SLACK) { nx = S.rx; step = 0; } // a face too steep ahead: stay
    const ground = faceY(env, nx, S.ry);
    if (ground - S.ry > DROP) { takeOff(d); leaveScramble(d, env, 'air'); return; }
    S.rx = nx; S.ry = ground; S.vx = f * speed * cos;
    S.stride += ((step !== 0 && !sliding ? 1 : 0) - S.stride) * Math.min(1, h * GRADE_RATE);
    const before = S.phase; if (!sliding) S.phase += step * PLANTED / PACE;
    const nX = -f * sin, nY = -cos, hipX = S.rx + nX * CRAWL_HIP, hipY = S.ry + nY * CRAWL_HIP;
    SK.upper(env, f, hipX, hipY, Math.PI / 2 - a - CRAWL_RAISE, S.arms);
    for (let limb = 0; limb < 4; limb++) { // feet A, B, hands A, B
      const k = limb & 1, hand = limb > 1, off = PAIR[hand ? 1 - k : k];
      const p = ((S.phase + off) % 1 + 1) % 1, q = (p - PLANTED) / (1 - PLANTED);
      const along = p < PLANTED ? PACE * (0.5 - p / PLANTED) : PACE * (smooth(q) - 0.5);
      const lift = p < PLANTED ? 0 : PACE_LIFT * Math.sin(Math.PI * q) * S.stride;
      const cx = S.rx + f * ((hand ? HAND_U : FOOT_U) + along) * cos, cy = faceY(env, cx, S.ry), out = (hand ? HAND_OUT : SOLE) + lift;
      if (hand) LG.arm(env, k, cx + nX * out, cy + nY * out, f);
      else {
        // the toes are dug into the face, pointing up it, the heel off it: the ankle is where that leaves it, above the ball of the foot
        const hip = k ? I.HIPB : I.HIPA, ankle = FEET[k][0], off = RADIUS[I.BALLA] + lift;
        let pitch = a - TOE_DIG, tx = 0, ty = 0;
        for (let n = 0; n < 4; n++) {
          const c2 = Math.cos(pitch), s2 = Math.sin(pitch);
          tx = cx + nX * off - (FOOT.ball[0] * c2 + FOOT.ball[1] * s2) * f; ty = cy + nY * off + FOOT.ball[0] * s2 - FOOT.ball[1] * c2;
          env.tx[ankle] = tx; env.ty[ankle] = ty;
          SK.knee(env, k, env.tx[hip], env.ty[hip], tx, ty, f);
          const turn = ankleExcess(env, k, tx, ty, pitch, f);
          if (turn === 0 || n === 3) break;
          pitch += turn;
        }
        SK.foot(env, k, tx, ty, pitch, toeBend(a - pitch), f); // the toes keep lying on the face
      }
      const was = ((before + off) % 1 + 1) % 1;
      if (step !== 0 && !sliding && was >= PLANTED && p < PLANTED) sound(env, 'step', hand ? 0.3 : 0.45, cx, cy); // a limb takes hold, up or down
    }
    if (S.crawlT < S.blend) LG.blend(env, S.g0.x, S.g0.y, smooth(S.crawlT / S.blend));
    snap(d, env);
    for (let n = 0; n < LIMB_HARD.length; n++) { const i = LIMB_HARD[n]; d.ox[i] = S.px[i]; d.oy[i] = S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i]; }
    env.mus[I.HEAD] = MUS.head;
  }

  Object.assign(BR.controlParts, { HASTE, FACE_DOWN, faceY, faceAt, enterScramble, digIn, scramble });
})(typeof window !== 'undefined' ? window : globalThis);

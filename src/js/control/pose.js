/* Ragdoll Fun — the animated body: targets from skeleton.js, placed exactly (stand, getup), the arms on ropes and the curse. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, FOOT, FEET } = BR.PHYS, SK = BR.skel, LG = BR.ledge;
  const { CURSE_UP, CURSE_SHAKING, CURSE_DOWN, CURSE_HEAD, SUB_H, S, RISE, smooth, setArms, wallShift, footOn, TOE_REST, toeBend, ankleExcess } = BR.controlParts;

  const GETUP_BLEND = 0.35;             // share of the getup during which the lying pose turns into the animation
  const OFF_WALL_SPEED = 2; // m/s, fastest the posed body gives way to a wall
  /** Targets for hips, torso and legs from the root (S.rx, S.ry), the feet (S.P) and the lean; then snap the particles there. */
  function poseHard(d, env, lean, w) { // w < 1: only that far from the lying pose towards the animation (start of the getup)
    SK.upper(env, d.face, S.rx, S.ry, lean, S.arms);
    for (let k = 0; k < 2; k++) {
      const ankle = FEET[k][0], hip = k ? I.HIPB : I.HIPA, foot = S.foot[k], c = Math.cos(foot.pitch), s = Math.sin(foot.pitch);
      // rolling: the ankle turns around the point that stays on the ground, the ball (heel up) or the heel (toes up). A shin leaning further
      // than the ankle gives lifts the heel, as a real one does
      let roll = foot.roll, ax = 0, ay = 0;
      for (let n = 0; n < 4; n++) {
        const at = roll < 0 ? FOOT.ball : FOOT.heel, c2 = Math.cos(foot.pitch + roll), s2 = Math.sin(foot.pitch + roll);
        ax = S.P[k].x + (at[0] * (c - c2) + at[1] * (s - s2)) * d.face; ay = S.P[k].y - at[0] * (s - s2) + at[1] * (c - c2);
        env.tx[ankle] = ax; env.ty[ankle] = ay;
        SK.knee(env, k, env.tx[hip], env.ty[hip], ax, ay, d.face);
        const turn = ankleExcess(env, k, ax, ay, foot.pitch + roll, d.face);
        if (turn === 0 || n === 3) break;
        roll += turn;
      }
      SK.foot(env, k, ax, ay, foot.pitch + roll, toeBend(foot.bend + Math.max(0, foot.roll - roll)), d.face); // the toes stay down
    }
    for (let n = 0; w < 1 && n < HARD.length; n++) {
      const i = HARD[n], G = S.g0;
      env.tx[i] = G.x[i] + (env.tx[i] - G.x[i]) * w; env.ty[i] = G.y[i] + (env.ty[i] - G.y[i]) * w;
    }
    for (let k = 0; w < 1 && k < 2; k++) { // points blended one by one can fold a foot over: rebuild it around its ankle from the blended sole
      const [ankle, heel, ball, toe] = FEET[k], f = d.face, tx = env.tx, ty = env.ty;
      const pitch = Math.atan2(ty[heel] - ty[ball], (tx[ball] - tx[heel]) * f);
      const bend = Math.atan2(ty[ball] - ty[toe], (tx[toe] - tx[ball]) * f) + TOE_REST - pitch;
      SK.foot(env, k, tx[ankle], ty[ankle], pitch, toeBend(Math.atan2(Math.sin(bend), Math.cos(bend))), f);
    }
    const out = wallShift(env), most = OFF_WALL_SPEED * SUB_H, shift = Math.max(-most, Math.min(most, out)); // eased: a jump of the body would be a hit too
    if (shift !== 0) { // e.g. the knees going forward into a crouch: the body gives way instead
      S.rx += shift; S.P[0].x += shift; S.P[1].x += shift; S.vx = 0;
      for (let i = 0; i < N; i++) env.tx[i] += shift;
    }
    if (S.riseT > 0) { env.placed = true; LG.blend(env, S.g0.x, S.g0.y, smooth(1 - S.riseT / RISE)); } // up from all fours
    snap(d, env);
  }
  /** An arm on a rope that the posed hand would stretch reaches straight for the last pivot instead: posing it elsewhere would pull the rope and
   *  throw the body down again, and a straight arm towards the anchor never stretches the rope more than it has to. Judged by the posed hand, not
   *  the real one: the reaching arm slackens the rope, and the pose would take over again at once. */
  function reachForRopes(d, env) {
    const ropes = env.ropes, tx = env.tx, ty = env.ty;
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r], hand = rope.hold, elbow = hand - 1, shoulder = hand === I.HNA ? I.SHA : I.SHB;
      if (!rope.on || rope.pre + Math.hypot(tx[hand] - rope.ax, ty[hand] - rope.ay) <= rope.L) continue;
      const dx = rope.ax - tx[shoulder], dy = rope.ay - ty[shoulder], l = Math.hypot(dx, dy) || 1e-6, ux = dx / l, uy = dy / l;
      tx[elbow] = tx[shoulder] + ux * SK.UPPER_ARM; ty[elbow] = ty[shoulder] + uy * SK.UPPER_ARM;
      tx[hand] = tx[elbow] + ux * SK.FOREARM; ty[hand] = ty[elbow] + uy * SK.FOREARM;
    }
  }
  function startSwing(env, f, sw, foot, sx, sy, tx, T, lift) {
    foot.roll0 = foot.roll; sw.on = true; sw.u = 0; sw.by = sw.sy = sy; sw.sx = sx; sw.tx = tx; sw.T = T; sw.lift = lift;
    let ey = sy; // the height it will land at, felt for along the way: a climb may end higher than one look reaches
    for (let n = 1; n <= 6; n++) ey = footOn(env, sx + (tx - sx) * n / 6, ey, f);
    sw.ey = ey;
  }
  /** The silent curse, t s into it: blends the arms as they are towards a fist raised at the sky and shaken twice, the other arm stiff behind,
   *  and back. Returns how far the pose is taken (0 to 1), for torso and head. */
  function curse(t) {
    const w = smooth(t / CURSE_UP) * (1 - smooth((t - CURSE_UP - CURSE_SHAKING) / CURSE_DOWN)), a = S.arms;
    const u = (t - CURSE_UP) / CURSE_SHAKING, shake = u > 0 && u < 1 ? Math.sin(u * 4 * Math.PI) : 0;
    setArms(a[0] + (2.2 + 0.25 * shake - a[0]) * w, a[1] + (2.8 + 0.65 * shake - a[1]) * w, a[2] + (-0.7 - a[2]) * w, a[3] + (-0.75 - a[3]) * w);
    return w;
  }
  /** The face to the sky: the head target turns around the point between the shoulders. */
  function throwHeadBack(env, f, w) {
    const sx = (env.tx[I.SHA] + env.tx[I.SHB]) / 2, sy = (env.ty[I.SHA] + env.ty[I.SHB]) / 2;
    const a = -CURSE_HEAD * w * f, c = Math.cos(a), s = Math.sin(a);
    const x = env.tx[I.HEAD] - sx, y = env.ty[I.HEAD] - sy;
    env.tx[I.HEAD] = sx + x * c - y * s; env.ty[I.HEAD] = sy + x * s + y * c;
  }
  const HARD = [I.HIPA, I.HIPB, I.SHA, I.SHB, I.KNA, I.KNB].concat(FEET[0], FEET[1]); // particles the animation places exactly (stand, getup)
  /** Put the animated particles on their targets; their velocity is the animation's own step, not what the constraints did to them. */
  function snap(d, env) {
    for (let n = 0; n < HARD.length; n++) {
      const i = HARD[n];
      d.ox[i] = S.fresh ? env.tx[i] : S.px[i]; d.oy[i] = S.fresh ? env.ty[i] : S.py[i]; d.x[i] = env.tx[i]; d.y[i] = env.ty[i]; S.px[i] = d.x[i]; S.py[i] = d.y[i];
    }
    S.fresh = false;
  }

  Object.assign(BR.controlParts, { GETUP_BLEND, poseHard, reachForRopes, startSwing, curse, throwHeadBack, snap });
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — from lying to standing, and the curse at the sky that runs out of it. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, SOLE } = BR.PHYS;
  const { MUS, GETUP_TIME, CURSE_TIME, CURSE_LEAD, CURSE_LEAN, CURSE_MUS, PITCH_MAX, LEG_STAND, DROP, sole, S, smooth, stopSteps, setArms, BRACE_LEAN, BRACE_RATE, braceFor, footOn, footRest, kneel, pitchOf, GETUP_BLEND, poseHard, reachForRopes, curse, throwHeadBack, enterStand } = BR.controlParts;

  const FEET_IN = 0.55;                 // share of the getup after which the feet are under the hips
  function startGetup(d, env, hx, hy) {
    const G = S.g0, dx = d.x[I.HEAD] - hx, dy = d.y[I.HEAD] - hy;
    S.mode = 'getup'; S.getT = 0; G.hx = hx; G.hy = hy; G.phi = Math.atan2(dx, -dy) * d.face; // torso angle from upright
    G.fx[0] = d.x[I.ANKA]; G.fy[0] = d.y[I.ANKA]; G.fx[1] = d.x[I.ANKB]; G.fy[1] = d.y[I.ANKB];
    for (let k = 0; k < 2; k++) { G.pitch[k] = pitchOf(d, k, PITCH_MAX); S.foot[k].roll = S.foot[k].bend = 0; }
    G.standY = env.groundAt(hx, G.hy) - LEG_STAND * BR.PHYS.LEG;
    for (let i = 0; i < N; i++) { S.px[i] = G.x[i] = d.x[i]; S.py[i] = G.y[i] = d.y[i]; }
    stopSteps();
  }

  /** One sub-step of getting up: from the lying pose the torso turns up around the hips, the feet come under the hips, the hips rise. */
  function getup(d, env, h) {
    const mus = env.mus;
    S.getT += h / GETUP_TIME;
    const u = Math.min(1, S.getT);
    const q = smooth(u / 0.7), r = smooth((u - 0.3) / 0.7), G = S.g0, f = d.face;
    S.brace += (braceFor(d) - S.brace) * Math.min(1, h * BRACE_RATE);
    let lean = G.phi * (1 - q) - S.brace * f * BRACE_LEAN * q; // G.phi already counts from the facing
    S.rx = G.hx; S.ry = G.hy + (G.standY - G.hy) * r - 0.2 * Math.sin(Math.PI * r);
    for (let k = 0; k < 2; k++) { // the feet slide in along the ground, soles on it, and are there before the hips are up
      const e = smooth(u / FEET_IN), tx = G.hx + f * (k ? -0.06 : 0.06), ty = Math.min(env.groundAt(tx, G.fy[k]), env.groundAt(G.hx, G.hy) + DROP) - SOLE; // no reaching down past an edge
      const x = G.fx[k] + (tx - G.fx[k]) * e, foot = S.foot[k];
      footOn(env, tx, ty, f); foot.pitch = G.pitch[k] + (sole.pitch - G.pitch[k]) * e; foot.bend = Math.max(0, sole.pitch - foot.pitch);
      S.P[k].x = x; S.P[k].y = footRest(env, x, G.fy[k] + (ty - G.fy[k]) * e, f, foot.pitch);
      kneel(env, k, f);
    }
    setArms(0.9 * (1 - u) + 0.08 * u, 1.4 * (1 - u) + 0.5 * u, 0.6 * (1 - u) - 0.05 * u, 1.1 * (1 - u) + 0.4 * u);
    const t = S.getT * GETUP_TIME - (GETUP_TIME - CURSE_LEAD), w = t > 0 ? curse(t) : 0;
    lean -= CURSE_LEAN * w;
    poseHard(d, env, lean, smooth(u / GETUP_BLEND)); // no jump from the lying pose: that would fling the body
    mus[I.HEAD] = MUS.head * u; mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = w > 0 ? CURSE_MUS : MUS.arm;
    if (w > 0) throwHeadBack(env, d.face, w);
    reachForRopes(d, env);
    if (S.getT >= 1) { enterStand(d, env, S.rx, S.ry); S.curseT = CURSE_TIME - CURSE_LEAD; }
  }

  Object.assign(BR.controlParts, { startGetup, getup });
})(typeof window !== 'undefined' ? window : globalThis);

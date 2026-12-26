/* Ragdoll Fun — feet: where the ankle goes on the ground (foot IK), kneeling, and how far a foot turns against its shin. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, RADIUS, FOOT, SOLE, FEET } = BR.PHYS, SK = BR.skel;
  const { HIP_X, ANKLE_UP, ANKLE_DOWN, TOE_UP, TOE_UNDER, LEG_STAND, DROP, S, smooth, PITCH_MAX } = BR.controlParts;

  // feet: the ankle position and pitch come from the ground under heel and ball (foot IK); roll turns the foot on its ball (heel up) or heel (toes up)
  const TOE_DOWN = 0.08;     // rad of toes still up at which the ball of a landing foot is heard
  const SHIN_UP = 2.4, SHIN_FADE = 0.7; // rad from hanging straight down: a shin turned this far up leaves the foot alone, fading in below
  const HEEL_STRIKE = 0.3; // rad, toes up when a stepping foot comes down
  const ROLL_RATE = 14, PITCH_RATE = 30; // 1/s
  const TOE_AHEAD = 0.15;  // m, how far the toes reach before the ankle (a step must not end in a wall)
  const SINK_RATE = 3;                  // m/s, how fast a foot without ground under it sinks to the length of the leg
  const KNEEL_IN = 0.06;                // m, a knee this far under the floor kneels fully
  const sole = { pitch: 0, ground: false }; // result of footOn
  /** Foot IK: the height of the ankle of a flat or sloped foot at x whose ankle is now at height y, facing f. Leaves the pitch of the sole and
   *  whether there is ground in `sole`. Over a drop the height stays as it is. */
  function footOn(env, x, y, f) {
    const low = y + SOLE, heelX = x + FOOT.heel[0] * f, ballX = x + FOOT.ball[0] * f;
    let heel = env.groundAt(heelX, low), ball = env.groundAt(ballX, low);
    const noHeel = heel - low > DROP, noBall = ball - low > DROP;
    sole.pitch = 0; sole.ground = !(noHeel && noBall);
    if (!sole.ground) return y;
    if (!noHeel && !noBall) sole.pitch = Math.atan2(heel - ball, FOOT.ball[0] - FOOT.heel[0]);
    if (Math.abs(sole.pitch) > PITCH_MAX) sole.pitch = 0; // a step: stand flat on the higher side
    const c = Math.cos(sole.pitch), s = Math.sin(sole.pitch);
    let ankle = Infinity;
    if (!noHeel) ankle = heel - RADIUS[I.HEELA] - (FOOT.heel[1] * c - FOOT.heel[0] * s);
    if (!noBall) ankle = Math.min(ankle, ball - RADIUS[I.BALLA] - (FOOT.ball[1] * c - FOOT.ball[0] * s));
    const mid = env.groundAt(x, low); // a crest between heel and ball
    if (mid - low <= DROP) ankle = Math.min(ankle, mid - SOLE / c);
    return ankle;
  }
  /** Foot IK for a foot of the standing figure. Over a drop, or left higher than a step above the ground (a tucked leg at a landing), there is
   *  no ground to put it on: it sinks to the length of the leg below the hips and finds the ground there, instead of staying in the air. */
  function footDown(env, x, y, f, h) {
    const ankle = footOn(env, x, y, f);
    return sole.ground ? ankle : Math.max(y, Math.min(S.ry + LEG_STAND * BR.PHYS.LEG, y + SINK_RATE * h));
  }
  /** Height of the ankle of a foot at x, pitched as given, whose lowest sole point rests on the ground (y: about where the ankle is). Toes
   *  stay flat under a raised heel (bend = -pitch). Without ground under it the height stays as it is. */
  function footRest(env, x, y, f, pitch) {
    const low = y + SOLE, c = Math.cos(pitch), s = Math.sin(pitch), heel = FOOT.heel, ball = FOOT.ball;
    const bx = ball[0] * c + ball[1] * s, by = ball[1] * c - ball[0] * s, tc = Math.cos(Math.max(0, pitch)), ts = Math.sin(Math.max(0, pitch));
    const tx = bx + (FOOT.toe[0] - ball[0]) * tc + (FOOT.toe[1] - ball[1]) * ts, ty = by - (FOOT.toe[0] - ball[0]) * ts + (FOOT.toe[1] - ball[1]) * tc;
    let ankle = Infinity, g = env.groundAt(x + (heel[0] * c + heel[1] * s) * f, low);
    if (g - low <= DROP) ankle = g - RADIUS[I.HEELA] - (heel[1] * c - heel[0] * s);
    g = env.groundAt(x + bx * f, low);
    if (g - low <= DROP) ankle = Math.min(ankle, g - RADIUS[I.BALLA] - by);
    g = env.groundAt(x + tx * f, low);
    if (g - low <= DROP) ankle = Math.min(ankle, g - RADIUS[I.TOEA] - ty);
    return ankle === Infinity ? y : ankle;
  }
  /** Getting up with the hips still low, the knee of the foot placed there would be under the floor (and the floor would lift the foot). It rests
   *  on the floor in front of the hip instead, the foot behind it on its toes. */
  function kneel(env, k, f) {
    const knee = k ? I.KNB : I.KNA, hipX = S.rx + HIP_X[k] * f, foot = S.foot[k], P = S.P[k];
    SK.knee(env, k, hipX, S.ry, P.x, P.y, f);
    const floor = env.groundAt(env.tx[knee], S.ry) - RADIUS[knee], under = env.ty[knee] - floor;
    if (under <= 0 || floor - S.ry > SK.THIGH) return;
    const w = smooth(under / KNEEL_IN), dy = floor - S.ry, kx = hipX + f * Math.sqrt(Math.max(0, SK.THIGH * SK.THIGH - dy * dy));
    foot.pitch += (-PITCH_MAX - foot.pitch) * w; foot.bend = Math.max(0, -foot.pitch);
    const y = footRest(env, P.x, P.y, f, foot.pitch), h = y - floor, x = kx - f * Math.sqrt(Math.max(0, SK.SHIN * SK.SHIN - h * h));
    P.x += (x - P.x) * w; P.y = footRest(env, P.x, y, f, foot.pitch);
  }
  /** Pitch (rad, toes up) of the sole of foot k as the particles lie, at most `most`. */
  function pitchOf(d, k, most) {
    const heel = FEET[k][1], ball = FEET[k][2];
    return Math.max(-most, Math.min(most, Math.atan2(d.y[heel] - d.y[ball], (d.x[ball] - d.x[heel]) * d.face)));
  }
  const TOE_REST = Math.atan2(FOOT.toe[1] - FOOT.ball[1], FOOT.toe[0] - FOOT.ball[0]); // rad, the toes of a flat foot point down a little
  const toeBend = (bend) => Math.max(TOE_UNDER, Math.min(TOE_UP, bend));
  /** How much the sole (pitch, rad) has to turn for the ankle to stay within its range against the shin of leg k, the ankle at (ax, ay). */
  function ankleExcess(env, k, ax, ay, pitch, f) {
    const knee = k ? I.KNB : I.KNA, shin = Math.atan2((ax - env.tx[knee]) * f, ay - env.ty[knee]), a = pitch - shin;
    const over = a > ANKLE_UP ? ANKLE_UP - a : a < -ANKLE_DOWN ? -ANKLE_DOWN - a : 0;
    // with the foot above the knee (legs in the air at the start of the getup) there is no ground to roll on: the fit fades out
    return over * smooth((SHIN_UP - Math.abs(shin)) / SHIN_FADE);
  }

  Object.assign(BR.controlParts, { PITCH_MAX, TOE_DOWN, HEEL_STRIKE, ROLL_RATE, PITCH_RATE, TOE_AHEAD, sole, footOn, footDown, footRest, kneel, pitchOf, TOE_REST, toeBend, ankleExcess });
})(typeof window !== 'undefined' ? window : globalThis);

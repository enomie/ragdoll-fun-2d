/* Ragdoll Fun — changing over between states that more than one part does: onto the feet, off the ground, and pulled off them. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, FEET } = BR.PHYS;
  const { PITCH_MAX, SUB_H, S, tilt, stopSteps, takeOff, sound, headroom, liftClear, footOn, pitchOf } = BR.controlParts;

  const UPPER_BODY = [I.HEAD, I.SHA, I.SHB], LEG_PARTS = [I.KNA, I.KNB].concat(FEET[0], FEET[1]);
  /** The feet fly off forwards (dir), the upper body drops back. Ground friction is an outside force: the one place where rotation is added. */
  function slipOver(d, env, dir) {
    sound(env, 'slip', 0.8, S.rx, S.ry + 0.4);
    liftClear(d, env); takeOff(d);
    for (let n = 0; n < LEG_PARTS.length; n++) { const i = LEG_PARTS[n]; d.ox[i] -= dir * 2.5 * SUB_H; d.oy[i] += 1.5 * SUB_H; }
    for (let n = 0; n < UPPER_BODY.length; n++) d.ox[UPPER_BODY[n]] += dir * 1.5 * SUB_H;
    S.mode = 'limp'; S.restT = S.slip = S.windup = 0; S.jumped = false; stopSteps();
  }
  /** Take over from physics: the hips become the root, the feet stand where they are, snapped to the ground. */
  function enterStand(d, env, hx, hy) {
    S.mode = 'stand'; S.slip = 0; S.fresh = true; // the first snap onto the ground gives no speed
    S.windup = 0; S.curseT = 0; S.jumped = false; S.rx = hx; S.ry = hy; S.vx = 0; S.grade = S.stride = S.riseT = 0; stopSteps();
    S.duck = headroom(env, hx, env.groundAt(hx, hy), d.face) ? 0 : 1; // under something low one comes up crouched
    for (let k = 0; k < 2; k++) {
      const a = FEET[k][0], foot = S.foot[k];
      S.P[k].x = d.x[a]; S.P[k].y = footOn(env, d.x[a], d.y[a], d.face);
      foot.pitch = pitchOf(d, k, PITCH_MAX); foot.roll = foot.bend = 0; // from the angle the foot has right now
    }
    for (let i = 0; i < N; i++) { S.px[i] = d.x[i]; S.py[i] = d.y[i]; }
    S.vx = (d.x[I.HIPA] - d.ox[I.HIPA]) / SUB_H;
    // carry on from the torso angle the body has right now
    S.lean = tilt(d, hx, hy) * d.face;
  }

  Object.assign(BR.controlParts, { slipOver, enterStand });
})(typeof window !== 'undefined' ? window : globalThis);

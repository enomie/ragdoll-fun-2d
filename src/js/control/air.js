/* Ragdoll Fun — in the air: the posture, coming down on the feet, and the arms reaching for an edge. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, FEET } = BR.PHYS, SK = BR.skel, LG = BR.ledge;
  const { MUS, AIR, FALL_SPEED, LEG_STAND, DROP, LAND_TILT, keys, S, tilt, smooth, sound, setArms, steep, slacken, enterStand, SEE_REACH } = BR.controlParts;

  // landing on the feet, by the downward speed at touchdown: from LAND_SOFT (m/s) on the crouch gets deeper and longer, at FALL_SPEED it is a fall
  const LAND_HIP = 0.5; // the least height of the hips over the ground to land on the feet, as a share of the leg length
  const LAND_SOFT = 5, LAND_TIME = [0.25, 0.7], LAND_DIP = [0.06, 0.3]; // [soft, hardest]: s, share of the leg length
  /** Jump (wanted): legs tucked and arms forward on the way up, legs reaching for the ground on the way down. Fall: arms up and searching. */
  function airPose(d, env) {
    const x = d.x, y = d.y, hx = (x[I.HIPA] + x[I.HIPB]) * 0.5, hy = (y[I.HIPA] + y[I.HIPB]) * 0.5, lean = tilt(d, hx, hy) * d.face;
    const down = smooth((S.vy + 1) / 3), wave = Math.sin(S.airT * 9);
    // arm angles against the torso: positive = forward and up; SK.upper takes them from straight down, so take the lean off
    if (S.jumped) {
      setArms(1.9 - 0.7 * down - lean, 2.3 - 0.6 * down - lean, 1.6 - 0.6 * down - lean, 2.1 - 0.5 * down - lean);
      AIR[0] = 1 - 0.5 * down; AIR[1] = -1.5 + down; AIR[2] = 0.4; AIR[3] = -1.1 + 0.6 * down;
    } else {
      setArms(2.3 + 0.4 * wave - lean, 2.7 + 0.4 * wave - lean, 1.9 - 0.4 * wave - lean, 2.4 - 0.4 * wave - lean);
      AIR[0] = 0.4 + 0.25 * wave; AIR[1] = -0.7; AIR[2] = 0.1 - 0.25 * wave; AIR[3] = -0.6;
    }
    SK.upper(env, d.face, hx, hy, lean, S.arms);
    SK.legs(env, d.face, lean, AIR);
    const k = S.jumped ? MUS.jump : MUS.fall, mus = env.mus;
    env.musFree = true;
    mus[I.HEAD] = mus[I.ELA] = mus[I.HNA] = mus[I.ELB] = mus[I.HNB] = mus[I.KNA] = mus[I.KNB] = k;
    for (let n = 0; n < 2; n++) for (let e = 0; e < 4; e++) mus[FEET[n][e]] = k;
  }

  /** A foot touching down under an upright torso: stand (graded by the speed), tilted: tumble. True if this sub-step is over with that. */
  function land(d, env, h, hx, hy) {
    S.airT += h;
    S.fallV = Math.max(S.fallV, S.vy); // the speed before the touchdown: the legs have already slowed the body when it is noticed
    // (only with ground under the hips: a foot left behind on a ledge does not carry a body that is past the edge, and with the hips
    // well above it: legs still hanging beside an edge would end up inside the obstacle, which throws the figure off it)
    if (d.onGround && d.groundAge === 0 && S.airT > 0.1 && env.groundAt(hx, hy) - (hy + LEG_STAND * BR.PHYS.LEG) <= DROP && env.groundAt(hx, hy) - hy >= LAND_HIP * BR.PHYS.LEG && !steep(env, hx, hy + 0.5)) {
      if (Math.abs(tilt(d, hx, hy)) > LAND_TILT) { S.mode = 'limp'; S.restT = 0; return true; }
      const hard = Math.max(0, Math.min(1, (S.fallV - LAND_SOFT) / (FALL_SPEED - LAND_SOFT)));
      slacken(d, env, hx, hy);
      enterStand(d, env, hx, hy);
      sound(env, 'land', 0.45 + 0.55 * hard, hx, hy + 0.4);
      S.landT = S.landDur = LAND_TIME[0] + (LAND_TIME[1] - LAND_TIME[0]) * hard; S.landDip = LAND_DIP[0] + (LAND_DIP[1] - LAND_DIP[0]) * hard;
    }
    return false;
  }

  /** The muscles only shape the posture against the torso (physics keeps flight path and spin, env.musFree). */
  function airControl(d, env) {
    const x = d.x, y = d.y;
    airPose(d, env);
    const shx = (x[I.SHA] + x[I.SHB]) * 0.5, shy = (y[I.SHA] + y[I.SHB]) * 0.5;
    const ledge = !keys.down && S.regrab <= 0 && LG.find(env, shx, shy, d.face, SEE_REACH);
    if (ledge && ledge.y < shy + 0.3 && (ledge.x - shx) * d.face > -0.15) { // the hands reach for the edge
      for (let k = 0; k < 2; k++) LG.arm(env, k, ledge.x, ledge.y - 0.06, d.face);
      env.mus[I.ELA] = env.mus[I.HNA] = env.mus[I.ELB] = env.mus[I.HNB] = MUS.arm;
    }
  }

  Object.assign(BR.controlParts, { land, airControl });
})(typeof window !== 'undefined' ? window : globalThis);

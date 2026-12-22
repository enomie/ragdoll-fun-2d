/* Ragdoll Fun — skeleton: forward kinematics for torso, head and arms, two-bone inverse kinematics for the legs.
 * Everything writes target positions into out.tx / out.ty (one entry per particle); the muscles in physics.js pull the particles there.
 * No allocations: out is created once with BR.skel.makeTargets(). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, REST, FOOT, FEET: PARTS } = BR.PHYS;
  const TOE_X = FOOT.toe[0] - FOOT.ball[0], TOE_Y = FOOT.toe[1] - FOOT.ball[1];
  const len = (a, b) => Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1]);
  const UPPER_ARM = len(I.SHA, I.ELA), FOREARM = len(I.ELA, I.HNA), THIGH = len(I.HIPA, I.KNA), SHIN = len(I.KNA, I.ANKA);

  const UPPER = [I.HEAD, I.SHA, I.SHB], SHOULDERS = [I.SHA, I.SHB], ELBOWS = [I.ELA, I.ELB], HANDS = [I.HNA, I.HNB];
  const POINT = 0.3; // rad
  const HIPS = [I.HIPA, I.HIPB], KNEES = [I.KNA, I.KNB], ANKLES = [I.ANKA, I.ANKB];

  BR.skel = {
    THIGH, SHIN, UPPER_ARM, FOREARM,
    makeTargets: function () { return { tx: new Float64Array(N), ty: new Float64Array(N) }; },

    /** Torso, head and arms around the hip centre (hx, hy). f = facing (1 right, -1 left); lean = forward tilt of the torso (rad);
     *  arms = [upper arm A, forearm A, upper arm B, forearm B], angles from straight down, positive = forward. */
    upper: function (out, f, hx, hy, lean, arms) {
      const tx = out.tx, ty = out.ty, phi = lean * f, c = Math.cos(phi), s = Math.sin(phi);
      tx[I.HIPA] = hx + REST[I.HIPA][0] * f; ty[I.HIPA] = hy;
      tx[I.HIPB] = hx + REST[I.HIPB][0] * f; ty[I.HIPB] = hy;
      for (let k = 0; k < 3; k++) {
        const i = UPPER[k], rx = REST[i][0] * f, ry = REST[i][1]; // rest offset from the hip centre, rotated by the lean
        tx[i] = hx + rx * c - ry * s; ty[i] = hy + rx * s + ry * c;
      }
      for (let k = 0; k < 2; k++) {
        const a1 = arms[k * 2], a2 = arms[k * 2 + 1];
        tx[ELBOWS[k]] = tx[SHOULDERS[k]] + Math.sin(a1) * UPPER_ARM * f; ty[ELBOWS[k]] = ty[SHOULDERS[k]] + Math.cos(a1) * UPPER_ARM;
        tx[HANDS[k]] = tx[ELBOWS[k]] + Math.sin(a2) * FOREARM * f; ty[HANDS[k]] = ty[ELBOWS[k]] + Math.cos(a2) * FOREARM;
      }
    },

    /** Legs from the hip targets (set by upper) and angles against the torso: [hip A, knee A, hip B, knee B], positive = forward. */
    legs: function (out, f, lean, angles) {
      const tx = out.tx, ty = out.ty;
      for (let k = 0; k < 2; k++) {
        const hip = HIPS[k], knee = KNEES[k], ankle = ANKLES[k], a = angles[k * 2] - lean, b = a + angles[k * 2 + 1];
        tx[knee] = tx[hip] + Math.sin(a) * THIGH * f; ty[knee] = ty[hip] + Math.cos(a) * THIGH;
        tx[ankle] = tx[knee] + Math.sin(b) * SHIN * f; ty[ankle] = ty[knee] + Math.cos(b) * SHIN;
        BR.skel.foot(out, k, tx[ankle], ty[ankle], b - POINT, 0, f); // toes point down a little in the air
      }
    },

    /** Heel, ball and toe of foot k around the ankle (ax, ay). pitch: rad, positive = toes up; bend: the toes against the sole, positive = up. */
    foot: function (out, k, ax, ay, pitch, bend, f) {
      const tx = out.tx, ty = out.ty, c = Math.cos(pitch), s = Math.sin(pitch), heel = PARTS[k][1], ball = PARTS[k][2], toe = PARTS[k][3];
      tx[heel] = ax + (FOOT.heel[0] * c + FOOT.heel[1] * s) * f; ty[heel] = ay - FOOT.heel[0] * s + FOOT.heel[1] * c;
      tx[ball] = ax + (FOOT.ball[0] * c + FOOT.ball[1] * s) * f; ty[ball] = ay - FOOT.ball[0] * s + FOOT.ball[1] * c;
      const tc = Math.cos(pitch + bend), ts = Math.sin(pitch + bend);
      tx[toe] = tx[ball] + (TOE_X * tc + TOE_Y * ts) * f; ty[toe] = ty[ball] - TOE_X * ts + TOE_Y * tc;
    },

    /** Two-bone IK for leg k (0 = A, 1 = B): knee target for hip (hx, hy) and foot (fx, fy); the knee bends towards the facing f. */
    knee: function (out, k, hx, hy, fx, fy, f) {
      let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy) || 1e-6;
      const dm = THIGH + SHIN - 1e-3;
      if (d > dm) { dx *= dm / d; dy *= dm / d; d = dm; } // out of reach: leg fully straight
      const a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d), h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
      const ux = dx / d, uy = dy / d;
      // the perpendicular, always turned the same way from the leg: picking it by its x would jump sides when the leg lies flat
      const nx = uy * f, ny = -ux * f;
      const i = k ? I.KNB : I.KNA;
      out.tx[i] = hx + ux * a + nx * h; out.ty[i] = hy + uy * a + ny * h;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — skeleton: forward kinematics for torso, head and arms, two-bone inverse kinematics for the legs.
 * Everything writes target positions into out.tx / out.ty (one entry per particle); the muscles in physics.js pull the particles there.
 * No allocations: out is created once with BR.skel.makeTargets(). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, REST } = BR.PHYS;
  const len = (a, b) => Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1]);
  const UPPER_ARM = len(I.SHA, I.ELA), FOREARM = len(I.ELA, I.HNA), THIGH = len(I.HIPA, I.KNA), SHIN = len(I.KNA, I.FTA);

  BR.skel = {
    THIGH, SHIN,
    makeTargets: function () { return { tx: new Float64Array(N), ty: new Float64Array(N) }; },

    /** Torso, head and arms around the hip centre (hx, hy). f = facing (1 right, -1 left); lean = forward tilt of the torso (rad);
     *  arms = [upper arm A, forearm A, upper arm B, forearm B], angles from straight down, positive = forward. */
    upper: function (out, f, hx, hy, lean, arms) {
      const tx = out.tx, ty = out.ty, phi = lean * f, c = Math.cos(phi), s = Math.sin(phi);
      tx[I.HIPA] = hx + REST[I.HIPA][0] * f; ty[I.HIPA] = hy;
      tx[I.HIPB] = hx + REST[I.HIPB][0] * f; ty[I.HIPB] = hy;
      const up = [I.HEAD, I.SHA, I.SHB];
      for (let k = 0; k < 3; k++) {
        const i = up[k], rx = REST[i][0] * f, ry = REST[i][1]; // rest offset from the hip centre, rotated by the lean
        tx[i] = hx + rx * c - ry * s; ty[i] = hy + rx * s + ry * c;
      }
      const sh = [I.SHA, I.SHB], el = [I.ELA, I.ELB], hn = [I.HNA, I.HNB];
      for (let k = 0; k < 2; k++) {
        const a1 = arms[k * 2], a2 = arms[k * 2 + 1];
        tx[el[k]] = tx[sh[k]] + Math.sin(a1) * UPPER_ARM * f; ty[el[k]] = ty[sh[k]] + Math.cos(a1) * UPPER_ARM;
        tx[hn[k]] = tx[el[k]] + Math.sin(a2) * FOREARM * f; ty[hn[k]] = ty[el[k]] + Math.cos(a2) * FOREARM;
      }
    },

    /** Two-bone IK for leg k (0 = A, 1 = B): knee target for hip (hx, hy) and foot (fx, fy); the knee bends towards the facing f. */
    knee: function (out, k, hx, hy, fx, fy, f) {
      let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy) || 1e-6;
      const dm = THIGH + SHIN - 1e-3;
      if (d > dm) { dx *= dm / d; dy *= dm / d; d = dm; } // out of reach: leg fully straight
      const a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d), h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
      const ux = dx / d, uy = dy / d;
      let nx = -uy, ny = ux; // perpendicular; pick the side that points to the facing
      if (nx * f < 0) { nx = -nx; ny = -ny; }
      const i = k ? I.KNB : I.KNA;
      out.tx[i] = hx + ux * a + nx * h; out.ty[i] = hy + uy * a + ny * h;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

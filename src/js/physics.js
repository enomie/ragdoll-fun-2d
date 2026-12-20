/* Ragdoll Fun — physics: Verlet ragdoll + elastic bungee rope.
 * Units: metres, kilograms, seconds. +y points DOWN (depth). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const G = 9.81;
  const DRAG = 0.0009; // quadratic air drag -> terminal ~100 m/s (small, so the rope maths stays honest)
  const SUB = 1 / 480; // fixed physics step
  const ITER = 12;
  const DAMP = 0.99996;
  const SPLAT_SPEED = 7.0; // impact speed (m/s) above which the floor kills

  // particle indices
  const I = { HEAD: 0, SHA: 1, SHB: 2, HIPA: 3, HIPB: 4, ELA: 5, HNA: 6, ELB: 7, HNB: 8, KNA: 9, FTA: 10, KNB: 11, FTB: 12 };
  const N = 13;
  const REST = [
    [0.0, -0.76],
    [0.09, -0.52], [-0.09, -0.52],
    [0.06, 0.0], [-0.06, 0.0],
    [0.09, -0.22], [0.09, 0.06],
    [-0.09, -0.22], [-0.09, 0.06],
    [0.06, 0.42], [0.06, 0.85],
    [-0.06, 0.42], [-0.06, 0.85],
  ];
  const MASS_FRAC = [0.08, 0.13, 0.13, 0.14, 0.14, 0.03, 0.02, 0.03, 0.02, 0.06, 0.08, 0.06, 0.08];
  const RADIUS = [0.15, 0.11, 0.11, 0.12, 0.12, 0.06, 0.06, 0.06, 0.06, 0.07, 0.08, 0.07, 0.08];

  const d0 = (a, b) => Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1]);
  const C = [];
  function rigid(a, b, grp) { C.push({ a, b, len: d0(a, b), min: 0, max: 0, grp }); }
  function range(a, b, lo, hi, grp) { C.push({ a, b, len: 0, min: lo, max: hi, grp }); }
  // torso box + diagonals
  rigid(I.SHA, I.SHB); rigid(I.HIPA, I.HIPB); rigid(I.SHA, I.HIPA); rigid(I.SHB, I.HIPB);
  rigid(I.SHA, I.HIPB); rigid(I.SHB, I.HIPA);
  // neck (flexible)
  range(I.HEAD, I.SHA, 0.21, 0.3, 'neck'); range(I.HEAD, I.SHB, 0.21, 0.3, 'neck');
  range(I.HEAD, I.HIPA, 0.64, 0.8, 'neck'); range(I.HEAD, I.HIPB, 0.64, 0.8, 'neck');
  // arms & legs
  rigid(I.SHA, I.ELA, 'upperarm'); rigid(I.ELA, I.HNA, 'forearm');
  rigid(I.SHB, I.ELB, 'upperarm'); rigid(I.ELB, I.HNB, 'forearm');
  rigid(I.HIPA, I.KNA, 'thigh'); rigid(I.KNA, I.FTA, 'shin');
  rigid(I.HIPB, I.KNB, 'thigh'); rigid(I.KNB, I.FTB, 'shin');

  function bend(x, y, ox, oy, a, m, b, fx, fy, sign) {
    const dx = x[b] - x[a], dy = y[b] - y[a];
    const dd = dx * dx + dy * dy;
    if (dd < 0.0324) return; // limb folded flat: side undefined
    const t = ((x[m] - x[a]) * dx + (y[m] - y[a]) * dy) / dd;
    const cx = x[a] + dx * t, cy = y[a] + dy * t;
    const qx = x[m] - cx, qy = y[m] - cy;
    if ((qx * fx + qy * fy) * sign < -0.012) {
      const vx = x[m] - ox[m], vy = y[m] - oy[m];
      x[m] = cx - qx; y[m] = cy - qy; // mirror across the limb line (keeps both lengths)
      ox[m] = x[m] - vx; oy[m] = y[m] - vy;
    }
  }

  class Ragdoll {
    constructor(massKg, cx, feetY) {
      this.mass = massKg;
      this.x = new Float64Array(N); this.y = new Float64Array(N);
      this.ox = new Float64Array(N); this.oy = new Float64Array(N);
      this.ax = new Float64Array(N); this.ay = new Float64Array(N);
      this.m = new Float64Array(N); this.im = new Float64Array(N);
      this.lb = new Float64Array(N); this.rb = new Float64Array(N); this.fl = new Float64Array(N);
      this.hitF = new Uint8Array(N); this.hitW = new Int8Array(N);
      this.vN = new Float64Array(N * 2); // [0..N) wall speed, [N..2N) floor speed
      this.broken = new Uint8Array(C.length);
      this.tension = 0; this.stretch = 0; this.ropeD = 0;
      this.maxTension = 0;
      const py = feetY - 0.85;
      for (let i = 0; i < N; i++) {
        this.x[i] = this.ox[i] = cx + REST[i][0];
        this.y[i] = this.oy[i] = py + REST[i][1];
        this.m[i] = massKg * MASS_FRAC[i];
        this.im[i] = 1 / this.m[i];
      }
    }

    /** Mirror the pose left-right around x = cx (front and back sides swap their facing). */
    mirror(cx) {
      for (let i = 0; i < N; i++) { this.x[i] = this.ox[i] = 2 * cx - this.x[i]; }
    }
    /** Strike a jump pose (see jumps.js): arm and leg angles from straight down, the whole body tilted by rot around its centre, then moved back so the ankle midpoint (the rope) stays put.
     *  side = 1 looks right, -1 left. Velocities are cleared; limb lengths are kept. */
    pose(p, side) {
      const x = this.x, y = this.y, a0 = { x: (this.x[I.FTA] + this.x[I.FTB]) / 2, y: (this.y[I.FTA] + this.y[I.FTB]) / 2 }; // the ankles (rope) stay where they were
      const limb = (a, b, c, ang1, ang2) => {
        const l1 = d0(a, b), l2 = d0(b, c);
        x[b] = x[a] + Math.sin(ang1) * l1 * side; y[b] = y[a] + Math.cos(ang1) * l1;
        x[c] = x[b] + Math.sin(ang2) * l2 * side; y[c] = y[b] + Math.cos(ang2) * l2;
      };
      limb(I.SHA, I.ELA, I.HNA, p.arms[0][0], p.arms[0][1]); limb(I.SHB, I.ELB, I.HNB, p.arms[1][0], p.arms[1][1]);
      limb(I.HIPA, I.KNA, I.FTA, p.legs[0][0], p.legs[0][1]); limb(I.HIPB, I.KNB, I.FTB, p.legs[1][0], p.legs[1][1]);
      if (p.rot) {
        const c = this.com(), r = p.rot * side, cs = Math.cos(r), sn = Math.sin(r);
        for (let i = 0; i < N; i++) {
          const dx = x[i] - c.x, dy = y[i] - c.y;
          x[i] = c.x + dx * cs - dy * sn; y[i] = c.y + dx * sn + dy * cs;
        }
      }
      const a1x = (x[I.FTA] + x[I.FTB]) / 2, a1y = (y[I.FTA] + y[I.FTB]) / 2;
      for (let i = 0; i < N; i++) { x[i] += a0.x - a1x; y[i] += a0.y - a1y; this.ox[i] = x[i]; this.oy[i] = y[i]; }
    }
    com() {
      let cx = 0, cy = 0;
      for (let i = 0; i < N; i++) { cx += this.x[i] * MASS_FRAC[i]; cy += this.y[i] * MASS_FRAC[i]; }
      return { x: cx, y: cy };
    }
    comVel(h) {
      let vx = 0, vy = 0;
      for (let i = 0; i < N; i++) { vx += (this.x[i] - this.ox[i]) * MASS_FRAC[i]; vy += (this.y[i] - this.oy[i]) * MASS_FRAC[i]; }
      return { x: vx / (h || SUB), y: vy / (h || SUB) };
    }
    /** Lowest point (largest y + radius) */
    lowest() {
      let best = -1e9, idx = 0;
      for (let i = 0; i < N; i++) { const v = this.y[i] + RADIUS[i]; if (v > best) { best = v; idx = i; } }
      return { y: best, i: idx };
    }
    front() {
      let fx = this.x[I.SHA] - this.x[I.SHB] + this.x[I.HIPA] - this.x[I.HIPB];
      let fy = this.y[I.SHA] - this.y[I.SHB] + this.y[I.HIPA] - this.y[I.HIPB];
      const l = Math.hypot(fx, fy) || 1;
      return { x: fx / l, y: fy / l };
    }
    launch(vx, vy, omega) {
      const c = this.com();
      for (let i = 0; i < N; i++) {
        const rx = this.x[i] - c.x, ry = this.y[i] - c.y;
        const u = vx - omega * ry, v = vy + omega * rx;
        this.ox[i] = this.x[i] - u * SUB;
        this.oy[i] = this.y[i] - v * SUB;
      }
    }
    isBroken(a, b) {
      for (let k = 0; k < C.length; k++) {
        const c = C[k];
        if ((c.a === a && c.b === b) || (c.a === b && c.b === a)) return !!this.broken[k];
      }
      return false;
    }
    /** Tear limbs off. Returns joint positions where it happened. */
    gib(rnd, power) {
      const out = [];
      const prob = { forearm: 0.55, shin: 0.55, upperarm: 0.28, thigh: 0.28, neck: 0.16 };
      const doneGroup = {};
      for (let k = 0; k < C.length; k++) {
        const c = C[k];
        if (!c.grp || !prob[c.grp] || this.broken[k]) continue;
        const key = c.grp + (c.grp === 'neck' ? '' : c.a);
        if (doneGroup[key] === undefined) doneGroup[key] = rnd() < prob[c.grp];
        if (!doneGroup[key]) continue;
        this.broken[k] = 1;
        const j = c.grp === 'neck' ? c.a : c.a;
        out.push({ x: this.x[j], y: this.y[j], i: c.b });
        const s = (2 + rnd() * 6) * power;
        const ang = rnd() * Math.PI * 2;
        this.ox[c.b] -= Math.cos(ang) * s * SUB;
        this.oy[c.b] -= (Math.sin(ang) * s - 3) * SUB;
      }
      return out;
    }

    step(h, env) {
      const x = this.x, y = this.y, ox = this.ox, oy = this.oy, m = this.m, im = this.im;
      const ax = this.ax, ay = this.ay;
      const h2 = h * h;
      // --- forces
      for (let i = 0; i < N; i++) {
        const vx = (x[i] - ox[i]) / h, vy = (y[i] - oy[i]) / h;
        const sp = Math.hypot(vx, vy);
        ax[i] = -DRAG * sp * vx;
        ay[i] = G - DRAG * sp * vy;
      }
      // --- aero stabiliser: a force couple (net force 0, so rope maths stays exact)
      //     that swings the body head-first, like a dart. env.aero = 0..1 strength.
      if (env.aero > 0) {
        let ex = x[I.HEAD] - (x[I.FTA] + x[I.FTB]) * 0.5;
        let ey = y[I.HEAD] - (y[I.FTA] + y[I.FTB]) * 0.5;
        const len = Math.hypot(ex, ey) || 1;
        ex /= len; ey /= len;
        let cx = 0, cy = 0, vcx = 0, vcy = 0;
        for (let i = 0; i < N; i++) {
          cx += x[i] * MASS_FRAC[i]; cy += y[i] * MASS_FRAC[i];
          vcx += (x[i] - ox[i]) * MASS_FRAC[i] / h; vcy += (y[i] - oy[i]) * MASS_FRAC[i] / h;
        }
        let num = 0, den = 1e-6;
        for (let i = 0; i < N; i++) {
          const rx = x[i] - cx, ry = y[i] - cy;
          num += m[i] * (rx * ((y[i] - oy[i]) / h - vcy) - ry * ((x[i] - ox[i]) / h - vcx));
          den += m[i] * (rx * rx + ry * ry);
        }
        const omega = num / den;
        // desired axis = (0,1). sin(error) = ex; if head is above feet push through at full strength
        const s = ey < 0 ? (ex >= 0 ? 1 : -1) : ex;
        const W0 = 3.0, ZETA = 0.8;
        // angular acceleration applied as a rigid rotation field (no net force, no deformation)
        const alpha = env.aero * (W0 * W0 * s - 2 * ZETA * W0 * omega);
        for (let i = 0; i < N; i++) {
          ax[i] += -alpha * (y[i] - cy);
          ay[i] += alpha * (x[i] - cx);
        }
      }
      // --- rope (Hooke spring, only pulls) on one hand particle: the rope force acts on a 3 kg hand, so the body is carried through the arm constraints
      const rope = env.rope;
      this.tension = 0; this.stretch = 0;
      if (rope && rope.on) {
        const A = rope.hold; // the particle the rope hangs on (the hand)
        const hx = x[A], hy = y[A];
        const hvx = (x[A] - ox[A]) / h, hvy = (y[A] - oy[A]) / h;
        const dx = hx - rope.ax, dy = hy - rope.ay;
        const d = Math.hypot(dx, dy) || 1e-6;
        const ux = dx / d, uy = dy / d;
        this.ropeD = d;
        const st = d - rope.L;
        if (st > 0) {
          let F = rope.k * st + rope.c * (hvx * ux + hvy * uy);
          if (F < 0) F = 0;
          ax[A] -= (ux * F) / m[A]; ay[A] -= (uy * F) / m[A];
          this.tension = F; this.stretch = st;
          if (F > this.maxTension) this.maxTension = F;
        }
      }
      // --- integrate
      for (let i = 0; i < N; i++) {
        const nx = x[i] + (x[i] - ox[i]) * DAMP + ax[i] * h2;
        const ny = y[i] + (y[i] - oy[i]) * DAMP + ay[i] * h2;
        ox[i] = x[i]; oy[i] = y[i]; x[i] = nx; y[i] = ny;
      }
      // --- collision bounds (static during the step)
      const lb = this.lb, rb = this.rb, fl = this.fl;
      for (let i = 0; i < N; i++) {
        lb[i] = env.left(y[i]) + RADIUS[i];
        rb[i] = env.right(y[i]) - RADIUS[i];
        fl[i] = env.floor(x[i]) - RADIUS[i];
        this.hitF[i] = 0; this.hitW[i] = 0;
      }
      const fr = this.front();
      const broken = this.broken;
      for (let it = 0; it < ITER; it++) {
        for (let k = 0; k < C.length; k++) {
          if (broken[k]) continue;
          const c = C[k];
          const a = c.a, b = c.b;
          let dx = x[b] - x[a], dy = y[b] - y[a];
          const d = Math.sqrt(dx * dx + dy * dy) || 1e-9;
          let target = c.len;
          if (c.max) {
            if (d < c.min) target = c.min; else if (d > c.max) target = c.max; else continue;
          }
          const diff = (d - target) / d;
          const w = im[a] + im[b];
          const sa = (im[a] / w) * diff, sb = (im[b] / w) * diff;
          x[a] += dx * sa; y[a] += dy * sa;
          x[b] -= dx * sb; y[b] -= dy * sb;
        }
        // anatomy: knees fold backwards, elbows forwards
        bend(x, y, ox, oy, I.HIPA, I.KNA, I.FTA, fr.x, fr.y, 1);
        bend(x, y, ox, oy, I.HIPB, I.KNB, I.FTB, fr.x, fr.y, 1);
        bend(x, y, ox, oy, I.SHA, I.ELA, I.HNA, fr.x, fr.y, -1);
        bend(x, y, ox, oy, I.SHB, I.ELB, I.HNB, fr.x, fr.y, -1);
        // collisions
        for (let i = 0; i < N; i++) {
          if (x[i] < lb[i]) {
            if (!this.hitW[i]) { this.hitW[i] = -1; this.vN[i] = Math.abs((x[i] - ox[i]) / h); }
            x[i] = lb[i];
          } else if (x[i] > rb[i]) {
            if (!this.hitW[i]) { this.hitW[i] = 1; this.vN[i] = Math.abs((x[i] - ox[i]) / h); }
            x[i] = rb[i];
          }
          if (y[i] > fl[i]) {
            if (!this.hitF[i]) { this.hitF[i] = 1; this.vN[i + N] = Math.max(0, (y[i] - oy[i]) / h); }
            y[i] = fl[i];
          }
        }
      }
      // --- speed limiter: contact jams (body wedged against a sloped wall) must never inject energy
      const VMAXH = 55 * h;
      for (let i = 0; i < N; i++) {
        const dx = x[i] - ox[i], dy = y[i] - oy[i], d2 = dx * dx + dy * dy;
        if (d2 > VMAXH * VMAXH) { const k = VMAXH / Math.sqrt(d2); ox[i] = x[i] - dx * k; oy[i] = y[i] - dy * k; }
      }
      // --- contact response + events
      const ev = env.events;
      for (let i = 0; i < N; i++) {
        if (this.hitW[i]) {
          const s = this.vN[i];
          const dir = this.hitW[i];
          x[i] = dir < 0 ? lb[i] : rb[i];
          ox[i] = x[i] + dir * 0.15 * s * h; // bounce back inward (e = .15)
          oy[i] = y[i] - (y[i] - oy[i]) * 0.997;
          if (ev && s > 2.5) ev.push({ type: 'wall', i, speed: s, x: x[i] + dir * RADIUS[i], y: y[i], dir });
        }
        if (this.hitF[i]) {
          const s = this.vN[i + N];
          y[i] = fl[i];
          oy[i] = y[i] + 0.12 * s * h;
          ox[i] = x[i] - (x[i] - ox[i]) * 0.25;
          if (ev && s > 1.2) ev.push({ type: 'floor', i, speed: s, x: x[i], y: y[i] + RADIUS[i] });
        }
      }
    }
  }
  BR.Ragdoll = Ragdoll;

  BR.PHYS = { G, SUB, SPLAT_SPEED, I, N, RADIUS, MASS_FRAC, REST, DRAG };

  /** Closed-form stretch ratio s: peak extension = s * L. K is the rope constant (N). */
  BR.stretchRatio = function (K, massKg) {
    const kappa = K / (massKg * G);
    return (1 + Math.sqrt(1 + 2 * kappa)) / kappa;
  };

  BR.makeRope = function (anchorX, anchorY, L, K, massKg, hold) {
    const k = K / L;
    const c = 2 * 0.05 * Math.sqrt(k * massKg);
    return { ax: anchorX, ay: anchorY, L, K, k, c, on: true, hold: hold === undefined ? I.HNA : hold };
  };
})(typeof window !== 'undefined' ? window : globalThis);

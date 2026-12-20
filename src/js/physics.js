/* Ragdoll Fun — physics: Verlet ragdoll + elastic bungee rope.
 * Units: metres, kilograms, seconds. +y points DOWN (depth). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const G = 9.81;
  const DRAG = 0.0009; // quadratic air drag -> terminal ~100 m/s (small, so the rope maths stays honest)
  const SUB = 1 / 480; // fixed physics step
  const ITER = 12;
  const MUSCLE_V = 8; // m/s, fastest a muscle moves a particle
  const WALK_K = 30; // 1/s, how fast the body follows the walk speed
  const DAMP = 0.99996;
  const POLY_FRICTION = 0.6; // Coulomb friction on polygon obstacles: slopes up to about 35 degrees hold a resting body
  const FLOOR_NY = -0.5;     // a polygon face whose outward normal points up more than this counts as floor (else wall)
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
  const LEG = d0(I.HIPA, I.KNA) + d0(I.KNA, I.FTA); // full leg length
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
      this.mx = new Float64Array(N); this.my = new Float64Array(N); // scratch: muscle displacement
      // contact with polygon obstacles (env.polys): flag, outward normal, velocity (displacement per step) at the first contact of the step
      this.hitP = new Uint8Array(N); this.pnx = new Float64Array(N); this.pny = new Float64Array(N); this.pvx = new Float64Array(N); this.pvy = new Float64Array(N); this.pc = { x: 0, y: 0, nx: 0, ny: 0 };
      this.surf = new Float64Array(N); // y of the surface a particle rests on this step (floor or platform top)
      this.face = 1; // 1 = looks right, -1 = looks left
      this.impactFoot = 0; this.impactBody = 0; this.impactWall = 0; // hardest hit of the last step (m/s): feet and knees / rest of the body (hands excluded) / walls
      this.contactAge = 1; // seconds since any particle touched a surface
      this.groundAge = 0; // seconds since a foot last touched a surface
      this.tension = 0; this.stretch = 0; this.ropeD = 0;
      this.maxTension = 0; this.oneRope = [null]; // oneRope: lets a single env.rope run through the same loop without allocating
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
    /** Turn around: mirror x around cx and keep the velocities (mirrored). Knees and elbows follow the new facing. */
    flip(cx) {
      for (let i = 0; i < N; i++) { this.x[i] = 2 * cx - this.x[i]; this.ox[i] = 2 * cx - this.ox[i]; }
      this.face = -this.face;
    }
    /** Add a velocity (m/s, +y down) to every particle: jumps. */
    kick(vx, vy) {
      for (let i = 0; i < N; i++) { this.ox[i] -= vx * SUB; this.oy[i] -= vy * SUB; }
    }
    /** Speed of the centre of mass (m/s) without allocating. */
    comSpeed(h) {
      let vx = 0, vy = 0;
      for (let i = 0; i < N; i++) { vx += (this.x[i] - this.ox[i]) * MASS_FRAC[i]; vy += (this.y[i] - this.oy[i]) * MASS_FRAC[i]; }
      return Math.hypot(vx, vy) / (h || SUB);
    }
    /** True while a foot touches the floor or a platform (a few ms of grace). */
    get onGround() { return this.groundAge < 0.06; }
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
        if (env.walkV && i !== I.FTA && i !== I.FTB) ax[i] += (env.walkV - vx) * WALK_K; // walking: the body (not the planted feet) is eased towards the walk speed
      }
      // --- aero stabiliser: a force couple (net force 0, so rope maths stays exact)
      //     that swings the body head-first, like a dart. env.aero = 0..1 strength.
      const up = env.upright > 0, aeroStr = up ? env.upright : env.aero;
      if (aeroStr > 0) {
        let ex = x[I.HEAD] - (x[I.FTA] + x[I.FTB]) * 0.5;
        let ey = y[I.HEAD] - (y[I.FTA] + y[I.FTB]) * 0.5;
        const len = Math.hypot(ex, ey) || 1;
        ex /= len; ey /= len;
        if (up) { ex = -ex; ey = -ey; } // upright: head over feet instead of dart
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
        const W0 = up ? 8.0 : 3.0, ZETA = 0.8;
        // angular acceleration applied as a rigid rotation field (no net force, no deformation)
        const alpha = aeroStr * (W0 * W0 * s - 2 * ZETA * W0 * omega);
        for (let i = 0; i < N; i++) {
          ax[i] += -alpha * (y[i] - cy);
          ay[i] += alpha * (x[i] - cx);
        }
      }
      // --- ropes (Hooke springs, only pull), each on one hand particle: the rope force acts on a 3 kg hand, so the body is carried through the arm constraints
      this.tension = 0; this.stretch = 0;
      const ropes = env.ropes || (env.rope ? (this.oneRope[0] = env.rope, this.oneRope) : null);
      for (let r = 0; ropes && r < ropes.length; r++) {
        const rope = ropes[r];
        if (!rope.on) continue;
        const A = rope.hold; // the particle the rope hangs on (the hand)
        const hx = x[A], hy = y[A];
        const hvx = (x[A] - ox[A]) / h, hvy = (y[A] - oy[A]) / h;
        const dx = hx - rope.ax, dy = hy - rope.ay;
        const d = Math.hypot(dx, dy) || 1e-6;
        const ux = dx / d, uy = dy / d;
        this.ropeD = d;
        const st = d + rope.pre - rope.L; // rope.pre: fixed length before the last pivot (rope.js); ax, ay is the last pivot
        if (st > 0) {
          let F = rope.k * st + rope.c * (hvx * ux + hvy * uy);
          if (F < 0) F = 0;
          ax[A] -= (ux * F) / m[A]; ay[A] -= (uy * F) / m[A];
          this.tension += F; if (st > this.stretch) this.stretch = st;
          if (this.tension > this.maxTension) this.maxTension = this.tension;
        }
      }
      // --- integrate
      for (let i = 0; i < N; i++) {
        const nx = x[i] + (x[i] - ox[i]) * DAMP + ax[i] * h2;
        const ny = y[i] + (y[i] - oy[i]) * DAMP + ay[i] * h2;
        ox[i] = x[i]; oy[i] = y[i]; x[i] = nx; y[i] = ny;
      }
      // --- muscles: particle i is eased towards its target (env.tx, env.ty) by env.mus[i] per sub-step (0 = limp, ~0.05 = firm)
      const mus = env.mus;
      if (mus) {
        const cap = MUSCLE_V * h, mx = this.mx, my = this.my;
        let sx = 0, sy = 0, tot = 0;
        for (let i = 0; i < N; i++) {
          let dx = 0, dy = 0;
          const k = mus[i];
          if (k > 0) {
            dx = (env.tx[i] - x[i]) * k; dy = (env.ty[i] - y[i]) * k;
            const m = Math.hypot(dx, dy);
            if (m > cap) { dx *= cap / m; dy *= cap / m; } // a muscle never moves a particle faster than MUSCLE_V
          }
          mx[i] = dx; my[i] = dy; sx += dx * this.m[i]; sy += dy * this.m[i]; tot += this.m[i];
        }
        sx /= tot; sy /= tot; // muscles are internal forces: the rest of the body takes the reaction, the centre of mass stays put
        for (let i = 0; i < N; i++) { x[i] += mx[i] - sx; y[i] += my[i] - sy; }
      }
      // --- collision bounds (static during the step)
      const lb = this.lb, rb = this.rb, fl = this.fl;
      for (let i = 0; i < N; i++) {
        lb[i] = env.left(y[i]) + RADIUS[i];
        rb[i] = env.right(y[i]) - RADIUS[i];
        fl[i] = env.floor(x[i]) - RADIUS[i];
        this.hitF[i] = 0; this.hitW[i] = 0; this.hitP[i] = 0;
      }
      const boxes = env.boxes, polys = env.polys, pc = this.pc;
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
        // legs as struts while standing: hip-foot distance stays above a fraction of the full leg (env.legMin)
        if (env.stand) {
          for (let k = 0; k < 2; k++) {
            const a = k ? I.HIPB : I.HIPA, b = k ? I.FTB : I.FTA;
            const dx = x[b] - x[a], dy = y[b] - y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-9, min = env.legMin[k] * LEG;
            if (d < min) {
              const diff = (d - min) / d, w = im[a] + im[b], sa = (im[a] / w) * diff, sb = (im[b] / w) * diff;
              x[a] += dx * sa; y[a] += dy * sa; x[b] -= dx * sb; y[b] -= dy * sb;
            }
          }
        }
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
            if (!this.hitF[i]) { this.hitF[i] = 1; this.vN[i + N] = Math.max(0, (y[i] - oy[i]) / h); this.surf[i] = fl[i]; }
            y[i] = fl[i];
          }
          if (y[i] < RADIUS[i]) { y[i] = RADIUS[i]; oy[i] = y[i]; } // the ceiling of the level (y = 0)
          if (boxes) {
            const r = RADIUS[i];
            for (let k = 0; k < boxes.length; k++) {
              const b = boxes[k], px = x[i], py = y[i];
              if (px <= b.x0 - r || px >= b.x1 + r || py <= b.y0 - r || py >= b.y1 + r) continue;
              const dl = px - (b.x0 - r), dr = b.x1 + r - px, dt = py - (b.y0 - r), db = b.y1 + r - py;
              const mn = Math.min(dl, dr, dt, db);
              if (mn === dt) {
                if (!this.hitF[i]) { this.hitF[i] = 1; this.vN[i + N] = Math.max(0, (py - oy[i]) / h); }
                this.surf[i] = b.y0 - r; y[i] = b.y0 - r;
              } else if (mn === db) { y[i] = b.y1 + r; oy[i] = y[i]; }
              else if (mn === dl) { x[i] = b.x0 - r; ox[i] = x[i]; }
              else { x[i] = b.x1 + r; ox[i] = x[i]; }
            }
          }
          if (polys) { // slopes, triangles, any polygon: push the particle out along the nearest edge or corner; velocity is handled after the iterations
            const r = RADIUS[i];
            for (let k = 0; k < polys.length; k++) {
              if (!BR.polygon.push(polys[k], x[i], y[i], r, pc)) continue;
              if (!this.hitP[i]) { this.hitP[i] = 1; this.pvx[i] = x[i] - ox[i]; this.pvy[i] = y[i] - oy[i]; }
              this.pnx[i] = pc.nx; this.pny[i] = pc.ny; x[i] = pc.x; y[i] = pc.y;
            }
          }
        }
      }
      // --- speed limiter: contact jams (body wedged against a sloped wall) must never inject energy
      const VMAXH = 55 * h;
      for (let i = 0; i < N; i++) {
        const dx = x[i] - ox[i], dy = y[i] - oy[i], d2 = dx * dx + dy * dy;
        if (d2 > VMAXH * VMAXH) { const k = VMAXH / Math.sqrt(d2); ox[i] = x[i] - dx * k; oy[i] = y[i] - dy * k; }
      }
      if (this.hitF[I.FTA] || this.hitF[I.FTB] || (this.hitP[I.FTA] && this.pny[I.FTA] < FLOOR_NY) || (this.hitP[I.FTB] && this.pny[I.FTB] < FLOOR_NY)) this.groundAge = 0; else this.groundAge += h;
      this.impactFoot = 0; this.impactBody = 0; this.impactWall = 0;
      let touch = false;
      for (let i = 0; i < N; i++) {
        if (this.hitF[i]) {
          touch = true; const v = this.vN[i + N];
          if (i === I.FTA || i === I.FTB || i === I.KNA || i === I.KNB) { if (v > this.impactFoot) this.impactFoot = v; } // legs take a landing
          else if (i !== I.HNA && i !== I.HNB && v > this.impactBody) this.impactBody = v;
        }
        if (this.hitW[i]) { touch = true; if (this.vN[i] > this.impactWall) this.impactWall = this.vN[i]; }
        if (this.hitP[i]) { // a polygon: a face that points mostly up is a floor, anything steeper a wall
          touch = true;
          const v = Math.max(0, -(this.pvx[i] * this.pnx[i] + this.pvy[i] * this.pny[i]) / h);
          if (this.pny[i] < FLOOR_NY) {
            if (i === I.FTA || i === I.FTB || i === I.KNA || i === I.KNB) { if (v > this.impactFoot) this.impactFoot = v; }
            else if (i !== I.HNA && i !== I.HNB && v > this.impactBody) this.impactBody = v;
          } else if (v > this.impactWall) this.impactWall = v;
        }
      }
      if (touch) this.contactAge = 0; else this.contactAge += h;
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
        if (this.hitP[i]) { // bounce a little off the face, friction along it (Coulomb: the tangential speed drops by mu times the normal impulse, so slopes below the friction angle hold)
          const nx = this.pnx[i], ny = this.pny[i], vx = this.pvx[i], vy = this.pvy[i], vn = vx * nx + vy * ny;
          if (vn < 0) {
            const s = -vn / h, e = s > 1 ? 0.12 : 0;
            const tx = vx - vn * nx, ty = vy - vn * ny, tl = Math.sqrt(tx * tx + ty * ty), cut = POLY_FRICTION * (1 + e) * -vn;
            const k = tl > cut ? (tl - cut) / tl : 0, vo = -e * vn;
            ox[i] = x[i] - (tx * k + vo * nx); oy[i] = y[i] - (ty * k + vo * ny);
            if (ev && s > 1.2) ev.push({ type: 'floor', i, speed: s, x: x[i] - nx * RADIUS[i], y: y[i] - ny * RADIUS[i] });
          } else { ox[i] = x[i] - vx; oy[i] = y[i] - vy; } // moving away: keep the velocity, drop the position correction from it
        }
        if (this.hitF[i]) {
          const s = this.vN[i + N];
          y[i] = this.surf[i];
          oy[i] = y[i] + 0.12 * s * h;
          ox[i] = x[i] - (x[i] - ox[i]) * 0.25;
          if (ev && s > 1.2) ev.push({ type: 'floor', i, speed: s, x: x[i], y: y[i] + RADIUS[i] });
        }
      }
    }
  }
  BR.Ragdoll = Ragdoll;

  BR.PHYS = { LEG, G, SUB, SPLAT_SPEED, I, N, RADIUS, MASS_FRAC, REST, DRAG };

  /** Closed-form stretch ratio s: peak extension = s * L. K is the rope constant (N). */
  BR.stretchRatio = function (K, massKg) {
    const kappa = K / (massKg * G);
    return (1 + Math.sqrt(1 + 2 * kappa)) / kappa;
  };

  const REEL_SPEED = 3; // m/s, how fast a slack rope winds in
  const REEL_MIN = 0.5; // m, shortest rope length

  /** Reel in: while one rope pulls, every other slack rope winds in towards the distance its hand has to its anchor, so it becomes taut instead of dangling. Call once per sub-step h. */
  BR.reelIn = function (ropes, doll, massKg, h) {
    let pulling = false;
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      if (rope.on && rope.pre + Math.hypot(doll.x[rope.hold] - rope.ax, doll.y[rope.hold] - rope.ay) > rope.L) pulling = true;
    }
    if (!pulling) return;
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      if (!rope.on) continue;
      const slack = rope.L - rope.pre - Math.hypot(doll.x[rope.hold] - rope.ax, doll.y[rope.hold] - rope.ay);
      if (slack <= 0) continue;
      const L = Math.max(REEL_MIN, rope.L - Math.min(slack, REEL_SPEED * h));
      rope.L = L; rope.k = rope.K / L; rope.c = 2 * 0.05 * Math.sqrt(rope.k * massKg);
    }
  };

  BR.makeRope = function (anchorX, anchorY, L, K, massKg, hold) {
    const k = K / L;
    const c = 2 * 0.05 * Math.sqrt(k * massKg);
    // ax, ay: the last pivot (the anchor while the rope is straight); px, py, side, n: the pivots from the anchor on (rope.js); pre: length of the segments before the last pivot
    const px = new Float64Array(16), py = new Float64Array(16);
    px[0] = anchorX; py[0] = anchorY;
    return { ax: anchorX, ay: anchorY, L, K, k, c, on: true, hold: hold === undefined ? I.HNA : hold, px, py, side: new Int8Array(16), n: 1, pre: 0 };
  };
})(typeof window !== 'undefined' ? window : globalThis);

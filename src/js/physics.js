/* Ragdoll Fun — physics: Verlet ragdoll + rope (elastic or normal).
 * Units: metres, kilograms, seconds. +y points DOWN (depth). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const G = 9.81;
  const DRAG = 0.0009; // quadratic air drag -> terminal ~100 m/s (small, so the rope maths stays honest)
  const SUB = 1 / 480; // fixed physics step
  const ITER = 12;
  const MUSCLE_V = 8; // m/s, fastest a muscle moves a particle
  const MUSCLE_DAMP = 0.5; // share of a muscle's strength that also brakes the limb (in the air)
  const DAMP = 0.99996;
  const CEILING_BOUNCE = 0.8; // share of the upward speed the ceiling plate gives back
  const CEILING_PUSH = 5;     // m/s, the least speed it throws one back with
  const BREAK_KEEP = 0.75; // share of its speed a particle keeps when it breaks through
  const SAND_DRAG = 0.07; // share of its speed a particle in sand loses per sub-step
  const PULL_RATE = 10; // 1/s, how fast Ragdoll.pull follows the rope force
  const FLOOR_NY = -0.5;     // a polygon face whose outward normal points up more than this counts as floor (else wall)

  // particle indices
  const I = { HEAD: 0, SHA: 1, SHB: 2, HIPA: 3, HIPB: 4, ELA: 5, HNA: 6, ELB: 7, HNB: 8, KNA: 9, ANKA: 10, KNB: 11, ANKB: 12, HEELA: 13, BALLA: 14, TOEA: 15, HEELB: 16, BALLB: 17, TOEB: 18 };
  const N = 19;
  // The foot: points of the sole as [forward, down] from the ankle. Heel and ball make a rigid triangle with the ankle, the toe hinges at the ball.
  const FOOT = { heel: [-0.055, 0.045], ball: [0.125, 0.045], toe: [0.205, 0.05] };
  const SOLE = 0.08; // m, height of the ankle above the sole of a flat foot
  const FEET = [[I.ANKA, I.HEELA, I.BALLA, I.TOEA], [I.ANKB, I.HEELB, I.BALLB, I.TOEB]];
  const REST = [
    [0.0, -0.76],
    [0.09, -0.52], [-0.09, -0.52],
    [0.06, 0.0], [-0.06, 0.0],
    [0.09, -0.22], [0.09, 0.06],
    [-0.09, -0.22], [-0.09, 0.06],
    [0.06, 0.42], [0.06, 0.85],
    [-0.06, 0.42], [-0.06, 0.85],
    [0.005, 0.895], [0.185, 0.895], [0.265, 0.9],
    [-0.115, 0.895], [0.065, 0.895], [0.145, 0.9],
  ];
  const MASS_FRAC = [0.08, 0.13, 0.13, 0.14, 0.14, 0.03, 0.02, 0.03, 0.02, 0.06, 0.05, 0.06, 0.05, 0.012, 0.012, 0.006, 0.012, 0.012, 0.006];
  const RADIUS = [0.15, 0.11, 0.11, 0.12, 0.12, 0.06, 0.06, 0.06, 0.06, 0.07, 0.05, 0.07, 0.05, 0.035, 0.035, 0.03, 0.035, 0.035, 0.03];

  // limbs as thick segments [a, b, radius] for the collision with obstacle corners (the particles at the ends collide by themselves)
  const LIMBS = [
    [I.HIPA, I.KNA, 0.085], [I.KNA, I.ANKA, 0.075], [I.HIPB, I.KNB, 0.085], [I.KNB, I.ANKB, 0.075],
    [I.SHA, I.ELA, 0.055], [I.ELA, I.HNA, 0.055], [I.SHB, I.ELB, 0.055], [I.ELB, I.HNB, 0.055],
    [I.SHA, I.HIPA, 0.1], [I.SHB, I.HIPB, 0.1],
  ];
  const LIMB_REACH = 0.12; // m, how far past a corner a limb is still put back

  const d0 = (a, b) => Math.hypot(REST[a][0] - REST[b][0], REST[a][1] - REST[b][1]);
  const LEG = d0(I.HIPA, I.KNA) + d0(I.KNA, I.ANKA); // full leg length
  const C = [];
  function rigid(a, b) { C.push({ a, b, len: d0(a, b), min: 0, max: 0 }); }
  function range(a, b, lo, hi) { C.push({ a, b, len: 0, min: lo, max: hi }); }
  // torso box + diagonals
  rigid(I.SHA, I.SHB); rigid(I.HIPA, I.HIPB); rigid(I.SHA, I.HIPA); rigid(I.SHB, I.HIPB);
  rigid(I.SHA, I.HIPB); rigid(I.SHB, I.HIPA);
  // neck (flexible)
  range(I.HEAD, I.SHA, 0.21, 0.3); range(I.HEAD, I.SHB, 0.21, 0.3);
  range(I.HEAD, I.HIPA, 0.64, 0.8); range(I.HEAD, I.HIPB, 0.64, 0.8);
  // arms & legs
  rigid(I.SHA, I.ELA); rigid(I.ELA, I.HNA);
  rigid(I.SHB, I.ELB); rigid(I.ELB, I.HNB);
  rigid(I.HIPA, I.KNA); rigid(I.KNA, I.ANKA);
  rigid(I.HIPB, I.KNB); rigid(I.KNB, I.ANKB);
  for (const [ankle, heel, ball, toe] of FEET) { rigid(ankle, heel); rigid(ankle, ball); rigid(heel, ball); rigid(ball, toe); }
  const LEGS = new Uint8Array(N); // knees and feet: they take a landing
  for (const i of [I.KNA, I.KNB].concat(FEET[0], FEET[1])) LEGS[i] = 1;

  // Joint limits: the angle of a limb segment against its parent segment (rad, positive = forward; 0 = straight on).
  // The parent of an upper arm and a thigh is the torso, pointing from the shoulders to the hips.
  // A knee only folds backwards, an elbow only forwards; the hip is [back, forward / up]. The shoulder has no limit: a real arm gets up behind the
  // body by turning out to the side, which in the side view is the full circle (a stop there folds the elbow of an arm on a rope).
  const LIMIT = { hip: [-0.7, 2.4], knee: [-2.5, 0], elbow: [0, 2.6], ankle: [0.35, 1.84], toe: [0.2, 1.24] };
  // The ankle limit is the angle of ankle -> ball against the shin, the toe limit that of ball -> toe against ankle -> ball.
  const JOINT_STIFF = 0.2;   // fraction of the excess corrected per iteration
  const JOINT_STEP = 0.003;  // rad, most a joint is turned back per iteration: a badly bent joint returns smoothly instead of snapping
  const TURN = 2 * Math.PI;

  /** Turn the limb end c around the joint j until the angle against the parent direction (px, py) is inside lim. The correction is shared by mass, so it adds no momentum. */
  function joint(d, j, c, px, py, lim) {
    const x = d.x, y = d.y, f = d.face;
    const u = (x[c] - x[j]) * f, v = y[c] - y[j];
    const mid = (lim[0] + lim[1]) / 2;
    let rel = Math.atan2(u, v) - Math.atan2(px * f, py) - mid;
    rel -= TURN * Math.floor(rel / TURN + 0.5); // to the turn around the middle of the range
    const half = (lim[1] - lim[0]) / 2;
    const excess = rel > half ? rel - half : rel < -half ? rel + half : 0;
    if (excess === 0) return;
    if (!d.turned) { d.turned = true; d.before = d.angular(); } // remember the angular momentum before the first correction
    const turn = -Math.max(-JOINT_STEP, Math.min(JOINT_STEP, excess * JOINT_STIFF));
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const dx = (u * cs + v * sn - u) * f, dy = v * cs - u * sn - v;
    const share = d.m[j] / (d.m[j] + d.m[c]);
    const cx = dx * share, cy = dy * share, jx = -dx * (1 - share), jy = -dy * (1 - share);
    x[c] += cx; y[c] += cy; x[j] += jx; y[j] += jy;
    // the previous position moves along: turning a joint back must not give it speed, or the body gets flung
    d.ox[c] += cx; d.oy[c] += cy; d.ox[j] += jx; d.oy[j] += jy;
    // a hard stop: whatever still turns the limb further out of its range is taken away, shared by mass as well
    const vx = (x[c] - d.ox[c]) - (x[j] - d.ox[j]), vy = (y[c] - d.oy[c]) - (y[j] - d.oy[j]);
    const nx = y[c] - y[j], ny = x[j] - x[c], r2 = nx * nx + ny * ny || 1e-9; // direction in which the angle grows (for f = 1)
    const out = ((vx * nx + vy * ny) * f) / r2; // rad per step
    if (out * excess <= 0) return;
    const sx = out * f * nx, sy = out * f * ny;
    d.ox[c] += sx * share; d.oy[c] += sy * share; d.ox[j] -= sx * (1 - share); d.oy[j] -= sy * (1 - share);
  }

  /** A foot must not turn inside out: the rigid distances of its triangle hold just as well mirrored, and then the collision takes the top
   *  of the shoe for its sole and draws it around a corner, where the figure hangs. A mirrored ankle goes back across the line from heel to
   *  ball; shared by mass, and the previous positions move along, so it gives no momentum. */
  function footSide(d, ankle, heel, ball) {
    const x = d.x, y = d.y, ex = x[ball] - x[heel], ey = y[ball] - y[heel], l2 = ex * ex + ey * ey || 1e-9;
    const cross = ex * (y[ankle] - y[heel]) - ey * (x[ankle] - x[heel]); // below 0 for a foot that looks right
    if (cross * d.face <= 0) return;
    if (!d.turned) { d.turned = true; d.before = d.angular(); }
    const dx = (2 * ey * cross) / l2, dy = (-2 * ex * cross) / l2; // twice the way from the ankle to the line
    const share = d.m[ankle] / (d.m[ankle] + d.m[heel] + d.m[ball]);
    for (let e = 0; e < 3; e++) {
      const i = e === 0 ? ankle : e === 1 ? heel : ball, k = e === 0 ? 1 - share : -share;
      x[i] += dx * k; y[i] += dy * k; d.ox[i] += dx * k; d.oy[i] += dy * k;
    }
  }

  function limitJoints(d) {
    d.turned = false;
    const x = d.x, y = d.y;
    const tx = (x[I.HIPA] + x[I.HIPB] - x[I.SHA] - x[I.SHB]) / 2, ty = (y[I.HIPA] + y[I.HIPB] - y[I.SHA] - y[I.SHB]) / 2;
    joint(d, I.HIPA, I.KNA, tx, ty, LIMIT.hip);
    joint(d, I.HIPB, I.KNB, tx, ty, LIMIT.hip);
    joint(d, I.KNA, I.ANKA, x[I.KNA] - x[I.HIPA], y[I.KNA] - y[I.HIPA], LIMIT.knee);
    joint(d, I.KNB, I.ANKB, x[I.KNB] - x[I.HIPB], y[I.KNB] - y[I.HIPB], LIMIT.knee);
    for (let k = 0; k < 2; k++) {
      const ankle = FEET[k][0], ball = FEET[k][2], toe = FEET[k][3], knee = k ? I.KNB : I.KNA;
      footSide(d, ankle, FEET[k][1], ball);
      joint(d, ankle, ball, x[ankle] - x[knee], y[ankle] - y[knee], LIMIT.ankle);
      joint(d, ball, toe, x[ball] - x[ankle], y[ball] - y[ankle], LIMIT.toe);
    }
    joint(d, I.ELA, I.HNA, x[I.ELA] - x[I.SHA], y[I.ELA] - y[I.SHA], LIMIT.elbow);
    joint(d, I.ELB, I.HNB, x[I.ELB] - x[I.SHB], y[I.ELB] - y[I.SHB], LIMIT.elbow);
    if (d.turned) d.spinBack(d.before); // a joint has no motor against the world: the whole body keeps its spin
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
      this.mx = new Float64Array(N); this.my = new Float64Array(N); // scratch: muscle displacement
      // contact with polygon obstacles (env.polys): flag, outward normal, velocity (displacement per step) at the first contact of the step
      this.hitP = new Uint8Array(N); this.pnx = new Float64Array(N); this.pny = new Float64Array(N); this.pvx = new Float64Array(N); this.pvy = new Float64Array(N); this.pfr = new Float64Array(N); this.pbn = new Float64Array(N); this.pmat = new Array(N).fill(''); this.pshape = new Array(N).fill(null); this.hitMat = ''; this.hitX = 0; this.hitV = new Float64Array(N); this.hitNX = new Float64Array(N); this.hitNY = new Float64Array(N); this.pc = { x: 0, y: 0, nx: 0, ny: 0 };
      this.surf = new Float64Array(N); // y of the floor a particle rests on this step
      this.face = 1; // 1 = looks right, -1 = looks left
      this.impactFoot = 0; this.impactBody = 0; this.impactWall = 0; // hardest hit of the last step (m/s): feet and knees / rest of the body / walls; hands never count
      this.contactAge = 1; // seconds since any particle touched a surface
      this.groundAge = 0; // seconds since a foot last touched a surface
      this.stretch = 0; // m, how far the most stretched rope is stretched
      this.pull = 0; // hardest pull of a rope, as a share of the body weight
      this.pullX = 0; this.pullUp = 0; // all ropes together with their direction, same measure: towards +x, and upwards
      const py = feetY - REST[I.ANKA][1];
      for (let i = 0; i < N; i++) {
        this.x[i] = this.ox[i] = cx + REST[i][0];
        this.y[i] = this.oy[i] = py + REST[i][1];
        this.m[i] = massKg * MASS_FRAC[i];
        this.im[i] = 1 / this.m[i];
      }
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
    com() {
      let cx = 0, cy = 0;
      for (let i = 0; i < N; i++) { cx += this.x[i] * MASS_FRAC[i]; cy += this.y[i] * MASS_FRAC[i]; }
      return { x: cx, y: cy };
    }
    /** Make the particle shifts (mx, my) internal: no net translation and, with spin, no net rotation. */
    balance(spin) {
      const mx = this.mx, my = this.my, x = this.x, y = this.y;
      let sx = 0, sy = 0, cx = 0, cy = 0;
      for (let i = 0; i < N; i++) { sx += mx[i] * MASS_FRAC[i]; sy += my[i] * MASS_FRAC[i]; cx += x[i] * MASS_FRAC[i]; cy += y[i] * MASS_FRAC[i]; }
      let turn = 0, inertia = 1e-9;
      for (let i = 0; spin && i < N; i++) {
        const rx = x[i] - cx, ry = y[i] - cy;
        turn += MASS_FRAC[i] * (rx * (my[i] - sy) - ry * (mx[i] - sx)); inertia += MASS_FRAC[i] * (rx * rx + ry * ry);
      }
      turn /= inertia;
      for (let i = 0; i < N; i++) { mx[i] -= sx - turn * (y[i] - cy); my[i] -= sy + turn * (x[i] - cx); }
    }

    /** Angular momentum per unit mass about the centre of mass, per step; also leaves the centre (cx, cy) and the spread (moment of inertia) behind. */
    angular() {
      const x = this.x, y = this.y, ox = this.ox, oy = this.oy;
      let cx = 0, cy = 0, vx = 0, vy = 0;
      for (let i = 0; i < N; i++) { const m = MASS_FRAC[i]; cx += x[i] * m; cy += y[i] * m; vx += (x[i] - ox[i]) * m; vy += (y[i] - oy[i]) * m; }
      let l = 0, spread = 1e-9;
      for (let i = 0; i < N; i++) {
        const rx = x[i] - cx, ry = y[i] - cy;
        l += MASS_FRAC[i] * (rx * (y[i] - oy[i] - vy) - ry * (x[i] - ox[i] - vx)); spread += MASS_FRAC[i] * (rx * rx + ry * ry);
      }
      this.cx = cx; this.cy = cy; this.spread = spread;
      return l;
    }

    /** Turn the whole body's speed so that the angular momentum is `before` again. */
    spinBack(before) {
      const turn = (before - this.angular()) / this.spread;
      for (let i = 0; i < N; i++) { this.ox[i] += turn * (this.y[i] - this.cy); this.oy[i] -= turn * (this.x[i] - this.cx); }
    }

    /** Move the segment a -> b by `depth` against (nx, ny) at the point t along it; the ends share the push and take the contact. */
    shove(a, b, t, depth, nx, ny, poly) {
      const x = this.x, y = this.y, wa = 1 - t, wb = t, push = depth / (wa * wa + wb * wb);
      for (let e = 0; e < 2; e++) {
        const i = e ? b : a, w = e ? wb : wa;
        if (w > 0.25) { // an end far from the contact keeps its own velocity
          if (!this.hitP[i]) { this.hitP[i] = 1; this.pvx[i] = x[i] - this.ox[i]; this.pvy[i] = y[i] - this.oy[i]; }
          this.pnx[i] = -nx; this.pny[i] = -ny; this.pfr[i] = poly.friction; this.pbn[i] = poly.bounce; this.pmat[i] = poly.mat; this.pshape[i] = poly;
        }
        x[i] -= nx * w * push; y[i] -= ny * w * push;
      }
    }

    /** A corner of an obstacle must not poke through a limb or a sole between two particles. */
    corners(polys) {
      const x = this.x, y = this.y, ox = this.ox, oy = this.oy, c = this.pc;
      for (let n = 0; n < LIMBS.length; n++) {
        const a = LIMBS[n][0], b = LIMBS[n][1];
        for (let k = 0; k < polys.length; k++) {
          if (BR.polygon.limb(polys[k], x[a], y[a], x[b], y[b], ox[a], oy[a], ox[b], oy[b], LIMBS[n][2], LIMB_REACH, c)) this.shove(a, b, c.t, c.depth, c.nx, c.ny, polys[k]);
        }
      }
      for (let n = 0; n < 2; n++) {
        const foot = FEET[n], ankle = foot[0];
        for (let s = 1; s < 3; s++) {
          const a = foot[s], b = foot[s + 1];
          let ux = x[b] - x[a], uy = y[b] - y[a];
          const l = Math.hypot(ux, uy) || 1e-9; ux /= l; uy /= l;
          const nx = -uy * this.face, ny = ux * this.face; // out of the sole, away from the ankle
          for (let k = 0; k < polys.length; k++) {
            if (!BR.polygon.corner(polys[k], x[a], y[a], x[b], y[b], nx, ny, RADIUS[a], SOLE - RADIUS[a], c)) continue;
            this.shove(a, b, c.t, c.depth, nx, ny, polys[k]);
            x[ankle] -= nx * c.depth * 0.5; y[ankle] -= ny * c.depth * 0.5; // the ankle goes along, else the rigid foot pulls the sole back
          }
        }
      }
    }

    /** A hard hit breaks a breakable shape (breakSpeed > 0): env.shatter(shape, vx, vy) takes it out of the obstacles, and what hit it keeps
     *  most of its speed and flies on. Not while the animation places the body (env.posed): its moves are not real speeds. */
    shatter(h, env) {
      if (!env.shatter || env.posed) return;
      let pane = null, hvx = 0, hvy = 0;
      for (let i = 0; !pane && i < N; i++) {
        if (!this.hitP[i] || i === I.HNA || i === I.HNB || !this.pshape[i].breakSpeed) continue;
        if (-(this.pvx[i] * this.pnx[i] + this.pvy[i] * this.pny[i]) / h > this.pshape[i].breakSpeed) { pane = this.pshape[i]; hvx = this.pvx[i] / h; hvy = this.pvy[i] / h; }
      }
      if (!pane) return;
      for (let i = 0; i < N; i++) {
        if (!this.hitP[i] || this.pshape[i] !== pane) continue;
        this.hitP[i] = 0; this.ox[i] = this.x[i] - this.pvx[i] * BREAK_KEEP; this.oy[i] = this.y[i] - this.pvy[i] * BREAK_KEEP;
      }
      env.shatter(pane, hvx, hvy);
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
      // --- sand (env.sand, sand.js): what is in it loses speed, and deeper than feet sink it is carried, so it stays where it stopped
      this.sandFeet = false; this.sandTouch = false;
      for (let i = 0; env.sand && i < N; i++) {
        const deep = y[i] + RADIUS[i] - env.sand.surface(x[i], y[i]);
        if (!(deep > 0)) continue;
        this.sandTouch = true; if (LEGS[i]) this.sandFeet = true;
        ox[i] += (x[i] - ox[i]) * SAND_DRAG; oy[i] += (y[i] - oy[i]) * SAND_DRAG;
        if (deep > env.sand.SINK) ay[i] -= G;
      }
      // --- ropes (Hooke springs, only pull), each on one hand particle: the rope force acts on a 3 kg hand, so the body is carried through the arm constraints
      this.stretch = 0;
      let pull = 0, pullX = 0, pullUp = 0; // hardest pull of this step, and the sum of all as a vector
      const ropes = env.ropes;
      for (let r = 0; ropes && r < ropes.length; r++) {
        const rope = ropes[r];
        rope.fx = 0; rope.fy = 0; // N on the anchor, towards the hand: moves what hangs on a crane (mounts.js)
        if (!rope.on) continue;
        const A = rope.hold; // the particle the rope hangs on (the hand)
        const hx = x[A], hy = y[A];
        const hvx = (x[A] - ox[A]) / h, hvy = (y[A] - oy[A]) / h;
        const dx = hx - rope.ax, dy = hy - rope.ay;
        const d = Math.hypot(dx, dy) || 1e-6;
        const ux = dx / d, uy = dy / d;
        const st = d + rope.pre - rope.L; // rope.pre: fixed length before the last pivot (rope.js); ax, ay is the last pivot
        if (st > 0) {
          let F = rope.k * st + rope.c * ((hvx - (rope.avx || 0)) * ux + (hvy - (rope.avy || 0)) * uy);
          if (F < 0) F = 0;
          ax[A] -= (ux * F) / m[A]; ay[A] -= (uy * F) / m[A];
          // along the first stretch from the anchor, which with a bent rope is not the one to the hand
          const tx = rope.n > 1 ? rope.px[1] - rope.px[0] : hx - rope.ax, ty = rope.n > 1 ? rope.py[1] - rope.py[0] : hy - rope.ay, t = Math.hypot(tx, ty) || 1e-6;
          rope.fx = (tx / t) * F; rope.fy = (ty / t) * F;
          if (st > this.stretch) this.stretch = st;
          if (F > pull * this.mass * G) pull = F / (this.mass * G);
          pullX -= (ux * F) / (this.mass * G); pullUp += (uy * F) / (this.mass * G);
        }
      }
      // --- soft volumes (env.soft, mud): a particle inside loses speed, so the body sinks slowly and is hard to move
      const soft = env.soft;
      for (let k = 0; soft && k < soft.length; k++) {
        for (let i = 0; i < N; i++) {
          if (!BR.polygon.push(soft[k], x[i], y[i], 0, this.pc)) continue;
          ox[i] += (x[i] - ox[i]) * soft[k].drag; oy[i] += (y[i] - oy[i]) * soft[k].drag;
        }
      }
      const follow = Math.min(1, h * PULL_RATE); // a jolt on the light hand is not the body being carried
      this.pull += (pull - this.pull) * follow; this.pullX += (pullX - this.pullX) * follow; this.pullUp += (pullUp - this.pullUp) * follow;
      // --- integrate
      for (let i = 0; i < N; i++) {
        const nx = x[i] + (x[i] - ox[i]) * DAMP + ax[i] * h2;
        const ny = y[i] + (y[i] - oy[i]) * DAMP + ay[i] * h2;
        ox[i] = x[i]; oy[i] = y[i]; x[i] = nx; y[i] = ny;
      }
      // --- muscles: particle i is eased towards its target (env.tx, env.ty) by env.mus[i] per sub-step (0 = limp, ~0.05 = firm)
      const mus = env.mus;
      if (mus) {
        const cap = MUSCLE_V * h, mx = this.mx, my = this.my, free = env.musFree;
        for (let i = 0; i < N; i++) {
          let dx = 0, dy = 0;
          const k = mus[i];
          if (k > 0) {
            dx = (env.tx[i] - x[i]) * k; dy = (env.ty[i] - y[i]) * k;
            const l = Math.hypot(dx, dy);
            if (l > cap) { dx *= cap / l; dy *= cap / l; } // a muscle never moves a particle faster than MUSCLE_V
          }
          mx[i] = dx; my[i] = dy;
        }
        // muscles are internal forces: the rest of the body takes the reaction, the centre of mass stays put
        const before = free ? this.angular() : 0; // in the air the angular momentum must survive as well
        this.balance(free);
        for (let i = 0; i < N; i++) { x[i] += mx[i]; y[i] += my[i]; }
        const brake = env.musBrake || 0;
        if (brake > 0 && !free) { // muscles without friction are springs: brake the muscled limbs against the shoulder they hang on
          const vx = x[I.SHA] - ox[I.SHA], vy = y[I.SHA] - oy[I.SHA];
          for (let i = 0; i < N; i++) if (mus[i] > 0) { ox[i] += (x[i] - ox[i] - vx) * brake; oy[i] += (y[i] - oy[i] - vy) * brake; }
        }
        if (free) { // in the air: the posture changes without giving speed, and muscled limbs stop swinging against the body
          for (let i = 0; i < N; i++) { ox[i] += mx[i]; oy[i] += my[i]; }
          let vx = 0, vy = 0;
          for (let i = 0; i < N; i++) { vx += (x[i] - ox[i]) * MASS_FRAC[i]; vy += (y[i] - oy[i]) * MASS_FRAC[i]; }
          for (let i = 0; i < N; i++) { // take away speed of the muscled limbs against the body
            const k = mus[i] * MUSCLE_DAMP;
            mx[i] = k * (vx - (x[i] - ox[i])); my[i] = k * (vy - (y[i] - oy[i]));
          }
          this.balance(false);
          for (let i = 0; i < N; i++) { ox[i] -= mx[i]; oy[i] -= my[i]; }
          this.spinBack(before); // pulling the legs in makes the body turn faster, stretching out slower
        }
      }
      // --- collision bounds (static during the step)
      const lb = this.lb, rb = this.rb, fl = this.fl;
      for (let i = 0; i < N; i++) {
        lb[i] = env.left() + RADIUS[i];
        rb[i] = env.right() - RADIUS[i];
        fl[i] = env.floor() - RADIUS[i];
        this.hitF[i] = 0; this.hitW[i] = 0; this.hitP[i] = 0;
      }
      const polys = env.polys, pc = this.pc;
      const ceiling = env.ceiling || 0; // y of the underside of the plate at the top
      let ceilingHit = false, rising = 0; // rising: vertical speed of the whole body per step, before any contact
      for (let i = 0; i < N; i++) rising += (y[i] - oy[i]) * MASS_FRAC[i];
      // env.placed: the animation sets every particle and may put it where physics would not (hang and pull-up, over an edge): no solving then
      const iterations = env.placed ? 0 : ITER;
      for (let it = 0; it < iterations; it++) {
        for (let k = 0; k < C.length; k++) {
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
        limitJoints(this);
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
          if (y[i] < ceiling + RADIUS[i]) { y[i] = ceiling + RADIUS[i]; oy[i] = y[i]; ceilingHit = true; }
          if (polys) { // platforms, slopes, any polygon: push the particle out along the nearest edge or corner; velocity is handled after the iterations
            const r = RADIUS[i];
            for (let k = 0; k < polys.length; k++) {
              if (!BR.polygon.push(polys[k], x[i], y[i], r, pc)) continue;
              if (!this.hitP[i]) { this.hitP[i] = 1; this.pvx[i] = x[i] - ox[i]; this.pvy[i] = y[i] - oy[i]; }
              this.pnx[i] = pc.nx; this.pny[i] = pc.ny; this.pfr[i] = polys[k].friction; this.pbn[i] = polys[k].bounce; this.pmat[i] = polys[k].mat; this.pshape[i] = polys[k]; x[i] = pc.x; y[i] = pc.y;
            }
          }
        }
        if (polys) this.corners(polys);
      }
      // --- speed limiter: contact jams (body wedged against a sloped wall) must never inject energy
      const VMAXH = 55 * h;
      for (let i = 0; i < N; i++) {
        const dx = x[i] - ox[i], dy = y[i] - oy[i], d2 = dx * dx + dy * dy;
        if (d2 > VMAXH * VMAXH) { const k = VMAXH / Math.sqrt(d2); ox[i] = x[i] - dx * k; oy[i] = y[i] - dy * k; }
      }
      this.shatter(h, env);
      let grounded = false;
      for (let n = 0; n < 2; n++) for (let e = 0; e < 4; e++) { const i = FEET[n][e]; if (this.hitF[i] || (this.hitP[i] && this.pny[i] < FLOOR_NY)) grounded = true; }
      this.groundAge = grounded || this.sandFeet ? 0 : this.groundAge + h;
      this.impactFoot = 0; this.impactBody = 0; this.impactWall = 0;
      let touch = false, hardest = 0; // hitMat, hitX: what the hardest hit of this step landed on ('' = floor or wall of the level), and where
      for (let i = 0; i < N; i++) {
        const hand = i === I.HNA || i === I.HNB; // hands flail: they never count as a hit
        if (this.hitF[i]) {
          touch = true; const v = this.vN[i + N];
          if (LEGS[i]) { if (v > this.impactFoot) this.impactFoot = v; } // legs take a landing
          else if (!hand && v > this.impactBody) this.impactBody = v;
        }
        if (this.hitW[i]) { touch = true; if (!hand && this.vN[i] > this.impactWall) this.impactWall = this.vN[i]; }
        if (this.hitP[i]) { // a polygon: a face that points mostly up is a floor, anything steeper a wall
          touch = true;
          const v = Math.max(0, -(this.pvx[i] * this.pnx[i] + this.pvy[i] * this.pny[i]) / h);
          if (this.pny[i] < FLOOR_NY) {
            if (LEGS[i]) { if (v > this.impactFoot) this.impactFoot = v; }
            else if (!hand && v > this.impactBody) this.impactBody = v;
          } else if (!hand && v > this.impactWall) this.impactWall = v;
        }
      }
      for (let i = 0; i < N; i++) {
        this.hitV[i] = 0;
        if (!this.hitP[i] && !this.hitF[i] && !this.hitW[i]) continue;
        const v = this.hitP[i] ? -(this.pvx[i] * this.pnx[i] + this.pvy[i] * this.pny[i]) / h : this.hitF[i] ? this.vN[i + N] : this.vN[i];
        // every particle's own impact and the way the surface faces (injuries.js)
        this.hitV[i] = v; this.hitNX[i] = this.hitP[i] ? this.pnx[i] : this.hitF[i] ? 0 : -this.hitW[i]; this.hitNY[i] = this.hitP[i] ? this.pny[i] : this.hitF[i] ? -1 : 0;
        if (v > hardest && i !== I.HNA && i !== I.HNB) { hardest = v; this.hitMat = this.hitP[i] ? this.pmat[i] : ''; this.hitX = x[i]; }
      }
      if (touch || this.sandTouch) this.contactAge = 0; else this.contactAge += h;
      // --- contact response
      for (let i = 0; i < N; i++) {
        if (this.hitW[i]) {
          const s = this.vN[i];
          const dir = this.hitW[i];
          x[i] = dir < 0 ? lb[i] : rb[i];
          ox[i] = x[i] + dir * 0.15 * s * h; // bounce back inward (e = .15)
          oy[i] = y[i] - (y[i] - oy[i]) * 0.997;
        }
        if (this.hitP[i]) { // bounce a little off the face, friction along it (Coulomb: the tangential speed drops by mu times the normal impulse, so slopes below the friction angle hold)
          // against a shape that moves (a load on a crane) what counts is the speed relative to it
          const on = this.pshape[i], mx = (on && on.vx) || 0, my = (on && on.vy) || 0;
          const nx = this.pnx[i], ny = this.pny[i], vx = this.pvx[i] - mx, vy = this.pvy[i] - my, vn = vx * nx + vy * ny;
          if (vn < 0) {
            const s = -vn / h, e = s > 1 ? this.pbn[i] : 0;
            const tx = vx - vn * nx, ty = vy - vn * ny, tl = Math.sqrt(tx * tx + ty * ty), cut = this.pfr[i] * (1 + e) * -vn;
            const k = tl > cut ? (tl - cut) / tl : 0, vo = -e * vn;
            ox[i] = x[i] - (tx * k + vo * nx + mx); oy[i] = y[i] - (ty * k + vo * ny + my);

          } else { ox[i] = x[i] - vx - mx; oy[i] = y[i] - vy - my; } // moving away: keep the velocity, drop the position correction from it
        }
        if (this.hitF[i]) {
          const s = this.vN[i + N];
          y[i] = this.surf[i];
          oy[i] = y[i] + 0.12 * s * h;
          ox[i] = x[i] - (x[i] - ox[i]) * (env.floorKeep || 0.25); // by the floor's material
        }
      }
      // the plate at the top throws the whole body back down (one change of speed for every particle: no rotation is added)
      this.bounceSpeed = 0;
      if (ceilingHit && rising < 0 && !env.posed) {
        let now = 0;
        for (let i = 0; i < N; i++) now += (y[i] - oy[i]) * MASS_FRAC[i];
        const change = Math.max(CEILING_PUSH * h, -rising * CEILING_BOUNCE) - now;
        for (let i = 0; i < N; i++) oy[i] -= change;
        this.bounceSpeed = -rising / h;
      }
    }
  }
  BR.Ragdoll = Ragdoll;

  BR.PHYS = { FOOT, SOLE, FEET, LIMIT, LEG, G, SUB, I, N, RADIUS, MASS_FRAC, REST };

  const REEL_SPEED = 3; // m/s, how fast a slack rope winds in
  const REEL_MIN = 0.5; // m, shortest rope length
  const WINCH_SPEED = 1.2; // m/s, how fast a taut rope winds in to pull the body out of a hole

  /** Reel in: while one rope pulls, every other slack rope winds in towards the distance its hand has to its anchor, so it becomes taut instead of dangling. With `winch` (stuck in deep mud) every rope winds in,
   *  taut or not, as far as a stretch limit. Call once per sub-step h. */
  BR.reelIn = function (ropes, doll, massKg, h, winch) {
    let pulling = false;
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      if (rope.on && rope.pre + Math.hypot(doll.x[rope.hold] - rope.ax, doll.y[rope.hold] - rope.ay) > rope.L) pulling = true;
    }
    if (!pulling && !winch) return;
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      if (!rope.on) continue;
      const slack = rope.L - rope.pre - Math.hypot(doll.x[rope.hold] - rope.ax, doll.y[rope.hold] - rope.ay);
      if (slack <= 0 && !(winch && -slack < 0.3 + 0.3 * rope.L)) continue;
      BR.setRopeLength(rope, Math.max(REEL_MIN, rope.L - (slack > 0 ? Math.min(slack, REEL_SPEED * h) : WINCH_SPEED * h)), massKg);
    }
  };

  /** Change the length of a rope; its stiffness follows (a shorter piece of the same rope is stiffer). */
  BR.setRopeLength = function (rope, L, massKg) {
    rope.L = L; rope.k = rope.K / L; rope.c = 2 * 0.05 * Math.sqrt(rope.k * massKg);
  };

  BR.makeRope = function (anchorX, anchorY, L, K, massKg, hold) {
    const k = K / L;
    const c = 2 * 0.05 * Math.sqrt(k * massKg);
    // ax, ay: the last pivot (the anchor while the rope is straight); px, py, side, n: the pivots from the anchor on (rope.js); pre: length of the segments before the last pivot
    const px = new Float64Array(16), py = new Float64Array(16);
    px[0] = anchorX; py[0] = anchorY;
    return { ax: anchorX, ay: anchorY, L, full: L, climbed: false, K, k, c, on: true, hold: hold === undefined ? I.HNA : hold, px, py, side: new Int8Array(16), n: 1, pre: 0, hang: null, u: 0, v: 0, onLoad: false, fx: 0, fy: 0, avx: 0, avy: 0 };
  };
})(typeof window !== 'undefined' ? window : globalThis);

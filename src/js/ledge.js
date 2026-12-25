/* Ragdoll Fun — ledges: the corners of obstacles one can hang on and pull oneself up, and the poses for that.
 * A ledge is a corner of an upper side with a surface to stand on to one side (s = 1: to the right of it) and a drop to the other. Found anew from env.polys and
 * env.groundAt each time, so broken glass is gone at once. Poses write targets for every particle into env.tx / env.ty; control.js places them.
 * No allocations while stepping. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, SOLE, LEG, FEET } = BR.PHYS, SK = BR.skel;

  const SIDE = 0.08;       // m beside the corner where the surface and the drop are looked for
  const LEVEL = 0.09;      // m, how far the surface beside the corner may be above or below it
  const DROP = 0.35;       // m, the least drop on the free side
  const ARM = SK.UPPER_ARM + SK.FOREARM;
  const TORSO = 0.52;      // m, hips to shoulders
  const HANG_OUT = 0.14;   // m, the shoulders of a hanging body in front of the edge
  const HANG_DOWN = 0.5;   // m, and below it
  const HANG_HEIGHT = 1.45; // m from the ledge down to the soles of a hanging body
  const ROOM = [0.2, 0.55, 0.95, 1.35, 1.6]; // m above the ledge that must be free to stand up there
  const ROOM_R = 0.1;
  const HAND_ROOM = 0.55;  // m above the ledge that must be free for the hands to be of any use: not the notch of a girder
  const STAND_IN = [0.32, 0.2, 0.12]; // m from the edge inwards where one can end up standing (narrow tops: nearer)

  const found = { x: 0, y: 0, s: 1 };
  const pushed = { x: 0, y: 0, nx: 0, ny: 0 };
  const blocked = (env, x, y, r) => {
    for (let k = 0; k < env.polys.length; k++) if (BR.polygon.push(env.polys[k], x, y, r, pushed)) return true;
    return false;
  };

  /** Is (x, y) on the upper side of some shape, seen towards s? A lower edge is none, however the shape is tilted, and nothing on a round
   *  thing (`round`) holds. */
  function upper(env, x, y, s) {
    for (let k = 0; k < env.polys.length; k++) {
      const p = env.polys[k];
      if (!p.round && Math.abs(BR.polygon.surfaceY(p, x + s * SIDE, -Infinity) - y) <= LEVEL) return true;
    }
    return false;
  }

  /** Is (x, y) a ledge with the surface towards s? */
  function is(env, x, y, s) {
    if (!upper(env, x, y, s)) return false;
    if (Math.abs(env.groundAt(x + s * SIDE, y + 0.3) - y) > LEVEL) return false;
    if (env.groundAt(x - s * SIDE, y + 0.3) - y < DROP) return false;
    if (!blocked(env, x + s * SIDE, y + SIDE, 0.02) && y < env.floor(x) - SIDE) return false; // the underside of something is no ledge
    if (blocked(env, x + s * SIDE, y - HAND_ROOM, 0.02)) return false;
    return !blocked(env, x - s * SIDE, y - SIDE, 0.04);
  }

  /** Where one stands after pulling up: x, or NaN where there is no room. */
  function standX(env, x, y, s) {
    for (let n = 0; n < STAND_IN.length; n++) {
      const sx = x + s * STAND_IN[n];
      if (sx < env.left() + ROOM_R || sx > env.right() - ROOM_R || Math.abs(env.groundAt(sx, y + 0.3) - y) > LEVEL * 2) continue;
      let free = true;
      for (let k = 0; free && k < ROOM.length; k++) free = !blocked(env, sx, y - ROOM[k], ROOM_R);
      if (free) return sx;
    }
    return NaN;
  }

  /** The nearest ledge towards s within `reach` of (px, py), or null. The result is reused. */
  function find(env, px, py, s, reach) {
    const polys = env.polys;
    let best = reach * reach, hit = null;
    for (let k = 0; polys && k < polys.length; k++) {
      const p = polys[k];
      if (px < p.x0 - reach || px > p.x1 + reach || py < p.y0 - reach || py > p.y1 + reach) continue;
      for (let i = 0; i < p.n; i++) {
        const d = (p.x[i] - px) * (p.x[i] - px) + (p.y[i] - py) * (p.y[i] - py);
        if (d >= best || !is(env, p.x[i], p.y[i], s)) continue;
        best = d; found.x = p.x[i]; found.y = p.y[i]; found.s = s; hit = found;
      }
    }
    return hit;
  }

  /** Arm k from the shoulder target to the hand (hx, hy), the elbow bending the way the joint does; out of reach: straight towards it. */
  function arm(env, k, hx, hy, f) {
    const shoulder = k ? I.SHB : I.SHA, elbow = k ? I.ELB : I.ELA, hand = k ? I.HNB : I.HNA;
    const sx = env.tx[shoulder], sy = env.ty[shoulder], a = SK.UPPER_ARM, b = SK.FOREARM;
    let dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 1e-6;
    const dm = Math.max(Math.abs(a - b) + 0.05, Math.min(ARM - 1e-3, d));
    dx *= dm / d; dy *= dm / d; d = dm;
    const u = (a * a - b * b + d * d) / (2 * d), v = Math.sqrt(Math.max(0, a * a - u * u)), ux = dx / d, uy = dy / d;
    env.tx[elbow] = sx + ux * u - uy * f * v; env.ty[elbow] = sy + uy * u + ux * f * v;
    env.tx[hand] = sx + dx; env.ty[hand] = sy + dy;
  }

  const ARMS = [0, 0, 0, 0];
  /** The whole body from hips, lean, hands and ankles (world), facing f; toes: pitch of the soles (rad, positive = up). */
  function body(env, f, hx, hy, lean, hax, hay, hbx, hby, ax, ay, bx, by, toes) {
    SK.upper(env, f, hx, hy, lean, ARMS);
    arm(env, 0, hax, hay, f); arm(env, 1, hbx, hby, f);
    for (let k = 0; k < 2; k++) {
      const hip = k ? I.HIPB : I.HIPA, ankle = FEET[k][0];
      let fx = k ? bx : ax, fy = k ? by : ay;
      fy = Math.min(fy, env.floor(fx) - SOLE); // never into the floor
      const dx = fx - env.tx[hip], dy = fy - env.ty[hip], d = Math.hypot(dx, dy), most = SK.THIGH + SK.SHIN - 1e-3;
      if (d > most) { fx = env.tx[hip] + (dx * most) / d; fy = env.ty[hip] + (dy * most) / d; }
      env.tx[ankle] = fx; env.ty[ankle] = fy;
      SK.knee(env, k, env.tx[hip], env.ty[hip], fx, fy, f);
      SK.foot(env, k, fx, fy, toes, 0, f);
    }
  }

  // A pose relative to the ledge, forward = towards the surface: [hip x, hip y, lean, hand x, hand y, ankle A x, ankle A y, ankle B x, ankle B y]
  const HANG = [-0.17, HANG_DOWN + TORSO, 0.06, 0.01, -0.06, -0.19, 1.85, -0.25, 1.82];
  const PULL = [ // from the hang over the edge into the stand; times as shares of the pull-up
    [0, HANG],
    [0.3, [-0.22, 0.62, 0.12, 0.01, -0.06, -0.24, 1.42, -0.32, 1.3]],   // chin up to the edge
    [0.55, [-0.36, 0.08, 0.4, 0.03, -0.06, -0.24, 0.82, -0.4, 0.74]],   // pressed up on the arms, the shoulders still behind the hands: else the elbows flip
    [0.75, [-0.04, -0.3, 0.75, 0.06, -0.06, 0.16, -SOLE, -0.3, 0.3]],   // one foot on top
    [1, [0, -LEG * 0.985 - SOLE, 0.05, 0.02, -0.5, 0.06, -SOLE, -0.06, -SOLE]], // standing; x from the place one stands at
  ];
  const pose = new Float64Array(9);
  const smooth = (v) => v * v * (3 - 2 * v);

  const turn = { c: 1, n: 0 };
  // a point of the hanging pose turned around the grip, as world x and y
  const turnX = (x, s, px, py) => x + s * (HANG[3] + (px - HANG[3]) * turn.c - (py - HANG[4]) * turn.n);
  const turnY = (y, px, py) => y + HANG[4] + (px - HANG[3]) * turn.n + (py - HANG[4]) * turn.c;
  /** Hanging: the body below the hands, swung by theta (rad, positive = feet away from the surface) around them. */
  function hang(env, x, y, s, theta) {
    turn.c = Math.cos(theta); turn.n = Math.sin(theta);
    const hx = x + s * HANG[3], hy = y + HANG[4];
    body(env, s, turnX(x, s, HANG[0], HANG[1]), turnY(y, HANG[0], HANG[1]), HANG[2] + theta, hx, hy, hx - s * 0.02, hy,
      turnX(x, s, HANG[5], HANG[6]), turnY(y, HANG[5], HANG[6]), turnX(x, s, HANG[7], HANG[8]), turnY(y, HANG[7], HANG[8]), -0.6);
  }

  /** Pulling up, u = 0..1; sx = where one ends up standing. */
  function pull(env, x, y, s, sx, u) {
    let k = 1;
    while (k < PULL.length - 1 && u > PULL[k][0]) k++;
    const a = PULL[k - 1], b = PULL[k], t = smooth(Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0])))), stand = (sx - x) * s;
    for (let n = 0; n < 9; n++) {
      const isX = n === 0 || n === 3 || n === 5 || n === 7, from = a[1][n] + (isX && a[0] === 1 ? stand : 0), to = b[1][n] + (isX && b[0] === 1 ? stand : 0);
      pose[n] = from + (to - from) * t;
    }
    const hx = x + s * pose[3], hy = y + pose[4];
    body(env, s, x + s * pose[0], y + pose[1], pose[2], hx, hy, hx - s * 0.02, hy, x + s * pose[5], y + pose[6], x + s * pose[7], y + pose[8], u > 0.6 ? 0 : -0.4);
  }

  /** Where in the pull-up to start, so that the feet stay above ground that lies `depth` under the ledge. */
  function from(depth) { return depth >= HANG_HEIGHT ? 0 : PULL[2][0]; }

  // the bones from the hips outwards: [joint, end]
  const BONES = [[I.HIPA, I.SHA], [I.HIPB, I.SHB], [I.SHA, I.HEAD], [I.SHA, I.ELA], [I.ELA, I.HNA], [I.SHB, I.ELB], [I.ELB, I.HNB], [I.HIPA, I.KNA], [I.KNA, I.ANKA], [I.HIPB, I.KNB], [I.KNB, I.ANKB]]
    .concat(FEET.map((f) => [f[0], f[1]]), FEET.map((f) => [f[0], f[2]]), FEET.map((f) => [f[2], f[3]]));
  const turnTo = new Float64Array(BONES.length), lengthTo = new Float64Array(BONES.length);
  /** Blend the targets from the pose (x, y) towards themselves by w (0..1): the hips glide, every bone turns the short way. Blending the points
   *  instead would shorten bones and flip elbows. */
  function blend(env, x, y, w) {
    const tx = env.tx, ty = env.ty;
    for (let n = 0; n < BONES.length; n++) {
      const a = BONES[n][0], b = BONES[n][1];
      turnTo[n] = Math.atan2(ty[b] - ty[a], tx[b] - tx[a]); lengthTo[n] = Math.hypot(tx[b] - tx[a], ty[b] - ty[a]);
    }
    for (let i = I.HIPA; i <= I.HIPB; i++) { tx[i] = x[i] + (tx[i] - x[i]) * w; ty[i] = y[i] + (ty[i] - y[i]) * w; }
    for (let n = 0; n < BONES.length; n++) {
      const a = BONES[n][0], b = BONES[n][1], from = Math.atan2(y[b] - y[a], x[b] - x[a]);
      let by = turnTo[n] - from; by -= 2 * Math.PI * Math.round(by / (2 * Math.PI));
      const length = Math.hypot(x[b] - x[a], y[b] - y[a]), l = length + (lengthTo[n] - length) * w;
      tx[b] = tx[a] + Math.cos(from + by * w) * l; ty[b] = ty[a] + Math.sin(from + by * w) * l;
    }
  }

  /** Where to join the pull-up with the hips `below` (m) the ledge: pressed up, or chin to the edge. */
  function over(below) { return below < 0.3 ? PULL[2][0] : PULL[1][0]; }

  BR.ledge = { is, find, standX, arm, hang, pull, from, over, blend, HANG_HEIGHT };
})(typeof window !== 'undefined' ? window : globalThis);

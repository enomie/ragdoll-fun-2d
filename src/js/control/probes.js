/* Ragdoll Fun — what the character feels of the world around it: obstacles, walls, room above, slopes, ropes. They change nothing. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, N, RADIUS, SOLE } = BR.PHYS, SK = BR.skel;
  const { LEG_STAND, STEEP, STEEP_GAP, DROP, LAND_TILT, PLAIN, S, tilt } = BR.controlParts;

  // bracing against a rope (standing, getup). Shares of the body weight: how much of it a rope may take off the feet, and how much it may pull
  // sideways per weight left on them on a surface of full grip; getting up asks for a reserve (BRACE_GETUP), so the figure does not flip to and fro
  const BRACE_UP = 0.9, BRACE_GRIP = 1.7, BRACE_GETUP = 0.9;
  // the brace: below BRACE_MIN of sideways pull none; most lean (rad), lean per rad of the physical angle (cartoon), m the foot on the anchor
  // side goes out, leg lengths into the knees
  const BRACE_MIN = 0.1, BRACE_LEAN = 0.55, BRACE_GAIN = 1.8, BRACE_FOOT = 0.55, BRACE_DIP = 0.14, BRACE_RATE = 5, BRACE_SLOW = 0.3; // BRACE_SLOW: least share of the walk speed away from the anchor
  const HEADROOM = [1.55, 1.75], HEADROOM_X = [-0.2, 0, 0.25]; // m above the feet and before the root that have to be free to stand up
  const REACH_SLACK = 0.1; // m a rope may be short of a standing figure's raised hand: still one to stand with
  const WALL_PROBE = [0.55, 0.95, 1.35, 1.55]; // m above the feet (from above a step the feet can take up to the head)
  const WALL_AHEAD = 0.22, WALL_R = 0.12; // m, how far before the root the probes sit, and their radius
  const pushed = { x: 0, y: 0, nx: 0, ny: 0 };
  /** Does the circle (x, y, r) overlap an obstacle? */
  function solid(env, x, y, r) {
    const polys = env.polys;
    for (let k = 0; polys && k < polys.length; k++) if (BR.polygon.push(polys[k], x, y, r, pushed)) return true;
    return false;
  }
  /** How far (m, along x) the posed body has to move to get hips, knees and shoulders out of a wall. A part placed inside an obstacle would be thrown out by the physics. */
  function wallShift(env) {
    const polys = env.polys;
    let shift = 0;
    for (let n = 0; n < OFF_WALL.length; n++) {
      const i = OFF_WALL[n], over = Math.max(0, env.left() + RADIUS[i] + 0.01 - env.tx[i]) - Math.max(0, env.tx[i] - (env.right() - RADIUS[i] - 0.01)); // the edges of the level are walls too
      if (Math.abs(over) > Math.abs(shift)) shift = over;
      for (let k = 0; polys && k < polys.length; k++) {
        if (!BR.polygon.push(polys[k], env.tx[i], env.ty[i], RADIUS[i] + 0.01, pushed) || Math.abs(pushed.nx) < 0.9) continue; // floors and slopes are not walls
        if (Math.abs(pushed.x - env.tx[i]) > Math.abs(shift)) shift = pushed.x - env.tx[i];
      }
    }
    return shift;
  }
  function wallAt(env, x, footY) {
    const top = S.duck > 0.5 ? WALL_PROBE[2] : Infinity; // crouched, the head is lower
    if (x - WALL_R < env.left() || x + WALL_R > env.right()) return true;
    for (let k = 0; k < WALL_PROBE.length; k++) if (WALL_PROBE[k] <= top && solid(env, x, footY - WALL_PROBE[k], WALL_R)) return true;
    return false;
  }
  /** Is there room above the feet at (x, footY) to stand upright, facing f? */
  function headroom(env, x, footY, f) {
    for (let n = 0; n < HEADROOM_X.length; n++) for (let k = 0; k < HEADROOM.length; k++) if (solid(env, x + HEADROOM_X[n] * f, footY - HEADROOM[k], WALL_R)) return false;
    return true;
  }
  /** Could a figure standing at x hold every rope in its raised hand without the rope having to carry it? (y: about where its hips are) */
  function reachable(env, x, y) {
    const ropes = env.ropes, shy = env.groundAt(x, y) - SOLE - LEG_STAND * BR.PHYS.LEG + BR.PHYS.REST[I.SHA][1];
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r];
      if (rope.on && rope.pre + Math.max(0, Math.hypot(x - rope.ax, shy - rope.ay) - SK.UPPER_ARM - SK.FOREARM) > rope.L + REACH_SLACK) return false;
    }
    return true;
  }
  /** Back on the feet: a rope taken in by climbing is let out again as far as standing at x takes (never past its length when attached), so it
   *  does not hold the figure off its feet. */
  function slacken(d, env, x, y) {
    const ropes = env.ropes, shy = env.groundAt(x, y) - SOLE - LEG_STAND * BR.PHYS.LEG + BR.PHYS.REST[I.SHA][1];
    for (let r = 0; ropes && r < ropes.length; r++) {
      const rope = ropes[r];
      if (!rope.on || !rope.climbed) continue;
      const need = rope.pre + Math.max(0, Math.hypot(x - rope.ax, shy - rope.ay) - SK.UPPER_ARM - SK.FOREARM);
      if (need > rope.L && rope.L < rope.full) BR.setRopeLength(rope, Math.min(rope.full, need), d.mass);
    }
  }
  const roped = (env) => !!env.ropes && env.ropes.some(isOn);
  const isOn = (rope) => rope.on;
  /** Hanging on a rope with the feet on the ground under an upright torso, low enough to simply stand. */
  function footed(d, env, x, y) {
    return d.onGround && Math.abs(tilt(d, x, y)) < LAND_TILT && Math.min(d.y[I.ANKA], d.y[I.ANKB]) - y > 0.5 * BR.PHYS.LEG
      && env.groundAt(x, y) - (y + LEG_STAND * BR.PHYS.LEG) <= DROP && Math.min(d.y[I.ANKA], d.y[I.ANKB]) - env.groundAt(x, y) <= DROP // the feet are not below that surface
      && !steep(env, x, y + 0.5, STEEP - STEEP_GAP) && reachable(env, x, y);
  }
  const OFF_WALL = [I.HIPA, I.HIPB, I.KNA, I.KNB, I.SHA, I.SHB]; // not the feet: they step up against edges
  /** Is the ground under x (at about height y) too steep to stand on? Both sides must rise the same way, so a step or an edge does not count.
   *  limit: rise per run from which on it is; by default that of one already standing. */
  function steep(env, x, y, limit = STEEP) {
    const e = 0.08, g = env.groundAt(x, y), a = g - env.groundAt(x - e, y), b = env.groundAt(x + e, y) - g;
    return a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > e * limit && Math.max(Math.abs(a), Math.abs(b)) < DROP;
  }
  /** How much the ground falls away to the right at x: rise per run of an even slope, 0 on flat ground, steps and edges. */
  function slopeAt(env, x, y) {
    const e = 0.15, g = env.groundAt(x, y), a = g - env.groundAt(x - e, y), b = env.groundAt(x + e, y) - g;
    return a * b > 0 && Math.abs(a - b) < 0.03 && Math.abs(a + b) < 2 * e * STEEP ? (a + b) / (2 * e) : 0;
  }
  /** Can the feet on the ground at x hold against the ropes? Not if they take the weight off them, nor if they pull sideways harder than
   *  the loaded feet grip. reserve < 1 asks for that much room to spare. */
  function holds(d, env, x, y, reserve) {
    const grip = env.surfaceAt ? env.surfaceAt(x, env.groundAt(x, y) - 0.5).grip : PLAIN.grip;
    if (roped(env) && reachable(env, x, y)) return true; // standing there, the rope would hang slack
    return d.pullUp < BRACE_UP * reserve && Math.abs(d.pullX) <= BRACE_GRIP * grip * (1 - d.pullUp) * reserve;
  }
  /** How far to lean against the sideways pull: -1 .. 1, the sign is the side the rope pulls to. */
  function braceFor(d) {
    const side = Math.abs(d.pullX) - BRACE_MIN;
    return side > 0 ? Math.sign(d.pullX) * Math.min(1, Math.atan2(side, Math.max(0, 1 - d.pullUp)) * BRACE_GAIN / BRACE_LEAN) : 0;
  }
  /** Move the whole body up until nothing is inside an obstacle. A crouch on a slope puts knees or feet into it, and the physics would throw
   *  them out at the take-off. Moving everything together changes no velocity and no limb length. */
  function liftClear(d, env) {
    let lift = 0;
    for (let tries = 0; tries < 40; tries++) {
      let inside = false;
      for (let i = 0; !inside && i < N; i++) inside = solid(env, d.x[i], d.y[i] - lift, RADIUS[i] - 0.005);
      if (!inside) break;
      lift += 0.02;
    }
    for (let i = 0; i < N; i++) { d.y[i] -= lift; d.oy[i] -= lift; }
  }

  Object.assign(BR.controlParts, { BRACE_GETUP, BRACE_LEAN, BRACE_FOOT, BRACE_DIP, BRACE_RATE, BRACE_SLOW, WALL_AHEAD, solid, wallShift, wallAt, headroom, slacken, roped, footed, steep, slopeAt, holds, braceFor, liftClear });
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — climbing a rope: taking it in and letting it out, and the pose. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { I, FEET } = BR.PHYS, SK = BR.skel, LG = BR.ledge;
  const { MUS, AIR, HASTE, keys, S, tilt, setArms } = BR.controlParts;

  // climbing a rope: m/s of rope taken in (in strokes) and let out, rad/s of the strokes; how far above the hips the rope must lead away
  const CLIMB_UP = 0.9, CLIMB_DOWN = 1.6, STROKE = 9, OVERHEAD = 0.3, OVERSWING = 1, CLIMB_END = 0.12; // CLIMB_END: m of rope left below the anchor or pivot
  const CLIMB_STRETCH = 0.25; // share of its length a rope may be stretched before climbing stops taking it in (two ropes against each other)
  /** Does a rope lead up from here, so that it can be climbed? */
  function overhead(env, hipY, above) {
    const ropes = env.ropes;
    for (let r = 0; ropes && r < ropes.length; r++) if (ropes[r].on && ropes[r].ay < hipY - above) return true;
    return false;
  }
  /** Take in (dir 1) or let out (-1) every rope that leads up; tautOnly: only one that is stretched. */
  function winchRopes(d, env, h, dir, hipY, tautOnly) {
    const ropes = env.ropes;
    for (let r = 0; r < ropes.length; r++) {
      const rope = ropes[r];
      if (!rope.on || rope.ay >= hipY - OVERHEAD) continue;
      const stretch = rope.pre + Math.hypot(d.x[rope.hold] - rope.ax, d.y[rope.hold] - rope.ay) - rope.L;
      if (dir > 0 && stretch > 0.15 + CLIMB_STRETCH * rope.L) continue;
      if (tautOnly && stretch < 0) continue;
      if (dir > 0) { // climbing: the hands take up the slack at once, so a jump into the rope holds on
        rope.climbed = true;
        if (stretch < 0) BR.setRopeLength(rope, Math.max(rope.pre + CLIMB_END, rope.L + stretch), d.mass);
      }
      const rate = (dir > 0 ? CLIMB_UP * (1 - 0.8 * Math.cos(2 * S.stroke)) : -CLIMB_DOWN) * (keys.run ? HASTE : 1);
      const L = Math.max(rope.pre + CLIMB_END, Math.min(Math.max(rope.full, rope.L), rope.L - rate * h));
      BR.setRopeLength(rope, L, d.mass);
    }
  }
  /** Climbing: a free hand reaches up the rope in turn, the legs pull up and push. */
  function climbPose(d, env, hx, hy) {
    const lean = tilt(d, hx, hy) * d.face, wave = Math.sin(S.stroke), ropes = env.ropes;
    setArms(2.6, 2.9, 2.4, 2.8);
    AIR[0] = 0.8 + 0.5 * wave; AIR[1] = -1.5 - 0.3 * wave; AIR[2] = 0.8 - 0.5 * wave; AIR[3] = -1.5 + 0.3 * wave;
    SK.upper(env, d.face, hx, hy, lean, S.arms);
    SK.legs(env, d.face, lean, AIR);
    const mus = env.mus;
    env.musFree = true;
    mus[I.HEAD] = mus[I.KNA] = mus[I.KNB] = MUS.jump;
    for (let n = 0; n < 2; n++) for (let e = 0; e < 4; e++) mus[FEET[n][e]] = MUS.jump;
    for (let k = 0; k < ropes.length; k++) {
      const rope = ropes[k], other = ropes[1 - k];
      if (!rope.on || (other && other.on)) continue; // both hands hold a rope: they follow their ropes
      const hand = rope.hold, free = hand === I.HNA ? 1 : 0, dx = rope.ax - d.x[hand], dy = rope.ay - d.y[hand], l = Math.hypot(dx, dy) || 1e-6;
      const up = Math.min(l, 0.18 + 0.14 * wave);
      LG.arm(env, free, d.x[hand] + (dx / l) * up, d.y[hand] + (dy / l) * up, d.face);
      mus[free ? I.ELB : I.ELA] = mus[free ? I.HNB : I.HNA] = MUS.arm;
    }
  }

  Object.assign(BR.controlParts, { STROKE, OVERHEAD, OVERSWING, overhead, winchRopes, climbPose });
})(typeof window !== 'undefined' ? window : globalThis);

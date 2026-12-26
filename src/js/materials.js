/* Ragdoll Fun — the material palette: one entry per material, the only place that says what it is like.
 * Everything drawn that is made of a material takes its colour from here (obstacles, floor, mounts, loads, hopper, helmet): `color` + `tint`, mixed as `flat`.
 * Look: a flat fill (color), how opaque it is (alpha), a second colour laid over it (tint, tintAlpha). Nothing else: no lines or light strips, which would be thinner than a grid step (BR.GRID).
 * Glass is only the see-through fill: what holds it (girders in levels.js) gives it its edges.
 * Lying body: friction (Coulomb), bounce off a face, floorKeep (share of the sliding speed a level floor of it leaves per sub-step).
 * Walking: grip (share of the normal speed-up and braking; under SLIPPY in control/stand.js one can slip and fall).
 * breakSpeed: m/s into the face at which the shape breaks (glass); above a jump landing, so walking and jumping on it is safe.
 * crawl: a slope from `from` to `to` (rise per run) is climbed on all fours, steeper one slides; slip: m/s one slides back on it. Without it
 * (glass, ice) there is no holding on.
 * soft: not an obstacle but a volume to wade in (mud): drag (share of a particle's speed lost per sub-step), speed and jump (factors). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL;

  /** A mix of two palette colours, t = share of the second. */
  BR.mix = function (a, b, t) {
    const u = parseInt(a.slice(1), 16), v = parseInt(b.slice(1), 16);
    const part = (shift) => Math.round(((u >> shift) & 255) * (1 - t) + ((v >> shift) & 255) * t);
    return '#' + ((1 << 24) | (part(16) << 16) | (part(8) << 8) | part(0)).toString(16).slice(1);
  };

  BR.materials = {
    concrete: { color: P.g5, alpha: 1, tint: null, tintAlpha: 0, friction: 0.6, bounce: 0.12, floorKeep: 0.25, grip: 1, crawl: { from: 0.7, to: 1.7, slip: 0 } },
    metal: { color: P.g7, alpha: 1, tint: P.c11, tintAlpha: 0.25, friction: 0.4, bounce: 0.15, floorKeep: 0.6, grip: 0.8, crawl: { from: 0.6, to: 0.85, slip: 0 } },
    wood: { color: P.c19, alpha: 1, tint: P.c20, tintAlpha: 0.45, friction: 0.55, bounce: 0.14, floorKeep: 0.35, grip: 0.9, crawl: { from: 0.7, to: 1.2, slip: 0 } },
    plastic: { color: P.c2, alpha: 1, tint: null, tintAlpha: 0, friction: 0.35, bounce: 0.28, floorKeep: 0.6, grip: 0.75, crawl: { from: 0.6, to: 0.9, slip: 0 } },
    glass: { color: P.c10, alpha: 0.6, tint: null, tintAlpha: 0, friction: 0.15, bounce: 0.12, floorKeep: 0.95, grip: 0.3, breakSpeed: 7.5 },
    earth: { color: P.c19, alpha: 1, tint: null, tintAlpha: 0, friction: 0.7, bounce: 0.05, floorKeep: 0.25, grip: 1, crawl: { from: 0.65, to: 1.7, slip: 0 } },
    mud: { color: P.c19, alpha: 0.8, tint: P.g10, tintAlpha: 0.35, soft: true, drag: 0.06, speed: 0.5, jump: 0.6 },
    ice: { color: P.g2, alpha: 1, tint: P.c11, tintAlpha: 0.35, friction: 0.05, bounce: 0.1, floorKeep: 0.997, grip: 0.07 },
    // sand is no shape but a height profile (sand.js): feet sink in, walking is heavy
    sand: { color: P.c20, alpha: 1, tint: null, tintAlpha: 0, friction: 0.8, bounce: 0, floorKeep: 0.25, grip: 1, speed: 0.75, jump: 0.8, crawl: { from: 0.4, to: 0.9, slip: 0.3 } },
  };
  for (const id in BR.materials) {
    const it = BR.materials[id];
    it.id = id;
    it.flat = it.tint ? BR.mix(it.color, it.tint, it.tintAlpha) : it.color; // one colour, without what shines through (alpha)
  }
})(typeof window !== 'undefined' ? window : globalThis);

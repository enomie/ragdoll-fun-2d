/* Ragdoll Fun — materials of obstacles and floors: one entry per material, the only place that says what it is like.
 * Look: a flat fill (color), how opaque it is (alpha), a second colour laid over it (tint, tintAlpha) and a light strip on top (shine).
 * Glass is only the see-through fill: what holds it (girders in levels.js) gives it its edges.
 * Lying body: friction (Coulomb), bounce off a face, floorKeep (share of the sliding speed a level floor of it leaves per sub-step).
 * Walking: grip (share of the normal speed-up and braking; under control.js SLIPPY one can slip and fall).
 * breakSpeed: m/s into the face at which the shape breaks (glass); above a jump landing, so walking and jumping on it is safe.
 * soft: not an obstacle but a volume to wade in (mud): drag (share of a particle's speed lost per sub-step), speed and jump (factors). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL;

  BR.materials = {
    concrete: { color: P.g5, alpha: 1, tint: null, tintAlpha: 0, shine: null, friction: 0.6, bounce: 0.12, floorKeep: 0.25, grip: 1 },
    metal: { color: P.g7, alpha: 1, tint: null, tintAlpha: 0, shine: null, friction: 0.4, bounce: 0.15, floorKeep: 0.6, grip: 0.8 },
    glass: { color: P.c10, alpha: 0.6, tint: null, tintAlpha: 0, shine: null, friction: 0.15, bounce: 0.12, floorKeep: 0.95, grip: 0.3, breakSpeed: 7.5 },
    earth: { color: P.c19, alpha: 1, tint: null, tintAlpha: 0, shine: null, friction: 0.7, bounce: 0.05, floorKeep: 0.25, grip: 1 },
    mud: { color: P.c19, alpha: 0.8, tint: P.g10, tintAlpha: 0.35, shine: P.g6, soft: true, drag: 0.06, speed: 0.5, jump: 0.6 },
    ice: { color: P.g2, alpha: 1, tint: P.c11, tintAlpha: 0.35, shine: P.g1, friction: 0.05, bounce: 0.1, floorKeep: 0.997, grip: 0.07 },
    // sand is no shape but a height profile (sand.js): feet sink in, walking is heavy
    sand: { color: P.c20, alpha: 1, tint: null, tintAlpha: 0, shine: null, friction: 0.8, bounce: 0, floorKeep: 0.25, grip: 1, speed: 0.75, jump: 0.8 },
  };
  for (const id in BR.materials) BR.materials[id].id = id;
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — materials of obstacles and floors: one entry per material, the only place that says what it is like.
 * For now the look: a flat fill (color), how solid it is (alpha), a second colour laid over it (tint, tintAlpha) and a light strip on top (shine). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL;

  BR.materials = {
    concrete: { color: P.g5, alpha: 1, tint: null, tintAlpha: 0, shine: null },
    metal: { color: P.g7, alpha: 1, tint: null, tintAlpha: 0, shine: P.g4 },
    glass: { color: P.c10, alpha: 0.35, tint: null, tintAlpha: 0, shine: P.g2 },
    earth: { color: P.c19, alpha: 1, tint: null, tintAlpha: 0, shine: null },
    mud: { color: P.c19, alpha: 1, tint: P.g10, tintAlpha: 0.45, shine: P.g6 },
    ice: { color: P.g2, alpha: 1, tint: P.c11, tintAlpha: 0.35, shine: P.g1 },
  };
})(typeof window !== 'undefined' ? window : globalThis);

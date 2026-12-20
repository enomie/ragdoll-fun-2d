/* Ragdoll Fun — THE colour palette. The whole app takes its colours from here and nowhere else:
 * 10 greys (g1..g10) and 20 colours (c1..c20). Derived effects (shade/mix/alpha) of these are fine;
 * a raw colour literal anywhere else is not (npm run check:palette). CSS gets the same colours as --g1.. / --c1.. variables. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = (BR.PAL = {
    g1: '#ffffff', g2: '#eceef1', g3: '#d5d9df', g4: '#b8bec7', g5: '#9aa1ac',
    g6: '#7c8490', g7: '#5f6773', g8: '#444b56', g9: '#2b3038', g10: '#14171c',
    c1: '#d93a2f', c2: '#ee6a2a', c3: '#f59a23', c4: '#f6c12b', c5: '#f2e04a',
    c6: '#b3d334', c7: '#55b948', c8: '#2f8f55', c9: '#1f9d8f', c10: '#28b4d6',
    c11: '#4a9be0', c12: '#2f6fd0', c13: '#243f8f', c14: '#5b49c8', c15: '#8c4fd0',
    c16: '#c748b5', c17: '#ec6c9c', c18: '#f29aa6', c19: '#8a5a3a', c20: '#d9b98a',
  });
  BR.GREYS = Object.keys(P).filter((k) => k[0] === 'g').map((k) => P[k]);
  BR.COLORS = Object.keys(P).filter((k) => k[0] === 'c').map((k) => P[k]);
  if (typeof document !== 'undefined') for (const k in P) document.documentElement.style.setProperty('--' + k, P[k]);
})(typeof window !== 'undefined' ? window : globalThis);

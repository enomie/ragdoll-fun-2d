/* Ragdoll Fun — seeded random numbers: the one way chance comes into the game, the same in every run. Each user keeps its own generator. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  /** Generator (mulberry32), values in [0, 1). For sounds, sand and shards. */
  function seeded(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** A simpler generator (linear congruential), values in [0, 1). For the scenery: clouds, stars, distance layers. */
  function linear(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

  BR.rng = { seeded, linear };
})(typeof window !== 'undefined' ? window : globalThis);

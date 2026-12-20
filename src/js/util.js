/* Ragdoll Fun — shared helpers (math, seeded random, value noise). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  BR.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  BR.lerp = (a, b, t) => a + (b - a) * t;
  BR.smooth = (a, b, v) => {
    const t = BR.clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // Seeded PRNG (mulberry32) -> function returning [0,1)
  BR.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Integer hash -> [0,1)
  BR.hash = function (x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // 1D smooth value noise -> [0,1)
  BR.noise = function (x, s) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return BR.hash(i, 0, s) * (1 - u) + BR.hash(i + 1, 0, s) * u;
  };

  // 3 octaves -> [0,1)
  BR.fbm = function (x, s) {
    return BR.noise(x, s) * 0.55 + BR.noise(x * 2.13, s + 7) * 0.3 + BR.noise(x * 4.37, s + 13) * 0.15;
  };

  // ---- colour helpers (hex only) ----
  const cache = {};
  function parse(hex) {
    let c = cache[hex];
    if (!c) {
      const n = parseInt(hex.slice(1), 16);
      c = cache[hex] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    return c;
  }
  BR.rgb = parse;
  BR.mix = function (a, b, t, alpha) {
    const A = parse(a);
    const B = parse(b);
    const r = Math.round(A[0] + (B[0] - A[0]) * t);
    const g = Math.round(A[1] + (B[1] - A[1]) * t);
    const bl = Math.round(A[2] + (B[2] - A[2]) * t);
    return alpha === undefined ? 'rgb(' + r + ',' + g + ',' + bl + ')' : 'rgba(' + r + ',' + g + ',' + bl + ',' + alpha + ')';
  };
  BR.rgba = function (hex, a) {
    const c = parse(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  };
  // Scoring ends once the body has moved slower than CALM.SPEED (m/s) for CALM.TIME (s) in a row. Returns the new "calm for" time.
  BR.CALM = { SPEED: 0.5, TIME: 0.3, MAX: 30 }; // MAX: a level never scores longer than this many seconds after the rope catches
  BR.calmStep = (calmT, speed, dt) => (speed < BR.CALM.SPEED ? calmT + dt : 0);

  BR.shade = function (hex, f) {
    const c = parse(hex);
    const k = (v) => BR.clamp(Math.round(v * f), 0, 255);
    return 'rgb(' + k(c[0]) + ',' + k(c[1]) + ',' + k(c[2]) + ')';
  };
})(typeof window !== 'undefined' ? window : globalThis);

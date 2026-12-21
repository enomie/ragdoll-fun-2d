/* Ragdoll Fun — sound events: the simulation writes down what can be heard, the audio engine (audio.js) reads it after the sub-steps.
 * A fixed ring of slots, so nothing is allocated while playing; if nobody reads, the oldest events are overwritten. Sound never feeds back into the physics. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const SIZE = 32;
  const KINDS = ['step', 'toe', 'lift', 'land', 'hit', 'slip', 'shatter'];

  function make() {
    const kind = new Array(SIZE), mat = new Array(SIZE), strength = new Float64Array(SIZE), x = new Float64Array(SIZE);
    let first = 0, count = 0;
    return {
      /** strength 0..1, x in metres. */
      push: function (k, m, s, at) {
        const i = (first + count) % SIZE;
        kind[i] = k; mat[i] = m; strength[i] = s < 0 ? 0 : s > 1 ? 1 : s; x[i] = at;
        if (count < SIZE) count++; else first = (first + 1) % SIZE;
      },
      /** Hand every event to play(kind, material, strength, x), oldest first, and forget them. */
      drain: function (play) {
        for (; count > 0; count--, first = (first + 1) % SIZE) play(kind[first], mat[first], strength[first], x[first]);
      },
    };
  }

  BR.soundEvents = { KINDS, make };
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — shards of broken glass: only for the eye, they collide with nothing but the ground. A fixed pool, seeded, so it is deterministic. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const MAX = 96, PER_METRE = 7, MOST = 48; // pool, shards per metre of pane, most per pane

  function make() {
    const x = new Float64Array(MAX), y = new Float64Array(MAX), vx = new Float64Array(MAX), vy = new Float64Array(MAX);
    const turn = new Float64Array(MAX), spin = new Float64Array(MAX), size = new Float64Array(MAX), moving = new Uint8Array(MAX);
    const rnd = BR.soundBank.random(11);
    let next = 0, used = 0;
    return {
      count: () => used,
      /** The pane (a polygon) breaks; (hvx, hvy) is the speed (m/s) of what hit it. */
      burst: function (pane, hvx, hvy) {
        const n = Math.min(MOST, Math.ceil((pane.x1 - pane.x0) * PER_METRE));
        for (let k = 0; k < n; k++, next = (next + 1) % MAX) {
          x[next] = pane.x0 + rnd() * (pane.x1 - pane.x0); y[next] = pane.y0 + rnd() * (pane.y1 - pane.y0);
          vx[next] = hvx * 0.25 + (rnd() - 0.5) * 3; vy[next] = hvy * 0.25 - rnd() * 2;
          turn[next] = rnd() * 6.2832; spin[next] = (rnd() - 0.5) * 20; size[next] = 0.06 + rnd() * 0.14; moving[next] = 1;
          if (used < MAX) used++;
        }
      },
      step: function (h, g, groundAt) {
        for (let i = 0; i < used; i++) {
          if (!moving[i]) continue;
          const before = y[i];
          vy[i] += g * h; x[i] += vx[i] * h; y[i] += vy[i] * h; turn[i] += spin[i] * h;
          if (vy[i] <= 0) continue;
          const ground = groundAt(x[i], before);
          if (y[i] >= ground) { y[i] = ground - 0.02; moving[i] = 0; turn[i] = 0; } // lands and lies flat
        }
      },
      draw: function (ctx, col) {
        ctx.fillStyle = col; ctx.globalAlpha = 0.7;
        for (let i = 0; i < used; i++) {
          const s = size[i], c = Math.cos(turn[i]) * s, n = Math.sin(turn[i]) * s, flat = moving[i] ? 1 : 0.25;
          ctx.beginPath(); ctx.moveTo(x[i] + c, y[i] + n * flat); ctx.lineTo(x[i] - n * 0.6, y[i] + c * 0.6 * flat); ctx.lineTo(x[i] - c * 0.5, y[i] - n * 0.5 * flat); ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    };
  }

  BR.shards = { make };
})(typeof window !== 'undefined' ? window : globalThis);

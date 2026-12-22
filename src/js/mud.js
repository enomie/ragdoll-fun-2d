/* Ragdoll Fun — the surface of mud. Every soft box of mud gets a height profile over its base: at rest a rounded mass with soft humps,
 * pressed down by what touches its surface, a small part of it swelling up beside the print, and slowly flowing back to its rest shape.
 * It is only the surface one sees and that keeps the prints: drag, wading and getting stuck
 * go by the box of the level (levels.js). Deterministic (fixed sub-steps, no chance), reads the ragdoll only, nothing allocated while playing. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const CELL = 0.1;            // m, width of one column
  const ROUND = 0.5;           // m, how far in from a free end the surface curves up
  const SWELL = 0.07;          // m, how far the mass bulges above its box
  const HUMPS = [[0.045, 3.7], [0.025, 8.3]]; // [height in m, waves per radian and m]
  const DENT = 0.11;           // m, deepest print below the rest shape
  const REACH = 0.2;           // m, what is deeper under the surface than this leaves it alone: the mud closes over it
  const PRESS = 0.04;          // share of the way to the pressing part per sub-step
  const ASIDE = 0.3;           // share of the pressed-down mud that swells up beside the print; the rest is squeezed together until it flows back
  const EVERY = 8;             // sub-steps between two steps of flowing back
  const HEAL = 0.0038;         // share of a print that fills up per flowing step
  const SPREAD = 0.06;         // share of the difference to the neighbour that evens out per flowing step

  const SWELLING = [0.1, 0.2, 0.25, 0.2, 0.15, 0.1]; // shares of a swell, from two columns beside the print outwards

  /** Is there something solid right beside an end? Then the mud meets it flat instead of rounding off. */
  function walled(solids, x, y) {
    const out = {};
    for (let k = 0; k < solids.length; k++) if (BR.polygon.push(solids[k], x, y, 0, out)) return true;
    return false;
  }

  /** A bed for the box of one mud shape. */
  function makeBed(shape, solids) {
    const x0 = shape.x0, x1 = shape.x1, base = shape.y1, deep = shape.y1 - shape.y0;
    const n = Math.max(3, Math.round((x1 - x0) / CELL)), width = (x1 - x0) / n;
    const free0 = !walled(solids, x0 - 0.05, base - deep / 2), free1 = !walled(solids, x1 + 0.05, base - deep / 2);
    const rest = new Float64Array(n), height = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * width, a = (i + 0.5) * width, b = x1 - x;
      const curve = (d) => (d >= ROUND ? 1 : Math.sqrt(1 - (1 - d / ROUND) * (1 - d / ROUND)));
      const calm = Math.min(1, a / ROUND, b / ROUND); // humps die out towards the ends
      let h = deep + SWELL * calm;
      for (let k = 0; k < HUMPS.length; k++) h += HUMPS[k][0] * calm * Math.sin(x * HUMPS[k][1] + k);
      rest[i] = height[i] = h * (free0 ? curve(a) : 1) * (free1 ? curve(b) : 1);
    }
    return { x0, x1, base, n, width, rest, height, free0, free1 };
  }

  /** Heap an area from column i into a broad swell on both sides of it. At the ends it stays inside the bed. */
  function push(bed, i, area) {
    const h = bed.height, last = bed.n - 1;
    for (let k = 0; k < SWELLING.length; k++) {
      const part = area * SWELLING[k] * 0.5, d = k + 2;
      h[Math.max(0, i - d)] += part; h[Math.min(last, i + d)] += part;
    }
  }

  /** A part of radius r at (x, y) presses the surface down where it touches it. */
  function press(bed, x, y, r) {
    if (x + r < bed.x0 || x - r > bed.x1) return;
    const under = bed.base - y - r, over = bed.base - y + r; // heights of its lower and upper side above the base
    if (over < -0.05) return;
    const from = Math.max(0, Math.floor((x - r - bed.x0) / bed.width)), to = Math.min(bed.n - 1, Math.floor((x + r - bed.x0) / bed.width));
    for (let i = from; i <= to; i++) {
      const h = bed.height[i];
      if (under >= h || h - over > REACH) continue;
      const floor = Math.max(0, under, bed.rest[i] - DENT);
      if (floor >= h) continue;
      const move = (h - floor) * PRESS;
      bed.height[i] -= move;
      push(bed, i, move * ASIDE);
    }
  }

  /** Prints fill up and their edges soften, until the mud has its rest shape and volume again. */
  function flow(bed) {
    const h = bed.height, rest = bed.rest;
    for (let i = 0; i < bed.n - 1; i++) {
      const move = ((h[i] - rest[i]) - (h[i + 1] - rest[i + 1])) * SPREAD;
      h[i] -= move; h[i + 1] += move;
    }
    for (let i = 0; i < bed.n; i++) h[i] += (rest[i] - h[i]) * HEAL;
  }

  /** soft = the soft shapes of a level (BR.softOf), solids = its obstacles. */
  function make(soft, solids) {
    const beds = soft.filter((s) => s.mat === 'mud').map((s) => makeBed(s, solids));
    let ticks = 0;
    return {
      beds,
      /** One sub-step: `body` (the ragdoll) is only looked at. */
      step: function (body) {
        const radius = BR.PHYS.RADIUS;
        for (let k = 0; k < beds.length; k++) for (let i = 0; i < body.x.length; i++) press(beds[k], body.x[i], body.y[i], radius[i]);
        if (++ticks % EVERY === 0) for (let k = 0; k < beds.length; k++) flow(beds[k]);
      },
      /** The beds as smooth masses; they lie over whatever is in them. */
      draw: function (ctx) {
        const m = BR.materials.mud;
        for (let k = 0; k < beds.length; k++) {
          const b = beds[k], h = b.height;
          ctx.beginPath(); ctx.moveTo(b.x0, b.base);
          ctx.lineTo(b.x0, b.base - (b.free0 ? 0 : h[0]));
          for (let i = 0; i < b.n - 1; i++) {
            const x = b.x0 + (i + 0.5) * b.width;
            ctx.quadraticCurveTo(x, b.base - h[i], x + b.width / 2, b.base - (h[i] + h[i + 1]) / 2);
          }
          ctx.quadraticCurveTo(b.x1 - b.width / 2, b.base - h[b.n - 1], b.x1, b.base - (b.free1 ? 0 : h[b.n - 1]));
          ctx.lineTo(b.x1, b.base); ctx.closePath();
          ctx.globalAlpha = m.alpha; ctx.fillStyle = m.color; ctx.fill();
          ctx.globalAlpha = m.tintAlpha; ctx.fillStyle = m.tint; ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    };
  }

  BR.mud = { make, CELL, DENT };
})(typeof window !== 'undefined' ? window : globalThis);

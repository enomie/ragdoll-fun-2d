/* Ragdoll Fun — sand. A bed is a height profile over a flat base (no tunnels, no overhangs): where it gets steeper than its angle of repose
 * it slides. A hopper holds sand above a bed; with its flap open the sand falls as grains from a fixed pool, each one giving its volume to the bed
 * where it lands, so no sand is lost. Volumes are areas (m²) since the game is 2D. Deterministic (fixed sub-steps, seeded), nothing allocated while playing.
 * Level data: sand: [{ x0, x1, y, heap: [[x, height]...] }] (y = base), hoppers: [{ x, y, bed, amount }] (x, y = outlet). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const CELL = 0.1;          // m, width of one column of a bed
  const REPOSE = 0.65;       // rise per run a heap keeps (about 33 degrees)
  const SLIDE = 0.3;         // share of the excess that moves to the neighbour per relaxation
  const EVERY = 4;           // sub-steps between relaxations
  const SINK = 0.1;          // m, how far feet go into sand
  const GRAINS = 220;        // pool
  const GRAIN = 0.008;       // m² one grain carries
  const RATE = 0.7;          // m²/s through an open flap
  const FLAP_REACH = 0.7;    // m, how close a click must be to a flap

  /** The hopper's outline around its outlet, for drawing and as an obstacle. */
  const HOPPER = { x: [-1.25, 1.25, 0.25, -0.25], y: [-2, -2, 0, 0] }; // on the grid (BR.GRID)

  function makeBed(data) {
    const n = Math.max(2, Math.round((data.x1 - data.x0) / CELL)), height = new Float64Array(n), pts = data.heap || [];
    for (let i = 0; i < n; i++) {
      const x = data.x0 + (i + 0.5) * CELL;
      for (let k = 1; k < pts.length; k++) if (x >= pts[k - 1][0] && x <= pts[k][0]) { height[i] = pts[k - 1][1] + ((x - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0] || 1)) * (pts[k][1] - pts[k - 1][1]); break; }
    }
    return { x0: data.x0, x1: data.x0 + n * CELL, y: data.y, n, height };
  }

  /** Height of the sand of a bed at x, between the column middles. */
  function heightAt(bed, x) {
    const u = (x - bed.x0) / CELL - 0.5, i = Math.max(0, Math.min(bed.n - 2, Math.floor(u))), t = Math.max(0, Math.min(1, u - i));
    return bed.height[i] + (bed.height[i + 1] - bed.height[i]) * t;
  }

  function relax(bed, leftFirst) {
    const h = bed.height, most = REPOSE * CELL;
    for (let k = 0; k < bed.n - 1; k++) {
      const i = leftFirst ? k : bed.n - 2 - k, d = h[i] - h[i + 1];
      if (d > most) { const move = Math.min(h[i], (d - most) * SLIDE); h[i] -= move; h[i + 1] += move; } else if (-d > most) { const move = Math.min(h[i + 1], (-d - most) * SLIDE); h[i + 1] -= move; h[i] += move; }
    }
  }

  /** Put (or, negative, take) an area of sand at x. */
  function add(bed, x, area) {
    const i = Math.max(0, Math.min(bed.n - 1, Math.floor((x - bed.x0) / CELL)));
    bed.height[i] = Math.max(0, bed.height[i] + area / CELL);
  }

  function make(level) {
    const beds = (level.sand || []).map(makeBed);
    const hoppers = (level.hoppers || []).map((q) => ({ x: q.x, y: q.y, bed: beds[q.bed], amount: q.amount, full: q.amount, open: false, due: 0 }));
    const x = new Float64Array(GRAINS), y = new Float64Array(GRAINS), vx = new Float64Array(GRAINS), vy = new Float64Array(GRAINS);
    const bedOf = new Array(GRAINS).fill(null); // null = a free slot
    const rnd = BR.soundBank ? BR.soundBank.random(23) : () => 0.5;
    let ticks = 0, flying = 0, landed = 0, leftFirst = true;

    /** y of the sand surface at x for something at height y (beds whose base is above it do not count), Infinity without sand. */
    function surface(at, below) {
      let best = Infinity;
      for (let k = 0; k < beds.length; k++) {
        const b = beds[k];
        if (at < b.x0 || at > b.x1 || below > b.y + 0.2) continue;
        const h = heightAt(b, at);
        if (h > 0.02 && b.y - h < best) best = b.y - h;
      }
      return best;
    }

    return {
      beds, hoppers, surface, SINK,
      flying: () => flying,
      /** Grains landed since the last call (for the sound). */
      poured: function () { const n = landed; landed = 0; return n; },
      /** A footprint: a little sand moves from under the foot to both sides. */
      imprint: function (at, below) {
        for (let k = 0; k < beds.length; k++) {
          const b = beds[k];
          if (at < b.x0 || at > b.x1 || below > b.y + 0.2 || heightAt(b, at) < 0.1) continue;
          add(b, at, -0.006); add(b, at - 0.2, 0.003); add(b, at + 0.2, 0.003);
        }
      },
      /** Open or shut the hopper whose flap is at (px, py); false if there is none. */
      toggle: function (px, py) {
        for (let k = 0; k < hoppers.length; k++) if (Math.hypot(px - hoppers[k].x, py - hoppers[k].y) < FLAP_REACH) { hoppers[k].open = !hoppers[k].open; return true; }
        return false;
      },
      /** One sub-step of length h under gravity g. `body` (the ragdoll) is only looked at: returns how many grains struck its upper half. */
      step: function (h, g, body) {
        if (++ticks % EVERY === 0) { leftFirst = !leftFirst; for (let k = 0; k < beds.length; k++) relax(beds[k], leftFirst); }
        for (let k = 0; k < hoppers.length; k++) {
          const q = hoppers[k];
          if (!q.open || q.amount <= 0) continue;
          q.due += RATE * h;
          for (let i = 0; q.due >= GRAIN && q.amount > 0 && i < GRAINS; i++) {
            if (bedOf[i]) continue;
            x[i] = q.x + (rnd() - 0.5) * 0.5; y[i] = q.y + rnd() * 0.1; vx[i] = (rnd() - 0.5) * 0.3; vy[i] = 1; bedOf[i] = q.bed; flying++;
            q.due -= GRAIN; q.amount -= GRAIN;
          }
        }
        let struck = 0;
        for (let i = 0; flying > 0 && i < GRAINS; i++) {
          const bed = bedOf[i];
          if (!bed) continue;
          const before = y[i];
          vy[i] += g * h; x[i] += vx[i] * h; y[i] += vy[i] * h;
          if (body) { // crossing the height of the head or a shoulder right there
            for (let p = 0; p < 3; p++) if (before < body.y[p] && y[i] >= body.y[p] && Math.abs(x[i] - body.x[p]) < 0.18) { struck++; break; }
          }
          if (y[i] >= bed.y - heightAt(bed, x[i])) { add(bed, x[i], GRAIN); bedOf[i] = null; flying--; landed++; }
        }
        return struck;
      },
      /** The beds, the falling grains and the hoppers with what is left in them. */
      draw: function (ctx, sandColor, grainColor, flapColor) {
        ctx.fillStyle = sandColor;
        for (let k = 0; k < beds.length; k++) {
          const b = beds[k];
          ctx.globalAlpha = 0.93; ctx.beginPath(); ctx.moveTo(b.x0, b.y);
          ctx.lineTo(b.x0, b.y - b.height[0]);
          for (let i = 0; i < b.n; i++) ctx.lineTo(b.x0 + (i + 0.5) * CELL, b.y - b.height[i]);
          ctx.lineTo(b.x1, b.y - b.height[b.n - 1]); ctx.lineTo(b.x1, b.y); ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1; ctx.fillStyle = grainColor;
        for (let i = 0; i < GRAINS; i++) if (bedOf[i]) ctx.fillRect(x[i] - 0.04, y[i] - 0.04, 0.08, 0.08);
        for (let k = 0; k < hoppers.length; k++) {
          const q = hoppers[k], level01 = q.amount / q.full;
          if (level01 > 0.001) { // a window showing what is left
            const top = q.y - 0.2 - 1.5 * level01, half = (v) => 0.2 + ((q.y - v) / 2) * 0.85;
            ctx.fillStyle = sandColor; ctx.beginPath(); ctx.moveTo(q.x - half(top), top); ctx.lineTo(q.x + half(top), top); ctx.lineTo(q.x + half(q.y - 0.2), q.y - 0.2); ctx.lineTo(q.x - half(q.y - 0.2), q.y - 0.2); ctx.closePath(); ctx.fill();
          }
          ctx.fillStyle = flapColor;
          if (q.open) ctx.fillRect(q.x + 0.25, q.y, 0.12, 0.6); else ctx.fillRect(q.x - 0.35, q.y, 0.7, 0.16);
        }
      },
    };
  }

  /** The hoppers of a level as obstacle polygons. */
  function hopperShapes(level) {
    return (level.hoppers || []).map((q) => { const p = BR.polygon.make(HOPPER.x.map((v) => v + q.x), HOPPER.y.map((v) => v + q.y)); p.mat = 'metal'; p.friction = BR.materials.metal.friction; p.bounce = BR.materials.metal.bounce; return p; });
  }

  BR.sand = { make, hopperShapes, SINK, CELL, GRAIN };
})(typeof window !== 'undefined' ? window : globalThis);

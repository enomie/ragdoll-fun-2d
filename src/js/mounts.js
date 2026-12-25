/* Ragdoll Fun — mounts: the structure right behind the action (cranes, posts, chains) that holds the obstacles and takes rope anchors.
 * Nothing collides with it and ropes pass in front of it. A rope is anchored only on what is drawn of this layer: a drawn piece of a mount or a
 * house front (BR.mounts.anchor). Level data: `mounts` in levels.js, { x0, y0, x1, y1, kind } in world metres; the kind and the box give
 * the pieces (flat polygons), made once, for drawing and for anchoring. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const TOUCH = 0.03; // m, a click this close to a piece is still on it
  const out = { x: 0, y: 0, hang: null, u: 0, v: 0 }, pushed = { x: 0, y: 0, nx: 0, ny: 0 };

  const rect = (x0, y0, x1, y1) => BR.polygon.make([x0, x1, x1, x0], [y0, y0, y1, y1]);

  /** A lattice along its longer side: two thin chords, an upright at both ends and a zigzag between them whose bays are stretched so
   *  that it ends exactly at the second upright. */
  function lattice(m) {
    const T = BR.GRID / 2, mast = m.x1 - m.x0 < m.y1 - m.y0;
    const length = mast ? m.y1 - m.y0 : m.x1 - m.x0, depth = mast ? m.x1 - m.x0 : m.y1 - m.y0;
    const bays = Math.max(1, Math.round(length / depth)), pitch = (length - T) / bays;
    // a piece from points given as [way along the lattice, way across it]
    // all pieces run the same way round, or two that overlap would cut a hole into the one fill
    const piece = (points) => {
      const xs = points.map((p) => (mast ? m.x0 + p[1] : m.x0 + p[0])), ys = points.map((p) => (mast ? m.y0 + p[0] : m.y0 + p[1]));
      let area = 0;
      for (let i = 0; i < xs.length; i++) { const j = (i + 1) % xs.length; area += xs[i] * ys[j] - xs[j] * ys[i]; }
      if (area < 0) { xs.reverse(); ys.reverse(); }
      return BR.polygon.make(xs, ys);
    };
    const bar = (a0, a1, c0, c1) => piece([[a0, c0], [a1, c0], [a1, c1], [a0, c1]]);
    const pieces = [bar(0, length, 0, T), bar(0, length, depth - T, depth), bar(0, T, T, depth - T), bar(length - T, length, T, depth - T)];
    for (let n = 0; n < bays; n++) {
      // from the middle of one chord to the middle of the other, so the joints sit inside the chords
      const at = n * pitch, a = n % 2 ? depth - T / 2 : T / 2, b = n % 2 ? T / 2 : depth - T / 2;
      pieces.push(piece([[at, a], [at + T, a], [at + pitch + T, b], [at + pitch, b]]));
    }
    return pieces;
  }

  function build(m) {
    const G = BR.GRID, T = G / 2, { x0, y0, x1, y1 } = m;
    if (m.kind === 'lattice') return lattice(m);
    if (m.kind === 'peak') { // the A on top of a mast: two thin legs meeting in a point
      const mid = (x0 + x1) / 2;
      return [BR.polygon.make([x0, mid - T / 2, mid + T / 2, x0 + T], [y1, y0, y0, y1]), BR.polygon.make([x1 - T, mid - T / 2, mid + T / 2, x1], [y1, y0, y0, y1])];
    }
    if (m.kind === 'tie') { // a cable from corner to corner; `flip`: falling to the right
      const left = m.flip ? y0 : y1 - T / 2, right = m.flip ? y1 - T / 2 : y0;
      return [BR.polygon.make([x0, x1, x1, x0], [left, right, right + T / 2, left + T / 2])];
    }
    if (m.kind === 'cab' || m.kind === 'window') { // the driver's cabin: its front, away from the mast, leans back towards the floor
      const lean = (x1 - x0) / 3, x = m.flip ? [x0, x1, x1, x0 + lean] : [x0, x1, x1 - lean, x0];
      return [BR.polygon.make(x, [y0, y0, y1, y1])];
    }
    if (m.kind === 'chain') { // links, long and short in turn
      const pieces = [], w = x1 - x0;
      for (let y = y0; y < y1 - 1e-6; y += 2 * G) {
        pieces.push(rect(x0, y, x1, Math.min(y1, y + G)));
        if (y + G < y1 - 1e-6) pieces.push(rect(x0 + w / 4, y + G, x1 - w / 4, Math.min(y1, y + 2 * G)));
      }
      return pieces;
    }
    return [rect(x0, y0, x1, y1)];
  }

  const piecesOf = (m) => m.pieces || (m.pieces = build(m));

  /** Where the point (u across, v down the cable from the trolley) of a hang is at `time`; the result is reused. */
  const at = { x: 0, y: 0 };
  function place(h, u, v, time) {
    const a = swing(h, time), cos = Math.cos(a), sin = Math.sin(a);
    at.x = h.x + u * cos - v * sin; at.y = h.y + u * sin + v * cos;
    return at;
  }

  /** Is (x, y) on a hook or a load at `time`? Then out gets the hang and the point on it. */
  function hung(hangs, x, y, time) {
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], a = swing(h, time), cos = Math.cos(a), sin = Math.sin(a), dx = x - h.x, dy = y - h.y;
      const u = dx * cos + dy * sin, v = dy * cos - dx * sin, down = v - h.drop, l = LOADS[h.load];
      const on = (s) => Math.abs(u) <= s.w + TOUCH && down >= s.top - TOUCH && down <= s.h + TOUCH;
      if (on(HOOK) || on(l)) { out.hang = h; out.u = u; out.v = v; return true; }
    }
    return false;
  }

  /** A rope anchored on a hang moves with it: its first pivot, and with it the length up to the next one. Once per sub-step. */
  function follow(rope, time) {
    const h = rope.hang;
    if (!rope.on || !h) return;
    const p = place(h, rope.u, rope.v, time), px = rope.px, py = rope.py;
    if (rope.n === 1) { rope.ax = p.x; rope.ay = p.y; } else rope.pre += Math.hypot(px[1] - p.x, py[1] - p.y) - Math.hypot(px[1] - px[0], py[1] - py[0]);
    px[0] = p.x; py[0] = p.y;
  }

  /** Is (x, y) on a drawn piece of a mount or on a house front? */
  function mounted(level, floorY, x, y) {
    const mounts = level.mounts || [], facades = level.facades || [];
    for (let i = 0; i < mounts.length; i++) {
      const m = mounts[i];
      if (x < m.x0 - TOUCH || x > m.x1 + TOUCH || y < m.y0 - TOUCH || y > m.y1 + TOUCH) continue;
      const pieces = piecesOf(m);
      for (let k = 0; k < pieces.length; k++) if (BR.polygon.push(pieces[k], x, y, TOUCH, pushed)) return true;
    }
    for (let i = 0; i < facades.length; i++) { const f = facades[i]; if (x >= f.x0 && x <= f.x1 && y >= floorY - f.storeys * BR.STOREY && y <= floorY) return true; }
    return false;
  }

  /** Where a rope aimed at (x, y) gets anchored: just there, or null if the layer has nothing there. The result is reused. */
  function anchor(level, floorY, x, y, time) {
    out.hang = null;
    if (!hung(level.hangs, x, y, time || 0) && !mounted(level, floorY, x, y)) return null;
    out.x = x; out.y = y;
    return out;
  }

  // what a crane's cable carries, drawn around the hook at (0, 0), y down: half its width, its upper and lower side below the hook
  const LOADS = { hook: { w: 0.15, top: -0.3, h: 0.2 }, crate: { w: 0.6, top: 0.6, h: 1.5 }, pipes: { w: 1.06, top: 0.36, h: 1.38 }, beam: { w: 1.5, top: 0.75, h: 1 }, bucket: { w: 0.45, top: 0.5, h: 1.3 } };
  const HOOK = LOADS.hook;
  const SWAY = 0.3, PULL = 9.81, CABLE = 0.05; // m a load swings to each side; m/s2 of the pendulum; m, thickness of cable and slings

  /** The angle of a hanging cable at `time` (s): a pendulum of its length, each place in its own phase, the same in every run. */
  const swing = (h, time) => (SWAY / (h.drop + 1)) * Math.sin(time * Math.sqrt(PULL / (h.drop + LOADS[h.load].h / 2)) + h.x * 1.7);

  function load(ctx, kind, colors) {
    const l = LOADS[kind];
    if (kind === 'hook') return;
    const upper = kind === 'pipes' ? l.top + 0.34 : l.top; // where the slings end
    ctx.strokeStyle = colors.tie; ctx.lineWidth = CABLE;
    ctx.beginPath(); ctx.moveTo(-l.w * 0.8, upper); ctx.lineTo(0, 0); ctx.lineTo(l.w * 0.8, upper); ctx.stroke();
    if (kind === 'crate') {
      ctx.fillStyle = colors.crate; ctx.fillRect(-l.w, upper, 2 * l.w, l.h - upper);
      ctx.fillStyle = colors.lath; ctx.fillRect(-l.w, upper + 0.2, 2 * l.w, 0.08); ctx.fillRect(-l.w, l.h - 0.28, 2 * l.w, 0.08);
    } else if (kind === 'pipes') { // a stack seen end on
      ctx.fillStyle = colors.pipes; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const x = i < 3 ? (i - 1) * 0.72 : (i - 3.5) * 0.72, y = i < 3 ? upper + 0.34 : upper; ctx.moveTo(x + 0.34, y); ctx.arc(x, y, 0.34, 0, 2 * Math.PI); ctx.moveTo(x + 0.2, y); ctx.arc(x, y, 0.2, 0, 2 * Math.PI, true); }
      ctx.fill();
    } else if (kind === 'beam') {
      ctx.fillStyle = colors.beam; ctx.fillRect(-l.w, upper, 2 * l.w, 0.08); ctx.fillRect(-l.w, l.h - 0.08, 2 * l.w, 0.08); ctx.fillRect(-l.w, upper + 0.08, 2 * l.w, l.h - upper - 0.16);
    } else { // a concrete bucket
      ctx.fillStyle = colors.bucket; ctx.beginPath();
      ctx.moveTo(-l.w, upper); ctx.lineTo(l.w, upper); ctx.lineTo(l.w * 0.4, l.h); ctx.lineTo(-l.w * 0.4, l.h); ctx.closePath(); ctx.fill();
    }
  }

  /** Draw the trolleys, cables and loads that are on screen; nothing collides with them; ropes hold on hooks and loads. */
  function drawHangs(ctx, hangs, view, colors) {
    const x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm;
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i];
      if (h.x + 3 < x0 || h.x - 3 > x1 || h.y + h.drop + 3 < y0 || h.y > y1) continue;
      ctx.fillStyle = colors.ring; ctx.fillRect(h.x - 0.3, h.y, 0.6, 0.2); // the trolley
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(swing(h, view.time || 0));
      ctx.fillStyle = colors.tie; ctx.fillRect(-CABLE / 2, 0, CABLE, h.drop);
      ctx.translate(0, h.drop);
      ctx.fillStyle = colors.hook; ctx.fillRect(-0.15, -0.3, 0.3, 0.3); // the hook block, the hook under it
      ctx.strokeStyle = colors.hook; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.arc(0, 0.1, 0.1, -Math.PI / 2, Math.PI); ctx.stroke();
      load(ctx, h.load, colors);
      ctx.restore();
    }
  }

  /** Draw the mounts that are on screen, flat fills; colours by kind. */
  function draw(ctx, mounts, view, colors) {
    const x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm;
    for (let i = 0; mounts && i < mounts.length; i++) {
      const m = mounts[i];
      if (m.x1 < x0 || m.x0 > x1 || m.y1 < y0 || m.y0 > y1) continue;
      const pieces = piecesOf(m);
      ctx.fillStyle = colors[m.kind];
      ctx.beginPath();
      for (let k = 0; k < pieces.length; k++) {
        const f = pieces[k];
        ctx.moveTo(f.x[0], f.y[0]);
        for (let p = 1; p < f.n; p++) ctx.lineTo(f.x[p], f.y[p]);
        ctx.closePath();
      }
      ctx.fill();
    }
  }

  BR.mounts = { anchor, mounted, follow, place, draw, drawHangs, swing, LOADS };
})(typeof window !== 'undefined' ? window : globalThis);

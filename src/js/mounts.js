/* Ragdoll Fun — mounts: the structure right behind the action (cranes, posts, chains) that holds the obstacles and takes rope anchors.
 * Nothing collides with it and ropes pass in front of it. A rope is anchored only on what is drawn of this layer: a drawn piece of a mount or a
 * house front (BR.mounts.anchor). Level data: `mounts` in levels.js, { x0, y0, x1, y1, kind } in world metres; the kind and the box give
 * the pieces (flat polygons), made once, for drawing and for anchoring. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const TOUCH = 0.03; // m, a click this close to a piece is still on it
  const out = { x: 0, y: 0, hang: null, u: 0, v: 0, onLoad: false }, pushed = { x: 0, y: 0, nx: 0, ny: 0 };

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

  /** Where the point (u across, v down) of a hang is at `time`: from the trolley along the cable, or with `onLoad` from the pivot along
   *  the load. The result is reused. */
  const placed = { x: 0, y: 0 };
  function place(h, u, v, time, onLoad) {
    let x = h.x, y = h.y, a = swing(h, time);
    if (onLoad) { x -= (h.drop + PIVOT) * Math.sin(a); y += (h.drop + PIVOT) * Math.cos(a); a = turn(h, time); }
    const cos = Math.cos(a), sin = Math.sin(a);
    placed.x = x + u * cos - v * sin; placed.y = y + u * sin + v * cos;
    return placed;
  }

  /** Is (x, y) on a load or a hook at `time`? Then out gets the hang and the point on it. */
  function hung(hangs, x, y, time) {
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i];
      for (let k = h.load === 'hook' ? 1 : 0; k < 2; k++) {
        const onLoad = k === 0, a = onLoad ? turn(h, time) : swing(h, time), box = onLoad ? LOADS[h.load] : HOOK;
        const from = place(h, 0, onLoad ? 0 : h.drop, time, onLoad), cos = Math.cos(a), sin = Math.sin(a), dx = x - from.x, dy = y - from.y;
        const u = dx * cos + dy * sin, v = dy * cos - dx * sin;
        if (Math.abs(u) > box.w + TOUCH || v < box.top - TOUCH || v > box.h + TOUCH) continue;
        out.hang = h; out.u = u; out.v = onLoad ? v : h.drop + v; out.onLoad = onLoad;
        return true;
      }
    }
    return false;
  }

  /** A rope anchored on a hang moves with it: its first pivot, and with it the length up to the next one. Once per sub-step. */
  function follow(rope, time) {
    const h = rope.hang;
    if (!rope.on || !h) return;
    const p = place(h, rope.u, rope.v, time, rope.onLoad), px = rope.px, py = rope.py;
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

  // what a crane's cable carries, around the pivot in the hook's bowl, y down: half its width, its upper and lower side below the pivot
  const LOADS = { hook: { w: 0, top: 0, h: 0 }, crate: { w: 0.6, top: 0.6, h: 1.5 }, pipes: { w: 0.96, top: 0.36, h: 1.54 }, beam: { w: 1.5, top: 0.75, h: 1 }, bucket: { w: 0.45, top: 0.5, h: 1.3 } };
  const HOOK = { w: 0.19, top: -0.05, h: 0.71 }, PIVOT = 0.62; // the hook below the cable's end; how far below it a load hangs
  const SWAY = 0.3, PULL = 9.81, CABLE = 0.05, SLING = 0.06; // m a cable's end swings to each side; m/s2 of the pendulum; m thick
  const TOP = -0.02, BEND = 0.09; // m: the sling's highest point from the pivot; the radius it bends with over the hook
  const LAG = 0.4, FOLLOW = 0.3, NOD = 0.035; // s and share with which a load trails its cable; its own swing on the pivot (rad)

  /** The angle of a hanging cable at `time` (s): a pendulum of its length, each place in its own phase, the same in every run. */
  const swing = (h, time) => (SWAY / (h.drop + 1)) * Math.sin(time * Math.sqrt(PULL / (h.drop + PIVOT + LOADS[h.load].h / 2)) + h.x * 1.7);
  /** The angle of the load, which turns on the pivot by itself. */
  const turn = (h, time) => FOLLOW * swing(h, time - LAG) + NOD * Math.sin(time * Math.sqrt(PULL / (LOADS[h.load].h + 0.5)) + h.x * 2.9);

  /** Pipes seen end on, three below and two in their gaps, in a sling that runs from the hook around the whole bundle. */
  function pipes(ctx, colors) {
    const r = 0.3, y0 = LOADS.pipes.top + r, y1 = y0 + r * Math.sqrt(3), R = r + SLING / 2, turns = Math.PI / 180;
    const apex = TOP - BEND / 2, leg = Math.atan2(apex - y0, r) - Math.acos(R / Math.hypot(r, apex - y0)); // the angle at which a leg leaves the upper left pipe
    for (let i = 0; i < 5; i++) {
      const x = i < 3 ? (i - 1) * 2 * r : (i * 2 - 7) * r, y = i < 3 ? y1 : y0;
      ctx.fillStyle = colors.pipes; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = colors.bore; ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.strokeStyle = colors.sling; ctx.lineWidth = SLING; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(-r, y0, R, leg, -150 * turns, true);
    ctx.arc(-2 * r, y1, R, -150 * turns, 90 * turns, true);
    ctx.arc(2 * r, y1, R, 90 * turns, -30 * turns, true);
    ctx.arc(r, y0, R, -30 * turns, -Math.PI - leg, true);
    ctx.arcTo(0, apex, -r + R * Math.cos(leg), y0 + R * Math.sin(leg), BEND);
    ctx.closePath();
    ctx.stroke(); ctx.lineJoin = 'miter';
  }

  function load(ctx, kind, colors) {
    const l = LOADS[kind];
    if (kind === 'hook') return;
    if (kind === 'pipes') { pipes(ctx, colors); return; }
    const upper = l.top, end = upper + 0.06, w = l.w * 0.75; // where the slings end, tucked into the load
    // the sling: one rope from the load up through the hook's bowl and down again
    ctx.strokeStyle = colors.sling; ctx.lineWidth = SLING; ctx.lineCap = 'round';
    const apex = TOP - BEND * (Math.hypot(w, end) / w - 1); // where the two straight legs would meet, so that the round stays in the bowl
    ctx.beginPath(); ctx.moveTo(-w, end); ctx.arcTo(0, apex, w, end, BEND); ctx.lineTo(w, end);
    ctx.stroke(); ctx.lineCap = 'butt';
    if (kind === 'crate') {
      ctx.fillStyle = colors.crate; ctx.fillRect(-l.w, upper, 2 * l.w, l.h - upper);
      ctx.fillStyle = colors.lath; ctx.fillRect(-l.w, upper + 0.2, 2 * l.w, 0.08); ctx.fillRect(-l.w, l.h - 0.28, 2 * l.w, 0.08);
    } else if (kind === 'beam') {
      ctx.fillStyle = colors.beam; ctx.fillRect(-l.w, upper, 2 * l.w, 0.08); ctx.fillRect(-l.w, l.h - 0.08, 2 * l.w, 0.08); ctx.fillRect(-l.w, upper + 0.08, 2 * l.w, l.h - upper - 0.16);
    } else { // a concrete bucket
      ctx.fillStyle = colors.bucket; ctx.beginPath();
      ctx.moveTo(-l.w, upper); ctx.lineTo(l.w, upper); ctx.lineTo(l.w * 0.4, l.h); ctx.lineTo(-l.w * 0.4, l.h); ctx.closePath(); ctx.fill();
    }
  }

  function block(ctx, x0, y0, x1, y1, r) { // a rectangle with round corners
    ctx.beginPath(); ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x1, y0, x1, y1, r); ctx.arcTo(x1, y1, x0, y1, r); ctx.arcTo(x0, y1, x0, y0, r); ctx.arcTo(x0, y0, x1, y0, r);
    ctx.closePath(); ctx.fill();
  }

  /** The hook below the cable's end at (0, 0): a block, a neck and the S down to the tip. */
  function hook(ctx, colors) {
    ctx.fillStyle = colors.hook; block(ctx, -0.18, -0.05, 0.18, 0.3, 0.06);
    ctx.strokeStyle = colors.hook; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0.28); ctx.lineTo(0, 0.37);
    ctx.bezierCurveTo(0, 0.45, 0.15, 0.41, 0.15, 0.55);
    ctx.bezierCurveTo(0.15, 0.72, -0.14, 0.73, -0.15, 0.53);
    ctx.stroke(); ctx.lineCap = 'butt';
  }

  /** The tip once more, in front of the sling that lies in the bowl. */
  function tip(ctx, colors) {
    ctx.strokeStyle = colors.hook; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.15, 0.53); ctx.quadraticCurveTo(-0.145, 0.64, -0.06, 0.67); ctx.stroke(); ctx.lineCap = 'butt';
  }

  /** Draw the trolleys, cables, hooks and loads that are on screen; nothing collides with them; ropes hold on hooks and loads. */
  function drawHangs(ctx, hangs, view, colors) {
    const x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm;
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], time = view.time || 0;
      if (h.x + 3 < x0 || h.x - 3 > x1 || h.y + h.drop + 3 < y0 || h.y > y1) continue;
      ctx.fillStyle = colors.ring; ctx.fillRect(h.x - 0.3, h.y, 0.6, 0.2); // the trolley
      const a = swing(h, time);
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(a);
      ctx.fillStyle = colors.tie; ctx.fillRect(-CABLE / 2, 0, CABLE, h.drop);
      ctx.translate(0, h.drop);
      hook(ctx, colors);
      if (h.load !== 'hook') {
        ctx.save(); ctx.translate(0, PIVOT); ctx.rotate(turn(h, time) - a); load(ctx, h.load, colors); ctx.restore();
        tip(ctx, colors);
      }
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

  BR.mounts = { anchor, mounted, follow, place, draw, drawHangs, swing, turn, LOADS, PIVOT };
})(typeof window !== 'undefined' ? window : globalThis);

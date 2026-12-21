/* Ragdoll Fun — rope vs. obstacles: a rope never passes through an obstacle, it bends around the corners (pivots) of any polygon.
 * A rope runs anchor -> pivots -> hand. Only the last segment (last pivot -> hand) acts on the hand; physics.js uses rope.ax / rope.ay as that
 * last pivot and rope.pre as the length of all fixed segments before it. This file keeps pivots, ax, ay and pre up to date, once per sub-step.
 * Obstacles ("shapes") are polygons { n, x: [], y: [] } (any winding, convex or concave). No allocations while stepping. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const EPS = 1e-9, NEAR = 1e-5; // NEAR: a point this close to the active pivot is the pivot itself
  const MAX_PIVOTS = 16;

  const cross = (ax, ay, bx, by) => ax * by - ay * bx;

  /** Do segments (a, b) and (c, d) cross properly (touching an end point does not count)? */
  function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
    const d1 = cross(bx - ax, by - ay, cx - ax, cy - ay), d2 = cross(bx - ax, by - ay, dx - ax, dy - ay);
    const d3 = cross(dx - cx, dy - cy, ax - cx, ay - cy), d4 = cross(dx - cx, dy - cy, bx - cx, by - cy);
    return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
  }

  /** Is (px, py) inside the polygon (even-odd rule)? */
  function inside(s, px, py) {
    let c = false;
    for (let i = 0, j = s.n - 1; i < s.n; j = i++) {
      if ((s.y[i] > py) !== (s.y[j] > py) && px < ((s.x[j] - s.x[i]) * (py - s.y[i])) / (s.y[j] - s.y[i]) + s.x[i]) c = !c;
    }
    return c;
  }

  /** Does the segment (ax, ay) -> (bx, by) hit a shape? Edges that start at (ax, ay) itself (the active pivot) are ignored. Returns the shape index or -1; sets hit.edge. */
  const hit = { edge: 0 };
  function firstHit(shapes, ax, ay, bx, by) {
    for (let k = 0; k < shapes.length; k++) {
      const s = shapes[k];
      for (let i = 0, j = s.n - 1; i < s.n; j = i++) {
        if (Math.abs(s.x[i] - ax) < NEAR && Math.abs(s.y[i] - ay) < NEAR) continue;
        if (Math.abs(s.x[j] - ax) < NEAR && Math.abs(s.y[j] - ay) < NEAR) continue;
        if (crosses(ax, ay, bx, by, s.x[j], s.y[j], s.x[i], s.y[i])) { hit.edge = i; return k; }
      }
    }
    return -1;
  }

  /** Is the straight line (ax, ay) -> (bx, by) blocked, or does an end point lie inside a shape? Used before a rope is attached. */
  function blocked(shapes, ax, ay, bx, by) {
    for (let k = 0; k < shapes.length; k++) if (inside(shapes[k], ax, ay) || inside(shapes[k], bx, by)) return true;
    return firstHit(shapes, ax, ay, bx, by) >= 0;
  }

  /** Corner of shape s that the swept segment pivot -> hand (previous position p, now h) touches first: the one inside the triangle (pivot, p, h) with the smallest angle from pivot -> p.
   *  Falls back to the end of the crossed edge that lies nearest to the line pivot -> h. Writes the corner into out.x / out.y. */
  const out = { x: 0, y: 0 };
  function wrapCorner(shapes, ax, ay, px, py, hx, hy, kHit, edge) {
    let best = -1, bestAng = 1e9, bs = -1;
    const ux = px - ax, uy = py - ay, o = cross(px - ax, py - ay, hx - ax, hy - ay);
    for (let k = 0; k < shapes.length; k++) {
      const s = shapes[k];
      for (let i = 0; i < s.n; i++) {
        const vx = s.x[i], vy = s.y[i];
        if (Math.abs(vx - ax) < NEAR && Math.abs(vy - ay) < NEAR) continue;
        const d1 = cross(px - ax, py - ay, vx - ax, vy - ay), d2 = cross(hx - px, hy - py, vx - px, vy - py), d3 = cross(ax - hx, ay - hy, vx - hx, vy - hy);
        const neg = d1 < -EPS || d2 < -EPS || d3 < -EPS, pos = d1 > EPS || d2 > EPS || d3 > EPS;
        if (neg && pos) continue; // outside the triangle
        const ang = Math.abs(Math.atan2(cross(ux, uy, vx - ax, vy - ay), ux * (vx - ax) + uy * (vy - ay)));
        if (ang < bestAng) { bestAng = ang; best = i; bs = k; }
      }
    }
    if (o === 0 || best < 0) { // empty triangle (e.g. a jump): the nearer end of the crossed edge
      const s = shapes[kHit], i = edge, j = (edge + s.n - 1) % s.n;
      const di = Math.abs(cross(hx - ax, hy - ay, s.x[i] - ax, s.y[i] - ay)), dj = Math.abs(cross(hx - ax, hy - ay, s.x[j] - ax, s.y[j] - ay));
      const v = di <= dj ? i : j; out.x = s.x[v]; out.y = s.y[v]; return;
    }
    out.x = shapes[bs].x[best]; out.y = shapes[bs].y[best];
  }

  BR.rope = {
    blocked,

    /** Does the segment cross any shape edge properly? (blocked() also counts end points inside a shape.) */
    crossesAny: function (shapes, ax, ay, bx, by) { return firstHit(shapes, ax, ay, bx, by) >= 0; },

    /** A shape is gone: the rope lets go of its first corner on it and of everything after (wrap() finds what is still in the way). */
    drop: function (rope, shape) {
      for (let j = 1; rope.px && j < rope.n; j++) {
        let corner = false;
        for (let i = 0; i < shape.n; i++) if (shape.x[i] === rope.px[j] && shape.y[i] === rope.py[j]) corner = true;
        if (!corner) continue;
        rope.n = j; rope.ax = rope.px[j - 1]; rope.ay = rope.py[j - 1]; rope.pre = 0;
        for (let k = 1; k < j; k++) rope.pre += Math.hypot(rope.px[k] - rope.px[k - 1], rope.py[k] - rope.py[k - 1]);
        return;
      }
    },

    /** Update the pivots of one rope for the hand's move this sub-step: unwrap pivots the rope no longer touches, wrap around new corners. */
    wrap: function (rope, doll, shapes) {
      if (!rope.on || !shapes || !rope.px) return;
      const h = rope.hold, hx = doll.x[h], hy = doll.y[h], px = doll.ox[h], py = doll.oy[h];
      // unwrap: the straight line from the pivot before the last one to the hand passes on the other side of the last pivot
      while (rope.n > 1) {
        const n = rope.n, bx = rope.px[n - 2], by = rope.py[n - 2], vx = rope.px[n - 1], vy = rope.py[n - 1];
        if (rope.side[n - 1] * cross(vx - bx, vy - by, hx - vx, hy - vy) > 0) break;
        rope.pre -= Math.hypot(vx - bx, vy - by); rope.n = n - 1;
        rope.ax = bx; rope.ay = by;
      }
      // wrap: the last segment crosses an obstacle -> bend around its corner (several corners may follow in one step)
      for (let guard = 0; guard < 4 && rope.n < MAX_PIVOTS; guard++) {
        const k = firstHit(shapes, rope.ax, rope.ay, hx, hy);
        if (k < 0) break;
        wrapCorner(shapes, rope.ax, rope.ay, px, py, hx, hy, k, hit.edge);
        const s = cross(out.x - rope.ax, out.y - rope.ay, hx - out.x, hy - out.y);
        if (Math.hypot(out.x - rope.ax, out.y - rope.ay) < NEAR || s === 0) break;
        rope.pre += Math.hypot(out.x - rope.ax, out.y - rope.ay);
        rope.px[rope.n] = out.x; rope.py[rope.n] = out.y; rope.side[rope.n] = s > 0 ? 1 : -1; rope.n++;
        rope.ax = out.x; rope.ay = out.y;
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

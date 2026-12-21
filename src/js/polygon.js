/* Ragdoll Fun — polygon geometry for obstacles (slopes, triangles, any shape, convex or concave): a circle against a polygon, the surface height under an x.
 * Polygons are { n, x: [], y: [], x0, y0, x1, y1 } made by BR.polygon.make (the box is the bounding box, for a quick reject). No allocations while stepping. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  function make(xs, ys) {
    const p = { n: xs.length, friction: 0.6, bounce: 0.12, drag: 0, breakSpeed: 0, mat: 'concrete', x: xs.slice(), y: ys.slice(), x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let i = 0; i < p.n; i++) { p.x0 = Math.min(p.x0, p.x[i]); p.x1 = Math.max(p.x1, p.x[i]); p.y0 = Math.min(p.y0, p.y[i]); p.y1 = Math.max(p.y1, p.y[i]); }
    return p;
  }

  /** Does the circle (px, py, r) overlap the polygon? If so, out gets the centre moved out until it just touches (x, y) and the unit normal pointing out of the polygon (nx, ny). */
  function push(p, px, py, r, out) {
    if (px < p.x0 - r || px > p.x1 + r || py < p.y0 - r || py > p.y1 + r) return false;
    let best = Infinity, qx = 0, qy = 0, inside = false;
    const X = p.x, Y = p.y;
    for (let i = 0, j = p.n - 1; i < p.n; j = i++) {
      const ex = X[i] - X[j], ey = Y[i] - Y[j], l2 = ex * ex + ey * ey;
      let t = l2 > 0 ? ((px - X[j]) * ex + (py - Y[j]) * ey) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = X[j] + t * ex, cy = Y[j] + t * ey, d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
      if (d2 < best) { best = d2; qx = cx; qy = cy; }
      if ((Y[i] > py) !== (Y[j] > py) && px < (ex * (py - Y[j])) / (Y[i] - Y[j]) + X[j]) inside = !inside;
    }
    const d = Math.sqrt(best);
    let nx, ny;
    if (inside) { // the nearest boundary point lies outwards
      if (d < 1e-9) { nx = 0; ny = -1; } else { nx = (qx - px) / d; ny = (qy - py) / d; }
    } else {
      if (d >= r) return false;
      nx = (px - qx) / d; ny = (py - qy) / d;
    }
    out.x = qx + nx * r; out.y = qy + ny * r; out.nx = nx; out.ny = ny;
    return true;
  }

  /** The corner of the polygon that pokes deepest through the sole segment a -> b, whose outward normal is (nx, ny): closer than r on that side, at most `reach` behind it.
   *  out gets t (where along the segment) and depth (how far the segment has to move against the normal). */
  function corner(p, ax, ay, bx, by, nx, ny, r, reach, out) {
    if (Math.max(ax, bx) < p.x0 - r || Math.min(ax, bx) > p.x1 + r || Math.max(ay, by) < p.y0 - reach || Math.min(ay, by) > p.y1 + reach) return false;
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1e-9;
    let deepest = 1e-6;
    for (let i = 0; i < p.n; i++) {
      const t = ((p.x[i] - ax) * ex + (p.y[i] - ay) * ey) / l2;
      if (t <= 0 || t >= 1) continue; // beyond the ends the points themselves collide
      const side = (p.x[i] - ax - t * ex) * nx + (p.y[i] - ay - t * ey) * ny; // positive: outside the sole
      if (side < -reach || r - side <= deepest) continue;
      deepest = r - side; out.t = t; out.depth = deepest;
    }
    return deepest > 1e-6;
  }

  /** The same for a limb a -> b of thickness r, which has no fixed outside: a corner belongs to the side of the limb it was on one step ago
   *  (oa, ob), so a limb that has moved past it by up to `reach` is put back instead of slipping through. out also gets the normal (nx, ny) towards that corner. */
  function limb(p, ax, ay, bx, by, oax, oay, obx, oby, r, reach, out) {
    if (Math.max(ax, bx) < p.x0 - r || Math.min(ax, bx) > p.x1 + r || Math.max(ay, by) < p.y0 - r || Math.min(ay, by) > p.y1 + r) return false;
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1e-9, l = Math.sqrt(l2);
    let deepest = 1e-6;
    for (let i = 0; i < p.n; i++) {
      const t = ((p.x[i] - ax) * ex + (p.y[i] - ay) * ey) / l2;
      if (t <= 0 || t >= 1) continue;
      const before = (obx - oax) * (p.y[i] - oay) - (oby - oay) * (p.x[i] - oax) < 0 ? -1 : 1;
      const nx = (-ey / l) * before, ny = (ex / l) * before;
      const side = (p.x[i] - ax) * nx + (p.y[i] - ay) * ny; // negative: the limb has passed the corner
      if (side < -reach || r - side <= deepest) continue;
      deepest = r - side; out.t = t; out.depth = deepest; out.nx = nx; out.ny = ny;
    }
    return deepest > 1e-6;
  }

  /** The smallest y at or below yMin where the vertical line at x crosses the polygon's boundary (the top surface a ragdoll can stand on), or Infinity. */
  function surfaceY(p, x, yMin) {
    if (x < p.x0 || x > p.x1) return Infinity;
    let best = Infinity;
    for (let i = 0, j = p.n - 1; i < p.n; j = i++) {
      const xi = p.x[i], xj = p.x[j];
      if (xi === xj || (x < (xi < xj ? xi : xj)) || (x >= (xi < xj ? xj : xi))) continue; // vertical edge, or x outside; half-open so a corner counts once
      const y = p.y[j] + ((x - xj) * (p.y[i] - p.y[j])) / (xi - xj);
      if (y >= yMin && y < best) best = y;
    }
    return best;
  }

  /** A platform { x0, y0, x1, y1 } as a four-corner polygon. */
  function box(b) { return make([b.x0, b.x1, b.x1, b.x0], [b.y0, b.y0, b.y1, b.y1]); }

  BR.polygon = { make, box, push, corner, limb, surfaceY };
})(typeof window !== 'undefined' ? window : globalThis);

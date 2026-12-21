/* Ragdoll Fun — polygon geometry for obstacles (slopes, triangles, any shape, convex or concave): a circle against a polygon, the surface height under an x.
 * Polygons are { n, x: [], y: [], x0, y0, x1, y1 } made by BR.polygon.make (the box is the bounding box, for a quick reject). No allocations while stepping. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  function make(xs, ys) {
    const p = { n: xs.length, x: xs.slice(), y: ys.slice(), x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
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

  BR.polygon = { make, box, push, surfaceY };
})(typeof window !== 'undefined' ? window : globalThis);

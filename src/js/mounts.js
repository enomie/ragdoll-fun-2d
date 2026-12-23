/* Ragdoll Fun — mounts: the structure right behind the action (crane masts and jibs, posts, chains) that holds the obstacles and takes rope
 * anchors. Nothing collides with it and ropes pass in front of it. A rope is anchored on material only: a mount, a house front, an obstacle,
 * a wall, the floor or the ceiling plate (BR.mounts.anchor). Level data: `mounts` in levels.js, { x0, y0, x1, y1, kind } in world metres. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const SURFACE = 0.01; // m, an anchor on an obstacle sits this far outside it
  const out = { x: 0, y: 0 }, pushed = { x: 0, y: 0, nx: 0, ny: 0 };

  const inBox = (b, x, y) => x >= b.x0 - 1e-6 && x <= b.x1 + 1e-6 && y >= b.y0 - 1e-6 && y <= b.y1 + 1e-6;

  /** Is (x, y) on a mount or a house front? */
  function mounted(level, floorY, x, y) {
    const mounts = level.mounts || [], facades = level.facades || [];
    for (let i = 0; i < mounts.length; i++) if (inBox(mounts[i], x, y)) return true;
    for (let i = 0; i < facades.length; i++) { const f = facades[i]; if (x >= f.x0 && x <= f.x1 && y >= floorY - f.storeys * BR.STOREY && y <= floorY) return true; }
    return false;
  }

  /** Where a rope aimed at (x, y) gets anchored, or null if there is nothing to hold it. A point on a mount snaps to the grid, one on an
   *  obstacle to its surface, one beyond the walls, floor or plate onto them. The result is reused. */
  function anchor(level, solids, floorY, ceiling, x, y) {
    const G = BR.GRID, left = -level.w / 2, right = level.w / 2;
    if (x <= left || x >= right || y <= ceiling || y >= floorY) {
      out.x = Math.max(left, Math.min(right, x)); out.y = Math.max(ceiling, Math.min(floorY, y));
      return out;
    }
    const gx = left + Math.round((x - left) / G) * G, gy = floorY - Math.round((floorY - y) / G) * G;
    for (let k = 0; k < solids.length; k++) {
      if (!BR.polygon.push(solids[k], x, y, SURFACE, pushed)) continue;
      // along the face the point snaps to the grid, across it it stays on the surface
      out.x = Math.abs(pushed.nx) < 1e-6 ? gx : pushed.x; out.y = Math.abs(pushed.ny) < 1e-6 ? gy : pushed.y;
      if (!BR.polygon.push(solids[k], out.x, out.y, SURFACE / 2, pushed)) return out;
    }
    if (!mounted(level, floorY, gx, gy)) return null;
    out.x = gx; out.y = gy;
    return out;
  }

  // drawing: flat fills on the grid; a lattice is two chords one step thick with diagonals between them
  function diagonal(ctx, ax, ay, bx, by, wx, wy) {
    ctx.moveTo(ax, ay); ctx.lineTo(ax + wx, ay + wy); ctx.lineTo(bx + wx, by + wy); ctx.lineTo(bx, by); ctx.closePath();
  }

  /** A lattice along its longer side; only the bays between from and to (world, along that side) are drawn. */
  function lattice(ctx, m, from, to) {
    const G = BR.GRID, across = m.x1 - m.x0 < m.y1 - m.y0; // a mast
    const start = across ? m.y0 : m.x0, end = across ? m.y1 : m.x1;
    const inner = (across ? m.x1 - m.x0 : m.y1 - m.y0) - 2 * G, bay = inner + G;
    const low = (across ? m.x0 : m.y0) + G, high = low + inner;
    ctx.beginPath();
    if (across) { ctx.rect(m.x0, m.y0, G, m.y1 - m.y0); ctx.rect(m.x1 - G, m.y0, G, m.y1 - m.y0); }
    else { ctx.rect(m.x0, m.y0, m.x1 - m.x0, G); ctx.rect(m.x0, m.y1 - G, m.x1 - m.x0, G); }
    let n = Math.max(0, Math.floor((from - start) / bay));
    for (let at = start + n * bay; at + bay <= end + 1e-6 && at < to; at += bay, n++) {
      const a = n % 2 ? high : low, b = n % 2 ? low : high;
      if (across) diagonal(ctx, a, at, b, at + inner, 0, G);
      else diagonal(ctx, at, a, at + inner, b, G, 0);
    }
    ctx.fill();
  }

  /** Draw the mounts that are on screen; colours = { lattice, post, chain }. */
  function draw(ctx, mounts, view, colors) {
    const G = BR.GRID, x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm;
    for (let i = 0; mounts && i < mounts.length; i++) {
      const m = mounts[i];
      if (m.x1 < x0 || m.x0 > x1 || m.y1 < y0 || m.y0 > y1) continue;
      ctx.fillStyle = colors[m.kind];
      if (m.kind === 'lattice') { const mast = m.x1 - m.x0 < m.y1 - m.y0; lattice(ctx, m, mast ? y0 - 2 : x0 - 2, mast ? y1 : x1); }
      else if (m.kind === 'post') ctx.fillRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0);
      else for (let y = m.y0; y < m.y1 - 1e-6; y += 2 * G) { // chain: links, long and short in turn
        ctx.fillRect(m.x0, y, m.x1 - m.x0, G); ctx.fillRect(m.x0 + (m.x1 - m.x0) / 4, y + G, (m.x1 - m.x0) / 2, Math.min(G, m.y1 - y - G));
      }
    }
  }

  BR.mounts = { anchor, mounted, draw };
})(typeof window !== 'undefined' ? window : globalThis);

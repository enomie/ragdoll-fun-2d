/* Ragdoll Fun — mounts: the structure right behind the action (cranes, posts, chains) that holds the obstacles and takes rope anchors.
 * Nothing collides with it and ropes pass in front of it. A rope is anchored only on what is drawn of this layer: a drawn piece of a mount or a
 * house front (BR.mounts.anchor). Level data: `mounts` in levels.js, { x0, y0, x1, y1, kind } in world metres; the kind and the box give
 * the pieces (flat polygons), made once, for drawing and for anchoring. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const TOUCH = 0.03; // m, a click this close to a piece is still on it
  const out = { x: 0, y: 0 }, pushed = { x: 0, y: 0, nx: 0, ny: 0 };

  const rect = (x0, y0, x1, y1) => BR.polygon.make([x0, x1, x1, x0], [y0, y0, y1, y1]);

  /** A lattice along its longer side: two chords one step thick, diagonals between them, starting at the top or at the left
   *  (at the right with `flip`), and a closing bar at the other end. */
  function lattice(m) {
    const G = BR.GRID, mast = m.x1 - m.x0 < m.y1 - m.y0;
    const length = mast ? m.y1 - m.y0 : m.x1 - m.x0, inner = (mast ? m.x1 - m.x0 : m.y1 - m.y0) - 2 * G, bay = inner + G;
    // a point from its way along the lattice and its way across it
    const px = (along, across) => (mast ? m.x0 + across : m.flip ? m.x1 - along : m.x0 + along);
    const py = (along, across) => (mast ? m.y0 + along : m.y0 + across);
    const piece = (points) => BR.polygon.make(points.map((p) => px(p[0], p[1])), points.map((p) => py(p[0], p[1])));
    const pieces = [0, G + inner].map((c) => piece([[0, c], [length, c], [length, c + G], [0, c + G]]));
    for (let n = 0; n * bay + bay <= length + 1e-6; n++) {
      const at = n * bay, a = n % 2 ? G + inner : G, b = n % 2 ? G : G + inner;
      pieces.push(piece([[at, a], [at + G, a], [at + inner + G, b], [at + inner, b]]));
    }
    pieces.push(piece([[length - G, G], [length, G], [length, G + inner], [length - G, G + inner]]));
    return pieces;
  }

  function build(m) {
    const G = BR.GRID, { x0, y0, x1, y1 } = m;
    if (m.kind === 'lattice') return lattice(m);
    if (m.kind === 'peak') { // the A on top of a mast: two legs and a flat tip
      const mid = (x0 + x1) / 2;
      return [BR.polygon.make([x0, mid - G, mid, x0 + G], [y1, y0, y0, y1]), BR.polygon.make([x1 - G, mid, mid + G, x1], [y1, y0, y0, y1])];
    }
    if (m.kind === 'tie') { // a bar from corner to corner; `flip`: falling to the right
      const left = m.flip ? y0 : y1 - G, right = m.flip ? y1 - G : y0;
      return [BR.polygon.make([x0, x1, x1, x0], [left, right, right + G, left + G])];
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
  function anchor(level, floorY, x, y) {
    if (!mounted(level, floorY, x, y)) return null;
    out.x = x; out.y = y;
    return out;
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

  BR.mounts = { anchor, mounted, draw };
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — canvas drawing: scene, rope, ragdoll (outlined; scenery is flat fills). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL, I = BR.PHYS.I, R = BR.PHYS.RADIUS;

  function line(ctx, d, a, b, c) {
    ctx.beginPath(); ctx.moveTo(d.x[a], d.y[a]); ctx.lineTo(d.x[b], d.y[b]); ctx.lineTo(d.x[c], d.y[c]); ctx.stroke();
  }
  function limb(ctx, d, a, b, c, w, col, out) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = out; ctx.lineWidth = w + 2 * OUT; line(ctx, d, a, b, c);
    ctx.strokeStyle = col; ctx.lineWidth = w; line(ctx, d, a, b, c);
  }

  const SOLE_W = 0.07; // thickness of a shoe
  const HEM = 0.06;    // m, the leg ends this far above the ankle, so it does not show under the shoe
  const OUT = 0.035; // visible outline thickness, the same on every part of the ragdoll
  /** Thigh and shin of one leg, then its shoe: ankle, heel, ball and toe. */
  function leg(ctx, d, hip, knee, foot, col, out) {
    const ankle = foot[0], x = d.x, y = d.y, sx = x[knee] - x[ankle], sy = y[knee] - y[ankle], l = Math.hypot(sx, sy) || 1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x[hip], y[hip]); ctx.lineTo(x[knee], y[knee]); ctx.lineTo(x[ankle] + (sx / l) * HEM, y[ankle] + (sy / l) * HEM);
    ctx.strokeStyle = out; ctx.lineWidth = 0.17 + 2 * OUT; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 0.17; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x[ankle], y[ankle]);
    for (let e = 1; e < 4; e++) ctx.lineTo(x[foot[e]], y[foot[e]]);
    ctx.lineTo(x[foot[2]], y[foot[2]]); ctx.closePath();
    ctx.strokeStyle = out; ctx.fillStyle = out; ctx.lineWidth = SOLE_W + 2 * OUT; ctx.fill(); ctx.stroke(); // as far outside the particles as every other outline
  }

  const TORSO_W = 0.2; // pill width
  const DOT_R = 0.07;

  function disc(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
  function handDot(ctx, d, i, col, out) { disc(ctx, d.x[i], d.y[i], DOT_R + OUT, out); disc(ctx, d.x[i], d.y[i], DOT_R, col); }

  /** Cap over the upper head with the brim pointing forward (unit head: radius 1, x forward, y down).
   *  The crown never runs inside the head circle, so head and cap share one outline. */
  function capPath(ctx) {
    ctx.beginPath(); ctx.moveTo(-1.02, -0.38);
    ctx.bezierCurveTo(-1.08, -0.9, -0.66, -1.27, 0, -1.27);
    ctx.bezierCurveTo(0.56, -1.27, 0.86, -1.06, 1.0, -0.72);
    ctx.lineTo(1.6, -0.63);
    ctx.quadraticCurveTo(1.82, -0.59, 1.79, -0.48);
    ctx.quadraticCurveTo(1.76, -0.38, 1.6, -0.38);
    ctx.closePath();
  }

  /** A rope from the hold to (ex, ey); slack (distance shorter than its length L) hangs down in a curve, a pulling rope is straight. */
  const aimRope = { hold: 0, pre: 0 }; // stands in for a rope while aiming (no allocation per frame)

  function ropeLine(ctx, d, rope, ex, ey, elastic, anchored, L, bad) {
    const hold = rope.hold, hx = d.x[hold], hy = d.y[hold], dist = Math.hypot(ex - hx, ey - hy);
    const sag = L > dist + rope.pre ? 2 * Math.sqrt(0.375 * dist * (L - rope.pre - dist)) : 0; // parabola sag for the extra length, doubled for the control point
    ctx.strokeStyle = bad ? P.c1 : elastic ? P.c2 : P.c19; ctx.lineWidth = 0.06; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy);
    if (sag > 0.02) ctx.quadraticCurveTo((hx + ex) / 2, (hy + ey) / 2 + sag, ex, ey); else ctx.lineTo(ex, ey);
    for (let i = anchored ? rope.n - 2 : -1; i >= 0; i--) ctx.lineTo(rope.px[i], rope.py[i]); // the bent part: back through the pivots to the anchor
    ctx.stroke();
    if (anchored) { ctx.fillStyle = P.g7; ctx.beginPath(); ctx.arc(rope.px[0], rope.py[0], 0.1, 0, 6.2832); ctx.fill(); }
  }

  /** Fill the current path with a material, then lay its tint over it. */
  function fillMaterial(ctx, m) {
    ctx.globalAlpha = m.alpha; ctx.fillStyle = m.color; ctx.fill();
    if (m.tint) { ctx.globalAlpha = m.tintAlpha; ctx.fillStyle = m.tint; ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  /** A steel beam from the side: the web lies back between the two flanges, so it is shaded. */
  function web(ctx, s) {
    ctx.globalAlpha = 0.3; ctx.fillStyle = P.g10; ctx.fillRect(s.x0, s.y0 + BR.GRID, s.x1 - s.x0, s.y1 - s.y0 - 2 * BR.GRID);
    ctx.globalAlpha = 1;
  }

  /** The obstacles. Soft volumes are not drawn here: mud has a surface of its own (mud.js). */
  function drawShapes(ctx, shapes) {
    for (let k = 0; shapes && k < shapes.length; k++) {
      const s = shapes[k], m = BR.materials[s.mat];
      if (m.soft) continue;
      ctx.beginPath(); ctx.moveTo(s.x[0], s.y[0]);
      for (let i = 1; i < s.n; i++) ctx.lineTo(s.x[i], s.y[i]);
      ctx.closePath(); fillMaterial(ctx, m);
      if (s.beam) web(ctx, s);
    }
  }

  /** view = { w, h, ppm, left, right, floorY, floorMat, aim }; world metres -> pixels via ppm. */
  BR.drawScene = function (ctx, view, doll, ropes, shapes) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = P.g10; ctx.fillRect(0, 0, view.w, view.h); // outside the level
    ctx.setTransform(view.dpr * view.ppm, 0, 0, view.dpr * view.ppm, view.dpr * (view.w / 2 - view.camX * view.ppm), -view.dpr * view.camY * view.ppm);
    // scenery and ground (flat fills, no outline)
    BR.scenery.draw(ctx, view); // sky, clouds, stars, the distance, house fronts, walls and the ceiling plate
    BR.mounts.draw(ctx, view.mounts, view, BR.scenery.MOUNT); // cranes, posts and chains behind the obstacles
    BR.mounts.drawHangs(ctx, view.hangs, view, BR.scenery.MOUNT); // the swinging cables and loads
    ctx.beginPath(); ctx.rect(view.left, view.floorY, view.right - view.left, view.levelH - view.floorY);
    fillMaterial(ctx, BR.materials[view.floorMat]);
    drawShapes(ctx, shapes); // obstacles: flat fills by material
    // ropes: attached (anchor to hold) and the one being aimed (hold to pointer)
    for (let k = 0; k < ropes.length; k++) {
      const rope = ropes[k];
      if (rope.on) ropeLine(ctx, doll, rope, rope.ax, rope.ay, rope.elastic, true, rope.L, false);
    }
    if (view.aim.on) ropeLine(ctx, doll, (aimRope.hold = view.aim.hold, aimRope), view.aim.x, view.aim.y, view.aim.elastic, false, 0, view.aim.blocked);
    const cap = P.c17, suit = P.c12, suitB = P.c13, out = P.g10, dot = P.c4; // out = darkest palette grey: the black outline
    // back limbs, torso, front limbs, head
    leg(ctx, doll, I.HIPB, I.KNB, BR.PHYS.FEET[1], suitB, out);
    limb(ctx, doll, I.SHB, I.ELB, I.HNB, 0.11, suitB, out);
    handDot(ctx, doll, I.HNB, dot, out);
    // torso: a pill between the shoulder and hip midpoints, so a twisted body never folds into two triangles
    ctx.beginPath();
    ctx.moveTo((doll.x[I.SHA] + doll.x[I.SHB]) / 2, (doll.y[I.SHA] + doll.y[I.SHB]) / 2);
    ctx.lineTo((doll.x[I.HIPA] + doll.x[I.HIPB]) / 2, (doll.y[I.HIPA] + doll.y[I.HIPB]) / 2);
    ctx.lineCap = 'round'; ctx.strokeStyle = out; ctx.lineWidth = TORSO_W + 2 * OUT; ctx.stroke();
    ctx.strokeStyle = suit; ctx.lineWidth = TORSO_W; ctx.stroke();
    leg(ctx, doll, I.HIPA, I.KNA, BR.PHYS.FEET[0], suit, out);
    limb(ctx, doll, I.SHA, I.ELA, I.HNA, 0.11, suit, out);
    handDot(ctx, doll, I.HNA, dot, out);
    // head with cap: local frame with x = forward and y = down, in head radii (forward = neck direction turned towards the facing)
    const hx = doll.x[I.HEAD], hy = doll.y[I.HEAD], r = R[I.HEAD];
    let nx = hx - (doll.x[I.SHA] + doll.x[I.SHB]) / 2, ny = hy - (doll.y[I.SHA] + doll.y[I.SHB]) / 2;
    const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const fx = -ny * doll.face, fy = nx * doll.face;
    ctx.save();
    ctx.transform(fx * r, fy * r, -nx * r, -ny * r, hx, hy);
    disc(ctx, 0, 0, 1 + OUT / r, out);
    disc(ctx, 0, 0, 1, suit);
    capPath(ctx);
    ctx.lineJoin = 'round'; ctx.strokeStyle = out; ctx.lineWidth = 2 * OUT / r; ctx.stroke();
    ctx.fillStyle = cap; ctx.fill();
    ctx.restore();
  };
})(typeof window !== 'undefined' ? window : globalThis);

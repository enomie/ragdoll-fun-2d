/* Ragdoll Fun — canvas drawing: scene, rope, ragdoll (outlined; scenery is flat fills). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL, I = BR.PHYS.I, R = BR.PHYS.RADIUS;

  function line(ctx, d, a, b, c, w) {
    ctx.beginPath(); ctx.moveTo(d.x[a], d.y[a]); ctx.lineTo(d.x[b], d.y[b]); ctx.lineTo(d.x[c], d.y[c]); ctx.stroke();
  }
  function limb(ctx, d, a, b, c, w, col, out) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = out; ctx.lineWidth = w + 0.07; line(ctx, d, a, b, c);
    ctx.strokeStyle = col; ctx.lineWidth = w; line(ctx, d, a, b, c);
  }

  function handDot(ctx, d, i, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(d.x[i], d.y[i], 0.07, 0, 6.2832); ctx.fill(); }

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

  /** view = { w, h, ppm, left, right, floorY, aim }; world metres -> pixels via ppm. */
  BR.drawScene = function (ctx, view, doll, ropes, shapes) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = P.g10; ctx.fillRect(0, 0, view.w, view.h); // outside the level
    ctx.setTransform(view.dpr * view.ppm, 0, 0, view.dpr * view.ppm, view.dpr * (view.w / 2 - view.camX * view.ppm), 0);
    // level area, ground + ceiling anchor (flat fills, no outline)
    ctx.fillStyle = P.g9; ctx.fillRect(view.left, 0, view.right - view.left, view.h / view.ppm);
    ctx.fillStyle = P.c19; ctx.fillRect(view.left, view.floorY, view.right - view.left, view.h / view.ppm - view.floorY + 1);
    if (shapes) { // obstacles: flat fills
      ctx.fillStyle = P.g7;
      for (let k = 0; k < shapes.length; k++) {
        const s = shapes[k];
        ctx.beginPath(); ctx.moveTo(s.x[0], s.y[0]);
        for (let i = 1; i < s.n; i++) ctx.lineTo(s.x[i], s.y[i]);
        ctx.closePath(); ctx.fill();
      }
    }
    // ropes: attached (anchor to hold) and the one being aimed (hold to pointer)
    for (let k = 0; k < ropes.length; k++) {
      const rope = ropes[k];
      if (rope.on) ropeLine(ctx, doll, rope, rope.ax, rope.ay, rope.elastic, true, rope.L, false);
    }
    if (view.aim.on) ropeLine(ctx, doll, (aimRope.hold = view.aim.hold, aimRope), view.aim.x, view.aim.y, view.aim.elastic, false, 0, view.aim.blocked);
    const skin = P.c11, suit = P.c12, suitB = P.c13, out = P.g10, dot = P.c4; // out = darkest palette grey: the black outline
    // back limbs, torso, front limbs, head
    limb(ctx, doll, I.HIPB, I.KNB, I.FTB, 0.17, suitB, out);
    limb(ctx, doll, I.SHB, I.ELB, I.HNB, 0.11, suitB, out);
    handDot(ctx, doll, I.HNB, dot);
    handDot(ctx, doll, I.HNB, dot);
    ctx.fillStyle = suit; ctx.strokeStyle = out; ctx.lineWidth = 0.07; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(doll.x[I.SHA], doll.y[I.SHA]); ctx.lineTo(doll.x[I.SHB], doll.y[I.SHB]);
    ctx.lineTo(doll.x[I.HIPB], doll.y[I.HIPB]); ctx.lineTo(doll.x[I.HIPA], doll.y[I.HIPA]); ctx.closePath();
    ctx.stroke(); ctx.fill();
    limb(ctx, doll, I.HIPA, I.KNA, I.FTA, 0.17, suit, out);
    limb(ctx, doll, I.SHA, I.ELA, I.HNA, 0.11, suit, out);
    handDot(ctx, doll, I.HNA, dot);
    // head with nose tip: forward = neck direction turned 90 degrees towards the facing
    const hx = doll.x[I.HEAD], hy = doll.y[I.HEAD], r = R[I.HEAD];
    let nx = hx - (doll.x[I.SHA] + doll.x[I.SHB]) / 2, ny = hy - (doll.y[I.SHA] + doll.y[I.SHB]) / 2;
    const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const fx = -ny * doll.face, fy = nx * doll.face;
    ctx.fillStyle = skin; ctx.strokeStyle = out; ctx.lineWidth = 0.07; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + fx * r * 0.6, hy + fy * r * 0.6); ctx.lineTo(hx + fx * (r + 0.1), hy + fy * (r + 0.1)); ctx.stroke();
  };
})(typeof window !== 'undefined' ? window : globalThis);

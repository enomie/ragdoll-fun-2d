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

  /** view = { w, h, ppm, left, right, floorY, ax, ay }; world metres -> pixels via ppm. */
  BR.drawScene = function (ctx, view, doll, rope, boxes) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = P.g10; ctx.fillRect(0, 0, view.w, view.h); // outside the level
    ctx.setTransform(view.dpr * view.ppm, 0, 0, view.dpr * view.ppm, view.dpr * (view.w / 2 - view.camX * view.ppm), 0);
    // level area, ground + ceiling anchor (flat fills, no outline)
    ctx.fillStyle = P.g9; ctx.fillRect(view.left, 0, view.right - view.left, view.h / view.ppm);
    ctx.fillStyle = P.c19; ctx.fillRect(view.left, view.floorY, view.right - view.left, view.h / view.ppm - view.floorY + 1);
    ctx.fillStyle = P.g7; ctx.fillRect(view.ax - 0.5, view.ay - 0.2, 1, 0.2);
    if (boxes) { ctx.fillStyle = P.g7; for (let k = 0; k < boxes.length; k++) { const b = boxes[k]; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); } }
    // rope
    if (rope.on) {
      const hx = doll.x[rope.hold], hy = doll.y[rope.hold];
      ctx.strokeStyle = P.c4; ctx.lineWidth = 0.06; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(view.ax, view.ay); ctx.lineTo(hx, hy); ctx.stroke();
    }
    const skin = P.c20, suit = P.c12, suitB = P.c13, out = P.g10;
    // back limbs, torso, front limbs, head
    limb(ctx, doll, I.HIPB, I.KNB, I.FTB, 0.17, suitB, out);
    limb(ctx, doll, I.SHB, I.ELB, I.HNB, 0.11, suitB, out);
    ctx.fillStyle = suit; ctx.strokeStyle = out; ctx.lineWidth = 0.07; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(doll.x[I.SHA], doll.y[I.SHA]); ctx.lineTo(doll.x[I.SHB], doll.y[I.SHB]);
    ctx.lineTo(doll.x[I.HIPB], doll.y[I.HIPB]); ctx.lineTo(doll.x[I.HIPA], doll.y[I.HIPA]); ctx.closePath();
    ctx.stroke(); ctx.fill();
    limb(ctx, doll, I.HIPA, I.KNA, I.FTA, 0.17, suit, out);
    limb(ctx, doll, I.SHA, I.ELA, I.HNA, 0.11, suit, out);
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(doll.x[I.HEAD], doll.y[I.HEAD], R[I.HEAD], 0, 6.2832); ctx.stroke(); ctx.fill();
  };
})(typeof window !== 'undefined' ? window : globalThis);

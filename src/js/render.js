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
  // the toe as drawn: it bends against the sole only as far as a shoe does, wherever the physics has thrown its particle
  const FOOT = BR.PHYS.FOOT, TOE_LEN = Math.hypot(FOOT.toe[0] - FOOT.ball[0], FOOT.toe[1] - FOOT.ball[1]);
  const TOE_REST = Math.atan2(FOOT.ball[1] - FOOT.toe[1], FOOT.toe[0] - FOOT.ball[0]); // rad, positive = up
  const TOE_UNDER = -0.09, TOE_UP = 0.96; // rad against a flat foot (the toe's joint limit in physics.js)

  /** Thigh and shin of one leg, then its shoe: ankle, heel, ball and toe. */
  function leg(ctx, d, hip, knee, foot, col, out) {
    const ankle = foot[0], x = d.x, y = d.y, sx = x[knee] - x[ankle], sy = y[knee] - y[ankle], l = Math.hypot(sx, sy) || 1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x[hip], y[hip]); ctx.lineTo(x[knee], y[knee]); ctx.lineTo(x[ankle] + (sx / l) * HEM, y[ankle] + (sy / l) * HEM);
    ctx.strokeStyle = out; ctx.lineWidth = 0.17 + 2 * OUT; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 0.17; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x[ankle], y[ankle]);
    const heel = foot[1], ball = foot[2], toe = foot[3], f = d.face;
    const sole = Math.atan2(y[heel] - y[ball], (x[ball] - x[heel]) * f);
    let bend = Math.atan2(y[ball] - y[toe], (x[toe] - x[ball]) * f) - sole - TOE_REST;
    bend = Math.max(TOE_UNDER, Math.min(TOE_UP, Math.atan2(Math.sin(bend), Math.cos(bend))));
    const a = sole + TOE_REST + bend;
    ctx.lineTo(x[heel], y[heel]); ctx.lineTo(x[ball], y[ball]);
    ctx.lineTo(x[ball] + Math.cos(a) * TOE_LEN * f, y[ball] - Math.sin(a) * TOE_LEN);
    ctx.lineTo(x[ball], y[ball]); ctx.closePath();
    ctx.strokeStyle = out; ctx.fillStyle = out; ctx.lineWidth = SOLE_W + 2 * OUT; ctx.fill(); ctx.stroke(); // as far outside the particles as every other outline
  }

  const TORSO_W = 0.2; // pill width
  const DOT_R = 0.07;

  function disc(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
  function handDot(ctx, d, i, col, out) { disc(ctx, d.x[i], d.y[i], DOT_R + OUT, out); disc(ctx, d.x[i], d.y[i], DOT_R, col); }

  /** Hard hat: a high shell with a ridge on top and a narrow brim, a little longer in front (unit head: radius 1, x forward, y down).
   *  It never runs inside the head circle, so head and helmet share one outline. */
  function helmetPath(ctx) {
    ctx.beginPath(); ctx.moveTo(-1.28, -0.34);
    ctx.quadraticCurveTo(-1.3, -0.54, -1.12, -0.56); // back brim
    ctx.bezierCurveTo(-1.12, -1.08, -0.82, -1.37, -0.36, -1.45); // shell
    ctx.quadraticCurveTo(-0.32, -1.6, -0.16, -1.6); // ridge
    ctx.lineTo(0.22, -1.6);
    ctx.quadraticCurveTo(0.38, -1.6, 0.42, -1.45);
    ctx.bezierCurveTo(0.9, -1.36, 1.15, -1.04, 1.16, -0.6);
    ctx.lineTo(1.45, -0.56); // front brim
    ctx.quadraticCurveTo(1.62, -0.52, 1.6, -0.42);
    ctx.quadraticCurveTo(1.58, -0.33, 1.44, -0.34);
    ctx.closePath();
  }

  const ROPE_COLORS = [P.c1, P.c12]; // by hand: right (hand A) red, left (hand B) blue; the buttons match (style.css)
  const ROPE_W = 0.07, ELASTIC_W = 0.055; // m, line width of a normal and of an elastic rope
  const WAVE = 0.5, WAVE_AMP = 0.045; // m, wavelength and amplitude of a relaxed elastic rope
  const WAVE_STEP = 8; // points per wave
  const BLOCKED = [0.18, 0.14], SOLID = []; // dashes of an aim line that cannot be attached

  const aimRope = { hold: 0, pre: 0 }; // stands in for a rope while aiming (no allocation per frame)

  // The waves of an elastic rope run along its whole path, from the hand back to the anchor, so the path is walked piece by piece.
  const wave = { x: 0, y: 0, s: 0, total: 0, stretch: 1, amp: 0 };
  function waveTo(ctx, x, y) {
    const dx = x - wave.x, dy = y - wave.y, l = Math.hypot(dx, dy);
    if (l < 1e-6) return;
    const len = WAVE * wave.stretch, n = Math.ceil(l / len * WAVE_STEP), nx = -dy / l, ny = dx / l;
    for (let i = 1; i <= n; i++) {
      const t = i / n, s = wave.s + l * t;
      const ends = Math.max(0, Math.min(1, s / len * 2, (wave.total - s) / len * 2)); // the waves die out at hand and anchor
      const o = Math.sin((wave.total - s) / len * 6.2832) * wave.amp * ends; // counted from the anchor: taking rope in happens at the hand
      ctx.lineTo(wave.x + dx * t + nx * o, wave.y + dy * t + ny * o);
    }
    wave.x = x; wave.y = y; wave.s += l;
  }

  /** A rope from the hold to (ex, ey); slack (distance shorter than its length L) hangs down in a curve, a pulling rope is straight.
   *  A normal rope is a smooth line, an elastic one is waved: stretched, its waves get longer and flatter. */
  function ropeLine(ctx, d, rope, ex, ey, elastic, anchored, L, bad) {
    const hold = rope.hold, hx = d.x[hold], hy = d.y[hold], dist = Math.hypot(ex - hx, ey - hy), col = ROPE_COLORS[hold === I.HNA ? 0 : 1];
    const sag = L > dist + rope.pre ? 2 * Math.sqrt(0.375 * dist * (L - rope.pre - dist)) : 0; // parabola sag for the extra length, doubled for the control point
    const stretch = elastic && anchored ? Math.max(1, (dist + rope.pre) / L) : 1;
    ctx.strokeStyle = col; ctx.lineWidth = elastic ? ELASTIC_W : ROPE_W; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (bad) { ctx.strokeStyle = P.g7; ctx.setLineDash(BLOCKED); }
    ctx.beginPath(); ctx.moveTo(hx, hy);
    if (!elastic) {
      if (sag > 0.02) ctx.quadraticCurveTo((hx + ex) / 2, (hy + ey) / 2 + sag, ex, ey); else ctx.lineTo(ex, ey);
      for (let i = anchored ? rope.n - 2 : -1; i >= 0; i--) ctx.lineTo(rope.px[i], rope.py[i]); // the bent part: back through the pivots to the anchor
    } else {
      wave.x = hx; wave.y = hy; wave.s = 0; wave.stretch = stretch; wave.amp = WAVE_AMP * Math.max(0.3, 1 - 2 * (stretch - 1));
      wave.total = dist;
      for (let i = anchored ? rope.n - 2 : -1, x = ex, y = ey; i >= 0; x = rope.px[i], y = rope.py[i], i--) wave.total += Math.hypot(rope.px[i] - x, rope.py[i] - y);
      if (sag > 0.02) { // the curve of the slack part in short straight pieces
        const cx = (hx + ex) / 2, cy = (hy + ey) / 2 + sag;
        for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t; waveTo(ctx, u * u * hx + 2 * u * t * cx + t * t * ex, u * u * hy + 2 * u * t * cy + t * t * ey); }
      } else waveTo(ctx, ex, ey);
      for (let i = anchored ? rope.n - 2 : -1; i >= 0; i--) waveTo(ctx, rope.px[i], rope.py[i]);
    }
    ctx.stroke();
    if (bad) ctx.setLineDash(SOLID);
    if (anchored) disc(ctx, rope.px[0], rope.py[0], 0.1, col);
  }

  /** Fill the current path with a material, then lay its tint over it. */
  function fillMaterial(ctx, m) {
    ctx.globalAlpha = m.alpha; ctx.fillStyle = m.color; ctx.fill();
    if (m.tint) { ctx.globalAlpha = m.tintAlpha; ctx.fillStyle = m.tint; ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  /** The web of a steel beam, the part between the two flanges, is shaded. From the side it runs the whole length, end on it is narrower. */
  function web(ctx, s) {
    const inset = s.girder ? BR.GRID : 0;
    ctx.globalAlpha = 0.3; ctx.fillStyle = P.g10; ctx.fillRect(s.x0 + inset, s.y0 + BR.GRID, s.x1 - s.x0 - 2 * inset, s.y1 - s.y0 - 2 * BR.GRID);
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
      if (s.beam || s.girder) web(ctx, s);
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
    BR.craneControl.draw(ctx, view.hangs, view, BR.scenery.MOUNT); // controls and lamps of the control boxes
    BR.mounts.drawHangs(ctx, view.hangs, view, BR.scenery.MOUNT); // the swinging cables and loads
    const under = 1 / view.ppm; // the floor reaches one pixel up behind what stands on it, or the sky shows through the joint
    ctx.beginPath(); ctx.rect(view.left - BR.scenery.WALL, view.floorY - under, view.right - view.left + 2 * BR.scenery.WALL, Math.max(view.levelH, view.camY + view.h / view.ppm) - view.floorY + under); // under the walls too, down to the screen edge
    fillMaterial(ctx, BR.materials[view.floorMat]);
    drawShapes(ctx, shapes); // obstacles: flat fills by material
    BR.signs.draw(ctx, view.signs); // in front of what they stand on, behind the ropes and the ragdoll
    // ropes: attached (anchor to hold) and the one being aimed (hold to pointer)
    for (let k = 0; k < ropes.length; k++) {
      const rope = ropes[k];
      if (rope.on) ropeLine(ctx, doll, rope, rope.ax, rope.ay, rope.elastic, true, rope.L, false);
    }
    if (view.aim.on) ropeLine(ctx, doll, (aimRope.hold = view.aim.hold, aimRope), view.aim.x, view.aim.y, view.aim.elastic, false, 0, view.aim.blocked);
    const helmet = BR.materials.plastic.flat, suit = P.c12, suitB = P.c13, out = P.g10, dot = P.c4; // out = darkest palette grey: the black outline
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
    // head with helmet: local frame with x = forward and y = down, in head radii (forward = neck direction turned towards the facing)
    const hx = doll.x[I.HEAD], hy = doll.y[I.HEAD], r = R[I.HEAD];
    let nx = hx - (doll.x[I.SHA] + doll.x[I.SHB]) / 2, ny = hy - (doll.y[I.SHA] + doll.y[I.SHB]) / 2;
    const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const fx = -ny * doll.face, fy = nx * doll.face;
    ctx.save();
    ctx.transform(fx * r, fy * r, -nx * r, -ny * r, hx, hy);
    disc(ctx, 0, 0, 1 + OUT / r, out);
    disc(ctx, 0, 0, 1, suit);
    helmetPath(ctx);
    ctx.lineJoin = 'round'; ctx.strokeStyle = out; ctx.lineWidth = 2 * OUT / r; ctx.stroke();
    ctx.fillStyle = helmet; ctx.fill();
    ctx.restore();
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* Ragdoll Fun — loads: what a crane's cable can carry, one row per load with everything that is particular about it. The swinging,
 * colliding and hanging is the same for all (mounts.js). A new load: a row here, its colours in MOUNT (scenery.js), a crane with it
 * (levels.js). Drawn around the pivot in the hook's bowl, y down.
 * w: half its width; top, h: its upper and lower side below the pivot (m); mass in kg; mat: its material (materials.js).
 * deck: one can stand on it and hang from its edges. round: a ball or drum. points: its outline, where it is no rectangle.
 * ends: where the two legs of the sling are tucked into it, else at three quarters of its width. body: draws it under its sling;
 * whole: draws it together with what it hangs on. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const SLING = 0.06, TOP = -0.02, BEND = 0.09; // m: the sling's thickness, its highest point from the pivot, the radius it bends with over the hook

  function outline(ctx, points, color) {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath(); ctx.fill();
  }

  const ALL = {
    hook: { w: 0, top: 0, h: 0, mass: 0, mat: 'metal' }, // nothing but the hook
    crate: { w: 0.6, top: 0.6, h: 1.5, mass: 450, mat: 'wood', deck: true,
      body: function (ctx, colors, l) {
        ctx.fillStyle = colors.crate; ctx.fillRect(-l.w, l.top, 2 * l.w, l.h - l.top);
        ctx.fillStyle = colors.lath; ctx.fillRect(-l.w, l.top + 0.2, 2 * l.w, 0.08); ctx.fillRect(-l.w, l.h - 0.28, 2 * l.w, 0.08);
      } },
    pipes: { w: 0.96, top: 0.36, h: 1.54, mass: 750, mat: 'metal',
      // seen end on, three below and two in their gaps, in a sling that runs from the hook around the whole bundle
      whole: function (ctx, colors, l, loose) {
        const r = 0.3, y0 = l.top + r, y1 = y0 + r * Math.sqrt(3), R = r + SLING / 2, turns = Math.PI / 180;
        const apex = loose ? l.top - SLING : TOP - BEND / 2, leg = Math.atan2(apex - y0, r) - Math.acos(R / Math.hypot(r, apex - y0)); // the angle at which a leg leaves the upper left pipe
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
      } },
    beam: { w: 1.5, top: 0.75, h: 1, mass: 320, mat: 'metal', deck: true,
      body: function (ctx, colors, l) {
        ctx.fillStyle = colors.beam; ctx.fillRect(-l.w, l.top, 2 * l.w, 0.08); ctx.fillRect(-l.w, l.h - 0.08, 2 * l.w, 0.08);
        ctx.fillStyle = colors.web; ctx.fillRect(-l.w, l.top + 0.08, 2 * l.w, l.h - l.top - 0.16);
      } },
    bucket: { w: 0.45, top: 0.5, h: 1.3, mass: 1100, mat: 'metal', // for concrete
      body: function (ctx, colors, l) {
        ctx.fillStyle = colors.bucket; ctx.beginPath();
        ctx.moveTo(-l.w, l.top); ctx.lineTo(l.w, l.top); ctx.lineTo(l.w * 0.4, l.h); ctx.lineTo(-l.w * 0.4, l.h); ctx.closePath(); ctx.fill();
      } },
    toilet: { w: 0.625, top: 0.625, h: 2.875, mass: 150, mat: 'plastic', deck: true,
      // a portable toilet: roof, door with its vent slots and handle, a skid below
      body: function (ctx, colors, l) {
        const t = l.top, b = l.h;
        ctx.fillStyle = colors.toilet; ctx.fillRect(-l.w, t, 2 * l.w, b - t);
        ctx.fillStyle = colors.roof; ctx.fillRect(-l.w, t, 2 * l.w, 0.25); ctx.fillRect(-l.w, b - 0.125, 2 * l.w, 0.125);
        ctx.fillStyle = colors.door; ctx.fillRect(-0.375, t + 0.375, 0.75, b - t - 0.5);
        ctx.fillStyle = colors.roof; ctx.fillRect(-0.25, t + 0.5, 0.5, 0.0625); ctx.fillRect(-0.25, t + 0.625, 0.5, 0.0625);
        ctx.fillRect(0.125, t + 1.25, 0.125, 0.25);
      } },
    container: { w: 1.75, top: 0.875, h: 2.875, mass: 1800, mat: 'metal', deck: true,
      // a site container: a frame, ribbed walls and a window
      body: function (ctx, colors, l) {
        ctx.fillStyle = colors.container; ctx.fillRect(-l.w, l.top, 2 * l.w, l.h - l.top);
        ctx.fillStyle = colors.rib; ctx.fillRect(-l.w, l.top, 2 * l.w, 0.125); ctx.fillRect(-l.w, l.h - 0.125, 2 * l.w, 0.125);
        for (let u = -l.w; u < l.w; u += 0.375) ctx.fillRect(u, l.top + 0.125, 0.125, l.h - l.top - 0.25);
        ctx.fillStyle = colors.window; ctx.fillRect(-0.5, l.top + 0.5, 1, 0.75);
      } },
    pallet: { w: 0.75, top: 0.625, h: 1.625, mass: 600, mat: 'wood', deck: true,
      // blocks of concrete on a wooden pallet
      body: function (ctx, colors, l) {
        ctx.fillStyle = colors.brick;
        for (let row = 0; row < 3; row++) for (let n = 0; n < 3; n++) ctx.fillRect(-l.w + n * 0.5 + 0.02, l.top + row * 0.25 + 0.02, 0.46, 0.21);
        ctx.fillStyle = colors.crate; ctx.fillRect(-l.w, l.h - 0.25, 2 * l.w, 0.0625); ctx.fillRect(-l.w, l.h - 0.0625, 2 * l.w, 0.0625);
        for (let u = -l.w; u < l.w; u += 0.6875) ctx.fillRect(u, l.h - 0.1875, 0.125, 0.125);
      } },
    platform: { w: 1.25, top: 1.75, h: 2, mass: 260, mat: 'metal', deck: true, ends: [[-1.1875, 1.8125], [1.1875, 1.8125]],
      // a working platform: its floor to stand on, the railing behind whoever does
      body: function (ctx, colors, l) {
        ctx.fillStyle = colors.rail;
        for (let n = 0; n < 5; n++) ctx.fillRect(-l.w + (n * (2 * l.w - 0.125)) / 4, l.top - 1, 0.125, 1);
        ctx.fillRect(-l.w, l.top - 1.0625, 2 * l.w, 0.125); ctx.fillRect(-l.w, l.top - 0.5625, 2 * l.w, 0.0625);
        ctx.fillStyle = colors.deck; ctx.fillRect(-l.w, l.top, 2 * l.w, l.h - l.top);
      } },
    ball: { w: 0.625, top: 0.5, h: 1.75, mass: 2200, mat: 'metal', round: true,
      // a wrecking ball on one chain from the hook's bowl, no sling
      whole: function (ctx, colors, l, loose) {
        ctx.fillStyle = colors.ball; ctx.beginPath(); ctx.arc(0, l.top + l.w, l.w, 0, 2 * Math.PI); ctx.fill();
        ctx.strokeStyle = colors.sling; ctx.lineWidth = SLING; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, l.top);
        if (loose) ctx.quadraticCurveTo(l.w * 0.7, l.top - SLING, l.w * 0.95, l.top + l.w * 0.55); // the chain lies over the ball
        else ctx.lineTo(0, TOP);
        ctx.stroke(); ctx.lineCap = 'butt';
      } },
    drum: { w: 0.875, top: 0.375, h: 2.125, mass: 500, mat: 'wood', deck: true, round: true, ends: [[-0.375, 0.5], [0.375, 0.5]],
      points: [[-0.375, 0.375], [0.375, 0.375], [0.875, 0.875], [0.875, 1.625], [0.375, 2.125], [-0.375, 2.125], [-0.875, 1.625], [-0.875, 0.875]],
      // a cable drum from the side
      body: function (ctx, colors, l) {
        outline(ctx, l.points, colors.crate);
        const mid = (l.top + l.h) / 2;
        ctx.fillStyle = colors.lath; ctx.beginPath(); ctx.arc(0, mid, 0.5, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = colors.sling; ctx.beginPath(); ctx.arc(0, mid, 0.125, 0, 2 * Math.PI); ctx.fill();
      } },
    slab: { w: 1, top: 0.75, h: 2.875, mass: 800, mat: 'concrete', deck: true, ends: [[-0.75, 1], [0.75, 2.3125]],
      points: [[-1, 0.75], [1, 2.5], [1, 2.875], [-1, 1.125]],
      // a concrete slab, hung askew
      body: function (ctx, colors, l) { outline(ctx, l.points, colors.brick); } },
  };

  /** Draw a load with what it hangs on, the pivot at (0, 0). `loose`: it is off the hook, its sling lies slack on it. */
  function draw(ctx, kind, colors, loose) {
    const l = ALL[kind];
    if (l.whole) { l.whole(ctx, colors, l, loose); return; }
    if (!l.body) return;
    // the sling: one rope from the load up through the hook's bowl and down again
    const ends = l.ends || [[-l.w * 0.75, l.top + 0.06], [l.w * 0.75, l.top + 0.06]], a = ends[0], b = ends[1];
    ctx.strokeStyle = colors.sling; ctx.lineWidth = SLING; ctx.lineCap = 'round';
    if (loose) { // over the load: a loop fallen to one side
      l.body(ctx, colors, l);
      ctx.strokeStyle = colors.sling; ctx.lineWidth = SLING;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(a[0] / 2, l.top - 2 * SLING, l.w * 0.2, l.top - SLING / 2);
      ctx.quadraticCurveTo(b[0] * 0.8, l.top - 3 * SLING, b[0], b[1]); ctx.stroke(); ctx.lineCap = 'butt';
      return;
    }
    const w = (b[0] - a[0]) / 2, apex = TOP - BEND * (Math.hypot(w, (a[1] + b[1]) / 2) / w - 1); // where the two straight legs would meet, so that the round stays in the bowl
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.arcTo(0, apex, b[0], b[1], BEND); ctx.lineTo(b[0], b[1]);
    ctx.stroke(); ctx.lineCap = 'butt';
    l.body(ctx, colors, l);
  }

  BR.loads = { ALL, draw };
})(typeof window !== 'undefined' ? window : globalThis);

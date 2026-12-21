/* Ragdoll Fun — what is behind the action: the sky by height (horizon, blue sky, clouds, space with stars), house fronts, and the walls and
 * ceiling plate that close the level. Drawn only, in world metres; nothing here collides. Heights are metres above the ground.
 * Clouds and stars come from a seeded generator and are made once. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL;

  const WALL = 1.5; // m, how wide the walls outside the level are drawn (the camera can see them)

  /** A mix of two palette colours, t = share of the second. */
  function mix(a, b, t) {
    const u = parseInt(a.slice(1), 16), v = parseInt(b.slice(1), 16);
    const part = (shift) => Math.round(((u >> shift) & 255) * (1 - t) + ((v >> shift) & 255) * t);
    return '#' + ((1 << 24) | (part(16) << 16) | (part(8) << 8) | part(0)).toString(16).slice(1);
  }

  // the sky: [height above the ground, colour]
  const SKY = [
    [0, mix(P.g1, P.c11, 0.25)],  // pale horizon
    [14, mix(P.g1, P.c11, 0.55)],
    [32, P.c11],                  // blue sky
    [44, P.c12],
    [52, P.c13],                  // the edge of space
    [60, mix(P.c13, P.g10, 0.7)],
    [70, P.g10],
  ];
  const CLOUD_LOW = 33, CLOUD_HIGH = 46, STAR_LOW = 46, STAR_FULL = 58;

  function random(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

  let made = null; // { key, sky, clouds, stars }
  function make(ctx, view) {
    const key = view.levelW + ':' + view.levelH;
    if (made && made.key === key) return made;
    const ground = view.floorY, width = view.right - view.left, rnd = random(7);
    const sky = ctx.createLinearGradient(0, ground, 0, ground - SKY[SKY.length - 1][0]);
    for (let i = 0; i < SKY.length; i++) sky.addColorStop(SKY[i][0] / SKY[SKY.length - 1][0], SKY[i][1]);
    const clouds = [], stars = [];
    for (let x = view.left; x < view.right; x += 5 + rnd() * 7) clouds.push({ x, y: ground - (CLOUD_LOW + rnd() * (CLOUD_HIGH - CLOUD_LOW)), r: 0.9 + rnd() * 1.3 });
    const count = Math.round(width * 4);
    for (let i = 0; i < count; i++) {
      const height = STAR_LOW + rnd() * (ground - view.ceiling - STAR_LOW);
      stars.push({ x: view.left + rnd() * width, y: ground - height, s: 0.04 + rnd() * rnd() * 0.12, a: Math.min(1, 0.2 + (height - STAR_LOW) / (STAR_FULL - STAR_LOW)) });
    }
    made = { key, sky, clouds, stars };
    return made;
  }

  function cloud(ctx, c) {
    const r = c.r;
    ctx.beginPath();
    ctx.moveTo(c.x - 2 * r, c.y);
    ctx.arc(c.x - 1.3 * r, c.y, 0.7 * r, Math.PI, 1.6 * Math.PI);
    ctx.arc(c.x, c.y - 0.35 * r, r, 1.1 * Math.PI, 1.9 * Math.PI);
    ctx.arc(c.x + 1.3 * r, c.y, 0.7 * r, 1.4 * Math.PI, 2 * Math.PI);
    ctx.closePath(); ctx.fill();
  }

  const WIN_W = 1, WIN_H = 1.5, WIN_EVERY = 2; // m, on the grid

  function facade(ctx, f, ground, front, pane) {
    const top = ground - f.storeys * BR.STOREY, width = f.x1 - f.x0;
    ctx.fillStyle = front; ctx.fillRect(f.x0, top, width, ground - top);
    const columns = Math.floor(width / WIN_EVERY), margin = (width - columns * WIN_EVERY + WIN_EVERY - WIN_W) / 2;
    ctx.fillStyle = pane;
    for (let k = 0; k < f.storeys; k++) for (let c = 0; c < columns; c++) ctx.fillRect(f.x0 + margin + c * WIN_EVERY, ground - (k + 1) * BR.STOREY + 0.75, WIN_W, WIN_H);
  }

  const FRONT = mix(P.g3, P.c19, 0.3), PANE = mix(P.c13, P.g4, 0.35), PAD_EVERY = 2, PAD_W = 1.5;

  /** view = { left, right, levelH, floorY, ceiling, camX, camY, w, h, ppm, facades }; the world transform is set. */
  function draw(ctx, view) {
    const m = make(ctx, view), ground = view.floorY;
    const x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm; // what is visible
    ctx.fillStyle = m.sky; ctx.fillRect(view.left, 0, view.right - view.left, view.levelH);
    ctx.fillStyle = P.g1;
    for (let i = 0; i < m.stars.length; i++) {
      const s = m.stars[i];
      if (s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
      ctx.globalAlpha = s.a; ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < m.clouds.length; i++) { const c = m.clouds[i]; if (c.x + 3 * c.r > x0 && c.x - 3 * c.r < x1 && c.y + 2 * c.r > y0 && c.y - 2 * c.r < y1) cloud(ctx, c); }
    ctx.globalAlpha = 1;
    for (let i = 0; view.facades && i < view.facades.length; i++) facade(ctx, view.facades[i], ground, FRONT, PANE);
    // walls left and right, the plate on top with a pad every few metres: it throws one back
    ctx.fillStyle = P.g8;
    ctx.fillRect(view.left - WALL, 0, WALL, view.levelH); ctx.fillRect(view.right, 0, WALL, view.levelH);
    ctx.fillRect(view.left - WALL, 0, view.right - view.left + 2 * WALL, view.ceiling - BR.GRID);
    ctx.fillStyle = P.c4;
    for (let x = view.left; x < view.right; x += PAD_EVERY) if (x + PAD_W > x0 && x < x1) ctx.fillRect(x + (PAD_EVERY - PAD_W) / 2, view.ceiling - BR.GRID, PAD_W, BR.GRID);
  }

  BR.scenery = { draw, WALL };
})(typeof window !== 'undefined' ? window : globalThis);

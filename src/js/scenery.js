/* Ragdoll Fun — what is behind the action: the sky by height (horizon, blue sky, clouds, space with stars), three distance layers that move
 * slower than the camera (LAYERS), house fronts, and the walls and ceiling plate that close the level. Drawn only, in world metres; nothing here collides. Heights are metres above the ground.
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

  const HORIZON = mix(P.g1, P.c11, 0.35);
  // the distance, farthest first. fx, fy: share of the camera's way the layer moves on screen (1 = like the level); step: its own grid in m
  const LAYERS = [
    { fx: 0.15, fy: 0.5, step: 1, color: mix(HORIZON, P.c13, 0.12), make: skyline },
    { fx: 0.35, fy: 0.65, step: 0.5, color: mix(HORIZON, P.c13, 0.24), make: blocks },
    { fx: 0.6, fy: 0.8, step: 0.25, color: mix(HORIZON, P.g8, 0.38), make: site },
  ];
  // Items of a layer: [x, width, bottom, top] (heights above the ground), or a cooling tower { x, w, top }. u(a, b): a .. b on the layer's grid.
  function skyline(items, x, u) { // low town and cooling towers
    for (let n = 0; x < items.end; n++) {
      if (n % 9 === 4) { const w = u(8, 11); items.push({ x, w, top: u(7, 9) }); x += w + u(1, 3); continue; }
      const w = u(2, 6); items.push([x, w, 0, u(1, 4)]); x += w;
    }
  }
  function blocks(items, x, u) { // house blocks with roof boxes
    while (x < items.end) {
      const w = u(3, 7), h = u(2, 6.5);
      items.push([x, w, 0, h]);
      if (w > 4) items.push([x + u(0.5, 1.5), u(1, 2), h, h + u(0.5, 1)]);
      x += w + u(0, 2);
    }
  }
  function site(items, x, u) { // unfinished storeys (columns and slabs) and cranes
    for (let n = 0; x < items.end; n++) {
      if (n % 3 === 2) { // a crane
        const h = u(9, 15), reach = u(6, 12);
        items.push([x + 2, 0.5, 0, h + 1], [x, reach, h, h + 0.5], [x + reach - 0.75, 0.25, h - u(2, 4), h]);
        x += reach + u(2, 6); continue;
      }
      const bays = Math.round(u(2, 4)), storeys = Math.round(u(1, 3));
      for (let k = 1; k <= storeys; k++) items.push([x, bays * 2 + 0.25, k * 2.5 - 0.25, k * 2.5]);
      for (let c = 0; c <= bays; c++) items.push([x + c * 2, 0.25, 0, storeys * 2.5 + (c % 2) * 0.75]);
      x += bays * 2 + u(3, 9);
    }
  }
  function layers(levelW) {
    const rnd = random(11);
    return LAYERS.map((l) => {
      const items = [], reach = (levelW / 2) * l.fx + 60;
      items.end = reach;
      l.make(items, -reach, (a, b) => Math.round((a + rnd() * (b - a)) / l.step) * l.step);
      return items;
    });
  }

  /** The distance layers: each is shifted by the part of the camera's way it does not move, and reaches down to the floor. */
  function distance(ctx, view, made, x0, x1) {
    const floor = view.floorY, rest = floor - 0.7 * (view.h / view.ppm); // camera height when one stands on the floor
    for (let n = 0; n < LAYERS.length; n++) {
      const l = LAYERS[n], items = made.layers[n], dx = view.camX * (1 - l.fx), base = floor + (view.camY - rest) * (1 - l.fy);
      ctx.fillStyle = l.color;
      for (let i = 0; i < items.length; i++) {
        const it = items[i], tower = !it.length, x = (tower ? it.x : it[0]) + dx, w = tower ? it.w : it[1];
        if (x > x1 || x + w < x0) continue;
        const top = base - (tower ? it.top : it[3]), bottom = tower || it[2] === 0 ? floor : base - it[2];
        if (bottom <= top) continue;
        if (!tower) { ctx.fillRect(x, top, w, bottom - top); continue; }
        ctx.beginPath(); ctx.moveTo(x, floor); ctx.lineTo(x, base);
        ctx.quadraticCurveTo(x + 0.3 * w, base - 0.6 * it.top, x + 0.2 * w, top);
        ctx.lineTo(x + 0.8 * w, top);
        ctx.quadraticCurveTo(x + 0.7 * w, base - 0.6 * it.top, x + w, base);
        ctx.lineTo(x + w, floor); ctx.closePath(); ctx.fill();
      }
    }
  }

  let made = null; // { key, sky, clouds, stars, layers }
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
    made = { key, sky, clouds, stars, layers: layers(view.levelW) };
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
    distance(ctx, view, m, x0, x1);
    for (let i = 0; view.facades && i < view.facades.length; i++) facade(ctx, view.facades[i], ground, FRONT, PANE);
    // walls left and right, the plate on top with a pad every few metres: it throws one back
    ctx.fillStyle = P.g8;
    ctx.fillRect(view.left - WALL, 0, WALL, view.levelH); ctx.fillRect(view.right, 0, WALL, view.levelH);
    ctx.fillRect(view.left - WALL, 0, view.right - view.left + 2 * WALL, view.ceiling - BR.GRID);
    ctx.fillStyle = P.c4;
    for (let x = view.left; x < view.right; x += PAD_EVERY) if (x + PAD_W > x0 && x < x1) ctx.fillRect(x + (PAD_EVERY - PAD_W) / 2, view.ceiling - BR.GRID, PAD_W, BR.GRID);
  }

  const STEEL = mix(P.c3, P.g6, 0.3);
  const MOUNT = { lattice: STEEL, head: STEEL, peak: STEEL, cab: STEEL, tie: P.g7, foot: P.g6, post: mix(P.c3, P.g7, 0.45), chain: P.g7, ring: P.g7, weight: P.g6, window: mix(P.g1, P.c11, 0.5), hook: STEEL, sling: P.g9, crate: mix(P.c8, P.g5, 0.2), lath: mix(P.c8, P.g8, 0.4), pipes: mix(P.c9, P.g5, 0.2), bore: mix(P.c9, P.g8, 0.55), beam: mix(P.c16, P.g5, 0.25), bucket: mix(P.c15, P.g5, 0.3) }; // none in a rope's colour

  BR.scenery = { draw, WALL, MOUNT };
})(typeof window !== 'undefined' ? window : globalThis);

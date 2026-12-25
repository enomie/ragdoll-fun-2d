/* Ragdoll Fun — what is behind the action: the sky by height (horizon, blue sky, clouds, space with stars), the distance layers (landscape, industry, house blocks,
 * unfinished storeys) that move slower than the camera (LAYERS), house fronts, and the walls and ceiling plate that close the level. Drawn only, in world metres; nothing here collides. Heights are metres above the ground.
 * Clouds and stars come from a seeded generator and are made once. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL;

  const WALL = 1.5; // m, how wide the walls outside the level are drawn (the camera can see them)

  const mix = BR.mix;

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
    { fx: 0.07, fy: 0.4, step: 0.5, color: mix(HORIZON, P.c13, 0.07), make: landscape },
    { fx: 0.18, fy: 0.5, step: 0.5, color: mix(HORIZON, P.c13, 0.15), make: industry },
    { fx: 0.35, fy: 0.65, step: 0.5, color: mix(HORIZON, P.c13, 0.26), make: blocks },
    { fx: 0.6, fy: 0.8, step: 0.25, color: mix(HORIZON, P.c13, 0.38), make: site },
  ];
  const HILLS = mix(HORIZON, P.c13, 0.11); // the nearer ridge of the landscape

  // Items of a layer, heights above the ground: a box [x, width, bottom, top]; a shape { x, w, p: [dx, height, ...] } (height 0 reaches down
  // to the floor); round puffs { x, w, c: [dx, height, radius, ...] }. A shape may bring its own color. u(a, b): a .. b on the layer's grid.
  /** A sine-like line across the whole layer: crest and trough by turns, `every` m apart, with half a cosine wave between them. */
  function ridge(x, end, every, low, high) {
    const p = [0, 0];
    let dx = 0, from = low();
    for (let n = 1; x + dx < end; n++, dx += every) {
      const to = n % 2 ? high() : low();
      for (let k = 0; k < every; k += 0.5) p.push(dx + k, from + (to - from) * (1 - Math.cos((Math.PI * k) / every)) / 2);
      from = to;
    }
    p.push(dx, from, dx, 0);
    return { x, w: dx, p };
  }
  function landscape(items, x, u) { // rolling mountains, in front of them hills
    items.push(ridge(x, items.end, 8, () => u(2, 4), () => u(5, 8.5)));
    const hills = ridge(x, items.end, 5, () => u(1, 2), () => u(2.5, 4));
    hills.color = HILLS; items.push(hills);
  }

  // the motifs of the industry layer: each adds its items from x on and returns its width
  function town(items, x, u) { // low houses, wall to wall, some with a gable or an aerial
    let w = 0;
    for (let n = Math.round(u(2, 4)); n > 0; n--) {
      const b = u(2, 4), h = u(1.5, 4), roof = u(0, 1);
      items.push({ x: x + w, w: b, p: roof < 0.4 ? [0, 0, 0, h, b / 2, h + 1, b, h, b, 0] : [0, 0, 0, h, b, h, b, 0] });
      if (roof > 0.8) items.push([x + w + b / 2, 0.15, h, h + 2]);
      w += b;
    }
    return w;
  }
  function factory(items, x, u) { // a hall with a saw-tooth roof and smoking chimneys
    const teeth = Math.round(u(3, 5)), w = teeth * 2, p = [0, 0];
    for (let i = 0; i < teeth; i++) p.push(i * 2, 3, i * 2 + 2, 4.5);
    p.push(w, 0);
    items.push({ x, w, p });
    let at = w;
    for (let n = Math.round(u(1, 3)); n > 0; n--, at += 2) {
      const h = u(7.5, 10);
      items.push({ x: x + at, w: 1.5, p: [0, 0, 0.3, h, 1.2, h, 1.5, 0] });
      items.push([x + at + 0.15, 1.2, h - 0.75, h - 0.25]); // the collar
      const c = [];
      for (let k = 0; k < 4; k++) c.push(1 + k * k * 0.3 + k * 0.4, h + 0.8 + k * 0.7, 0.45 + k * 0.22);
      items.push({ x: x + at, w: 7, c });
    }
    return at;
  }
  function gasholder(items, x, u) { // a drum with a flat dome
    const w = u(5, 7), h = u(4.5, 6);
    items.push({ x, w, p: [0, 0, 0, h, 0.15 * w, h + 0.7, 0.35 * w, h + 1.1, 0.65 * w, h + 1.1, 0.85 * w, h + 0.7, w, h, w, 0] });
    return w;
  }
  function waterTower(items, x, u) { // a tank on spread legs
    const h = u(5.5, 7.5);
    items.push({ x, w: 1, p: [0, 0, 0.75, h, 1, h, 0.25, 0] }, { x: x + 2, w: 1, p: [0.75, 0, 0, h, 0.25, h, 1, 0] });
    items.push([x + 1.4, 0.2, 0, h], { x, w: 3, p: [0.25, h, 0.25, h + 2, 1.5, h + 2.75, 2.75, h + 2, 2.75, h] });
    return 3;
  }
  function silos(items, x, u) { // a row of round-topped silos
    const n = Math.round(u(2, 4)), h = u(5, 7);
    for (let i = 0; i < n; i++) items.push({ x: x + i * 1.5, w: 1.5, p: [0, 0, 0, h, 0.35, h + 0.5, 1.15, h + 0.5, 1.5, h - 0.1, 1.5, 0] });
    return n * 1.5;
  }
  function farCrane(items, x, u) { // tiny and pale, so it does not pass for one to hang on
    const h = u(7, 10);
    items.push([x + 2, 0.25, 0, h + 1], [x, 8, h, h + 0.2], [x, 1, h - 0.5, h], [x + 6.5, 0.1, h - 2, h], [x + 6.3, 0.5, h - 2.4, h - 2]);
    return 4;
  }
  const MOTIFS = [factory, town, waterTower, town, gasholder, farCrane, town, silos, factory, town];
  function industry(items, x, u) { // no gap wider than none: narrow slits of sky between shapes look like mistakes
    // count the motifs so that the first one stands where one looks at the start, at the left end of the level
    const start = -items.half * LAYERS[1].fx;
    let n = 0;
    while (x < start - 8) x += town(items, x, u);
    for (; x < items.end; n++) x += MOTIFS[n % MOTIFS.length](items, x, u);
  }
  function blocks(items, x, u) { // house blocks with roof boxes, wall to wall or well apart
    while (x < items.end) {
      const w = u(3, 6), h = u(1.5, 4);
      items.push([x, w, 0, h]);
      if (w > 4) items.push([x + u(0.5, 1.5), u(1, 2), h, h + u(0.5, 1)]);
      x += w + (u(0, 1) < 0.4 ? 0 : u(3, 7));
    }
  }
  function site(items, x, u) { // unfinished storeys (columns and slabs); no cranes, they would pass for the ones one can hang on
    while (x < items.end) {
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
      items.end = reach; items.half = levelW / 2;
      l.make(items, -reach, (a, b) => Math.round((a + rnd() * (b - a)) / l.step) * l.step);
      return items;
    });
  }

  /** The distance layers: each is shifted by the part of the camera's way it does not move, and reaches down to the floor. */
  function distance(ctx, view, made, x0, x1) {
    const floor = view.floorY, rest = floor - 0.7 * (view.h / view.ppm); // camera height when one stands on the floor
    for (let n = 0; n < LAYERS.length; n++) {
      const l = LAYERS[n], items = made.layers[n], dx = view.camX * (1 - l.fx), base = floor + (view.camY - rest) * (1 - l.fy);
      for (let i = 0; i < items.length; i++) {
        const it = items[i], box = it.length > 0, x = (box ? it[0] : it.x) + dx, w = box ? it[1] : it.w;
        if (x > x1 || x + w < x0) continue;
        ctx.fillStyle = it.color || l.color;
        if (box) {
          const top = base - it[3], bottom = it[2] === 0 ? floor : base - it[2];
          if (bottom > top) ctx.fillRect(x, top, w, bottom - top);
          continue;
        }
        ctx.beginPath();
        const p = it.p || it.c;
        if (it.c) for (let k = 0; k < p.length; k += 3) { ctx.moveTo(x + p[k] + p[k + 2], base - p[k + 1]); ctx.arc(x + p[k], base - p[k + 1], p[k + 2], 0, 2 * Math.PI); }
        else for (let k = 0; k < p.length; k += 2) { const y = p[k + 1] === 0 ? floor : base - p[k + 1]; if (k) ctx.lineTo(x + p[k], y); else ctx.moveTo(x + p[k], y); }
        ctx.fill();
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

  // what stands behind the action is its material, a little paler than what one can touch (BEHIND)
  const BEHIND = 0.2, M = BR.materials;
  const metal = mix(M.metal.flat, P.g3, BEHIND), darkMetal = mix(M.metal.flat, P.g10, 0.3), concrete = mix(M.concrete.flat, P.g3, BEHIND);
  // the exception: the steel of the cranes keeps its crane yellow, it is behind the action anyway
  const crane = mix(P.c3, P.g6, 0.3);
  // loads hang in front of the mounts and can be touched: the material as it is. sling and bore: a darker shade of the same
  const MOUNT = {
    lattice: crane, head: crane, peak: crane, cab: crane, post: metal, chain: metal, tie: darkMetal, ring: darkMetal,
    foot: mix(crane, M.concrete.flat, 0.5), weight: concrete, window: mix(P.c11, M.glass.flat, M.glass.alpha),
    // the control box stands out against the mast (crane-control.js draws what is on it)
    console: P.c4, panel: darkMetal, knob: P.g3, stop: P.c1, lampOff: P.c1, ready: P.c7, lampOn: P.c3,
    hook: crane, sling: darkMetal, crate: M.wood.flat, lath: mix(M.wood.flat, P.g10, 0.3),
    pipes: M.metal.flat, bore: darkMetal, beam: M.metal.flat, web: mix(M.metal.flat, P.g10, 0.3), bucket: M.metal.flat,
    container: M.metal.flat, rib: mix(M.metal.flat, P.g10, 0.3), brick: M.concrete.flat, rail: darkMetal, deck: M.metal.flat, ball: darkMetal,
    toilet: M.plastic.flat, door: mix(M.plastic.flat, P.g10, 0.15), roof: mix(M.plastic.flat, P.g10, 0.35),
  };

  BR.scenery = { draw, WALL, MOUNT };
})(typeof window !== 'undefined' ? window : globalThis);

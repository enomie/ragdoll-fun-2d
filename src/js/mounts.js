/* Ragdoll Fun — mounts: the structure right behind the action (cranes, posts, chains) that holds the obstacles and takes rope anchors.
 * Of it only the weights of the cranes collide, with the body (BR.mounts.weights); ropes pass in front of everything. A rope is anchored only on what is drawn of this layer: a drawn piece of a mount or a
 * house front (BR.mounts.anchor). Level data: `mounts` in levels.js, { x0, y0, x1, y1, kind } in world metres; the kind and the box give
 * the pieces (flat polygons), made once, for drawing and for anchoring. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const LOADS = BR.loads.ALL; // loads.js
  const TOUCH = 0.03; // m, a click this close to a piece is still on it
  const out = { x: 0, y: 0, hang: null, u: 0, v: 0, onLoad: false }, pushed = { x: 0, y: 0, nx: 0, ny: 0 };

  const rect = (x0, y0, x1, y1) => BR.polygon.make([x0, x1, x1, x0], [y0, y0, y1, y1]);

  /** A lattice along its longer side: two thin chords, an upright at both ends and a zigzag between them whose bays are stretched so
   *  that it ends exactly at the second upright. */
  function lattice(m) {
    const T = BR.GRID / 2, mast = m.x1 - m.x0 < m.y1 - m.y0;
    const length = mast ? m.y1 - m.y0 : m.x1 - m.x0, depth = mast ? m.x1 - m.x0 : m.y1 - m.y0;
    const bays = Math.max(1, Math.round(length / depth)), pitch = (length - T) / bays;
    // a piece from points given as [way along the lattice, way across it]
    // all pieces run the same way round, or two that overlap would cut a hole into the one fill
    const piece = (points) => {
      const xs = points.map((p) => (mast ? m.x0 + p[1] : m.x0 + p[0])), ys = points.map((p) => (mast ? m.y0 + p[0] : m.y0 + p[1]));
      let area = 0;
      for (let i = 0; i < xs.length; i++) { const j = (i + 1) % xs.length; area += xs[i] * ys[j] - xs[j] * ys[i]; }
      if (area < 0) { xs.reverse(); ys.reverse(); }
      return BR.polygon.make(xs, ys);
    };
    const bar = (a0, a1, c0, c1) => piece([[a0, c0], [a1, c0], [a1, c1], [a0, c1]]);
    const pieces = [bar(0, length, 0, T), bar(0, length, depth - T, depth), bar(0, T, T, depth - T), bar(length - T, length, T, depth - T)];
    for (let n = 0; n < bays; n++) {
      // from the middle of one chord to the middle of the other, so the joints sit inside the chords
      const at = n * pitch, a = n % 2 ? depth - T / 2 : T / 2, b = n % 2 ? T / 2 : depth - T / 2;
      pieces.push(piece([[at, a], [at + T, a], [at + pitch + T, b], [at + pitch, b]]));
    }
    return pieces;
  }

  function build(m) {
    const G = BR.GRID, T = G / 2, { x0, y0, x1, y1 } = m;
    if (m.kind === 'lattice') return lattice(m);
    if (m.kind === 'peak') { // the A on top of a mast: two thin legs meeting in a point
      const mid = (x0 + x1) / 2;
      return [BR.polygon.make([x0, mid - T / 2, mid + T / 2, x0 + T], [y1, y0, y0, y1]), BR.polygon.make([x1 - T, mid - T / 2, mid + T / 2, x1], [y1, y0, y0, y1])];
    }
    if (m.kind === 'tie') { // a cable from corner to corner; `flip`: falling to the right
      const left = m.flip ? y0 : y1 - T / 2, right = m.flip ? y1 - T / 2 : y0;
      return [BR.polygon.make([x0, x1, x1, x0], [left, right, right + T / 2, left + T / 2])];
    }
    if (m.kind === 'cab' || m.kind === 'window') { // the driver's cabin: its front, away from the mast, leans back towards the floor
      const lean = (x1 - x0) / 3, x = m.flip ? [x0, x1, x1, x0 + lean] : [x0, x1, x1 - lean, x0];
      return [BR.polygon.make(x, [y0, y0, y1, y1])];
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

  /** The obstacles among the mounts: the concrete weights of the cranes. The body runs into them, ropes pass them and are anchored on them. */
  function weights(mounts) {
    return (mounts || []).filter((m) => m.kind === 'weight').map((m) => BR.obstacles.of(rect(m.x0, m.y0, m.x1, m.y1), 'concrete'));
  }

  const piecesOf = (m) => m.pieces || (m.pieces = build(m));

  // A hang is two weights: the hook's pivot (0) on the cable and the load's centre of mass (1) below it, in h.state; a bare hook has only the first.
  const reach = (h) => h.drop + PIVOT; // from the trolley to the pivot with the cable stretched
  function rest(h) {
    const L = LOADS[h.load], y0 = h.y + reach(h), y1 = y0 + (L.top + L.h) / 2;
    return (h.state = { x0: h.x, y0, px0: h.x, py0: y0, x1: h.x, y1, px1: h.x, py1: y1, m0: HOOK_MASS + CABLE_MASS * h.drop, m1: L.mass, com: y1 - y0, clear: 1 });
  }
  const stateOf = (h) => h.state || rest(h);

  const CORNERS = [[-1, 0], [1, 0], [1, 1], [-1, 1]]; // side of the load, upper or lower
  /** Move the obstacle of a deck to where its load is. */
  function shape(h, moved) {
    const deck = h.deck;
    if (!deck) return;
    const L = LOADS[h.load], cx = (deck.x0 + deck.x1) / 2, cy = (deck.y0 + deck.y1) / 2;
    deck.x0 = deck.y0 = Infinity; deck.x1 = deck.y1 = -Infinity;
    for (let i = 0; i < deck.n; i++) {
      const p = L.points ? place(h, L.points[i][0], L.points[i][1], true) : place(h, CORNERS[i][0] * L.w, CORNERS[i][1] ? L.h : L.top, true);
      deck.x[i] = p.x; deck.y[i] = p.y;
      deck.x0 = Math.min(deck.x0, p.x); deck.x1 = Math.max(deck.x1, p.x); deck.y0 = Math.min(deck.y0, p.y); deck.y1 = Math.max(deck.y1, p.y);
    }
    // how far it went in this sub-step: contacts in physics.js are against that, not against the world
    deck.vx = moved ? (deck.x0 + deck.x1) / 2 - cx : 0; deck.vy = moved ? (deck.y0 + deck.y1) / 2 - cy : 0;
  }

  /** The obstacles that move: one per load one can stand on, kept in place by reset and step. Ropes pass them. */
  function decks(hangs) {
    restore(hangs);
    const list = [];
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i];
      if (h.whole) { h.load = h.whole; h.whole = null; } // broken in the game before
      h.deck = null;
      if (!LOADS[h.load].deck) continue;
      const zeros = (LOADS[h.load].points || CORNERS).map(() => 0);
      h.deck = BR.polygon.make(zeros, zeros);
      BR.obstacles.of(h.deck, LOADS[h.load].mat); h.deck.hang = h; h.deck.round = !!LOADS[h.load].round;
      shape(h); list.push(h.deck);
    }
    return list;
  }

  /* A released load is a hang of its own, `free`: the same two points and the same deck, without trolley and cable; its x, y is where
   * its pivot is. The crane keeps the bare hook. Both stay in the level's list until restore(). */

  /** Give every crane its own load back and drop the free ones. */
  function restore(hangs) {
    for (let i = hangs ? hangs.length - 1 : -1; i >= 0; i--) {
      const h = hangs[i];
      if (h.free) hangs.splice(i, 1);
      else if (h.own) { h.load = h.own; h.own = null; h.state = null; }
    }
  }

  /** Move the load, its deck and the ropes anchored on it from hang `from` to hang `to`. */
  function hand(from, to, ropes) {
    to.load = from.load; to.deck = from.deck; from.deck = null;
    if (to.deck) to.deck.hang = to;
    for (let r = 0; ropes && r < ropes.length; r++) if (ropes[r].hang === from && ropes[r].onLoad) ropes[r].hang = to;
  }

  /** The crane lets go of its load, which keeps its speed. False with a bare hook. */
  function release(hangs, h, ropes) {
    if (h.load === 'hook') return false;
    // two equal weights around its middle, as far apart as makes it turn like the box it is
    const s = stateOf(h), L = LOADS[h.load], a = turn(h), sin = Math.sin(a), cos = Math.cos(a);
    const mid = (L.top + L.h) / 2, r = Math.hypot(2 * L.w, L.h - L.top) / Math.sqrt(12);
    // where a point v below the pivot is and was, on the line through pivot and weight
    const k0 = (mid - r) / s.com, k1 = (mid + r) / s.com, on = (p, q, k) => p + (q - p) * k;
    const state = { x0: on(s.x0, s.x1, k0), y0: on(s.y0, s.y1, k0), px0: on(s.px0, s.px1, k0), py0: on(s.py0, s.py1, k0),
      x1: on(s.x0, s.x1, k1), y1: on(s.y0, s.y1, k1), px1: on(s.px0, s.px1, k1), py1: on(s.py0, s.py1, k1),
      v0: mid - r, com: 2 * r, m0: L.mass / 2, m1: L.mass / 2, clear: s.clear };
    const free = { free: true, x: s.x0, y: s.y0, drop: 0, state };
    if (!h.own) h.own = h.load;
    hand(h, free, ropes);
    h.load = 'hook'; s.m1 = 0;
    hangs.push(free);
    return true;
  }

  const GRIP = 0.7, TILT = 0.35, STILL = 0.3; // m from the hook to a load's sling, rad a load may lean, m/s it may move to be hooked on
  /** The free load that the bare hook of h can take: close, roughly upright and calm; or null. */
  function reachable(hangs, h, dt) {
    if (h.load !== 'hook') return null;
    const s = stateOf(h);
    let best = null, near = GRIP;
    for (let i = 0; hangs && i < hangs.length; i++) {
      const f = hangs[i];
      if (!f.free) continue;
      const q = f.state, p = pivot(f), far = Math.hypot(p.x - s.x0, p.y - s.y0);
      if (far > near || Math.abs(turn(f)) > TILT || Math.hypot(q.x1 - q.px1, q.y1 - q.py1) > STILL * dt) continue;
      best = f; near = far;
    }
    return best;
  }

  /** Put a free load on the crane's hook: the hook goes to the sling, the cable to that length. */
  function hookOn(hangs, h, free, ropes) {
    const q = free.state, L = LOADS[free.load], p = pivot(free), x = p.x, y = p.y, k = -q.v0 / q.com, k1 = ((L.top + L.h) / 2 - q.v0) / q.com;
    const on = (a, b, t) => a + (b - a) * t;
    h.drop = Math.max(0, Math.hypot(x - h.x, y - h.y) - PIVOT);
    h.state = { x0: x, y0: y, px0: on(q.px0, q.px1, k), py0: on(q.py0, q.py1, k), x1: on(q.x0, q.x1, k1), y1: on(q.y0, q.y1, k1),
      px1: on(q.px0, q.px1, k1), py1: on(q.py0, q.py1, k1), com: (L.top + L.h) / 2, m0: HOOK_MASS + CABLE_MASS * h.drop, m1: L.mass, clear: q.clear };
    hand(free, h, ropes);
    hangs.splice(hangs.indexOf(free), 1);
  }

  /** A load breaks (glass): what is left on the cable is the hook, and the ropes anchored on the load come off. decks() makes it whole again. */
  function shatter(h, ropes) {
    h.whole = h.load; h.load = 'hook'; h.deck = null;
    if (h.state) h.state.m1 = 0;
    for (let r = 0; ropes && r < ropes.length; r++) if (ropes[r].hang === h && ropes[r].onLoad) ropes[r].on = false;
  }

  /** The hang whose deck is at (x, y), or null. */
  function deckAt(hangs, x, y) {
    for (let i = 0; hangs && i < hangs.length; i++) if (hangs[i].deck && BR.polygon.push(hangs[i].deck, x, y, RIDE, pushed)) return hangs[i];
    return null;
  }

  const AGAIN = 0.3; // s without contact after which running into a deck counts as a new hit
  /** What the body does to the decks: one hit when it runs into one (the momentum of the whole body against it, shared by weight), and its
   *  weight while it lies on top. Not a push per contact: a limb caught on a load would drive it on without end. A rider the animation
   *  places (`rider`, the hang) presses down with its weight. Once per sub-step, after the body's step. */
  function load(d, rider, hangs, dt) {
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], deck = h.deck;
      if (!deck) continue;
      const s = h.state;
      let nx = 0, ny = 0, lying = 0;
      for (let p = 0; h !== rider && p < d.x.length; p++) {
        if (!d.hitP[p] || d.pshape[p] !== deck) continue;
        nx += d.pnx[p]; ny += d.pny[p];
        if (d.pny[p] < -0.5) lying += d.m[p];
      }
      const n = Math.hypot(nx, ny);
      if (n > 0) {
        if (!(s.clear < AGAIN)) {
          let vx = 0, vy = 0;
          for (let p = 0; p < d.x.length; p++) { vx += (d.x[p] - d.ox[p]) * d.m[p] / d.mass; vy += (d.y[p] - d.oy[p]) * d.m[p] / d.mass; }
          const near = -((vx - deck.vx) * nx + (vy - deck.vy) * ny) / n;
          if (near > 0) { const k = (near * d.mass) / (s.m1 + d.mass); s.px1 += (nx / n) * k; s.py1 += (ny / n) * k; }
        }
        s.clear = 0;
      } else s.clear += dt;
      const weight = h === rider ? d.mass : lying;
      s.y1 += (weight / s.m1) * PULL * dt * dt;
    }
  }

  /** At the start every hang hangs straight and gets a push, to one side or the other by its place, the same in every run. */
  function reset(hangs, dt) {
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], s = rest(h), v = (SWAY / (h.drop + 1)) * Math.sqrt(PULL * reach(h)) * Math.sign(Math.cos(h.x * 1.7));
      s.px0 -= v * dt; s.px1 -= v * dt;
      shape(h);
    }
  }

  /** The angle of a hanging cable, and of the load, which turns on the pivot by itself. */
  const swing = (h) => { const s = stateOf(h); return h.free ? turn(h) : Math.atan2(h.x - s.x0, s.y0 - h.y); };
  const turn = (h) => { const s = stateOf(h); return s.m1 ? Math.atan2(s.x0 - s.x1, s.y1 - s.y0) : swing(h); };
  /** Where the pivot of a load is. On the cable it is the first point; on a free load the points sit around its middle, the first one
   *  `v0` below the pivot. The result is reused. */
  const at0 = { x: 0, y: 0 };
  function pivot(h) {
    const s = stateOf(h), a = s.v0 ? turn(h) : 0;
    at0.x = s.x0 + (s.v0 || 0) * Math.sin(a); at0.y = s.y0 - (s.v0 || 0) * Math.cos(a);
    return at0;
  }

  /** How much of the cable's length is missing between trolley and pivot: more than 0 only when something lifts the hook. */
  const slack = (h) => { const s = stateOf(h); return h.free ? 0 : Math.max(0, reach(h) - Math.hypot(s.x0 - h.x, s.y0 - h.y)); };

  /** Where the point (u across, v down) of a hang is now: from the trolley along the cable, or with `onLoad` from the pivot along the load.
   *  The result is reused. */
  const placed = { x: 0, y: 0 };
  function place(h, u, v, onLoad) {
    let x = h.x, y = h.y, a = swing(h);
    if (onLoad) { const p = pivot(h); x = p.x; y = p.y; a = turn(h); } else v -= slack(h);
    const cos = Math.cos(a), sin = Math.sin(a);
    placed.x = x + u * cos - v * sin; placed.y = y + u * sin + v * cos;
    return placed;
  }

  /** Point (u, v) of the load is `depth` inside something, (nx, ny) leads out. The load is rigid: the pivot (0) and the centre of mass (1)
   *  give way so that the point gets out and, seen from their masses, turns the load as little or as much as it should. A bare hook is one point. */
  function give(s, u, v, cos, sin, nx, ny, depth) {
    const k = s.m1 ? (nx * (-u * sin - v * cos) + ny * (u * cos - v * sin)) / s.com : 0;
    const g1x = -k * cos, g1y = -k * sin, g0x = nx - g1x, g0y = ny - g1y, w0 = 1 / s.m0, w1 = s.m1 ? 1 / s.m1 : 0;
    const sum = w0 * (g0x * g0x + g0y * g0y) + w1 * (g1x * g1x + g1y * g1y);
    if (!(sum > 0)) return;
    // what closes in on it is stopped; the push out itself gives no speed
    const near = g0x * (s.x0 - s.px0) + g0y * (s.y0 - s.py0) + (s.m1 ? g1x * (s.x1 - s.px1) + g1y * (s.y1 - s.py1) : 0);
    const out = depth / sum, stop = Math.max(0, -near) / sum, a0 = w0 * out, a1 = w1 * out, b0 = w0 * (out - stop), b1 = w1 * (out - stop);
    s.x0 += g0x * a0; s.y0 += g0y * a0; s.px0 += g0x * b0; s.py0 += g0y * b0;
    if (s.m1) { s.x1 += g1x * a1; s.y1 += g1y * a1; s.px1 += g1x * b1; s.py1 += g1y * b1; }
    s.touch = true;
  }

  const SPACE = 0.125; // m between the points along a load's sides that are kept out of everything
  /** Keep what hangs out of the obstacles, the floor and the sand: points along its sides against them, their corners against its box. */
  function solid(h, s, env) {
    const L = h.load === 'hook' ? HOOK : LOADS[h.load], up = h.load === 'hook' ? PIVOT : 0, top = L.top - up, bottom = L.h - up;
    const floor = env.floor(), polys = env.polys, far = L.w + bottom + 0.1;
    let a = s.m1 ? turn(h) : swing(h), cos = Math.cos(a), sin = Math.sin(a);
    const v0 = s.v0 || 0, ox = v0 * sin, oy = -v0 * cos; // from the first point to the pivot; both move as give() pushes
    const across = Math.ceil((2 * L.w) / SPACE), down = Math.ceil((bottom - top) / SPACE);
    for (let i = 0; i <= across; i++) {
      for (let j = 0; j <= down; j += i === 0 || i === across ? 1 : down) {
        const u = -L.w + (2 * L.w * i) / across, v = top + ((bottom - top) * j) / down;
        const x = s.x0 + ox + u * cos - v * sin, y = s.y0 + oy + u * sin + v * cos;
        let ground = floor;
        if (env.sand) ground = Math.min(ground, env.sand.surface(x, h.y));
        if (y > ground) give(s, u, v - v0, cos, sin, 0, -1, y - ground);
        for (let k = 0; k < polys.length; k++) {
          const p = polys[k];
          if (p !== h.deck && BR.polygon.push(p, x, y, 0, pushed)) give(s, u, v - v0, cos, sin, pushed.nx, pushed.ny, Math.hypot(pushed.x - x, pushed.y - y));
        }
      }
    }
    for (let k = 0; k < polys.length; k++) { // a corner that pokes between two of those points
      const p = polys[k];
      if (p === h.deck || p.x0 > s.x0 + ox + far || p.x1 < s.x0 + ox - far || p.y0 > s.y0 + oy + far || p.y1 < s.y0 + oy - far) continue;
      for (let c = 0; c < p.n; c++) {
        const dx = p.x[c] - s.x0 - ox, dy = p.y[c] - s.y0 - oy, u = dx * cos + dy * sin, v = dy * cos - dx * sin;
        const left = u + L.w, right = L.w - u, above = v - top, below = bottom - v, m = Math.min(left, right, above, below);
        if (m <= 0) continue;
        // the load backs off through the side the corner is nearest to
        const nu = m === left ? 1 : m === right ? -1 : 0, nv = nu ? 0 : m === above ? 1 : -1;
        give(s, u, v - v0, cos, sin, nu * cos - nv * sin, nu * sin + nv * cos, m);
      }
    }
  }

  /** One sub-step of every hang: gravity, the air that lets it die down, what the ropes anchored on it pull with (rope.fx, rope.fy, N),
   *  then the cable (which holds but does not push) and the load's fixed distance to the pivot. With `env` (polys, floor(), sand) it is
   *  kept out of everything solid. */
  function step(hangs, ropes, dt, env) {
    const keep = Math.exp((-2 * dt) / FADE);
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], s = stateOf(h), left = s.touch ? Math.exp((-2 * dt) / SETTLE) : keep; // it rubs on something
      let fx0 = 0, fy0 = 0, fx1 = 0, fy1 = 0;
      for (let r = 0; ropes && r < ropes.length; r++) {
        const rope = ropes[r];
        if (!rope.on || rope.hang !== h) continue;
        // on a load the pull is shared like on a lever between the pivot and the centre of mass
        const low = rope.onLoad && s.m1 ? Math.max(0, Math.min(1, (rope.v - (s.v0 || 0)) / s.com)) : 0;
        fx0 += rope.fx * (1 - low); fy0 += rope.fy * (1 - low); fx1 += rope.fx * low; fy1 += rope.fy * low;
      }
      let x = s.x0, y = s.y0;
      s.x0 += (x - s.px0) * left + (fx0 / s.m0) * dt * dt; s.y0 += (y - s.py0) * left + (PULL + fy0 / s.m0) * dt * dt; s.px0 = x; s.py0 = y;
      if (s.m1) {
        x = s.x1; y = s.y1;
        s.x1 += (x - s.px1) * left + (fx1 / s.m1) * dt * dt; s.y1 += (y - s.py1) * left + (PULL + fy1 / s.m1) * dt * dt; s.px1 = x; s.py1 = y;
      }
      const w0 = 1 / s.m0, w1 = s.m1 ? 1 / s.m1 : 0;
      for (let n = 0; n < 4; n++) {
        let dx = s.x0 - h.x, dy = s.y0 - h.y, d = Math.hypot(dx, dy);
        if (!h.free && d > reach(h)) { s.x0 = h.x + (dx * reach(h)) / d; s.y0 = h.y + (dy * reach(h)) / d; }
        if (!s.m1) break;
        dx = s.x1 - s.x0; dy = s.y1 - s.y0; d = Math.hypot(dx, dy) || 1e-9;
        const k = (d - s.com) / d / (w0 + w1);
        s.x0 += dx * k * w0; s.y0 += dy * k * w0; s.x1 -= dx * k * w1; s.y1 -= dy * k * w1;
      }
      s.touch = false;
      if (env) solid(h, s, env);
      if (h.free) { const p = pivot(h); h.x = p.x; h.y = p.y; }
      shape(h, true);
    }
  }

  const RIDE = 0.12; // m around a deck within which feet and hands count as on it
  const AS_WALL = 75; // kg, what the posed figure counts as when something runs into it
  /** Keep the particles of the body out of hooks and loads, shared by weight and keeping the momentum. While the animation places the body
   *  (`posed`) only the hang gives way. Returns the speed (m/s) at which the fastest hang ran into the posed body, else 0. Once per sub-step. */
  function collide(hangs, d, ropes, dt, posed, rider) {
    let hit = 0;
    const R = BR.PHYS.RADIUS;
    d.loadV = 0; // the hardest knock of this sub-step, where and on what
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], s = stateOf(h);
      if (h === rider) continue;
      if (Math.abs(d.x[0] - s.x0) > 5 || Math.abs(d.y[0] - s.y0) > 5) continue;
      // the hook over a deck is left out: between the two a limb gets caught
      for (let part = h.load === 'hook' ? 1 : 0; part < (h.deck || h.free ? 1 : 2); part++) {
        const onLoad = part === 0, box = onLoad ? LOADS[h.load] : HOOK, up = onLoad ? 0 : PIVOT;
        const a = onLoad ? turn(h) : swing(h), cos = Math.cos(a), sin = Math.sin(a), top = box.top - up, bottom = box.h - up;
        const v0 = s.v0 || 0, from = pivot(h), x0 = from.x, y0 = from.y;
        for (let p = 0; p < d.x.length; p++) {
          const dx = d.x[p] - x0, dy = d.y[p] - y0, u = dx * cos + dy * sin, v = dy * cos - dx * sin, r = R[p];
          if (u <= -box.w - r || u >= box.w + r || v <= top - r || v >= bottom + r) continue;
          if (holdsOn(ropes, h, p)) continue;
          let nu = u - Math.max(-box.w, Math.min(box.w, u)), nv = v - Math.max(top, Math.min(bottom, v)), depth = Math.hypot(nu, nv);
          if (box.round) { // a ball: from its middle
            const cv = v - (top + bottom) / 2, far = Math.hypot(u, cv) || 1e-9;
            if (far >= box.w + r) continue;
            nu = u / far; nv = cv / far; depth = box.w + r - far;
          } else if (depth > 0) {
            if (depth >= r) continue;
            nu /= depth; nv /= depth; depth = r - depth;
          } else { // inside: out through the nearest side
            const side = box.w - Math.abs(u), end = Math.min(v - top, bottom - v);
            nu = side < end ? (u < 0 ? -1 : 1) : 0; nv = side < end ? 0 : v - top < bottom - v ? -1 : 1;
            depth = Math.min(side, end) + r;
          }
          const nx = nu * cos - nv * sin, ny = nu * sin + nv * cos;
          const low = onLoad && s.m1 ? Math.max(0, Math.min(1, (v - v0) / s.com)) : 0;
          const w0 = (1 - low) / s.m0, w1 = s.m1 ? low / s.m1 : 0;
          const wh = w0 * (1 - low) + w1 * low, wp = posed ? 1 / AS_WALL : 1 / d.m[p];
          const vx = (s.x0 - s.px0) * (1 - low) + (s.x1 - s.px1) * low, vy = (s.y0 - s.py0) * (1 - low) + (s.y1 - s.py1) * low;
          if (onLoad && h.deck) { // a deck is an obstacle of the body's own step; here only the knock on the posed figure
            if (posed) hit = Math.max(hit, (vx * nx + vy * ny) / dt);
            continue;
          }
          const near = ((d.x[p] - d.ox[p] - vx) * nx + (d.y[p] - d.oy[p] - vy) * ny) / dt; // below 0: coming closer
          if (posed) hit = Math.max(hit, (vx * nx + vy * ny) / dt);
          const J = near < 0 ? (-near / (wp + wh)) * dt : 0;
          // for the sounds (injuries.js, game.js): a hit by something hanging counts like one against an obstacle
          if (d.hitV && -near > d.hitV[p]) { d.hitV[p] = -near; d.hitNX[p] = nx; d.hitNY[p] = ny; }
          if (-near > d.loadV && p !== BR.PHYS.I.HNA && p !== BR.PHYS.I.HNB) { d.loadV = -near; d.loadX = d.x[p]; d.loadMat = LOADS[h.load].mat; }
          // positions move without giving speed, the speed comes from the impulse alone
          const share = posed ? depth / ((1 - low) * (1 - low) + low * low) : depth / (wp + wh);
          const m0 = posed ? (1 - low) * share : w0 * share, m1 = posed ? low * share : w1 * share;
          s.x0 -= nx * m0; s.y0 -= ny * m0; s.px0 += nx * (J * w0 - m0); s.py0 += ny * (J * w0 - m0);
          if (s.m1) { s.x1 -= nx * m1; s.y1 -= ny * m1; s.px1 += nx * (J * w1 - m1); s.py1 += ny * (J * w1 - m1); }
          if (!posed) {
            const out = depth * wp / (wp + wh);
            d.x[p] += nx * out; d.y[p] += ny * out; d.ox[p] += nx * (out - J * wp); d.oy[p] += ny * (out - J * wp);
          }
        }
      }
    }
    return hit;
  }

  const SNAG = 0.15; // m around a hook or load within which a limb counts as caught on it
  /** The hang the loose body is caught on: some particle at its side or in it (lying on top is not caught). Else null. */
  function snagged(hangs, d) {
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i], s = stateOf(h), a = turn(h), cos = Math.cos(a), sin = Math.sin(a), L = LOADS[h.load];
      const from = pivot(h);
      for (let p = 0; p < d.x.length; p++) {
        const dx = d.x[p] - from.x, dy = d.y[p] - from.y, u = dx * cos + dy * sin, v = dy * cos - dx * sin;
        // below its upper side: what only lies on top is not caught
        if (Math.abs(u) < L.w + SNAG && v > L.top + SNAG && v < L.h + SNAG) return h;
      }
    }
    return null;
  }

  /** Is particle p a hand on a rope that hangs on h? It may be where the hang is. */
  function holdsOn(ropes, h, p) {
    for (let r = 0; ropes && r < ropes.length; r++) if (ropes[r].on && ropes[r].hang === h && ropes[r].hold === p) return true;
    return false;
  }

  /** A rope anchored on a hang moves with it: its first pivot, and with it the length up to the next one, and the anchor's speed. Once per sub-step. */
  function follow(rope, dt) {
    const h = rope.hang;
    if (!rope.on || !h) return;
    const p = place(h, rope.u, rope.v, rope.onLoad), px = rope.px, py = rope.py;
    if (dt) { rope.avx = (p.x - px[0]) / dt; rope.avy = (p.y - py[0]) / dt; }
    if (rope.n === 1) { rope.ax = p.x; rope.ay = p.y; } else rope.pre += Math.hypot(px[1] - p.x, py[1] - p.y) - Math.hypot(px[1] - px[0], py[1] - py[0]);
    px[0] = p.x; py[0] = p.y;
  }

  /** Is (x, y) on a load or a hook at `time`? Then out gets the hang and the point on it. */
  function hung(hangs, x, y) {
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i];
      for (let k = h.load === 'hook' ? 1 : 0; k < (h.free ? 1 : 2); k++) {
        const onLoad = k === 0, a = onLoad ? turn(h) : swing(h), box = onLoad ? LOADS[h.load] : HOOK;
        const from = place(h, 0, onLoad ? 0 : h.drop, onLoad), cos = Math.cos(a), sin = Math.sin(a), dx = x - from.x, dy = y - from.y;
        const u = dx * cos + dy * sin, v = dy * cos - dx * sin;
        if (Math.abs(u) > box.w + TOUCH || v < box.top - TOUCH || v > box.h + TOUCH) continue;
        // a load that is no rectangle takes ropes on its outline only
        if (box.points && !BR.polygon.push(box.outline || (box.outline = BR.polygon.make(box.points.map((p) => p[0]), box.points.map((p) => p[1]))), u, v, TOUCH, pushed)) continue;
        out.hang = h; out.u = u; out.v = onLoad ? v : h.drop + v; out.onLoad = onLoad;
        return true;
      }
    }
    return false;
  }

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
    out.hang = null;
    if (!hung(level.hangs, x, y) && !mounted(level, floorY, x, y)) return null;
    out.x = x; out.y = y;
    return out;
  }

  const HOOK = { w: 0.19, top: -0.05, h: 0.71 }, PIVOT = 0.62; // the hook below the cable's end; how far below it a load hangs
  const HOOK_MASS = 80, CABLE_MASS = 2.5; // kg of the hook block; kg per m of cable
  const SWAY = 0.3, PULL = 9.81, CABLE = 0.05; // m a cable's end is pushed to a side; m/s2 of gravity; m thick
  const FADE = 7; // s in which a swing dies down to 1/e
  const SETTLE = 0.8; // s, the same for what touches something

  function block(ctx, x0, y0, x1, y1, r) { // a rectangle with round corners
    ctx.beginPath(); ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x1, y0, x1, y1, r); ctx.arcTo(x1, y1, x0, y1, r); ctx.arcTo(x0, y1, x0, y0, r); ctx.arcTo(x0, y0, x1, y0, r);
    ctx.closePath(); ctx.fill();
  }

  /** The hook below the cable's end at (0, 0): a block, a neck and the S down to the tip. */
  function hook(ctx, colors) {
    ctx.fillStyle = colors.hook; block(ctx, -0.18, -0.05, 0.18, 0.3, 0.06);
    ctx.strokeStyle = colors.hook; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0.28); ctx.lineTo(0, 0.37);
    ctx.bezierCurveTo(0, 0.45, 0.15, 0.41, 0.15, 0.55);
    ctx.bezierCurveTo(0.15, 0.72, -0.14, 0.73, -0.15, 0.53);
    ctx.stroke(); ctx.lineCap = 'butt';
  }

  /** The tip once more, in front of the sling that lies in the bowl. */
  function tip(ctx, colors) {
    ctx.strokeStyle = colors.hook; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.15, 0.53); ctx.quadraticCurveTo(-0.145, 0.64, -0.06, 0.67); ctx.stroke(); ctx.lineCap = 'butt';
  }

  /** Draw the trolleys, cables, hooks and loads that are on screen; nothing collides with them; ropes hold on hooks and loads. */
  function drawHangs(ctx, hangs, view, colors) {
    const x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm;
    for (let i = 0; hangs && i < hangs.length; i++) {
      const h = hangs[i];
      if (h.x + 3 < x0 || h.x - 3 > x1 || h.y + h.drop + 3 < y0 || h.y > y1) continue;
      if (h.free) {
        const p = pivot(h);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(turn(h)); BR.loads.draw(ctx, h.load, colors, true); ctx.restore();
        continue;
      }
      ctx.fillStyle = colors.ring; ctx.fillRect(h.x - 0.3, h.y, 0.6, 0.2); // the trolley
      const a = swing(h), length = h.drop - slack(h);
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(a);
      ctx.fillStyle = colors.tie; ctx.fillRect(-CABLE / 2, 0, CABLE, length);
      ctx.translate(0, length);
      hook(ctx, colors);
      if (h.load !== 'hook') {
        ctx.save(); ctx.translate(0, PIVOT); ctx.rotate(turn(h) - a); BR.loads.draw(ctx, h.load, colors); ctx.restore();
        tip(ctx, colors);
      }
      ctx.restore();
    }
  }

  /** Draw the mounts that are on screen, flat fills; colours by kind. Neighbours in the list with the same colour are one path: filled
   *  one by one, the edge they share would let the sky through as a hairline. */
  function draw(ctx, mounts, view, colors) {
    const x0 = view.camX - view.w / view.ppm / 2, x1 = x0 + view.w / view.ppm, y0 = view.camY, y1 = y0 + view.h / view.ppm;
    let color = null;
    for (let i = 0; mounts && i < mounts.length; i++) {
      const m = mounts[i];
      if (m.x1 < x0 || m.x0 > x1 || m.y1 < y0 || m.y0 > y1) continue;
      const pieces = piecesOf(m);
      if (colors[m.kind] !== color) {
        if (color) ctx.fill();
        color = colors[m.kind]; ctx.fillStyle = color;
        ctx.beginPath();
      }
      for (let k = 0; k < pieces.length; k++) {
        const f = pieces[k];
        ctx.moveTo(f.x[0], f.y[0]);
        for (let p = 1; p < f.n; p++) ctx.lineTo(f.x[p], f.y[p]);
        ctx.closePath();
      }
    }
    if (color) ctx.fill();
  }

  BR.mounts = { anchor, follow, place, reset, step, collide, weights, decks, shatter, deckAt, load, snagged, draw, drawHangs, swing, turn, release, pivot, reachable, hookOn, restore, LOADS, PIVOT };
})(typeof window !== 'undefined' ? window : globalThis);

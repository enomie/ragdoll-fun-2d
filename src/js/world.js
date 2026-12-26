/* Ragdoll Fun — world: everything that is simulated in a running level — the ragdoll, its ropes, obstacles, cranes, sand and mud — and one sub-step of it all.
 * It knows nothing about the page: of `view` it reads the bounds of the level (left, right, floorY, floorMat, ceiling) and holds the rope being aimed in view.aim. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB, I, N, G } = BR.PHYS;
  const MASS = 70;          // kg
  const ROPE_K = { elastic: 4 * MASS * G, normal: 400 * MASS * G }; // rope constant (N) per rope type: elastic static stretch = L/4, normal practically none
  const ROPE_MIN = 0.5;     // m, shortest rope
  const GRAB_R = 0.7;       // m, how close a pointer must be to grab a body part
  const KNOCK = 12; // grains hitting at once that knock the ragdoll over
  const HIT_SPEED = [1.5, 8], HIT_PAUSE = 0.1; // m/s of a body hit: faintest heard and loudest; s until the next one

  /** One per game. level() gives the running level (levels.js). */
  function make(view) {
    let level = null;
    // the obstacles of the running level (obstacles.js): shapes to draw, solids for body and ropes, walk for the body, soft to wade in
    let lists = null, shapes = [], walk = [], solids = [], soft = [];
    const events = BR.soundEvents.make();
    const injuries = BR.injuries.make();
    let shards = null, sand = null, mud = null;
    let struck = 0; // grains that hit the ragdoll lately
    const S = { hitWait: 0, wet: false, doll: null, ropes: [], env: null, grab: -1, tx: 0, ty: 0, elastic: true, spot: null };

    /** The ground under x: obstacles and floor, or the sand lying higher, which feet sink into a little. */
    function groundAt(x, y) { const g = BR.groundUnder(walk, view.floorY, x, y), s = sand.surface(x, y - 0.4) + sand.SINK; return s < g && s >= y - 0.4 ? s : g; }
    const onSand = (x, y) => sand.surface(x, y - 0.4) + sand.SINK <= groundAt(x, y) + 0.01;
    function surfaceAt(x, y) { return onSand(x, y) ? BR.materials.sand : BR.materials[BR.materialUnder(walk, view.floorY, view.floorMat, x, y)]; }
    const loose = { depth: 0, speed: 1, jump: 1, mat: 'sand' };
    function wadeAt(x, groundY) {
      const wade = BR.wadeAt(soft, x, groundY), m = BR.materials.sand;
      if (wade.depth > 0 || !(sand.surface(x, groundY - sand.SINK) + sand.SINK <= groundY + 0.01)) return wade;
      loose.depth = sand.SINK; loose.speed = m.speed; loose.jump = m.jump; return loose;
    }
    function wet(doll) {
      for (let i = 0; i < N; i++) if (doll.y[i] > sand.surface(doll.x[i], doll.y[i]) + sand.SINK) return true;
      return BR.wet(soft, doll);
    }

    /** A pane breaks: gone for the ragdoll, the rope and the eye at once; shards and a crash remain. */
    function shatter(pane, vx, vy) {
      lists.remove(pane);
      if (pane.hang) BR.mounts.shatter(pane.hang, S.ropes);
      for (let k = 0; k < S.ropes.length; k++) BR.rope.drop(S.ropes[k], pane);
      shards.burst(pane, vx, vy);
      events.push('shatter', pane.mat, 1, (pane.x0 + pane.x1) / 2);
    }

    /** Build the level anew and put the ragdoll at S.spot or the start. */
    function reset() {
      view.aim.on = false;
      BR.mounts.restore(level.hangs);
      BR.craneControl.reset(level.hangs); // before the decks are shaped
      lists = BR.obstacles.make(BR.shapesOf(level).concat(BR.sand.hopperShapes(level)), BR.mounts.weights(level.mounts).concat(BR.mounts.decks(level.hangs))); // anew: broken glass is whole again
      shapes = lists.shapes; walk = lists.walk; solids = lists.solids; soft = lists.soft;
      injuries.reset(); sand = BR.sand.make(level); mud = BR.mud.make(soft, solids); struck = 0;
      shards = BR.shards.make();
      // one rope slot per hand; the ragdoll starts standing on its platform without ropes, they are attached on demand
      const ropes = [BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNA), BR.makeRope(0, 0, 1, ROPE_K.elastic, MASS, I.HNB)];
      ropes[0].on = ropes[1].on = false;
      const at = S.spot || level.start, d = new BR.Ragdoll(MASS, at.x, at.y - BR.PHYS.SOLE);
      S.doll = d; S.ropes = ropes; S.grab = -1; snag.hang = null;
      BR.mounts.reset(level.hangs, SUB);
      const tg = BR.skel.makeTargets();
      S.env = {
        ropes, events, shatter, sand, polys: walk, soft, surfaceAt, wadeAt, wet, floorKeep: BR.materials[view.floorMat].floorKeep, left: () => view.left, right: () => view.right, floor: () => view.floorY, ceiling: view.ceiling,
        tx: tg.tx, ty: tg.ty, mus: new Float64Array(N), groundAt,
      };
      BR.control.reset(d, S.env);
    }

    /** Aim the loose end at (x, y): the aim is blocked if the mount layer has nothing there to hold it or an obstacle is in the way. */
    function aimAt(x, y) {
      const d = S.doll, h = view.aim.hold, at = BR.mounts.anchor(level, view.floorY, x, y);
      view.aim.x = at ? at.x : x; view.aim.y = at ? at.y : y;
      view.aim.blocked = !at || BR.rope.blocked(solids, d.x[h], d.y[h], view.aim.x, view.aim.y);
    }

    /** The player clicked the loose end: the rope hangs from the aimed hand to the anchor there, as long as that distance. */
    function attachRope(px, py) {
      aimAt(px, py);
      if (view.aim.blocked) return;
      const d = S.doll, k = view.aim.slot, hold = S.ropes[k].hold, x = view.aim.x, y = view.aim.y;
      const L = Math.max(ROPE_MIN, Math.hypot(x - d.x[hold], y - d.y[hold]));
      const rope = BR.makeRope(x, y, L, S.elastic ? ROPE_K.elastic : ROPE_K.normal, MASS, hold);
      rope.elastic = S.elastic; S.ropes[k] = rope;
      const on = BR.mounts.anchor(level, view.floorY, x, y); // on a swinging load the anchor moves with it
      if (on && on.hang) { rope.hang = on.hang; rope.u = on.u; rope.v = on.v; rope.onLoad = on.onLoad; }
      view.aim.on = false;
    }

    /** Attach the rope of a hand (slot as in cutRope): start aiming from it; again while aiming it: cancel; the other slot takes the aim over. */
    function toggleRope(k) {
      if (view.aim.on && view.aim.slot === k) view.aim.on = false;
      else {
        if (S.ropes[k].on) return;
        const d = S.doll, h = S.ropes[k].hold;
        view.aim.on = true; view.aim.slot = k; view.aim.hold = h; // slot = hand index, hold = its particle
        aimAt(d.x[h], d.y[h] - 3);
      }
    }

    /** Cut the rope on one hand: slot 0 = right hand (hand A), 1 = left hand (hand B). While aiming: cancel. */
    function cutRope(slot) {
      if (view.aim.on) { toggleRope(view.aim.slot); return; }
      S.ropes[slot].on = false;
    }

    /** The first hand without a rope (hand A, the one turned to the screen, first), or -1. */
    function freeHand() { for (let k = 0; k < S.ropes.length; k++) if (!S.ropes[k].on) return k; return -1; }
    function setElastic(on) { S.elastic = view.aim.elastic = on; }

    /** The pointer takes hold of the body part near (x, y), if there is one. */
    function grab(x, y) {
      const d = S.doll;
      let best = -1, bd = GRAB_R;
      for (let i = 0; i < N; i++) { const r = Math.hypot(d.x[i] - x, d.y[i] - y); if (r < bd) { bd = r; best = i; } }
      S.grab = best; S.tx = x; S.ty = y; BR.control.setHold(best >= 0);
      return best >= 0;
    }
    function drag(x, y) { if (S.grab >= 0) { S.tx = x; S.ty = y; } }
    function release() { S.grab = -1; BR.control.setHold(false); }
    /** The flap of a hopper at (x, y) opens or shuts. */
    const toggleFlap = (x, y) => sand.toggle(x, y);

    const KNOCK_SPEED = 1.2; // m/s, a hook or load coming at the standing figure this fast knocks it over

    // Arrow Down frees a loose body caught on a hook or load: for a moment it falls through that one
    const LOOSE_TIME = 0.8; // s
    const snag = { hang: null, t: 0 };
    function letLoose(d) {
      if (snag.hang) {
        snag.t -= SUB;
        if (snag.t > 0) return;
        if (snag.hang.deck) lists.show(snag.hang.deck);
        snag.hang = null;
      }
      const mode = BR.control.mode();
      if (!BR.control.keys.down || (mode !== 'limp' && mode !== 'air')) return;
      const h = BR.mounts.snagged(level.hangs, d);
      if (!h) return;
      snag.hang = h; snag.t = LOOSE_TIME;
      if (h.deck) lists.hide(h.deck);
    }

    /** One physics sub-step of the whole game. */
    function tick() {
      const d = S.doll;
      letLoose(d);
      // what the posed figure stands on or hangs from takes it along
      const at = BR.control.footing(d), rider = at && BR.mounts.deckAt(level.hangs, at.x, at.y);
      let u = 0, v = 0;
      if (rider) {
        const h = BR.mounts.pivot(rider), a = BR.mounts.turn(rider), dx = at.x - h.x, dy = at.y - h.y;
        u = dx * Math.cos(a) + dy * Math.sin(a); v = dy * Math.cos(a) - dx * Math.sin(a);
      }
      BR.mounts.step(level.hangs, S.ropes, SUB, S.env);
      if (rider) { const p = BR.mounts.place(rider, u, v, true); BR.control.carry(d, p.x - at.x, p.y - at.y); }
      if (S.grab >= 0) { // pull the grabbed part towards the pointer (Verlet turns the position change into velocity)
        const g = S.grab; d.x[g] += (S.tx - d.x[g]) * 0.04; d.y[g] += (S.ty - d.y[g]) * 0.04;
      }
      for (let k = 0; k < S.ropes.length; k++) { BR.mounts.follow(S.ropes[k], SUB); BR.rope.wrap(S.ropes[k], d, solids); }
      BR.reelIn(S.ropes, d, MASS, SUB, BR.control.stuck());
      BR.craneControl.update(level.hangs, d, S.env, SUB);
      d.step(SUB, S.env);
      BR.mounts.load(d, rider, level.hangs, SUB);
      if (BR.mounts.collide(level.hangs, d, S.ropes, SUB, S.env.posed, rider || snag.hang) > KNOCK_SPEED) BR.control.knock();
      shards.step(SUB, G, groundAt);
      struck = struck * 0.99 + sand.step(SUB, G, d);
      if (struck > KNOCK) BR.control.knock();
      mud.step(d);
      listen(d);
    }

    /** Sound events of the body itself (footsteps and landings come from control/): hits while limp or in the air, and dropping into something soft. */
    function listen(d) {
      const wet = BR.wet(soft, d), mode = BR.control.mode(), hurt = injuries.step(d, mode, SUB);
      if (hurt) events.push(hurt.name, 'injury', hurt.strength, hurt.x); // on top of the sound of what was hit
      if (wet && !S.wet && soft.length) { const speed = d.comSpeed(SUB); if (speed > HIT_SPEED[0]) events.push('land', soft[0].mat, speed / HIT_SPEED[1], d.x[I.HIPA]); }
      S.wet = wet;
      S.hitWait = Math.max(0, S.hitWait - SUB);
      if (S.hitWait > 0 || (mode !== 'limp' && mode !== 'air')) return;
      if (d.bounceSpeed > HIT_SPEED[0]) { events.push('hit', 'metal', d.bounceSpeed / HIT_SPEED[1], d.x[I.HEAD]); S.hitWait = HIT_PAUSE; return; }
      const speed = Math.max(d.impactBody, d.impactWall, mode === 'limp' ? d.impactFoot : 0), load = d.loadV || 0;
      if (Math.max(speed, load) < HIT_SPEED[0]) return;
      if (load > speed) events.push('hit', d.loadMat, load / HIT_SPEED[1], d.loadX);
      else events.push('hit', d.hitMat || view.floorMat, speed / HIT_SPEED[1], d.hitX);
      S.hitWait = HIT_PAUSE;
    }

    /** Draw the level and everything in it. */
    function draw(context, of) {
      BR.drawScene(context, of, S.doll, S.ropes, shapes);
      mud.draw(context); // lies over whatever is in it
      sand.draw(context, BR.materials.sand.color, BR.PAL.c20, BR.PAL.c4);
      shards.draw(context, BR.materials.glass.color); // drawScene leaves the world transform set
    }

    return {
      state: S, events, sand: () => sand,
      setLevel: (next) => { level = next; }, level: () => level,
      reset, tick, draw, aimAt, attachRope, toggleRope, cutRope, freeHand, setElastic, grab, drag, release, toggleFlap,
    };
  }

  BR.world = { make };
})(typeof window !== 'undefined' ? window : globalThis);

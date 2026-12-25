/* Ragdoll Fun — level data. Metres; x from the level centre, y from the top (+y down).
 * Every level is equally high (BR.LEVEL_H) and as wide as it likes; the screen shows BR.VIEW_H of that height, the camera scrolls both ways.
 * Upwards: ground, a high-rise, clouds, space, and the ceiling plate that bounces one off (BR.CEILING thick). Sky and facades: scenery.js.
 * The data below is written in metres from the left wall and heights above the ground (box, poly, at). Every corner lies on the grid (BR.GRID, from x = 0 and the ground),
 * so nothing is thinner than one grid step. A steel beam is seen from the side (beam) or from its end (girder, an I).
 * start = where the ragdoll stands (feet), boxes = platforms { x0, y0, x1, y1 }, polys = any other polygon { x: [], y: [] },
 * facades = house fronts behind everything { x0, x1, storeys }, nothing collides with them.
 * mounts = cranes, posts and chains right behind the action { x0, y0, x1, y1, kind }: no collision, they take rope anchors (mounts.js).
 * Every box and poly may name its material (`mat`, materials.js; default concrete), a level the material of its floor (`floor`, default earth).
 * spots = test spots { name: { x, y } } besides start: `?spot=<name>` or BR.dev.film starts the ragdoll there (dev.js). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  BR.GRID = 0.25;   // m, the measure everything solid is built in
  BR.BEAM = 4 * BR.GRID; // m, height and width of a steel beam's section; flanges one grid step, web two
  BR.FLOOR = 2 * BR.GRID; // m, thickness of the floor at the bottom of every level
  BR.CEILING = 2;   // m, thickness of the plate at the top
  BR.STOREY = 3;    // m, one storey of a house
  BR.VIEW_H = 4.5 * BR.STOREY; // m of height the screen shows: the one place that sets how big everything looks
  const SKY = 70;   // m from the ground up to the ceiling plate
  BR.LEVEL_H = SKY + BR.CEILING + BR.FLOOR;
  const GROUND = BR.LEVEL_H - BR.FLOOR; // y of the floor
  const WIDTH = 508, LEFT = -WIDTH / 2; // m; LEFT: x of the left wall, where the stations are counted from

  const box = (x0, x1, h0, h1, mat) => ({ x0: LEFT + x0, y0: GROUND - h1, x1: LEFT + x1, y1: GROUND - h0, mat });
  const poly = (x, heights, mat) => ({ x: x.map((v) => LEFT + v), y: heights.map((h) => GROUND - h), mat });
  const at = (x, height) => ({ x: LEFT + x, y: GROUND - height });
  const block = (x, height, width) => box(x, x + width, 0, height); // a concrete block standing on the floor
  const facade = (x0, x1, storeys) => ({ x0: LEFT + x0, x1: LEFT + x1, storeys });
  const bed = (x0, x1, heap) => ({ x0: LEFT + x0, x1: LEFT + x1, y: GROUND, heap: heap.map(([x, h]) => [LEFT + x, h]) });
  const slab = (x0, x1, top, mat) => box(x0, x1, top - BR.GRID, top, mat); // a floor or balcony, named by its upper side
  const beam = (x0, x1, height) => Object.assign(box(x0, x1, height, height + BR.BEAM, 'metal'), { beam: true }); // a steel beam from the side
  /** A steel beam seen from its end: an I of one section, its lower left corner at (x, height). */
  function girder(x, height) {
    const g = BR.GRID, w = BR.BEAM;
    return poly([0, w, w, w - g, w - g, w, w, 0, 0, g, g, 0].map((v) => x + v), [w, w, w - g, w - g, g, g, 0, 0, g, g, w - g, w - g].map((v) => height + v), 'metal');
  }

  // A glass pane in the air sits in the notches of two girders: as high as their web, from web to web. x0, x1 = the faces of the webs.
  const pane = (x0, x1, top) => box(x0, x1, top - 2 * BR.GRID, top, 'glass');
  const holders = (x0, x1, top) => [girder(x0 - 3 * BR.GRID, top - 3 * BR.GRID), girder(x1 - BR.GRID, top - 3 * BR.GRID)];

  /** A house front with a balcony per storey, left and right in turn, and a roof to stand on. */
  function house(x0, x1, storeys, girders) {
    const boxes = [box(x0 - 0.5, x1 + 0.5, storeys * BR.STOREY, storeys * BR.STOREY + 0.5)]; // the roof sits on the front
    for (let k = 1; k < storeys; k++) {
      const left = k % 2 === 1;
      const from = left ? x0 - 2 : x1, mat = k % 4 === 0 ? 'glass' : k % 3 === 0 ? 'metal' : undefined;
      boxes.push((mat === 'glass' ? pane : slab)(from, from + 2, k * BR.STOREY, mat));
      if (mat === 'glass') girders.push(...holders(from, from + 2, k * BR.STOREY));
    }
    return boxes;
  }

  const balconyHolders = []; // house() collects the girders of its glass balconies here (polys, not boxes)
  const houses = [...house(400, 410, 10, balconyHolders), ...house(418, 425, 4, balconyHolders)];

  // mounts (mounts.js): what holds the obstacles and takes rope anchors. Heights are those of the lower and upper side.
  const mount = (kind, x0, x1, h0, h1) => Object.assign(box(x0, x1, h0, h1), { kind });
  const post = (x, h0, h1) => mount('post', x, x + 2 * BR.GRID, h0, h1); // a steel post
  const chain = (x, h0, h1) => mount('chain', x, x + BR.GRID, h0, h1);
  const mast = (x, height) => mount('lattice', x, x + 3 * BR.GRID, 0, height);
  const hangs = []; // crane() collects what hangs on a cable from a jib: { x, y (underside of the jib), drop, load }

  /** A tower crane: the mast at x on its foot, the jib (underside at `height`) from `from` to `to`. Mast and jib meet in a slewing ring
   *  and a solid head; above it a peak with a cable to each arm, a cab below the longer arm, a weight at the end of the shorter one. An
   *  arm is at least ARM long, so a mast at an end of its jib gets a counter arm. The cables come first: they are drawn behind the steel.
   *  `hang`: a trolley at `at` on the jib with a cable `drop` long and a `load` on it (a LOADS name of mounts.js); it swings. */
  const ARM = 3;
  function crane(x, from, to, height, hang) {
    const G = BR.GRID, right = x + 3 * G, mid = x + 1.5 * G, top = height + 2 * G, tip = top + 8 * G;
    from = Math.min(from, x - ARM); to = Math.max(to, right + ARM);
    const longRight = to - right >= x - from, part = (kind, x0, x1, h0, h1, flip) => Object.assign(mount(kind, x0, x1, h0, h1), { flip });
    if (hang) hangs.push({ x: LEFT + hang.at, y: GROUND - height, drop: hang.drop, load: hang.load || 'hook' });
    const reach = (arm) => Math.round((arm * 2) / 3 / G) * G; // where a cable meets its arm
    const cab = longRight ? [right, right + 4 * G] : [x - 4 * G, x], inset = longRight ? [right + G, right + 3 * G] : [x - 3 * G, x - G];
    return [
      part('tie', x - reach(x - from), mid, top - G / 2, tip, false), part('tie', mid, right + reach(to - right), top - G / 2, tip, true),
      mast(x, height - G),
      part('foot', x - 2 * G, right + 2 * G, 0, G),
      part('ring', x - G, right + G, height - G, height),
      part('head', x, right, height, top),
      part('lattice', from, x, height, top), part('lattice', right, to, height, top),
      part('peak', x, right, top, tip),
      part('cab', cab[0], cab[1], height - 5 * G, height - G, !longRight),
      part('window', inset[0], inset[1], height - 4 * G, height - 2 * G, !longRight),
      longRight ? part('weight', from, from + 6 * G, height - 2 * G, top) : part('weight', to - 6 * G, to, height - 2 * G, top),
    ];
  }

  const mounts = [
    post(4, 0, 2), post(7.5, 0, 2), // the low passage
    // floors, slopes, height ladder, falls, loose ground: a jib to hang a rope on over every station, each crane a different one
    ...crane(8, 5, 26, 8, { at: 24, drop: 3, load: 'crate' }), ...crane(31, 28, 46, 9.5, { at: 41, drop: 5.5 }),
    ...crane(51, 48, 66, 7.5, { at: 57, drop: 2.5, load: 'pipes' }), ...crane(73, 70, 88, 11, { at: 84, drop: 5, load: 'bucket' }),
    ...crane(93, 90, 108, 9, { at: 98, drop: 2, load: 'beam' }), ...crane(113, 110, 128, 7, { at: 122, drop: 2.5 }),
    ...crane(134, 131, 148, 10, { at: 140, drop: 3, load: 'crate' }), ...crane(153, 150, 168, 9), ...crane(171, 169, 187, 11.5, { at: 180, drop: 4.5, load: 'pipes' }),
    ...crane(190, 188, 201, 10, { at: 200, drop: 2 }), ...crane(206, 203, 220, 8.5, { at: 214, drop: 3, load: 'bucket' }),
    ...crane(225, 222, 238, 10.5, { at: 236, drop: 4, load: 'beam' }), ...crane(241, 239, 254, 8, { at: 251, drop: 2.5, load: 'crate' }),
    // the hopper hangs on the first jib, the scaffold and the slab stand on posts
    ...crane(258, 255, 268, 12), chain(263, 7, 12), chain(264.75, 7, 12),
    ...crane(268, 268, 282, 8.5), post(272.5, 0, 6.25), post(277, 0, 6.25), post(282.5, 0, 9.75), post(287, 0, 9.75),
    ...crane(290, 289, 308, 8.5), post(294.5, 0, 5), post(307, 0, 5),
    mast(312.5, 11), mast(324.5, 11),
    // anchors for the ropes, on chains
    ...crane(328, 327, 343, 10), chain(332.25, 8, 10), chain(340.25, 8, 10), ...crane(346, 345, 362, 10),
    // glass: a post under every holder
    post(365.5, 0, 3.75), post(369, 0, 3.75), post(371.5, 0, 7.75), post(378, 0, 7.75), ...crane(367, 364, 382, 11),
    // town
    ...crane(393, 380, 399, 8, { at: 385, drop: 3.5, load: 'pipes' }),
    // up into the sky: a tower crane per platform, the highest one hangs on the plate
    ...crane(428, 425, 446, 34, { at: 436, drop: 6, load: 'crate' }), ...crane(442, 439, 458, 42), ...crane(459, 456, 470, 50, { at: 468, drop: 4 }), ...crane(471, 468, 484, 57), ...crane(483, 480, 496, 64),
    chain(493, 68, SKY), chain(500.75, 68, SKY),
  ];

  // The one level, the test ground: every situation the character has to cope with has a station and a spot next to it.
  // Start at the left wall, the stations follow to the right, from walking to the rope: floors, slopes, height ladder, falls, loose ground,
  // rope, glass, town, sky and space.
  BR.levels = [
    {
      w: WIDTH, h: BR.LEVEL_H, floor: 'earth', start: at(2, 0),
      facades: [facade(400, 410, 10), facade(418, 425, 4)],
      mounts, hangs,
      // a heap of sand and a container with a hopper above it (click its flap)
      sand: [bed(256, 261.75, [[256, 0.25], [259, 1.75], [261.5, 0]]), bed(262, 266, [[262, 0.75], [266, 0.75]])],
      hoppers: [{ x: LEFT + 264, y: GROUND - 5, bed: 1, amount: 4 }],
      boxes: [
        // crouch: a low passage, too low to walk through upright
        box(4, 8, 1.5, 2, 'wood'),
        // floors: patches to walk over
        box(12, 18, 0, 0.25), box(22, 28, 0, 0.25, 'metal'), box(32, 38, 0, 0.25, 'glass'), box(44, 51, 0, 0.25, 'mud'), box(55, 64, 0, 0.25, 'ice'), box(66, 69, 0, 0.25, 'wood'),
        // slopes: stairs
        box(70, 70.75, 0, 0.25), box(70.75, 71.5, 0, 0.5),
        // height ladder (starts with the girder, see polys): the post, then blocks up to one that is too high
        box(119, 119.5, 0, 1.5), block(126, 2, 3), block(135, 2.5, 3), block(144, 3, 3), block(153, 3.75, 3), block(162, 4.5, 3),
        // falls: walk off to the right
        block(172, 2, 4), block(184, 3, 4), block(196, 5, 4),
        // loose ground: the block at the end of the ice ramp, the deep mud hole (only the rope gets one out), the sand container
        block(233, 2, 5),
        box(247, 250, 0, 1, 'mud'), box(250, 252, 0, 1, 'earth'),
        box(261.75, 262, 0, 1.25, 'metal'), box(266, 266.25, 0, 1.25, 'metal'),
        // rope: scaffold to climb onto, a floor slab the rope bends around, a crane beam, a mud pit to swing across
        slab(272, 280, 6.5, 'metal'), slab(282, 288, 10, 'metal'),
        box(294, 308, 5, 5.5), beam(312, 326, 11),
        box(351, 359, 0, 1, 'mud'), box(359, 361, 0, 1, 'earth'),
        // glass
        pane(366, 369, 4.5), pane(372, 378, 8.5),
        // town
        ...houses,
        beam(410, 418, 17), // between the two houses
        // up in the sky and in space
        slab(440, 452, 37, 'metal'), slab(456, 464, 45, 'metal'), slab(468, 476, 52, 'metal'), slab(480, 488, 58, 'metal'), slab(492, 502, 68, 'metal'),
      ],
      polys: [
        poly([71.5, 72.25, 75.25, 71.5], [0.75, 0.75, 0, 0]), // top stair and a gentle way down
        poly([79, 85, 85], [0, 0, 3.25]), // slope
        poly([90, 96, 96, 93], [0, 0, 2.75, 2.75]), // steep ramp with a plateau
        poly([101, 106, 103.5], [0, 0, 4]), // spike: too steep to stand on, climbed over on all fours
        girder(112, 0), // a steel beam end on: the lowest step of the ladder
        poly([205, 208, 209, 211], [0, 3.5, 3.5, 0], 'earth'), // steep bank of earth, climbed on all fours
        poly([212, 216, 217.5, 222], [0, 1.75, 1.75, 0], 'earth'), // heap of excavated earth
        poly([228, 233, 233], [0, 2, 0], 'ice'), // ice ramp
        poly([244, 246, 247, 247], [0, 1, 1, 0], 'earth'), // the near bank of the hole
        girder(332, 7), girder(340, 7), // two anchors for two ropes
        poly([348, 350, 351, 351], [0, 1, 1, 0], 'earth'), girder(354.5, 9), // the near bank of the pit and the anchor above it
        ...holders(366, 369, 4.5), ...holders(372, 378, 8.5), ...balconyHolders,
      ],
      spots: {
        crouch: at(3, 0), // right and down: crouch through the low passage
        concrete: at(10.5, 0), // right: onto each patch from the earth next to it
        metal: at(20.5, 0),
        glass: at(30.5, 0),
        earth: at(40, 0),
        mud: at(43, 0),
        ice: at(54.5, 0),
        wood: at(65, 0),
        stairs: at(69.5, 0), // right: up the stairs and down the gentle side
        slope: at(78, 0), // right: up the slope and off its end
        ramp: at(89.25, 0), // right: up the steep ramp onto the plateau
        spike: at(104.25, 6.5), // falls onto the flank of the spike
        girder: at(110.5, 0), // right: against the steel beam
        post: at(117.5, 0), // right: against the post
        wall: at(124.5, 0), // right and jump: catch the edge of the block and pull up
        block25: at(133.75, 0),
        block3: at(142.75, 0),
        block375: at(151.75, 0), // the highest edge a jump catches
        tooHigh: at(160.75, 0),
        ledge: at(174, 2), // right: off the edge, onto the feet
        fall3: at(186, 3),
        fall5: at(198, 5), // right: off the edge, goes limp
        bank: at(203.75, 0), // right: up the steep earth on all fours
        hole: at(246.5, 1), // right: off the bank into the deep mud
        sand: at(257.5, 0.8), // on the heap
        container: at(264, 0.6), // in the sand under the hopper
        rope: at(280.75, 0), // hang a rope above the scaffold's edge and climb up (Arrow Up)
        wrap: at(291, 0), // a rope over the floor slab bends around its corners
        twoRopes: at(336.5, 0),
        swing: at(349.5, 1), // swing across the pit
        drop: at(375, 13.4), // falls onto the glass platform and breaks it
        tower: at(395, 0), // at the foot of the high-rise
        roof: at(405, 30.5),
        sky: at(446, 37),
        space: at(472, 52),
        ceiling: at(497, 68), // jump: the plate throws one back
      },
    },
  ];

  /** All shapes of a level as polygons with their material: every platform box, then the level's polys. Needs materials.js. */
  BR.shapesOf = function (level) {
    const shape = (polygon, source) => {
      const m = BR.materials[(polygon.mat = source.mat || 'concrete')];
      polygon.beam = !!source.beam;
      if (m.soft) polygon.drag = m.drag; else { polygon.friction = m.friction; polygon.bounce = m.bounce; polygon.breakSpeed = m.breakSpeed || 0; }
      return polygon;
    };
    return level.boxes.map((b) => shape(BR.polygon.box(b), b)).concat((level.polys || []).map((q) => shape(BR.polygon.make(q.x, q.y), q)));
  };
  /** The obstacles (solid) or the volumes to wade in (soft) among the shapes. */
  BR.solidsOf = function (shapes) { return shapes.filter((s) => !BR.materials[s.mat].soft); };
  BR.softOf = function (shapes) { return shapes.filter((s) => BR.materials[s.mat].soft); };

  /** The material id of the surface BR.groundUnder finds there. */
  BR.materialUnder = function (solids, floorY, floorMat, x, y) {
    let g = floorY, mat = floorMat;
    for (let k = 0; k < solids.length; k++) { const s = BR.polygon.surfaceY(solids[k], x, y - 0.4); if (s < g) { g = s; mat = solids[k].mat; } }
    return mat;
  };

  const wade = { depth: 0, speed: 1, jump: 1, mat: '' };
  /** How deep one stands in something soft at x, with the feet on the ground at groundY. The result is reused. */
  BR.wadeAt = function (soft, x, groundY) {
    wade.depth = 0; wade.speed = wade.jump = 1;
    for (let k = 0; k < soft.length; k++) {
      const depth = groundY - BR.polygon.surfaceY(soft[k], x, -Infinity);
      if (depth > wade.depth + 0.01 && groundY <= soft[k].y1 + 0.05) { const m = BR.materials[soft[k].mat]; wade.depth = depth; wade.speed = m.speed; wade.jump = m.jump; wade.mat = soft[k].mat; }
    }
    return wade;
  };
  const out = {};
  /** Is any particle of the ragdoll inside something soft? */
  BR.wet = function (soft, doll) {
    for (let k = 0; k < soft.length; k++) for (let i = 0; i < doll.x.length; i++) if (BR.polygon.push(soft[k], doll.x[i], doll.y[i], 0, out)) return true;
    return false;
  };

  /** y of the surface under x for something at height y: the highest obstacle top below it, else floorY. */
  BR.groundUnder = function (shapes, floorY, x, y) {
    let g = floorY;
    for (let k = 0; k < shapes.length; k++) { const s = BR.polygon.surfaceY(shapes[k], x, y - 0.4); if (s < g) g = s; }
    return g;
  };
})(typeof window !== 'undefined' ? window : globalThis);

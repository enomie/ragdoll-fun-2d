/* Ragdoll Fun — level data. Metres; x from the level centre, y from the top (+y down).
 * Every level is equally high (BR.LEVEL_H) and as wide as it likes; the screen shows BR.VIEW_H of that height, the camera scrolls both ways.
 * Upwards: ground, a high-rise, clouds, space, and the ceiling plate that bounces one off (BR.CEILING thick). Sky and facades: scenery.js.
 * The data below is written in metres from the left wall and heights above the ground (box, poly, at). Every corner lies on the grid (BR.GRID, from x = 0 and the ground),
 * so nothing is thinner than one grid step. A steel beam is seen from the side (beam) or from its end (girder, an I).
 * start = where the ragdoll stands (feet), boxes = platforms { x0, y0, x1, y1 }, polys = any other polygon { x: [], y: [] },
 * facades = house fronts behind everything { x0, x1, storeys }, nothing collides with them.
 * mounts = cranes, posts and chains right behind the action { x0, y0, x1, y1, kind }: they take rope anchors; only the weights of the cranes collide (mounts.js).
 * Every box and poly may name its material (`mat`, materials.js; default concrete), a level the material of its floor (`floor`, default earth).
 * signs = caution signs, only drawn (signs.js): sign(name, x, height) on a signpost, plate(name, x, height) bare.
 * spots = test spots { name: { x, y } } besides start: `?spot=<name>` or BR.dev.film starts the ragdoll there (dev.js). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  BR.GRID = 0.25;   // m, the measure everything solid is built in
  BR.BEAM = 4 * BR.GRID; // m, height and width of a steel beam's section; flanges one grid step, web two
  BR.FLOOR = 4 * BR.GRID; // m, thickness of the floor at the bottom of every level
  BR.CEILING = 2;   // m, thickness of the plate at the top
  BR.STOREY = 3;    // m, one storey of a house
  BR.VIEW_H = 4.5 * BR.STOREY; // m of height the screen shows: the one place that sets how big everything looks
  const SKY = 70;   // m from the ground up to the ceiling plate
  BR.LEVEL_H = SKY + BR.CEILING + BR.FLOOR;
  const GROUND = BR.LEVEL_H - BR.FLOOR; // y of the floor
  const WIDTH = 554, LEFT = -WIDTH / 2; // m; LEFT: x of the left wall, where the stations are counted from

  const box = (x0, x1, h0, h1, mat) => ({ x0: LEFT + x0, y0: GROUND - h1, x1: LEFT + x1, y1: GROUND - h0, mat });
  const poly = (x, heights, mat) => ({ x: x.map((v) => LEFT + v), y: heights.map((h) => GROUND - h), mat });
  const at = (x, height) => ({ x: LEFT + x, y: GROUND - height });
  // a caution sign (a name of BR.signs.SIGNS): on a signpost standing at this height, or bare with its lower edge there
  const sign = (name, x, height) => Object.assign(at(x, height || 0), { name, post: true });
  const plate = (name, x, height) => Object.assign(sign(name, x, height), { post: false });
  // all signs of the test ground, one line each
  const signs = [
    sign('helmet', 6),
    sign('load', 23),
    sign('gloves', 67.5),
    sign('slippery', 271),
    sign('goggles', 276.5),
    sign('mask', 299.5),
    sign('ears', 437),
    sign('fire', 462),
  ];
  const block = (x, height, width) => box(x, x + width, 0, height); // a concrete block standing on the floor
  const facade = (x0, x1, storeys) => ({ x0: LEFT + x0, x1: LEFT + x1, storeys });
  const bed = (x0, x1, heap) => ({ x0: LEFT + x0, x1: LEFT + x1, y: GROUND, heap: heap.map(([x, h]) => [LEFT + x, h]) });
  const slab = (x0, x1, top, mat) => box(x0, x1, top - BR.GRID, top, mat); // a floor or balcony, named by its upper side
  const beam = (x0, x1, height) => Object.assign(box(x0, x1, height, height + BR.BEAM, 'metal'), { beam: true }); // a steel beam from the side
  /** A steel beam seen from its end: an I of one section, its lower left corner at (x, height). */
  function girder(x, height) {
    const g = BR.GRID, w = BR.BEAM;
    return Object.assign(poly([0, w, w, w - g, w - g, w, w, 0, 0, g, g, 0].map((v) => x + v), [w, w, w - g, w - g, g, g, 0, 0, g, g, w - g, w - g].map((v) => height + v), 'metal'), { girder: true });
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
  const houses = [...house(446, 456, 10, balconyHolders), ...house(464, 471, 4, balconyHolders)];

  // mounts (mounts.js): what holds the obstacles and takes rope anchors. Heights are those of the lower and upper side.
  const mount = (kind, x0, x1, h0, h1) => Object.assign(box(x0, x1, h0, h1), { kind });
  const post = (x, h0, h1) => mount('post', x, x + 2 * BR.GRID, h0, h1); // a steel post
  const chain = (x, h0, h1) => mount('chain', x, x + BR.GRID, h0, h1);
  const mast = (x, height) => mount('lattice', x, x + 3 * BR.GRID, 0, height);
  const hangs = []; // crane() collects what hangs on a cable from a jib: { x, y (underside of the jib), drop, load }

  /** A tower crane: the mast at x on its foot, the jib (underside at `height`) from `from` to `to`. Mast and jib meet in a slewing ring
   *  and a solid head; above it a peak with a cable to each arm, a cab below the longer arm, a weight at the end of the shorter one. An
   *  arm is at least ARM long, so a mast at an end of its jib gets a counter arm, and arms are cut to COUNTER and JIB. The cables come first: they are drawn behind the steel.
   *  `hang`: a trolley at `at` on the jib with a cable `drop` long and a `load` on it (a LOADS name of mounts.js); it swings. */
  const ARM = 3, COUNTER = 5, JIB = 14; // m: every arm at least ARM; the shorter one at most COUNTER, the longer one at most JIB
  function crane(x, from, to, height, hang) {
    const G = BR.GRID, right = x + 3 * G, mid = x + 1.5 * G, top = height + 2 * G, tip = top + 8 * G;
    from = Math.min(from, x - ARM); to = Math.max(to, right + ARM);
    const rightLonger = to - right >= x - from;
    from = Math.max(from, x - (rightLonger ? COUNTER : JIB)); to = Math.min(to, right + (rightLonger ? JIB : COUNTER));
    const longRight = to - right >= x - from, part = (kind, x0, x1, h0, h1, flip) => Object.assign(mount(kind, x0, x1, h0, h1), { flip });
    const reach = (arm) => Math.round((arm * 2) / 3 / G) * G; // where a cable meets its arm
    const cab = longRight ? [right, right + 4 * G] : [x - 4 * G, x], inset = longRight ? [right + G, right + 3 * G] : [x - 3 * G, x - G];
    // a crane with a trolley is driven from its foot (crane-control.js): a control box on the mast. The trolley runs on the longer arm only,
    // from the cab to the tip; never back over the arm with the weight
    const box = hang && part('console', x, right, 5 * G, 8 * G);
    if (hang) hangs.push({ x: LEFT + hang.at, y: GROUND - height, drop: hang.drop, load: hang.load || 'hook', jib: longRight ? [LEFT + cab[1], LEFT + to] : [LEFT + from, LEFT + cab[0]], foot: [LEFT + x - 2 * G, LEFT + right + 2 * G], box });
    const parts = [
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
    if (box) parts.push(box);
    return parts;
  }

  // material tests at the start: a patch of every material to walk over, then a block of every solid one to climb onto; equal lengths and gaps
  const PATCHES = ['concrete', 'metal', 'wood', 'plastic', 'glass', 'ice', 'mud'], BLOCKS = ['concrete', 'metal', 'wood', 'plastic', 'glass', 'ice', 'earth'];
  const patches = PATCHES.map((mat, i) => box(8 + 8 * i, 14 + 8 * i, 0, 0.25, mat));
  const samples = BLOCKS.map((mat, i) => box(68 + 4 * i, 70 + 4 * i, 0, 1, mat));
  const patchSpots = Object.fromEntries(PATCHES.map((mat, i) => [mat, at(7.5 + 8 * i, 0)])); // right: onto the patch from the earth before it

  const mounts = [
    // over the material tests and the low passage
    ...crane(14.5, 5, 32, 8, { at: 23, drop: 3, load: 'crate' }), ...crane(38.5, 32, 56, 9.5, { at: 50, drop: 2.5, load: 'container' }),
    ...crane(62.5, 56, 80, 8, { at: 74, drop: 2.5, load: 'pipes' }), ...crane(95, 84, 104, 11, { at: 89, drop: 5, load: 'bucket' }),
    post(100, 0, 2), post(103.5, 0, 2), // the low passage
    // floors, slopes, height ladder, falls, loose ground: a jib to hang a rope on over every station, each crane a different one
    ...crane(112, 106, 124, 11, { at: 120, drop: 5, load: 'bucket' }),
    ...crane(124.5, 126, 144, 9, { at: 134, drop: 2, load: 'beam' }), ...crane(159.75, 156, 174, 7, { at: 168, drop: 1.5, load: 'drum' }),
    ...crane(179.5, 177, 194, 10, { at: 186, drop: 3, load: 'crate' }), ...crane(197.5, 196, 214, 9, { at: 205, drop: 3, load: 'toilet' }), ...crane(216.5, 215, 233, 11.5, { at: 226, drop: 4.5, load: 'pipes' }),
    ...crane(236, 234, 247, 10, { at: 246, drop: 1.5, load: 'pallet' }), ...crane(249.5, 249, 266, 8.5, { at: 260, drop: 3, load: 'bucket' }),
    ...crane(271, 268, 284, 10.5, { at: 282, drop: 4, load: 'beam' }), ...crane(287, 285, 300, 8, { at: 297, drop: 2.5, load: 'crate' }),
    // the hopper hangs on the first jib, the scaffold and the slab stand on posts
    ...crane(300.5, 301, 314, 12, { at: 304, drop: 4, load: 'platform' }), chain(309, 7, 12), chain(310.75, 7, 12),
    ...crane(314, 314, 328, 8.5, { at: 316.25, drop: 2, load: 'pallet' }), post(318.5, 0, 6.25), post(323, 0, 6.25), post(328.5, 0, 9.75), post(333, 0, 9.75),
    ...crane(336, 335, 354, 8.5, { at: 338.25, drop: 1, load: 'platform' }), post(340.5, 0, 5), post(353, 0, 5),
    mast(358.5, 11), mast(370.5, 11),
    // anchors for the ropes, on chains
    ...crane(374, 373, 389, 10, { at: 382.5, drop: 1.5, load: 'slab' }), chain(378.25, 8, 10), chain(386.25, 8, 10), ...crane(392, 391, 408, 10, { at: 395, drop: 3, load: 'ball' }),
    // glass: a post under every holder
    post(411.5, 0, 3.75), post(415, 0, 3.75), post(417.5, 0, 7.75), post(424, 0, 7.75), ...crane(413, 410, 428, 11, { at: 426.25, drop: 2, load: 'container' }),
    // town
    ...crane(439, 426, 445, 8, { at: 431, drop: 3.5, load: 'pipes' }),
    // up into the sky: a tower crane per platform, the highest one hangs on the plate
    ...crane(474, 471, 492, 34, { at: 482, drop: 6, load: 'crate' }), ...crane(488, 485, 504, 42, { at: 500, drop: 3, load: 'pallet' }), ...crane(505, 502, 516, 50, { at: 512, drop: 2, load: 'ball' }), ...crane(517, 514, 530, 57, { at: 524, drop: 2, load: 'drum' }), ...crane(529, 526, 542, 64, { at: 536, drop: 2, load: 'slab' }),
    chain(539, 68, SKY), chain(546.75, 68, SKY),
  ];

  // The one level, the test ground: every situation the character has to cope with has a station and a spot next to it.
  // Start at the left wall, the stations follow to the right: materials, the low passage, then from walking to the rope: slopes, height ladder, falls, loose ground,
  // rope, glass, town, sky and space.
  BR.levels = [
    {
      w: WIDTH, h: BR.LEVEL_H, floor: 'earth', start: at(2, 0),
      facades: [facade(446, 456, 10), facade(464, 471, 4)],
      mounts, hangs,
      signs,
      // a heap of sand and a container with a hopper above it (click its flap)
      sand: [bed(302, 307.75, [[302, 0.25], [305, 1.75], [307.5, 0]]), bed(308, 312, [[308, 0.75], [312, 0.75]])],
      hoppers: [{ x: LEFT + 310, y: GROUND - 5, bed: 1, amount: 4 }],
      boxes: [
        ...patches, ...samples,
        // crouch: a low passage, too low to walk through upright and too high above to get onto
        box(100, 104, 1.5, 6, 'wood'),
        // slopes: stairs
        box(106, 106.75, 0, 0.25), box(106.75, 107.5, 0, 0.5),
        // height ladder (starts with the girder, see polys): the post, then blocks up to one that is too high
        box(165, 165.5, 0, 1.5), block(172, 2, 3), block(181, 2.5, 3), block(190, 3, 3), block(199, 3.75, 3), block(208, 4.5, 3),
        // falls: walk off to the right
        block(218, 2, 4), block(230, 3, 4), block(242, 5, 4),
        // loose ground: the block at the end of the ice ramp, the deep mud hole (only the rope gets one out), the sand container
        block(279, 2, 5),
        box(293, 296, 0, 1, 'mud'), box(296, 298, 0, 1, 'earth'),
        box(307.75, 308, 0, 1.25, 'metal'), box(312, 312.25, 0, 1.25, 'metal'),
        // rope: scaffold to climb onto, a floor slab the rope bends around, a crane beam, a mud pit to swing across
        slab(318, 326, 6.5, 'metal'), slab(328, 334, 10, 'metal'),
        box(340, 354, 5, 5.5), beam(358, 372, 11),
        box(397, 405, 0, 1, 'mud'), box(405, 407, 0, 1, 'earth'),
        // glass
        pane(412, 415, 4.5), pane(418, 424, 8.5),
        // town
        ...houses,
        beam(456, 464, 17), // between the two houses
        // up in the sky and in space
        slab(486, 498, 37, 'metal'), slab(502, 510, 45, 'metal'), slab(514, 522, 52, 'metal'), slab(526, 534, 58, 'metal'), slab(538, 548, 68, 'metal'),
      ],
      polys: [
        poly([107.5, 108.25, 111.25, 107.5], [0.75, 0.75, 0, 0]), // top stair and a gentle way down
        poly([115, 121, 121], [0, 0, 3.25]), // slope
        poly([126, 132, 132, 129], [0, 0, 2.75, 2.75]), // steep ramp with a plateau
        poly([137, 142, 139.5], [0, 0, 4]), // spike: too steep to stand on, climbed over on all fours
        girder(158, 0), // a steel beam end on: the lowest step of the ladder
        poly([251, 254, 255, 257], [0, 3.5, 3.5, 0], 'earth'), // steep bank of earth, climbed on all fours
        poly([258, 262, 263.5, 268], [0, 1.75, 1.75, 0], 'earth'), // heap of excavated earth
        poly([274, 279, 279], [0, 2, 0], 'ice'), // ice ramp
        poly([290, 292, 293, 293], [0, 1, 1, 0], 'earth'), // the near bank of the hole
        poly([145, 150, 153, 153], [0, 3, 3, 0], 'plastic'), // plastic slope with a plateau, off its end
        girder(378, 7), girder(386, 7), // two anchors for two ropes
        poly([394, 396, 397, 397], [0, 1, 1, 0], 'earth'), girder(400.5, 9), // the near bank of the pit and the anchor above it
        ...holders(412, 415, 4.5), ...holders(418, 424, 8.5), ...balconyHolders,
      ],
      spots: {
        ...patchSpots,
        earth: at(63.5, 0),
        samples: at(66.5, 0), // right and jump: block by block
        crouch: at(99, 0), // right and down: crouch through the low passage
        chute: at(143.5, 0), // right: up the plastic slope on all fours and off its end
        stairs: at(105.5, 0), // right: up the stairs and down the gentle side
        slope: at(114, 0), // right: up the slope and off its end
        ramp: at(125.25, 0), // right: up the steep ramp onto the plateau
        spike: at(140.25, 6.5), // falls onto the flank of the spike
        girder: at(156.5, 0), // right: against the steel beam
        post: at(163.5, 0), // right: against the post
        wall: at(170.5, 0), // right and jump: catch the edge of the block and pull up
        block25: at(179.75, 0),
        block3: at(188.75, 0),
        block375: at(197.75, 0), // the highest edge a jump catches
        tooHigh: at(206.75, 0),
        ledge: at(220, 2), // right: off the edge, onto the feet
        fall3: at(232, 3),
        fall5: at(244, 5), // right: off the edge, goes limp
        bank: at(249.75, 0), // right: up the steep earth on all fours
        hole: at(292.5, 1), // right: off the bank into the deep mud
        sand: at(303.5, 0.8), // on the heap
        container: at(310, 0.6), // in the sand under the hopper
        rope: at(326.75, 0), // hang a rope above the scaffold's edge and climb up (Arrow Up)
        wrap: at(337, 0), // a rope over the floor slab bends around its corners
        twoRopes: at(382.5, 0),
        swing: at(395.5, 1), // swing across the pit
        drop: at(421, 13.4), // falls onto the glass platform and breaks it
        tower: at(441, 0), // at the foot of the high-rise
        roof: at(451, 30.5),
        sky: at(492, 37),
        space: at(518, 52),
        ceiling: at(543, 68), // jump: the plate throws one back
      },
    },
  ];

  /** All shapes of a level as polygons with their material: every platform box, then the level's polys. Needs materials.js. */
  BR.shapesOf = function (level) {
    const shape = (polygon, source) => {
      polygon.beam = !!source.beam; polygon.girder = !!source.girder;
      return BR.obstacles.of(polygon, source.mat);
    };
    return level.boxes.map((b) => shape(BR.polygon.box(b), b)).concat((level.polys || []).map((q) => shape(BR.polygon.make(q.x, q.y), q)));
  };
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

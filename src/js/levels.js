/* Ragdoll Fun — level data. Metres; x from the level centre, y from the top (+y down).
 * Every level is equally high (BR.LEVEL_H) and as wide as it likes; the screen shows BR.VIEW_H of that height, the camera scrolls both ways.
 * Upwards: ground, a high-rise, clouds, space, and the ceiling plate that bounces one off (BR.CEILING thick). Sky and facades: scenery.js.
 * The data below is written in heights above the ground (box, poly, at). Every corner lies on the grid (BR.GRID, from x = 0 and the ground),
 * so nothing is thinner than one grid step. A steel beam is seen from the side (beam) or from its end (girder, an I).
 * start = where the ragdoll stands (feet), boxes = platforms { x0, y0, x1, y1 }, polys = any other polygon { x: [], y: [] },
 * facades = house fronts behind everything { x0, x1, storeys }, nothing collides with them.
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

  const box = (x0, x1, h0, h1, mat) => ({ x0, y0: GROUND - h1, x1, y1: GROUND - h0, mat });
  const poly = (x, heights, mat) => ({ x, y: heights.map((h) => GROUND - h), mat });
  const at = (x, height) => ({ x, y: GROUND - height });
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
    const boxes = [slab(x0 - 0.5, x1 + 0.5, storeys * BR.STOREY + 0.5)];
    for (let k = 1; k < storeys; k++) {
      const left = k % 2 === 1;
      const from = left ? x0 - 2 : x1, mat = k % 4 === 0 ? 'glass' : k % 3 === 0 ? 'metal' : undefined;
      boxes.push((mat === 'glass' ? pane : slab)(from, from + 2, k * BR.STOREY, mat));
      if (mat === 'glass') girders.push(...holders(from, from + 2, k * BR.STOREY));
    }
    return boxes;
  }

  const balconyHolders = []; // house() collects the girders of its glass balconies here (polys, not boxes)
  const houses = [...house(8, 18, 10, balconyHolders), ...house(26, 33, 4, balconyHolders)];

  // The one level, the test ground: every situation the character has to cope with has a place and a spot next to it.
  // From left to right: sand yard, materials yard (construction site), the town with the high-rise, the obstacle course. Above: sky and space.
  BR.levels = [
    {
      w: 200, h: BR.LEVEL_H, floor: 'earth', start: at(0, 0),
      facades: [{ x0: 8, x1: 18, storeys: 10 }, { x0: 26, x1: 33, storeys: 4 }],
      // left end: a heap of sand and a container with a hopper above it (click its flap)
      sand: [{ x0: -100, x1: -94.25, y: GROUND, heap: [[-100, 0.25], [-97, 1.75], [-94.5, 0]] }, { x0: -94, x1: -90, y: GROUND, heap: [[-94, 0.75], [-90, 0.75]] }],
      hoppers: [{ x: -92, y: GROUND - 5, bed: 1, amount: 4 }],
      boxes: [
        // materials yard
        slab(-91, -83, 9.5),
        box(-94.25, -94, 0, 1.25, 'metal'), box(-90, -89.75, 0, 1.25, 'metal'), // walls of the sand container
        slab(-80, -72, 6.5, 'metal'), slab(-70, -64, 10, 'metal'), // scaffold
        box(-62, -48, 5, 5.5), // floor slab of the building shell
        pane(-46, -40, 8.5),
        pane(-83, -80, 4.5),
        beam(-36, -22, 11), // crane beam
        box(-76, -75.5, 0, 1.5, 'metal'), // post
        // patches to walk over
        box(-86, -80, 0, 0.25), box(-72, -66, 0, 0.25, 'metal'), box(-65, -59, 0, 0.25, 'glass'),
        box(-44, -37, 0, 0.25, 'mud'), box(-35, -26, 0, 0.25, 'ice'),
        box(-21, -16, 0, 2), // concrete block at the end of the ice ramp
        box(-11, -8, 0, 1, 'mud'), // deep mud hole: only the rope gets one out
        box(-8, -6, 0, 1, 'earth'), // its far bank
        // town
        ...houses,
        beam(18, 26, 17), // between the two houses
        // obstacle course
        box(42, 51, 9.75, 10.25), box(57, 65, 6, 6.5), box(71, 80, 8.25, 8.75),
        box(47, 47.5, 0, 1.5), // post: a narrow obstacle to drape over
        box(60, 60.75, 0, 0.25), box(60.75, 61.5, 0, 0.5), // stairs
        // up in the sky and in space
        slab(20, 32, 37, 'metal'), slab(-14, -6, 45, 'metal'), slab(-42, -34, 52, 'metal'), slab(36, 44, 58, 'metal'), slab(-2, 8, 68, 'metal'),
      ],
      polys: [
        ...holders(-46, -40, 8.5), ...holders(-83, -80, 4.5), ...balconyHolders,
        poly([-56, -52, -50.5, -46], [0, 1.75, 1.75, 0], 'earth'), // heap of excavated earth
        poly([-26, -21, -21], [0, 2, 0], 'ice'), // ice ramp
        poly([-14, -12, -11, -11], [0, 1, 1, 0], 'earth'), // the near bank of the hole
        girder(-4, 0), girder(-3, 7), // steel beams end on: one to climb onto, one in the air for the rope
        poly([61.5, 62.25, 65.25, 61.5], [0.75, 0.75, 0, 0]), // top stair and a gentle way down
        poly([53, 59, 59], [0, 0, 3.25]), // slope
        poly([66, 71, 68.5], [0, 0, 4]), // spike: too steep to stand on
        poly([73, 79, 79, 76], [0, 0, 2.75, 2.75]), // steep ramp with a plateau
      ],
      spots: {
        sand: at(-98.5, 0.8), // on the heap
        container: at(-92, 0.6), // in the sand under the hopper
        concrete: at(-87.5, 0), // right: onto each patch from the earth next to it
        metal: at(-73.5, 0),
        glass: at(-65.5, 0),
        earth: at(-57, 0),
        mud: at(-45, 0),
        drop: at(-43, 13.4), // falls onto the glass platform and breaks it
        ice: at(-35.5, 0),
        hole: at(-11.5, 1), // right: off the bank into the deep mud
        tower: at(3, 0), // at the foot of the high-rise
        roof: at(13, 30.5),
        girder: at(-1.5, 0), // left: against the steel beam
        sky: at(26, 37),
        space: at(-38, 52),
        ceiling: at(3, 68), // jump: the plate throws one back
        stairs: at(59.5, 0), // right: up the stairs and down the gentle side
        slope: at(52, 0), // right: up the slope and off its end
        ramp: at(72.25, 0), // right: up the steep ramp onto the plateau
        post: at(49, 0), // left: against the post
        wall: at(-15.25, 0), // left and jump: catch the edge of the concrete block and pull up
        rope: at(-71.25, 0.25), // hang a rope above the scaffold's edge and climb up (Arrow Up)
        ledge: at(63.5, 6.5), // right: off the edge
        spike: at(69.25, 6.5), // falls onto the flank of the spike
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

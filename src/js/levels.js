/* Ragdoll Fun — level data. Metres; x from the level centre, y from the top (+y down).
 * Every level is equally high (BR.LEVEL_H) and as wide as it likes; the screen shows BR.VIEW_H of that height, the camera scrolls both ways.
 * Upwards: ground, a high-rise, clouds, space, and the ceiling plate that bounces one off (BR.CEILING thick). Sky and facades: scenery.js.
 * The data below is written in heights above the ground (box, poly, at).
 * start = where the ragdoll stands (feet), boxes = platforms { x0, y0, x1, y1 }, polys = any other polygon { x: [], y: [] },
 * facades = house fronts behind everything { x0, x1, storeys }, nothing collides with them.
 * Every box and poly may name its material (`mat`, materials.js; default concrete), a level the material of its floor (`floor`, default earth).
 * spots = test spots { name: { x, y } } besides start: `?spot=<name>` or BR.dev.film starts the ragdoll there (dev.js). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  BR.FLOOR = 0.6;   // m, thickness of the floor at the bottom of every level
  BR.CEILING = 2;   // m, thickness of the plate at the top
  BR.STOREY = 3;    // m, one storey of a house
  BR.VIEW_H = 4.5 * BR.STOREY; // m of height the screen shows: the one place that sets how big everything looks
  const SKY = 70;   // m from the ground up to the ceiling plate
  BR.LEVEL_H = SKY + BR.CEILING + BR.FLOOR;
  const GROUND = BR.LEVEL_H - BR.FLOOR; // y of the floor

  const box = (x0, x1, h0, h1, mat) => ({ x0, y0: GROUND - h1, x1, y1: GROUND - h0, mat });
  const poly = (x, heights, mat) => ({ x, y: heights.map((h) => GROUND - h), mat });
  const at = (x, height) => ({ x, y: GROUND - height });
  const slab = (x0, x1, top, mat) => box(x0, x1, top - 0.3, top, mat); // a floor or balcony, named by its upper side

  /** A house front with a balcony per storey, left and right in turn, and a roof to stand on. */
  function house(x0, x1, storeys) {
    const boxes = [slab(x0 - 0.4, x1 + 0.4, storeys * BR.STOREY + 0.4)];
    for (let k = 1; k < storeys; k++) {
      const left = k % 2 === 1;
      boxes.push(slab(left ? x0 - 2 : x1, left ? x0 : x1 + 2, k * BR.STOREY, k % 4 === 0 ? 'glass' : k % 3 === 0 ? 'metal' : undefined));
    }
    return boxes;
  }

  // The one level, the test ground: every situation the character has to cope with has a place and a spot next to it.
  // From left to right: sand yard, materials yard (construction site), the town with the high-rise, the obstacle course. Above: sky and space.
  BR.levels = [
    {
      w: 200, h: BR.LEVEL_H, floor: 'earth', start: at(0, 0),
      facades: [{ x0: 8, x1: 18, storeys: 10 }, { x0: 26, x1: 33, storeys: 4 }],
      // left end: a heap of sand and a container with a hopper above it (click its flap)
      sand: [{ x0: -100, x1: -94.1, y: GROUND, heap: [[-100, 0.3], [-97, 1.7], [-94.4, 0]] }, { x0: -93.8, x1: -90.2, y: GROUND, heap: [[-93.8, 0.7], [-90.2, 0.7]] }],
      hoppers: [{ x: -92, y: GROUND - 4.9, bed: 1, amount: 4 }],
      boxes: [
        // materials yard
        slab(-91, -83, 9.4),
        box(-94.1, -93.8, 0, 1.2, 'metal'), box(-90.2, -89.9, 0, 1.2, 'metal'), // walls of the sand container
        slab(-80, -72, 6.4, 'metal'), slab(-70, -64, 9.9, 'metal'), // scaffold
        box(-62, -48, 4.9, 5.4), // floor slab of the building shell
        slab(-46, -40, 8.4, 'glass'),
        box(-83, -80.3, 3.95, 4.4, 'glass'),
        box(-36, -22, 11, 11.4, 'metal'), // crane beam
        box(-76, -75.4, 0, 1.6, 'metal'), // post
        // patches to walk over
        box(-86, -80, 0, 0.15), box(-72, -66, 0, 0.15, 'metal'), box(-65, -59, 0, 0.15, 'glass'),
        box(-44, -37, 0, 0.15, 'mud'), box(-35, -26, 0, 0.15, 'ice'),
        box(-21, -16, 0, 2), // concrete block at the end of the ice ramp
        box(-11, -8, 0, 1, 'mud'), // deep mud hole: only the rope gets one out
        box(-8, -6, 0, 1, 'earth'), // its far bank
        // town
        ...house(8, 18, 10), ...house(26, 33, 4),
        // obstacle course
        box(42, 51, 9.8, 10.4), box(57, 65, 5.8, 6.4), box(71, 80, 8.3, 8.9),
        box(47, 47.6, 0, 1.6), // post: a narrow obstacle to drape over
        box(60, 60.8, 0, 0.25), box(60.8, 61.6, 0, 0.5), // stairs
        // up in the sky and in space
        slab(20, 32, 37, 'metal'), slab(-14, -6, 45, 'metal'), slab(-42, -34, 52, 'metal'), slab(36, 44, 58, 'metal'), slab(-2, 8, 68, 'metal'),
      ],
      polys: [
        poly([-56, -52, -50.5, -46], [0, 1.8, 1.8, 0], 'earth'), // heap of excavated earth
        poly([-26, -21, -21], [0, 2, 0], 'ice'), // ice ramp
        poly([-14, -12, -11, -11], [0, 1, 1, 0], 'earth'), // the near bank of the hole
        poly([61.6, 62.4, 65.4, 61.6], [0.75, 0.75, 0, 0]), // top stair and a gentle way down
        poly([53, 59, 59], [0, 0, 3.2]), // slope
        poly([66, 71, 68.5], [0, 0, 4]), // spike: too steep to stand on
        poly([73, 79, 79, 76], [0, 0, 2.8, 2.8]), // steep ramp with a plateau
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
        roof: at(13, 30.4),
        sky: at(26, 37),
        space: at(-38, 52),
        ceiling: at(3, 68), // jump: the plate throws one back
        stairs: at(59.4, 0), // right: up the stairs and down the gentle side
        slope: at(52, 0), // right: up the slope and off its end
        ramp: at(72.2, 0), // right: up the steep ramp onto the plateau
        post: at(49, 0), // left: against the post
        ledge: at(63.5, 6.4), // right: off the edge
        spike: at(69.3, 6.4), // falls onto the flank of the spike
      },
    },
  ];

  /** All shapes of a level as polygons with their material: every platform box, then the level's polys. Needs materials.js. */
  BR.shapesOf = function (level) {
    const shape = (polygon, source) => {
      const m = BR.materials[(polygon.mat = source.mat || 'concrete')];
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

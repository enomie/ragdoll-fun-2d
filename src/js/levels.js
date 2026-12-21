/* Ragdoll Fun — level data. Metres; x from the level centre, y from the top (+y down).
 * w, h = level size. The height always maps to the screen height (zoom = screen height / h), a wider level scrolls horizontally.
 * start = where the ragdoll stands (feet), boxes = platforms { x0, y0, x1, y1 }, polys = any other polygon { x: [], y: [] }.
 * Every box and poly may name its material (`mat`, materials.js; default concrete), a level the material of its floor (`floor`, default earth).
 * spots = test spots { name: { x, y } } besides start: `?spot=<name>` or BR.dev.film starts the ragdoll there (dev.js). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  BR.FLOOR = 0.6; // m, thickness of the floor at the bottom of every level

  BR.levels = [
    // The first level is also the test ground: it has every situation the character has to cope with, each with a spot next to it.
    {
      w: 40, h: 16, start: { x: -17, y: 5 },
      boxes: [
        { x0: -20, y0: 5, x1: -11, y1: 5.6 }, { x0: -5, y0: 9, x1: 3, y1: 9.6 }, { x0: 9, y0: 6.5, x1: 18, y1: 7.1 },
        { x0: -15, y0: 13.8, x1: -14.4, y1: 15.4 }, // post: a narrow obstacle to drape over
        { x0: -2, y0: 15.15, x1: -1.2, y1: 15.4 }, { x0: -1.2, y0: 14.9, x1: -0.4, y1: 15.4 }, // stairs
      ],
      polys: [
        { x: [-0.4, 0.4, 3.4, -0.4], y: [14.65, 14.65, 15.4, 15.4] }, // top stair and a gentle way down
        { x: [-9, -3, -3], y: [15.4, 15.4, 12.2] }, // slope
        { x: [4, 9, 6.5], y: [15.4, 15.4, 11.4] }, // spike: too steep to stand on
        { x: [11, 17, 17, 14], y: [15.4, 15.4, 12.6, 12.6] }, // steep ramp with a plateau
      ],
      spots: {
        stairs: { x: -2.6, y: 15.4 }, // right: up the stairs and down the gentle side
        slope: { x: -10, y: 15.4 }, // right: up the slope and off its end
        ramp: { x: 10.2, y: 15.4 }, // right: up the steep ramp onto the plateau
        post: { x: -13, y: 15.4 },  // left: against the post
        ledge: { x: 1.5, y: 9 },    // right: off the edge
        spike: { x: 7.3, y: 9 },    // falls onto the flank of the spike
      },
    },
    { w: 24, h: 13, start: { x: -9, y: 4 }, boxes: [{ x0: -12, y0: 4, x1: -5, y1: 4.6 }, { x0: 2, y0: 7, x1: 9, y1: 7.6 }], polys: [{ x: [-4, 2, 2], y: [12.4, 12.4, 8.6] }] },
    { w: 70, h: 24, start: { x: -32, y: 6 }, boxes: [{ x0: -35, y0: 6, x1: -26, y1: 6.6 }, { x0: -18, y0: 10, x1: -8, y1: 10.6 }, { x0: 0, y0: 14, x1: 12, y1: 14.6 }, { x0: 18, y0: 9, x1: 28, y1: 9.6 }] },
    // Construction site: every material to stand on, on the ground and up in the building. Thin slabs on the floor are patches to walk over.
    {
      w: 96, h: 18, start: { x: -37, y: 8 }, floor: 'earth',
      // left end: a heap of sand and a container with a hopper above it (click its flap)
      sand: [{ x0: -48, x1: -42.1, y: 17.4, heap: [[-48, 0.3], [-45, 1.7], [-42.4, 0]] }, { x0: -41.8, x1: -38.2, y: 17.4, heap: [[-41.8, 0.7], [-38.2, 0.7]] }],
      hoppers: [{ x: -40, y: 12.5, bed: 1, amount: 4 }],
      boxes: [
        { x0: -39, y0: 8, x1: -31, y1: 8.6 },
        { x0: -42.1, y0: 16.2, x1: -41.8, y1: 17.4, mat: 'metal' }, { x0: -38.2, y0: 16.2, x1: -37.9, y1: 17.4, mat: 'metal' }, // walls of the sand container
        { x0: -28, y0: 11, x1: -20, y1: 11.3, mat: 'metal' }, // scaffold
        { x0: -18, y0: 7.5, x1: -12, y1: 7.8, mat: 'metal' },
        { x0: -10, y0: 12, x1: 4, y1: 12.5 }, // floor slab of the building shell
        { x0: 6, y0: 9, x1: 12, y1: 9.3, mat: 'glass' },
        { x0: -31, y0: 13, x1: -28.3, y1: 13.45, mat: 'glass' }, // below the start: walking off the right end falls through it
        { x0: 16, y0: 6, x1: 30, y1: 6.4, mat: 'metal' }, // crane beam
        { x0: -24, y0: 15.8, x1: -23.4, y1: 17.4, mat: 'metal' }, // post
        { x0: -34, y0: 17.25, x1: -28, y1: 17.4 }, // concrete
        { x0: -20, y0: 17.25, x1: -14, y1: 17.4, mat: 'metal' }, // steel plate
        { x0: -13, y0: 17.25, x1: -7, y1: 17.4, mat: 'glass' }, // pane lying on the ground
        { x0: 8, y0: 17.25, x1: 15, y1: 17.4, mat: 'mud' },
        { x0: 17, y0: 17.25, x1: 26, y1: 17.4, mat: 'ice' },
        { x0: 31, y0: 15.4, x1: 36, y1: 17.4 }, // concrete block at the end of the ice ramp
        { x0: 41, y0: 16.4, x1: 44, y1: 17.4, mat: 'mud' }, // deep mud hole: only the rope gets one out
        { x0: 44, y0: 16.4, x1: 46, y1: 17.4, mat: 'earth' }, // its far bank
      ],
      polys: [
        { x: [-4, 0, 1.5, 6], y: [17.4, 15.6, 15.6, 17.4], mat: 'earth' }, // heap of excavated earth
        { x: [26, 31, 31], y: [17.4, 15.4, 17.4], mat: 'ice' }, // ice ramp
        { x: [38, 40, 41, 41], y: [17.4, 16.4, 16.4, 17.4], mat: 'earth' }, // the near bank of the hole
      ],
      spots: {
        concrete: { x: -35.5, y: 17.4 }, // right: onto each patch from the earth next to it
        metal: { x: -21.5, y: 17.4 },
        glass: { x: -13.5, y: 17.4 },
        earth: { x: -5, y: 17.4 },
        mud: { x: 7, y: 17.4 },
        ice: { x: 16.5, y: 17.4 },
        sand: { x: -46.5, y: 16.6 }, // on the heap
        container: { x: -40, y: 16.8 }, // in the sand under the hopper
        drop: { x: 9, y: 4 }, // falls onto the glass platform and breaks it
        hole: { x: 40.5, y: 16.4 }, // right: off the bank into the deep mud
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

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
      w: 80, h: 18, start: { x: -37, y: 8 }, floor: 'earth',
      boxes: [
        { x0: -39, y0: 8, x1: -31, y1: 8.6 },
        { x0: -28, y0: 11, x1: -20, y1: 11.3, mat: 'metal' }, // scaffold
        { x0: -18, y0: 7.5, x1: -12, y1: 7.8, mat: 'metal' },
        { x0: -10, y0: 12, x1: 4, y1: 12.5 }, // floor slab of the building shell
        { x0: 6, y0: 9, x1: 12, y1: 9.3, mat: 'glass' },
        { x0: 16, y0: 6, x1: 30, y1: 6.4, mat: 'metal' }, // crane beam
        { x0: -24, y0: 15.8, x1: -23.4, y1: 17.4, mat: 'metal' }, // post
        { x0: -34, y0: 17.25, x1: -28, y1: 17.4 }, // concrete
        { x0: -20, y0: 17.25, x1: -14, y1: 17.4, mat: 'metal' }, // steel plate
        { x0: -13, y0: 17.25, x1: -7, y1: 17.4, mat: 'glass' }, // pane lying on the ground
        { x0: 8, y0: 17.25, x1: 15, y1: 17.4, mat: 'mud' },
        { x0: 17, y0: 17.25, x1: 26, y1: 17.4, mat: 'ice' },
        { x0: 31, y0: 15.4, x1: 36, y1: 17.4 }, // concrete block at the end of the ice ramp
      ],
      polys: [
        { x: [-4, 0, 1.5, 6], y: [17.4, 15.6, 15.6, 17.4], mat: 'earth' }, // heap of excavated earth
        { x: [26, 31, 31], y: [17.4, 15.4, 17.4], mat: 'ice' }, // ice ramp
      ],
      spots: {
        concrete: { x: -35.5, y: 17.4 }, // right: onto each patch from the earth next to it
        metal: { x: -21.5, y: 17.4 },
        glass: { x: -13.5, y: 17.4 },
        earth: { x: -5, y: 17.4 },
        mud: { x: 7, y: 17.4 },
        ice: { x: 16.5, y: 17.4 },
      },
    },
  ];

  /** All obstacles of a level as polygons with their material: every platform box, then the level's polys. */
  BR.shapesOf = function (level) {
    const shape = (polygon, source) => { polygon.mat = source.mat || 'concrete'; return polygon; };
    return level.boxes.map((b) => shape(BR.polygon.box(b), b)).concat((level.polys || []).map((q) => shape(BR.polygon.make(q.x, q.y), q)));
  };

  /** y of the surface under x for something at height y: the highest obstacle top below it, else floorY. */
  BR.groundUnder = function (shapes, floorY, x, y) {
    let g = floorY;
    for (let k = 0; k < shapes.length; k++) { const s = BR.polygon.surfaceY(shapes[k], x, y - 0.4); if (s < g) g = s; }
    return g;
  };
})(typeof window !== 'undefined' ? window : globalThis);

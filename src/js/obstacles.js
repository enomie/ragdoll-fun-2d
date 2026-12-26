/* Ragdoll Fun — obstacles: the one place that makes a polygon into a thing of a material, and keeps the lists of what is in a world.
 * Needs materials.js. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  /** Give a polygon its material (materials.js, default concrete) and what that means for the body. Returns the polygon. */
  function of(polygon, mat) {
    const m = BR.materials[(polygon.mat = mat || 'concrete')];
    if (m.soft) polygon.drag = m.drag; else { polygon.friction = m.friction; polygon.bounce = m.bounce; polygon.breakSpeed = m.breakSpeed || 0; }
    return polygon;
  }

  const without = (list, item) => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); };

  /** The lists of a world, from the shapes of a level and the obstacles that only the body meets (weights and decks of the cranes):
   *  `shapes` what is drawn, `solids` what the body and the ropes collide with, `walk` what the body collides with (solids and those),
   *  `soft` what one wades in. The arrays stay the same ones: add and remove change them in place. */
  function make(shapes, bodyOnly) {
    const isSoft = (p) => !!BR.materials[p.mat].soft;
    const solids = shapes.filter((p) => !isSoft(p)), soft = shapes.filter(isSoft), walk = solids.concat(bodyOnly || []);
    return {
      shapes, solids, soft, walk,
      /** A new obstacle while the game runs. */
      add: function (p) { shapes.push(p); if (isSoft(p)) soft.push(p); else { solids.push(p); walk.push(p); } },
      /** Gone for good, from whichever list it is in. */
      remove: function (p) { without(shapes, p); without(solids, p); without(soft, p); without(walk, p); },
      /** The body passes through one for a while (hide), and meets it again (show). */
      hide: function (p) { without(walk, p); },
      show: function (p) { walk.push(p); },
    };
  }

  BR.obstacles = { of, make };
})(typeof window !== 'undefined' ? window : globalThis);

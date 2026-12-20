/* Ragdoll Fun — compatibility fallbacks for older phone browsers (loaded right after the palette). */
(function (root) {
  'use strict';
  const proto = root.CanvasRenderingContext2D && root.CanvasRenderingContext2D.prototype;
  if (proto && !proto.roundRect) {
    proto.roundRect = function (x, y, w, h, r) {
      r = Math.max(0, Math.min((typeof r === 'number' ? r : 0), Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y);
      this.arcTo(x + w, y, x + w, y + h, r);
      this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r);
      this.arcTo(x, y, x + w, y, r);
      this.closePath();
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);

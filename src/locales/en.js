/* English strings: the source language. Keys are dot-separated, lowercase, by area. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  (BR.locales = BR.locales || {}).en = {
    'app.title': 'Ragdoll Fun',
    'hud.reset': 'Reset',
    'hud.cut': 'Cut rope',
    'hud.attach': 'Attach rope',
    'hud.hint': 'Drag the ragdoll',
  };
})(typeof window !== 'undefined' ? window : globalThis);

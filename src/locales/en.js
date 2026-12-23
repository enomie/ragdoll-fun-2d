/* English strings: the source language. Keys are dot-separated, lowercase, by area. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  (BR.locales = BR.locales || {}).en = {
    'app.title': 'Ragdoll Fun',
    'hud.reset': 'Reset',
    'hud.cutRight': 'Cut right rope',
    'hud.cutLeft': 'Cut left rope',
    'hud.attach': 'Attach rope',
    'hud.cancel': 'Cancel',
    'hud.elastic': 'Elastic rope',
    'hud.normal': 'Normal rope',
    'hud.soundOn': 'Sound on',
    'hud.soundOff': 'Sound off',
    'hud.aim': 'Click on a crane, post, chain or house to anchor the rope',
    'hud.hint': 'Drag the ragdoll',
  };
})(typeof window !== 'undefined' ? window : globalThis);

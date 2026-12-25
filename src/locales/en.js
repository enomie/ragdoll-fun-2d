/* English strings: the source language. Keys are dot-separated, lowercase, by area. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  (BR.locales = BR.locales || {}).en = {
    'app.title': 'Ragdoll Fun',
    'hud.reset': 'Reset',
    'hud.walkLeft': 'Walk left',
    'hud.walkRight': 'Walk right',
    'hud.jump': 'Jump / climb up',
    'hud.crouch': 'Crouch / climb down',
    'hud.cutRight': 'Cut right rope',
    'hud.cutLeft': 'Cut left rope',
    'hud.attachRight': 'Attach right rope',
    'hud.attachLeft': 'Attach left rope',
    'hud.cancel': 'Cancel',
    'hud.shortRight': 'R',
    'hud.shortLeft': 'L',
    'hud.elastic': 'Elastic rope',
    'hud.normal': 'Normal rope',
    'hud.soundOn': 'Sound on',
    'hud.soundOff': 'Sound off',
    'hud.fullscreenOn': 'Fullscreen',
    'hud.fullscreenOff': 'Leave fullscreen',
    'screen.install': 'For the whole screen: tap Share, then “Add to Home Screen”, and start the game from there. Tap to close.',
    'screen.turn': 'Please turn your device to landscape.',
    'hud.craneOn': 'Crane control on',
    'hud.craneOff': 'Crane control off',
  };
})(typeof window !== 'undefined' ? window : globalThis);

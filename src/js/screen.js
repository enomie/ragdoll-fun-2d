/* Ragdoll Fun — the screen around the game: fullscreen, landscape only on touch devices, and the browser and system controls that
 * would get in the way. The game is immersive in fullscreen or as an installed app; then more is locked (shortcuts, keys, sleep, back).
 * Every browser feature used here is optional: what a browser lacks is left out. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const doc = root.document, nav = root.navigator || {};
  const media = (query) => (root.matchMedia ? root.matchMedia(query) : null);
  const matches = (query) => { const m = media(query); return !!m && m.matches; };
  const PORTRAIT = '(pointer: coarse) and (orientation: portrait)'; // a touch device held upright
  const ZOOM_KEYS = ['+', '-', '=', '0'];
  const BROWSER_KEYS = /^F[1-7]$/; // help, search, reload, caret; F11 (the browser's fullscreen) and F12 (developer tools) stay
  const installed = matches('(display-mode: standalone), (display-mode: fullscreen)') || nav.standalone === true; // as loaded

  const fullscreenElement = () => !!doc && !!(doc.fullscreenElement || doc.webkitFullscreenElement);
  const immersive = () => installed || fullscreenElement();
  const blocked = () => matches(PORTRAIT);

  /** Whether the browser must not act on this key: zoom always, its other shortcuts while immersive. */
  function swallows(e, full) {
    const command = e.ctrlKey || e.metaKey;
    if (command && ZOOM_KEYS.indexOf(e.key) >= 0) return true;
    return full && (command || e.altKey || BROWSER_KEYS.test(e.key));
  }

  /** A promise of an optional feature may be missing or be refused; both are fine. */
  function attempt(call) {
    try { const p = call(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* not supported */ }
  }

  BR.screen = { blocked, immersive, swallows, relabel: () => {} }; // relabel: after a change of language
  if (!doc || !doc.getElementById) return;

  const el = doc.documentElement, button = doc.getElementById('btn-fullscreen');
  const turnNotice = doc.getElementById('turn-notice'), installHint = doc.getElementById('install-hint');
  const request = el.requestFullscreen || el.webkitRequestFullscreen;
  const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  const supported = !!request && !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
  const hintOnly = !supported && nav.standalone === false; // an iPhone in the browser: only the home screen gives the whole screen

  function toggle() {
    if (hintOnly) { installHint.hidden = !installHint.hidden; return; }
    if (!supported) return;
    if (fullscreenElement()) attempt(() => exit.call(doc));
    else attempt(() => request.call(el, { navigationUI: 'hide' }));
  }

  function updateButton() {
    const on = fullscreenElement();
    button.classList.toggle('active', on);
    button.title = BR.t(on ? 'hud.fullscreenOff' : 'hud.fullscreenOn');
    button.setAttribute('aria-label', button.title);
    button.hidden = !(supported || hintOnly) || (installed && matches('(pointer: coarse)'));
  }

  // the display stays on while immersive (the browser drops the lock when the page is hidden)
  let awake = null, asking = false;
  function stayAwake() {
    if (!nav.wakeLock || asking || awake || doc.hidden || !immersive()) return;
    asking = true;
    nav.wakeLock.request('screen').then((lock) => {
      asking = false;
      if (!immersive()) { attempt(() => lock.release()); return; }
      awake = lock; lock.addEventListener('release', () => { awake = null; });
    }, () => { asking = false; });
  }

  function changed() {
    const on = fullscreenElement();
    // keyboard lock (Chrome, Edge): Escape and the browser's shortcuts reach the game, holding Escape leaves
    if (nav.keyboard && nav.keyboard.lock) attempt(() => (on ? nav.keyboard.lock() : nav.keyboard.unlock()));
    const turn = root.screen && root.screen.orientation;
    if (turn && turn.lock) attempt(() => (on ? turn.lock('landscape') : turn.unlock()));
    if (on) stayAwake(); else if (awake && !installed) attempt(() => awake.release());
    updateButton();
  }

  function updateNotice() {
    turnNotice.hidden = !blocked();
    if (BR.audio) BR.audio.setHeld(blocked());
    if (blocked() && BR.control) BR.control.releaseKeys();
  }

  button.addEventListener('click', function () { toggle(); this.blur(); });
  installHint.addEventListener('click', () => { installHint.hidden = true; });
  doc.addEventListener('fullscreenchange', changed);
  doc.addEventListener('webkitfullscreenchange', changed);
  doc.addEventListener('visibilitychange', stayAwake);

  const stop = (e) => e.preventDefault();
  // the page never scrolls, zooms, selects or drags: no menu, no pinch, no swipe back with a trackpad
  for (const type of ['contextmenu', 'selectstart', 'dragstart', 'dblclick', 'gesturestart', 'gesturechange']) doc.addEventListener(type, stop);
  doc.addEventListener('wheel', stop, { passive: false });
  // middle button (autoscroll) and the back and forward buttons of a mouse
  for (const type of ['mousedown', 'mouseup', 'auxclick']) doc.addEventListener(type, (e) => { if (e.button === 1 || e.button > 2) e.preventDefault(); });
  root.addEventListener('keydown', (e) => {
    if (swallows(e, immersive())) { e.preventDefault(); return; }
    if ((e.key === 'f' || e.key === 'F') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !blocked()) toggle();
  });
  // back (Android, mouse): an extra history entry takes it. Browsers only count entries made on a touch or click
  doc.addEventListener('pointerdown', () => {
    stayAwake();
    if (immersive() && !(root.history.state && root.history.state.guard)) attempt(() => root.history.pushState({ guard: true }, ''));
  });

  const portrait = media(PORTRAIT);
  if (portrait) { if (portrait.addEventListener) portrait.addEventListener('change', updateNotice); else portrait.addListener(updateNotice); }
  BR.screen.relabel = updateButton;
  updateButton();
  updateNotice();
})(typeof window !== 'undefined' ? window : globalThis);

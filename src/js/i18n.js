/* Ragdoll Fun — i18n: English is the source, German the translation (src/locales/). Language: ?lang=, else the one chosen with the button, else the browser language, else English. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const FALLBACK = 'en';
  const STORE = 'ragdoll-fun.lang';
  let lang = FALLBACK;

  function detectLang() {
    const known = BR.locales || {};
    let want = '';
    try { want = new URLSearchParams(root.location.search).get('lang') || ''; } catch (_) { /* old browsers */ }
    if (!want) try { want = root.localStorage.getItem(STORE) || ''; } catch (_) { /* storage blocked */ }
    if (!want && root.navigator) want = root.navigator.language || '';
    want = want.slice(0, 2).toLowerCase();
    return known[want] ? want : FALLBACK;
  }

  /** Translate a key; falls back to English, then to the key itself. */
  BR.t = function (key) {
    const l = BR.locales || {};
    return (l[lang] && l[lang][key]) || (l[FALLBACK] && l[FALLBACK][key]) || key;
  };

  /** Fill every element carrying data-i18n, set <html lang> and the page title. */
  BR.applyLang = function () {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    document.title = BR.t('app.title');
    const els = document.querySelectorAll('[data-i18n]');
    for (let i = 0; i < els.length; i++) els[i].textContent = BR.t(els[i].getAttribute('data-i18n'));
  };

  BR.setLang = function (next) {
    lang = BR.locales && BR.locales[next] ? next : FALLBACK;
    BR.applyLang();
  };
  BR.getLang = function () { return lang; };
  /** The player takes the next language; the choice is kept. */
  BR.nextLang = function () {
    const all = Object.keys(BR.locales || {});
    BR.setLang(all[(all.indexOf(lang) + 1) % all.length]);
    try { root.localStorage.setItem(STORE, lang); } catch (_) { /* storage blocked */ }
  };

  BR.setLang(detectLang());
})(typeof window !== 'undefined' ? window : globalThis);

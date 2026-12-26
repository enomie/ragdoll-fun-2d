// Every language needs exactly the keys of the English source; t() falls back to English, then to the key.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load-game.mjs';
const BR = globalThis.BR;

test('german has exactly the keys of english', () => {
  assert.deepEqual(Object.keys(BR.locales.de).sort(), Object.keys(BR.locales.en).sort());
});

test('t falls back to english, then to the key', () => {
  BR.setLang('de');
  assert.equal(BR.t('hud.reset'), BR.locales.de['hud.reset']);
  BR.locales.en['test.only'] = 'only english';
  assert.equal(BR.t('test.only'), 'only english');
  assert.equal(BR.t('no.such.key'), 'no.such.key');
  delete BR.locales.en['test.only'];
});

test('an unknown language falls back to english', () => {
  BR.setLang('xx');
  assert.equal(BR.getLang(), 'en');
});

test('the language button goes through the languages and round again', () => {
  BR.setLang('en');
  BR.nextLang();
  assert.equal(BR.getLang(), 'de');
  BR.nextLang();
  assert.equal(BR.getLang(), 'en');
});

// Test helper: loads the game's scripts in the order of index.html, which is the one place that sets it. Left out are the
// scripts that need a page: the game loop (game.js; golden.test.mjs loads it with a stand-in page) and the test tools (dev.js).
import './stub-listeners.mjs';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const NEEDS_PAGE = ['src/js/game.js', 'src/js/dev.js'];
export const scripts = [...readFileSync(new URL('index.html', root), 'utf8').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
for (const script of scripts) if (!NEEDS_PAGE.includes(script)) await import(new URL(script, root));
export const BR = globalThis.BR;

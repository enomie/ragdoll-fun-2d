// Golden run: the whole game (game.js, its input and drawing included) plays fixed scripts, and what happens is compared bit by bit
// with golden.json. It tells whether a change to the code changed the game. After an intended change of behaviour or looks:
// UPDATE_GOLDEN=1 npm run test:all, and commit golden.json with the change.
import { page, document } from './stub-page.mjs';
import { BR } from './load-game.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('golden.json', import.meta.url);
const UPDATE = !!process.env.UPDATE_GOLDEN;
const golden = UPDATE ? {} : JSON.parse(readFileSync(FILE, 'utf8'));

let heard = null;
const play = BR.audio.play;
const kinds = new Set();
BR.audio.play = (...args) => { kinds.add(args[1]); if (heard) heard.update(JSON.stringify(args)); return play.apply(BR.audio, args); };

globalThis.document = document;
await import('../../src/js/game.js');
const game = BR.game, S = game.S, view = game.view;
const level = BR.levels[0], floorY = level.h - BR.FLOOR, left = -level.w / 2, { I } = BR.PHYS;

let clock = 0;
const FRAME = 1000 / 60;
const key = (type, k, more) => page.emit(globalThis, type, Object.assign({ key: k, preventDefault() {} }, more));
const screen = (x, y) => ({ clientX: (x - view.camX) * view.ppm + view.w / 2, clientY: (y - view.camY) * view.ppm, pointerId: 1, button: 0, preventDefault() {} });
const pointer = (type, x, y) => page.emit(page.element('view'), type, screen(x, y));

/** A fresh game at a spot, or at x metres from the left wall and `height` above the floor, and what a script can do with it. */
function start(spot) {
  if (typeof spot !== 'string') level.spots.golden = { x: left + spot[0], y: floorY - spot[1] };
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Shift']) key('keyup', k);
  BR.control.releaseKeys(); S.elastic = true; view.aim.elastic = true;
  game.start(typeof spot === 'string' ? spot : 'golden');
  S.last = clock; S.acc = 0;
  const sim = createHash('sha1'), draw = createHash('sha1'), sound = createHash('sha1'), modes = new Set();
  heard = sound; kinds.clear();
  let frames = 0;
  const api = {
    modes,
    down: (k, more) => key('keydown', k, more),
    up: (k) => key('keyup', k),
    tap: (k) => { key('keydown', k); key('keyup', k); },
    run(seconds, until) {
      for (let n = 0; n < seconds * 60; n++) {
        const look = frames++ % 15 === 0;
        page.record = look ? (name, args) => draw.update(name + JSON.stringify(args)) : null;
        clock += FRAME; page.frame(clock);
        page.record = null;
        const d = S.doll;
        modes.add(BR.control.mode());
        if (look) {
          sim.update(new Uint8Array(d.x.buffer)); sim.update(new Uint8Array(d.y.buffer));
          sim.update(JSON.stringify([BR.control.mode(), view.camX, view.camY, view.aim, S.ropes.map((r) => [r.on, r.L, r.ax, r.ay, r.n]),
            level.hangs.map((h) => [h.x, h.drop, h.state && [h.state.x0, h.state.y0]])]));
        }
        if (until && until()) return true;
      }
      return false;
    },
    /** Attach the rope of a hand (0 right, 1 left) to the first place around (x, height above the floor) that takes it. */
    attach(hand, x, height) {
      api.tap(hand ? 'l' : 'r');
      for (const [dx, dh] of [[0, 0], [0, 0.5], [0, 1], [0.5, 0], [-0.5, 0], [1, 1], [-1, 1], [0, 2], [2, 0], [-2, 0], [0, -1]]) {
        pointer('pointermove', left + x + dx, floorY - height - dh);
        pointer('pointerdown', left + x + dx, floorY - height - dh);
        pointer('pointerup', left + x + dx, floorY - height - dh);
        if (S.ropes[hand].on) return;
      }
      assert.fail(`no anchor near ${x}, ${height}`);
    },
    /** Grab a part with the pointer and fling it by (dx, dy) metres. */
    fling(part, dx, dy) {
      const d = S.doll, x = d.x[I[part]], y = d.y[I[part]];
      pointer('pointerdown', x, y);
      for (let n = 1; n <= 12; n++) { pointer('pointermove', x + (dx * n) / 12, y + (dy * n) / 12); api.run(1 / 60); }
      pointer('pointerup', x + dx, y + dy);
    },
    click: (x, height) => { pointer('pointerdown', left + x, floorY - height); pointer('pointerup', left + x, floorY - height); },
    result() { heard = null; return { sim: sim.digest('hex'), draw: draw.digest('hex'), sound: sound.digest('hex') }; },
  };
  return api;
}

const hipX = () => S.doll.x[I.HIPA] - left;

const scenarios = {
  'walk, run, jump, crouch': ['start', (g) => {
    g.run(0.5); g.down('ArrowRight'); g.run(1.5); g.down('Shift'); g.run(1); g.down('ArrowUp'); g.up('ArrowUp'); g.run(1.2);
    g.up('Shift'); g.up('ArrowRight'); g.down('ArrowLeft'); g.run(1); g.up('ArrowLeft'); g.down('ArrowDown'); g.run(1); g.up('ArrowDown'); g.run(1);
  }],
  'low passage': ['crouch', (g) => { g.run(0.3); g.down('ArrowRight'); g.down('ArrowDown'); g.run(6); }],
  'crouching on a taut rope': ['rope', (g) => {
    g.run(0.3); g.attach(0, 326.1, 7.6); g.run(0.5); g.down('ArrowDown'); g.run(2); g.up('ArrowDown'); g.run(1);
  }],
  'wall: catch and pull up': ['wall', (g) => { g.run(0.2); g.down('ArrowRight'); g.run(1.2); g.down('ArrowUp'); g.run(4); }],
  'ledge: hang and let go': ['wall', (g) => {
    g.run(0.2); g.down('ArrowRight'); g.run(1.2); g.tap(' '); g.run(2, () => BR.control.mode() === 'hang'); g.up('ArrowRight'); g.run(1);
    g.down('ArrowDown'); g.run(0.2); g.up('ArrowDown'); g.run(2);
  }],
  'steep faces on all fours': ['bank', (g) => { g.run(0.3); g.down('ArrowRight'); g.run(8); }],
  'spike and chute': ['spike', (g) => { g.run(2); g.down('ArrowRight'); g.run(5); g.up('ArrowRight'); g.down('ArrowLeft'); g.run(3); }],
  'long fall, limp, getting up': ['fall5', (g) => { g.run(0.3); g.down('ArrowRight'); g.run(1.2); g.up('ArrowRight'); g.run(8); }],
  'pulled by the pointer': ['start', (g) => { g.run(0.5); g.fling('HEAD', 2, -2); g.run(8); }],
  'climb a rope over the scaffold': ['rope', (g) => { g.run(0.3); g.attach(0, 326.1, 7.6); g.run(0.5); g.down('ArrowUp'); g.run(12); g.up('ArrowUp'); g.run(1); }],
  'climb a free rope and down again': ['tower', (g) => {
    g.run(0.3); g.attach(0, 441, 9); g.down('ArrowUp'); g.run(6); g.up('ArrowUp'); g.run(2); g.down('ArrowDown'); g.run(5);
  }],
  'two ropes, aim, cancel, cut': ['twoRopes', (g) => {
    g.run(0.3); g.tap('r'); g.tap('Escape'); g.tap('c'); g.tap('r'); g.attach(0, 378.5, 10.05); g.attach(1, 386.5, 10.05); g.down('ArrowUp'); g.run(3); g.up('ArrowUp');
    g.tap('x'); g.run(2); g.tap('t'); g.tap('z'); g.run(3);
  }],
  'rope around a slab': ['wrap', (g) => { g.run(0.3); g.attach(0, 338.5, 8.5); g.down('ArrowRight'); g.run(4); assert.ok(S.ropes[0].n > 0, 'the rope bends around the slab'); g.up('ArrowRight'); g.run(3); }],
  'swing over the mud': ['swing', (g) => { g.run(0.3); g.attach(0, 400.5, 10.05); g.down('ArrowUp'); g.run(2); g.up('ArrowUp'); g.down('ArrowRight'); g.run(5); g.tap('x'); g.run(3); }],
  'drive a crane with a crate': [[14.5, 0], (g) => {
    g.run(0.3); g.tap('c'); g.down('ArrowRight'); g.run(2); g.up('ArrowRight'); g.down('ArrowDown'); g.run(5); g.up('ArrowDown');
    assert.ok(level.hangs[0].x > left + 24 && level.hangs[0].drop > 3, 'the crane was driven');
    g.down('ArrowUp'); g.down('ArrowLeft'); g.run(3); g.up('ArrowUp'); g.up('ArrowLeft'); g.tap('Escape'); g.run(2);
  }],
  'ride a platform on a crane': [[304, 9.5], (g) => { g.run(3); g.down('ArrowRight'); g.run(0.6); g.up('ArrowRight'); g.run(2); g.down('ArrowDown'); g.run(1); }],
  'swinging loads': [[50, 6], (g) => { g.run(1); g.attach(0, 50, 7); g.down('ArrowRight'); g.run(4); g.up('ArrowRight'); g.down('ArrowDown'); g.run(3); }],
  'fall through glass': ['drop', (g) => { g.run(5); assert.ok(kinds.has('shatter'), 'the pane broke'); }],
  'sand under the hopper': ['container', (g) => { g.run(0.5); g.click(310, 5); g.run(8); g.down('ArrowRight'); g.run(3); }],
  'the deep mud hole': ['hole', (g) => { g.run(0.3); g.down('ArrowRight'); g.run(4); g.up('ArrowRight'); g.run(3); }],
  'up against the ceiling plate': ['ceiling', (g) => { g.run(0.3); g.fling('HIPA', 0, -5); g.run(4); }],
  'walking the material patches': ['ice', (g) => { g.run(0.3); g.down('ArrowRight'); g.run(30, () => hipX() > 62); g.up('ArrowRight'); g.run(1); }],
};

const reached = new Set();
for (const [name, [spot, script]] of Object.entries(scenarios)) {
  test(`golden run: ${name}`, () => {
    const g = start(spot);
    script(g);
    g.modes.forEach((m) => reached.add(m));
    const now = g.result();
    if (UPDATE) golden[name] = now;
    else assert.deepEqual(now, golden[name], 'the game behaves, looks or sounds differently; reached: ' + [...g.modes].join(' '));
  });
}

test('golden run: every state of the character is played', () => {
  assert.deepEqual([...reached].sort(), ['air', 'climb', 'getup', 'hang', 'limp', 'pullup', 'scramble', 'stand']);
  if (UPDATE) writeFileSync(FILE, JSON.stringify(golden, null, 2) + '\n');
});

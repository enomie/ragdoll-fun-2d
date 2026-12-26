/* Ragdoll Fun — test tools for developers (and for coding agents, which only see still pictures). Inert unless asked for.
 * URL: ?spot=<name> starts at a test spot of the level, ?zoom=<n> magnifies and follows the ragdoll, ?slow=<n> runs n times slower.
 * BR.dev.film({...}) replays a scripted run from a spot, deterministically, and shows its moments side by side; a click closes it. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const { SUB, I } = BR.PHYS;

  /** film options:
   *  spot, level: where to start; left, right, run, up, down: keys held all the time; jumpAt: s; throwAt: [s, vx, vy] (m/s, +y down);
   *  from: s of the first picture, every: s between pictures, frames, cols; metres: height shown by each picture.
   *  Returns what the ragdoll was doing in each picture: { t, mode, x, y } (hip). */
  function film(o) {
    o = o || {};
    const game = BR.game, keys = BR.control.keys, frames = o.frames || 8, cols = o.cols || Math.min(4, frames), rows = Math.ceil(frames / cols);
    const every = o.every || 0.15, from = o.from || 0, metres = o.metres || 2.8, dpr = Math.min(root.devicePixelRatio || 1, 2);
    close();
    if (o.level !== undefined) game.setLevel(o.level);
    game.start(o.spot);
    game.S.paused = true;
    const sheet = document.createElement('canvas'), cell = document.createElement('canvas');
    const w = Math.floor(root.innerWidth / cols), h = Math.floor(root.innerHeight / rows);
    sheet.id = 'film';
    sheet.width = Math.round(w * cols * dpr); sheet.height = Math.round(h * rows * dpr);
    cell.width = Math.round(w * dpr); cell.height = Math.round(h * dpr);
    sheet.style.cssText = 'position:fixed;left:0;top:0;width:' + w * cols + 'px;height:' + h * rows + 'px;z-index:9';
    const sc = sheet.getContext('2d'), cc = cell.getContext('2d'), seen = [];
    keys.left = !!o.left; keys.right = !!o.right; keys.run = !!o.run; keys.up = !!o.up; keys.down = !!o.down;
    let t = 0, jumped = false, thrown = false;
    for (let n = 0; n < frames; n++) {
      while (t < from + n * every) {
        if (o.jumpAt !== undefined && !jumped && t >= o.jumpAt) { BR.control.jump(); jumped = true; }
        if (o.throwAt && !thrown && t >= o.throwAt[0]) { // like a pull with the pointer: limp, then the push
          BR.control.setHold(true); game.tick(); game.S.doll.kick(o.throwAt[1], o.throwAt[2]); BR.control.setHold(false); thrown = true;
        }
        game.tick(); t += SUB;
      }
      const d = game.S.doll, view = game.viewFor(w, h, dpr, metres);
      game.draw(cc, view);
      sc.drawImage(cell, (n % cols) * cell.width, Math.floor(n / cols) * cell.height);
      seen.push({ t: +t.toFixed(2), mode: BR.control.mode(), x: +((d.x[I.HIPA] + d.x[I.HIPB]) / 2).toFixed(2), y: +((d.y[I.HIPA] + d.y[I.HIPB]) / 2).toFixed(2) });
    }
    keys.left = keys.right = keys.run = keys.up = keys.down = false;
    sc.setTransform(dpr, 0, 0, dpr, 0, 0); sc.font = "14px 'Roboto Condensed', sans-serif"; sc.fillStyle = BR.PAL.g4; sc.strokeStyle = BR.PAL.g7; sc.lineWidth = 1;
    for (let n = 0; n < frames; n++) {
      const x = (n % cols) * w, y = Math.floor(n / cols) * h;
      sc.strokeRect(x, y, w, h); sc.fillText(seen[n].t + ' s  ' + seen[n].mode, x + 8, y + h - 8);
    }
    sheet.addEventListener('click', close);
    document.body.appendChild(sheet);
    return seen;
  }

  /** Remove the film and start the game again. */
  function close() {
    const old = document.getElementById('film');
    if (!old) return;
    old.remove(); BR.game.S.paused = false; BR.game.reset();
  }

  BR.dev = { film, close };
})(typeof window !== 'undefined' ? window : globalThis);

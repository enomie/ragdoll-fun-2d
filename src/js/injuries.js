/* Ragdoll Fun — injuries: which crack a hard impact of the loose body makes. Sound only: nothing is remembered and nothing changes in the simulation.
 * Reads the impact speed of every particle (physics.js, hitV, hitNX, hitNY). The hits of one impact are collected for a moment and only the worst
 * one is reported. Deterministic, nothing allocated while playing. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  /* from: m/s into the surface at which it happens. Listed from the worst to the mildest: the first one reached wins. */
  const FROM = { neckSnap: 9, spineCrack: 6, ribCrunch: 6, kneePop: 7.5, limbSnap: 6.5, faceSmack: 3.5, helmetClonk: 3, winded: 3.5 };
  const NAMES = Object.keys(FROM);
  const FULL = 14;      // m/s, loudest
  const WINDOW = 0.05;  // s the hits of one impact are collected
  const PAUSE = 0.25;   // s until the next injury
  const SIDE = 0.5;     // how squarely (cosine) the front or the back has to meet the surface
  const LOOSE = { limp: true, air: true, climb: true }; // the posed figure does not get hurt

  function make() {
    const I = BR.PHYS.I, torso = [I.SHA, I.SHB, I.HIPA, I.HIPB], knees = [I.KNA, I.KNB], limbs = [I.ELA, I.ELB, I.ANKA, I.ANKB];
    let worst = NAMES.length, speed = 0, x = 0, open = 0, wait = 0;
    const result = { name: '', strength: 0, x: 0 };
    function note(name, v, at) {
      if (v < FROM[name]) return;
      const rank = NAMES.indexOf(name);
      if (rank > worst || (rank === worst && v <= speed)) return;
      if (worst === NAMES.length) open = WINDOW;
      worst = rank; speed = v; x = at;
    }
    return {
      reset: function () { worst = NAMES.length; speed = open = wait = 0; },
      /** Call after every sub-step h. Returns { name, strength 0..1, x } (reused) or null. */
      step: function (d, mode, h) {
        wait = Math.max(0, wait - h);
        if (wait === 0 && LOOSE[mode]) {
          // forward: the neck direction turned towards the facing, as the face is drawn (render.js)
          let nx = d.x[I.HEAD] - (d.x[I.SHA] + d.x[I.SHB]) / 2, ny = d.y[I.HEAD] - (d.y[I.SHA] + d.y[I.SHB]) / 2;
          const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
          const fx = -ny * d.face, fy = nx * d.face;
          const head = d.hitV[I.HEAD];
          if (head > 0) {
            const at = d.x[I.HEAD], front = -(fx * d.hitNX[I.HEAD] + fy * d.hitNY[I.HEAD]);
            note('neckSnap', head, at);
            note(front > SIDE ? 'faceSmack' : 'helmetClonk', head, at);
          }
          for (let n = 0; n < torso.length; n++) {
            const i = torso[n], v = d.hitV[i];
            if (v <= 0) continue;
            const back = fx * d.hitNX[i] + fy * d.hitNY[i];
            note(back > SIDE ? 'spineCrack' : 'ribCrunch', v, d.x[i]);
            note('winded', v, d.x[i]);
          }
          for (let n = 0; n < knees.length; n++) note('kneePop', d.hitV[knees[n]], d.x[knees[n]]);
          for (let n = 0; n < limbs.length; n++) note('limbSnap', d.hitV[limbs[n]], d.x[limbs[n]]);
        }
        if (worst === NAMES.length) return null;
        open -= h;
        if (open > 0) return null;
        result.name = NAMES[worst]; result.strength = Math.min(1, speed / FULL); result.x = x;
        worst = NAMES.length; speed = 0; wait = PAUSE;
        return result;
      },
    };
  }

  BR.injuries = { NAMES, FROM, make };
})(typeof window !== 'undefined' ? window : globalThis);

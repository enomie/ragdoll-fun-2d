/* Ragdoll Fun — sound bank: every sound is synthesized here into a plain Float32Array, no audio files. Deterministic (seeded), no Web Audio needed,
 * so it runs in the tests too. A material sounds by its recipe (RECIPES); a sound kind (sound-events.js) shapes that recipe (SHAPES).
 * A new material = one recipe, a new kind = one shape. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  /* Layers, all optional. thump: [Hz, decay s, gain] a low body. noise: [filter, Hz, q, decay s, gain] the contact.
   * modes: [Hz, decay s, gain] ringing partials. grains: [count, spread s, Hz, q, gain] small crumbs. squelch: [from Hz, to Hz, decay s, gain] wet sweep.
   * slurp: [from Hz, to Hz, q, attack s, decay s, gain, flutter] sucking noise that swells up, glides and flutters.
   * foot: layers that replace these under a foot (null: none), where walking on a material sounds unlike striking it. */
  const RECIPES = {
    concrete: { thump: [110, 0.025, 0.7], noise: ['band', 1800, 0.9, 0.018, 0.8], grains: [10, 0.05, 3500, 2, 0.18] },
    metal: { thump: [150, 0.02, 0.4], noise: ['high', 2500, 0.7, 0.006, 0.6], modes: [[311, 0.16, 0.35], [848, 0.12, 0.28], [1673, 0.09, 0.2], [2791, 0.06, 0.14], [4140, 0.035, 0.08]],
      // under a foot a thin steel sheet: a hollow "tong", lower than glass and ringing where wood is dead
      foot: { thump: [95, 0.04, 0.7], noise: ['band', 1200, 0.9, 0.01, 0.4], modes: [[223, 0.07, 0.3], [347, 0.065, 0.3], [359, 0.065, 0.25], [911, 0.04, 0.18], [1381, 0.03, 0.12]] } },
    wood: { thump: [115, 0.028, 0.7], noise: ['band', 750, 1.1, 0.012, 0.8], modes: [[187, 0.045, 0.4], [268, 0.038, 0.35], [437, 0.03, 0.25], [611, 0.022, 0.15]] },
    // hollow and short: a dry "tock" with few low partials that die at once, no crumbs
    plastic: { thump: [180, 0.018, 0.6], noise: ['band', 1500, 1.6, 0.007, 0.7], modes: [[392, 0.028, 0.45], [617, 0.022, 0.3], [1046, 0.014, 0.16]] },
    glass: { thump: [140, 0.015, 0.3], noise: ['high', 4000, 0.7, 0.004, 0.55], modes: [[2130, 0.07, 0.3], [3370, 0.055, 0.22], [5210, 0.04, 0.14], [7460, 0.025, 0.07]] },
    earth: { thump: [75, 0.045, 0.9], noise: ['low', 700, 0.7, 0.04, 0.8], grains: [24, 0.11, 1800, 1.2, 0.12] },
    mud: { thump: [65, 0.05, 0.6], noise: ['low', 900, 0.8, 0.05, 0.5], squelch: [220, 1100, 0.09, 0.9], grains: [12, 0.14, 900, 1.2, 0.2],
      foot: { thump: null, noise: null, grains: null, squelch: null, slurp: [250, 800, 4, 0.07, 0.06, 0.8, 0.9] } }, // a step is one soft slurp: no knock, no spatter, no pure tone
    sand: { thump: [70, 0.035, 0.35], noise: ['band', 2600, 0.7, 0.05, 0.9], grains: [55, 0.13, 4200, 1.5, 0.11] },
    ice: { thump: [120, 0.015, 0.35], noise: ['band', 5200, 1.4, 0.012, 0.8], grains: [18, 0.07, 6500, 8, 0.3], modes: [[3900, 0.02, 0.12]] },
  };

  /* length s; gain: peak; low: weight of the thump; ring: stretch of all decays; pitch: all frequencies; grains, noise: their weight; variants. */
  const SHAPES = {
    step: { length: 0.3, gain: 0.7, low: 1, ring: 1, pitch: 1, noise: 1, grains: 1, variants: 5 },
    toe: { length: 0.18, gain: 0.45, low: 0.35, ring: 0.6, pitch: 1.18, noise: 0.8, grains: 1.2, variants: 5 },
    lift: { length: 0.25, gain: 0.25, low: 0, ring: 0.3, pitch: 1.3, noise: 0.25, grains: 1, variants: 3 },
    land: { length: 0.6, gain: 0.95, low: 1.8, ring: 1.8, pitch: 0.85, noise: 1.1, grains: 1.6, variants: 3 },
    hit: { length: 0.45, gain: 0.85, low: 1.5, ring: 1.3, pitch: 0.7, noise: 0.7, grains: 0.8, variants: 3 },
    slip: { length: 0.4, gain: 0.55, low: 0.2, ring: 0.8, pitch: 1.1, noise: 0.6, grains: 3, variants: 2 },
    shatter: { length: 1, gain: 1, low: 0.8, ring: 3, pitch: 1.05, noise: 2, grains: 8, variants: 2 },
  };

  const FOOT_KINDS = ['step', 'toe', 'lift'];

  /** Seeded generator (mulberry32), values in [0, 1). */
  function random(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Add filtered noise with an exponential decay, from sample `from` on (state variable filter: 'low', 'band' or 'high'). */
  function noise(out, rate, rnd, from, type, hz, q, decay, gain) {
    const f = 2 * Math.sin(Math.PI * Math.min(hz, rate / 6) / rate), damp = Math.min(1 / q, 1.4), fall = Math.exp(-1 / (decay * rate));
    let low = 0, band = 0, env = gain;
    for (let i = from; i < out.length && env > 1e-4; i++, env *= fall) {
      const high = (rnd() * 2 - 1) - low - damp * band;
      band += f * high; low += f * band;
      out[i] += env * (type === 'low' ? low : type === 'high' ? high * 0.6 : band);
    }
  }

  /** Add a decaying sine that sweeps from hz to `to`. */
  function sine(out, rate, hz, to, decay, gain) {
    const fall = Math.exp(-1 / (decay * rate)), sweep = Math.pow(to / hz, 1 / (decay * 2 * rate));
    let phase = 0, env = gain, now = hz;
    for (let i = 0; i < out.length && env > 1e-4; i++, env *= fall) {
      phase += (2 * Math.PI * now) / rate;
      if ((to > hz && now < to) || (to < hz && now > to)) now *= sweep;
      out[i] += env * Math.sin(phase);
    }
  }

  /** Add noise through a narrow band that glides from `from` to `to`, swells in over `attack`, dies away and flutters (0..1): wet, without a pure tone. */
  function slurp(out, rate, rnd, from, to, q, attack, decay, gain, flutter) {
    const every = Math.round(rate * 0.007);
    let low = 0, band = 0, level = 1, target = 1;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, hz = from * Math.pow(to / from, Math.min(1, t / (attack + decay * 2)));
      if (i % every === 0) target = 1 - flutter * rnd();
      level += (target - level) * 0.01;
      const f = 2 * Math.sin(Math.PI * Math.min(hz, rate / 6) / rate), high = rnd() * 2 - 1 - low - band / q;
      band += f * high; low += f * band;
      out[i] += gain * level * Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay) * band;
    }
  }

  /** One sound as samples at `rate`. The same arguments give the same samples. */
  function render(material, kind, variant, rate) {
    const s = SHAPES[kind], base = RECIPES[material];
    const r = base.foot && FOOT_KINDS.indexOf(kind) >= 0 ? Object.assign({}, base, base.foot) : base;
    const rnd = random((Object.keys(RECIPES).indexOf(material) + 1) * 1000 + Object.keys(SHAPES).indexOf(kind) * 100 + variant);
    const vary = () => 0.9 + rnd() * 0.2; // every variant differs a little in pitch, length and weight
    const out = new Float32Array(Math.round(s.length * rate));
    if (r.thump && s.low > 0) { const hz = r.thump[0] * s.pitch * vary(); sine(out, rate, hz * 1.6, hz, r.thump[1] * s.ring * vary(), r.thump[2] * s.low); }
    if (r.noise) noise(out, rate, rnd, 0, r.noise[0], r.noise[1] * s.pitch * vary(), r.noise[2], r.noise[3] * s.ring * vary(), r.noise[4] * s.noise);
    for (let i = 0; r.modes && i < r.modes.length; i++) {
      const hz = r.modes[i][0] * s.pitch * vary();
      if (hz < rate / 2) sine(out, rate, hz, hz, r.modes[i][1] * s.ring * vary(), r.modes[i][2] * vary());
    }
    if (r.squelch) { // the suck of lifting a foot out goes down, everything else squelches up
      const from = r.squelch[0] * s.pitch * vary(), to = r.squelch[1] * s.pitch * vary(), back = kind === 'lift';
      sine(out, rate, back ? to : from, back ? from : to, r.squelch[2] * s.ring * vary(), r.squelch[3] * 0.6);
    }
    if (r.slurp) { // lifting a foot out glides down, like the squelch
      const c = r.slurp, from = c[0] * s.pitch * vary(), to = c[1] * s.pitch * vary(), back = kind === 'lift';
      slurp(out, rate, rnd, back ? to : from, back ? from : to, c[2], c[3] * s.ring * vary(), c[4] * s.ring * vary(), c[5], c[6]);
    }
    if (r.grains) {
      const count = Math.round(r.grains[0] * s.grains);
      for (let i = 0; i < count; i++) {
        const at = Math.floor(rnd() * Math.min(r.grains[1] * s.ring, s.length * 0.8) * rate);
        noise(out, rate, rnd, at, 'band', r.grains[2] * s.pitch * (0.6 + rnd() * 0.8), r.grains[3], 0.002 + rnd() * 0.004, r.grains[4] * (0.4 + rnd()) * 3);
      }
    }
    // normalize to the kind's peak and fade both ends, so no buffer starts or stops with a click
    let peak = 1e-9;
    for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
    const k = s.gain / peak, fadeIn = Math.round(rate * 0.001), fadeOut = Math.round(rate * 0.03);
    for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, i / fadeIn, (out.length - 1 - i) / fadeOut);
    return out;
  }

  /* Injuries, the same on every material. thumps: [Hz, decay s, gain]. cracks: [at s, Hz, decay s, gain] a dry snap (a click of band noise
   * with a short wooden tone). noises: [at s, filter, Hz, q, decay s, gain]. modes: [Hz, decay s, gain]. */
  const INJURIES = {
    neckSnap: { length: 0.3, gain: 1, cracks: [[0, 1900, 0.006, 1], [0.014, 1100, 0.01, 0.8]], thumps: [[95, 0.03, 0.4]] },
    spineCrack: { length: 0.5, gain: 1, cracks: [[0, 800, 0.009, 1], [0.05, 650, 0.008, 0.7], [0.085, 950, 0.007, 0.6], [0.15, 520, 0.014, 0.9]], thumps: [[70, 0.06, 0.6]] },
    ribCrunch: { length: 0.35, gain: 0.9, cracks: [[0, 1400, 0.005, 0.8], [0.018, 1000, 0.006, 0.7], [0.031, 1700, 0.004, 0.6], [0.052, 900, 0.008, 0.7], [0.066, 1500, 0.004, 0.5]], thumps: [[80, 0.04, 0.7]] },
    kneePop: { length: 0.35, gain: 0.85, thumps: [[210, 0.025, 1]], cracks: [[0.006, 1300, 0.004, 0.5], [0.06, 600, 0.008, 0.4]] },
    limbSnap: { length: 0.3, gain: 0.85, cracks: [[0, 2500, 0.004, 1], [0.008, 1600, 0.008, 0.6]] },
    faceSmack: { length: 0.3, gain: 0.85, noises: [[0, 'band', 1700, 0.8, 0.022, 1], [0.012, 'low', 800, 0.8, 0.03, 0.6]], cracks: [[0.004, 2200, 0.003, 0.35]], thumps: [[130, 0.025, 0.5]] },
    helmetClonk: { length: 0.4, gain: 0.85, noises: [[0, 'band', 1500, 1.6, 0.006, 0.7], [0.07, 'band', 1350, 1.6, 0.004, 0.25]], modes: [[392, 0.035, 0.5], [617, 0.028, 0.35], [1046, 0.018, 0.18]], thumps: [[180, 0.018, 0.5]] }, // a plastic hard hat: the material plastic, a little longer
    winded: { length: 0.45, gain: 0.7, thumps: [[62, 0.07, 1]], noises: [[0.03, 'band', 480, 1.6, 0.09, 0.7]] },
  };
  const INJURY_VARIANTS = 3;

  /** One injury as samples at `rate`. */
  function renderInjury(name, variant, rate) {
    const r = INJURIES[name], rnd = random(9000 + Object.keys(INJURIES).indexOf(name) * 100 + variant), vary = () => 0.9 + rnd() * 0.2;
    const out = new Float32Array(Math.round(r.length * rate));
    for (const [hz, decay, gain] of r.thumps || []) { const f = hz * vary(); sine(out, rate, f * 1.7, f, decay, gain); }
    for (const [at, filter, hz, q, decay, gain] of r.noises || []) noise(out, rate, rnd, Math.round(at * rate), filter, hz * vary(), q, decay * vary(), gain);
    for (const [hz, decay, gain] of r.modes || []) { const f = hz * vary(); sine(out, rate, f, f, decay, gain); }
    for (const [at, hz, decay, gain] of r.cracks || []) {
      const from = Math.round(at * vary() * rate), f = hz * vary(), fall = Math.exp(-1 / (decay * rate));
      noise(out, rate, rnd, from, 'band', f * 1.6, 1.4, decay * 0.6, gain * 2);
      let env = gain * 0.6;
      for (let i = from; i < out.length && env > 1e-4; i++, env *= fall) out[i] += env * Math.sin((2 * Math.PI * f * (i - from)) / rate);
    }
    let peak = 1e-9;
    for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
    const k = r.gain / peak, fadeIn = Math.round(rate * 0.001), fadeOut = Math.round(rate * 0.03);
    for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, i / fadeIn, (out.length - 1 - i) / fadeOut);
    return out;
  }

  /** One second of pouring sand that loops without a seam. */
  function pour(rate) {
    const length = rate, fade = Math.round(rate * 0.1), raw = new Float32Array(length + fade), rnd = random(5), out = new Float32Array(length);
    noise(raw, rate, rnd, 0, 'band', 3200, 0.8, 1e3, 1);
    for (let i = 0; i < 400; i++) noise(raw, rate, rnd, Math.floor(rnd() * length), 'band', 2500 + rnd() * 3500, 3, 0.003, 1.5);
    let peak = 1e-9;
    for (let i = 0; i < length; i++) { const t = i < fade ? i / fade : 1; out[i] = raw[i] * t + (i < fade ? raw[length + i] * (1 - t) : 0); peak = Math.max(peak, Math.abs(out[i])); }
    for (let i = 0; i < length; i++) out[i] *= 0.5 / peak;
    return out;
  }

  BR.soundBank = { pour, injuries: Object.keys(INJURIES), injuryVariants: INJURY_VARIANTS, renderInjury, materials: Object.keys(RECIPES), variants: (kind) => SHAPES[kind].variants, render, random };
})(typeof window !== 'undefined' ? window : globalThis);

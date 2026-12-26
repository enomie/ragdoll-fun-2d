/* Ragdoll Fun — audio engine (Web Audio). Plays sound events (sound-events.js) with buffers of the sound bank (sound-bank.js).
 * voice (gain -> low pass -> panner) -> bus -> limiter -> master -> output. The voices are built once; per sound only the buffer source is new
 * (Web Audio allows a source to start only once). The context is created and the buffers are built right after loading, one material per task, so
 * that building does not stall the first step of the game; the context stays silent until the first pointer or key press, as browsers demand. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});

  const VOICES = 16;
  const VOLUME = 0.8;
  const PITCH_SPREAD = 0.12;        // playback rate varies by half of this up and down
  const CUTOFF = [1200, 16000];     // Hz, low pass for the softest and the hardest sound
  const PAN = 0.7;                  // most a sound goes to one side
  const STORE = 'ragdollFun.muted';

  const buffers = {};               // buffers[material][kind] = [AudioBuffer]
  const last = {};                  // last variant played per material and kind
  const voices = [];
  const rnd = BR.rng.seeded(7);
  let ctx = null, master = null, bus = null, muted = false, next = 0, stream = null, streamPan = null;
  try { muted = root.localStorage.getItem(STORE) === '1'; } catch (_) { /* storage blocked */ }

  function build(material) {
    const of = (buffers[material] = {});
    for (const kind of BR.soundEvents.KINDS) {
      of[kind] = [];
      for (let v = 0; v < BR.soundBank.variants(kind); v++) {
        const data = BR.soundBank.render(material, kind, v, ctx.sampleRate), buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
        buffer.getChannelData(0).set(data); of[kind].push(buffer);
      }
    }
  }

  /** The injuries are played like one more material: buffers.injury[name]. */
  function buildInjuries() {
    const of = (buffers.injury = {});
    for (const name of BR.soundBank.injuries) {
      of[name] = [];
      for (let v = 0; v < BR.soundBank.injuryVariants; v++) {
        const data = BR.soundBank.renderInjury(name, v, ctx.sampleRate), buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
        buffer.getChannelData(0).set(data); of[name].push(buffer);
      }
    }
  }

  function start() {
    const Context = root.AudioContext || root.webkitAudioContext;
    if (!Context) return;
    ctx = new Context({ latencyHint: 'interactive' });
    master = ctx.createGain(); master.gain.value = muted ? 0 : VOLUME; master.connect(ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 4; limiter.ratio.value = 12; limiter.attack.value = 0.002; limiter.release.value = 0.15;
    limiter.connect(master);
    bus = ctx.createGain(); bus.connect(limiter); // footsteps and impacts; further kinds of sound get their own bus
    for (let i = 0; i < VOICES; i++) {
      const gain = ctx.createGain(), filter = ctx.createBiquadFilter(), panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      filter.type = 'lowpass'; gain.connect(filter);
      if (panner) { filter.connect(panner); panner.connect(bus); } else filter.connect(bus);
      voices.push({ gain, filter, panner, source: null });
    }
    const loops = ctx.createGain(); loops.connect(limiter); // continuous sounds: their own bus
    const source = ctx.createBufferSource(), data = BR.soundBank.pour(ctx.sampleRate), buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buffer.getChannelData(0).set(data); source.buffer = buffer; source.loop = true;
    stream = ctx.createGain(); stream.gain.value = 0; streamPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    source.connect(stream);
    if (streamPan) { stream.connect(streamPan); streamPan.connect(loops); } else stream.connect(loops);
    source.start();
    BR.soundBank.materials.forEach((material, i) => root.setTimeout(() => build(material), i * 10));
    root.setTimeout(buildInjuries, BR.soundBank.materials.length * 10);
  }

  /** Browsers start audio only on a user gesture, and may interrupt it later (phone call, other tab). */
  function wake() {
    if (!ctx) start();
    if (ctx && ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  }

  /** One sound: strength 0..1, pan -1..1. Voices are used in turn, so the oldest is taken over when all are busy. */
  function play(material, kind, strength, pan) {
    if (!ctx || muted || ctx.state !== 'running' || !buffers[material]) return;
    const list = buffers[material][kind], key = material + kind;
    let v = Math.floor(rnd() * list.length);
    if (v === last[key]) v = (v + 1) % list.length;
    last[key] = v;
    const voice = voices[next], now = ctx.currentTime;
    next = (next + 1) % voices.length;
    if (voice.source) { voice.source.onended = null; voice.source.stop(); voice.source.disconnect(); }
    const source = ctx.createBufferSource();
    source.buffer = list[v]; source.playbackRate.value = 1 + (rnd() - 0.5) * PITCH_SPREAD;
    voice.gain.gain.setValueAtTime(0.15 + 0.85 * strength * strength, now);
    voice.filter.frequency.setValueAtTime(CUTOFF[0] * Math.pow(CUTOFF[1] / CUTOFF[0], strength), now);
    if (voice.panner) voice.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)) * PAN, now);
    source.connect(voice.gain); source.start(now); voice.source = source;
    source.onended = () => { source.disconnect(); if (voice.source === source) voice.source = null; };
  }

  /** How much sand is landing (0..1), and where (pan -1..1). Call once per frame. */
  function pour(amount, pan) {
    if (!stream) return;
    const now = ctx.currentTime;
    stream.gain.setTargetAtTime(Math.min(1, amount), now, 0.08);
    if (streamPan) streamPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)) * PAN, now, 0.1);
  }

  let held = false; // silent while the game stands still (screen.js), whatever the player chose
  function apply() { if (master) master.gain.value = muted || held ? 0 : VOLUME; }
  function setHeld(on) { held = on; apply(); }

  function setMuted(on) {
    muted = on;
    apply();
    try { root.localStorage.setItem(STORE, on ? '1' : '0'); } catch (_) { /* storage blocked */ }
  }

  if (root.addEventListener) {
    root.setTimeout(() => { if (!ctx) start(); }, 0); // once the page is there, before the player does anything
    for (const type of ['pointerdown', 'pointerup', 'keydown']) root.addEventListener(type, wake, { passive: true });
    if (root.document) root.document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      const p = root.document.hidden ? ctx.suspend() : ctx.resume();
      if (p && p.catch) p.catch(() => {});
    });
  }

  BR.audio = {
    play, pour, setMuted, setHeld, muted: () => muted,
    /** For developers: the context state and how many materials are ready. */
    state: () => ({ context: ctx ? ctx.state : 'none', ready: Object.keys(buffers).length, busy: voices.filter((v) => v.source).length }),
  };
})(typeof window !== 'undefined' ? window : globalThis);

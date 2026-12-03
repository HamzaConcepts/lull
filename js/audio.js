/*
 * Sound engine. Every layer is synthesised live with the Web Audio API (no audio files):
 * looping filtered noise for rain, wind, waves and fire; detuned oscillators for the hum;
 * randomly scheduled sine notes through a small reverb for the glass chimes.
 * A layer is only built while its level is above zero, so idle layers cost no CPU.
 */
(function () {
  const L = (window.Lull = window.Lull || {});

  const DEFS = [
    { id: 'rain', name: 'Rain', note: 'Steady, on a window', trim: 1.5 },
    { id: 'wind', name: 'Wind', note: 'Slow gusts through trees', trim: 0.55 },
    { id: 'waves', name: 'Waves', note: 'A shore with a ten second swell', trim: 0.5 },
    { id: 'embers', name: 'Embers', note: 'Low fire with soft crackle', trim: 0.65 },
    { id: 'hum', name: 'Hum', note: 'Room tone, like a distant engine', trim: 0.75 },
    { id: 'glass', name: 'Glass', note: 'A soft chime now and then', trim: 1.0, wet: true },
  ];

  const PRESETS = [
    { id: 'rainy-window', name: 'Rainy window', levels: { rain: 0.7, hum: 0.25, glass: 0.2 } },
    { id: 'night-train', name: 'Night train', levels: { hum: 0.7, wind: 0.2, rain: 0.15 } },
    { id: 'fireside', name: 'Fireside', levels: { embers: 0.65, wind: 0.2, hum: 0.2 } },
    { id: 'shoreline', name: 'Shoreline', levels: { waves: 0.7, wind: 0.3, glass: 0.25 } },
    { id: 'quiet-room', name: 'Quiet room', levels: { hum: 0.4 } },
  ];

  let ctx = null;
  let master = null;
  let analyser = null;
  let reverbSend = null;
  let buffers = {};
  let playing = false;
  let token = 0;
  let masterLevel = 0.7;
  let supported = !!(window.AudioContext || window.webkitAudioContext);
  const levels = {};
  const active = {};
  const handlers = { change: new Set(), glass: new Set() };
  let rmsBuf = null;

  const on = (evt, fn) => handlers[evt] && handlers[evt].add(fn);
  const off = (evt, fn) => handlers[evt] && handlers[evt].delete(fn);
  const emit = (evt) => handlers[evt].forEach((fn) => fn());

  /* ---------- building blocks ---------- */

  function makeNoise(type) {
    const rate = ctx.sampleRate;
    const len = rate * 6;
    const fade = Math.floor(rate * 0.25);
    const raw = new Float32Array(len + fade);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') raw[i] = w;
      else if (type === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.02 * w) / 1.02;
        raw[i] = last * 3.5;
      }
    }
    // Crossfade the loop seam so the buffer repeats without a click.
    const buf = ctx.createBuffer(1, len, rate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = i < fade ? raw[i] * (i / fade) + raw[len + i] * (1 - i / fade) : raw[i];
    }
    return buf;
  }

  function makeImpulse(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return ir;
  }

  function ensure() {
    if (ctx || !supported) return !!ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      supported = false;
      return false;
    }
    buffers = { white: makeNoise('white'), pink: makeNoise('pink'), brown: makeNoise('brown') };
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    rmsBuf = new Float32Array(analyser.fftSize);
    master.connect(comp);
    comp.connect(analyser);
    analyser.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(2.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.7;
    reverbSend.connect(reverb);
    reverb.connect(wet);
    wet.connect(master);
    return true;
  }

  const gain = (v) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const biquad = (type, f, q) => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    if (q != null) b.Q.value = q;
    return b;
  };

  /** Collects sources and timers for one layer so they can all be stopped together. */
  function Builder() {
    const sources = [];
    const timers = [];
    return {
      noise(type) {
        const s = ctx.createBufferSource();
        s.buffer = buffers[type];
        s.loop = true;
        s.start(0, Math.random() * 5);
        sources.push(s);
        return s;
      },
      osc(type, freq) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq;
        o.start();
        sources.push(o);
        return o;
      },
      every(fn, minMs, maxMs) {
        let stopped = false;
        let t;
        (function loop() {
          if (stopped) return;
          fn();
          t = setTimeout(loop, minMs + Math.random() * (maxMs - minMs));
        })();
        timers.push(() => {
          stopped = true;
          clearTimeout(t);
        });
      },
      stop() {
        timers.forEach((f) => f());
        sources.forEach((s) => {
          try {
            s.stop();
          } catch (e) {}
        });
      },
    };
  }

  /** One short filtered noise burst: a raindrop, a crackle, a pop. */
  function burst(dest, when, o) {
    const s = ctx.createBufferSource();
    s.buffer = buffers.white;
    const f = biquad(o.filter || 'bandpass', o.f, o.q == null ? 1 : o.q);
    const g = ctx.createGain();
    const atk = o.attack || 0.002;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(o.gain, when + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, when + atk + o.dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    s.start(when, Math.random() * 5);
    s.stop(when + atk + o.dur + 0.05);
  }

  /* ---------- the six layers ---------- */

  const BUILD = {
    rain(b, out) {
      const n = b.noise('pink');
      const hp = biquad('highpass', 500);
      const lp = biquad('lowpass', 9000);
      n.connect(hp);
      hp.connect(lp);
      lp.connect(gain(0.7)).connect(out);
      b.every(() => {
        burst(out, ctx.currentTime + 0.01, { f: 2500 + Math.random() * 4500, q: 2 + Math.random() * 4, dur: 0.012 + Math.random() * 0.03, gain: 0.1 + Math.random() * 0.16 });
      }, 25, 90);
    },

    wind(b, out) {
      const n = b.noise('brown');
      const bp = biquad('bandpass', 450, 0.9);
      const g = gain(2.4);
      n.connect(bp);
      bp.connect(g);
      g.connect(out);
      const lfo = b.osc('sine', 0.08);
      lfo.connect(gain(260)).connect(bp.frequency);
      const lfo2 = b.osc('sine', 0.17);
      lfo2.connect(gain(1.0)).connect(g.gain);
    },

    waves(b, out) {
      const n = b.noise('pink');
      const lp = biquad('lowpass', 700, 0.7);
      const g = gain(0.5);
      n.connect(lp);
      lp.connect(g);
      g.connect(out);
      const swell = b.osc('sine', 0.1);
      swell.connect(gain(0.45)).connect(g.gain);
      swell.connect(gain(420)).connect(lp.frequency);
      // Foam: white noise that hisses a moment after each swell peaks.
      const w = b.noise('white');
      const hp = biquad('highpass', 3200);
      const foam = gain(0.04);
      w.connect(hp);
      hp.connect(foam);
      foam.connect(out);
      const delay = ctx.createDelay(5);
      delay.delayTime.value = 1.4;
      swell.connect(delay);
      delay.connect(gain(0.05)).connect(foam.gain);
    },

    embers(b, out) {
      const n = b.noise('brown');
      const lp = biquad('lowpass', 500);
      n.connect(lp);
      lp.connect(gain(0.9)).connect(out);
      b.every(() => {
        const t = ctx.currentTime + 0.01;
        const big = Math.random() < 0.12;
        burst(out, t, { filter: 'highpass', f: big ? 900 : 1800 + Math.random() * 2500, q: 0.7, dur: big ? 0.07 : 0.012 + Math.random() * 0.03, gain: big ? 0.45 : 0.1 + Math.random() * 0.25 });
        if (Math.random() < 0.5) burst(out, t + 0.015 + Math.random() * 0.03, { filter: 'highpass', f: 2200 + Math.random() * 2000, q: 0.7, dur: 0.012 + Math.random() * 0.02, gain: 0.08 + Math.random() * 0.15 });
      }, 60, 420);
    },

    hum(b, out) {
      const lp = biquad('lowpass', 380);
      lp.connect(gain(0.45)).connect(out);
      [[55, 0.5], [82.41, 0.28], [110.2, 0.2], [164.9, 0.08]].forEach(([f, a], i) => {
        const o = b.osc(i % 2 ? 'triangle' : 'sine', f);
        o.detune.value = (i - 1.5) * 4;
        o.connect(gain(a)).connect(lp);
      });
      b.noise('brown').connect(gain(0.12)).connect(lp);
      b.osc('sine', 0.04).connect(gain(90)).connect(lp.frequency);
    },

    glass(b, out) {
      const notes = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25];
      b.every(() => {
        const t = ctx.currentTime + 0.02;
        const f = notes[Math.floor(Math.random() * notes.length)] * (Math.random() < 0.25 ? 0.5 : 1);
        bell(out, f, t, 0.2);
        emit('glass');
      }, 2200, 6500);
    },
  };

  function bell(dest, f, t, peak) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    g.connect(dest);
    [[1, 1], [2.005, 0.15], [3.01, 0.05]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const og = gain(amp);
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + 4);
    });
  }

  /* ---------- layer lifecycle ---------- */

  function startLayer(def) {
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(master);
    if (def.wet) out.connect(reverbSend);
    const b = Builder();
    BUILD[def.id](b, out);
    return { out, b, def };
  }

  function applyLayer(id) {
    if (!ctx || !playing) return;
    const def = DEFS.find((d) => d.id === id);
    const v = levels[id] || 0;
    const h = active[id];
    const now = ctx.currentTime;
    if (v > 0.001) {
      const layer = h || (active[id] = startLayer(def));
      layer.out.gain.cancelScheduledValues(now);
      layer.out.gain.setTargetAtTime(v * def.trim, now, 0.12);
    } else if (h) {
      h.out.gain.cancelScheduledValues(now);
      h.out.gain.setTargetAtTime(0, now, 0.1);
      setTimeout(() => {
        if (active[id] === h && !(levels[id] > 0.001)) {
          h.b.stop();
          h.out.disconnect();
          delete active[id];
        }
      }, 600);
    }
  }

  /* ---------- public API ---------- */

  function setLevel(id, v) {
    levels[id] = Math.min(1, Math.max(0, Number(v) || 0));
    applyLayer(id);
    emit('change');
  }

  function configure(saved) {
    if (saved && saved.levels) DEFS.forEach((d) => (levels[d.id] = Math.min(1, Math.max(0, Number(saved.levels[d.id]) || 0))));
    if (saved && typeof saved.master === 'number') masterLevel = Math.min(1, Math.max(0, saved.master));
  }

  function setMaster(v) {
    masterLevel = Math.min(1, Math.max(0, v));
    if (ctx && playing) master.gain.setTargetAtTime(masterLevel * 0.8, ctx.currentTime, 0.08);
    emit('change');
  }

  function play() {
    if (!ensure()) return false;
    const my = ++token;
    playing = true;
    const go = () => {
      if (token !== my) return;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(masterLevel * 0.8, now + 1.2);
      DEFS.forEach((d) => applyLayer(d.id));
    };
    ctx.state === 'running' ? go() : ctx.resume().then(go, go);
    emit('change');
    return true;
  }

  function stop(fadeSeconds) {
    if (!ctx || !playing) return;
    const fade = fadeSeconds || 1.4;
    const my = ++token;
    playing = false;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + fade);
    emit('change');
    setTimeout(() => {
      if (token !== my) return;
      Object.keys(active).forEach((id) => {
        active[id].b.stop();
        active[id].out.disconnect();
        delete active[id];
      });
      ctx.suspend();
    }, fade * 1000 + 150);
  }

  /** Loudness of what is playing right now, 0 to about 0.3. Drives the picture. */
  function rms() {
    if (!ctx || !playing || !analyser) return 0;
    analyser.getFloatTimeDomainData(rmsBuf);
    let sum = 0;
    for (let i = 0; i < rmsBuf.length; i++) sum += rmsBuf[i] * rmsBuf[i];
    return Math.sqrt(sum / rmsBuf.length);
  }

  /** Create and unlock the audio context from inside a click, so later sounds are allowed. */
  function prime() {
    if (ensure() && ctx.state === 'suspended' && !playing) {
      ctx.resume().then(() => {
        if (!playing) ctx.suspend();
      });
    }
  }

  /** Three soft bell notes. Plays even when the mix is stopped. */
  function chime() {
    if (!ensure()) return;
    const run = () => {
      const bus = ctx.createGain();
      bus.gain.value = 0.9;
      bus.connect(ctx.destination);
      const t = ctx.currentTime + 0.05;
      [587.33, 739.99, 880].forEach((f, i) => bell(bus, f, t + i * 0.55, 0.22));
    };
    ctx.state === 'running' ? run() : ctx.resume().then(run, run);
  }

  function describe() {
    const names = DEFS.filter((d) => levels[d.id] > 0.05).map((d) => d.name);
    if (!names.length) return '';
    if (names.length === 1) return names[0];
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  L.Audio = {
    defs: DEFS,
    presets: PRESETS,
    configure,
    setLevel,
    setMaster,
    getMaster: () => masterLevel,
    getLevels: () => Object.assign({}, levels),
    isPlaying: () => playing,
    isSupported: () => supported,
    play,
    stop,
    prime,
    chime,
    rms,
    describe,
    on,
    off,
  };
})();

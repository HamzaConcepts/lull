/*
 * The plate. A canvas drawn like a hand-coated cyanotype print: uneven brushed edge,
 * pale linework on Prussian blue, one yellow sun.
 *  - Each sound layer is a ridge line. Its height follows the layer's level and the live loudness.
 *  - "exposure" is how developed the print is: 0 is a pale unexposed sheet, 1 is full blue.
 *    The Focus page ties exposure and the sun's position to the session clock.
 */
(function () {
  const L = (window.Lull = window.Lull || {});
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const SHAPE = {
    rain: { b: 0.56, f: [0.007, 0.016, 0.037], s: [0.4, 0.8, 1.7] },
    wind: { b: 0.62, f: [0.0035, 0.0085, 0.019], s: [0.9, 1.4, 2.4] },
    waves: { b: 0.68, f: [0.0042, 0.0105, 0.016], s: [0.5, 0.9, 1.3] },
    embers: { b: 0.74, f: [0.009, 0.021, 0.047], s: [0.6, 1.1, 2.1] },
    hum: { b: 0.8, f: [0.0025, 0.006, 0.012], s: [0.2, 0.35, 0.5] },
    glass: { b: 0.86, f: [0.0055, 0.013, 0.026], s: [0.3, 0.6, 0.9] },
  };

  let cv, g, wrap;
  let w = 0, h = 0, dpr = 1;
  let t = 0, last = 0;
  let edge = null, grain = null;
  let colors = null;
  let target = { sun: null, exposure: 1 };
  let shown = { x: 0, y: 0, exposure: 1 };
  let highlight = null;
  let pulse = 0;
  const streaks = [], sparks = [], gusts = [], rings = [];

  function seeded(seed) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  }

  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    colors = { top: v('--plate-1'), bottom: v('--plate-2'), pale: v('--pale'), veil: v('--veil'), sun: v('--sun'), edge: v('--plate-edge') };
  }

  /** Irregular outline, like the edge of a brushed-on coating. */
  function buildEdge() {
    const m = 9, rnd = seeded(11);
    const x0 = m, y0 = m, x1 = w - m, y1 = h - m;
    const pts = [];
    function side(ax, ay, bx, by, nx, ny) {
      const n = Math.max(3, Math.round(Math.hypot(bx - ax, by - ay) / 15));
      let off = rnd() * 6;
      for (let i = 0; i < n; i++) {
        off = Math.min(8, Math.max(0, off + (rnd() - 0.5) * 4.5));
        const k = i / n;
        pts.push([ax + (bx - ax) * k + nx * off, ay + (by - ay) * k + ny * off]);
      }
    }
    side(x0, y0, x1, y0, 0, 1);
    side(x1, y0, x1, y1, -1, 0);
    side(x1, y1, x0, y1, 0, -1);
    side(x0, y1, x0, y0, 1, 0);
    const p = new Path2D();
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const start = mid(pts[pts.length - 1], pts[0]);
    p.moveTo(start[0], start[1]);
    for (let i = 0; i < pts.length; i++) {
      const nxt = pts[(i + 1) % pts.length];
      const mp = mid(pts[i], nxt);
      p.quadraticCurveTo(pts[i][0], pts[i][1], mp[0], mp[1]);
    }
    p.closePath();
    edge = p;
  }

  function buildGrain() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const img = x.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 22;
    }
    x.putImageData(img, 0, 0);
    grain = g.createPattern(c, 'repeat');
  }

  function resize() {
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = Math.round(r.width);
    h = Math.round(r.height);
    cv.width = w * dpr;
    cv.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildEdge();
    buildGrain();
    shown.x = sunTarget().x;
    shown.y = sunTarget().y;
    draw(0.0001); // redraw now, or the canvas flashes blank while the plate's height animates
  }

  function sunTarget() {
    const p = target.sun;
    if (p == null) return { x: w * 0.72, y: h * 0.5 };
    return { x: w * (0.07 + 0.86 * p), y: h * 0.62 - Math.sin(Math.PI * p) * h * 0.45 };
  }

  function spawn(dt, lv, playing) {
    if (reduce) return;
    const rate = playing ? 1 : 0.15;
    if (lv.rain > 0.02 && Math.random() < lv.rain * 70 * dt * rate) {
      streaks.push({ x: Math.random() * w, y: -10, v: 520 + Math.random() * 300, len: 9 + Math.random() * 10, stop: h * (0.55 + Math.random() * 0.3) });
    }
    if (lv.embers > 0.02 && Math.random() < lv.embers * 14 * dt * rate) {
      sparks.push({ x: w * (0.15 + Math.random() * 0.7), y: h * (0.78 + Math.random() * 0.14), vy: 18 + Math.random() * 30, drift: Math.random() * 6.28, life: 0, max: 2.5 + Math.random() * 2 });
    }
    if (lv.wind > 0.02 && Math.random() < lv.wind * 3 * dt * rate) {
      gusts.push({ x: -80, y: h * (0.12 + Math.random() * 0.45), v: 160 + Math.random() * 220, len: 40 + Math.random() * 70 });
    }
  }

  function ridge(id, i, lv, tt, pulseAmt) {
    const s = SHAPE[id];
    const hl = highlight === id ? 1 : 0;
    const amp = h * (0.035 + 0.1 * lv) * (1 + pulseAmt * 2.2);
    const ph = i * 1.7;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8) {
      const n = 0.55 * Math.sin(x * s.f[0] + tt * s.s[0] + ph) + 0.3 * Math.sin(x * s.f[1] - tt * s.s[1] + ph * 2) + 0.15 * Math.sin(x * s.f[2] + tt * s.s[2] + ph * 3);
      g.lineTo(x, s.b * h - amp * (n + 0.5));
    }
    g.lineTo(w + 8, h);
    g.closePath();
    g.globalAlpha = 0.05 + 0.2 * lv + hl * 0.1;
    g.fillStyle = colors.pale;
    g.fill();
    g.globalAlpha = Math.min(1, 0.22 + 0.6 * lv + hl * 0.35);
    g.lineWidth = 1 + hl * 0.8;
    g.strokeStyle = colors.pale;
    g.stroke();
    g.globalAlpha = 1;
  }

  function draw(dt) {
    if (!w) return;
    const A = L.Audio;
    const lv = A.getLevels();
    const playing = A.isPlaying();
    pulse += (Math.min(1, A.rms() * 5) - pulse) * Math.min(1, dt * 6);

    const tg = sunTarget();
    const ease = Math.min(1, dt * 2.6);
    shown.x += (tg.x - shown.x) * ease;
    shown.y += (tg.y - shown.y) * ease;
    shown.exposure += (target.exposure - shown.exposure) * Math.min(1, dt * 1.4);

    g.clearRect(0, 0, w, h);
    g.save();
    g.clip(edge);

    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, colors.top);
    bg.addColorStop(1, colors.bottom);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    // Sun and the rings it throws.
    const r = Math.max(20, Math.min(40, h * 0.11));
    g.strokeStyle = colors.pale;
    [1.55, 2.2, 3].forEach((k, i) => {
      g.globalAlpha = 0.2 - i * 0.05;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(shown.x, shown.y, r * k * (1 + pulse * 0.35), 0, Math.PI * 2);
      g.stroke();
    });
    g.globalAlpha = 1;
    g.fillStyle = colors.sun;
    g.beginPath();
    g.arc(shown.x, shown.y, r, 0, Math.PI * 2);
    g.fill();

    // Ridges, one per sound layer.
    A.defs.forEach((d, i) => ridge(d.id, i, lv[d.id] || 0, t, pulse));

    // Particles, only for layers that are raised.
    g.strokeStyle = colors.pale;
    g.lineWidth = 1;
    spawn(dt, lv, playing);
    for (let i = streaks.length - 1; i >= 0; i--) {
      const s = streaks[i];
      s.y += s.v * dt;
      s.x -= s.v * dt * 0.12;
      if (s.y > s.stop) { streaks.splice(i, 1); continue; }
      g.globalAlpha = 0.35;
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(s.x + s.len * 0.12, s.y - s.len);
      g.stroke();
    }
    for (let i = gusts.length - 1; i >= 0; i--) {
      const s = gusts[i];
      s.x += s.v * dt;
      if (s.x - s.len > w) { gusts.splice(i, 1); continue; }
      g.globalAlpha = 0.22;
      g.beginPath();
      g.moveTo(s.x - s.len, s.y);
      g.lineTo(s.x, s.y);
      g.stroke();
    }
    g.fillStyle = colors.sun;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life += dt;
      if (s.life > s.max) { sparks.splice(i, 1); continue; }
      s.y -= s.vy * dt;
      const x = s.x + Math.sin(s.drift + s.life * 2) * 8;
      g.globalAlpha = 0.9 * (1 - s.life / s.max);
      g.beginPath();
      g.arc(x, s.y, 1.6, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = colors.pale;
    for (let i = rings.length - 1; i >= 0; i--) {
      const s = rings[i];
      s.age += dt;
      if (s.age > 3) { rings.splice(i, 1); continue; }
      g.globalAlpha = 0.5 * (1 - s.age / 3);
      g.beginPath();
      g.ellipse(s.x, s.y, 8 + s.age * 26, 3 + s.age * 9, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;

    // The unexposed coat that fades away as the print develops.
    const veil = (1 - shown.exposure) * 0.86;
    if (veil > 0.004) {
      g.globalAlpha = veil;
      g.fillStyle = colors.veil;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
    if (grain) {
      g.fillStyle = grain;
      g.fillRect(0, 0, w, h);
    }
    g.restore();
    g.strokeStyle = colors.edge;
    g.lineWidth = 1;
    g.stroke(edge);
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = ts; return; }
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
    last = ts;
    const speed = (L.Audio.isPlaying() ? 1 : 0.22) * (reduce ? 0.25 : 1);
    t += dt * speed;
    draw(dt);
  }

  L.Horizon = {
    init(canvas) {
      cv = canvas;
      wrap = canvas.parentElement;
      g = cv.getContext('2d');
      readColors();
      resize();
      if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);
      else window.addEventListener('resize', resize);
      L.Audio.on('glass', () => {
        if (reduce || !w) return;
        rings.push({ x: w * (0.1 + Math.random() * 0.8), y: h * (0.3 + Math.random() * 0.3), age: 0 });
      });
      requestAnimationFrame((ts) => { last = ts; frame(ts); });
    },
    /** sun: 0..1 along its path, or null to rest. exposure: 0 pale to 1 fully developed. */
    set(opts) {
      if ('sun' in opts) target.sun = opts.sun;
      if ('exposure' in opts) target.exposure = Math.min(1, Math.max(0, opts.exposure));
    },
    highlight(id) { highlight = id; },
    refreshColors: readColors,
    resize,
    /** For tests: current drawn exposure. */
    _state: () => ({ target, shown }),
  };
})();

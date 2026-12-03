/* App shell: hash router, theme, sleep timer, and the one global clock that keeps focus sessions honest. */
(function () {
  const L = (window.Lull = window.Lull || {});
  const { $, $$ } = L.util;
  const S = L.Store;
  const A = L.Audio;
  const F = L.Focus;
  const ST = L.Stats;

  const BASE_TITLE = 'Lull: mix a sound, run a focus session';
  const NAMES = { mix: 'Mix', focus: 'Focus', ledger: 'Ledger' };
  let current = null;
  let currentName = null;

  L.setCaption = (text) => {
    const el = $('#plate-caption');
    if (el && el.textContent !== text) el.textContent = text;
  };

  /* ---------- theme ---------- */

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('#theme').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
    const meta = $('meta[name=theme-color]');
    if (meta) meta.content = theme === 'dark' ? '#07172a' : '#0f3558';
    if (L.Horizon) L.Horizon.refreshColors();
  }

  function initTheme() {
    const saved = S.get().theme;
    const prefersDark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
    $('#theme').addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      S.set({ theme: next });
      applyTheme(next);
    });
  }

  /* ---------- router ---------- */

  function route() {
    const name = (location.hash.replace(/^#\/?/, '') || 'mix').split('?')[0];
    const key = L.views[name] ? name : 'mix';
    if (current && current.destroy) current.destroy();
    currentName = key;
    current = L.views[key];

    $('#plate').dataset.mode = key;
    $$('.nav a').forEach((a) => (a.dataset.route === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));

    const head = $('#head');
    const body = $('#view');
    head.innerHTML = '';
    body.innerHTML = '';
    current.render({ head, body });
    paintStatus();
    window.scrollTo(0, 0);
    body.focus({ preventScroll: true });
  }

  /* ---------- status and clock ---------- */

  function paintStatus() {
    const f = S.get().focus;
    const now = Date.now();
    let text = 'Quiet';
    let live = false;
    let href = '#/mix';
    if (f.status === 'running') {
      text = ST.formatClock(F.remaining(f, now)) + ' left in session';
      live = true;
      href = '#/focus';
    } else if (f.status === 'paused') {
      text = 'Session paused';
      live = true;
      href = '#/focus';
    } else if (f.status === 'reflect') {
      text = 'Rate your session';
      live = true;
      href = '#/focus';
    } else if (A.isPlaying()) {
      text = A.describe() ? 'Playing ' + A.describe() : 'Playing';
      live = true;
    }
    const el = $('#status');
    $('#status-text').textContent = text;
    el.classList.toggle('live', live);
    el.setAttribute('href', href);

    document.title = f.status === 'running' ? ST.formatClock(F.remaining(f, now)) + ' left · Lull' : f.status === 'reflect' ? 'Session finished · Lull' : BASE_TITLE;
  }

  function tick() {
    const now = Date.now();
    const st = S.get();

    // Sleep timer: fade the mix out when it runs out.
    if (st.sleepAt && now >= st.sleepAt) {
      S.set({ sleepAt: null, sleepMin: 0 });
      if (A.isPlaying()) A.stop(5);
      if (currentName === 'mix') route();
    }

    // Focus session: end it when the clock runs out, wherever the person is.
    const next = F.tick(st.focus, now);
    if (next !== st.focus) {
      S.set({ focus: next });
      A.chime();
      L.toast('The sun has set. Rate your session.', { label: 'Open', fn: () => (location.hash = '#/focus') });
      if (currentName === 'focus' && current.refresh) current.refresh();
    }

    if (current && current.tick) current.tick();
    paintStatus();
  }

  /* ---------- boot ---------- */

  function boot() {
    const st = S.get();
    A.configure({ levels: st.levels, master: st.master });
    initTheme();
    L.Horizon.init($('#horizon'));
    A.on('change', paintStatus);
    window.addEventListener('hashchange', route);
    route();
    setInterval(tick, 250);
    // A sleep timer that expired while the page was closed should not linger.
    if (st.sleepAt && st.sleepAt < Date.now()) S.set({ sleepAt: null, sleepMin: 0 });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

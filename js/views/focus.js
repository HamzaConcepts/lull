/* Focus page: name one thing, pick a length, watch the sun cross the plate. */
(function () {
  const L = (window.Lull = window.Lull || {});
  const { esc, $, $$, clamp, uid } = L.util;
  const S = L.Store;
  const A = L.Audio;
  const F = L.Focus;
  const ST = L.Stats;

  const LENGTHS = [15, 25, 45, 60, 90];
  let root = null;
  let drawnStatus = null;
  let lastClock = '';
  let cleanup = [];

  function clockHTML(text) {
    return text
      .split('')
      .map((ch) => (ch === ':' ? '<span class="c">:</span>' : `<span class="d">${ch}</span>`))
      .join('');
  }

  function raisedCount() {
    return Object.values(A.getLevels()).filter((v) => v > 0.05).length;
  }

  function currentMixName() {
    return A.isPlaying() && A.describe() ? A.describe() : 'Silence';
  }

  /* ---------- markup by state ---------- */

  function idleHTML(f) {
    const st = S.get();
    const custom = LENGTHS.indexOf(f.durationMin) === -1;
    const mixes = raisedCount();
    return `
      <form class="setup" id="setup" autocomplete="off">
        <div class="field">
          <label class="field-label" for="intention">What are you working on?</label>
          <input class="text" id="intention" maxlength="90" placeholder="One thing, for example: draft the methods section" value="${esc(f.intention)}">
        </div>
        <div class="field">
          <span class="field-label" id="len-label">Length</span>
          <div class="len-row" role="group" aria-labelledby="len-label" id="lengths">
            ${LENGTHS.map((m) => `<button type="button" class="chip" data-len="${m}" aria-pressed="${m === f.durationMin}">${m} min</button>`).join('')}
            <label class="custom-len"><span>or</span><input class="text" id="custom" type="number" min="1" max="240" inputmode="numeric" placeholder="25" aria-label="Custom length in minutes" value="${custom ? f.durationMin : ''}"><span>min</span></label>
          </div>
        </div>
        <label class="check"><input type="checkbox" id="autoplay" ${st.autoplay && mixes ? 'checked' : ''} ${mixes ? '' : 'disabled'}> Play my mix while I work${mixes ? '' : ' (set one up on the Mix page first)'}</label>
        <div class="start-row">
          <button class="disc" type="submit">Start</button>
          <p class="hint">The timer keeps running if you switch pages.</p>
        </div>
      </form>`;
  }

  function runningHTML(f) {
    const paused = f.status === 'paused';
    return `
      <p class="intent">${f.intention ? '“' + esc(f.intention) + '”' : 'An unnamed stretch of work'}</p>
      <div class="actions">
        <button class="btn btn-ink" type="button" id="pause">${paused ? 'Resume' : 'Pause'}</button>
        <button class="btn" type="button" id="finish">Finish early</button>
        <button class="btn btn-quiet" type="button" id="abandon">Discard session</button>
      </div>`;
  }

  function reflectHTML(f) {
    const p = f.pending || { minutes: 0, completedFully: true };
    return `
      <form class="reflect" id="reflect">
        <h2 class="reflect-title">${p.completedFully ? 'The sun has set.' : 'Session ended early.'} ${L.util.nums(esc(ST.formatMinutes(p.minutes)))} focused.</h2>
        <fieldset class="rating">
          <legend>How did it go?</legend>
          <div class="rating-row">
            ${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}"><span class="dotty">${n}</span></label>`).join('')}
          </div>
          <div class="rating-ends" aria-hidden="true"><span>Scattered</span><span>In flow</span></div>
        </fieldset>
        <div class="field">
          <label class="field-label" for="note">Note for later (optional)</label>
          <textarea class="text" id="note" maxlength="280" placeholder="What got done, or what got in the way?"></textarea>
        </div>
        <div class="actions">
          <button class="btn btn-ink" type="submit">Save to ledger</button>
          <button class="btn btn-quiet" type="button" id="discard">Discard</button>
        </div>
      </form>`;
  }

  function sideHTML() {
    const playing = A.isPlaying();
    const mix = A.describe();
    return `
      <aside class="side" aria-label="Sound and how it works">
        <div>
          <h2>Sound</h2>
          <p class="sound-now" id="sound-now">${playing ? 'Playing ' + esc(mix || 'nothing yet') + '.' : mix ? esc(mix) + ' is set up but stopped.' : 'Silent. Nothing is set up yet.'}</p>
          <button class="btn" type="button" id="sound-toggle">${playing ? 'Stop sound' : 'Play mix'}</button>
        </div>
        <div>
          <h2>How the plate works</h2>
          <ol class="how">
            <li>The sheet starts pale and unexposed.</li>
            <li>As time passes the sun crosses the sky and the print develops to deep blue.</li>
            <li>When the sun sets, rate the session. It is saved to your ledger.</li>
          </ol>
        </div>
      </aside>`;
  }

  /* ---------- drawing and updating ---------- */

  function draw() {
    const f = S.get().focus;
    drawnStatus = f.status;
    const main = f.status === 'idle' ? idleHTML(f) : f.status === 'reflect' ? reflectHTML(f) : runningHTML(f);
    root.innerHTML = `
      <div class="focus-grid">
        <section aria-label="Timer">
          <div class="clock" id="clock" role="timer" aria-label="Time remaining"></div>
          <p class="clock-sub" id="clock-sub"></p>
          ${main}
        </section>
        ${sideHTML()}
      </div>`;
    lastClock = '';
    bind(f);
    paint();
  }

  function paint() {
    const f = S.get().focus;
    if (f.status !== drawnStatus) return draw();
    const now = Date.now();
    const text = ST.formatClock(F.remaining(f, now));
    if (text !== lastClock) {
      $('#clock', root).innerHTML = clockHTML(text);
      lastClock = text;
    }
    const sub = { idle: 'Ready when you are.', running: 'Sun is crossing.', paused: 'Paused. The sun is holding still.', reflect: 'Finished.' }[f.status];
    $('#clock-sub', root).textContent = sub;
    const p = F.progress(f, now);
    L.Horizon.set({ sun: f.status === 'idle' ? 0 : p, exposure: p });
    const caption = {
      idle: 'Unexposed. Start a session to print it.',
      running: 'Exposure ' + Math.round(p * 100) + '%',
      paused: 'Exposure held at ' + Math.round(p * 100) + '%',
      reflect: 'Fully exposed. A finished print.',
    }[f.status];
    L.setCaption(caption);
    const snow = $('#sound-now', root);
    if (snow) {
      const playing = A.isPlaying();
      const mix = A.describe();
      snow.textContent = playing ? 'Playing ' + (mix || 'nothing yet') + '.' : mix ? mix + ' is set up but stopped.' : 'Silent. Nothing is set up yet.';
      $('#sound-toggle', root).textContent = playing ? 'Stop sound' : 'Play mix';
    }
  }

  function setFocus(next) {
    S.set({ focus: next });
    draw();
  }

  /* ---------- events ---------- */

  function bind(f) {
    $('#sound-toggle', root).addEventListener('click', () => {
      if (A.isPlaying()) A.stop();
      else if (raisedCount()) A.play();
      else L.toast('Set up a mix on the Mix page first.');
      paint();
    });

    if (f.status === 'idle') {
      const intention = $('#intention', root);
      intention.addEventListener('input', () => S.set({ focus: Object.assign({}, S.get().focus, { intention: intention.value }) }));

      $('#lengths', root).addEventListener('click', (e) => {
        const b = e.target.closest('[data-len]');
        if (!b) return;
        S.set({ focus: Object.assign({}, S.get().focus, { durationMin: Number(b.dataset.len) }) });
        $('#custom', root).value = '';
        $$('#lengths .chip', root).forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        paint();
      });
      $('#custom', root).addEventListener('input', (e) => {
        const v = parseInt(e.target.value, 10);
        if (!v) return;
        S.set({ focus: Object.assign({}, S.get().focus, { durationMin: clamp(v, 1, 240) }) });
        $$('#lengths .chip', root).forEach((c) => c.setAttribute('aria-pressed', 'false'));
        paint();
      });
      const auto = $('#autoplay', root);
      auto.addEventListener('change', () => S.set({ autoplay: auto.checked }));

      $('#setup', root).addEventListener('submit', (e) => {
        e.preventDefault();
        const cur = S.get().focus;
        if (auto.checked && !auto.disabled && !A.isPlaying()) A.play();
        else A.prime();
        const next = F.start(cur, { durationMin: cur.durationMin, intention: intention.value, mix: currentMixName() }, Date.now());
        setFocus(next);
      });
    }

    if (f.status === 'running' || f.status === 'paused') {
      $('#pause', root).addEventListener('click', () => {
        const cur = S.get().focus;
        setFocus(cur.status === 'running' ? F.pause(cur, Date.now()) : F.resume(cur, Date.now()));
      });
      $('#finish', root).addEventListener('click', () => {
        const next = F.finish(S.get().focus, Date.now(), true);
        S.set({ focus: next });
        draw();
      });
      L.util.confirmClick($('#abandon', root), 'Discard? Click again', () => {
        setFocus(F.reset(S.get().focus));
        L.toast('Session discarded');
      });
    }

    if (f.status === 'reflect') {
      $('#reflect', root).addEventListener('submit', (e) => {
        e.preventDefault();
        const cur = S.get().focus;
        const rating = ($('input[name=rating]:checked', root) || {}).value;
        const session = F.toSession(cur, { rating, note: $('#note', root).value }, uid());
        if (session) S.addSession(session);
        S.set({ focus: Object.assign(F.reset(cur), { intention: '' }) });
        draw();
        L.toast('Saved to ledger', { label: 'View ledger', fn: () => (location.hash = '#/ledger') });
      });
      $('#discard', root).addEventListener('click', () => {
        S.set({ focus: Object.assign(F.reset(S.get().focus), { intention: '' }) });
        draw();
        L.toast('Session discarded');
      });
    }
  }

  function render(ctx) {
    root = ctx.body;
    ctx.head.innerHTML = `<h1>Start a session</h1><p class="lede">Name one thing and choose a length. The sun crosses the plate as time passes, and the print develops as you work.</p>`;
    draw();
  }

  L.views = L.views || {};
  L.views.focus = {
    render,
    tick: paint,
    /** Called by the app when a session ends in the background. */
    refresh() {
      if (root) draw();
    },
    destroy() {
      cleanup.forEach((fn) => fn());
      cleanup = [];
      root = null;
      drawnStatus = null;
    },
  };
})();

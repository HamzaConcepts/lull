/* Mix page: six sound layers, play/stop, volume, sleep timer, presets. */
(function () {
  const L = (window.Lull = window.Lull || {});
  const { esc, $, $$ } = L.util;
  const S = L.Store;
  const A = L.Audio;

  const SLEEP = [0, 15, 30, 60];
  let root = null;
  let cleanup = [];

  function pct(v) {
    return Math.round(v * 100);
  }

  function paintSlider(input) {
    input.style.setProperty('--v', input.value + '%');
    input.setAttribute('aria-valuetext', input.value + ' percent');
  }

  function layersHTML() {
    const lv = A.getLevels();
    return A.defs
      .map((d) => {
        const v = pct(lv[d.id] || 0);
        return `<li data-id="${d.id}" class="${v > 0 ? 'on' : ''}">
          <div><span class="layer-name">${d.name}</span><span class="layer-note" id="note-${d.id}">${d.note}</span></div>
          <input type="range" min="0" max="100" value="${v}" id="lv-${d.id}" aria-label="${d.name} level" aria-describedby="note-${d.id}" style="--v:${v}%">
          <output class="layer-val" for="lv-${d.id}">${v}%</output>
        </li>`;
      })
      .join('');
  }

  function presetsHTML() {
    const builtin = A.presets.map((p) => `<button type="button" class="chip" data-preset="${p.id}">${esc(p.name)}</button>`);
    const mine = S.get().presets.map(
      (p) => `<span class="chip-wrap"><button type="button" class="chip" data-mine="${p.id}">${esc(p.name)}</button><button type="button" class="chip-x" data-del="${p.id}" aria-label="Delete preset ${esc(p.name)}">×</button></span>`
    );
    return builtin.concat(mine).join('');
  }

  function sleepHTML() {
    const cur = S.get().sleepMin || 0;
    return SLEEP.map((m) => `<button type="button" class="chip" data-sleep="${m}" aria-pressed="${m === cur}">${m ? m + ' min' : 'Never'}</button>`).join('');
  }

  function syncSliders() {
    const lv = A.getLevels();
    A.defs.forEach((d) => {
      const input = $('#lv-' + d.id, root);
      if (!input) return;
      input.value = pct(lv[d.id] || 0);
      paintSlider(input);
      const li = input.closest('li');
      li.classList.toggle('on', input.value > 0);
      $('output', li).textContent = input.value + '%';
    });
  }

  function persistLevels() {
    S.set({ levels: A.getLevels() });
  }

  function paintPlay() {
    const btn = $('#play', root);
    if (!btn) return;
    const playing = A.isPlaying();
    btn.setAttribute('aria-pressed', String(playing));
    btn.textContent = playing ? 'Stop' : 'Play';
    const mix = A.describe();
    $('#play-state', root).innerHTML = playing ? `<b>Playing</b>${esc(mix || 'All layers are at zero')}` : `<b>Stopped</b>${mix ? esc(mix) + ' is ready' : 'Raise a layer to begin'}`;
  }

  function startIfNeeded() {
    if (!A.isPlaying() && Object.values(A.getLevels()).some((v) => v > 0)) {
      if (!A.play()) L.toast('This browser cannot generate audio.');
    }
  }

  function applyLevels(map) {
    A.defs.forEach((d) => A.setLevel(d.id, map[d.id] || 0));
    syncSliders();
    persistLevels();
    startIfNeeded();
  }

  function render(ctx) {
    root = ctx.body;
    ctx.head.innerHTML = `<h1>Mix a sound for deep work</h1><p class="lede">Six layers, generated live in your browser. Raise the ones you want and leave the rest at zero.</p>`;
    L.setCaption('');

    root.innerHTML = `
      <div class="mix-grid">
        <section aria-label="Sound layers"><ul class="layers" id="layers">${layersHTML()}</ul></section>
        <aside class="console" aria-label="Playback">
          <div class="console-play">
            <button type="button" class="disc" id="play" aria-pressed="false">Play</button>
            <p id="play-state" aria-live="polite"></p>
          </div>
          <div class="field">
            <label class="field-label" for="master">Volume</label>
            <input type="range" id="master" min="0" max="100" value="${pct(A.getMaster())}" style="--v:${pct(A.getMaster())}%">
          </div>
          <div class="field">
            <span class="field-label" id="sleep-label">Stop after</span>
            <div class="chips" role="group" aria-labelledby="sleep-label" id="sleep">${sleepHTML()}</div>
            <p class="hint" id="sleep-left"></p>
          </div>
          <div class="field">
            <span class="field-label" id="preset-label">Presets</span>
            <div class="chips" id="presets" role="group" aria-labelledby="preset-label">${presetsHTML()}</div>
            <form class="preset-save" id="preset-form">
              <label class="sr" for="preset-name">Preset name</label>
              <input class="text" id="preset-name" maxlength="28" placeholder="Name this mix" autocomplete="off">
              <button class="btn" type="submit">Save mix</button>
            </form>
          </div>
        </aside>
      </div>`;

    $$('#layers input[type=range]', root).forEach(paintSlider);
    paintPlay();
    L.Horizon.set({ sun: null, exposure: 1 });

    const onChange = () => paintPlay();
    A.on('change', onChange);
    cleanup.push(() => A.off('change', onChange));

    // Layer sliders
    $('#layers', root).addEventListener('input', (e) => {
      const input = e.target.closest('input[type=range]');
      if (!input) return;
      const id = input.closest('li').dataset.id;
      paintSlider(input);
      A.setLevel(id, input.value / 100);
      const li = input.closest('li');
      li.classList.toggle('on', input.value > 0);
      $('output', li).textContent = input.value + '%';
      persistLevels();
      startIfNeeded();
    });
    $('#layers', root).addEventListener('mouseover', (e) => {
      const li = e.target.closest('li');
      L.Horizon.highlight(li ? li.dataset.id : null);
    });
    $('#layers', root).addEventListener('mouseleave', () => L.Horizon.highlight(null));
    $('#layers', root).addEventListener('focusin', (e) => L.Horizon.highlight(e.target.closest('li').dataset.id));
    $('#layers', root).addEventListener('focusout', () => L.Horizon.highlight(null));
    cleanup.push(() => L.Horizon.highlight(null));

    // Play / stop
    $('#play', root).addEventListener('click', () => {
      if (A.isPlaying()) A.stop();
      else {
        if (!Object.values(A.getLevels()).some((v) => v > 0)) {
          applyLevels({ rain: 0.6, hum: 0.25 });
          L.toast('Started with a little rain. Adjust the layers any time.');
          return;
        }
        if (!A.play()) L.toast('This browser cannot generate audio.');
      }
    });

    // Volume
    $('#master', root).addEventListener('input', (e) => {
      paintSlider(e.target);
      A.setMaster(e.target.value / 100);
      S.set({ master: A.getMaster() });
    });

    // Sleep timer
    $('#sleep', root).addEventListener('click', (e) => {
      const b = e.target.closest('[data-sleep]');
      if (!b) return;
      const m = Number(b.dataset.sleep);
      S.set({ sleepMin: m, sleepAt: m ? Date.now() + m * 60000 : null });
      $('#sleep', root).innerHTML = sleepHTML();
      if (m && !A.isPlaying()) startIfNeeded();
      paintSleep();
    });

    // Presets
    $('#presets', root).addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        S.removePreset(del.dataset.del);
        $('#presets', root).innerHTML = presetsHTML();
        L.toast('Preset deleted');
        return;
      }
      const b = e.target.closest('[data-preset],[data-mine]');
      if (!b) return;
      const list = b.dataset.preset ? A.presets : S.get().presets;
      const p = list.find((x) => x.id === (b.dataset.preset || b.dataset.mine));
      if (p) applyLevels(p.levels);
    });
    $('#preset-form', root).addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#preset-name', root);
      const name = input.value.trim();
      const levels = A.getLevels();
      if (!name) {
        L.toast('Give the mix a name first.');
        input.focus();
        return;
      }
      if (!Object.values(levels).some((v) => v > 0)) {
        L.toast('Raise at least one layer before saving.');
        return;
      }
      S.savePreset(name, levels);
      input.value = '';
      $('#presets', root).innerHTML = presetsHTML();
      L.toast('Saved “' + name + '”');
    });

    paintSleep();
  }

  function paintSleep() {
    const el = $('#sleep-left', root);
    if (!el) return;
    const at = S.get().sleepAt;
    el.textContent = at ? 'Fades out in ' + L.Stats.formatMinutes(Math.max(1, Math.ceil((at - Date.now()) / 60000))) + '.' : '';
  }

  L.views = L.views || {};
  L.views.mix = {
    render,
    tick: paintSleep,
    destroy() {
      cleanup.forEach((fn) => fn());
      cleanup = [];
      root = null;
    },
  };
})();

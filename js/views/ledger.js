/* Ledger page: summary, the week as seven prints, entries by day, add / remove / export. */
(function () {
  const L = (window.Lull = window.Lull || {});
  const { esc, $, $$, uid } = L.util;
  const S = L.Store;
  const ST = L.Stats;

  let root = null;
  let range = 'all'; // 'all' | 'week'
  let lastRemoved = null;

  const SAMPLE_WHAT = [
    'Draft the methods section', 'Review pull requests', 'Read two chapters', 'Plan next week',
    'Clear the inbox', 'Sketch the landing page', 'Practice scales', 'Outline the essay', 'Fix the flaky test', 'Write thank-you notes',
  ];
  const SAMPLE_NOTES = ['', '', 'Phone stayed in the other room.', 'Got stuck on the second half.', '', 'Rain helped.', '', 'Finished early, kept going.'];
  const SAMPLE_MIX = ['Rain and Hum', 'Embers and Wind', 'Waves', 'Silence', 'Hum', 'Rain'];

  function makeSamples() {
    const out = [];
    const now = Date.now();
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let day = 0; day < 8; day++) {
      const n = day === 5 ? 0 : 1 + Math.floor(rnd() * 2.4);
      for (let k = 0; k < n; k++) {
        const d = new Date(now);
        d.setDate(d.getDate() - day);
        d.setHours(9 + k * 4 + Math.floor(rnd() * 2), Math.floor(rnd() * 60), 0, 0);
        if (d.getTime() > now) d.setTime(now - (k + 1) * 3600000);
        const minutes = [25, 25, 45, 50, 15, 60][Math.floor(rnd() * 6)];
        out.push({
          id: uid() + k + day,
          intention: SAMPLE_WHAT[Math.floor(rnd() * SAMPLE_WHAT.length)],
          minutes,
          completedFully: rnd() > 0.15,
          endedAt: d.getTime(),
          rating: 2 + Math.floor(rnd() * 4),
          note: SAMPLE_NOTES[Math.floor(rnd() * SAMPLE_NOTES.length)],
          mix: SAMPLE_MIX[Math.floor(rnd() * SAMPLE_MIX.length)],
          sample: true,
        });
      }
    }
    return out;
  }

  function visibleSessions() {
    const all = S.get().sessions;
    if (range === 'all') return all;
    const start = ST.addDays(ST.startOfDay(Date.now()), -6);
    return all.filter((s) => s.endedAt >= start);
  }

  function summaryHTML(all) {
    const now = Date.now();
    const t = ST.totals(all, now);
    const week = t.weekCount
      ? `${ST.formatMinutes(t.weekMinutes)} across ${t.weekCount} ${t.weekCount === 1 ? 'session' : 'sessions'} this week.`
      : 'Nothing logged in the last seven days.';
    const bits = [];
    if (t.streak) bits.push(`${t.streak} ${t.streak === 1 ? 'day' : 'days'} in a row`);
    if (t.avgRating != null) bits.push(`average rating ${t.avgRating.toFixed(1)} of 5`);
    if (t.longest) bits.push(`longest session ${ST.formatMinutes(t.longest)}`);
    return `<p class="summary">${L.util.nums(week)}</p>${bits.length ? `<p class="summary-sub">${bits.join(', ').replace(/^./, (c) => c.toUpperCase())}.</p>` : ''}`;
  }

  /** Seven small prints. The deeper the blue, the more minutes that day. */
  function weekHTML(all) {
    const buckets = ST.weekBuckets(all, Date.now());
    const goal = 120;
    return `<section class="week" aria-label="This week">
      <h2>The last seven days</h2>
      <div class="prints">
        ${buckets
          .map((b) => {
            const e = Math.min(1, b.minutes / goal);
            const mix = Math.round((1 - e) * 88);
            return `<div class="print ${b.isToday ? 'today' : ''}">
              <span class="swatch" style="background:color-mix(in srgb, var(--veil) ${mix}%, var(--plate-2));" role="img" aria-label="${b.label}: ${b.minutes} minutes"></span>
              ${esc(b.label)}<b>${b.minutes ? b.minutes + 'm' : '0'}</b>
            </div>`;
          })
          .join('')}
      </div>
    </section>`;
  }

  function entryHTML(s) {
    const dots = s.rating ? `<span class="rated" role="img" aria-label="Rated ${s.rating} of 5">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= s.rating ? 'f' : ''}"></i>`).join('')}</span>` : '';
    const meta = [ST.formatMinutes(s.minutes), s.completedFully ? null : 'cut short', s.mix && s.mix !== 'Silence' ? 'with ' + s.mix : 'in silence', s.sample ? 'sample' : null].filter(Boolean).join(', ');
    return `<li class="entry" data-id="${esc(s.id)}">
      <time datetime="${new Date(s.endedAt).toISOString()}">${ST.formatTime(s.endedAt)}</time>
      <div>
        <p class="entry-title">${s.intention ? esc(s.intention) : 'Unnamed session'}</p>
        <p class="entry-meta">${esc(meta)}</p>
        ${s.note ? `<p class="entry-note">${esc(s.note)}</p>` : ''}
      </div>
      <div class="entry-side">${dots}<button type="button" class="btn btn-quiet remove" data-remove="${esc(s.id)}" aria-label="Remove ${esc(s.intention || 'unnamed session')}">Remove</button></div>
    </li>`;
  }

  function listHTML(sessions) {
    const now = Date.now();
    return ST.groupByDay(sessions)
      .map((g) => {
        const h = ST.formatDayHeading(g.ts, now);
        return `<section class="day"><h3>${h.name}<span class="date">${h.date}</span><span class="total">${ST.formatMinutes(g.minutes)}</span></h3><ul>${g.items.map(entryHTML).join('')}</ul></section>`;
      })
      .join('');
  }

  function addFormHTML() {
    const today = ST.dayKey(Date.now());
    return `<details class="add-entry" id="add-entry">
      <summary>Add a past session</summary>
      <form class="add-form" id="add-form" autocomplete="off">
        <div class="field wide"><label class="field-label" for="a-what">What was it?</label><input class="text" id="a-what" maxlength="90" placeholder="For example: read two chapters"></div>
        <div class="field"><label class="field-label" for="a-min">Minutes</label><input class="text" id="a-min" type="number" min="1" max="600" required placeholder="25"></div>
        <div class="field"><label class="field-label" for="a-date">Date</label><input class="text" id="a-date" type="date" required value="${today}" max="${today}"></div>
        <div class="field"><label class="field-label" for="a-rating">Rating</label>
          <select class="text" id="a-rating"><option value="0">Skip</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n}</option>`).join('')}</select></div>
        <div class="field wide"><label class="field-label" for="a-note">Note (optional)</label><input class="text" id="a-note" maxlength="280"></div>
        <div class="wide"><button class="btn btn-ink" type="submit">Add to ledger</button></div>
      </form>
    </details>`;
  }

  function emptyHTML() {
    return `<div class="empty"><h2>No sessions yet</h2><p>Finish a focus session and it shows up here with its length, rating and note. You can also fill the page with sample entries to see how it looks.</p>
      <div class="actions"><a class="btn btn-ink" href="#/focus">Start a session</a><button class="btn" type="button" id="load-samples">Add sample entries</button></div></div>`;
  }

  function draw(keepOpen) {
    const st = S.get();
    const all = st.sessions;
    const t = ST.totals(all, Date.now());
    L.Horizon.set({ sun: null, exposure: Math.min(1, t.todayMinutes / 90) });
    L.setCaption(t.todayMinutes ? `Today’s print is ${Math.round(Math.min(1, t.todayMinutes / 90) * 100)}% developed (${ST.formatMinutes(t.todayMinutes)} of 90).` : 'Today’s print is unexposed. Focus time develops it.');

    if (!all.length) {
      root.innerHTML = emptyHTML() + addFormHTML();
      bind();
      return;
    }
    const shown = visibleSessions();
    const hasSamples = all.some((s) => s.sample);
    root.innerHTML = `
      ${summaryHTML(all)}
      ${weekHTML(all)}
      <div class="ledger-tools">
        <div class="chips" role="group" aria-label="Show">
          <button type="button" class="chip" data-range="all" aria-pressed="${range === 'all'}">All sessions</button>
          <button type="button" class="chip" data-range="week" aria-pressed="${range === 'week'}">Last 7 days</button>
        </div>
        <div class="grow">
          <button type="button" class="btn" id="export">Download CSV</button>
          ${hasSamples ? '<button type="button" class="btn btn-quiet" id="clear-samples">Remove samples</button>' : ''}
          <button type="button" class="btn btn-quiet" id="clear-all">Clear ledger</button>
        </div>
      </div>
      ${addFormHTML()}
      ${shown.length ? listHTML(shown) : '<p class="hint">No sessions in the last seven days.</p>'}`;
    if (keepOpen) $('#add-entry', root).open = true;
    bind();
  }

  function bind() {
    const samples = $('#load-samples', root);
    if (samples) samples.addEventListener('click', () => {
      makeSamples().forEach((s) => S.addSession(s));
      draw();
      L.toast('Sample entries added');
    });

    $$('[data-range]', root).forEach((b) =>
      b.addEventListener('click', () => {
        range = b.dataset.range;
        draw();
      })
    );

    const exp = $('#export', root);
    if (exp) exp.addEventListener('click', () => {
      const blob = new Blob([ST.toCSV(S.get().sessions)], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'lull-ledger-' + ST.dayKey(Date.now()) + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });

    const cs = $('#clear-samples', root);
    if (cs) cs.addEventListener('click', () => {
      S.clearSessions(true);
      draw();
      L.toast('Samples removed');
    });
    const ca = $('#clear-all', root);
    if (ca) L.util.confirmClick(ca, 'Delete everything? Click again', () => {
      S.clearSessions(false);
      draw();
      L.toast('Ledger cleared');
    });

    root.addEventListener('click', onRemove);

    const form = $('#add-form', root);
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      const minutes = parseInt($('#a-min', root).value, 10);
      const dateStr = $('#a-date', root).value;
      if (!minutes || minutes < 1 || !dateStr) {
        L.toast('Enter the minutes and a date.');
        return;
      }
      const [y, m, d] = dateStr.split('-').map(Number);
      const when = new Date(y, m - 1, d, 12, 0, 0);
      const now = new Date();
      const endedAt = ST.dayKey(when) === ST.dayKey(now) ? now.getTime() : when.getTime();
      S.addSession({
        id: uid(),
        intention: $('#a-what', root).value.trim().slice(0, 90),
        minutes: Math.min(600, minutes),
        completedFully: true,
        endedAt,
        rating: Number($('#a-rating', root).value) || 0,
        note: $('#a-note', root).value.trim().slice(0, 280),
        mix: 'Silence',
      });
      draw(false);
      L.toast('Added to ledger');
    });
  }

  function onRemove(e) {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    const removed = S.removeSession(b.dataset.remove);
    if (!removed) return;
    lastRemoved = removed;
    draw();
    L.toast('Session removed', {
      label: 'Undo',
      fn: () => {
        if (lastRemoved) S.addSession(lastRemoved);
        lastRemoved = null;
        if (root) draw();
      },
    });
  }

  function render(ctx) {
    root = ctx.body;
    ctx.head.innerHTML = `<h1>Ledger</h1><p class="lede">Every finished session, newest first. It stays on this device.</p>`;
    draw();
  }

  L.views = L.views || {};
  L.views.ledger = {
    render,
    destroy() {
      if (root) root.removeEventListener('click', onRemove);
      root = null;
    },
  };
})();

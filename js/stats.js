/* Pure functions for ledger maths. Works in the browser (window.Lull.Stats) and in Node (tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.Lull = root.Lull || {};
    root.Lull.Stats = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = (n) => String(n).padStart(2, '0');
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function dayKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function startOfDay(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function addDays(ts, n) {
    const d = new Date(ts);
    d.setDate(d.getDate() + n);
    return d.getTime();
  }

  /** The last 7 calendar days (oldest first) with minutes focused on each. */
  function weekBuckets(sessions, now) {
    const today = startOfDay(now);
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const ts = addDays(today, -i);
      out.push({ key: dayKey(ts), ts, label: DAY_SHORT[new Date(ts).getDay()], minutes: 0, isToday: i === 0 });
    }
    const byKey = {};
    out.forEach((b) => (byKey[b.key] = b));
    sessions.forEach((s) => {
      const b = byKey[dayKey(s.endedAt)];
      if (b) b.minutes += s.minutes;
    });
    return out;
  }

  /** Consecutive days with at least one session, counting back from today (or yesterday). */
  function streak(sessions, now) {
    const days = new Set(sessions.map((s) => dayKey(s.endedAt)));
    let cursor = startOfDay(now);
    if (!days.has(dayKey(cursor))) cursor = addDays(cursor, -1);
    let n = 0;
    while (days.has(dayKey(cursor))) {
      n++;
      cursor = addDays(cursor, -1);
    }
    return n;
  }

  function totals(sessions, now) {
    const weekStart = addDays(startOfDay(now), -6);
    const week = sessions.filter((s) => s.endedAt >= weekStart);
    const rated = sessions.filter((s) => s.rating > 0);
    return {
      weekMinutes: week.reduce((a, s) => a + s.minutes, 0),
      weekCount: week.length,
      totalMinutes: sessions.reduce((a, s) => a + s.minutes, 0),
      totalCount: sessions.length,
      avgRating: rated.length ? rated.reduce((a, s) => a + s.rating, 0) / rated.length : null,
      longest: sessions.reduce((a, s) => Math.max(a, s.minutes), 0),
      streak: streak(sessions, now),
      todayMinutes: sessions.filter((s) => dayKey(s.endedAt) === dayKey(now)).reduce((a, s) => a + s.minutes, 0),
    };
  }

  /** Newest first, grouped by calendar day. */
  function groupByDay(sessions) {
    const sorted = sessions.slice().sort((a, b) => b.endedAt - a.endedAt);
    const groups = [];
    sorted.forEach((s) => {
      const key = dayKey(s.endedAt);
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) {
        g = { key, ts: startOfDay(s.endedAt), minutes: 0, items: [] };
        groups.push(g);
      }
      g.minutes += s.minutes;
      g.items.push(s);
    });
    return groups;
  }

  function formatMinutes(m) {
    m = Math.round(m);
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? h + ' h ' + r + ' min' : h + ' h';
  }

  /** 1500000 -> "25:00"; hours appear only when needed. */
  function formatClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }

  function formatDayHeading(ts, now) {
    const d = new Date(ts);
    const diff = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
    const long = DAY_LONG[d.getDay()];
    const date = d.getDate() + ' ' + MONTHS[d.getMonth()];
    if (diff === 0) return { name: 'Today', date };
    if (diff === 1) return { name: 'Yesterday', date };
    return { name: long, date };
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function csvCell(v) {
    let s = String(v == null ? '' : v);
    // Stop spreadsheet apps from running a cell as a formula.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(sessions) {
    const head = ['date', 'time', 'intention', 'minutes', 'finished', 'rating', 'note', 'sound'];
    const rows = sessions
      .slice()
      .sort((a, b) => a.endedAt - b.endedAt)
      .map((s) =>
        [dayKey(s.endedAt), formatTime(s.endedAt), s.intention, s.minutes, s.completedFully ? 'yes' : 'cut short', s.rating || '', s.note, s.mix].map(csvCell).join(',')
      );
    return [head.join(',')].concat(rows).join('\n');
  }

  return { dayKey, startOfDay, addDays, weekBuckets, streak, totals, groupByDay, formatMinutes, formatClock, formatDayHeading, formatTime, toCSV };
});

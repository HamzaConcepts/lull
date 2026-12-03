/* Focus session state machine. Pure functions: (state, now) -> new state. Works in browser and Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.Lull = root.Lull || {};
    root.Lull.Focus = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const MIN = 60000;

  function initial() {
    return { status: 'idle', durationMin: 25, intention: '', startedAt: null, endsAt: null, remainingMs: null, mix: '', pending: null };
  }

  function start(f, opts, now) {
    const durationMin = Math.max(1, Math.min(240, Math.round(opts.durationMin || f.durationMin)));
    return Object.assign({}, f, {
      status: 'running',
      durationMin,
      intention: String(opts.intention || '').trim().slice(0, 90),
      mix: opts.mix || '',
      startedAt: now,
      endsAt: now + durationMin * MIN,
      remainingMs: null,
      pending: null,
    });
  }

  function pause(f, now) {
    if (f.status !== 'running') return f;
    return Object.assign({}, f, { status: 'paused', remainingMs: Math.max(0, f.endsAt - now), endsAt: null });
  }

  function resume(f, now) {
    if (f.status !== 'paused') return f;
    return Object.assign({}, f, { status: 'running', endsAt: now + f.remainingMs, remainingMs: null });
  }

  function remaining(f, now) {
    if (f.status === 'running') return Math.max(0, f.endsAt - now);
    if (f.status === 'paused') return f.remainingMs;
    if (f.status === 'reflect') return 0;
    return f.durationMin * MIN;
  }

  /** 0 at the start, 1 when the sun has set. */
  function progress(f, now) {
    if (f.status === 'idle') return 0;
    if (f.status === 'reflect') return 1;
    const total = f.durationMin * MIN;
    return Math.min(1, Math.max(0, 1 - remaining(f, now) / total));
  }

  function finish(f, now, early) {
    if (f.status !== 'running' && f.status !== 'paused') return f;
    const total = f.durationMin * MIN;
    const elapsed = early ? total - remaining(f, now) : total;
    return Object.assign({}, f, {
      status: 'reflect',
      endsAt: null,
      remainingMs: null,
      pending: {
        intention: f.intention,
        minutes: early ? Math.max(1, Math.round(elapsed / MIN)) : f.durationMin,
        completedFully: !early,
        endedAt: early ? now : f.endsAt,
        mix: f.mix,
      },
    });
  }

  /** Called on a timer: ends the session if the clock ran out. Returns the same object if nothing changed. */
  function tick(f, now) {
    if (f.status === 'running' && now >= f.endsAt) return finish(f, now, false);
    return f;
  }

  function reset(f) {
    return Object.assign({}, f, { status: 'idle', startedAt: null, endsAt: null, remainingMs: null, pending: null });
  }

  /** Turn the pending result plus the reflection into a ledger entry. */
  function toSession(f, reflection, id) {
    const p = f.pending;
    if (!p) return null;
    return {
      id,
      intention: p.intention,
      minutes: p.minutes,
      completedFully: p.completedFully,
      endedAt: p.endedAt,
      rating: reflection && reflection.rating ? Number(reflection.rating) : 0,
      note: reflection && reflection.note ? String(reflection.note).trim().slice(0, 280) : '',
      mix: p.mix || 'Silence',
    };
  }

  return { initial, start, pause, resume, remaining, progress, finish, tick, reset, toSession };
});

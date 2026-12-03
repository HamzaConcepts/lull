/* Persistence. One JSON blob in localStorage, with an in-memory fallback if storage is blocked. */
(function () {
  const L = (window.Lull = window.Lull || {});
  const KEY = 'lull.v1';

  function defaults() {
    return {
      theme: null,
      levels: {},
      master: 0.7,
      presets: [],
      sessions: [],
      focus: L.Focus.initial(),
      autoplay: true,
      sleepAt: null,
      sleepMin: 0,
    };
  }

  function load() {
    const d = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return d;
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return d;
      const out = Object.assign(d, p);
      out.focus = Object.assign(L.Focus.initial(), p.focus || {});
      if (!Array.isArray(out.sessions)) out.sessions = [];
      if (!Array.isArray(out.presets)) out.presets = [];
      if (!out.levels || typeof out.levels !== 'object') out.levels = {};
      return out;
    } catch (e) {
      return d;
    }
  }

  let state = load();
  const subs = new Set();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      /* storage full or blocked: keep working in memory */
    }
  }
  function emit() {
    subs.forEach((fn) => fn(state));
  }

  const Store = {
    get: () => state,
    set(patch) {
      Object.assign(state, patch);
      save();
      emit();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },

    addSession(s) {
      state.sessions = state.sessions.concat([s]);
      save();
      emit();
    },
    removeSession(id) {
      const found = state.sessions.find((s) => s.id === id) || null;
      state.sessions = state.sessions.filter((s) => s.id !== id);
      save();
      emit();
      return found;
    },
    clearSessions(onlySamples) {
      state.sessions = onlySamples ? state.sessions.filter((s) => !s.sample) : [];
      save();
      emit();
    },

    savePreset(name, levels) {
      const clean = {};
      Object.keys(levels).forEach((k) => {
        if (levels[k] > 0.01) clean[k] = Math.round(levels[k] * 100) / 100;
      });
      const preset = { id: L.util.uid(), name: String(name).trim().slice(0, 28), levels: clean };
      state.presets = state.presets.concat([preset]);
      save();
      emit();
      return preset;
    },
    removePreset(id) {
      state.presets = state.presets.filter((p) => p.id !== id);
      save();
      emit();
    },
  };

  L.Store = Store;
})();

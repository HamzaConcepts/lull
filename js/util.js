/* Small shared helpers. Everything hangs off window.Lull so the site runs from file:// too. */
(function () {
  const L = (window.Lull = window.Lull || {});

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  L.util = {
    /** Escape user text before it goes into innerHTML. */
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]),
    /** Wrap digits in a span so they can use lining figures (the display face has old-style ones). */
    nums: (html) => String(html).replace(/\d+/g, '<span class="num">$&</span>'),
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    $: (sel, root) => (root || document).querySelector(sel),
    $$: (sel, root) => Array.from((root || document).querySelectorAll(sel)),

    /** Two-step button: first click arms it, second click within 3s confirms. */
    confirmClick(btn, armedLabel, fn) {
      let timer = null;
      const original = btn.textContent;
      btn.addEventListener('click', () => {
        if (btn.dataset.armed === '1') {
          clearTimeout(timer);
          btn.dataset.armed = '';
          btn.textContent = original;
          fn();
          return;
        }
        btn.dataset.armed = '1';
        btn.textContent = armedLabel;
        timer = setTimeout(() => {
          btn.dataset.armed = '';
          btn.textContent = original;
        }, 3000);
      });
    },
  };

  /** Toast with an optional action button. */
  let toastTimer = null;
  L.toast = function (message, action) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = message;
    el.appendChild(span);
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action.label;
      b.addEventListener('click', () => {
        el.classList.remove('show');
        action.fn();
      });
      el.appendChild(b);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6500 : 3200);
  };
})();

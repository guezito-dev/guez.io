/**
 * /watchlist opt-in toggle for new timed-key alerts (logged-in only).
 * Same switch as /news: bell + browser push if the user enabled push.
 */
(function () {
  function t(key, fallback) {
    if (window.guezI18n && typeof window.guezI18n.t === 'function') {
      const out = window.guezI18n.t(key);
      if (out && out !== key) return out;
    }
    return fallback || key;
  }

  function setStatus(el, kind, text) {
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = '';
      el.classList.remove('is-ok', 'is-err');
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle('is-ok', kind === 'ok');
    el.classList.toggle('is-err', kind === 'err');
  }

  function init() {
    const root = document.querySelector('[data-watchlist-notify]');
    const input = document.getElementById('watchlist-notify-input');
    if (!root || !input) return;
    if (input.dataset.bound === '1') return;
    input.dataset.bound = '1';

    const statusEl = root.querySelector('[data-watchlist-notify-status]');

    function syncUi(on) {
      root.classList.toggle('is-on', Boolean(on));
      input.checked = Boolean(on);
    }

    input.addEventListener('change', async () => {
      const enabled = input.checked;
      input.disabled = true;
      root.classList.add('is-saving');
      setStatus(statusEl, null, '');

      const csrf = window.__GUEZ_AUTH__?.csrfToken || '';
      const body = new URLSearchParams();
      body.set('enabled', enabled ? '1' : '0');
      if (csrf) body.set('_csrf', csrf);

      try {
        const res = await fetch('/api/notification-prefs/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
          credentials: 'same-origin'
        });
        if (!res.ok) throw new Error('save failed');
        const data = await res.json();
        const on = Boolean(data.notifyWatchlist);
        syncUi(on);
        setStatus(
          statusEl,
          'ok',
          on
            ? t('watchlist.notify.savedOn', 'Alerts enabled for new timed keys.')
            : t('watchlist.notify.savedOff', 'Alerts disabled.')
        );
        window.setTimeout(() => setStatus(statusEl, null, ''), 2800);
      } catch {
        syncUi(!enabled);
        setStatus(
          statusEl,
          'err',
          t('watchlist.notify.error', 'Could not save. Try again.')
        );
      } finally {
        input.disabled = false;
        root.classList.remove('is-saving');
      }
    });

    if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
      window.guezI18n.apply(root);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('guez:langchange', () => {
    const root = document.querySelector('[data-watchlist-notify]');
    if (root && window.guezI18n) window.guezI18n.apply(root);
  });
})();

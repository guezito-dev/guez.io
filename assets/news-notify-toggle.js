/**
 * /news opt-in toggle for translated article alerts (logged-in only).
 * Aligns the switch right edge with the rightmost category chip (e.g. Event).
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

  /**
   * Place Notify so its right edge matches the rightmost category chip
   * (PATCH / EVENT / …) — never past it.
   */
  function alignNotifyWithCategoryChips() {
    const root = document.querySelector('[data-news-notify]');
    const row = root && root.closest('.news-tabs-row');
    const filters = document.querySelector('.news-tag-filters');
    if (!root || !row || !filters) return;

    const chips = filters.querySelectorAll('a.news-tag-filter, a.news-tag, .news-tag');
    if (!chips.length) {
      root.style.marginRight = '0';
      return;
    }

    // Reset first so measurement is stable with margin-left: auto
    root.style.marginLeft = 'auto';
    root.style.marginRight = '0';

    let maxRight = 0;
    chips.forEach((chip) => {
      const r = chip.getBoundingClientRect().right;
      if (r > maxRight) maxRight = r;
    });
    if (!maxRight) return;

    const rowRight = row.getBoundingClientRect().right;
    // Inset from the row's right edge so notify ends at maxRight
    let inset = rowRight - maxRight;
    if (!Number.isFinite(inset)) inset = 0;
    // Never push past the chips; clamp tiny float noise
    inset = Math.max(0, Math.round(inset * 10) / 10);
    root.style.marginRight = inset ? `${inset}px` : '0';
  }

  let alignTimer = null;
  function scheduleAlign() {
    if (alignTimer) window.clearTimeout(alignTimer);
    alignTimer = window.setTimeout(() => {
      alignTimer = null;
      alignNotifyWithCategoryChips();
    }, 40);
  }

  function init() {
    const root = document.querySelector('[data-news-notify]');
    const input = document.getElementById('news-notify-input');
    if (!root || !input) return;
    if (input.dataset.bound === '1') {
      scheduleAlign();
      return;
    }
    input.dataset.bound = '1';

    const statusEl = root.querySelector('[data-news-notify-status]');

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
        const res = await fetch('/api/notification-prefs/news', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
          credentials: 'same-origin'
        });
        if (!res.ok) throw new Error('save failed');
        const data = await res.json();
        const on = Boolean(data.notifyNews);
        syncUi(on);
        setStatus(
          statusEl,
          'ok',
          on
            ? t('news.notify.savedOn', 'Alerts enabled for new articles.')
            : t('news.notify.savedOff', 'Alerts disabled.')
        );
        window.setTimeout(() => setStatus(statusEl, null, ''), 2800);
        scheduleAlign();
      } catch {
        syncUi(!enabled);
        setStatus(
          statusEl,
          'err',
          t('news.notify.error', 'Could not save. Try again.')
        );
      } finally {
        input.disabled = false;
        root.classList.remove('is-saving');
      }
    });

    if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
      window.guezI18n.apply(root);
    }

    scheduleAlign();
    // After fonts / i18n labels settle
    window.setTimeout(alignNotifyWithCategoryChips, 120);
    window.setTimeout(alignNotifyWithCategoryChips, 400);

    window.addEventListener('resize', scheduleAlign);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleAlign).catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('guez:langchange', () => {
    const root = document.querySelector('[data-news-notify]');
    if (root && window.guezI18n) window.guezI18n.apply(root);
    scheduleAlign();
    window.setTimeout(alignNotifyWithCategoryChips, 80);
  });
})();

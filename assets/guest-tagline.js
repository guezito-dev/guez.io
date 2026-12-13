(function () {
  const INTERVAL_MS = 5500;
  const timers = new WeakMap();

  function parseRotateKeys(el) {
    const raw = el.dataset.guezTaglineRotate || '';
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }

  function applyTaglineKey(el, key) {
    if (!key) return;
    el.dataset.i18n = key;
    if (window.guezI18n && typeof window.guezI18n.t === 'function') {
      el.textContent = window.guezI18n.t(key);
    }
  }

  function bindRotation(el, keys) {
    if (!keys.length) return;

    const existing = timers.get(el);
    if (existing) clearInterval(existing);

    if (keys.length < 2) {
      applyTaglineKey(el, keys[0]);
      return;
    }

    let idx = 0;
    applyTaglineKey(el, keys[idx]);

    const timer = setInterval(() => {
      idx = (idx + 1) % keys.length;
      el.classList.add('guez-guest-tagline--fade');
      window.setTimeout(() => {
        applyTaglineKey(el, keys[idx]);
        el.classList.remove('guez-guest-tagline--fade');
      }, 200);
    }, INTERVAL_MS);

    timers.set(el, timer);
  }

  function init(scope) {
    const root = scope && scope.querySelectorAll ? scope : document;
    root.querySelectorAll('[data-guez-tagline-rotate]').forEach((el) => {
      bindRotation(el, parseRotateKeys(el));
    });
  }

  const NEWS_BANNER_KEY = 'guez-news-feature-banner-dismissed';

  function isLoggedIn() {
    return Boolean(window.__GUEZ_AUTH__?.user?.id);
  }

  function isGuestNewsBannerExpired(el) {
    const until = el?.dataset?.guestNewsUntil;
    if (!until) return false;
    const end = Date.parse(until);
    return Number.isFinite(end) && Date.now() >= end;
  }

  function initGuestNewsBanner() {
    const el = document.getElementById('guest-news-banner');
    if (!el) return;
    if (isLoggedIn() || isGuestNewsBannerExpired(el)) {
      el.hidden = true;
      return;
    }
    try {
      if (localStorage.getItem(NEWS_BANNER_KEY) === '1') {
        el.hidden = true;
        return;
      }
    } catch { /* ignore */ }
    el.hidden = false;
    if (window.guezI18n) window.guezI18n.apply(el);
    if (el.dataset.bound === '1') return;
    el.querySelectorAll('[data-guest-news-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try { localStorage.setItem(NEWS_BANNER_KEY, '1'); } catch { /* ignore */ }
        el.hidden = true;
      });
    });
    el.dataset.bound = '1';
  }

  window.guezGuestTagline = { init, initGuestNewsBanner };

  function boot() {
    init(document);
    initGuestNewsBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.addEventListener('guez:langchange', () => {
    document.querySelectorAll('[data-guez-tagline-rotate]').forEach((el) => {
      applyTaglineKey(el, el.dataset.i18n);
    });
    const banner = document.getElementById('guest-news-banner');
    if (banner && !banner.hidden && window.guezI18n) window.guezI18n.apply(banner);
  });

  window.addEventListener('guez:auth-ready', initGuestNewsBanner);
})();
(function () {
  function isMobile() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  function isPwaStandalone() {
    return Boolean(
      window.navigator.standalone
      || window.matchMedia('(display-mode: standalone)').matches
      || window.matchMedia('(display-mode: fullscreen)').matches
    );
  }

  function shouldShowRefresh() {
    return isMobile() && isPwaStandalone();
  }

  function syncRefreshButton() {
    const btn = document.getElementById('pwa-refresh-btn');
    const show = shouldShowRefresh();

    document.documentElement.classList.toggle('pwa-standalone', show);

    if (!btn) return;

    if (!show) {
      btn.classList.remove('pwa-refresh-btn--loading');
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      document.documentElement.classList.remove('pwa-refreshing');
    }
  }

  function startRefresh(btn) {
    if (!shouldShowRefresh()) return;
    if (btn.classList.contains('pwa-refresh-btn--loading')) return;

    btn.classList.add('pwa-refresh-btn--loading');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    document.documentElement.classList.add('pwa-refreshing');

    window.setTimeout(() => {
      window.location.reload();
    }, 180);
  }

  function bindRefreshButton() {
    const btn = document.getElementById('pwa-refresh-btn');
    if (!btn || btn.dataset.pwaBound === '1') return;

    btn.dataset.pwaBound = '1';
    btn.addEventListener('click', () => startRefresh(btn));
  }

  function initPwaRefresh() {
    syncRefreshButton();
    bindRefreshButton();

    const mobileMq = window.matchMedia('(max-width: 767px)');
    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', syncRefreshButton);
    } else if (typeof mobileMq.addListener === 'function') {
      mobileMq.addListener(syncRefreshButton);
    }

    const standaloneMq = window.matchMedia('(display-mode: standalone)');
    if (typeof standaloneMq.addEventListener === 'function') {
      standaloneMq.addEventListener('change', syncRefreshButton);
    } else if (typeof standaloneMq.addListener === 'function') {
      standaloneMq.addListener(syncRefreshButton);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPwaRefresh);
  } else {
    initPwaRefresh();
  }
})();
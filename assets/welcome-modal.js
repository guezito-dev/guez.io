(function () {
  const STORAGE_KEY = 'guez-welcome-seen';

  function isPreviewMode() {
    // 2026-10-09 : /welcome/v2-live (aperçu public) ne marque jamais la visite comme vue.
    return Boolean(window.__GUEZ_WELCOME__?.forcePreview || window.__GUEZ_WELCOME__?.v2Live);
  }

  /* 2026-10-09 : contenu v2 (top 10 en direct, assets/welcome-v2.js) si l'interrupteur serveur est actif
   * (data/welcome-v2.on), sur /welcome/v2-live, ou avec ?welcome=v2 pour un compte welcome_preview.
   * Les règles d'affichage ci-dessous ne changent pas. */
  function wantsWelcomeV2() {
    const w = window.__GUEZ_WELCOME__ || {};
    if (w.v2 || w.v2Live) return true;
    return Boolean(w.v2Allowed) && new URLSearchParams(window.location.search).get('welcome') === 'v2';
  }

  function isMobile() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  const WELCOME_SHOTS = [
    '/assets/welcome/leaderboard.jpg',
    '/assets/welcome/twitch.jpg',
    '/assets/welcome/news.jpg',
    '/assets/welcome/watchlist.jpg',
    '/assets/welcome/lfg.jpg',
    '/assets/welcome/player.jpg'
  ];

  function mountWelcomeShots(host) {
    if (!host) return;
    host.innerHTML = `<div class="welcome-shots">${WELCOME_SHOTS.map((src, index) => (
      `<img class="welcome-shot${index === 0 ? ' is-on' : ''}" src="${src}" alt="" decoding="async" draggable="false">`
    )).join('')}</div>`;
    const shots = host.querySelectorAll('.welcome-shot');
    if (shots.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let index = 0;
    const timer = window.setInterval(() => {
      if (!host.isConnected) {
        window.clearInterval(timer);
        return;
      }
      shots[index].classList.remove('is-on');
      index = (index + 1) % shots.length;
      shots[index].classList.add('is-on');
    }, 4200);
  }

  window.guezMountWelcomeShots = mountWelcomeShots;

  function mountMock(host) {
    mountWelcomeShots(host);
  }

  function initSignupMotion(root) {
    const run = () => window.guezAuthSignupMotion?.init?.(root);
    if (run()) return null;
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      if (run() || n > 50) window.clearInterval(t);
    }, 40);
    return () => window.clearInterval(t);
  }

  function applyWelcomeI18n(root) {
    if (!root || !window.guezI18n) return;
    const t = window.guezI18n.t.bind(window.guezI18n);
    const title = root.querySelector('#welcome-modal-title');
    const lead = root.querySelector('.welcome-modal__lead');
    const sub = root.querySelector('.welcome-modal__sub');
    const dismiss = root.querySelector('#welcome-modal-dismiss');
    const backdrop = root.querySelector('#welcome-modal-backdrop');
    const signupSr = root.querySelector('#welcome-modal-signup .sr-only');
    if (title) title.innerHTML = t('welcome.title');
    if (lead) lead.innerHTML = t('welcome.lead');
    if (sub) sub.innerHTML = t('welcome.sub');
    if (dismiss) dismiss.textContent = t('welcome.dismiss');
    if (backdrop) backdrop.setAttribute('aria-label', t('welcome.close'));
    if (signupSr) signupSr.textContent = t('welcome.signup');
  }

  function buildModal() {
    const root = document.createElement('div');
    root.id = 'welcome-modal';
    root.className = 'welcome-modal';
    root.hidden = true;
    root.setAttribute('role', 'presentation');
    root.innerHTML = `
      <button type="button" class="welcome-modal__backdrop" id="welcome-modal-backdrop" aria-label="Close welcome"></button>
      <div class="welcome-modal__panel" role="dialog" aria-modal="true" aria-labelledby="welcome-modal-title">
        <div class="welcome-modal__copy">
          <h2 class="welcome-modal__title" id="welcome-modal-title">French M+, <span>right here.</span></h2>
          <p class="welcome-modal__lead">
            Hourly <strong>French realm Mythic+ rankings</strong>. The left menu, Paris clock and rank cutoffs stay on every page. Live players sit in the bottom
            <span class="welcome-modal__twitch">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11.64 5.5H9.5V11h2.14V5.5zm5.14 0h-2.14V11h2.14V5.5zM4.5 2 2 4.5v15h5.25V22h2.75l2.5-2.5h3.86L21 15.36V2H4.5zm14.25 11.86L16.36 16H12l-2.5 2.5V16H6.75V4.5h12v9.36z"/></svg>
              <span>Twitch</span>
            </span>
            bar, and the Twitch page filters the streams. Wowhead <strong>news in French</strong>, plus player search.
          </p>
          <p class="welcome-modal__sub">
            <strong>No account:</strong> rankings, Twitch, news and links. Watchlist and LFG open as a preview.<br><strong>Free account:</strong> your private watchlist, LFG hours, and Warcraft Logs on /player.
          </p>
          <a href="/register" class="welcome-modal__signup auth-signup-cta" id="welcome-modal-signup">
            <span class="auth-signup-label" aria-hidden="true"></span>
            <span class="sr-only">Sign up</span>
          </a>
          <div>
            <button type="button" class="welcome-modal__skip" id="welcome-modal-dismiss">View leaderboard</button>
          </div>
        </div>
        <div class="welcome-modal__mock" id="welcome-modal-mock" aria-hidden="true"></div>
      </div>`;
    document.body.appendChild(root);
    applyWelcomeI18n(root);
    window.addEventListener('guez:langchange', () => applyWelcomeI18n(root));
    return root;
  }

  /* 2026-10-09 (no-ip) : « vu » = localStorage guez-welcome-seen seulement (plus d'IP, plus d'appel à /api/welcome-dismiss,
   * route gardée en no-op pour les anciens scripts en cache). */
  async function dismissWelcome() {
    if (isPreviewMode()) return;
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch { /* ignore */ }
  }

  function closeModal(modal, cleanupFns) {
    (cleanupFns || []).forEach((fn) => { if (typeof fn === 'function') fn(); });
    modal.hidden = true;
    document.documentElement.classList.remove('welcome-modal-open');
    document.body.classList.remove('welcome-modal-open');
  }

  function openModal(modal) {
    modal.hidden = false;
    document.documentElement.classList.add('welcome-modal-open');
    document.body.classList.add('welcome-modal-open');
  }

  function bindModal(modal, cleanupFns) {
    if (modal.dataset.bound === '1') return cleanupFns;
    const close = () => closeModal(modal, cleanupFns);
    const dismiss = async () => {
      await dismissWelcome();
      close();
    };

    modal.querySelector('#welcome-modal-backdrop')?.addEventListener('click', dismiss);
    modal.querySelector('#welcome-modal-dismiss')?.addEventListener('click', dismiss);
    modal.querySelector('#welcome-modal-signup')?.addEventListener('click', () => { void dismissWelcome(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) void dismiss();
    });
    modal.dataset.bound = '1';
    return cleanupFns;
  }

  function waitForMockRenderer() {
    return Promise.resolve();
  }

  function hasWelcomeQuery() {
    const params = new URLSearchParams(window.location.search);
    return params.has('welcome') || params.has('modal');
  }

  function forceWelcome() {
    return hasWelcomeQuery() || Boolean(window.__GUEZ_WELCOME__?.v2Live);
  }

  /** Logged-in accounts never see the welcome popup unless they ask (?welcome=1). */
  function isLoggedIn() {
    return Boolean(window.__GUEZ_AUTH__?.user?.id);
  }

  async function showWelcomeModal() {
    await waitForMockRenderer();

    if (wantsWelcomeV2() && window.guezWelcomeV2) {
      const shown = await window.guezWelcomeV2.show({ dismiss: dismissWelcome });
      if (shown) return document.getElementById('welcome-v2');
    }

    const modal = document.getElementById('welcome-modal') || buildModal();
    applyWelcomeI18n(modal);
    mountMock(modal.querySelector('#welcome-modal-mock'));
    const cleanupFns = bindModal(modal, [initSignupMotion(modal)].filter(Boolean)) || [];
    openModal(modal);
    return modal;
  }

  async function initWelcomeModal() {
    /* 2026-10-09 (fast, no-ip) : sur /, le serveur pré-rend l'overlay v2 (tout invité, interrupteur actif) et un script
     * noncé l'ouvre avant la première peinture après avoir vérifié localStorage. Ici on branche juste la fermeture,
     * sans refaire /api/welcome-state. Overlay retiré (déjà vu) ou caché (fermé tôt) : rien à faire. */
    const pre = document.getElementById('welcome-v2');
    if (pre && pre.getAttribute('data-wv2-prerendered') === '1') {
      if (!pre.hidden && window.guezWelcomeV2 && typeof window.guezWelcomeV2.adopt === 'function') {
        window.guezWelcomeV2.adopt({ dismiss: dismissWelcome });
      }
      return;
    }

    const forced = forceWelcome();
    if (isLoggedIn() && !forced) return;
    if (!forced && localStorage.getItem(STORAGE_KEY)) return;

    // Repli client : fragment v2 téléchargé en parallèle de /api/welcome-state (plus en série).
    if (wantsWelcomeV2() && window.guezWelcomeV2 && typeof window.guezWelcomeV2.prefetch === 'function') {
      void window.guezWelcomeV2.prefetch();
    }

    let show = forced;
    if (!forced) {
      try {
        const res = await fetch('/api/welcome-state');
        if (!res.ok) return;
        const data = await res.json();
        show = Boolean(data.show);
        if (!show) return;
      } catch {
        return;
      }
    }

    await showWelcomeModal();
  }

  window.guezWelcomePreview = showWelcomeModal;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWelcomeModal);
  } else {
    initWelcomeModal();
  }
})();
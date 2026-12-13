(function () {
  const FOOTER_SELECTOR = '#site-footer, .site-footer, .landing-footer';
  const MIN_SCROLL = 80;
  const BOTTOM_THRESHOLD = 120;

  const CHEVRON_DOWN = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6.5 9.75 12 15.25l5.5-5.5" stroke="currentColor" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHEVRON_UP = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6.5 14.25 12 8.75l5.5 5.5" stroke="currentColor" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  let downBtn = null;
  let upBtn = null;
  let footer = null;
  let listenersBound = false;

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function isPageScrollable() {
    return document.documentElement.scrollHeight > window.innerHeight + 48;
  }

  function footerIsLaidOut(target) {
    const rect = target.getBoundingClientRect();
    return rect.height > 0 && rect.width > 0;
  }

  function isFooterNearView(target) {
    if (!footerIsLaidOut(target)) return false;
    const rect = target.getBoundingClientRect();
    return rect.top <= window.innerHeight * 0.88;
  }

  function isAtBottom(target) {
    const scrollBottom = window.scrollY + window.innerHeight;
    const maxScroll = document.documentElement.scrollHeight - BOTTOM_THRESHOLD;
    if (scrollBottom >= maxScroll) return true;
    return isFooterNearView(target);
  }

  function getFooter() {
    return document.querySelector(FOOTER_SELECTOR);
  }

  // news-scroll-20261031 : la cible etait calculee une seule fois au clic (haut du footer). Pendant le defilement doux,
  // les images lazy de l'article se chargent et allongent la page (+3,5k px sur /news/383482) : on s'arretait a ~70 %.
  // Ici la cible est relue a chaque frame (vrai bas = scrollHeight - innerHeight) et on relance tant qu'elle bouge,
  // avec des bornes (relances, duree). Toute action de l'utilisateur (molette, toucher, clavier, clic) arrete le saut.
  const JUMP_TOLERANCE = 2;
  const JUMP_SETTLE_MS = 450;
  const JUMP_STALL_MS = 260;
  const JUMP_MAX_RETRIES = 12;
  const JUMP_MAX_MS = 9000;
  const CANCEL_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  let activeJump = null;

  function maxScrollY() {
    const doc = document.scrollingElement || document.documentElement;
    return Math.max(0, doc.scrollHeight - window.innerHeight);
  }

  function stopJump() {
    if (!activeJump) return;
    const jump = activeJump;
    activeJump = null;
    if (jump.raf) window.cancelAnimationFrame(jump.raf);
    CANCEL_EVENTS.forEach((type) => window.removeEventListener(type, jump.cancel, true));
  }

  function jumpTo(getTarget) {
    stopJump();
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const start = performance.now();
    const jump = { raf: 0, cancel: null };
    let target = getTarget();
    let retries = 0;
    let lastY = window.scrollY;
    let lastMove = start;
    let stableSince = 0;

    const go = () => window.scrollTo({ top: target, behavior });
    jump.cancel = (event) => {
      if (event.type === 'keydown' && (event.ctrlKey || event.metaKey || event.altKey || event.key === 'Shift' || event.key === 'Tab')) return;
      stopJump();
      // Fige le defilement doux en cours a la position actuelle : la main revient a l'utilisateur.
      window.scrollTo({ top: window.scrollY, behavior: 'auto' });
    };
    CANCEL_EVENTS.forEach((type) => window.addEventListener(type, jump.cancel, { capture: true, passive: true }));
    activeJump = jump;
    go();

    const tick = (now) => {
      if (activeJump !== jump) return;
      const y = window.scrollY;
      const next = getTarget();
      if (Math.abs(y - lastY) > 0.5) { lastY = y; lastMove = now; }

      if (Math.abs(next - target) > JUMP_TOLERANCE) {
        // La page a grandi (ou retreci) pendant le trajet : on vise le nouveau bas.
        target = next;
        stableSince = 0;
        if (retries++ >= JUMP_MAX_RETRIES) { stopJump(); return; }
        go();
      } else if (Math.abs(y - target) <= JUMP_TOLERANCE) {
        if (!stableSince) stableSince = now;
        if (now - stableSince >= JUMP_SETTLE_MS) { stopJump(); return; }
      } else {
        stableSince = 0;
        if (now - lastMove >= JUMP_STALL_MS) {
          // Defilement doux interrompu ou fini trop tot : on relance vers la cible courante.
          if (retries++ >= JUMP_MAX_RETRIES) { stopJump(); return; }
          lastMove = now;
          go();
        }
      }
      if (now - start >= JUMP_MAX_MS) { stopJump(); return; }
      jump.raf = window.requestAnimationFrame(tick);
    };
    jump.raf = window.requestAnimationFrame(tick);
  }

  function createJumpButton({ className, label, icon, onClick }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `scroll-jump-btn ${className}`;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.innerHTML = `<span class="scroll-jump-btn-icon" aria-hidden="true">${icon}</span>`;
    btn.addEventListener('click', onClick);
    document.body.appendChild(btn);
    return btn;
  }

  function ensureButtons() {
    footer = getFooter();
    if (!footer || !isPageScrollable()) return false;

    if (!footer.id) footer.id = 'site-footer';

    if (!downBtn) {
      downBtn = createJumpButton({
        className: 'scroll-jump-btn--down',
        label: 'Scroll to footer',
        icon: CHEVRON_DOWN,
        onClick: () => jumpTo(maxScrollY)
      });
    }

    if (!upBtn) {
      upBtn = createJumpButton({
        className: 'scroll-jump-btn--up',
        label: 'Scroll to top',
        icon: CHEVRON_UP,
        onClick: () => jumpTo(() => 0)
      });
    }

    return true;
  }

  function updateVisibility() {
    if (!ensureButtons()) {
      if (downBtn) downBtn.classList.remove('is-visible');
      if (upBtn) upBtn.classList.remove('is-visible');
      return;
    }

    const scrolled = window.scrollY > MIN_SCROLL;
    const atBottom = isAtBottom(footer);

    downBtn.classList.toggle('is-visible', scrolled && !atBottom);
    upBtn.classList.toggle('is-visible', scrolled && atBottom);
  }

  function initFooterScroll() {
    if (!ensureButtons()) return;
    updateVisibility();
    if (listenersBound) return;
    listenersBound = true;
    window.addEventListener('scroll', updateVisibility, { passive: true });
    window.addEventListener('resize', updateVisibility, { passive: true });
  }

  function refreshFooterScroll() {
    footer = null;
    initFooterScroll();
    updateVisibility();
  }

  window.guezRefreshFooterScroll = refreshFooterScroll;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFooterScroll);
  } else {
    initFooterScroll();
  }

  if (typeof MutationObserver !== 'undefined') {
    let refreshTimer = null;
    const observer = new MutationObserver(() => {
      if (!getFooter()) return;
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        refreshFooterScroll();
      }, 120);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
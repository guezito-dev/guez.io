/* 2026-10-09: welcome v2 (live top 10) in full screen. Called by assets/welcome-modal.js, which keeps
 * all display rules (guests, as long as localStorage guez-welcome-seen is absent, marked seen on close).
 * The content comes from GET /api/welcome-v2 (server-rendered HTML, no script). If that fails, show() returns false
 * and welcome-modal.js shows the old popup. */
(function () {
  const cache = {};

  function currentLang() {
    try {
      const l = window.guezI18n && typeof window.guezI18n.getLang === 'function' ? window.guezI18n.getLang() : '';
      return l === 'en' ? 'en' : 'fr';
    } catch (_) { return 'fr'; }
  }

  // Promise cache: prefetch() (alongside /api/welcome-state) and show() share the same request.
  function load(lang) {
    if (cache[lang]) return cache[lang];
    cache[lang] = (async () => {
      const res = await fetch(`/api/welcome-v2?lang=${lang}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('welcome-v2 ' + res.status);
      const html = await res.text();
      if (html.indexOf('class="wv2"') === -1) throw new Error('welcome-v2 empty');
      return html;
    })();
    cache[lang].catch(() => { delete cache[lang]; });
    return cache[lang];
  }

  let root = null;
  let lastFocus = null;
  let onDismiss = null;

  function close() {
    if (!root) return;
    root.hidden = true;
    document.documentElement.classList.remove('welcome-modal-open');
    document.body.classList.remove('welcome-modal-open');
    if (lastFocus && typeof lastFocus.focus === 'function') { try { lastFocus.focus(); } catch (_) { /* ignore */ } }
  }

  function bind() {
    root.addEventListener('click', (ev) => {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target) return;
      if (target.closest('[data-wv2-dismiss]')) {
        ev.preventDefault();
        close();
        if (onDismiss) void onDismiss();
        return;
      }
      // Like the old popup: going to sign up counts as « vu ».
      if (target.closest('[data-wv2-signup]') && onDismiss) void onDismiss();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && root && !root.hidden) {
        close();
        if (onDismiss) void onDismiss();
      }
    });
    // i18n.js emits guez:langchange on each apply(): only reload if the language really changes.
    window.addEventListener('guez:langchange', async () => {
      if (!root || root.hidden) return;
      const lang = currentLang();
      if (root.getAttribute('data-wv2-lang') === lang) return;
      try { root.innerHTML = await load(lang); root.setAttribute('data-wv2-lang', lang); } catch (_) { /* keep the displayed language */ }
    });
    root.setAttribute('data-wv2-bound', '1');
  }

  function focusDialog() {
    const dialog = root && root.querySelector('.wv2');
    if (dialog) { try { dialog.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
  }

  /* 2026-10-09 (fast): overlay pre-rendered by the server in the / page (already visible before this script).
   * We only wire close / Escape / « Créer un compte »; the page nonce script removes itself (data-wv2-bound). */
  function adopt(opts) {
    const pre = document.getElementById('welcome-v2');
    if (!pre) return false;
    onDismiss = opts && typeof opts.dismiss === 'function' ? opts.dismiss : null;
    root = pre;
    if (root.getAttribute('data-wv2-bound') !== '1') bind();
    if (!root.hidden) { lastFocus = document.activeElement; focusDialog(); }
    return true;
  }

  /* Client fallback (other pages, ?welcome=v2): downloads the fragment in parallel from /api/welcome-state. */
  function prefetch() {
    return load(currentLang()).catch(() => null);
  }

  async function show(opts) {
    let html;
    try { html = await load(currentLang()); } catch (_) { return false; }
    onDismiss = opts && typeof opts.dismiss === 'function' ? opts.dismiss : null;
    if (!root) root = document.getElementById('welcome-v2');
    if (!root) {
      root = document.createElement('div');
      root.id = 'welcome-v2';
      root.className = 'wv2-root';
      document.body.appendChild(root);
    }
    if (root.getAttribute('data-wv2-bound') !== '1') bind();
    root.innerHTML = html;
    root.setAttribute('data-wv2-lang', currentLang());
    lastFocus = document.activeElement;
    root.hidden = false;
    root.scrollTop = 0;
    document.documentElement.classList.add('welcome-modal-open');
    document.body.classList.add('welcome-modal-open');
    focusDialog();
    return true;
  }

  window.guezWelcomeV2 = { show, adopt, prefetch };
})();

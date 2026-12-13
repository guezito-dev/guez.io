/* 2026-10-09 : welcome v2 (top 10 en direct) en plein écran. Appelé par assets/welcome-modal.js, qui garde
 * toutes les règles d'affichage (invités, tant que localStorage guez-welcome-seen est absent, marqué vu à la fermeture).
 * Le contenu vient de GET /api/welcome-v2 (HTML rendu serveur, sans script). Si ça échoue, show() renvoie false
 * et welcome-modal.js affiche l'ancien popup. */
(function () {
  const cache = {};

  function currentLang() {
    try {
      const l = window.guezI18n && typeof window.guezI18n.getLang === 'function' ? window.guezI18n.getLang() : '';
      return l === 'en' ? 'en' : 'fr';
    } catch (_) { return 'fr'; }
  }

  // Cache de la promesse : prefetch() (en parallèle de /api/welcome-state) et show() partagent la même requête.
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
      // Comme l'ancien popup : aller s'inscrire compte comme « vu ».
      if (target.closest('[data-wv2-signup]') && onDismiss) void onDismiss();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && root && !root.hidden) {
        close();
        if (onDismiss) void onDismiss();
      }
    });
    // i18n.js émet guez:langchange à chaque apply() : ne recharger que si la langue change vraiment.
    window.addEventListener('guez:langchange', async () => {
      if (!root || root.hidden) return;
      const lang = currentLang();
      if (root.getAttribute('data-wv2-lang') === lang) return;
      try { root.innerHTML = await load(lang); root.setAttribute('data-wv2-lang', lang); } catch (_) { /* garde la langue affichée */ }
    });
    root.setAttribute('data-wv2-bound', '1');
  }

  function focusDialog() {
    const dialog = root && root.querySelector('.wv2');
    if (dialog) { try { dialog.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
  }

  /* 2026-10-09 (fast) : overlay pré-rendu par le serveur dans la page / (déjà visible avant ce script).
   * On branche seulement fermeture / Échap / « Créer un compte » ; le script noncé de la page s'efface (data-wv2-bound). */
  function adopt(opts) {
    const pre = document.getElementById('welcome-v2');
    if (!pre) return false;
    onDismiss = opts && typeof opts.dismiss === 'function' ? opts.dismiss : null;
    root = pre;
    if (root.getAttribute('data-wv2-bound') !== '1') bind();
    if (!root.hidden) { lastFocus = document.activeElement; focusDialog(); }
    return true;
  }

  /* Repli client (autres pages, ?welcome=v2) : télécharge le fragment en parallèle de /api/welcome-state. */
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

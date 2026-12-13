/**
 * Apply selected PWA / home-screen icon theme (cookie + localStorage).
 * Themes: classic white G + WoW class colors on black.
 * iOS/Android may need re-adding the app to the home screen for the icon to update.
 */
(function () {
  var COOKIE = 'guez_pwa_icon';
  var STORAGE = 'guez_pwa_icon';
  var DEFAULT_THEME = 'classic';
  var THEMES = [
    'classic',
    'warrior', 'paladin', 'hunter', 'rogue', 'priest',
    'death-knight', 'shaman', 'mage', 'warlock', 'monk',
    'druid', 'demon-hunter', 'evoker'
  ];
  var LEGACY = {
    emerald: 'monk',
    violet: 'warlock',
    gold: 'rogue',
    cyan: 'mage',
    rose: 'paladin',
    matrix: 'hunter',
    midnight: 'shaman',
    fire: 'druid',
    inverse: 'priest',
    pixel: 'warrior',
    neon: 'monk'
  };

  function isValid(id) {
    return THEMES.indexOf(String(id || '')) !== -1;
  }

  function normalize(id) {
    var key = String(id || '').trim().toLowerCase();
    if (LEGACY[key]) key = LEGACY[key];
    return isValid(key) ? key : DEFAULT_THEME;
  }

  function readStored() {
    if (window.__GUEZ_PWA_ICON__) return normalize(window.__GUEZ_PWA_ICON__);
    try {
      var fromLs = localStorage.getItem(STORAGE);
      if (fromLs) return normalize(fromLs);
    } catch (e) { /* ignore */ }
    var m = document.cookie.match(/(?:^|; )guez_pwa_icon=([^;]*)/);
    if (m) {
      try {
        return normalize(decodeURIComponent(m[1]));
      } catch (e2) {
        return DEFAULT_THEME;
      }
    }
    return DEFAULT_THEME;
  }

  function persist(id) {
    var theme = normalize(id);
    try {
      localStorage.setItem(STORAGE, theme);
    } catch (e) { /* ignore */ }
    var maxAge = 60 * 60 * 24 * 400;
    // Secure on HTTPS so Safari always sends the cookie when loading guez.io for A2HS
    var secure = location.protocol === 'https:' ? ';Secure' : '';
    document.cookie = COOKIE + '=' + encodeURIComponent(theme) +
      ';path=/;max-age=' + maxAge + ';SameSite=Lax' + secure;
    window.__GUEZ_PWA_ICON__ = theme;
    return theme;
  }

  // Must match ICON_ASSET_VERSION in lib/pwa-icon-themes.js (cache-bust home-screen icons)
  var ICON_V = '20261005m65';

  function paths(theme) {
    var base = '/icons/themes/' + theme;
    var q = '?v=' + ICON_V;
    return {
      svg: base + '/icon.svg' + q,
      png192: base + '/pwa-192.png' + q,
      png512: base + '/pwa-512.png' + q,
      apple: base + '/apple-touch-icon.png' + q,
      // classic = Gold mark (dedicated small favicons); class themes reuse their 192 PNG
      fav32: theme === 'classic' ? base + '/favicon-32.png' + q : base + '/pwa-192.png' + q,
      fav16: theme === 'classic' ? base + '/favicon-16.png' + q : base + '/pwa-192.png' + q,
      manifest: '/api/pwa-manifest?icon=' + encodeURIComponent(theme) + '&v=' + ICON_V
    };
  }

  function setLinkHref(id, href) {
    var el = document.getElementById(id);
    if (!el) return;
    el.setAttribute('href', href);
  }

  function applyTheme(themeId) {
    var theme = persist(themeId);
    var p = paths(theme);

    setLinkHref('guez-icon-svg', p.svg);
    setLinkHref('guez-icon-png', p.png512);
    setLinkHref('guez-icon-png-192', p.png192);
    setLinkHref('guez-icon-png-32', p.fav32);
    setLinkHref('guez-icon-png-16', p.fav16);
    setLinkHref('guez-apple-touch-icon', p.apple);

    var oldManifest = document.getElementById('guez-pwa-manifest') ||
      document.querySelector('link[rel="manifest"]');
    if (oldManifest) {
      var next = oldManifest.cloneNode(false);
      next.id = 'guez-pwa-manifest';
      next.setAttribute('rel', 'manifest');
      next.setAttribute('href', p.manifest);
      oldManifest.parentNode.replaceChild(next, oldManifest);
    }

    document.documentElement.setAttribute('data-pwa-icon', theme);

    document.querySelectorAll('[data-pwa-icon-option]').forEach(function (btn) {
      var on = btn.getAttribute('data-pwa-icon-option') === theme;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var note = document.getElementById('pwa-icon-readd-note');
    if (note) note.classList.remove('hidden');

    return theme;
  }

  function currentTheme() {
    return readStored();
  }

  function bindPicker() {
    var root = document.getElementById('pwa-icon-picker');
    if (!root || root.dataset.bound === '1') return;
    root.dataset.bound = '1';
    root.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-pwa-icon-option]');
      if (!btn || !root.contains(btn)) return;
      e.preventDefault();
      var next = btn.getAttribute('data-pwa-icon-option');
      var prev = currentTheme();
      applyTheme(next);
      // Safari Add to Home Screen reads apple-touch-icon from the *next* full page load.
      // Reload so the server HTML embeds the selected theme icon permanently.
      if (normalize(next) !== normalize(prev)) {
        var note = document.getElementById('pwa-icon-readd-note');
        if (note) {
          note.classList.remove('hidden');
          note.setAttribute('data-i18n', 'profile.pwaIcon.reloading');
          note.textContent = (window.guezI18n && window.guezI18n.t)
            ? window.guezI18n.t('profile.pwaIcon.reloading')
            : 'Saving icon… reloading so Safari can use it on Add to Home Screen.';
        }
        setTimeout(function () {
          location.reload();
        }, 250);
      }
    });
  }

  function boot() {
    // Prefer server-rendered theme (from cookie) so A2HS matches without waiting on JS
    applyTheme(currentTheme());
    bindPicker();
  }

  window.guezPwaIcon = {
    apply: applyTheme,
    current: currentTheme,
    themes: THEMES.slice()
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

(function () {
  var rail = document.getElementById('guez-rail');
  if (!rail) return;
  if (rail.parentElement !== document.body) {
    document.body.insertBefore(rail, document.body.firstChild);
  }

  var key = 'guez_rail_collapsed';
  var root = document.documentElement;

  function readCollapsed() {
    try { return localStorage.getItem(key) === '1'; } catch (e) { return false; }
  }

  function uiLang() {
    try {
      var match = document.cookie.match(/(?:^|; )guez_lang=(en|fr)/);
      if (match) return match[1];
      var stored = localStorage.getItem('guez_lang');
      if (stored === 'fr' || stored === 'en') return stored;
    } catch (e) { /* ignore */ }
    return document.documentElement.lang === 'fr' ? 'fr' : 'en';
  }

  function railLabel(collapsed) {
    if (uiLang() === 'fr') return collapsed ? 'Ouvrir le menu' : 'Réduire le menu';
    return collapsed ? 'Expand menu' : 'Collapse menu';
  }

  function apply(collapsed) {
    root.classList.toggle('guez-rail-collapsed', collapsed);
    var btn = document.getElementById('guez-rail-collapse');
    if (!btn) return;
    var label = railLabel(collapsed);
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }

  function syncBrand() {
    var img = rail.querySelector('.guez-rail-brand img');
    var link = document.getElementById('guez-icon-svg') || document.querySelector('link[rel="icon"]');
    if (img && link && link.href) img.src = link.href;
  }

  function placeTools() {
    var tools = document.getElementById('guez-rail-tools');
    var alerts = document.querySelector('.guez-rail-alerts');
    var footer = rail.querySelector('.guez-rail-footer');
    var refresh = document.getElementById('pwa-refresh-btn');
    var mobile = window.matchMedia('(max-width: 767px)').matches;
    if (footer && tools && tools.parentElement !== footer) footer.insertBefore(tools, footer.firstChild);
    if (alerts && tools && alerts.parentElement !== tools) tools.insertBefore(alerts, tools.firstChild);
    if (!refresh) return;
    var clock = document.getElementById('guez-paris-clock');
    if (mobile) {
      // 2026-10-07 : mobile — bouton refresh PWA dans la ligne 1 du header, juste à gauche de l’horloge
      if (clock && refresh.nextElementSibling !== clock) clock.insertAdjacentElement('beforebegin', refresh);
      else if (!clock && alerts && refresh.parentElement !== alerts) alerts.insertBefore(refresh, alerts.firstChild);
      return;
    }
    if (clock && refresh.previousElementSibling !== clock) clock.insertAdjacentElement('afterend', refresh);
  }

  var cutoffPayload = null;

  function cutoffLabel(kind) {
    var fr = uiLang() === 'fr';
    // 2026-10-07 : header sans « Top », avec « EU »
    if (kind === 'top01') return fr ? '0,1 % EU' : '0.1% EU';
    return fr ? '1 % EU' : '1% EU';
  }

  function cutoffPart(kind, score) {
    var n = Number(score);
    if (!Number.isFinite(n)) return '';
    var slot = document.getElementById('guez-header-cutoffs');
    var url = (slot && slot.getAttribute('data-rio-cutoffs-url')) || 'https://raider.io/mythic-plus/cutoffs/season-mn-2/eu';
    var title = (uiLang() === 'fr' ? 'Voir les cut-offs sur Raider.io' : 'View cutoffs on Raider.io');
    return '<a class="guez-cutoff-item guez-cutoff-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(title) + '"><span class="guez-cutoff-label">' + esc(cutoffLabel(kind)) +
      '</span><span class="guez-cutoff-score" style="color:' + esc(scoreColor(n)) + '">' + esc(n.toFixed(1)) + '</span></a>';
  }

  function mountHeaderCutoffs() {
    var slot = document.getElementById('guez-header-cutoffs');
    if (!slot) return;
    var bar = document.getElementById('eu-cutoffs-bar');
    if (bar) {
      if (bar.parentElement !== slot) slot.appendChild(bar);
      return;
    }
    if (!cutoffPayload) return;
    var top01 = cutoffPart('top01', cutoffPayload.top01);
    var top1 = cutoffPart('top1', cutoffPayload.top1);
    if (!top01 && !top1) {
      slot.innerHTML = '';
      return;
    }
    var dot = top01 && top1 ? '<span class="guez-cutoff-dot" aria-hidden="true">•</span>' : '';
    slot.innerHTML = '<div class="guez-season-cutoffs">' + top01 + dot + top1 + '</div>';
  }

  function loadCutoffs() {
    if (document.getElementById('eu-cutoffs-bar')) {
      mountHeaderCutoffs();
      return;
    }
    fetch('/api/season-cutoffs', { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data) return;
        cutoffPayload = data;
        mountHeaderCutoffs();
      })
      .catch(function () { /* leave the header line empty */ });
  }

  /*
   * 2026-10-08 : croix de fermeture DANS le tiroir (.guez-rail-close), créée ici. Elle suit donc le
   * tiroir dans tous les cas (burger, swipe, Échap, fond) et ne dépend plus du header (sur le
   * classement le burger est dans .main-container en overflow auto : cause probable de la croix
   * absente sur iPhone).
   * Le burger reste le bouton « trois barres » du header (sous le tiroir quand il est ouvert).
   */
  function ensureRailClose() {
    var btn = document.getElementById('guez-rail-close');
    if (btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'guez-rail-close';
    btn.className = 'guez-rail-close';
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    btn.addEventListener('click', function () { setMenuOpen(false); });
    rail.insertBefore(btn, rail.firstChild);
    return btn;
  }

  function setMenuOpen(open) {
    root.classList.toggle('guez-rail-open', open);
    var fr = uiLang() === 'fr';
    var close = ensureRailClose();
    var closeLabel = fr ? 'Fermer le menu' : 'Close menu';
    close.title = closeLabel;
    close.setAttribute('aria-label', closeLabel);
    close.tabIndex = open ? 0 : -1;
    var burger = document.getElementById('guez-rail-burger');
    if (!burger) return;
    var label = open ? closeLabel : (fr ? 'Ouvrir le menu' : 'Open menu');
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.title = label;
    burger.setAttribute('aria-label', label);
  }

  function padClock(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function paintClock() {
    var el = document.getElementById('guez-paris-clock');
    if (!el) return;
    var lang = uiLang() === 'fr' ? 'fr-FR' : 'en-GB';
    var now = new Date();
    var date = new Intl.DateTimeFormat(lang, {
      timeZone: 'Europe/Paris',
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    }).format(now);
    var time = new Intl.DateTimeFormat(lang, {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(now);
    el.textContent = date + '  ' + time;
    el.dateTime = now.toISOString();
    el.title = uiLang() === 'fr' ? 'Heure de Paris' : 'Paris time';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function primaryLive(entry) {
    var stream = entry && entry.streaming;
    var chars = (entry && entry.characters) || [];
    if (stream && stream.name) {
      var name = String(stream.name).toLowerCase();
      var hit = null;
      for (var i = 0; i < chars.length; i++) {
        if (String(chars[i].name || '').toLowerCase() === name) { hit = chars[i]; break; }
      }
      return hit || stream;
    }
    for (var j = 0; j < chars.length; j++) {
      if (chars[j].streaming) return chars[j];
    }
    return chars[0] || null;
  }

  var liveEntries = [];
  var vipHandles = [];
  var rioTiers = [];
  var CLASS_COLORS = {
    1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF',
    6: '#C41E3A', 7: '#0070DD', 8: '#3FC7EB', 9: '#8788EE', 10: '#00FF98',
    11: '#FF7C0A', 12: '#A330C9', 13: '#33937F'
  };

  function scoreColor(score) {
    var s = Number(score) || 0;
    for (var i = 0; i < rioTiers.length; i++) {
      if (s >= Number(rioTiers[i].score)) return rioTiers[i].rgbHex || '#d4d4d8';
    }
    return rioTiers.length ? (rioTiers[rioTiers.length - 1].rgbHex || '#d4d4d8') : '#d4d4d8';
  }

  function tickerItem(entry) {
    var handle = String(entry.handle || '').trim();
    if (!handle) return '';
    var person = primaryLive(entry) || {};
    var name = person.name || handle;
    var viewers = Number(entry.viewersCount);
    var score = Number(person.score);
    var icon = person.spec_icon ? '<img src="' + esc(person.spec_icon) + '" alt="" width="16" height="16">' : '';
    var bits = '<span class="sym">' + esc(name) + '</span>';
    if (Number.isFinite(viewers) && viewers >= 0) bits += '<span class="px">' + esc(String(viewers)) + '</span>';
    if (Number.isFinite(score) && score > 0) {
      bits += '<span class="score" style="color:' + esc(scoreColor(score)) + '">' + esc(String(Math.ceil(score))) + '</span>';
    }
    var href = 'https://twitch.tv/' + encodeURIComponent(handle) + '?utm_source=guez.io';
    return '<a class="guez-twitch-ticker-item" href="' + href + '" target="_blank" rel="noopener">' + icon + bits + '</a>';
  }

  function classColor(classId) {
    var id = Number(classId);
    return CLASS_COLORS[id] || '#e4e4e7';
  }

  function vipPin(entry) {
    var handle = String(entry.handle || '').trim();
    if (!handle) return '';
    var person = primaryLive(entry) || {};
    var name = person.name || handle;
    var icon = person.spec_icon ? '<img src="' + esc(person.spec_icon) + '" alt="" width="14" height="14">' : '';
    var href = 'https://twitch.tv/' + encodeURIComponent(handle) + '?utm_source=guez.io';
    var title = 'VIP · ' + name;
    return '<a class="guez-twitch-ticker-vip" href="' + href + '" target="_blank" rel="noopener" title="' + esc(title) + '">' +
      '<span class="badge">VIP</span>' +
      '<span class="name" style="color:' + esc(classColor(entry.streamingClassId)) + '">' + esc(name) + '</span>' +
      icon +
      '<span class="dot" aria-hidden="true"></span></a>';
  }

  function liveVips(entries) {
    return vipHandles.map(function (handle) {
      for (var i = 0; i < entries.length; i++) {
        if (String(entries[i].handle || '').trim().toLowerCase() === handle) return entries[i];
      }
      return null;
    }).filter(Boolean);
  }

  /*
   * Marquee speed: constant px/s (duration = width of one group / speed), so it
   * does not speed up when the live list grows (it used a fixed 55s loop:
   * ~290 px/s with ~95 streamers). Driven by the Web Animations API (no inline
   * script/style, CSP-safe). Pauses on hover/focus. prefers-reduced-motion: no
   * motion, the strip becomes manually scrollable instead.
   */
  var TICKER_SPEED_PX_S = 35;
  var tickerReducedMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var tickerAnim = null;
  var tickerHold = false;
  var tickerLastHtml = null;

  function tickerReduced() {
    return !!(tickerReducedMq && tickerReducedMq.matches);
  }

  function tickerOffsetPx(track) {
    try {
      var tf = getComputedStyle(track).transform;
      if (!tf || tf === 'none') return 0;
      return Math.max(0, -new DOMMatrixReadOnly(tf).m41);
    } catch (e) {
      return 0;
    }
  }

  function syncTickerMotion(prevOffset) {
    var rootEl = document.getElementById('guez-twitch-ticker');
    var track = document.getElementById('guez-twitch-ticker-track');
    if (!rootEl || !track) return;
    var viewport = track.parentElement;
    if (prevOffset == null) prevOffset = tickerOffsetPx(track);
    if (tickerAnim) {
      tickerAnim.cancel();
      tickerAnim = null;
    }
    var groups = track.querySelectorAll('.guez-twitch-ticker-group');
    var width = groups[0] ? groups[0].getBoundingClientRect().width : 0;
    var fits = width <= (viewport ? viewport.clientWidth : 0);
    var still = rootEl.hidden || !width || fits || tickerReduced() || typeof track.animate !== 'function';
    rootEl.classList.toggle('is-static', still);
    if (groups[1]) groups[1].hidden = still;
    if (still) return;
    var offset = prevOffset % width;
    tickerAnim = track.animate(
      [{ transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(' + (-width) + 'px,0,0)' }],
      { duration: (width / TICKER_SPEED_PX_S) * 1000, iterations: Infinity, easing: 'linear' }
    );
    tickerAnim.currentTime = (offset / TICKER_SPEED_PX_S) * 1000;
    if (tickerHold) tickerAnim.pause();
  }

  function setTickerHold(hold) {
    tickerHold = hold;
    if (!tickerAnim) return;
    if (hold) tickerAnim.pause();
    else tickerAnim.play();
  }

  function bindTickerMotion() {
    var rootEl = document.getElementById('guez-twitch-ticker');
    if (!rootEl || rootEl.dataset.motionBound === '1') return;
    rootEl.dataset.motionBound = '1';
    rootEl.addEventListener('mouseenter', function () { setTickerHold(true); });
    rootEl.addEventListener('mouseleave', function () {
      if (!rootEl.contains(document.activeElement)) setTickerHold(false);
    });
    rootEl.addEventListener('focusin', function () { setTickerHold(true); });
    rootEl.addEventListener('focusout', function (event) {
      if (!rootEl.contains(event.relatedTarget) && !rootEl.matches(':hover')) setTickerHold(false);
    });
    // Static (reduced motion): vertical wheel scrolls the strip horizontally.
    var viewport = rootEl.querySelector('.guez-twitch-ticker-viewport');
    if (viewport) {
      viewport.addEventListener('wheel', function (event) {
        if (!rootEl.classList.contains('is-static')) return;
        if (viewport.scrollWidth <= viewport.clientWidth) return;
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
        viewport.scrollLeft += event.deltaY;
        event.preventDefault();
      }, { passive: false });
    }
    var resync = function () { syncTickerMotion(); };
    if (tickerReducedMq) {
      if (tickerReducedMq.addEventListener) tickerReducedMq.addEventListener('change', resync);
      else if (tickerReducedMq.addListener) tickerReducedMq.addListener(resync);
    }
    // Re-measure when the strip gets a real size: /player streams its page and the
    // ticker sits in a display:none wrapper until the loading screen ends (width 0).
    var resizeTimer = null;
    var lastViewportW = -1;
    var onResize = function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var w = viewport ? viewport.clientWidth : 0;
        if (w === lastViewportW) return;
        lastViewportW = w;
        resync();
      }, 120);
    };
    if (viewport && typeof ResizeObserver === 'function') new ResizeObserver(onResize).observe(viewport);
    window.addEventListener('resize', onResize);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(resync);
  }

  function paintTicker(entries) {
    var rootEl = document.getElementById('guez-twitch-ticker');
    var track = document.getElementById('guez-twitch-ticker-track');
    var vipHost = document.getElementById('guez-twitch-ticker-vips');
    if (!rootEl || !track) return;
    var list = entries || [];
    var pins = vipHost ? liveVips(list) : [];
    var vipHtml = pins.map(vipPin).filter(Boolean).join('');
    var pinned = {};
    pins.forEach(function (entry) {
      pinned[String(entry.handle || '').trim().toLowerCase()] = 1;
    });
    var rest = list.filter(function (entry) {
      return !pinned[String(entry.handle || '').trim().toLowerCase()];
    });
    var html = rest.map(tickerItem).filter(Boolean).join('');
    if (vipHost) {
      vipHost.innerHTML = vipHtml;
      vipHost.hidden = !vipHtml;
    }
    if (!html && !vipHtml) {
      rootEl.hidden = true;
      track.innerHTML = '';
      tickerLastHtml = '';
      syncTickerMotion(0);
      return;
    }
    var wasHidden = rootEl.hidden;
    rootEl.hidden = false;
    var trackHtml = html
      ? '<span class="guez-twitch-ticker-group">' + html + '</span><span class="guez-twitch-ticker-group" aria-hidden="true">' + html + '</span>'
      : '';
    // Same content (no viewer/score change): keep the running animation untouched.
    if (trackHtml === tickerLastHtml && !wasHidden) return;
    var prevOffset = tickerOffsetPx(track);
    track.innerHTML = trackHtml;
    tickerLastHtml = trackHtml;
    bindTickerMotion();
    // Keep the same pixel offset across refreshes: no jump when the list changes.
    syncTickerMotion(prevOffset);
  }

  function loadTiers() {
    fetch('/api/rio-score-tiers', { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.json() : []; })
      .then(function (tiers) {
        rioTiers = Array.isArray(tiers)
          ? tiers.slice().sort(function (a, b) { return Number(b.score) - Number(a.score); })
          : [];
        paintTicker(liveEntries);
        mountHeaderCutoffs();
      })
      .catch(function () { /* leave the score in the fallback color */ });
  }

  function loadTicker() {
    fetch('/api/twitch-live-summary?t=' + Date.now(), { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        liveEntries = data && Array.isArray(data.liveEntries) ? data.liveEntries : [];
        vipHandles = data && Array.isArray(data.vipHandles)
          ? data.vipHandles.map(function (handle) { return String(handle || '').trim().toLowerCase(); }).filter(Boolean)
          : [];
        paintTicker(liveEntries);
      })
      .catch(function () { /* keep the previous ticker */ });
  }

  function layoutLeaderboardToolbar() {
    var selector = document.getElementById('board-selector');
    var searchBlock = document.querySelector('.lb-search-block');
    if (!selector || !searchBlock) return;
    var bar = selector.querySelector('.board-selector-bar') || selector;
    if (bar.dataset.guezToolbar === '1') return;
    var search = searchBlock.querySelector('.relative');
    if (!search) return;
    var filters = document.getElementById('lb-guez-filters');
    var cutoffs = document.getElementById('eu-cutoffs-bar');
    var results = document.getElementById('search-results');
    var lookup = document.getElementById('player-lookup-panel');
    var vip = document.getElementById('twitch-vip-slot');
    bar.dataset.guezToolbar = '1';
    bar.classList.add('guez-lb-toolbar');
    searchBlock.classList.add('guez-lb-search-moved');
    if (vip && vip.parentElement !== selector.parentElement) {
      selector.parentElement.insertBefore(vip, selector);
    }
    selector.querySelectorAll('.board-role-specs').forEach(function (panel) {
      bar.appendChild(panel);
    });
    if (results) search.appendChild(results);
    if (lookup) search.appendChild(lookup);
    bar.appendChild(search);
    if (filters) bar.appendChild(filters);
    var cutoffSlot = document.getElementById('guez-header-cutoffs');
    if (cutoffs && cutoffSlot && cutoffs.parentElement !== cutoffSlot) cutoffSlot.appendChild(cutoffs);
  }

  apply(readCollapsed());
  // Enable the rail/body slide transitions only after the first frames: on load the
  // body padding (0 → rail width, or → 56px when collapsed) must not animate.
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { root.classList.add('guez-rail-ready'); });
  });
  syncBrand();
  placeTools();
  paintClock();
  setInterval(paintClock, 1000);
  loadTiers();
  loadTicker();
  setInterval(loadTicker, 60000);
  function bootLayout() {
    layoutLeaderboardToolbar();
    loadCutoffs();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootLayout);
  else bootLayout();
  window.addEventListener('guez:langchange', function () {
    apply(readCollapsed());
    setMenuOpen(root.classList.contains('guez-rail-open'));
    paintClock();
    mountHeaderCutoffs();
  });
  var mq = window.matchMedia('(max-width: 767px)');
  function onViewport() {
    if (!mq.matches) setMenuOpen(false);
    placeTools();
  }
  if (mq.addEventListener) mq.addEventListener('change', onViewport);
  else if (mq.addListener) mq.addListener(onViewport);

  var burger = document.getElementById('guez-rail-burger');
  if (burger && burger.dataset.bound !== '1') {
    burger.dataset.bound = '1';
    setMenuOpen(false);
    burger.addEventListener('click', function () {
      setMenuOpen(!root.classList.contains('guez-rail-open'));
    });
  }
  var backdrop = document.getElementById('guez-rail-backdrop');
  if (backdrop && backdrop.dataset.bound !== '1') {
    backdrop.dataset.bound = '1';
    backdrop.addEventListener('click', function () { setMenuOpen(false); });
  }
  rail.addEventListener('click', function (event) {
    if (event.target.closest('a')) setMenuOpen(false);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') setMenuOpen(false);
  });

  /*
   * 2026-10-08 : swipe mobile (≤767px) pour ouvrir / fermer le tiroir du rail (v3, « swipe3 »).
   * Spec complète : /workspace/player-redesign/swipe/guezio-swipe-spec.md (copie dans le backup swipe3).
   * - Ouverture (tiroir fermé) : départ entre SWIPE_IOS_MIN (iOS, 0 ailleurs) et SWIPE_WIDE × largeur
   *   de l'écran. Exclus : champs de saisie et vrais conteneurs à scroll horizontal (rien d'autre :
   *   un drag horizontal parti d'un bouton ouvre le menu, un tap reste un tap).
   * - Fermeture (tiroir ouvert) : swipe vers la gauche démarré sur le tiroir ou le fond.
   * - Listeners passifs sur document, jamais de preventDefault. Verrouillage horizontal dès que
   *   |dx| ≥ SWIPE_LOCK_PX et |dx| > SWIPE_AXIS_RATIO × |dy| (dans le bon sens, sinon abandon).
   *   Tant que ce n'est pas décidé, rien ne bouge ; abandon (= scroll) quand |dy| ≥ SWIPE_ABORT_PX
   *   et |dy| > SWIPE_ABORT_RATIO × |dx| (nettement vertical), ou |dy| ≥ SWIPE_ABORT_MAX_PX sans
   *   décision : un arc de pouce qui part un peu en diagonale n'est pas perdu.
   * - Pendant le geste : transitions coupées (html.guez-rail-dragging), translateX((p − 1) · w) inline
   *   sur le tiroir, opacité du fond = p. La croix (.guez-rail-close) est DANS le tiroir : elle suit.
   * - Lâcher : retour à l'état de départ si le geste a fini nettement vertical (|dy| >
   *   SWIPE_RELEASE_SLOPE × |dx| : c'était un scroll). Sinon change d'état si |dx| > SWIPE_MIN_DX
   *   et (p ≥ SWIPE_SNAP ou vitesse > SWIPE_FLICK px/ms, mesurée sur les SWIPE_VEL_WINDOW_MS
   *   derniers ms), sinon retour. La classe html.guez-rail-open
   *   n'est posée / retirée qu'au lâcher, par setMenuOpen() (comme le burger) ; le tiroir et le fond
   *   finissent avec leur transition CSS (.2s ease) depuis la position du doigt.
   * - Deuxième doigt / touchcancel : retour à l'état de départ. Un état resté accroché (touchend jamais
   *   reçu, cible retirée du DOM) est nettoyé au touchstart suivant, qui démarre normalement.
   * - Jamais si un panneau / modal est ouvert (swipeBlocked). Rien sur desktop.
   * - prefers-reduced-motion : pas de suivi du doigt, état final directement.
   */
  var SWIPE_WIDE = 0.5;
  var SWIPE_IOS_MIN = 12;
  var SWIPE_LOCK_PX = 8;
  var SWIPE_ABORT_PX = 24;
  var SWIPE_ABORT_RATIO = 1.5;
  var SWIPE_ABORT_MAX_PX = 48;
  var SWIPE_RELEASE_SLOPE = 1.25;
  var SWIPE_AXIS_RATIO = 1;
  var SWIPE_MIN_DX = 35;
  var SWIPE_SNAP = 0.3;
  var SWIPE_FLICK = 0.3;
  var SWIPE_VEL_WINDOW_MS = 80;
  var SWIPE_BLOCKING_HTML_CLASSES = [
    'activity-notifications-open', 'pm-notifications-open', 'llm-budget-popup-open',
    'news-lightbox-open', 'welcome-modal-open', 'pm-chat-open', 'player-is-loading'
  ];
  var SWIPE_BLOCKING_SELECTORS = [
    '[role="dialog"]', '[aria-modal="true"]', 'dialog[open]', '#pm-modal:not([hidden])',
    '#pm-dialog:not([hidden])', '#activity-notifications-panel:not([hidden])',
    '#pm-notifications-panel:not([hidden])', '#llm-budget-popup', '#search-results:not(.hidden)',
    '#player-lookup-panel:not(.hidden)'
  ].join(',');
  var SWIPE_FIELDS = 'input, select, textarea, [contenteditable=""], [contenteditable="true"]';
  var swipe = null;
  var swipeFrame = 0;

  function swipeShown(el) {
    if (!el.getClientRects().length) return false;
    var style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  }

  function swipeBlocked() {
    for (var i = 0; i < SWIPE_BLOCKING_HTML_CLASSES.length; i++) {
      if (root.classList.contains(SWIPE_BLOCKING_HTML_CLASSES[i])) return true;
    }
    var nodes = document.querySelectorAll(SWIPE_BLOCKING_SELECTORS);
    for (var j = 0; j < nodes.length; j++) {
      if (!rail.contains(nodes[j]) && swipeShown(nodes[j])) return true;
    }
    return false;
  }

  function swipeIos() {
    return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  // Fields and real horizontal scrollers keep their own gestures.
  function swipeExcluded(el) {
    for (; el && el.nodeType === 1 && el !== document.body && el !== root; el = el.parentElement) {
      if (el.matches(SWIPE_FIELDS)) return true;
      if (el.scrollWidth > el.clientWidth + 1) {
        var ox = getComputedStyle(el).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
    }
    return false;
  }

  function swipeProgress(s) {
    var px = s.mode === 'open' ? s.dx : s.width + s.dx;
    return Math.max(0, Math.min(1, px / s.width));
  }

  function swipeVelocity(s) {
    var last = s.samples[s.samples.length - 1];
    var ref = s.samples[0];
    for (var i = s.samples.length - 2; i >= 0; i--) {
      ref = s.samples[i];
      if (last.t - ref.t >= SWIPE_VEL_WINDOW_MS) break;
    }
    var dt = last.t - ref.t;
    return dt > 0 ? (last.x - ref.x) / dt : 0;
  }

  function swipePaint() {
    swipeFrame = 0;
    if (!swipe || !swipe.drag || !swipe.follow) return;
    var p = swipeProgress(swipe);
    rail.style.transform = 'translateX(' + ((p - 1) * swipe.width) + 'px)';
    var backdropEl = document.getElementById('guez-rail-backdrop');
    if (backdropEl) backdropEl.style.opacity = String(p);
  }

  function swipeClearInline() {
    if (swipeFrame) cancelAnimationFrame(swipeFrame);
    swipeFrame = 0;
    rail.style.removeProperty('transform');
    var backdropEl = document.getElementById('guez-rail-backdrop');
    if (backdropEl) backdropEl.style.removeProperty('opacity');
    root.classList.remove('guez-rail-dragging');
  }

  // End of a dragged gesture: inline values off, final class on; the drawer (with its close X)
  // and the backdrop finish from the finger position with their CSS transition (.2s ease).
  function swipeSettle(s, open) {
    swipeClearInline();
    setMenuOpen(open);
  }

  // Second finger / touchcancel / viewport change: back to the state before the gesture.
  function swipeCancel() {
    var s = swipe;
    swipe = null;
    if (!s || !s.drag) return;
    swipeSettle(s, s.mode === 'close');
  }

  function onSwipeStart(event) {
    if (swipe) {
      if (event.touches.length > 1) { swipeCancel(); return; }
      swipeCancel(); // stale state (touchend never reached document): reset, then start normally
    }
    if (!mq.matches || event.touches.length !== 1) return;
    var t = event.touches[0];
    var target = event.target && event.target.nodeType === 1 ? event.target : null;
    var mode = null;
    if (root.classList.contains('guez-rail-open')) {
      var backdropEl = document.getElementById('guez-rail-backdrop');
      var burgerEl = document.getElementById('guez-rail-burger');
      if (target && (rail.contains(target) || target === backdropEl || (burgerEl && burgerEl.contains(target)))) mode = 'close';
    } else {
      var minX = swipeIos() ? SWIPE_IOS_MIN : 0;
      if (t.clientX < minX || t.clientX > window.innerWidth * SWIPE_WIDE || swipeExcluded(target)) return;
      mode = 'open';
    }
    if (!mode || swipeBlocked()) return;
    swipe = {
      mode: mode,
      id: t.identifier,
      x0: t.clientX,
      y0: t.clientY,
      dx: 0,
      dy: 0,
      drag: false,
      width: rail.getBoundingClientRect().width || 200,
      follow: !tickerReduced(),
      samples: [{ x: t.clientX, t: event.timeStamp }]
    };
  }

  function onSwipeMove(event) {
    if (!swipe) return;
    if (event.touches.length !== 1 || !mq.matches) { swipeCancel(); return; }
    var t = event.touches[0];
    if (t.identifier !== swipe.id) return;
    var dx = t.clientX - swipe.x0;
    var dy = t.clientY - swipe.y0;
    swipe.samples.push({ x: t.clientX, t: event.timeStamp });
    if (swipe.samples.length > 12) swipe.samples.shift();
    if (!swipe.drag) {
      var adx = Math.abs(dx);
      var ady = Math.abs(dy);
      var rightWay = swipe.mode === 'open' ? dx > 0 : dx < 0;
      if (adx >= SWIPE_LOCK_PX && adx > ady * SWIPE_AXIS_RATIO) {
        if (!rightWay) { swipe = null; return; }
        swipe.drag = true; // horizontal lock
      } else {
        // Undecided: a thumb arc often starts a bit vertical. Give up only once the vertical
        // movement is clearly a scroll (steep, or still undecided after SWIPE_ABORT_MAX_PX).
        if ((ady >= SWIPE_ABORT_PX && ady > adx * SWIPE_ABORT_RATIO) || ady >= SWIPE_ABORT_MAX_PX) swipe = null;
        return;
      }
    }
    swipe.dx = dx;
    swipe.dy = dy;
    if (!swipe.follow) return;
    if (!root.classList.contains('guez-rail-dragging')) {
      root.classList.add('guez-rail-dragging');
      swipePaint();
      return;
    }
    if (!swipeFrame) swipeFrame = requestAnimationFrame(swipePaint);
  }

  function onSwipeEnd(event) {
    if (!swipe || event.touches.length) return;
    var s = swipe;
    swipe = null;
    if (!s.drag) return;
    var dx = s.dx;
    var v = swipeVelocity(s);
    var p = swipeProgress(s);
    // Ended up clearly vertical (it was a scroll that started sideways): back to the start state.
    var steep = Math.abs(s.dy) > Math.abs(dx) * SWIPE_RELEASE_SLOPE;
    var open;
    if (s.mode === 'open') open = !steep && dx > SWIPE_MIN_DX && (p >= SWIPE_SNAP || v > SWIPE_FLICK);
    else open = steep || !(-dx > SWIPE_MIN_DX && (1 - p >= SWIPE_SNAP || v < -SWIPE_FLICK));
    swipeSettle(s, open);
  }

  var swipeOpts = { passive: true };
  document.addEventListener('touchstart', onSwipeStart, swipeOpts);
  document.addEventListener('touchmove', onSwipeMove, swipeOpts);
  document.addEventListener('touchend', onSwipeEnd, swipeOpts);
  document.addEventListener('touchcancel', swipeCancel, swipeOpts);

  var btn = document.getElementById('guez-rail-collapse');
  if (btn && btn.dataset.bound !== '1') {
    btn.dataset.bound = '1';
    btn.addEventListener('click', function () {
      var next = !root.classList.contains('guez-rail-collapsed');
      try { localStorage.setItem(key, next ? '1' : '0'); } catch (e) { /* ignore */ }
      apply(next);
    });
  }
})();

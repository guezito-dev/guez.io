(function () {
  var app = document.getElementById('guez-twitch-app');
  if (!app) return;

  var VIEW_KEY = 'guez_twitch_page_view';
  var FILTER_KEY = 'guez_twitch_page_filters';
  var FILTERS_OPEN_KEY = 'guez_twitch_filters_open';
  var MOBILE_MQ = '(max-width: 767px)';
  var CLASSES = [
    { id: 1, fr: 'Guerrier', en: 'Warrior', color: '#C69B6D', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_warrior.jpg' },
    { id: 2, fr: 'Paladin', en: 'Paladin', color: '#F48CBA', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_paladin.jpg' },
    { id: 3, fr: 'Chasseur', en: 'Hunter', color: '#AAD372', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_hunter.jpg' },
    { id: 4, fr: 'Voleur', en: 'Rogue', color: '#FFF468', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_rogue.jpg' },
    { id: 5, fr: 'Prêtre', en: 'Priest', color: '#FFFFFF', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_priest.jpg' },
    { id: 6, fr: 'Chevalier de la mort', en: 'Death Knight', color: '#C41E3A', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_deathknight.jpg' },
    { id: 7, fr: 'Chaman', en: 'Shaman', color: '#0070DD', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_shaman.jpg' },
    { id: 8, fr: 'Mage', en: 'Mage', color: '#3FC7EB', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_mage.jpg' },
    { id: 9, fr: 'Démoniste', en: 'Warlock', color: '#8788EE', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_warlock.jpg' },
    { id: 10, fr: 'Moine', en: 'Monk', color: '#00FF98', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_monk.jpg' },
    { id: 11, fr: 'Druide', en: 'Druid', color: '#FF7C0A', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_druid.jpg' },
    { id: 12, fr: 'Chasseur de démons', en: 'Demon Hunter', color: '#A330C9', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_demonhunter.jpg' },
    { id: 13, fr: 'Évocateur', en: 'Evoker', color: '#33937F', icon: 'https://wow.zamimg.com/images/wow/icons/large/classicon_evoker.jpg' }
  ];
  /* WoW Forever : logo officiel (blizzard.com, page du jeu), réduit à 37×30 + 74×60 (écran 2x), WebP auto-hébergé en data URI. */
  var FOREVER_LOGO_1X = 'data:image/webp;base64,UklGRp4FAABXRUJQVlA4WAoAAAAQAAAAJAAAHQAAQUxQSLEBAAARoGzblmHbmhGR1yihZNu2bdu2bdu2bZVs27ZtBea9Dzvj/kFETABCyqjIcighokr8RSWB1Pd4MSEglS8hgRTNH/EXbzdMCijhQQZRgJI7vpGWlvyyuTAQBDIMgHgrSRpH0hqSC+MirESZ0cNv0RrH/3bG8vLwsUUgIwkwg6Rh5IbkYAQRiaH6u2VY+123EREpzKFmeM0RiEQi8WfnPDi+jQ/xfwGGUdOnZncE/yfkJWe9GHcU8n8kkv6i8+L4OQHEfymUoKVfx9xQ4j8CWY/Gk2FZCCgRABIV/kJ5xIoGbLx06vL48d6oD13ad2Z1wmFskPcEfTs+688s2Th6sD2/4+Sz23ReDHdVNYsWnMnWw3aouOfzAmu9aDuqtL3IatjGzkh34z39On7YwvbT2KdogZwKMUtuo/FguCh/sfzZkK8MAEiJPvq7C+W+6yYAIAClJBBFTSZpQhiSPVQ0JaEU/q1QZ+3yV9Q2Amv4fOXaMlAIm2I36bQj6bQjdyRCeKkCoOEpko6O5NFaQKBEGABSAHkHfqXmh745ASHgWQEo9p5PcwJCwb9QUVH2VmZElQgJAFZQOCDGAwAA8BQAnQEqJQAeAD4xEodCoiENVv4AEAGCWwAnTKEfje1+YJUv7Xit8ADbAeYD9IPWk9AG8AegB5ansU+TXdxP1znp/Sh5r+d/IfRL5C/81/yXGB9KP6N5w3GDdV/030df2v8pP8d9HP7N/0f7p5o/lD/b+4F/IP5b/rf7X+6f+N+Rr16fpX7Kf6nJFXFJgEud/72IhNMU7iu3wv4QBwgLS4P93uoQtDSSGuEInh/9EAAA/vyqXWmDKCYtuB5yDxVZVKwXo3X1hjcEM7vL1uUcdypDp1mzav9dzrlv4Fa+j/m+SoUdI5d/1k9N2BokUh3z+IMUEIH6PohpfvxNKi8KDH//YTWLnWfI+xgFktY+djqXrffoEsTeUzauQP4epxfUDC+424E78F/bVOnVjpFCD0MzyjDhVfneoT9IpFH8PI1Wtv9+3tnxJZVlg2gHZJ/UgJTydIV5tv5EVn4NfvhvN1+W6s+I9qR48Q2KrsR3Tjwv1HWrCMT6QMBO0W+zb9ac4GFv7Boh8XOz12FM4dG3nePJ5FDw9SGHp2CQk3NJMmT8pUvP/yzd//0Du58NTA8NHarfwRav/SukYXn6pCNQiQmKpJb+ot/wT7YFlfTiBQ1WkY+qGhtsF+i6ryhySCNZQOknRHzbNZCTNeUR6YBWu3Y5TdGrxWvkc37ltX/AlEearP+UF6zDZP//71UtvgYg9wgNCSa6kQfz+Mvlm9IDMfcJN5tPm+/s83nPipgOm3/9Ruc8F+TueP50dWH/pu1eVTtPaFla0be0KBrg03KrzB/L7P+/kZchjC/jcN10lnS1XzNCe/0zRcYPC/mPrZ+LMpIm3nadudWtNHx2/7hia6tRC0gLoMS/LtMl8Qsji3GUFrrwbt0kK/9QlA1m/7eVqRVw5nTsT/rDNTVFS3zpwk848R+Jc30XrZhi614KZHhTRdMfNrkvadBdxAcwr2+RI3mcnDoraf4lG+g+f9DFb73u9O7HtF7VeBfX6K187pz2R+AfsjJnik374G3uH2PNvpXLEqtL8mYqNAdj8/wGnUz6jK7C5Y1z/EQ44B0U5TvoHFF75Wby80Jvbqw7n6cMPNz9eNZmZuOK+KbXNshTiCwMarycfR4TnEkzdGXjJbld/Si4mUn4s5FgGsoV4NqbpVeW1oYKP82tvbFCQ7jpS/H/P/Ma0Y77vyKJCfCSEq3ihy5qEXAIyKx9nqzrxHzllzHhUrZU4/h3rf6/8/Tvzhfx/t/2MiNOsymiKXRAaKn+wLA/Cwk7vhLZhYcq8h6EuKruwAAA';
  var FOREVER_LOGO_2X = 'data:image/webp;base64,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';
  var FOREVER_BADGE = '<img class="gt-forever" src="' + FOREVER_LOGO_1X + '" srcset="' + FOREVER_LOGO_2X + ' 2x" width="37" height="30" alt="WoW Forever" title="WoW Forever" aria-label="WoW Forever" decoding="async">';
  var VIEWER_STEPS = [0, 5, 10, 25, 50, 100];
  var SCORE_STEPS = [0, 3000, 3500, 3800, 4000, 4200];

  var state = {
    entries: [],
    vipHandles: [],
    loading: false,
    tiers: [],
    view: 'grid',
    filters: { viewers: 0, score: 0, classId: 0 },
    filtersOpen: true
  };

  // twitch-mobile 2026-10-08 : mobile = liste uniquement (le choix enregistré est ignoré mais conservé) ;
  // desktop = choix enregistré restauré (grille par défaut).
  var mobileMql = null;
  try { mobileMql = window.matchMedia ? window.matchMedia(MOBILE_MQ) : null; } catch (e) { mobileMql = null; }
  function isMobile() { return !!(mobileMql && mobileMql.matches); }
  function effectiveView() { return isMobile() ? 'list' : (state.view === 'list' ? 'list' : 'grid'); }
  (function initView() {
    var saved = readJson(VIEW_KEY, null);
    state.view = saved === 'list' || saved === 'grid' ? saved : 'grid';
    app.dataset.view = effectiveView();
    try { state.filtersOpen = localStorage.getItem(FILTERS_OPEN_KEY) !== '0'; } catch (e) { /* ignore */ }
  })();

  function uiLang() {
    try {
      var match = document.cookie.match(/(?:^|; )guez_lang=(en|fr)/);
      if (match) return match[1];
      var stored = localStorage.getItem('guez_lang');
      if (stored === 'fr' || stored === 'en') return stored;
    } catch (e) { /* ignore */ }
    return document.documentElement.lang === 'fr' ? 'fr' : 'en';
  }

  function fr() { return uiLang() === 'fr'; }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readJson(keyName, fallback) {
    try {
      var raw = localStorage.getItem(keyName);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function primaryLive(entry) {
    var stream = entry && entry.streaming;
    var chars = (entry && entry.characters) || [];
    if (stream && stream.name) {
      var name = String(stream.name).toLowerCase();
      for (var i = 0; i < chars.length; i++) {
        if (String(chars[i].name || '').toLowerCase() === name) return chars[i];
      }
      return stream;
    }
    for (var j = 0; j < chars.length; j++) {
      if (chars[j].streaming) return chars[j];
    }
    return chars[0] || null;
  }

  function realmSlug(realm) {
    return String(realm || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/'/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function playerUrl(person) {
    var name = String(person && person.name || '').trim();
    var slug = realmSlug(person && (person.realmSlug || person.realm));
    if (!name || !slug) return '';
    return '/player/' + encodeURIComponent(slug) + '/' + encodeURIComponent(name);
  }

  function scoreColor(score) {
    var s = Number(score) || 0;
    for (var i = 0; i < state.tiers.length; i++) {
      if (s >= Number(state.tiers[i].score)) return state.tiers[i].rgbHex || '#d4d4d8';
    }
    return '#d4d4d8';
  }

  function streamAge(iso) {
    var started = Date.parse(iso || '');
    if (!Number.isFinite(started)) return '';
    var min = Math.max(1, Math.floor((Date.now() - started) / 60000));
    if (min < 60) return min + ' min';
    var h = Math.floor(min / 60);
    var r = min % 60;
    return r ? h + ' h ' + r : h + ' h';
  }

  function viewersShort(n) {
    var v = Number(n);
    if (!Number.isFinite(v) || v < 0) return '';
    if (v >= 10000) return Math.round(v / 1000) + (fr() ? ' k' : 'k');
    if (v >= 1000) return (fr() ? (v / 1000).toFixed(1).replace('.', ',') + ' k' : (v / 1000).toFixed(1) + 'k');
    return String(Math.round(v));
  }

  function passes(entry) {
    var f = state.filters;
    if (f.viewers > 0 && !(Number(entry.viewersCount) >= f.viewers)) return false;
    var person = primaryLive(entry);
    if (f.score > 0 && !(Number(person && person.score) >= f.score)) return false;
    if (f.classId > 0 && Number(entry.streamingClassId) !== Number(f.classId)) return false;
    return true;
  }

  function optionHtml(values, current) {
    return values.map(function (v) {
      var label = v === 0 ? (fr() ? 'Tous' : 'All') : v + '+';
      return '<option value="' + v + '"' + (Number(current) === v ? ' selected' : '') + '>' + label + '</option>';
    }).join('');
  }

  function filterHtml(total, shown) {
    var f = state.filters;
    var present = {};
    state.entries.forEach(function (entry) {
      var id = Number(entry.streamingClassId);
      if (id > 0) present[id] = true;
    });
    var classes = CLASSES.map(function (c) {
      var on = Number(f.classId) === c.id;
      var live = !!present[c.id];
      var label = fr() ? c.fr : c.en;
      return '<button type="button" class="gt-class' + (live ? ' is-live' : '') + (on ? ' is-active' : '') + '" data-gt-class="' + c.id + '" style="--class-accent:' + c.color + '" title="' + esc(label) + '" aria-label="' + esc(label) + '" aria-pressed="' + (on ? 'true' : 'false') + '"><img src="' + esc(c.icon) + '" alt="" width="20" height="20"></button>';
    }).join('');
    return '<label class="gt-filter">' + (fr() ? 'Spectateurs' : 'Viewers') +
      ' <select data-gt-filter="viewers" aria-label="' + (fr() ? 'Spectateurs minimum' : 'Minimum viewers') + '">' + optionHtml(VIEWER_STEPS, f.viewers) + '</select></label>' +
      '<label class="gt-filter">' + (fr() ? 'Score' : 'Score') +
      ' <select data-gt-filter="score" aria-label="' + (fr() ? 'Score minimum' : 'Minimum score') + '">' + optionHtml(SCORE_STEPS, f.score) + '</select></label>' +
      '<div class="gt-filter"><span>' + (fr() ? 'Classe' : 'Class') + '</span><span class="gt-class-row">' + classes + '</span></div>' +
      '<span class="gt-filter-meta">' + shown + ' / ' + total + '</span>';
  }

  function vipTip() {
    try {
      if (window.guezI18n && typeof window.guezI18n.t === 'function') {
        var translated = window.guezI18n.t('lb.twitch.vipTip');
        if (translated && translated !== 'lb.twitch.vipTip') return translated;
      }
    } catch (e) { /* ignore */ }
    return fr()
      ? 'Utilisateur VIP ayant fourni une grande aide à la contribution du site.'
      : 'VIP user who provided major help contributing to the site.';
  }

  function cardBits(entry) {
    var person = primaryLive(entry) || {};
    var handle = String(entry.handle || '');
    var name = person.name || handle;
    var showHandle = name && handle && name.toLowerCase() !== handle.toLowerCase();
    var twitch = 'https://twitch.tv/' + encodeURIComponent(handle) + '?utm_source=guez.io';
    var viewers = Number(entry.viewersCount);
    var age = streamAge(entry.streamStartedAt);
    var viewerWord = fr() ? (viewers === 1 ? 'spectateur' : 'spectateurs') : (viewers === 1 ? 'viewer' : 'viewers');
    var audience = [Number.isFinite(viewers) && viewers >= 0 ? viewers + ' ' + viewerWord : '', age].filter(Boolean).join(' · ');
    var audienceCompact = [Number.isFinite(viewers) && viewers >= 0 ? String(viewers) : '', age].filter(Boolean).join(' · ');
    var score = Number(person.score);
    var scoreHtml = Number.isFinite(score) && score > 0
      ? '<span class="gt-score" style="color:' + esc(scoreColor(score)) + '">' + score.toFixed(1) + '</span>'
      : '';
    var icon = person.spec_icon
      ? '<img class="gt-spec" src="' + esc(person.spec_icon) + '" alt="" width="34" height="34">'
      : '<span class="gt-spec"></span>';
    var page = playerUrl(person);
    var g = page
      ? '<a class="gt-g" href="' + esc(page) + '" title="guez.io" aria-label="guez.io">G</a>'
      : '';
    var classId = Number(person.classId) || Number(entry.streamingClassId) || Number(entry.streaming && entry.streaming.classId) || 0;
    var classMeta = null;
    for (var c = 0; c < CLASSES.length; c++) {
      if (CLASSES[c].id === classId) { classMeta = CLASSES[c]; break; }
    }
    var nameColor = classMeta ? ' style="color:' + esc(classMeta.color) + '"' : '';
    var nameHtml = '<a class="gt-name" href="' + esc(twitch) + '" target="_blank" rel="noopener"' + nameColor + '>' + esc(name) + '</a>';
    var handleKey = handle.trim().toLowerCase();
    var tip = vipTip();
    var vipHtml = handleKey && state.vipHandles.indexOf(handleKey) !== -1
      ? '<span class="gt-vip" tabindex="0" data-tip="' + esc(tip).replace(/"/g, '&quot;') + '" title="' + esc(tip).replace(/"/g, '&quot;') + '" aria-label="' + esc(tip).replace(/"/g, '&quot;') + '">VIP</span>'
      : '';
    var handleHtml = showHandle ? '<span class="gt-handle">(' + esc(handle) + ')</span>' : '';
    var foreverHtml = entry.forever ? FOREVER_BADGE : '';
    var audienceShort = [viewersShort(viewers), age].filter(Boolean).join(' · ');
    return { icon: icon, nameHtml: nameHtml, vipHtml: vipHtml, isVip: !!vipHtml, handleHtml: handleHtml, foreverHtml: foreverHtml, audience: audience, audienceCompact: audienceCompact, audienceShort: audienceShort, scoreHtml: scoreHtml, g: g };
  }

  function vipsFirst(entries) {
    if (!state.vipHandles.length) return entries;
    var byHandle = {};
    var rest = [];
    entries.forEach(function (entry) {
      var handle = String(entry && entry.handle || '').trim().toLowerCase();
      if (handle && state.vipHandles.indexOf(handle) !== -1) byHandle[handle] = entry;
      else rest.push(entry);
    });
    var vips = [];
    state.vipHandles.forEach(function (handle) {
      if (byHandle[handle]) vips.push(byHandle[handle]);
    });
    return vips.concat(rest);
  }

  var vipPop = null;
  function hideVipPop() {
    if (vipPop) vipPop.hidden = true;
  }
  function placeVipPop(el) {
    if (!el) return;
    var text = el.getAttribute('data-tip') || '';
    if (!text) { hideVipPop(); return; }
    if (!vipPop) {
      vipPop = document.createElement('div');
      vipPop.className = 'gt-vip-pop';
      vipPop.setAttribute('role', 'tooltip');
      document.body.appendChild(vipPop);
    }
    vipPop.textContent = text;
    vipPop.hidden = false;
    var rect = el.getBoundingClientRect();
    var width = vipPop.offsetWidth;
    var height = vipPop.offsetHeight;
    var left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    var top = rect.top - height - 8;
    if (top < 8) top = rect.bottom + 8;
    vipPop.style.left = left + 'px';
    vipPop.style.top = top + 'px';
  }
  document.addEventListener('mouseover', function (event) {
    var el = event.target.closest && event.target.closest('.gt-vip');
    if (el) placeVipPop(el);
  });
  document.addEventListener('mouseout', function (event) {
    var el = event.target.closest && event.target.closest('.gt-vip');
    if (!el) return;
    if (event.relatedTarget && el.contains(event.relatedTarget)) return;
    hideVipPop();
  });
  document.addEventListener('focusin', function (event) {
    var el = event.target.closest && event.target.closest('.gt-vip');
    if (el) placeVipPop(el);
  });
  document.addEventListener('focusout', function (event) {
    var el = event.target.closest && event.target.closest('.gt-vip');
    if (el) hideVipPop();
  });
  window.addEventListener('scroll', hideVipPop, true);

  function render() {
    hideVipPop();
    var raw = vipsFirst(state.entries.filter(passes));
    var sub = document.getElementById('gt-sub');
    var grid = document.getElementById('gt-grid');
    var list = document.getElementById('gt-list');
    var empty = document.getElementById('gt-empty');
    var filters = document.getElementById('gt-filters');
    app.dataset.view = effectiveView();
    app.querySelectorAll('[data-gt-view]').forEach(function (btn) {
      var on = btn.getAttribute('data-gt-view') === app.dataset.view;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var label = btn.getAttribute('data-gt-view') === 'list' ? (fr() ? 'Liste' : 'List') : 'Grid';
      btn.title = label;
      btn.setAttribute('aria-label', label);
    });
    var filtersToggle = document.getElementById('gt-filters-toggle');
    app.classList.toggle('gt-filters-collapsed', !state.filtersOpen);
    if (filtersToggle) {
      filtersToggle.hidden = !state.entries.length;
      filtersToggle.textContent = state.filtersOpen ? (fr() ? 'Masquer les filtres' : 'Hide filters') : (fr() ? 'Filtres' : 'Filters');
      filtersToggle.setAttribute('aria-expanded', state.filtersOpen ? 'true' : 'false');
    }
    if (sub) {
      if (state.loading && !state.entries.length) sub.textContent = fr() ? 'chargement' : 'loading';
      else sub.textContent = raw.length + (fr() ? ' en direct' : ' live') + (raw.length !== state.entries.length ? (fr() ? ' · filtre' : ' · filter') : '');
    }
    if (filters) filters.innerHTML = state.entries.length ? filterHtml(state.entries.length, raw.length) : '';
    if (!raw.length) {
      if (grid) grid.innerHTML = '';
      if (list) list.innerHTML = '';
      if (empty) {
        empty.hidden = false;
        empty.textContent = state.loading && !state.entries.length
          ? (fr() ? 'Chargement…' : 'Loading…')
          : (state.entries.length
            ? (fr() ? 'Aucun stream ne correspond à ces filtres.' : 'No streams match these filters.')
            : (fr() ? 'Aucun stream en direct.' : 'No live streams.'));
      }
      return;
    }
    if (empty) empty.hidden = true;
    if (grid) {
      grid.innerHTML = raw.map(function (entry) {
        var b = cardBits(entry);
        return '<article class="gt-card' + (b.isVip ? ' is-vip' : '') + '"><div class="gt-identity">' + b.icon +
          '<div class="gt-idtext"><span class="gt-name-row">' + b.nameHtml + b.vipHtml + b.foreverHtml + '</span>' + b.handleHtml + '</div></div>' +
          '<div class="gt-card-foot">' +
            (b.audienceCompact ? '<span class="gt-viewers" title="' + esc(b.audience) + '">' + esc(b.audienceCompact) + '</span>' : '<span class="gt-viewers"></span>') +
            '<span class="gt-card-foot-end">' + b.scoreHtml + b.g + '</span></div></article>';
      }).join('');
    }
    if (list) {
      list.innerHTML = raw.map(function (entry) {
        var b = cardBits(entry);
        return '<article class="gt-row' + (b.isVip ? ' is-vip' : '') + '"><div class="gt-identity">' + b.icon +
          '<span class="gt-idline">' + b.nameHtml + b.vipHtml + b.handleHtml + b.foreverHtml + '</span></div>' +
          (b.audience ? '<span class="gt-viewers" title="' + esc(b.audience) + '"><span class="gt-vl">' + esc(b.audience) + '</span><span class="gt-vs">' + esc(b.audienceShort) + '</span></span>' : '') +
          b.scoreHtml + b.g + '</article>';
      }).join('');
    }
  }

  function persistFilters() {
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(state.filters)); } catch (e) { /* ignore */ }
  }

  // Auto-refresh silencieux (2 min) : pas de spinner, pas d'empilement, rendu seulement si les données changent.
  var REFRESH_MS = 120000;
  var lastFetchAt = 0;
  var lastDataSig = null;
  var refreshTimer = null;

  function dataSignature() {
    try { return JSON.stringify([state.entries, state.vipHandles]); } catch (e) { return String(Date.now()); }
  }

  function focusedFilterSelector() {
    var active = document.activeElement;
    var filters = document.getElementById('gt-filters');
    if (!active || !filters || !filters.contains(active)) return '';
    if (active.hasAttribute('data-gt-filter')) return '[data-gt-filter="' + active.getAttribute('data-gt-filter') + '"]';
    if (active.hasAttribute('data-gt-class')) return '[data-gt-class="' + active.getAttribute('data-gt-class') + '"]';
    return '';
  }

  function renderPreservingScroll() {
    // Garde scroll + focus clavier du filtre actif (les filtres sont reconstruits par innerHTML).
    var focusSel = focusedFilterSelector();
    var sx = window.scrollX || window.pageXOffset || 0;
    var sy = window.scrollY || window.pageYOffset || 0;
    render();
    if (focusSel) {
      var el = document.querySelector('#gt-filters ' + focusSel);
      if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
    }
    if ((window.scrollY || window.pageYOffset || 0) !== sy || (window.scrollX || window.pageXOffset || 0) !== sx) {
      window.scrollTo(sx, sy);
    }
  }

  function load(force, opts) {
    var silent = !!(opts && opts.silent);
    if (state.loading) return false;
    state.loading = true;
    if (!silent) render();
    lastFetchAt = Date.now();
    var query = force ? 'refresh=1&' : '';
    fetch('/api/twitch-live-summary?' + query + 't=' + Date.now(), { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (silent && !(data && Array.isArray(data.liveEntries))) return;
        state.entries = data && Array.isArray(data.liveEntries) ? data.liveEntries : [];
        state.vipHandles = data && Array.isArray(data.vipHandles)
          ? data.vipHandles.map(function (handle) { return String(handle || '').trim().toLowerCase(); }).filter(Boolean)
          : [];
      })
      .catch(function () {
        if (silent) return;
        state.entries = [];
        state.vipHandles = [];
      })
      .finally(function () {
        state.loading = false;
        var sig = dataSignature();
        var changed = sig !== lastDataSig;
        lastDataSig = sig;
        if (silent) {
          if (changed) renderPreservingScroll();
        } else {
          render();
        }
      });
    return true;
  }

  function clearRefreshTimer() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = null;
  }

  function scheduleRefresh(delay) {
    clearRefreshTimer();
    if (document.hidden) return;
    refreshTimer = setTimeout(refreshTick, Math.max(0, delay == null ? REFRESH_MS : delay));
  }

  function refreshTick() {
    refreshTimer = null;
    if (document.hidden) return;
    load(false, { silent: true });
    scheduleRefresh(REFRESH_MS);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { clearRefreshTimer(); return; }
    var elapsed = Date.now() - lastFetchAt;
    if (elapsed >= REFRESH_MS) {
      load(false, { silent: true });
      scheduleRefresh(REFRESH_MS);
    } else {
      scheduleRefresh(REFRESH_MS - elapsed);
    }
  });

  app.addEventListener('click', function (event) {
    if (event.target.closest('[data-gt-filters-toggle]')) {
      state.filtersOpen = !state.filtersOpen;
      try { localStorage.setItem(FILTERS_OPEN_KEY, state.filtersOpen ? '1' : '0'); } catch (e) { /* ignore */ }
      render();
      return;
    }
    var viewBtn = event.target.closest('[data-gt-view]');
    if (viewBtn) {
      state.view = viewBtn.getAttribute('data-gt-view') === 'list' ? 'list' : 'grid';
      try { localStorage.setItem(VIEW_KEY, JSON.stringify(state.view)); } catch (e) { /* ignore */ }
      render();
      return;
    }
    var classBtn = event.target.closest('[data-gt-class]');
    if (classBtn) {
      var id = Number(classBtn.getAttribute('data-gt-class'));
      state.filters.classId = state.filters.classId === id ? 0 : id;
      persistFilters();
      render();
      return;
    }
  });
  app.addEventListener('change', function (event) {
    var select = event.target.closest('[data-gt-filter]');
    if (!select) return;
    var kind = select.getAttribute('data-gt-filter');
    state.filters[kind] = Number(select.value) || 0;
    persistFilters();
    render();
  });
  window.addEventListener('guez:langchange', render);
  // Passage mobile <-> desktop (rotation, redimensionnement) : réappliquer la vue effective.
  if (mobileMql) {
    if (mobileMql.addEventListener) mobileMql.addEventListener('change', render);
    else if (mobileMql.addListener) mobileMql.addListener(render);
  }

  // #150 : seed from SSR boot (cache file) so cards paint without waiting on /api/twitch-live-summary.
  // Still refresh in background; never invent live status older than server cache.
  (function applyBoot() {
    var boot = window.__GUEZ_TWITCH_BOOT__;
    if (!boot || !Array.isArray(boot.liveEntries)) return;
    state.entries = boot.liveEntries;
    state.vipHandles = Array.isArray(boot.vipHandles)
      ? boot.vipHandles.map(function (handle) { return String(handle || '').trim().toLowerCase(); }).filter(Boolean)
      : [];
    lastDataSig = dataSignature();
    lastFetchAt = Date.now();
    render();
  })();

  fetch('/api/rio-score-tiers', { credentials: 'same-origin' })
    .then(function (res) { return res.ok ? res.json() : []; })
    .then(function (tiers) {
      state.tiers = Array.isArray(tiers)
        ? tiers.slice().sort(function (a, b) { return Number(b.score) - Number(a.score); })
        : [];
      render();
    })
    .catch(function () {});
  // Background refresh (silent if boot already painted) — no refresh=1 on first paint.
  load(false, { silent: !!(window.__GUEZ_TWITCH_BOOT__ && Array.isArray(window.__GUEZ_TWITCH_BOOT__.liveEntries)) });
  scheduleRefresh(REFRESH_MS);
})();

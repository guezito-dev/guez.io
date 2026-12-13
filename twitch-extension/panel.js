(function () {
  var SITE = 'https://guez.io';
  var API = SITE + '/api/rank';
  var MAX_PLAYERS = 3;
  var cache = {};
  var players = [];
  var activeIndex = 0;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function uniquePlayers(list) {
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var p = String(list[i] || '').trim();
      if (!p || p.indexOf('-') < 1) continue;
      var key = p.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      out.push(p);
      if (out.length >= MAX_PLAYERS) break;
    }
    return out;
  }

  function queryPlayers() {
    try {
      var params = new URLSearchParams(window.location.search);
      var multi = params.get('players');
      if (multi) {
        return uniquePlayers(multi.split(/[,|]/).map(function (s) { return s.trim(); }));
      }
      var single = params.get('player');
      return single ? uniquePlayers([single]) : [];
    } catch (e) {
      return [];
    }
  }

  function configPlayers() {
    try {
      var cfg = window.Twitch && Twitch.ext && Twitch.ext.configuration && Twitch.ext.configuration.broadcaster;
      if (!cfg || !cfg.content) return [];
      var data = JSON.parse(cfg.content);
      if (Array.isArray(data.players) && data.players.length) {
        return uniquePlayers(data.players);
      }
      if (data.player) return uniquePlayers([data.player]);
      return [];
    } catch (e) {
      return [];
    }
  }

  function configuredPlayers() {
    var fromQuery = queryPlayers();
    return fromQuery.length ? fromQuery : configPlayers();
  }

  function formatScore(score) {
    if (score == null || score === '') return '…';
    var n = Number(score);
    if (!isFinite(n)) return escapeHtml(String(score));
    return String(Math.round(n));
  }

  function brandHtml() {
    return '<div class="head">' +
      '<a class="brand" href="' + SITE + '" target="_blank" rel="noopener">' +
        '<img class="g" src="icon.png" alt="" width="44" height="44">' +
        '<h2 class="title">guez.io</h2>' +
      '</a>' +
      '<p class="kicker">Mythic+ FR</p>' +
    '</div>';
  }

  function renderBrandOnly() {
    document.getElementById('app').innerHTML = '<div class="promo">' + brandHtml() + '</div>';
  }

  function switcherHtml() {
    if (players.length < 2) return '';
    var buttons = players.map(function (key, idx) {
      var d = cache[key];
      var label = d && d.name ? d.name : key.split('-')[0];
      var color = d && d.classColor ? d.classColor : '#a1a1aa';
      var active = idx === activeIndex ? ' is-active' : '';
      return '<button type="button" class="ex-switch' + active + '" data-idx="' + idx + '" style="color:' + escapeHtml(color) + '">' +
        escapeHtml(label) +
        '</button>';
    }).join('');
    return '<div class="ex-switcher" role="tablist" aria-label="Rerolls">' + buttons + '</div>';
  }

  function renderPlayer(d) {
    var playerHref = d.guezUrl || SITE;
    var name = escapeHtml(d.name || '');
    var color = escapeHtml(d.classColor || '#34d399');
    var scoreColor = escapeHtml(d.scoreColor || '#ffffff');
    var score = formatScore(d.score);
    var ilvl = d.itemLevel ? escapeHtml(String(d.itemLevel)) + ' ilvl' : '';
    var raid = d.raidProgress && d.raidProgress.label
      ? d.raidProgress
      : null;
    var raidClass = raid && raid.difficulty === 'mythic' ? 'ex-raid is-mythic' : 'ex-raid is-heroic';
    var raidHtml = raid
      ? '<span class="' + raidClass + '">' + escapeHtml(raid.label) + '</span>'
      : '';
    var avatar = escapeHtml(d.avatarUrl || d.thumbnailUrl || '');
    var vip = d.isVip
      ? '<span class="ex-vip" title="Utilisateur VIP ayant fourni une grande aide à la contribution du site.">VIP</span>'
      : '';
    var av = avatar
      ? '<img class="ex-av" src="' + avatar + '" alt="" width="52" height="52">'
      : '<span class="ex-av" aria-hidden="true"></span>';
    document.getElementById('app').innerHTML =
      '<div class="promo">' +
        brandHtml() +
        '<div class="ex">' +
          av +
          '<div class="ex-id">' +
            '<div class="ex-top">' +
              '<a class="ex-name" href="' + escapeHtml(playerHref) + '" target="_blank" rel="noopener" style="color:' + color + '">' + name + vip + '</a>' +
              raidHtml +
            '</div>' +
            '<div class="ex-meta">' +
              '<span class="ex-score" style="color:' + scoreColor + '">' + score + '</span>' +
              (ilvl ? '<span class="ex-ilvl">' + ilvl + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<dl class="mini-ranks">' +
          '<div><dt>FR</dt><dd>' + escapeHtml(d.rankFr || '…') + '</dd></div>' +
          '<div><dt>ALL SPECS</dt><dd>' + escapeHtml(d.rankAllSpecs || '…') + '</dd></div>' +
        '</dl>' +
        switcherHtml() +
      '</div>';
  }

  function renderActive() {
    var key = players[activeIndex];
    var data = key && cache[key];
    if (!data || !data.ok) {
      renderBrandOnly();
      return;
    }
    renderPlayer(data);
  }

  function fetchPlayer(player) {
    return fetch(API + '?player=' + encodeURIComponent(player))
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data && data.ok) cache[player] = data;
        else cache[player] = null;
        return cache[player];
      })
      .catch(function () {
        cache[player] = null;
        return null;
      });
  }

  function load() {
    players = configuredPlayers();
    activeIndex = 0;
    cache = {};
    if (!players.length) {
      renderBrandOnly();
      return;
    }
    Promise.all(players.map(fetchPlayer)).then(function () {
      players = players.filter(function (key) {
        return cache[key] && cache[key].ok;
      });
      if (!players.length) {
        renderBrandOnly();
        return;
      }
      activeIndex = 0;
      renderActive();
    });
  }

  document.getElementById('app').addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.ex-switch') : null;
    if (!btn) return;
    e.preventDefault();
    var idx = Number(btn.getAttribute('data-idx'));
    if (!isFinite(idx) || idx < 0 || idx >= players.length || idx === activeIndex) return;
    if (!cache[players[idx]] || !cache[players[idx]].ok) return;
    activeIndex = idx;
    renderActive();
  });

  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    load();
  }

  if (window.Twitch && Twitch.ext) {
    Twitch.ext.onAuthorized(function () { boot(); });
    if (Twitch.ext.configuration && Twitch.ext.configuration.onChanged) {
      Twitch.ext.configuration.onChanged(load);
    }
    // Direct preview / Local Test: helper may exist without ever authorizing.
    setTimeout(boot, 300);
  } else {
    boot();
  }
})();

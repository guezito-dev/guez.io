(function () {
  var SITE = 'https://guez.io';
  var API = SITE + '/api/rank';
  var SUGGEST = SITE + '/api/player-suggest';
  var MAX_PLAYERS = 3;

  var listEl = document.getElementById('players-list');
  var addBtn = document.getElementById('add-player');
  var statusEl = document.getElementById('status');
  var preview = document.getElementById('preview');
  var saveBtn = document.getElementById('save');

  var rows = [];
  var activeInput = null;
  var suggestTimer = null;
  var suggestReq = 0;
  var activeIdx = -1;
  var items = [];
  var suggestListEl = null;

  function setStatus(text, kind) {
    statusEl.textContent = text || '';
    statusEl.className = 'status' + (kind ? ' is-' + kind : '');
  }

  function uniquePlayers(list) {
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var p = String(list[i] || '').trim();
      if (!p) continue;
      var key = p.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      out.push(p);
      if (out.length >= MAX_PLAYERS) break;
    }
    return out;
  }

  function readSaved() {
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

  function ensureSuggestList() {
    if (suggestListEl) return suggestListEl;
    suggestListEl = document.createElement('ul');
    suggestListEl.id = 'player-suggest';
    suggestListEl.className = 'cfg-suggest__list';
    suggestListEl.setAttribute('role', 'listbox');
    suggestListEl.hidden = true;
    document.body.appendChild(suggestListEl);
    suggestListEl.addEventListener('mousedown', function (e) {
      var li = e.target && e.target.closest ? e.target.closest('[data-index]') : null;
      if (!li) return;
      e.preventDefault();
      pickSuggest(Number(li.dataset.index));
    });
    return suggestListEl;
  }

  function hideSuggest() {
    items = [];
    activeIdx = -1;
    var el = ensureSuggestList();
    el.innerHTML = '';
    el.hidden = true;
    if (activeInput) activeInput.setAttribute('aria-expanded', 'false');
  }

  function positionSuggest() {
    var el = ensureSuggestList();
    if (!activeInput || el.hidden) return;
    var wrap = activeInput.closest('.cfg-suggest');
    var rect = (wrap || activeInput).getBoundingClientRect();
    el.style.position = 'fixed';
    el.style.left = rect.left + 'px';
    el.style.width = rect.width + 'px';
    el.style.top = (rect.bottom + 4) + 'px';
    el.style.right = 'auto';
  }

  function renderSuggest(suggestions) {
    items = suggestions || [];
    activeIdx = items.length ? 0 : -1;
    var el = ensureSuggestList();
    el.innerHTML = '';
    if (!items.length || !activeInput) {
      hideSuggest();
      return;
    }
    for (var i = 0; i < items.length; i++) {
      var li = document.createElement('li');
      li.className = 'cfg-suggest__item' + (i === activeIdx ? ' is-active' : '');
      li.setAttribute('role', 'option');
      li.id = 'player-opt-' + i;
      li.dataset.index = String(i);
      li.textContent = items[i].label || items[i].value;
      el.appendChild(li);
    }
    el.hidden = false;
    activeInput.setAttribute('aria-expanded', 'true');
    positionSuggest();
  }

  function setActive(idx) {
    if (!items.length) return;
    activeIdx = (idx + items.length) % items.length;
    var kids = ensureSuggestList().children;
    for (var i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('is-active', i === activeIdx);
    }
  }

  function pickSuggest(idx) {
    if (!activeInput || idx < 0 || idx >= items.length) return;
    activeInput.value = items[idx].value;
    hideSuggest();
    previewPlayers(collectPlayers());
  }

  function fetchSuggest(q) {
    var reqId = ++suggestReq;
    fetch(SUGGEST + '?q=' + encodeURIComponent(q))
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (reqId !== suggestReq) return;
        if (!data || !data.ok) {
          hideSuggest();
          return;
        }
        renderSuggest(data.suggestions || []);
      })
      .catch(function () {
        if (reqId !== suggestReq) return;
        hideSuggest();
      });
  }

  function scheduleSuggest(input) {
    activeInput = input;
    var q = String(input.value || '').trim();
    if (suggestTimer) clearTimeout(suggestTimer);
    if (q.length < 2) {
      hideSuggest();
      return;
    }
    suggestTimer = setTimeout(function () {
      fetchSuggest(q);
    }, 180);
  }

  function collectPlayers() {
    return uniquePlayers(rows.map(function (row) {
      return row.input.value;
    }));
  }

  function updateAddButton() {
    addBtn.disabled = rows.length >= MAX_PLAYERS;
    addBtn.style.display = rows.length >= MAX_PLAYERS ? 'none' : '';
  }

  function removeRow(row) {
    if (rows.length <= 1) {
      row.input.value = '';
      hideSuggest();
      previewPlayers([]);
      return;
    }
    var idx = rows.indexOf(row);
    if (idx >= 0) rows.splice(idx, 1);
    if (row.el.parentNode) row.el.parentNode.removeChild(row.el);
    updateAddButton();
    hideSuggest();
    previewPlayers(collectPlayers());
  }

  function bindRow(row) {
    var input = row.input;
    input.addEventListener('input', function () { scheduleSuggest(input); });
    input.addEventListener('focus', function () { scheduleSuggest(input); });
    input.addEventListener('blur', function () {
      setTimeout(function () {
        if (activeInput === input) hideSuggest();
      }, 150);
    });
    input.addEventListener('keydown', function (e) {
      var el = ensureSuggestList();
      if (e.key === 'Enter') {
        if (!el.hidden && activeIdx >= 0) {
          e.preventDefault();
          pickSuggest(activeIdx);
          return;
        }
        save();
        return;
      }
      if (el.hidden || !items.length || activeInput !== input) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive(activeIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(activeIdx - 1);
      } else if (e.key === 'Escape') {
        hideSuggest();
      }
    });
    row.removeBtn.addEventListener('click', function () {
      removeRow(row);
    });
  }

  function addRow(value) {
    if (rows.length >= MAX_PLAYERS) return null;
    var el = document.createElement('div');
    el.className = 'cfg-player-row';
    var n = rows.length + 1;
    el.innerHTML =
      '<label class="cfg-player-label">' + (n === 1 ? 'Perso principal' : 'Reroll ' + (n - 1)) + '</label>' +
      '<div class="cfg-player-controls">' +
        '<div class="cfg-suggest">' +
          '<input type="text" autocomplete="off" spellcheck="false" placeholder="Exemple : Dkavc-Hyjal" aria-autocomplete="list" aria-controls="player-suggest" aria-expanded="false" role="combobox">' +
        '</div>' +
        '<button type="button" class="cfg-remove" title="Retirer">×</button>' +
      '</div>';
    listEl.appendChild(el);
    var input = el.querySelector('input');
    var removeBtn = el.querySelector('.cfg-remove');
    input.value = value || '';
    var row = { el: el, input: input, removeBtn: removeBtn };
    rows.push(row);
    bindRow(row);
    relabelRows();
    updateAddButton();
    return row;
  }

  function relabelRows() {
    for (var i = 0; i < rows.length; i++) {
      var label = rows[i].el.querySelector('.cfg-player-label');
      if (!label) continue;
      label.textContent = i === 0 ? 'Perso principal' : 'Reroll ' + i;
    }
  }

  function resetRows(values) {
    listEl.innerHTML = '';
    rows = [];
    var list = values && values.length ? values : [''];
    for (var i = 0; i < list.length && i < MAX_PLAYERS; i++) {
      addRow(list[i]);
    }
    if (!rows.length) addRow('');
    updateAddButton();
  }

  function previewPlayers(playerList) {
    preview.innerHTML = '';
    var list = uniquePlayers(playerList || []);
    if (!list.length) return;
    var iframe = document.createElement('iframe');
    iframe.title = 'Aperçu';
    iframe.width = 318;
    iframe.height = 300;
    iframe.style.border = '1px solid #3f3f46';
    iframe.src = 'panel.html?players=' + encodeURIComponent(list.join(','));
    preview.appendChild(iframe);
  }

  function validateAll(list) {
    return Promise.all(list.map(function (player) {
      return fetch(API + '?player=' + encodeURIComponent(player))
        .then(function (res) { return res.json(); })
        .then(function (data) {
          return { player: player, data: data };
        });
    }));
  }

  function save() {
    hideSuggest();
    var list = collectPlayers();
    if (!list.length) {
      setStatus('Ajoute au moins un perso au format Nom-Serveur.', 'err');
      return;
    }
    for (var i = 0; i < list.length; i++) {
      if (list[i].indexOf('-') < 1) {
        setStatus('Utilise le format Nom-Serveur (exemple : Dkavc-Hyjal).', 'err');
        return;
      }
    }
    saveBtn.disabled = true;
    setStatus('Vérification…');
    validateAll(list)
      .then(function (results) {
        var bad = results.filter(function (r) { return !r.data || !r.data.ok; });
        if (bad.length) {
          saveBtn.disabled = false;
          setStatus('Introuvable : ' + bad.map(function (b) { return b.player; }).join(', '), 'err');
          return;
        }
        var payload = JSON.stringify({
          players: list,
          player: list[0]
        });
        if (window.Twitch && Twitch.ext && Twitch.ext.configuration && Twitch.ext.configuration.set) {
          Twitch.ext.configuration.set('broadcaster', '1', payload);
        }
        saveBtn.disabled = false;
        var names = results.map(function (r) { return r.data.name; }).join(', ');
        setStatus('Enregistré. Viewers : ' + names + '.', 'ok');
        previewPlayers(list);
      })
      .catch(function () {
        saveBtn.disabled = false;
        setStatus('Impossible de joindre guez.io pour l’instant.', 'err');
      });
  }

  addBtn.addEventListener('click', function () {
    if (rows.length >= MAX_PLAYERS) return;
    addRow('');
    rows[rows.length - 1].input.focus();
  });
  saveBtn.addEventListener('click', save);
  window.addEventListener('resize', positionSuggest);
  window.addEventListener('scroll', positionSuggest, true);

  function boot() {
    var saved = readSaved();
    resetRows(saved.length ? saved : ['']);
    if (saved.length) previewPlayers(saved);
  }

  if (window.Twitch && Twitch.ext) {
    Twitch.ext.onAuthorized(boot);
  } else {
    boot();
  }
})();

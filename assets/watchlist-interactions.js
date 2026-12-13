(function () {
  var GUEZ_SEASON_ID = (document.currentScript && document.currentScript.getAttribute('data-season')) || 'season-mn-2';
  var PROFILE_SETUP_KEY = 'guez-profile-setup-dismissed';
  var profileSetupBanner = document.getElementById('profile-setup-banner');
  var profileSetupDismiss = document.getElementById('profile-setup-dismiss');
  var justAddedFirstChar = /[?&]first=keys/.test(location.search);
  if (profileSetupBanner && localStorage.getItem(PROFILE_SETUP_KEY) === '1') {
    profileSetupBanner.classList.add('hidden');
  } else if (profileSetupBanner && justAddedFirstChar) {
    setTimeout(function () {
  var GUEZ_SEASON_ID = (document.currentScript && document.currentScript.getAttribute('data-season')) || 'season-mn-2';
      profileSetupBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 450);
  }
  if (profileSetupDismiss) {
    profileSetupDismiss.addEventListener('click', function () {
      localStorage.setItem(PROFILE_SETUP_KEY, '1');
      if (profileSetupBanner) profileSetupBanner.classList.add('hidden');
      window.profileSetupCta?.stopIdle?.();
    });
  }

  if (location.search && /[?&](first|pending|added|error|errorKey|errorVars|ready)=/.test(location.search)) {
    var params = new URLSearchParams(location.search);
    var group = params.get('group');
    var cleanUrl = location.pathname + (group ? '?group=' + encodeURIComponent(group) : '') + location.hash;
    history.replaceState(null, '', cleanUrl);
  }

  function focusAddForm() {
    var el = document.getElementById('add-character');
    if (!el) return;
    var toggle = document.getElementById('wl-roster-toggle');
    if (toggle) toggle.checked = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(function () {
  var GUEZ_SEASON_ID = (document.currentScript && document.currentScript.getAttribute('data-season')) || 'season-mn-2';
      var input = el.querySelector('input[name="name"]');
      if (input && !input.disabled) input.focus();
    }, 350);
  }
  document.querySelectorAll('.watchlist-add-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      focusAddForm();
      history.replaceState(null, '', '#add-character');
    });
  });
  if (location.hash === '#add-character') focusAddForm();

  var addForm = document.getElementById('watchlist-add-form');
  if (addForm) {
    addForm.addEventListener('submit', function () {
      var nameInput = addForm.querySelector('input[name="name"]');
      var realmInput = addForm.querySelector('input[name="realm"]');
      var name = (nameInput && nameInput.value || '').trim();
      var realm = (realmInput && realmInput.value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!name || !realm) return;

      var overlay = document.getElementById('watchlist-add-loading');
      var nameEl = document.getElementById('watchlist-loading-name');
      var realmEl = document.getElementById('watchlist-loading-realm');
      var avatarEl = document.getElementById('watchlist-loading-avatar');
      var logEl = document.getElementById('watchlist-loading-log');
      if (!overlay || !nameEl || !realmEl || !avatarEl || !logEl) return;

      function escHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }

      nameEl.textContent = name;
      realmEl.textContent = realm;
      var avatarUrl = '/player-avatar/' + encodeURIComponent(realm) + '/' + encodeURIComponent(name);
      avatarEl.innerHTML = '<div class="player-loading-avatar-wrap"><div class="player-loading-avatar-shimmer" aria-hidden="true"></div><img src="' + avatarUrl + '" alt="" class="player-loading-avatar-img" loading="eager" decoding="async" onerror="this.remove()"></div>';
      var n = escHtml(name);
      var r = escHtml(realm);
      var cmd = escHtml(name.toLowerCase());
      logEl.innerHTML =
        '<div class="player-loading-script-log" aria-live="polite">' +
          '<p class="player-loading-script-line player-loading-script-line--d1"><span class="player-loading-script-prompt">$</span> <span class="player-loading-script-cmd player-loading-script-cmd--full">fetch rio --char=' + cmd + ' --realm=' + r + '</span><span class="player-loading-script-cmd player-loading-script-cmd--short">fetch rio profile…</span></p>' +
          '<p class="player-loading-script-line player-loading-script-line--d2"><span class="player-loading-script-ok">✓</span> profile <span class="player-loading-script-dim">' + escHtml(GUEZ_SEASON_ID) + '</span> · ' + n + '</p>' +
          '<p class="player-loading-script-line player-loading-script-line--d3"><span class="player-loading-script-dim">→</span> adding to your watchlist…</p>' +
          '<p class="player-loading-script-line player-loading-script-line--d4"><span class="player-loading-script-dim">→</span> fetching recent keys…<span class="player-loading-script-cursor"></span></p>' +
        '</div>';

      document.documentElement.classList.add('player-is-loading');
      overlay.removeAttribute('hidden');
    });
  }

  var selectedPlayerKeys = new Set();
  var filterButtons = document.querySelectorAll('.watchlist-char-filter');
  var recentRows = document.querySelectorAll('.recent-keys-row');

  function refreshRecentKeysFilter() {
    var showAll = selectedPlayerKeys.size === 0;
    filterButtons.forEach(function (btn) {
      var btnKey = btn.dataset.playerKey || '';
      if (!btnKey) {
        btn.classList.toggle('watchlist-char-filter-active', showAll);
        return;
      }
      btn.classList.toggle('watchlist-char-filter-active', selectedPlayerKeys.has(btnKey));
    });
    recentRows.forEach(function (row) {
      if (showAll) {
        row.classList.remove('hidden');
      } else {
        row.classList.toggle('hidden', !selectedPlayerKeys.has(row.dataset.playerKey));
      }
    });
  }

  filterButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var btnKey = btn.dataset.playerKey || '';
      if (!btnKey) {
        selectedPlayerKeys.clear();
      } else if (selectedPlayerKeys.has(btnKey)) {
        selectedPlayerKeys.delete(btnKey);
      } else {
        selectedPlayerKeys.add(btnKey);
      }
      refreshRecentKeysFilter();
    });
  });
})();
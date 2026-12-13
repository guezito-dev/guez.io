(function () {
  const PM_POLL_MS = 15000;
  const PM_POLL_VAULT_MS = 4000;
  // Per-user archive unlock is verified server-side (personal code, not a global keyword).
  let archiveUnlockInFlight = null;
  // After a successful bcrypt verify, re-typing the same pin unlocks without a network round-trip.
  let cachedArchivePin = null;
  // Prevent inbox polling from clearing a stealth badge that SW just set.
  let stickyAppBadgeMin = 0;
  let stickyAppBadgeUntil = 0;

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mountRoot() {
    return document.getElementById('private-message-notifications-mount');
  }

  function isMobilePanel() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  function getPmEls() {
    return {
      btn: document.getElementById('pm-notifications-btn'),
      panel: document.getElementById('pm-notifications-panel'),
      list: document.getElementById('pm-notifications-list'),
      search: document.getElementById('pm-notifications-search'),
      backBtn: document.getElementById('pm-notifications-back'),
      title: document.querySelector('#pm-notifications-panel .pm-notifications__title'),
      wrap: document.querySelector('#private-message-notifications-mount .pm-notifications')
    };
  }

  function ensureMobileBackdrop() {
    let backdrop = document.getElementById('pm-notifications-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('button');
      backdrop.type = 'button';
      backdrop.id = 'pm-notifications-backdrop';
      backdrop.className = 'pm-notifications__backdrop';
      backdrop.hidden = true;
      backdrop.setAttribute('aria-label', 'Close messages');
      document.body.appendChild(backdrop);
    }
    return backdrop;
  }

  function positionMobilePanel(panel) {
    if (!panel) return;
    // Full-screen sheet — clear any previous dropdown positioning.
    panel.style.top = '0';
    panel.style.left = '0';
    panel.style.right = '0';
    panel.style.bottom = '0';
    panel.style.transform = 'none';
    panel.style.width = '100%';
    panel.style.maxWidth = 'none';
    panel.style.height = '100dvh';
    panel.style.maxHeight = '100dvh';
  }

  function resetMobilePanelStyles(panel) {
    if (!panel) return;
    panel.classList.remove('pm-notifications__panel--mobile');
    panel.style.top = '';
    panel.style.right = '';
    panel.style.left = '';
    panel.style.bottom = '';
    panel.style.transform = '';
    panel.style.width = '';
    panel.style.maxWidth = '';
    panel.style.height = '';
    panel.style.maxHeight = '';
  }

  function clearArchivePinCache() {
    cachedArchivePin = null;
    archiveUnlockInFlight = null;
  }

  function lockArchiveModeQuiet(root) {
    // Always drop the session pin cache so a later open requires re-entry.
    clearArchivePinCache();
    if (!root) return;
    const wasVault = Boolean(root._pmArchiveMode);
    root._pmArchiveMode = false;
    root._pmInboxSignature = null;
    if (root._pmArchiveUnlockTimer) {
      try { clearTimeout(root._pmArchiveUnlockTimer); } catch (_) {}
      root._pmArchiveUnlockTimer = null;
    }
    const { search } = getPmEls();
    if (search) {
      search.value = '';
      root._pmSearchQuery = '';
    }
    updateArchiveModeUi(root);
    adjustPmPollingInterval();
    // Refresh main inbox without keeping secret list in memory UI.
    if (wasVault) syncInbox(true);
  }

  /**
   * Force-lock secret vault (used when closing a private conversation).
   * Clears pin cache, vault mode, hides the inbox panel (desktop can leave it
   * open behind the chat), and does not reopen the secret list.
   */
  function lockVault() {
    const root = mountRoot();
    lockArchiveModeQuiet(root);
    // Always hide the panel so a secret list cannot stay visible on desktop
    // after closing a private chat with the X.
    closePmPanel({ preserveVault: true });
  }

  /**
   * @param {{ preserveVault?: boolean }} [opts]
   * preserveVault: close the panel UI but keep secret vault unlocked (e.g. opening a chat).
   */
  function closePmPanel(opts) {
    opts = opts || {};
    const root = mountRoot();
    const { btn, panel, wrap } = getPmEls();
    const backdrop = document.getElementById('pm-notifications-backdrop');
    if (!panel) return;

    // Leaving the panel re-locks the secret vault unless we open a thread from it.
    if (!opts.preserveVault && root && root._pmArchiveMode) {
      lockArchiveModeQuiet(root);
    }

    panel.hidden = true;
    panel.removeAttribute('data-open');
    resetMobilePanelStyles(panel);

    if (wrap && panel.parentElement === document.body) {
      wrap.appendChild(panel);
    }

    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      btn.classList.remove('pm-notifications__btn--open');
    }
    if (backdrop) backdrop.hidden = true;
    document.documentElement.classList.remove('pm-notifications-open');
  }

  function openPmPanel() {
    window.GuezActivityNotifications?.closePanel?.();

    const { btn, panel, wrap, search } = getPmEls();
    const backdrop = ensureMobileBackdrop();
    if (!panel || !btn) return;
    ensureInboxCloseButton();

    if (isMobilePanel()) {
      document.body.appendChild(panel);
      panel.classList.add('pm-notifications__panel--mobile');
      positionMobilePanel(panel);
      backdrop.hidden = false;
      btn.classList.add('pm-notifications__btn--open');
      document.documentElement.classList.add('pm-notifications-open');
    } else {
      if (wrap && panel.parentElement !== wrap) {
        wrap.appendChild(panel);
      }
      resetMobilePanelStyles(panel);
      backdrop.hidden = true;
      btn.classList.remove('pm-notifications__btn--open');
      document.documentElement.classList.remove('pm-notifications-open');
    }

    panel.hidden = false;
    panel.setAttribute('data-open', '1');
    btn.setAttribute('aria-expanded', 'true');
    updateSearchPinMask(mountRoot());
    // Never autofocus search on mobile (keyboard + zoom). Desktop only.
    if (search && !isMobilePanel()) {
      window.setTimeout(function () {
        try { search.focus({ preventScroll: true }); } catch (_) {
          try { search.focus(); } catch (__) { /* ignore */ }
        }
      }, 0);
    }
  }

  function togglePmPanel() {
    const { panel } = getPmEls();
    if (!panel) return;
    if (panel.hidden || !panel.hasAttribute('data-open')) {
      openPmPanel();
      syncInbox(false);
    } else {
      closePmPanel();
    }
  }

  function inboxMessagePreview(item) {
    const body = item.message || '';
    if (!item.mine) return body;
    const prefix = (window.guezI18n && window.guezI18n.t)
      ? window.guezI18n.t('pm.inbox.youPrefix')
      : 'You: ';
    return prefix + body;
  }

  function conversationByUserId(root, userId) {
    const conversations = root._pmPreviewItems || [];
    return conversations.find((item) => Number(item.otherUserId) === Number(userId)) || null;
  }

  function openConversation(item) {
    // Keep the secret vault unlocked only while the chat is open, so new secret
    // messages still poll. Closing the chat re-locks (see private-messages closeModal).
    const root = mountRoot();
    // Mark as vault/private if we are in archive mode OR the row itself is archived
    // (desktop can race panel state; item.archived is the reliable server flag).
    const fromVault = Boolean((root && root._pmArchiveMode) || (item && item.archived));
    // Hide the list panel while chatting, but do not lock yet (preserveVault).
    closePmPanel({ preserveVault: fromVault });
    const userId = Number(item.otherUserId);
    if (!Number.isFinite(userId) || userId <= 0) return;
    const label = item.label || '';
    const labelColor = item.labelColor || '';
    if (typeof window.guezPmOpen === 'function') {
      window.guezPmOpen(userId, label, labelColor, { fromVault: fromVault });
      return;
    }
    window.setTimeout(function () {
      if (typeof window.guezPmOpen === 'function') {
        window.guezPmOpen(userId, label, labelColor, { fromVault: fromVault });
      }
    }, 120);
  }

  function inboxSignature(inbox) {
    const count = Number(inbox?.count) || 0;
    const archived = inbox?.archived ? 1 : 0;
    const conversations = inbox?.conversations || [];
    const parts = conversations.map((item) => [
      item.otherUserId,
      item.unreadCount || 0,
      item.message || '',
      item.mine ? 1 : 0,
      item.label || '',
      item.username || ''
    ].join('|'));
    return String(count) + ':' + archived + ':' + parts.join(';');
  }

  function filterConversations(conversations, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return conversations.slice();
    return conversations.filter((item) => {
      const label = String(item.label || '').toLowerCase();
      const username = String(item.username || '').toLowerCase();
      const message = String(item.message || '').toLowerCase();
      return label.includes(q) || username.includes(q) || message.includes(q);
    });
  }

  function renderConversationList(list, conversations) {
    if (!list) return;
    if (!conversations.length) {
      list.classList.add('pm-notifications__list--empty');
      const emptyKey = list.closest('[data-pm-archive-mode="1"]')
        ? 'pm.inbox.archiveEmpty'
        : 'pm.inbox.empty';
      const emptyFallback = emptyKey === 'pm.inbox.archiveEmpty'
        ? 'No archived conversations.'
        : 'No conversations yet.';
      const emptyText = (window.guezI18n && window.guezI18n.t)
        ? window.guezI18n.t(emptyKey)
        : emptyFallback;
      list.innerHTML = `<p class="pm-notifications__empty" data-i18n="${emptyKey}">${escapeHtml(emptyText)}</p>`;
      return;
    }

    list.classList.remove('pm-notifications__list--empty');
    list.innerHTML = conversations.map((item) => {
      const label = item.label || 'Player';
      const color = item.labelColor ? ` style="color:${escapeHtml(item.labelColor)}"` : '';
      const unread = Number(item.unreadCount) > 0;
      const unreadClass = unread ? ' pm-notifications__item--unread' : '';
      const unreadDot = unread ? '<span class="pm-notifications__item-unread" aria-hidden="true"></span>' : '';
      return `<button type="button" class="pm-notifications__item${unreadClass}" data-pm-other-user-id="${escapeHtml(String(item.otherUserId || ''))}">
        <span class="pm-notifications__item-head">
          ${unreadDot}
          <span class="pm-notifications__item-title pm-notifications__item-title--name"${color}>${escapeHtml(label)}</span>
        </span>
        <span class="pm-notifications__item-message">${escapeHtml(inboxMessagePreview(item))}</span>
      </button>`;
    }).join('');
  }

  function isStandalonePwa() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) return true;
      if (typeof navigator !== 'undefined' && navigator.standalone) return true;
    } catch (_) {}
    return false;
  }

  function updateDocumentTitleBadge(n) {
    try {
      const base = document.title.replace(/^\(\d+\+?\)\s*/, '').replace(/^•\s*/, '');
      if (n > 0) {
        const label = n > 99 ? '99+' : String(n);
        document.title = '(' + label + ') ' + base;
      } else if (/^\(\d+\+?\)\s/.test(document.title) || document.title.indexOf('• ') === 0) {
        document.title = base;
      }
    } catch (_) {}
  }

  function updateAppIconBadge(count, opts) {
    opts = opts || {};
    let n = Math.max(0, Math.floor(Number(count) || 0));
    if (n > 99) n = 99;
    const now = Date.now();
    // clearSticky first so force clear is not re-raised by sticky min.
    if (opts.clearSticky) {
      stickyAppBadgeMin = 0;
      stickyAppBadgeUntil = 0;
      const root = mountRoot();
      if (root) root._pmPreserveMinBadge = 0;
    }
    if (!opts.force && stickyAppBadgeUntil > now) {
      n = Math.max(n, stickyAppBadgeMin);
    }
    if (opts.stickyMin != null) {
      stickyAppBadgeMin = Math.max(0, Math.floor(Number(opts.stickyMin) || 0));
      stickyAppBadgeUntil = now + (Number(opts.stickyMs) || 5 * 60 * 1000);
      n = Math.max(n, stickyAppBadgeMin);
    }
    // Always prefer a numeric badge (Discord-like "1"), never an empty flag.
    try {
      if (typeof navigator.setAppBadge === 'function') {
        if (n > 0) {
          navigator.setAppBadge(n).catch(function () {});
          // Re-assert shortly after — helps Chrome Windows taskbar paint.
          setTimeout(function () {
            try { navigator.setAppBadge(n); } catch (_) {}
          }, 300);
        } else if (typeof navigator.clearAppBadge === 'function') {
          navigator.clearAppBadge().catch(function () {});
          // Windows/Chrome sometimes ignores a single clear — re-assert 0.
          setTimeout(function () {
            try { navigator.clearAppBadge(); } catch (_) {}
          }, 300);
        }
      }
      if (navigator.serviceWorker) {
        navigator.serviceWorker.ready.then(function (reg) {
          if (!reg) return;
          if (n > 0 && typeof reg.setAppBadge === 'function') {
            reg.setAppBadge(n).catch(function () {});
            setTimeout(function () {
              try { reg.setAppBadge(n); } catch (_) {}
            }, 300);
          } else if (n <= 0 && typeof reg.clearAppBadge === 'function') {
            reg.clearAppBadge().catch(function () {});
            setTimeout(function () {
              try { reg.clearAppBadge(); } catch (_) {}
            }, 300);
          }
          try {
            if (reg.active) reg.active.postMessage({ type: 'guez:set-badge', count: n });
          } catch (_) {}
        }).catch(function () {});
      }
      // Title fallback (visible in taskbar hover / alt-tab for installed PWA).
      if (isStandalonePwa()) updateDocumentTitleBadge(n);
    } catch (_) { /* Badging API not available */ }
  }

  /** Clear taskbar / PWA badge and sticky secret min (user marked everything read). */
  function clearAppIconBadgeFully() {
    stickyAppBadgeMin = 0;
    stickyAppBadgeUntil = 0;
    const root = mountRoot();
    if (root) root._pmPreserveMinBadge = 0;
    updateAppIconBadge(0, { clearSticky: true, force: true });
    // Extra passes: Chrome desktop taskbar can ignore the first clearAppBadge.
    [120, 400, 900].forEach(function (ms) {
      setTimeout(function () {
        updateAppIconBadge(0, { clearSticky: true, force: true });
      }, ms);
    });
  }

  async function markAllPrivateMessagesRead() {
    try {
      const res = await fetch('/api/messages/mark-all-read', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ _csrf: csrfToken() })
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || 'mark-all-read failed');
      clearAppIconBadgeFully();
      // Refresh envelope badge + lists from server (should be 0 unread).
      try { await syncInbox(true); } catch (_) {}
      // Ensure sticky did not re-apply after sync.
      clearAppIconBadgeFully();
      return data;
    } catch (err) {
      // Still clear the visual badge so Mark all read always drops the taskbar overlay.
      clearAppIconBadgeFully();
      throw err;
    }
  }

  function updatePmBadge(btn, count, appBadgeCount) {
    if (!btn) return;
    const hasUnread = count > 0;
    btn.classList.toggle('pm-notifications__btn--active', hasUnread);
    const iconBadge = appBadgeCount != null ? appBadgeCount : count;
    updateAppIconBadge(iconBadge);
    let badge = btn.querySelector('.pm-notifications__badge');
    if (!hasUnread) {
      badge?.remove();
      return;
    }
    const label = count > 9 ? '9+' : String(count);
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'pm-notifications__badge';
      badge.setAttribute('aria-hidden', 'true');
      btn.appendChild(badge);
    }
    badge.textContent = label;
  }

  function updateSearchPinMask(root) {
    const { search } = getPmEls();
    if (!search) return;
    const archiveMode = Boolean(root && root._pmArchiveMode);
    // Mask typed characters while the secret vault is locked so the personal
    // unlock code is never visible on screen (password-style discs).
    if (archiveMode) {
      search.setAttribute('type', 'search');
      search.removeAttribute('data-pm-pin-mask');
      search.setAttribute('autocomplete', 'off');
      search.setAttribute('autocapitalize', 'off');
      search.setAttribute('autocorrect', 'off');
      search.setAttribute('spellcheck', 'false');
    } else {
      // Keep type=search for mobile keyboards but mask glyphs via CSS + password attrs.
      search.setAttribute('type', 'search');
      search.setAttribute('data-pm-pin-mask', '1');
      search.setAttribute('autocomplete', 'off');
      search.setAttribute('autocapitalize', 'off');
      search.setAttribute('autocorrect', 'off');
      search.setAttribute('spellcheck', 'false');
      // Extra hardening where text-security is unsupported (Firefox): type password when focused with content
      search.setAttribute('inputmode', 'text');
    }
  }

  function updateArchiveModeUi(root) {
    const { panel, backBtn, title, search } = getPmEls();
    if (!panel) return;
    const archiveMode = Boolean(root && root._pmArchiveMode);
    panel.setAttribute('data-pm-archive-mode', archiveMode ? '1' : '0');
    if (backBtn) backBtn.hidden = !archiveMode;
    if (title) {
      const key = archiveMode ? 'pm.inbox.archiveTitle' : 'pm.inbox.title';
      title.setAttribute('data-i18n', key);
      title.textContent = (window.guezI18n && window.guezI18n.t)
        ? window.guezI18n.t(key)
        : (archiveMode ? 'Messages' : 'Messages');
    }
    if (search) {
      search.placeholder = (window.guezI18n && window.guezI18n.t)
        ? window.guezI18n.t('pm.inbox.searchPlaceholder')
        : 'Search conversations…';
      search.setAttribute('data-i18n-placeholder', 'pm.inbox.searchPlaceholder');
    }
    updateSearchPinMask(root);
  }

  function applyVisibleList(root) {
    const { list, search } = getPmEls();
    const conversations = root._pmPreviewItems || [];
    const query = search ? search.value : (root._pmSearchQuery || '');
    const filtered = filterConversations(conversations, query);
    renderConversationList(list, filtered);
    if (window.guezI18n) window.guezI18n.apply(root);
  }

  function applyInbox(root, inbox, opts) {
    opts = opts || {};
    const count = Number(inbox?.count) || 0;
    let badgeCount = Number(inbox?.badgeCount);
    if (!Number.isFinite(badgeCount)) badgeCount = count;
    // Keep stealth push badge visible until real unread catches up / sticky expires.
    if (opts.preserveMinBadge) {
      badgeCount = Math.max(badgeCount, Number(opts.preserveMinBadge) || 0);
    }
    const conversations = inbox?.conversations || [];
    const { btn } = getPmEls();

    root._pmPreviewItems = conversations;
    root._pmInboxSignature = inboxSignature(inbox);
    root._pmLastBadgeCount = badgeCount;
    // Envelope badge = main inbox only; app icon badge = main + secret (+ sticky min).
    updatePmBadge(btn, count, badgeCount);
    if (opts.preserveMinBadge) {
      updateAppIconBadge(badgeCount, { stickyMin: opts.preserveMinBadge, stickyMs: 10 * 60 * 1000 });
    }
    updateArchiveModeUi(root);
    applyVisibleList(root);
  }

  function setArchiveMode(root, enabled, opts) {
    opts = opts || {};
    const next = Boolean(enabled);
    if (root._pmArchiveMode === next) {
      if (next && opts.inbox) applyInbox(root, opts.inbox);
      return;
    }
    root._pmArchiveMode = next;
    root._pmInboxSignature = null;
    const { search } = getPmEls();
    if (search) {
      // Always clear the search/pin field when entering or leaving the vault.
      search.value = '';
      root._pmSearchQuery = '';
      try {
        search.setAttribute('type', next ? 'search' : 'search');
      } catch (_) {}
    }
    // Opening the secret vault: allow badge to follow real unread after refresh.
    if (next) {
      root._pmPreserveMinBadge = 0;
      stickyAppBadgeMin = 0;
      stickyAppBadgeUntil = 0;
    }
    updateArchiveModeUi(root);
    adjustPmPollingInterval();
    // Prefer inbox payload already returned by pin verify (avoids a second request).
    if (next && opts.inbox && opts.inbox.conversations) {
      applyInbox(root, opts.inbox);
      return;
    }
    syncInbox(true);
  }

  function csrfToken() {
    return window.__GUEZ_AUTH__ && window.__GUEZ_AUTH__.csrfToken ? window.__GUEZ_AUTH__.csrfToken : '';
  }

  async function verifyArchivePin(pin) {
    const res = await fetch('/api/messages/archive-pin/verify', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ pin: pin, _csrf: csrfToken() })
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok, data, status: res.status };
  }

  function handleSearchInput(root, value) {
    root._pmSearchQuery = String(value || '');
    // While vault is locked, do not filter the main list with the masked pin
    // (avoids empty list flicker while typing the code).
    if (!root._pmArchiveMode) {
      const pinTry = String(value || '').trim();
      if (pinTry.length >= 4) {
        // Keep showing the main inbox while we attempt unlock.
        const { list } = getPmEls();
        if (list && root._pmPreviewItems) {
          renderConversationList(list, root._pmPreviewItems);
        }
      } else {
        applyVisibleList(root);
      }
    } else {
      applyVisibleList(root);
    }
    // Unlock as soon as the typed sequence matches the personal code (no Enter).
    scheduleArchiveUnlockAttempt(root);
  }

  function scheduleArchiveUnlockAttempt(root) {
    if (root._pmArchiveUnlockTimer) {
      clearTimeout(root._pmArchiveUnlockTimer);
      root._pmArchiveUnlockTimer = null;
    }
    // Short debounce so the vault opens almost as soon as the last character is typed.
    root._pmArchiveUnlockTimer = setTimeout(function () {
      root._pmArchiveUnlockTimer = null;
      tryUnlockArchiveFromSearch(root);
    }, 40);
  }

  function tryUnlockArchiveFromSearch(root) {
    const { search } = getPmEls();
    const pin = String(search && search.value || root._pmSearchQuery || '').trim();
    if (root._pmArchiveMode || pin.length < 4) return;
    // Instant unlock if this pin already succeeded in this page session.
    if (cachedArchivePin && pin === cachedArchivePin) {
      setArchiveMode(root, true);
      return;
    }
    if (archiveUnlockInFlight === pin) return;
    archiveUnlockInFlight = pin;
    verifyArchivePin(pin)
      .then((result) => {
        // Ignore stale responses if the user kept typing.
        const current = String(search && search.value || root._pmSearchQuery || '').trim();
        if (current !== pin) {
          if (archiveUnlockInFlight === pin) archiveUnlockInFlight = null;
          return;
        }
        archiveUnlockInFlight = null;
        if (result.ok) {
          cachedArchivePin = pin;
          const inbox = result.data && result.data.inbox ? result.data.inbox : null;
          setArchiveMode(root, true, { inbox: inbox });
        }
      })
      .catch(() => {
        if (archiveUnlockInFlight === pin) archiveUnlockInFlight = null;
      });
  }

  function ensureInboxCloseButton() {
    const panel = document.getElementById('pm-notifications-panel');
    if (!panel) return;
    const header = panel.querySelector('.pm-notifications__header');
    if (!header) return;
    if (header.querySelector('#pm-notifications-close, [data-pm-inbox-close]')) return;
    header.insertAdjacentHTML(
      'beforeend',
      '<button type="button" class="pm-notifications__close" id="pm-notifications-close" data-pm-inbox-close data-i18n-aria-label="pm.inbox.close" aria-label="Close">'
        + '<i class="fa-solid fa-xmark" aria-hidden="true"></i>'
        + '</button>'
    );
    if (window.guezI18n) window.guezI18n.apply(header);
  }

  function ensurePmShell(root) {
    if (root.querySelector('.pm-notifications')) {
      ensureInboxCloseButton();
      return;
    }

    root.innerHTML = `
      <div class="pm-notifications">
        <button type="button" class="pm-notifications__btn" id="pm-notifications-btn" data-i18n-aria-label="pm.inbox.aria" aria-label="Messages" aria-expanded="false" aria-haspopup="true">
          <i class="fa-regular fa-envelope text-base" aria-hidden="true"></i>
        </button>
        <div class="pm-notifications__panel" id="pm-notifications-panel" hidden data-pm-archive-mode="0">
          <div class="pm-notifications__header">
            <button type="button" class="pm-notifications__back" id="pm-notifications-back" hidden data-i18n-title="pm.inbox.back" data-i18n-aria-label="pm.inbox.back" title="Back" aria-label="Back">
              <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
            </button>
            <span class="pm-notifications__title" data-i18n="pm.inbox.title">Messages</span>
            <button type="button" class="pm-notifications__close" id="pm-notifications-close" data-i18n-aria-label="pm.inbox.close" aria-label="Close">
              <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
          <div class="pm-notifications__search-wrap">
            <label class="pm-notifications__search-label" for="pm-notifications-search">
              <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
              <span class="sr-only" data-i18n="pm.inbox.search">Search</span>
            </label>
            <input type="search" class="pm-notifications__search" id="pm-notifications-search" data-i18n-placeholder="pm.inbox.searchPlaceholder" placeholder="Search conversations…" autocomplete="off" enterkeyhint="search" spellcheck="false" autocapitalize="off" autocorrect="off" data-pm-pin-mask="1" inputmode="text">
          </div>
          <div class="pm-notifications__list" id="pm-notifications-list"></div>
        </div>
      </div>`;

    bindPmInteractions(root);
    if (window.guezI18n) window.guezI18n.apply(root);
  }

  function bindPmInteractions(root) {
    if (root._pmInteractionsBound) return;
    root._pmInteractionsBound = true;

    if (window.__pmNotifAbort) window.__pmNotifAbort.abort();
    window.__pmNotifAbort = new AbortController();
    const { signal } = window.__pmNotifAbort;

    const backdrop = ensureMobileBackdrop();
    let touchAt = 0;

    function onActivate(e) {
      e.preventDefault();
      e.stopPropagation();
      togglePmPanel();
    }

    backdrop.addEventListener('click', closePmPanel, { signal });

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('#pm-notifications-btn');
      if (btn) {
        if (Date.now() - touchAt < 500) return;
        onActivate(e);
        return;
      }

      const back = e.target.closest('#pm-notifications-back');
      if (back) {
        e.preventDefault();
        e.stopPropagation();
        setArchiveMode(root, false);
        return;
      }

      const closeInbox = e.target.closest('#pm-notifications-close, [data-pm-inbox-close]');
      if (closeInbox) {
        e.preventDefault();
        e.stopPropagation();
        closePmPanel();
        return;
      }

      const item = e.target.closest('[data-pm-other-user-id]');
      if (!item || !root.contains(item) && !document.getElementById('pm-notifications-panel')?.contains(item)) return;
      const userId = Number(item.getAttribute('data-pm-other-user-id'));
      const conversation = conversationByUserId(root, userId) || {
        otherUserId: userId,
        label: item.querySelector('.pm-notifications__item-title')?.textContent || 'Player',
        labelColor: ''
      };
      openConversation(conversation);
    }, { signal });

    // When panel is moved to body on mobile, clicks on list items may not hit root.
    document.addEventListener('click', (e) => {
      const panel = document.getElementById('pm-notifications-panel');
      if (!panel || panel.hidden) return;
      const back = e.target.closest('#pm-notifications-back');
      if (back && panel.contains(back)) {
        e.preventDefault();
        setArchiveMode(root, false);
        return;
      }
      const closeInbox = e.target.closest('#pm-notifications-close, [data-pm-inbox-close]');
      if (closeInbox && panel.contains(closeInbox)) {
        e.preventDefault();
        closePmPanel();
        return;
      }
      const item = e.target.closest('[data-pm-other-user-id]');
      if (!item || !panel.contains(item)) return;
      if (root.contains(item)) return; // already handled by root listener
      const userId = Number(item.getAttribute('data-pm-other-user-id'));
      const conversation = conversationByUserId(root, userId) || {
        otherUserId: userId,
        label: item.querySelector('.pm-notifications__item-title')?.textContent || 'Player',
        labelColor: ''
      };
      openConversation(conversation);
    }, { signal });

    document.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'pm-notifications-search') {
        handleSearchInput(root, e.target.value);
      }
    }, { signal });

    document.addEventListener('keydown', (e) => {
      if (!e.target || e.target.id !== 'pm-notifications-search') return;
      if (e.key === 'Enter') {
        e.preventDefault();
        tryUnlockArchiveFromSearch(root);
        return;
      }
      if (e.key === 'Escape') {
        if (root._pmArchiveMode) {
          e.preventDefault();
          setArchiveMode(root, false);
          return;
        }
        if (e.target.value) {
          e.target.value = '';
          handleSearchInput(root, '');
        }
      }
    }, { signal });

    root.addEventListener('touchend', (e) => {
      if (!e.target.closest('#pm-notifications-btn')) return;
      touchAt = Date.now();
      onActivate(e);
    }, { signal, passive: false });

    window.addEventListener('resize', () => {
      const { panel } = getPmEls();
      if (!panel || panel.hidden) return;
      if (isMobilePanel()) positionMobilePanel(panel);
      else closePmPanel();
    }, { signal });

    document.addEventListener('click', (e) => {
      const { panel, btn: liveBtn } = getPmEls();
      if (!panel || panel.hidden) return;
      if (liveBtn?.contains(e.target)) return;
      if (root.contains(e.target) || panel.contains(e.target)) return;
      // Outside click: close + auto-lock secret vault.
      closePmPanel();
    }, { signal });

    document.addEventListener('keydown', (e) => {
      const { panel } = getPmEls();
      if (e.key === 'Escape' && panel && !panel.hidden) {
        if (root._pmArchiveMode) {
          setArchiveMode(root, false);
          return;
        }
        closePmPanel();
      }
    }, { signal });

    // Leaving the page / app (tab switch, home screen) re-locks the secret vault.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && root._pmArchiveMode) {
        lockArchiveModeQuiet(root);
        closePmPanel();
      }
    }, { signal });

    window.addEventListener('pagehide', () => {
      if (root._pmArchiveMode) {
        root._pmArchiveMode = false;
        root._pmInboxSignature = null;
      }
    }, { signal });

    // Firefox fallback: swap to type=password while typing when vault is locked
    // so characters stay masked even without -webkit-text-security.
    document.addEventListener('focusin', (e) => {
      if (!e.target || e.target.id !== 'pm-notifications-search') return;
      if (root._pmArchiveMode) return;
      try {
        // type=password hides the value; keep inputmode text for alphanumeric codes.
        e.target.setAttribute('type', 'password');
      } catch (_) {}
    }, { signal });
    document.addEventListener('focusout', (e) => {
      if (!e.target || e.target.id !== 'pm-notifications-search') return;
      if (root._pmArchiveMode) {
        e.target.setAttribute('type', 'search');
        return;
      }
      // Restore search type when empty so placeholder + search UX stay familiar.
      if (!e.target.value) {
        try { e.target.setAttribute('type', 'search'); } catch (_) {}
      }
    }, { signal });
  }

  async function fetchInbox(archived) {
    const qs = archived ? '?archived=1' : '';
    const res = await fetch('/api/messages/inbox' + qs, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (res.status === 403) return { count: 0, conversations: [], archived: Boolean(archived) };
    if (!res.ok) return null;
    const data = await res.json();
    data.archived = Boolean(archived);
    return data;
  }

  let pmPollTimer = null;
  let pmSyncPromise = null;
  let pmPollMsCurrent = PM_POLL_MS;

  function adjustPmPollingInterval() {
    const root = mountRoot();
    const want = (root && root._pmArchiveMode) ? PM_POLL_VAULT_MS : PM_POLL_MS;
    if (want === pmPollMsCurrent && pmPollTimer) return;
    pmPollMsCurrent = want;
    if (pmPollTimer) {
      clearInterval(pmPollTimer);
      pmPollTimer = window.setInterval(function () {
        if (!mountRoot()) return;
        syncInbox(false);
      }, pmPollMsCurrent);
    }
  }

  async function syncInbox(forceRender) {
    const root = mountRoot();
    if (!root) return null;

    let inbox = { count: 0, conversations: [], archived: Boolean(root._pmArchiveMode) };
    try {
      const fetched = await fetchInbox(Boolean(root._pmArchiveMode));
      if (!fetched) return null;
      inbox = fetched;
    } catch {
      return null;
    }

    ensurePmShell(root);
    const signature = inboxSignature(inbox);
    const preserveMin = root._pmPreserveMinBadge || 0;
    if (forceRender || signature !== root._pmInboxSignature) {
      applyInbox(root, inbox, preserveMin ? { preserveMinBadge: preserveMin } : {});
    } else {
      if (preserveMin) updateAppIconBadge(Math.max(Number(inbox.badgeCount) || 0, preserveMin), { stickyMin: preserveMin });
      updateArchiveModeUi(root);
      applyVisibleList(root);
    }
    return inbox;
  }

  function ensureServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const swUrl = '/sw.js?v=20260728badge5';
    navigator.serviceWorker.register(swUrl, { scope: '/' }).then(function (reg) {
      try { reg.update(); } catch (_) {}
      // Activate waiting worker immediately.
      if (reg.waiting) {
        try { reg.waiting.postMessage({ type: 'guez:skip-waiting' }); } catch (_) {}
      }
      // Restore last badge hint from SW (helps after cold start).
      try {
        if (reg.active) reg.active.postMessage({ type: 'guez:get-badge-hint' });
      } catch (_) {}
    }).catch(function () {});
  }

  function startPmPolling() {
    ensureServiceWorker();

    if (pmPollTimer) return;

    const tick = () => {
      if (!mountRoot()) return;
      syncInbox(false);
    };

    const root = mountRoot();
    pmPollMsCurrent = (root && root._pmArchiveMode) ? PM_POLL_VAULT_MS : PM_POLL_MS;
    pmPollTimer = window.setInterval(tick, pmPollMsCurrent);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
    window.addEventListener('focus', tick);

    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event?.data?.type === 'guez:badge-hint') {
          const n = Number(event.data.count);
          if (Number.isFinite(n) && n > 0) updateAppIconBadge(n, { stickyMin: n, stickyMs: 10 * 60 * 1000 });
          return;
        }
        if (event?.data?.type === 'guez:pm-refresh') {
          const badgeCount = Number(event.data.badgeCount);
          const preserve = Number(event.data.preserveMinBadge) || (event.data.stealth ? 1 : 0) || 0;
          if (preserve > 0) {
            const root = mountRoot();
            if (root) root._pmPreserveMinBadge = preserve;
            updateAppIconBadge(Math.max(badgeCount || 0, preserve), { stickyMin: preserve, stickyMs: 10 * 60 * 1000 });
          } else if (Number.isFinite(badgeCount) && badgeCount >= 0) {
            updateAppIconBadge(badgeCount);
          }
          syncInbox(true);
        }
      });
    }
  }

  function ensurePmStarted(force) {
    const root = mountRoot();
    if (!root) return Promise.resolve();

    startPmPolling();

    if (!force && root.querySelector('.pm-notifications') && root._pmInboxSignature != null) {
      return pmSyncPromise || Promise.resolve();
    }

    pmSyncPromise = syncInbox(true).finally(() => {
      pmSyncPromise = null;
    });
    return pmSyncPromise;
  }

  function hasPendingAppBadge() {
    const now = Date.now();
    if (stickyAppBadgeMin > 0 && stickyAppBadgeUntil > now) return true;
    const root = mountRoot();
    if (root && Number(root._pmPreserveMinBadge) > 0) return true;
    if (root && Number(root._pmLastBadgeCount) > 0) return true;
    return false;
  }

  window.GuezPrivateMessageNotifications = {
    init: function () { return ensurePmStarted(false); },
    refresh: function () { return syncInbox(true); },
    closePanel: closePmPanel,
    lockVault: lockVault,
    /** True when sticky/taskbar badge may still be visible (even if bell is empty). */
    hasPendingBadge: hasPendingAppBadge,
    /** Clear desktop/PWA taskbar badge (sticky secret min included). */
    clearAppBadge: clearAppIconBadgeFully,
    /** Mark all PM read on server + clear taskbar badge. */
    markAllRead: markAllPrivateMessagesRead,
    isVaultOpen: function () {
      const root = mountRoot();
      return Boolean(root && root._pmArchiveMode);
    },
    /** Re-open the messages panel while keeping the vault unlocked if it still is. */
    openPanelPreservingVault: function () {
      ensurePmStarted(false).then(function () {
        try {
          openPmPanel();
          syncInbox(true);
        } catch (_) {}
      });
    },
    openPanel: function () {
      ensurePmStarted(false).then(function () {
        try { openPmPanel(); } catch (_) {}
      });
    }
  };

  function bootstrapPmNotifications() {
    if (mountRoot()) ensurePmStarted(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapPmNotifications);
  } else {
    bootstrapPmNotifications();
  }
  window.addEventListener('guez:auth-ready', bootstrapPmNotifications);

  window.addEventListener('guez:langchange', () => {
    const root = mountRoot();
    if (root && root.querySelector('.pm-notifications') && window.guezI18n) {
      updateArchiveModeUi(root);
      window.guezI18n.apply(root);
    }
  });
})();

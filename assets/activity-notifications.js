(function () {
  const ACTIVITY_SESSION_KEY = 'guez-activity-persisted';
  /** Poll while the tab is open so LFG / admin / news bell entries appear without a full reload. */
  const ACTIVITY_POLL_MS = 45000;
  let activityPollTimer = null;
  let activityPollInFlight = false;
  let lastActivitySignature = '';

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readUserId() {
    return window.__GUEZ_AUTH__?.user?.id ?? null;
  }

  function readStorageKey(userId) {
    return `guez-notif-read-${userId || 0}`;
  }

  function readDismissKey(userId) {
    return `guez-activity-dismiss-${userId || 0}`;
  }

  function loadReadIds(userId) {
    try {
      const raw = localStorage.getItem(readStorageKey(userId));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveReadIds(userId, ids) {
    localStorage.setItem(readStorageKey(userId), JSON.stringify(ids));
  }

  function isPersistentNotification(item) {
    return item?.persistent === true;
  }

  function mergeReadIds(readIds, dismissedIds) {
    return [...new Set([...(readIds || []), ...(dismissedIds || [])])];
  }

  function unreadNotifications(notifications, readIds) {
    const readSet = new Set(readIds);
    return (notifications || []).filter((n) => {
      if (!n?.id) return false;
      if (isPersistentNotification(n)) return true;
      return !readSet.has(n.id);
    });
  }

  function visibleBellNotifications(notifications, readIds) {
    const readSet = new Set(readIds);
    return (notifications || []).filter((n) => {
      if (!n?.id) return false;
      if (isPersistentNotification(n)) return true;
      return !readSet.has(n.id);
    });
  }

  async function persistDismissedIds(ids) {
    if (!ids?.length) return null;
    const csrf = window.__GUEZ_AUTH__?.csrfToken || '';
    const body = new URLSearchParams();
    body.set('ids', JSON.stringify(ids));
    if (csrf) body.set('_csrf', csrf);
    try {
      const res = await fetch('/api/activity-notifications/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  function syncStaleAnnouncementDismissals(notifications, readIds) {
    const readSet = new Set(readIds);
    return (notifications || [])
      .filter((n) => n?.id && readSet.has(n.id))
      .filter((n) => n.type === 'feature_announcement' || String(n.id).startsWith('announcement:'))
      .map((n) => n.id);
  }

  function mountRoot() {
    return document.getElementById('activity-notifications-mount');
  }

  function isMobilePanel() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  function getNotificationEls() {
    return {
      btn: document.getElementById('activity-notifications-btn'),
      panel: document.getElementById('activity-notifications-panel'),
      wrap: document.querySelector('#activity-notifications-mount .activity-notifications')
    };
  }

  function ensureMobileBackdrop() {
    let backdrop = document.getElementById('activity-notifications-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('button');
      backdrop.type = 'button';
      backdrop.id = 'activity-notifications-backdrop';
      backdrop.className = 'activity-notifications__backdrop';
      backdrop.hidden = true;
      backdrop.setAttribute('aria-label', 'Close notifications');
      document.body.appendChild(backdrop);
    }
    return backdrop;
  }

  // 2026-10-16: mobile — the bell is at the bottom of the drawer (rail): the panel opened under the button,
  // therefore off screen. Full width fixed panel (8px), below the button if there is space, otherwise above,
  // height limited to the visible viewport (safe-area included); the list scrolls.
  function positionMobilePanel(panel, btn) {
    if (!panel || !btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 8;
    const gap = 8;
    const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    const pcs = getComputedStyle(probe);
    const safeTop = parseFloat(pcs.paddingTop) || 0;
    const safeBottom = parseFloat(pcs.paddingBottom) || 0;
    probe.remove();
    const minTop = margin + safeTop;
    const maxBottom = vh - margin - safeBottom;
    const spaceBelow = maxBottom - (rect.bottom + gap);
    const spaceAbove = (rect.top - gap) - minTop;
    const wanted = 320;

    panel.style.left = `${margin}px`;
    panel.style.right = `${margin}px`;
    panel.style.transform = 'none';
    panel.style.width = 'auto';
    panel.style.maxWidth = 'none';
    if (spaceBelow >= wanted || spaceBelow >= spaceAbove) {
      panel.style.top = `${Math.max(minTop, rect.bottom + gap)}px`;
      panel.style.bottom = 'auto';
      panel.style.maxHeight = `${Math.max(120, Math.min(spaceBelow, 480))}px`;
    } else {
      panel.style.top = 'auto';
      panel.style.bottom = `${Math.max(margin + safeBottom, vh - rect.top + gap)}px`;
      panel.style.maxHeight = `${Math.max(120, Math.min(spaceAbove, 480))}px`;
    }
  }

  function resetMobilePanelStyles(panel) {
    if (!panel) return;
    panel.classList.remove('activity-notifications__panel--mobile');
    panel.style.top = '';
    panel.style.right = '';
    panel.style.left = '';
    panel.style.transform = '';
    panel.style.width = '';
    panel.style.maxWidth = '';
    panel.style.bottom = '';
    panel.style.maxHeight = '';
  }

  function closeNotificationPanel() {
    const { btn, panel, wrap } = getNotificationEls();
    const backdrop = document.getElementById('activity-notifications-backdrop');
    if (!panel) return;

    panel.hidden = true;
    panel.removeAttribute('data-open');
    resetMobilePanelStyles(panel);

    if (wrap && panel.parentElement === document.body) {
      wrap.appendChild(panel);
    }

    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      btn.classList.remove('activity-notifications__btn--open');
    }
    if (backdrop) backdrop.hidden = true;
    document.documentElement.classList.remove('activity-notifications-open');
  }

  function openNotificationPanel() {
    window.GuezPrivateMessageNotifications?.closePanel?.();

    const { btn, panel, wrap } = getNotificationEls();
    const backdrop = ensureMobileBackdrop();
    if (!panel || !btn) return;

    if (isMobilePanel()) {
      document.body.appendChild(panel);
      panel.classList.add('activity-notifications__panel--mobile');
      positionMobilePanel(panel, btn);
      backdrop.hidden = false;
      btn.classList.add('activity-notifications__btn--open');
      document.documentElement.classList.add('activity-notifications-open');
    } else {
      if (wrap && panel.parentElement !== wrap) {
        wrap.appendChild(panel);
      }
      resetMobilePanelStyles(panel);
      backdrop.hidden = true;
      btn.classList.remove('activity-notifications__btn--open');
      document.documentElement.classList.remove('activity-notifications-open');
    }

    panel.hidden = false;
    panel.setAttribute('data-open', '1');
    btn.setAttribute('aria-expanded', 'true');
  }

  function toggleNotificationPanel() {
    const { panel } = getNotificationEls();
    if (!panel) return;
    if (panel.hidden || !panel.hasAttribute('data-open')) {
      openNotificationPanel();
    } else {
      closeNotificationPanel();
    }
  }

  function teardownNotificationUi() {
    closeNotificationPanel();
    document.getElementById('activity-notifications-panel')?.remove();
    if (window.__activityNotifAbort) {
      window.__activityNotifAbort.abort();
      window.__activityNotifAbort = null;
    }
  }

  function activityBellNotifications(notifications) {
    // Hide normal private messages from the activity bell (they have the envelope UI).
    // Keep secret/archived alerts as a discreet fallback when push/badge is missed.
    return (notifications || []).filter((n) => n?.type !== 'private_message');
  }

  function isSecretBellNotification(item) {
    return item?.type === 'private_message_secret' || Boolean(item?.noNavigate);
  }

  function localizedNotificationText(item) {
    if (!item) return { title: 'Update', message: '' };
    const t = (window.guezI18n && typeof window.guezI18n.t === 'function')
      ? window.guezI18n.t.bind(window.guezI18n)
      : null;
    const vars = item.i18nVars || null;
    function tr(key, fallback) {
      if (!key || !t) return fallback || '';
      const out = t(key, vars);
      // guezI18n.t returns the key itself when missing — keep a sensible fallback.
      if (!out || out === key) return fallback || key;
      return out;
    }
    return {
      title: tr(item.titleKey, item.title || 'Update'),
      message: tr(item.messageKey, item.message || '')
    };
  }

  function hasPendingAppBadge() {
    try {
      if (window.GuezPrivateMessageNotifications
        && typeof window.GuezPrivateMessageNotifications.hasPendingBadge === 'function') {
        return Boolean(window.GuezPrivateMessageNotifications.hasPendingBadge());
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  function isLlmBudgetNotification(item) {
    return item?.type === 'admin_llm_budget'
      || (item?.id && String(item.id).startsWith('llm-budget:'));
  }

  /**
   * Subtle category class for the bell row (border / tint only, not text color).
   */
  function notifCategoryClass(item) {
    if (!item) return 'activity-notifications__item--cat-default';
    const cat = String(item.category || '').toLowerCase();
    if (cat) return `activity-notifications__item--cat-${cat}`;
    const t = String(item.type || '');
    if (t === 'watchlist_run' || t === 'onboarding_watchlist_hint') {
      return 'activity-notifications__item--cat-watchlist';
    }
    if (t === 'wow_news' || String(item.id || '').startsWith('news-ready:')) {
      return 'activity-notifications__item--cat-news';
    }
    if (t === 'lfg_listing') return 'activity-notifications__item--cat-lfg';
    if (t === 'feature_announcement') return 'activity-notifications__item--cat-feature';
    if (t === 'admin_new_user') return 'activity-notifications__item--cat-admin';
    if (t === 'admin_llm_budget' || String(item.id || '').startsWith('llm-budget:')) {
      return 'activity-notifications__item--cat-llm';
    }
    if (t === 'admin_news_pipeline' || String(item.id || '').startsWith('news-pipeline:')) {
      return 'activity-notifications__item--cat-admin';
    }
    if (t === 'admin_site_uptime' || String(item.id || '').startsWith('site-uptime:')) {
      return 'activity-notifications__item--cat-admin';
    }
    if (t === 'system_recovery_email') return 'activity-notifications__item--cat-system';
    if (t === 'private_message_secret' || t === 'private_message') {
      return 'activity-notifications__item--cat-pm';
    }
    return 'activity-notifications__item--cat-default';
  }

  function llmPopupSeenKey(id) {
    return `guez-llm-budget-popup-${id}`;
  }

  function closeLlmBudgetPopup() {
    document.getElementById('llm-budget-popup')?.remove();
    document.documentElement.classList.remove('llm-budget-popup-open');
  }

  function showLlmBudgetPopup(item) {
    if (!item?.id || !isLlmBudgetNotification(item)) return;
    try {
      if (sessionStorage.getItem(llmPopupSeenKey(item.id)) === '1') return;
    } catch { /* ignore */ }

    closeLlmBudgetPopup();
    const text = localizedNotificationText(item);
    const backdrop = document.createElement('div');
    backdrop.id = 'llm-budget-popup';
    backdrop.className = 'llm-budget-popup';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'llm-budget-popup-title');
    backdrop.innerHTML = `
      <div class="llm-budget-popup__panel">
        <div class="llm-budget-popup__icon" aria-hidden="true"><i class="fa-solid fa-triangle-exclamation"></i></div>
        <h2 id="llm-budget-popup-title" class="llm-budget-popup__title">${escapeHtml(text.title)}</h2>
        <p class="llm-budget-popup__message">${escapeHtml(text.message)}</p>
        <div class="llm-budget-popup__actions">
          <button type="button" class="llm-budget-popup__btn llm-budget-popup__btn--primary" data-llm-popup-ack>OK</button>
          <button type="button" class="llm-budget-popup__btn" data-llm-popup-bell>Open bell</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    document.documentElement.classList.add('llm-budget-popup-open');

    function ack(openBell) {
      try { sessionStorage.setItem(llmPopupSeenKey(item.id), '1'); } catch { /* ignore */ }
      closeLlmBudgetPopup();
      if (openBell) openNotificationPanel();
    }

    backdrop.querySelector('[data-llm-popup-ack]')?.addEventListener('click', () => ack(false));
    backdrop.querySelector('[data-llm-popup-bell]')?.addEventListener('click', () => ack(true));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) ack(false);
    });
    document.addEventListener('keydown', function onEsc(e) {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', onEsc);
        ack(false);
      }
    });
  }

  function maybeSurfaceLlmBudgetAlert(notifications, readIds) {
    const readSet = new Set(readIds || []);
    const alert = (notifications || []).find(
      (n) => isLlmBudgetNotification(n) && n.id && !readSet.has(n.id)
    );
    if (!alert) return;
    // Distinctive badge flash + open bell, plus a one-shot popup per alert id.
    window.setTimeout(() => {
      openNotificationPanel();
      showLlmBudgetPopup(alert);
      const btn = document.getElementById('activity-notifications-btn');
      btn?.classList.add('activity-notifications__btn--llm-alert');
    }, 350);
  }

  function renderBell(root, summary, readIds) {
    teardownNotificationUi();
    const bellNotifications = visibleBellNotifications(
      activityBellNotifications(summary.notifications),
      readIds
    );
    const bellSummary = { ...summary, notifications: bellNotifications };
    const unread = unreadNotifications(bellNotifications, readIds);
    const hasUnread = unread.length > 0;
    // Keep "Mark all read" available to clear the taskbar badge even after
    // secret/PM bell entries auto-dismiss (20s) and the list looks empty.
    const showMarkAll = hasUnread || hasPendingAppBadge();
    const showFirstVisitHint = summary.isFirstVisit && !bellNotifications.length;
    const hasLlmAlert = unread.some(isLlmBudgetNotification);

    root.innerHTML = `
      <div class="activity-notifications">
        <button type="button" class="activity-notifications__btn${hasUnread ? ' activity-notifications__btn--active' : ''}${hasLlmAlert ? ' activity-notifications__btn--llm-alert' : ''}" id="activity-notifications-btn" aria-label="Notifications" aria-expanded="false" aria-haspopup="true">
          <i class="fa-regular fa-bell text-base" aria-hidden="true"></i>
          ${hasUnread ? `<span class="activity-notifications__badge" aria-hidden="true">${unread.length > 9 ? '9+' : unread.length}</span>` : ''}
        </button>
        <div class="activity-notifications__panel" id="activity-notifications-panel" hidden>
          <div class="activity-notifications__header">
            <span class="activity-notifications__title">Since your last visit</span>
            ${showMarkAll ? '<button type="button" class="activity-notifications__mark-read" id="activity-notifications-mark-read">Mark all read</button>' : ''}
          </div>
          <div class="activity-notifications__list" id="activity-notifications-list"></div>
          <div class="activity-notifications__push" id="activity-notifications-push"></div>
        </div>
      </div>`;

    const list = root.querySelector('#activity-notifications-list');
    if (showFirstVisitHint) {
      list.classList.add('activity-notifications__list--empty');
      list.innerHTML = '<p class="activity-notifications__empty">Star players on the leaderboard to track score and rank changes. Watchlist keys appear here too.</p>';
    } else if (!bellNotifications.length) {
      list.classList.add('activity-notifications__list--empty');
      list.innerHTML = '<p class="activity-notifications__empty">No changes since your last visit.</p>';
    } else {
      list.classList.remove('activity-notifications__list--empty');
      const readSet = new Set(readIds);
      list.innerHTML = bellNotifications.map((item) => {
        const unreadClass = (!readSet.has(item.id) || isPersistentNotification(item))
          ? ' activity-notifications__item--unread'
          : '';
        const catClass = ` ${notifCategoryClass(item)}`;
        const text = localizedNotificationText(item);
        return `<button type="button" class="activity-notifications__item${unreadClass}${catClass}" data-notif-id="${escapeHtml(item.id)}" data-notif-url="${escapeHtml(item.url || '/')}" data-notif-type="${escapeHtml(item.type || '')}">
          <span class="activity-notifications__item-title">${escapeHtml(text.title)}</span>
          <span class="activity-notifications__item-message">${escapeHtml(text.message)}</span>
        </button>`;
      }).join('');
    }

    bindBellInteractions(root, bellSummary, readIds);
    void renderPushControls(root.querySelector('#activity-notifications-push'));
    maybeSurfaceLlmBudgetAlert(bellNotifications, readIds);
  }

  function scheduleSecretPmAutoDismiss(root, summary, readIds) {
    // Private/secret bell entries auto-clear after 20s — no manual action required.
    const SECRET_AUTO_MS = 20000;
    if (root._pmSecretDismissTimer) {
      clearTimeout(root._pmSecretDismissTimer);
      root._pmSecretDismissTimer = null;
    }
    const secretIds = (summary.notifications || [])
      .filter((n) => isSecretBellNotification(n) || n?.type === 'private_message')
      .map((n) => n.id)
      .filter(Boolean);
    if (!secretIds.length) return;
    const userId = readUserId();
    root._pmSecretDismissTimer = window.setTimeout(function () {
      root._pmSecretDismissTimer = null;
      const liveRoot = mountRoot();
      if (!liveRoot) return;
      const merged = [...new Set([...(readIds || []), ...secretIds])];
      saveReadIds(userId, merged);
      void persistDismissedIds(secretIds);
      const nextNotifications = (summary.notifications || []).filter((n) => !secretIds.includes(n.id));
      renderBell(liveRoot, { ...summary, notifications: nextNotifications }, merged);
    }, SECRET_AUTO_MS);
  }

  function bindBellInteractions(root, summary, readIds) {
    if (window.__activityNotifAbort) window.__activityNotifAbort.abort();
    window.__activityNotifAbort = new AbortController();
    const { signal } = window.__activityNotifAbort;

    const markRead = root.querySelector('#activity-notifications-mark-read');
    const userId = readUserId();
    const backdrop = ensureMobileBackdrop();

    let bellTouchAt = 0;
    scheduleSecretPmAutoDismiss(root, summary, readIds);

    function onBellActivate(e) {
      e.preventDefault();
      e.stopPropagation();
      toggleNotificationPanel();
    }

    backdrop.addEventListener('click', closeNotificationPanel, { signal });

    const btn = root.querySelector('#activity-notifications-btn');
    btn?.addEventListener('touchend', (e) => {
      bellTouchAt = Date.now();
      onBellActivate(e);
    }, { signal, passive: false });
    btn?.addEventListener('click', (e) => {
      if (Date.now() - bellTouchAt < 500) return;
      onBellActivate(e);
    }, { signal });

    window.addEventListener('resize', () => {
      const { panel, btn: liveBtn } = getNotificationEls();
      if (!panel || panel.hidden) return;
      if (isMobilePanel()) positionMobilePanel(panel, liveBtn);
      else closeNotificationPanel();
    }, { signal });

    markRead?.addEventListener('click', () => {
      const allIds = (summary.notifications || [])
        .filter((n) => !isPersistentNotification(n))
        .map((n) => n.id)
        .filter(Boolean);
      const merged = [...new Set([...readIds, ...allIds])];
      saveReadIds(userId, merged);
      if (summary.rankDismissToken) {
        localStorage.setItem(readDismissKey(userId), summary.rankDismissToken);
      }
      closeNotificationPanel();
      // Drop desktop/PWA taskbar badge for private messages (sticky secret badge included).
      // Do this first so re-render no longer thinks a pending badge remains.
      const finishBell = function () {
        try {
          renderBell(root, {
            ...summary,
            notifications: (summary.notifications || []).filter((n) => !allIds.includes(n.id))
          }, merged);
        } catch (_) {
          renderBell(root, summary, merged);
        }
      };
      void persistDismissedIds(allIds);
      try {
        if (window.GuezPrivateMessageNotifications?.markAllRead) {
          void window.GuezPrivateMessageNotifications.markAllRead()
            .catch(function () {
              try { window.GuezPrivateMessageNotifications.clearAppBadge?.(); } catch (_) {}
            })
            .finally(finishBell);
        } else {
          window.GuezPrivateMessageNotifications?.clearAppBadge?.();
          finishBell();
        }
      } catch (_) {
        finishBell();
      }
    }, { signal });

    root.querySelectorAll('[data-notif-id]').forEach((item) => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-notif-id');
        const url = item.getAttribute('data-notif-url') || '/';
        const notif = (summary.notifications || []).find((n) => n.id === id);
        if (!isPersistentNotification(notif) && id) {
          const merged = [...new Set([...readIds, id])];
          saveReadIds(userId, merged);
          void persistDismissedIds([id]);
          // Re-render bell without this item
          renderBell(root, {
            ...summary,
            notifications: (summary.notifications || []).filter((n) => n.id !== id)
          }, merged);
        }
        // Secret alerts: never open a conversation URL — just open the messages panel.
        if (isSecretBellNotification(notif)) {
          closeNotificationPanel();
          try {
            if (window.GuezPrivateMessageNotifications?.openPanel) {
              window.GuezPrivateMessageNotifications.openPanel();
            } else {
              document.getElementById('pm-notifications-btn')?.click();
            }
          } catch (_) {}
          return;
        }
        if (url && url !== 'null' && url !== '#' && url !== '') {
          window.location.href = url;
        }
      }, { signal });
    });

    document.addEventListener('click', (e) => {
      const { panel, btn: liveBtn } = getNotificationEls();
      if (!panel || panel.hidden) return;
      if (liveBtn?.contains(e.target)) return;
      if (root.contains(e.target) || panel.contains(e.target)) return;
      closeNotificationPanel();
    }, { signal });

    document.addEventListener('keydown', (e) => {
      const { panel } = getNotificationEls();
      if (e.key === 'Escape' && panel && !panel.hidden) closeNotificationPanel();
    }, { signal });
  }

  async function fetchActivitySummary() {
    const alreadyPersisted = sessionStorage.getItem(ACTIVITY_SESSION_KEY) === '1';
    const url = alreadyPersisted ? '/api/activity-summary?persist=0' : '/api/activity-summary';
    const res = await fetch(url);
    if (!res.ok) return null;
    const summary = await res.json();
    if (!alreadyPersisted) sessionStorage.setItem(ACTIVITY_SESSION_KEY, '1');
    return summary;
  }

  function activitySignature(summary, readIds) {
    const visible = visibleBellNotifications(
      activityBellNotifications(summary?.notifications),
      readIds
    );
    const unread = unreadNotifications(visible, readIds);
    return `${visible.map((n) => n.id).join('|')}#u${unread.length}`;
  }

  function isBellPanelOpen() {
    const panel = document.getElementById('activity-notifications-panel');
    return Boolean(panel && !panel.hidden);
  }

  function startActivityPolling() {
    if (activityPollTimer) return;
    activityPollTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void pollActivityNotifications();
    }, ACTIVITY_POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void pollActivityNotifications();
    });
  }

  /**
   * Background refresh for connected users (LFG listings, news, admin, etc.).
   * Skips a full re-render when the visible set is unchanged so an open panel stays open.
   */
  async function pollActivityNotifications() {
    if (activityPollInFlight) return null;
    const userId = readUserId();
    const root = mountRoot();
    if (!userId || !root || !root.querySelector('.activity-notifications')) return null;
    activityPollInFlight = true;
    try {
      const summary = await fetchActivitySummary();
      if (!summary) return null;
      let readIds = mergeReadIds(loadReadIds(userId), summary.dismissedIds);
      const staleAnnouncementIds = syncStaleAnnouncementDismissals(summary.notifications, readIds);
      if (staleAnnouncementIds.length) {
        void persistDismissedIds(staleAnnouncementIds);
        summary.notifications = (summary.notifications || [])
          .filter((n) => !staleAnnouncementIds.includes(n.id));
      }
      const sig = activitySignature(summary, readIds);
      if (sig === lastActivitySignature) return summary;
      lastActivitySignature = sig;
      const wasOpen = isBellPanelOpen();
      renderBell(root, summary, readIds);
      if (wasOpen) openNotificationPanel();
      return summary;
    } catch {
      return null;
    } finally {
      activityPollInFlight = false;
    }
  }

  let activityInitPromise = null;

  async function initActivityNotifications() {
    const userId = readUserId();
    const root = mountRoot();
    if (!userId || !root) return;

    const needsInit = !root.querySelector('.activity-notifications');
    if (!needsInit) return activityInitPromise;
    if (activityInitPromise) return activityInitPromise;

    activityInitPromise = (async () => {

      const dismissKey = readDismissKey(userId);
      let summary;
      try {
        summary = await fetchActivitySummary();
      } catch {
        return;
      }
      if (!summary) return;

      let readIds = mergeReadIds(loadReadIds(userId), summary.dismissedIds);
      const staleAnnouncementIds = syncStaleAnnouncementDismissals(summary.notifications, readIds);
      if (staleAnnouncementIds.length) {
        void persistDismissedIds(staleAnnouncementIds);
        summary.notifications = (summary.notifications || [])
          .filter((n) => !staleAnnouncementIds.includes(n.id));
      }
      const dismissed = localStorage.getItem(dismissKey) === summary.rankDismissToken;
      const visibleCount = visibleBellNotifications(
        activityBellNotifications(summary.notifications),
        readIds
      ).length;
      if (dismissed && !visibleCount) {
        lastActivitySignature = activitySignature({ ...summary, notifications: [] }, readIds);
        renderBell(root, { ...summary, notifications: [], isFirstVisit: false }, readIds);
        startActivityPolling();
        return;
      }
      lastActivitySignature = activitySignature(summary, readIds);
      renderBell(root, summary, readIds);
      startActivityPolling();
    })();

    return activityInitPromise;
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
    return output;
  }

  function pushSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function isMobileDevice() {
    return window.matchMedia('(max-width: 767px)').matches;
  }

  async function pushCopy() {
    if (isMobileDevice()) {
      return {
        btn: 'Enable phone alerts',
        note: 'Add guez.io to your home screen (Safari → Share → Add to Home Screen), then enable alerts for watchlist keys, LFG listings, favorite streamers, and private messages.'
      };
    }
    return {
      btn: 'Enable notifications',
      note: 'Get browser alerts for new watchlist keys, LFG listings, favorite streamers, and private messages, even if this tab is in the background.'
    };
  }

  function vapidKeyBytes(data) {
    if (Array.isArray(data?.publicKeyBytes) && data.publicKeyBytes.length) {
      return new Uint8Array(data.publicKeyBytes);
    }
    if (data?.publicKey) return urlBase64ToUint8Array(data.publicKey);
    return null;
  }

  async function waitForActiveWorker(reg) {
    if (reg.active?.state === 'activated') return reg;
    const worker = reg.installing || reg.waiting || reg.active;
    if (!worker) return reg;
    if (worker.state === 'activated') return reg;
    await new Promise((resolve) => {
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated' || worker.state === 'redundant') resolve();
      });
    });
    return reg;
  }

  async function subscribeToPush(reg, keyData) {
    const appServerKey = vapidKeyBytes(keyData);
    if (!appServerKey || appServerKey.length !== 65) {
      throw new Error('Invalid VAPID key from server.');
    }

    await waitForActiveWorker(reg);

    const stale = await reg.pushManager.getSubscription();
    if (stale) {
      try { await stale.unsubscribe(); } catch { /* ignore */ }
    }

    const options = { userVisibleOnly: true, applicationServerKey: appServerKey };
    try {
      return await reg.pushManager.subscribe(options);
    } catch (firstErr) {
      await new Promise((r) => setTimeout(r, 400));
      return reg.pushManager.subscribe(options);
    }
  }

  async function pushFailureMessage(err) {
    const msg = String(err?.message || err || '');
    console.error('[guez push]', err);
    if (/push service error|registration failed|aborterror/i.test(msg)) {
      return 'Push blocked by the browser or an extension (ad blocker, privacy shield). Open guez.io in a private window with extensions disabled, or try Firefox.';
    }
    if (/permission/i.test(msg)) {
      return 'Notification permission was denied. Allow notifications for guez.io in browser settings.';
    }
    if (/invalid vapid/i.test(msg)) {
      return 'Server push configuration error. Please try again later.';
    }
    return msg || 'Could not enable push notifications.';
  }

  async function getExistingPushSubscription() {
    if (!pushSupported()) return null;
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (!reg) return null;
      return reg.pushManager.getSubscription();
    } catch {
      return null;
    }
  }

  function hidePushControls(mount) {
    if (!mount) return;
    mount.innerHTML = '';
    mount.hidden = true;
  }

  async function renderPushControls(mount) {
    if (!mount || !pushSupported()) {
      if (mount) {
        mount.innerHTML = '';
        mount.hidden = true;
      }
      return;
    }

    const existing = await getExistingPushSubscription();
    const copy = await pushCopy();
    mount.hidden = false;

    if (existing && Notification.permission === 'granted') {
      mount.innerHTML = `
      <button type="button" class="activity-notifications__push-btn" id="activity-notifications-enable-push" data-i18n="activity.push.resync">Refresh phone / desktop alerts</button>
      <p class="activity-notifications__push-note" data-i18n="activity.push.resyncNote">Alerts are enabled on this browser. Tap to re-register if you stopped receiving them (each device needs its own enable).</p>`;
      mount.querySelector('#activity-notifications-enable-push')?.addEventListener('click', enablePushNotifications);
      if (window.guezI18n) window.guezI18n.apply(mount);
      return;
    }

    mount.innerHTML = `
      <button type="button" class="activity-notifications__push-btn" id="activity-notifications-enable-push">${copy.btn}</button>
      <p class="activity-notifications__push-note">${copy.note}</p>`;
    mount.querySelector('#activity-notifications-enable-push')?.addEventListener('click', enablePushNotifications);
  }

  async function enablePushNotifications() {
    if (!pushSupported()) {
      alert('Push notifications are not supported in this browser.');
      return;
    }

    const btn = document.getElementById('activity-notifications-enable-push');
    if (btn) {
      btn.disabled = true;
      btn.textContent = isMobileDevice() ? 'Enabling phone alerts…' : 'Enabling notifications…';
    }

    try {
      let reg = await navigator.serviceWorker.getRegistration('/');
      // Always re-register with versioned SW URL so badge logic updates on devices.
      reg = await navigator.serviceWorker.register('/sw.js?v=20260728badge4', { scope: '/' });
      await reg.update().catch(() => {});
      if (reg.waiting) {
        try { reg.waiting.postMessage({ type: 'guez:skip-waiting' }); } catch (_) {}
      }
      await navigator.serviceWorker.ready;

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return;

      const keyRes = await fetch('/api/push/vapid-public-key');
      if (!keyRes.ok) throw new Error('Push is not configured on the server.');
      const keyData = await keyRes.json();
      if (!keyData?.publicKeyBytes?.length && !keyData?.publicKey) {
        throw new Error('Missing VAPID key.');
      }

      const subscription = await subscribeToPush(reg, keyData);

      const csrf = window.__GUEZ_AUTH__?.csrfToken || '';
      const body = new URLSearchParams();
      body.set('subscription', JSON.stringify(subscription));
      if (csrf) body.set('_csrf', csrf);

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      if (!res.ok) throw new Error('Server could not save the subscription.');

      const mount = document.getElementById('activity-notifications-push');
      if (mount) await renderPushControls(mount);
      alert(isMobileDevice()
        ? 'Phone alerts enabled on this device.'
        : 'Notifications enabled on this browser. Repeat on phone if you want mobile alerts too.');
    } catch (err) {
      alert(await pushFailureMessage(err));
      if (btn) {
        btn.disabled = false;
        btn.textContent = isMobileDevice() ? 'Enable phone alerts' : 'Enable notifications';
      }
    }
  }

  function highlightWatchlistRunFromHash() {
    const hash = location.hash || '';
    const match = hash.match(/^#run-(.+)$/);
    if (!match) return;
    const runId = decodeURIComponent(match[1]);
    const rows = document.querySelectorAll(`[data-run-id="${CSS.escape(runId)}"]`);
    const row = Array.from(rows).find(function (el) { return el.offsetParent !== null; }) || rows[0];
    if (!row) return;
    row.classList.add('recent-keys-row--highlight');
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => row.classList.remove('recent-keys-row--highlight'), 3200);
  }

  async function refreshActivityNotifications() {
    const userId = readUserId();
    const root = mountRoot();
    if (!userId || !root) return null;
    // Allow re-init even if shell exists
    activityInitPromise = null;
    try {
      sessionStorage.setItem(ACTIVITY_SESSION_KEY, '1'); // keep persist=0
    } catch (_) {}
    const summary = await fetchActivitySummary();
    if (!summary) return null;
    let readIds = mergeReadIds(loadReadIds(userId), summary.dismissedIds);
    lastActivitySignature = activitySignature(summary, readIds);
    const wasOpen = isBellPanelOpen();
    renderBell(root, summary, readIds);
    if (wasOpen) openNotificationPanel();
    startActivityPolling();
    return summary;
  }

  window.GuezActivityNotifications = {
    init: initActivityNotifications,
    refresh: refreshActivityNotifications,
    highlightWatchlistRunFromHash,
    closePanel: closeNotificationPanel
  };

  // Any push (PM stealth, LFG listing, news, …) → refresh the bell for open tabs.
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event?.data?.type === 'guez:pm-refresh' || event?.data?.type === 'guez:activity-refresh') {
        void refreshActivityNotifications();
      }
    });
  }

  window.addEventListener('guez:langchange', () => {
    const root = mountRoot();
    if (!root || !root.querySelector('.activity-notifications')) return;
    void refreshActivityNotifications();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', highlightWatchlistRunFromHash);
  } else {
    highlightWatchlistRunFromHash();
  }
})();
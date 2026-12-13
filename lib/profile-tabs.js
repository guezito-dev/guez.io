const { inlineScript } = require('./csp');

const PROFILE_TABS = [
  { id: 'account', labelKey: 'profile.tabs.account', fallback: 'Account', default: true },
  { id: 'connections', labelKey: 'profile.tabs.connections', fallback: 'Connections' },
  { id: 'security', labelKey: 'profile.tabs.security', fallback: 'Security' }
];

const PROFILE_TABS_CSS = `
.profile-tabs {
  display: flex;
  gap: 0;
  border-bottom: 1px solid #27272a;
  margin-bottom: 1.5rem;
  overflow-x: auto;
  scrollbar-width: none;
}
.profile-tabs::-webkit-scrollbar { display: none; }
.profile-tab {
  display: inline-flex;
  align-items: center;
  padding: 0.75rem 1.1rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: #71717a;
  background: transparent;
  border: 0;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s ease, border-color 0.15s ease;
}
.profile-tab:hover { color: #d4d4d8; }
.profile-tab.is-active {
  color: var(--guez-accent);
  border-bottom-color: var(--guez-accent);
}
.profile-tab-panel { display: none; }
.profile-tab-panel.is-active {
  display: grid;
  gap: 1.25rem;
  align-items: stretch;
}
.profile-tab-panel > section:last-child,
.profile-tab-panel > .profile-card:last-child { margin-bottom: 0; }
.security-card {
  border: 1px solid #27272a;
  background: rgba(24, 24, 27, 0.5);
  padding: 1.25rem;
}
.security-card + .security-card { margin-top: 0; }
.security-card--soon {
  border-color: #3f3f46;
  background: rgba(9, 9, 11, 0.6);
}
.security-soon-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.5rem;
  font-size: 0.625rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #a1a1aa;
  background: #27272a;
  border: 1px solid #3f3f46;
}
.session-row-current { background: rgba(16, 185, 129, 0.06); }
.sessions-disclosure { border: 0; }
.sessions-disclosure > summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.sessions-disclosure > summary::-webkit-details-marker { display: none; }
.sessions-disclosure[open] > summary .sessions-chevron { transform: rotate(180deg); }
.sessions-chevron {
  color: #71717a;
  font-size: 0.75rem;
  margin-top: 0.35rem;
  transition: transform 0.15s ease;
}
.sessions-summary-meta { font-size: 0.75rem; color: #71717a; margin-top: 0.15rem; }
@media (min-width: 1024px) {
  .profile-tab-panel.is-active {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  [data-profile-panel="account"] #profile-avatar { grid-column: 1; }
  [data-profile-panel="account"] #profile-identity { grid-column: 2; }
  [data-profile-panel="account"] #pwa-icon-picker { grid-column: 1 / -1; }
  [data-profile-panel="account"] #profile-avatar:only-of-type { grid-column: 1 / -1; }
  [data-profile-panel="connections"] #profile-battlenet { grid-column: 1; }
  [data-profile-panel="connections"] #profile-availability { grid-column: 2; }
  [data-profile-panel="connections"] #profile-battlenet:only-of-type,
  [data-profile-panel="connections"] #profile-availability:only-of-type { grid-column: 1 / -1; }
  [data-profile-panel="security"] #profile-email { grid-column: 1; }
  [data-profile-panel="security"] #profile-password { grid-column: 2; }
  [data-profile-panel="security"] #profile-2fa { grid-column: 1; }
  [data-profile-panel="security"] #profile-passkeys { grid-column: 2; }
  [data-profile-panel="security"] #profile-blocks { grid-column: 1 / -1; }
  [data-profile-panel="security"] #profile-sessions,
  [data-profile-panel="security"] #profile-delete { grid-column: 1 / -1; }
  #profile-avatar .profile-avatar-layout {
    display: flex;
    align-items: flex-start;
    gap: 1.25rem;
  }
  #profile-avatar .profile-avatar-layout > .profile-avatar-visual { flex-shrink: 0; }
  #profile-avatar .profile-avatar-layout > .profile-avatar-upload { flex: 1; min-width: 0; }
}
@media (max-width: 1023px) {
  .profile-tab-panel.is-active { grid-template-columns: 1fr; }
}
`;

function renderProfileTabNav(activeTab = 'account') {
  const tabs = PROFILE_TABS.map((tab) => {
    const active = tab.id === activeTab ? ' is-active' : '';
    return `<button type="button" class="profile-tab${active}" data-profile-tab="${tab.id}" aria-selected="${tab.id === activeTab}">
      <span data-i18n="${tab.labelKey}">${tab.fallback}</span>
    </button>`;
  }).join('');
  return `<nav class="profile-tabs" role="tablist" aria-label="Profile sections">${tabs}</nav>`;
}

function renderProfileTabPanels(panels, activeTab = 'account') {
  return PROFILE_TABS.map((tab) => {
    const active = tab.id === activeTab ? ' is-active' : '';
    const hidden = tab.id === activeTab ? '' : ' hidden';
    const content = panels[tab.id] || '';
    return `<div class="profile-tab-panel${active}" id="profile-tab-${tab.id}" role="tabpanel" data-profile-panel="${tab.id}"${hidden}>${content}</div>`;
  }).join('');
}

function renderProfileTabsScript(defaultTab = 'account', cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
  var VALID = ${JSON.stringify(PROFILE_TABS.map((t) => t.id))};
  var defaultTab = ${JSON.stringify(defaultTab)};
  function setTab(id, opts) {
    if (VALID.indexOf(id) < 0) id = defaultTab;
    document.querySelectorAll('[data-profile-tab]').forEach(function (btn) {
      var on = btn.getAttribute('data-profile-tab') === id;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-profile-panel]').forEach(function (panel) {
      var on = panel.getAttribute('data-profile-panel') === id;
      panel.classList.toggle('is-active', on);
      panel.hidden = !on;
    });
    if (!opts || !opts.silent) {
      var hash = id === defaultTab ? '' : id;
      var url = location.pathname + (hash ? '#' + hash : '');
      if (location.hash.slice(1) !== hash) history.replaceState(null, '', url);
    }
  }
  document.querySelectorAll('[data-profile-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () { setTab(btn.getAttribute('data-profile-tab')); });
  });
  var hash = (location.hash || '').replace(/^#/, '');
  if (VALID.indexOf(hash) >= 0) setTab(hash, { silent: true });
  else setTab(defaultTab, { silent: true });
  window.guezProfileTabs = { setTab: setTab };
})();`);
}

function resolveProfileTab(query) {
  const tab = String(query?.tab || '').trim().toLowerCase();
  if (PROFILE_TABS.some((t) => t.id === tab)) return tab;
  if (query?.avail_char != null && String(query.avail_char).trim() !== '') return 'connections';
  if (String(query?.updated || '').trim().toLowerCase() === 'availability') return 'connections';
  return 'account';
}

module.exports = {
  PROFILE_TABS,
  PROFILE_TABS_CSS,
  renderProfileTabNav,
  renderProfileTabPanels,
  renderProfileTabsScript,
  resolveProfileTab
};
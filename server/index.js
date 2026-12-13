require('./load-env');

const express = require('express');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const path = require('path');

const db = require('./db');
const auth = require('./auth');
const { registerProfileRoutes } = require('./profile');
const { registerAdminRoutes } = require('./admin');
const { registerAuditRoutes } = require('./audit-routes');
const {
  avatarUrl,
  renderSiteHeader,
  renderSiteFooter,
  renderLandingAuthNav,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  ACTIVITY_NOTIFICATIONS_CSS,
  FAVICON_LINK,
  renderFaviconLinkFromRequest,
  isAdmin,
  escapeHtml,
  renderActivityNotificationsAssets,
  renderPwaRefreshAssets,
  renderFooterScrollAssets,
  buildClientAuthUser,
  renderAdminToolsNav,
  ADMIN_TOOLS_CSS,
  SITE_PAGE_SHELL,
  renderSiteFooterWrapped,
  renderClientAuthScript,
  renderSitePageHead,
  renderUserOnlyDemoBanner,
  renderWclMaintenanceBanner
} = require('./nav');
const { readTwitchLiveSummaryFile, twitchLiveSummaryPath } = require('../lib/twitch-handles');
const {
  signedCookieOptions,
  issueCsrfToken,
  csrfField,
  csrfMiddleware,
  assertValidCsrf
} = require('./security');
const { refreshUserRecentKeys, verifyCharacterExists, watchlistRunsForDisplay } = require('../lib/recent-keys');
const { registerFavoritesRoutes } = require('./favorites-routes');
const { registerPlayerRoutes } = require('./player-routes');
const {
  WATCHLIST_ADD_LOADING_CSS,
  renderWatchlistAddLoadingOverlay
} = require('./player-loading-demos');
const { registerTwitchRoutes } = require('./twitch-routes');
const { registerTwitchPageRoutes } = require('./twitch-page-routes');
const { registerPushRoutes } = require('./push-routes');
const { registerContactRoutes } = require('./contact-routes');
const { registerLegalRoutes } = require('./legal-routes');
const { registerChangelogRoutes } = require('./changelog-routes');
const { registerNewsRoutes } = require('./news-routes');
const { registerRioRoutes } = require('./rio-routes');
const { registerBattlenetRoutes } = require('./battlenet-routes');
const { registerAvailabilityRoutes } = require('./availability-routes');
const { registerPrivateMessageRoutes } = require('./private-message-routes');
const { registerRoadmapRoutes } = require('./roadmap-routes');
const { registerUsefulLinksRoutes } = require('./useful-links-routes');
const { registerUserBlockRoutes } = require('./user-block-routes');
const { registerWclBenchRoutes } = require('./wcl-bench-routes');
const { registerSiteEventsRoutes } = require('./site-events-routes');
const { registerDiscordRoutes } = require('./discord-routes');
const { registerDiscordGuideRoutes } = require('./discord-guide-routes');
const { registerWidgetRoutes } = require('./widget-routes');
const { registerTwitchExtRoutes } = require('./twitch-ext-routes');
const { renderBattlenetLoginButton } = require('./battlenet-routes');
const {
  registerMfaRoutes,
  renderLoginMfaHead,
  renderLoginPasskeySection,
  setMfaPendingCookie,
  newChallengeId,
  challengeExpiry
} = require('./mfa-routes');
const { renderPasswordGaugeMount, renderPasswordGaugeAssets } = require('../lib/password-strength-ui');
const { playerPagePath } = require('../lib/player-profile');

const {
  shouldShowBnetPromo,
  renderBnetFeaturePromoStyles,
  renderBnetPromoBlock
} = require('../lib/bnet-feature-promo');
const { renderRunLinkGroup, renderRunExternalLinkStyles } = require('../lib/run-external-links');
const { RIO_ICON, WCL_ICON } = require('../lib/player-external-links');

const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { dungeonAbbr, dungeonIconUrl, dungeonTitle } = require('../lib/dungeon-display');
const {
  readSessionId,
  setSessionCookie,
  clearSessionCookie,
  setOnboardingCookie,
  readOnboardingCookie,
  clearOnboardingCookie
} = require('./session-cookie');
const { resolveTrackedUserPage } = require('../lib/user-page-visits');
const { getLeaderboardRegionClientConfig } = require('../lib/leaderboard-region');
const { sqliteUtcToIso } = require('../lib/sqlite-datetime');
const {
  watchlistMaxForUser,
  watchlistMaxLabel,
  isAtWatchlistLimit,
  hasInstantWatchlistRefresh,
  hasWatchlistGroups
} = require('./watchlist-limits');
// 2026-10-09 (no-ip) : plus de filtre IP pour le popup de première visite (localStorage guez-welcome-seen seulement).
// lib/welcome-first-visit.js et data/welcome-seen.json ne sont plus utilisés (fichier conservé, aucune suppression).
const { isGuezioPreviewUser } = require('../lib/profile-beta');
const { clientSiteAccessPayload, userCanAccess, featureGate } = require('../lib/site-access');
const { welcomeV2Head, welcomeV2PrerenderBlock, isWelcomeV2On } = require('./welcome-v2'); // 2026-10-09 : welcome v2 (OFF par défaut) ; pré-rendu « fast » sur /
const {
  fetchRioScoreTiers,
  isValidRioTiers,
  fetchSeasonCutoffs,
  getTop01CutoffScore,
  getTop1CutoffScore
} = require('../lib/rio-score');
const { checkRateLimit } = require('../lib/rate-limit');
const { auditAuth } = require('../lib/security-audit');
const { cspMiddleware, inlineScript, renderFormConfirmAssets, tagInlineScriptsWithNonce } = require('../lib/csp');
const {
  resolveSeasonFromRequest,
  seasonClientPayload,
  SEASON_MN_1,
  SEASON_MN_2,
  ACTIVE_SEASON_ID
} = require('../config/seasons');
const { clientBoardsForSeason } = require('../config/boards');
const { renderRankingsPagination, renderLeaderboardToolbarSsr, renderEuCutoffsInnerHtml, canRenderRoles } = require('../lib/leaderboard-toolbar-ssr');
const { clientPayload: specIconsClientPayload } = require('../lib/wow-spec-icons');

const app = express();
app.disable("x-powered-by");
const PORT = process.env.PORT || 3457;
const COOKIE_SECRET = process.env.COOKIE_SECRET || 'dev-secret-for-test-only-change-me';
const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.GUEZ_DATA_DIR || path.join(ROOT, 'data');

app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: true }));
// Preserve raw body for Discord Interactions signature verification.
app.use(express.json({
  verify: (req, res, buf) => {
    const url = req.originalUrl || req.url || '';
    if (url.startsWith('/api/discord/interactions')) {
      req.rawBody = Buffer.from(buf);
    }
  }
}));
app.use(cookieParser(COOKIE_SECRET));

const origGetUserFromSession = auth.getUserFromSession.bind(auth);
const { wrapGetUserFromSession, runPreviewContext, readPreviewPersona } = require('../lib/preview-request');
const { canStartPreview, PREVIEW_USERNAME } = require('../lib/preview-sandbox');
auth.getUserFromSession = wrapGetUserFromSession(origGetUserFromSession);
app.use((req, res, next) => {
  const sessionId = readSessionId(req);
  const real = origGetUserFromSession(sessionId);
  const persona = canStartPreview(real) ? readPreviewPersona(req) : null;
  const previewUser = persona && persona !== 'guest'
    ? db.getUserByUsername(PREVIEW_USERNAME)
    : null;
  runPreviewContext(req, previewUser, persona, next);
});

app.use(cspMiddleware);
app.use(csrfMiddleware((message, backHref, backLabel, cspNonce) => errorPage(message, backHref, backLabel, cspNonce)));

app.use((req, res, next) => {
  try {
    const resolved = resolveSeasonFromRequest(req);
    req.guezSeason = resolved.season;
    req.guezSeasonFromArchive = resolved.fromArchivePath;
    req.guezSeasonFromPreview = Boolean(resolved.fromPreviewPath);
  } catch {
    req.guezSeason = null;
    req.guezSeasonFromArchive = false;
  }
  next();
});

app.use((req, res, next) => {
  if (req.method !== 'GET') return next();

  const sessionId = readSessionId(req);
  const user = auth.getUserFromSession(sessionId);
  if (!user || user.previewSandbox) return next();

  const page = resolveTrackedUserPage(req.path);
  if (!page) return next();

  res.on('finish', () => {
    if (res.statusCode >= 400 || res.locals.skipPageVisit) return;
    try {
      db.recordUserPageVisit(user.id, page.path, page.label);
    } catch (err) {
      console.warn('[user-visit]', err.message);
    }
  });

  next();
});

function msToTime(ms) {
  if (!ms) return '?:??';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTimeAgo(isoDate) {
  if (!isoDate) return '…';
  const then = new Date(isoDate).getTime();
  const diff = Math.floor((Date.now() - then) / 1000);
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function renderRecentKeysUpdatedMeta(userRecent) {
  const when = localTimeTag(userRecent?.generatedAt, {
    format: 'browser',
    className: 'text-emerald-400 font-medium'
  });
  const count = userRecent?.count ?? userRecent?.runs?.length ?? 0;
  return `Updated: ${when} • ${count} run(s)`;
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return 'less than an hour ago';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function renderActivitySummaryBanner(summary) {
  if (!summary) return '';
  const cls = summary.hasChanges
    ? 'border-emerald-900/50 bg-emerald-950/20 text-zinc-200'
    : 'border-zinc-800 bg-zinc-900/50 text-zinc-400';
  const lines = (summary.lines || []).map((line) => `<li>${escapeHtml(line)}</li>`).join('');
  const body = summary.isFirstVisit
    ? `<p class="text-sm">${escapeHtml(summary.headline)}</p>`
    : summary.hasChanges
      ? `<p class="text-sm font-medium text-emerald-400/90 mb-1">${escapeHtml(summary.headline)}</p><ul class="text-sm space-y-0.5 list-disc list-inside text-zinc-300">${lines}</ul>`
      : `<p class="text-sm">${escapeHtml(summary.headline)}</p>`;

  return `<div class="px-4 py-3 border text-sm ${cls}">${body}</div>`;
}

function renderWatchlistNotifyToggle(user) {
  if (!user?.id) return '';
  let on = true;
  try {
    on = db.userWantsWatchlistNotifications(user.id);
  } catch {
    on = user.notify_watchlist !== 0;
  }
  return `
    <div id="watchlist-notify" class="watchlist-notify${on ? ' is-on' : ''}" data-watchlist-notify>
      <label class="watchlist-notify__control" title="Bell and browser push for new timed keys" data-i18n-title="watchlist.notify.title">
        <span class="watchlist-notify__label" data-i18n="watchlist.notify.label">Notify me</span>
        <span class="watchlist-notify__switch">
          <input type="checkbox" id="watchlist-notify-input" ${on ? 'checked' : ''}>
          <span class="watchlist-notify__track" aria-hidden="true"><span class="watchlist-notify__thumb"></span></span>
        </span>
      </label>
      <span class="watchlist-notify__status" data-watchlist-notify-status hidden aria-live="polite"></span>
    </div>`;
}

function renderWatchlistSummaryBar(userRecent, watchlistCount, atWatchlistLimit, watchlistMax, justRegistered = false, { grouped = false } = {}) {
  const addLink = atWatchlistLimit
    ? ''
    : `<a href="#add-character" class="watchlist-add-link inline-flex items-center gap-1 text-emerald-400 hover:text-accent transition-colors min-h-[1.25em]"${justRegistered ? ' data-just-registered="1"' : ''}><i class="fa-solid fa-plus text-xs shrink-0"></i><span id="watchlist-add-cta-label" aria-hidden="true"></span><span class="sr-only" data-i18n="watchlist.addCharacter">Add character</span></a>`;
  const countLabel = grouped
    ? `${watchlistCount} <span data-i18n="watchlist.trackedCount">characters tracked</span>`
    : `${watchlistCount} of ${watchlistMaxLabel(watchlistMax)} <span data-i18n="watchlist.trackedCount">characters tracked</span>`;
  return `
    <div class="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm border border-zinc-800 bg-zinc-900/50 px-4 py-3 rounded-sm">
      <span class="text-zinc-500">${renderRecentKeysUpdatedMeta(userRecent)}</span>
      <span class="text-zinc-700 hidden sm:inline">•</span>
      <span class="text-zinc-400">${countLabel}</span>
      ${addLink ? `<span class="text-zinc-700 hidden sm:inline">•</span>${addLink}` : ''}
    </div>`;
}

function filterRecentKeysForTracked(userRecent, tracked) {
  if (!userRecent) return null;
  if (!tracked?.length) {
    return { ...userRecent, runs: [], count: 0 };
  }
  const keys = new Set(tracked.map((t) => playerFilterKey(t.name, t.realm_slug)));
  const runs = (userRecent.runs || []).filter((item) => {
    const list = Array.isArray(item.watchlistPlayers) && item.watchlistPlayers.length
      ? item.watchlistPlayers
      : (item.player?.name ? [item.player] : []);
    return list.some((p) => keys.has(playerFilterKey(p.name, p.realmSlug || p.realm)));
  });
  return { ...userRecent, runs, count: runs.length };
}

function resolveActiveWatchlistGroup(user, queryGroupId) {
  const groups = db.getWatchlistGroups(user.id);
  if (!groups.length) {
    db.createWatchlistGroup(user.id, 'Principal');
    // Default view is "all groups" (activeGroupId null); a specific ?group= filters one group.
    return { groups: db.getWatchlistGroups(user.id), activeGroupId: null };
  }
  const requested = parseInt(queryGroupId, 10);
  if (Number.isFinite(requested)) {
    const active = groups.find((g) => g.id === requested);
    if (active) return { groups, activeGroupId: active.id };
  }
  // No valid ?group= → show every character from every group
  return { groups, activeGroupId: null };
}

function renderWatchlistGroupManage(activeGroupId, groups, csrf) {
  const active = groups.find((g) => g.id === activeGroupId);
  if (!active || groups.length <= 1) return '';
  const safeName = escapeHtml(active.name);
  return `
    <div class="watchlist-group-manage">
      <form method="post" action="/watchlist/groups/rename" class="inline-flex flex-wrap items-center gap-2">
        ${csrf}
        <input type="hidden" name="groupId" value="${activeGroupId}">
        <label class="text-zinc-500" data-i18n="watchlist.group.rename">Rename</label>
        <input type="text" name="name" value="${safeName}" maxlength="48" class="bg-black border border-zinc-700 text-white px-2 py-1 text-sm w-40 max-w-full">
        <button type="submit" class="text-emerald-400 hover:text-accent" data-i18n="watchlist.group.save">Save</button>
      </form>
      <form method="post" action="/watchlist/groups/delete" data-i18n-confirm="watchlist.group.deleteConfirm" data-i18n-confirm-vars='${escapeHtml(JSON.stringify({ name: active.name }))}' data-confirm-fallback="Delete group and all its characters?">
        ${csrf}
        <input type="hidden" name="groupId" value="${activeGroupId}">
        <button type="submit" class="text-red-400 hover:text-red-300" data-i18n="watchlist.group.delete">Delete group</button>
      </form>
    </div>`;
}

function renderWatchlistGroupTabs(groups, activeGroupId, csrf) {
  const totalCount = groups.reduce((sum, g) => sum + (Number(g.character_count) || 0), 0);
  const allActive = activeGroupId == null;
  const allTab = `<a href="/watchlist" class="watchlist-group-tab${allActive ? ' is-active' : ''}"${allActive ? ' aria-current="page"' : ''}><span data-i18n="watchlist.group.all">All</span><span class="watchlist-group-tab__count">${totalCount}</span></a>`;
  const tabs = groups.map((g) => {
    const active = g.id === activeGroupId;
    return `<a href="/watchlist?group=${g.id}" class="watchlist-group-tab${active ? ' is-active' : ''}"${active ? ' aria-current="page"' : ''}>${escapeHtml(g.name)}<span class="watchlist-group-tab__count">${g.character_count}</span></a>`;
  }).join('');

  return `
    <div class="watchlist-groups-bar">
      <div class="watchlist-groups-tabs">${allTab}${tabs}</div>
      <form method="post" action="/watchlist/groups/create" class="watchlist-group-create-form">
        ${csrf}
        <input type="text" name="name" maxlength="48" placeholder="New group" data-i18n-placeholder="watchlist.group.namePh" class="watchlist-group-create-input" required>
        <button type="submit" class="watchlist-group-create-btn" title="Create group" data-i18n-title="watchlist.group.create" aria-label="Create group" data-i18n-aria-label="watchlist.group.create">
          <i class="fa-solid fa-plus" aria-hidden="true"></i>
        </button>
      </form>
    </div>`;
}

const WATCHLIST_GROUPS_CSS = `
.watchlist-groups-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid #242424;
}
.watchlist-groups-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  min-width: 0;
}
.watchlist-group-tab {
  display: inline-flex;
  flex-flow: row nowrap;
  align-items: center;
  gap: 6px;
  height: 36px;
  margin: 0 0 -1px;
  padding: 0 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: #8a8a8a;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1;
  white-space: nowrap;
  text-transform: uppercase;
  text-decoration: none;
}
.watchlist-group-tab:hover { color: #f0f0f0; }
.watchlist-group-tab.is-active {
  color: #f0f0f0;
  border-bottom-color: #f0f0f0;
  background: transparent;
}
.watchlist-group-tab__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 16px;
  line-height: 1;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  color: #5c5c5c;
  font-variant-numeric: tabular-nums;
}
.watchlist-group-tab.is-active .watchlist-group-tab__count { color: #f0f0f0; }
.watchlist-group-manage {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: -4px 0 12px;
  color: #8a8a8a;
  font-size: 12px;
}
.watchlist-group-manage input {
  height: 32px;
  background: #0b0b0b;
  border: 1px solid #2e2e2e;
  color: #f0f0f0;
}
.watchlist-group-create-form {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}
.watchlist-group-create-input {
  width: 8.5rem;
  max-width: 42vw;
  background: #09090b;
  border: 1px solid #3f3f46;
  color: #e4e4e7;
  padding: 0.4rem 0.55rem;
  font-size: 0.8125rem;
}
.watchlist-group-create-input:focus {
  outline: none;
  border-color: var(--guez-accent);
}
.watchlist-group-create-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  color: #a1a1aa;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}
.watchlist-group-create-btn:hover { border-color: var(--guez-accent); color: var(--guez-accent); }

.watchlist-notify {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0.2rem 0 0;
  padding: 0;
  border: 0;
  background: transparent;
  flex-shrink: 0;
}
.watchlist-notify__control {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  cursor: pointer;
  user-select: none;
  padding: 0;
  border: 0;
  background: transparent;
}
.watchlist-notify__label {
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #71717a;
  transition: color 0.15s ease;
}
.watchlist-notify__control:hover .watchlist-notify__label {
  color: #a1a1aa;
}
.watchlist-notify__switch {
  position: relative;
  width: 1.9rem;
  height: 1.05rem;
  flex-shrink: 0;
}
.watchlist-notify__switch input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.watchlist-notify__track {
  position: absolute;
  inset: 0;
  border-radius: 0.2rem;
  background: #27272a;
  border: 1px solid #3f3f46;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.watchlist-notify__thumb {
  position: absolute;
  top: 50%;
  left: 0.14rem;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 0.12rem;
  background: #71717a;
  transform: translateY(-50%);
  transition: transform 0.15s ease, background 0.15s ease;
}
.watchlist-notify__switch input:checked + .watchlist-notify__track {
  background: rgb(var(--guez-accent-rgb) / 0.28);
  border-color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.2);
}
.watchlist-notify__switch input:checked + .watchlist-notify__track .watchlist-notify__thumb {
  transform: translate(0.78rem, -50%);
  background: var(--guez-accent);
}
.watchlist-notify__switch input:focus-visible + .watchlist-notify__track {
  outline: 1px solid var(--guez-accent);
  outline-offset: 2px;
}
.watchlist-notify__switch input:disabled + .watchlist-notify__track {
  opacity: 0.5;
}
.watchlist-notify.is-on .watchlist-notify__label {
  color: var(--guez-accent);
}
.watchlist-notify.is-on .watchlist-notify__control:hover .watchlist-notify__label {
  color: var(--guez-accent);
}
.watchlist-notify.is-saving {
  opacity: 0.65;
}
.watchlist-notify__status {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
`;

const CLASS_COLORS = {
  1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF',
  6: '#C41E3A', 7: '#0070DD', 8: '#3FC7EB', 9: '#8788EE', 10: '#00FF98',
  11: '#FF7C0A', 12: '#A330C9', 13: '#33937F'
};

function getClassColor(classId) {
  return CLASS_COLORS[classId] || '#FFFFFF';
}

function playerFilterKey(name, realmOrSlug) {
  const realm = String(realmOrSlug || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  return `${String(name || '').toLowerCase().trim()}-${realm}`;
}

function resolveClassColorForTracked(trackedChar, userRecent) {
  const key = playerFilterKey(trackedChar.name, trackedChar.realm_slug);
  if (!userRecent?.runs?.length) return '#FFFFFF';
  for (const item of userRecent.runs) {
    const p = item.player;
    const runKey = playerFilterKey(p.name, p.realmSlug || p.realm);
    if (runKey === key) {
      return getClassColor(item.run?.spec?.class_id);
    }
  }
  return '#FFFFFF';
}

function renderWatchlistCharacterFilters(tracked, userRecent) {
  if (!tracked.length) return '';

  const chips = tracked.map((t) => {
    const key = playerFilterKey(t.name, t.realm_slug);
    const color = resolveClassColorForTracked(t, userRecent);
    return `<button type="button" class="watchlist-char-filter px-3 py-1.5 text-sm font-semibold border border-zinc-700 bg-zinc-900/80 hover:border-zinc-500 transition-colors rounded-sm" data-player-key="${escapeHtml(key)}" style="color: ${color}">${escapeHtml(t.name)}</button>`;
  }).join('');

  return `
    <div class="mb-4">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="watchlist-char-filter watchlist-char-filter-active px-3 py-1.5 text-sm font-medium border border-zinc-600 bg-zinc-800 text-zinc-300 rounded-sm" data-player-key="" data-i18n="watchlist.filterAll">All</button>
        ${chips}
      </div>
      <p class="text-xs text-zinc-500 mt-2" data-i18n="watchlist.filterHint">Click one or more characters to filter recent keys.</p>
    </div>`;
}

function pageShell({ title, body, backHref = '/', extraHead = '', cspNonce = '' }) {
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>${title}</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>body { background: #0a0a0a; }${SITE_FOOTER_CSS}</style>
  ${renderFooterScrollAssets()}
  ${renderFormConfirmAssets()}
  ${extraHead}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="max-w-7xl mx-auto px-4 pt-6">
    <div class="flex items-center justify-between mb-8">
      <a href="/" class="text-3xl font-bold tracking-tighter">guez.io</a>
      <a href="${backHref}" class="text-sm text-zinc-400 hover:text-white" data-i18n="common.back">← Back to site</a>
    </div>
  </div>
  ${body}
  <div class="max-w-7xl mx-auto px-4 pb-12">
    ${renderSiteFooter()}
  </div>
  ${LOCAL_DATETIME_SCRIPT}
</body></html>`;
}

function errorPage(message, backHref, backLabel, cspNonce = '') {
  const safeHref = String(backHref || '/').startsWith('/') ? backHref : '/';
  return pageShell({
    title: 'Error guez.io',
    cspNonce,
    body: `
      <div class="max-w-md mx-auto mt-10 p-8 bg-zinc-900 border border-red-800 rounded-none">
        <h1 class="text-2xl font-bold mb-4 text-red-400">Error</h1>
        <p class="mb-6 text-zinc-300">${escapeHtml(message)}</p>
        <a href="${escapeHtml(safeHref)}" class="inline-block px-4 py-2 border border-zinc-700 hover:border-accent text-zinc-300 hover:text-accent">${escapeHtml(backLabel)}</a>
      </div>`
  });
}

function requireAuth(req, res, next) {
  const sessionId = readSessionId(req);
  const user = auth.getUserFromSession(sessionId);
  if (!user) return res.redirect('/login?error=Please+log+in+to+continue');
  req.user = user;
  next();
}

function loadUserRecentKeys(userId) {
  try {
    const file = path.join(DATA_DIR, `user_${userId}_recent_keys.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function recentRunsEmptyHtml() {
  return `<p class="wl-empty"><span data-i18n="watchlist.empty">No recent timed keys for tracked characters.</span><span class="wl-empty__hint" data-i18n="watchlist.emptyHint">Add a character in the list. Data refreshes every 15 minutes.</span></p>`;
}

function mapRecentRunItem(item) {
  const p = item.player;
  const r = item.run;
  return {
    player: p,
    run: r,
    classColor: getClassColor(r.spec?.class_id),
    abbr: dungeonAbbr(r),
    dungeonTitle: r.dungeon || r.dungeonName || r.short_name || '',
    iconUrl: dungeonIconUrl(r),
    timeCell: r.timeDisplay || `${msToTime(r.clear_time_ms)} / ${msToTime(r.par_time_ms)}`,
    remaining: r.time_remaining_display || '…',
    timeAgo: r.timeAgo || formatTimeAgo(r.completed_at),
    completedAtTag: localTimeTag(r.completed_at),
    rioUrl: r.url || p.profile_url,
    wcl: r.wcl_url || null,
    playerUrl: playerPagePath(p.name, p.realmSlug || p.realm),
  };
}

function renderDemoRunLinkGroup() {
  return `<span class="run-link-pair">
    <span class="inline-flex items-center justify-center w-6 h-6 text-xl font-bold leading-none text-zinc-400" title="guez.io">G</span>
    <span class="run-ext-link run-ext-link--rio" title="Raider.io"><img src="${RIO_ICON}" alt="" width="20" height="20"></span>
    <span class="run-ext-link run-ext-link--wcl" title="Warcraft Logs"><img src="${WCL_ICON}" alt="" width="20" height="20"></span>
  </span>`;
}

function renderRecentRunsTable(userRecent, opts = {}) {
  const demo = Boolean(opts.demo);
  if (!userRecent?.runs?.length) {
    return recentRunsEmptyHtml();
  }

  const rows = userRecent.runs.map(item => {
    const p = item.player;
    const r = item.run;
    const classColor = getClassColor(r.spec?.class_id);
    const abbr = dungeonAbbr(r);
    const dungeonTitle = r.dungeon || r.dungeonName || r.short_name || '';
    const iconUrl = dungeonIconUrl(r);
    const timeCell = r.timeDisplay
      || `${msToTime(r.clear_time_ms)} / ${msToTime(r.par_time_ms)}`;
    const rowKey = playerFilterKey(p.name, p.realmSlug || p.realm);
    const playerUrl = demo ? '' : playerPagePath(p.name, p.realmSlug || p.realm);
    const runIdAttr = r.keystone_run_id ? ` data-run-id="${escapeHtml(String(r.keystone_run_id))}"` : '';
    return `
      <tr class="table-row border-b border-zinc-800 recent-keys-row" data-player-key="${escapeHtml(rowKey)}"${runIdAttr}>
        <td class="py-3 px-4 text-center align-middle">
          <div class="font-medium" style="color: ${classColor}">${escapeHtml(p.name)}</div>
          <div class="text-xs text-zinc-500">${escapeHtml(p.realm)}</div>
        </td>
        <td class="py-3 text-center align-middle">
          <div class="flex items-center justify-center gap-2">
            <img src="${iconUrl}" class="w-6 h-6 rounded" alt="">
            <span class="font-medium" title="${dungeonTitle}">${abbr}</span>
            <span class="font-semibold text-emerald-400">+${r.mythic_level}</span>
          </div>
        </td>
        <td class="py-3 text-center font-mono text-sm text-zinc-300 align-middle">${timeCell}</td>
        <td class="py-3 text-center text-sm text-emerald-400/90 align-middle">${r.time_remaining_display || '…'}</td>
        <td class="py-3 text-center text-sm text-zinc-400 align-middle whitespace-nowrap">${localTimeTag(r.completed_at)}</td>
        <td class="py-3 pr-4 text-center align-middle">
          ${demo ? renderDemoRunLinkGroup() : renderRunLinkGroup(r.url || p.profile_url, r.wcl_url, playerUrl)}
        </td>
      </tr>`;
  }).join('');

  return `
    <table class="w-full text-base">
      <thead class="text-zinc-400 text-sm uppercase border-b border-zinc-800">
        <tr>
          <th class="text-center py-3.5 px-4">Player</th>
          <th class="text-center py-3.5" data-i18n="watchlist.col.dungeon">Dungeon</th>
          <th class="text-center py-3.5" data-i18n="watchlist.col.time">Time</th>
          <th class="text-center py-3.5" data-i18n="watchlist.col.remaining">Remaining</th>
          <th class="text-center py-3.5">Completed</th>
          <th class="text-center py-3.5 pr-4">Links</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-zinc-800">${rows}</tbody>
    </table>`;
}

function renderRecentRunsCards(userRecent, opts = {}) {
  const demo = Boolean(opts.demo);
  if (!userRecent?.runs?.length) return '';

  return userRecent.runs.map((item) => {
    const d = mapRecentRunItem(item);
    const p = d.player;
    const r = d.run;
    const rowKey = playerFilterKey(p.name, p.realmSlug || p.realm);
    const runIdAttr = r.keystone_run_id
      ? ` data-run-id="${escapeHtml(String(r.keystone_run_id))}" id="run-${escapeHtml(String(r.keystone_run_id))}"`
      : '';
    const links = demo ? renderDemoRunLinkGroup() : renderRunLinkGroup(d.rioUrl, d.wcl, d.playerUrl);
    const dungeonName = d.dungeonTitle || d.abbr;
    return `
      <article class="wl-run recent-keys-row" data-player-key="${escapeHtml(rowKey)}"${runIdAttr}>
        <div class="wl-run__top">
          <div class="wl-run__who">
            <div class="wl-run__name" style="color: ${d.classColor}">${escapeHtml(p.name)}</div>
            <div class="wl-run__realm">${escapeHtml(p.realm)}</div>
          </div>
          <div class="wl-run__when">${d.completedAtTag}</div>
        </div>
        <div class="wl-run__dung">
          <img src="${d.iconUrl}" alt="" width="36" height="36">
          <div class="wl-run__dung-text">
            <div class="wl-run__dung-name">${escapeHtml(dungeonName)}</div>
            <div class="wl-run__abbr">${escapeHtml(d.abbr)}</div>
          </div>
          <div class="wl-run__level">+${escapeHtml(String(r.mythic_level ?? ''))}</div>
        </div>
        <div class="wl-run__stats">
          <div>
            <div class="wl-run__lbl" data-i18n="watchlist.col.time">Time</div>
            <div class="wl-run__time">${escapeHtml(d.timeCell)}</div>
          </div>
          <div class="wl-run__stat-end">
            <div class="wl-run__lbl" data-i18n="watchlist.col.remaining">Remaining</div>
            <div class="wl-run__rem">${escapeHtml(d.remaining)}</div>
          </div>
        </div>
        <div class="wl-run__links">${links}</div>
      </article>`;
  }).join('');
}

function renderWatchlistRoster(tracked, userRecent, csrfInput = '', groupId = null, opts = {}) {
  const demo = Boolean(opts.demo);
  if (!tracked.length) {
    return `<p class="wl-empty wl-empty--compact">No tracked characters yet.</p>`;
  }
  const groupField = groupId != null
    ? `<input type="hidden" name="groupId" value="${groupId}">`
    : '';
  const items = tracked.map((t) => {
    const key = playerFilterKey(t.name, t.realm_slug);
    const color = resolveClassColorForTracked(t, userRecent);
    const safeName = escapeHtml(t.name);
    const removeForm = demo ? '' : `<form method="post" action="/watchlist/remove" data-confirm="Remove ${safeName}?">
        ${csrfInput}
        ${groupField}
        <input type="hidden" name="trackedId" value="${t.id}">
        <button type="submit" class="wl-remove" data-i18n="watchlist.remove">Remove</button>
      </form>`;
    return `<li class="wl-person-row">
      <button type="button" class="wl-person watchlist-char-filter" data-player-key="${escapeHtml(key)}">
        <span class="wl-person__name" style="color: ${color}">${safeName}</span>
        <span class="wl-person__realm">${escapeHtml(t.realm_slug)}</span>
      </button>
      ${removeForm}
    </li>`;
  }).join('');
  return `<p class="wl-hint" data-i18n="watchlist.filterHint">Click one or more characters to filter recent keys.</p>
    <button type="button" class="wl-all watchlist-char-filter watchlist-char-filter-active" data-player-key="" data-i18n="watchlist.filterAll">All</button>
    <ul class="wl-people">${items}</ul>`;
}

function renderTrackedMobile(tracked, csrfInput = '', { groupId = null } = {}) {
  if (tracked.length === 0) {
    return `<div class="bg-zinc-900 border border-zinc-800 p-5 text-center text-zinc-400">No tracked characters.</div>`;
  }

  const groupField = groupId != null
    ? `<input type="hidden" name="groupId" value="${groupId}">`
    : '';

  return tracked.map((t) => {
    const added = localTimeTag(t.created_at);
    const safeName = escapeHtml(t.name);
    return `
      <div class="bg-zinc-900 border border-zinc-800 p-5">
        <div class="text-2xl font-semibold">${safeName}</div>
        <div class="text-zinc-400 mb-4">${escapeHtml(t.realm_slug)}</div>
        <div class="flex justify-between items-end gap-3">
          <div>
            <div class="text-xs text-zinc-500 uppercase tracking-wide">Added on</div>
            <div class="text-sm text-zinc-300 mt-0.5">${added}</div>
          </div>
          <form method="post" action="/watchlist/remove" class="shrink-0" data-confirm="Remove ${safeName}?">
            ${csrfInput}
            ${groupField}
            <input type="hidden" name="trackedId" value="${t.id}">
            <button type="submit" class="text-red-400 hover:text-red-300 text-sm px-3 py-1.5 border border-red-400/40 hover:border-red-400">Remove</button>
          </form>
        </div>
      </div>`;
  }).join('');
}

// Static site (leaderboards, json…) · après les routes dynamiques critiques
app.get('/login', (req, res) => {
  const registered = req.query.registered === '1';
  const reset = req.query.reset === '1';
  const error = req.query.error ? String(req.query.error) : '';
  const csrfToken = issueCsrfToken(req, res);
  const csrf = csrfField(csrfToken);
  res.send(pageShell({
    title: 'Log in guez.io',
    backHref: '/',
    cspNonce: res.locals.cspNonce,
    extraHead: renderLoginMfaHead(csrfToken, res.locals.cspNonce),
    body: `
      <div class="max-w-md mx-auto mt-10 p-8 bg-zinc-900 border border-zinc-800 rounded-none">
        ${registered ? `<div class="mb-4 p-3 bg-emerald-900/30 border border-emerald-700 text-emerald-400 text-sm" data-i18n="auth.register.success">Account created successfully. You can now log in.</div>` : ''}
        ${reset ? `<div class="mb-4 p-3 bg-emerald-900/30 border border-emerald-700 text-emerald-400 text-sm">Password updated. You can log in with your new password.</div>` : ''}
        ${error ? `<div class="mb-4 p-3 bg-red-900/30 border border-red-800 text-red-300 text-sm">${escapeHtml(error)}</div>` : ''}
        <h1 class="text-3xl font-bold mb-6" data-i18n="auth.login.title">Log in</h1>
        <form method="post" action="/login">
          ${csrf}
          <label class="block mb-1 text-sm text-zinc-400" data-i18n="auth.login.username">Username</label>
          <input name="username" autocomplete="username" class="w-full bg-black border border-zinc-700 p-3 mb-4 focus:outline-none focus:border-accent" required>
          <label class="block mb-1 text-sm text-zinc-400" data-i18n="auth.login.password">Password</label>
          <input type="password" name="password" autocomplete="current-password" class="w-full bg-black border border-zinc-700 p-3 mb-4 focus:outline-none focus:border-accent" required>
          <label class="flex items-center gap-2 mb-6 text-sm text-zinc-400 cursor-pointer">
            <input type="checkbox" name="remember" value="1" class="accent-accent" checked>
            <span data-i18n="auth.login.remember">Keep me logged in</span>
          </label>
          <button type="submit" class="w-full bg-accent-strong hover:bg-accent py-3 font-medium transition-colors text-zinc-950" data-i18n="auth.login.submit">Log in</button>
        </form>
        ${renderLoginPasskeySection()}
        ${renderBattlenetLoginButton()}
        <p class="mt-4 text-sm text-zinc-400"><a href="/forgot-password" class="text-emerald-400 hover:underline" data-i18n="auth.login.forgot">Forgot password?</a></p>
        <p class="mt-4 text-sm text-zinc-400"><span data-i18n="auth.login.noAccount">Don't have an account?</span> <a href="/register" class="text-emerald-400 hover:underline" data-i18n="auth.login.signupLink">Sign up</a></p>
      </div>`
  }));
});

app.post('/login', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  try {
    checkRateLimit(req, 'login', 5, 15 * 60 * 1000, { account: username });
    const { password } = req.body;
    const rememberMe = true;
    const result = await auth.login(username, password, rememberMe);
    if (result.needsTotp) {
      const challengeId = newChallengeId();
      db.createAuthChallenge(challengeId, result.userId, 'totp_login', { rememberMe }, challengeExpiry());
      setMfaPendingCookie(res, challengeId, req);
      auditAuth('login.totp_required', req, { userId: result.userId, username });
      return res.redirect(303, '/login/2fa');
    }
    setSessionCookie(res, result.sessionId, result.maxAge, req);
    auditAuth('login.success', req, { userId: result.user.id, username: result.user.username });
    return res.redirect(303, '/watchlist');
  } catch (e) {
    auditAuth('login.failure', req, { username, reason: e.message });
    return res.redirect(303, `/login?error=${encodeURIComponent(e.message)}`);
  }
});

app.get('/register', (req, res) => {
  const error = req.query.error ? String(req.query.error) : '';
  const csrfToken = issueCsrfToken(req, res);
  const csrf = csrfField(csrfToken);
  const sessionUser = auth.getUserFromSession(readSessionId(req));
  const user = sessionUser ? db.getUserById(sessionUser.id) : null;
  const cspNonce = res.locals.cspNonce;
  res.send(`<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Sign up guez.io</title>
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  ${renderPasswordGaugeAssets()}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'signup', { csrfInput: csrf })}
    <div class="max-w-3xl mx-auto mt-6 p-8 sm:p-10 bg-zinc-900 border border-zinc-800 rounded-none">
        ${error ? `<div class="mb-4 p-3 bg-red-900/30 border border-red-800 text-red-300 text-sm">${escapeHtml(error)}</div>` : ''}
        <h1 class="text-3xl font-bold mb-2" data-i18n-html="auth.register.hero">LFG, Watchlist &amp; <span class="text-emerald-400">/player</span> <span class="text-zinc-400 text-2xl font-medium">(Raider.io + WCL)</span></h1>
        <p class="text-sm text-zinc-400 mb-5" data-i18n="auth.register.lead">Publish when you want to run keys, find verified players on LFG, and optionally track friends.</p>
        <ul class="text-sm text-zinc-400 space-y-2 mb-6 list-none">
          <li class="flex gap-2"><span class="text-emerald-400 shrink-0">✓</span><span data-i18n-html="auth.register.bullet1">Publish your <strong class="text-zinc-300 font-medium">LFG schedule</strong> (days, times, Push/Chill/Boost) so others know when you want keys</span></li>
          <li class="flex gap-2"><span class="text-emerald-400 shrink-0">✓</span><span data-i18n-html="auth.register.bullet2">Browse <strong class="text-zinc-300 font-medium">LFG</strong> to see verified players&apos; schedules and message them</span></li>
          <li class="flex gap-2"><span class="text-emerald-400 shrink-0">✓</span><span data-i18n-html="auth.register.bullet3">Optionally add characters to your <strong class="text-zinc-300 font-medium">private watchlist</strong> and see their <strong class="text-zinc-300 font-medium">latest timed keys</strong></span></li>
          <li class="flex gap-2"><span class="text-emerald-400 shrink-0">✓</span><span data-i18n-html="auth.register.bullet4"><strong class="text-zinc-300 font-medium">Free.</strong> Sign up with <strong class="text-zinc-300 font-medium">Battle.net</strong> below, or with username/password, then verify a character to unlock LFG. Recovery email optional anytime.</span></li>
          <li class="flex gap-2"><span class="text-emerald-400 shrink-0">✓</span><span data-i18n-html="auth.register.bullet5"><strong class="text-zinc-300 font-medium">/player</strong> brings <strong class="text-zinc-300 font-medium">Raider.io timed keys</strong> and <strong class="text-zinc-300 font-medium">Warcraft Logs fight details</strong> together in one view (DPS with Key % colors, deaths, defensives). <strong class="text-zinc-300 font-medium">Account holders only</strong>; pages may load a bit longer.</span></li>
        </ul>
        <p class="text-xs text-zinc-500 mb-4" data-i18n="auth.register.guestNote">Guests can still browse leaderboards and player profiles, but the combined Raider.io + WCL panel on /player is reserved for signed-in users.</p>
        <p class="text-xs text-zinc-500 mb-6 border-t border-zinc-800 pt-4" data-i18n="auth.register.footer">Verify a WoW character via Battle.net to publish on LFG and contact other players.</p>
        <form method="post" action="/register">
          ${csrf}
          <label class="block mb-1 text-sm text-zinc-400" data-i18n="auth.register.usernameMin">Username (min. 3 characters)</label>
          <input name="username" autocomplete="username" class="w-full bg-black border border-zinc-700 p-3 mb-4 focus:outline-none focus:border-accent" required>
          <label class="block mb-1 text-sm text-zinc-400" data-i18n="auth.register.password">Password (min. 8 characters)</label>
          <input type="password" name="password" id="register-password" autocomplete="new-password" class="w-full bg-black border border-zinc-700 p-3 focus:outline-none focus:border-accent" required>
          ${renderPasswordGaugeMount('register-password')}
          <button type="submit" class="w-full bg-accent-strong hover:bg-accent py-3 font-medium transition-colors mt-6 text-zinc-950" data-i18n="auth.register.submit">Create account</button>
        </form>
        ${renderBattlenetLoginButton({ signup: true })}
        <p class="mt-6 text-sm text-zinc-400"><span data-i18n="auth.register.hasAccount">Already have an account?</span> <a href="/login" class="text-emerald-400 hover:underline" data-i18n="auth.register.loginLink">Log in</a></p>
    </div>
  </div>
  ${renderSiteFooterWrapped(user)}
</body></html>`);
});

app.post('/register', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  try {
    checkRateLimit(req, 'register', 5, 15 * 60 * 1000, { account: username });
    const { password } = req.body;
    const user = await auth.register(username, password);
    const { sessionId, maxAge } = await auth.login(username, password);
    setSessionCookie(res, sessionId, maxAge, req);
    setOnboardingCookie(res, req);
    auditAuth('register.success', req, { userId: user.id, username: user.username });
    try {
      const { notifyAdminsOfNewUser } = require('../lib/push-notifications');
      notifyAdminsOfNewUser(db, user).catch((err) => {
        console.warn('[push-new-user]', err.message);
      });
    } catch (err) {
      console.warn('[push-new-user]', err.message);
    }
    return res.redirect(303, '/profile?registered=1');
  } catch (e) {
    auditAuth('register.failure', req, { username, reason: e.message });
    return res.redirect(303, `/register?error=${encodeURIComponent(e.message)}`);
  }
});

function handleLogout(req, res) {
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  if (sessionId) auth.destroySession(sessionId);
  if (sessionUser) {
    auditAuth('logout', req, { userId: sessionUser.id, username: sessionUser.username });
  }
  clearSessionCookie(res, req);
  res.redirect(303, '/');
}
app.post('/logout', handleLogout);
app.get('/logout', handleLogout);

app.get('/api/me', (req, res) => {
  const sessionId = readSessionId(req);
  const user = auth.getUserFromSession(sessionId);
  res.json({
    user: user ? buildClientAuthUser(user) : null,
    csrfToken: issueCsrfToken(req, res)
  });
});

app.get('/api/my-recent-keys', requireAuth, (req, res) => {
  const data = watchlistRunsForDisplay(loadUserRecentKeys(req.user.id));
  res.json(data || { runs: [], count: 0, tracked: 0 });
});

const WATCHLIST_ERROR_KEYS = {
  'Watchlist group not found.': 'watchlist.error.groupNotFound',
  'This character is already in this watchlist group.': 'watchlist.error.alreadyInGroup',
  'Group name is required.': 'watchlist.error.groupNameRequired',
  'Group name is too long (48 characters max).': 'watchlist.error.groupNameTooLong',
  'You must keep at least one watchlist group.': 'watchlist.error.keepOneGroup'
};

function watchlistErrorI18nKey(message) {
  const text = String(message || '').trim();
  if (!text) return null;
  if (WATCHLIST_ERROR_KEYS[text]) return WATCHLIST_ERROR_KEYS[text];
  const limitMatch = text.match(/^Watchlist limit reached \((.+?) characters max\)\. Remove one to add another\.$/);
  if (limitMatch) return { key: 'watchlist.error.limitReached', vars: { max: limitMatch[1] } };
  return null;
}

function watchlistFlash(query) {
  if (query.ready === '1') {
    return { type: 'ok', key: 'watchlist.flash.ready' };
  }
  if (query.first === 'keys') {
    return { type: 'ok', key: 'watchlist.flash.firstKeys' };
  }
  if (query.added === '1') {
    return { type: 'ok', key: 'watchlist.flash.added' };
  }
  if (query.pending === 'keys') {
    return { type: 'info', key: 'watchlist.flash.pending' };
  }
  if (query.errorKey) {
    let vars = null;
    if (query.errorVars) {
      try { vars = JSON.parse(String(query.errorVars)); } catch { /* ignore */ }
    }
    return { type: 'err', key: String(query.errorKey), vars };
  }
  if (query.error) {
    const mapped = watchlistErrorI18nKey(query.error);
    if (typeof mapped === 'string') return { type: 'err', key: mapped };
    if (mapped && mapped.key) return { type: 'err', key: mapped.key, vars: mapped.vars };
    return { type: 'err', text: String(query.error) };
  }
  return null;
}

function renderWatchlistFlash(msg) {
  if (!msg) return '';
  const cls = msg.type === 'ok'
    ? 'bg-emerald-900/30 border-emerald-700 text-emerald-400'
    : msg.type === 'info'
      ? 'bg-zinc-800/80 border-zinc-600 text-zinc-300'
      : 'bg-red-900/30 border-red-800 text-red-300';
  if (msg.key) {
    const varsAttr = msg.vars ? ` data-i18n-vars='${escapeHtml(JSON.stringify(msg.vars))}'` : '';
    return `<div class="mb-6 p-3 border text-sm ${cls}"><span data-i18n="${escapeHtml(msg.key)}"${varsAttr}>…</span></div>`;
  }
  return `<div class="mb-6 p-3 border text-sm ${cls}">${escapeHtml(msg.text)}</div>`;
}

function watchlistRedirectSuffix(groupId) {
  return groupId != null ? `?group=${groupId}` : '';
}

function watchlistRedirectQuery(groupId, query = '') {
  const base = watchlistRedirectSuffix(groupId);
  if (!query) return `/watchlist${base}`;
  if (base) return `/watchlist${base}&${query}`;
  return `/watchlist?${query}`;
}

function safePlayerReturnTo(raw) {
  const value = String(raw || '').trim();
  if (!value.startsWith('/player/')) return null;
  if (value.length > 220) return null;
  if (value.includes('//') || /[\s?#\\]/.test(value)) return null;
  if (!/^\/player\/[A-Za-z0-9_-]+\/[^/]+$/.test(value)) return null;
  return value;
}

function watchlistAddLocation(req, groupId, query = '') {
  const back = safePlayerReturnTo(req.body && req.body.returnTo);
  if (back) return query ? `${back}?${query}` : back;
  return watchlistRedirectQuery(groupId, query);
}

function watchlistAddedQuery(kind, groupName) {
  const name = String(groupName || '').trim();
  if (!name) return kind;
  return `${kind}&groupName=${encodeURIComponent(name)}`;
}

const WATCHLIST_DEMO_TRACKED = [
  { id: 'demo-aelthas', name: 'Aelthas', realm_slug: 'hyjal' },
  { id: 'demo-mirelle', name: 'Mirelle', realm_slug: 'kirintor' },
  { id: 'demo-khorvyn', name: 'Khorvyn', realm_slug: 'dalaran' }
];

function watchlistDemoRun(name, realm, realmSlug, classId, dungeon, shortName, level, timeDisplay, remaining, completedAt) {
  return {
    player: { name, realm, realmSlug },
    run: {
      dungeon,
      short_name: shortName,
      mythic_level: level,
      timeDisplay,
      time_remaining_display: remaining,
      completed_at: completedAt,
      spec: { class_id: classId }
    }
  };
}

function buildWatchlistDemoRecent() {
  return {
    generatedAt: '2026-10-03T18:00:00Z',
    updatedAt: '2026-10-03T18:00:00Z',
    runs: [
      watchlistDemoRun('Aelthas', 'Hyjal', 'hyjal', 10, 'Altar of Fangs', 'AOF', 16, '28:12 / 31:00', '+2:48', '2026-10-03T16:10:00Z'),
      watchlistDemoRun('Mirelle', 'Kirin Tor', 'kirintor', 5, 'Temple of Sethraliss', 'TOS', 17, '30:40 / 33:00', '+2:20', '2026-10-03T14:40:00Z'),
      watchlistDemoRun('Khorvyn', 'Dalaran', 'dalaran', 1, 'Murder Row', 'MR', 16, '31:05 / 34:00', '+2:55', '2026-10-03T12:05:00Z'),
      watchlistDemoRun('Aelthas', 'Hyjal', 'hyjal', 10, 'Den of Nalorakk', 'DON', 15, '27:18 / 30:00', '+2:42', '2026-10-02T21:15:00Z')
    ]
  };
}

app.get('/watchlist', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const sessionUser = auth.getUserFromSession(readSessionId(req));
  const demo = !sessionUser;
  const user = demo ? null : db.getUserById(sessionUser.id);
  if (!demo && !user) {
    return res.redirect('/login?error=Please+log+in+to+continue');
  }
  if (!demo && readOnboardingCookie(req) && !user.email && !db.getBattlenetLinkByUserId(user.id)) {
    return res.redirect(303, '/profile?setup=required');
  }
  if (!demo && user.email && readOnboardingCookie(req)) {
    clearOnboardingCookie(res, req);
  }
  const csrf = csrfField(issueCsrfToken(req, res));
  const grouped = demo ? false : hasWatchlistGroups(user);
  let activeGroupId = null;
  let groups = [];
  if (grouped) {
    const resolved = resolveActiveWatchlistGroup(user, req.query.group);
    groups = resolved.groups;
    activeGroupId = resolved.activeGroupId;
  }
  const tracked = demo
    ? WATCHLIST_DEMO_TRACKED
    : (grouped
      ? (activeGroupId != null
        ? db.getTrackedCharacters(user.id, { groupId: activeGroupId })
        : db.getAllTrackedCharacters(user.id))
      : db.getTrackedCharacters(user.id));
  const allRecent = demo ? null : watchlistRunsForDisplay(loadUserRecentKeys(user.id));
  const userRecent = demo
    ? buildWatchlistDemoRecent()
    : (grouped ? filterRecentKeysForTracked(allRecent, tracked) : allRecent);
  const flash = demo ? '' : renderWatchlistFlash(watchlistFlash(req.query));
  const watchlistCount = tracked.length;
  const watchlistMax = demo ? watchlistCount : watchlistMaxForUser(user);
  const atWatchlistLimit = demo || grouped ? false : isAtWatchlistLimit(watchlistCount, watchlistMax);
  const addFormDisabled = atWatchlistLimit ? 'disabled' : '';
  const addFormExtra = atWatchlistLimit
    ? 'opacity-50 pointer-events-none'
    : '';
  // Add form needs a group: selected group, or first group when viewing "All".
  const addTargetGroupId = grouped
    ? (activeGroupId != null ? activeGroupId : (groups[0] && groups[0].id))
    : null;
  const groupField = grouped && addTargetGroupId != null
    ? `<input type="hidden" name="groupId" value="${addTargetGroupId}">`
    : '';
  const trackedCountLabel = demo
    ? `<span class="text-zinc-500 font-normal" data-i18n="demo.userOnly.sample">Sample</span>`
    : (grouped
      ? (activeGroupId != null
        ? `<span class="text-zinc-500 font-normal" data-i18n="watchlist.group.trackedCount" data-i18n-vars='${escapeHtml(JSON.stringify({ count: watchlistCount }))}'>(${watchlistCount} in this group)</span>`
        : `<span class="text-zinc-500 font-normal" data-i18n="watchlist.group.trackedCountAll" data-i18n-vars='${escapeHtml(JSON.stringify({ count: watchlistCount }))}'>(${watchlistCount} total)</span>`)
      : `<span class="text-zinc-500 font-normal">(${watchlistCount} of ${watchlistMaxLabel(watchlistMax)})</span>`);
  const groupsTabsHtml = grouped ? renderWatchlistGroupTabs(groups, activeGroupId, csrf) : '';
  const groupsManageHtml = grouped && activeGroupId != null
    ? renderWatchlistGroupManage(activeGroupId, groups, csrf)
    : '';

  const csrfToken = issueCsrfToken(req, res);
  const cspNonce = res.locals.cspNonce;
  const authScript = demo ? '' : inlineScript(cspNonce, `window.__GUEZ_AUTH__=${JSON.stringify({
    user: {
      id: user.id,
      username: user.username,
      avatarUrl: avatarUrl(user),
      hasEmail: Boolean(user.email),
      isAdmin: isAdmin(user)
    },
    csrfToken
  })};`);
  const showBnetPromo = demo ? false : shouldShowBnetPromo(user, db);

  res.send(`<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Watchlist guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>
    body { background: #0a0a0a; }
    .table-row:hover { background: rgba(255, 255, 255, 0.03) !important; }
    .wl-layout {
      display: grid;
      grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
      gap: 14px;
      align-items: start;
    }
    .wl-panel {
      background: #0e0e10;
      border: 1px solid #1a1a1e;
      min-width: 0;
    }
    .wl-panel__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      border-bottom: 1px solid #1a1a1e;
    }
    .wl-panel__head h2 {
      margin: 0;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #8a8a8a;
    }
    .wl-panel__meta { color: #5c5c5c; font-size: 12px; text-align: right; }
    .wl-add {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 10px 12px;
      border-bottom: 1px solid #1a1a1e;
    }
    .wl-add input {
      flex: 1 1 88px;
      min-width: 0;
      width: auto;
      height: 34px;
      background: #0b0b0b;
      border: 1px solid #2e2e2e;
      color: #f0f0f0;
      padding: 0 8px;
      font-size: 13px;
    }
    .wl-add input:focus { outline: none; border-color: #8a8a8a; }
    .wl-add button {
      height: 34px;
      padding: 0 12px;
      border: 1px solid #2e2e2e;
      background: #0b0b0b;
      color: #f0f0f0;
      font-size: 13px;
      cursor: pointer;
    }
    .wl-add button:hover { border-color: #8a8a8a; }
    .wl-limit, .wl-hint {
      margin: 0;
      padding: 8px 12px 0;
      color: #5c5c5c;
      font-size: 12px;
      line-height: 1.4;
    }
    .wl-limit { color: #fbbf24; padding-bottom: 8px; }
    .wl-all, .wl-person {
      appearance: none;
      width: 100%;
      border: 0;
      background: transparent;
      text-align: left;
      cursor: pointer;
      font: inherit;
    }
    .wl-all {
      display: block;
      padding: 8px 12px;
      color: #8a8a8a;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .wl-people {
      list-style: none;
      margin: 0;
      padding: 0 0 6px;
      scrollbar-width: thin;
      scrollbar-color: #3a3a3a transparent;
    }
    .wl-people::-webkit-scrollbar { width: 8px; }
    .wl-people::-webkit-scrollbar-track { background: transparent; }
    .wl-people::-webkit-scrollbar-thumb {
      background: #3a3a3a;
      border-radius: 8px;
      border: 2px solid #0e0e10;
    }
    .wl-people::-webkit-scrollbar-thumb:hover { background: #5c5c5c; }
    .wl-person-row { display: flex; align-items: center; gap: 2px; padding-right: 4px; }
    .wl-person {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 1px;
      min-width: 0;
      flex: 1;
      padding: 7px 8px 7px 12px;
    }
    .wl-person__name { font-size: 13px; font-weight: 600; line-height: 1.2; }
    .wl-person__realm { color: #5c5c5c; font-size: 11px; font-weight: 400; }
    .wl-remove {
      appearance: none;
      border: 0;
      background: transparent;
      color: #5c5c5c;
      font-size: 11px;
      cursor: pointer;
      padding: 6px;
      flex-shrink: 0;
    }
    .wl-remove:hover { color: #f87171; }
    body:has(.guez-rail) .wl-roster .watchlist-char-filter {
      height: auto !important;
      display: flex !important;
      align-items: flex-start;
      justify-content: flex-start;
      padding: 7px 8px 7px 12px !important;
      background: transparent !important;
      border: 0 !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      font-size: inherit !important;
      font-weight: inherit !important;
      letter-spacing: inherit !important;
      text-transform: none !important;
    }
    body:has(.guez-rail) .wl-roster .wl-all.watchlist-char-filter {
      display: block !important;
      padding: 8px 12px !important;
      color: #8a8a8a !important;
      font-size: 12px !important;
      font-weight: 600 !important;
      letter-spacing: 0.04em !important;
      text-transform: uppercase !important;
    }
    body:has(.guez-rail) .wl-roster .wl-person.watchlist-char-filter.watchlist-char-filter-active,
    body:has(.guez-rail) .wl-roster .wl-all.watchlist-char-filter.watchlist-char-filter-active {
      background: #242424 !important;
      border-color: transparent !important;
      box-shadow: inset 2px 0 0 #f0f0f0 !important;
      color: inherit !important;
    }
    body:has(.guez-rail) .wl-roster .wl-all.watchlist-char-filter.watchlist-char-filter-active {
      color: #f0f0f0 !important;
    }
    body:has(.guez-rail) .wl-roster .wl-person.watchlist-char-filter.watchlist-char-filter-active .wl-person__realm {
      color: #9a9a9a !important;
    }
    .wl-keys__scroll { overflow-x: auto; }
    .wl-keys__cards { display: none; }
    .wl-roster { position: relative; }
    .wl-roster-toggle {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    label.wl-panel__head { width: 100%; box-sizing: border-box; cursor: default; }
    .wl-panel__side { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
    .wl-roster-chevron {
      display: none;
      width: 8px;
      height: 8px;
      border-right: 1.5px solid #8a8a8a;
      border-bottom: 1.5px solid #8a8a8a;
      transform: rotate(45deg);
      flex: 0 0 auto;
    }
    .wl-roster:has(#wl-roster-toggle:checked) .wl-roster-chevron { transform: rotate(225deg); margin-top: 4px; }
    .wl-roster-toggle:focus-visible + .wl-panel__head { outline: 1px solid #8a8a8a; outline-offset: -1px; }
    .wl-run {
      background: #0e0e10;
      border: 1px solid #1a1a1e;
      padding: 14px 14px 12px;
      min-width: 0;
    }
    .wl-run__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }
    .wl-run__who { min-width: 0; }
    .wl-run__name { font-size: 1.25rem; font-weight: 650; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wl-run__realm { color: #8a8a8a; font-size: 13px; margin-top: 2px; }
    .wl-run__when { color: #5c5c5c; font-size: 12px; text-align: right; flex: 0 0 auto; max-width: 46%; }
    .wl-run__dung { display: flex; align-items: center; gap: 10px; min-width: 0; margin-bottom: 14px; }
    .wl-run__dung img { width: 36px; height: 36px; flex: 0 0 auto; }
    .wl-run__dung-text { min-width: 0; flex: 1 1 auto; }
    .wl-run__dung-name { font-size: 15px; font-weight: 600; color: #f0f0f0; line-height: 1.25; }
    .wl-run__abbr { color: #5c5c5c; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; margin-top: 2px; }
    .wl-run__level { font-size: 1.75rem; font-weight: 700; line-height: 1; color: #34d399; flex: 0 0 auto; }
    .wl-run__stats { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
    .wl-run__lbl { font-size: 11px; letter-spacing: 0.05em; text-transform: uppercase; color: #5c5c5c; }
    .wl-run__time { margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 14px; color: #d4d4d8; }
    .wl-run__stat-end { text-align: right; }
    .wl-run__rem { margin-top: 3px; font-size: 1.15rem; font-weight: 700; color: #6ee7b7; }
    .wl-run__links { margin-top: 12px; padding-top: 10px; border-top: 1px solid #1a1a1e; display: flex; justify-content: flex-end; }
    .wl-keys table { width: 100%; min-width: 680px; border-collapse: collapse; }
    .wl-keys th, .wl-keys td { border-right: 0 !important; text-align: left !important; }
    .wl-keys thead th {
      padding: 8px 10px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      color: #5c5c5c;
      border-bottom: 1px solid #1a1a1e;
    }
    .wl-keys thead.border-zinc-800,
    .wl-keys tr.border-zinc-800,
    .wl-keys .divide-zinc-800 > :not([hidden]) ~ :not([hidden]) {
      border-color: #1a1a1e;
    }
    .wl-keys td { padding: 8px 10px; font-size: 13px; vertical-align: middle; }
    .wl-keys .flex.items-center { justify-content: flex-start !important; }
    .wl-empty { margin: 0; padding: 28px 16px; text-align: center; color: #8a8a8a; font-size: 13px; }
    .wl-empty--compact { padding: 16px 12px; text-align: left; }
    .wl-empty__hint { display: block; margin-top: 6px; color: #5c5c5c; font-size: 12px; }
    @media (min-width: 861px) {
      .wl-people { max-height: calc(100vh - 240px); overflow: auto; }
      .wl-roster-toggle { display: none; }
    }
    @media (max-width: 860px) {
      .wl-layout { grid-template-columns: 1fr; }
      .wl-keys__scroll { display: none; }
      .wl-keys__cards { display: grid; grid-template-columns: 1fr; gap: 10px; padding: 10px; }
      .wl-roster-chevron { display: block; }
      label.wl-panel__head { cursor: pointer; }
      .wl-roster:not(:has(#wl-roster-toggle:checked)) .wl-roster-body { display: none; }
    }
    ${WATCHLIST_GROUPS_CSS}
    ${AUTH_LINK_CSS}
    ${SITE_LOGO_CSS}
    ${SITE_FOOTER_CSS}
    ${ACTIVITY_NOTIFICATIONS_CSS}
    ${WATCHLIST_ADD_LOADING_CSS}
    ${showBnetPromo ? renderBnetFeaturePromoStyles() : ''}
  </style>
  ${renderRunExternalLinkStyles()}
  <link rel="stylesheet" href="/vendor/slot-text/style.css">
  ${renderActivityNotificationsAssets()}
  ${renderFooterScrollAssets()}
  ${renderFormConfirmAssets()}
  ${authScript}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
    ${renderSiteHeader(user, 'watchlist', { csrfInput: csrf })}
    ${demo ? renderUserOnlyDemoBanner() : ''}
    ${renderWclMaintenanceBanner()}

    <div class="guez-page-head">
      <div class="guez-page-head__main">
        <h1 data-i18n="watchlist.title">Watchlist</h1>
      </div>
      ${renderWatchlistNotifyToggle(user)}
    </div>
    ${flash}
    ${showBnetPromo ? renderBnetPromoBlock(user, db) : ''}
    ${groupsTabsHtml}
    ${groupsManageHtml}

    <div class="wl-layout">
      <section class="wl-panel wl-roster" id="add-character"${!demo && !tracked.length ? ' data-piix="lurk" data-piix-at=".8"' : ''}>
        <input type="checkbox" id="wl-roster-toggle" class="wl-roster-toggle">
        <label class="wl-panel__head" for="wl-roster-toggle">
          <h2 data-i18n="watchlist.tracked">Tracked characters</h2>
          <span class="wl-panel__side">
            <span class="wl-panel__meta">${trackedCountLabel}</span>
            <span class="wl-roster-chevron" aria-hidden="true"></span>
          </span>
        </label>
        <div class="wl-roster-body" id="wl-roster-body">
        ${demo
    ? `<p class="wl-hint"><a href="/register" class="text-emerald-400 hover:underline" data-i18n="demo.userOnly.cta">Create a free account</a></p>`
    : `<form id="watchlist-add-form" method="post" action="/watchlist/add" class="wl-add ${addFormExtra}">
          ${csrf}
          ${groupField}
          <input name="name" data-i18n-placeholder="watchlist.namePh" placeholder="Name" ${addFormDisabled} required>
          <input name="realm" data-i18n-placeholder="watchlist.realmPh" placeholder="Realm" ${addFormDisabled} required>
          <button type="submit" ${addFormDisabled}><span data-i18n="watchlist.add">Add</span></button>
        </form>`}
        ${!demo && atWatchlistLimit ? '<p class="wl-limit" data-i18n="watchlist.limitReached">Limit reached. Remove a character to add another.</p>' : ''}
        ${renderWatchlistRoster(tracked, userRecent, csrf, activeGroupId, { demo })}
        </div>
      </section>
      <section class="wl-panel wl-keys">
        <div class="wl-panel__head">
          <h2 data-i18n="watchlist.recentKeys">Recent Keys</h2>
          <span class="wl-panel__meta">${renderRecentKeysUpdatedMeta(userRecent)}</span>
        </div>
        ${userRecent?.runs?.length
    ? `<div class="wl-keys__cards">${renderRecentRunsCards(userRecent, { demo })}</div>
        <div class="wl-keys__scroll">${renderRecentRunsTable(userRecent, { demo })}</div>`
    : recentRunsEmptyHtml()}
      </section>
    </div>
    ${renderSiteFooter(user)}
  </div>
  ${LOCAL_DATETIME_SCRIPT}
  ${demo ? '' : '<script src="/assets/watchlist-notify-toggle.js?v=20260820wl-notify" defer></script>'}
  <script src="/assets/watchlist-interactions.js?v=20261007season2" data-season="${ACTIVE_SEASON_ID}" defer></script>
  ${demo ? '' : '<script type="module" src="/assets/watchlist-cta-motion.js?v=20260709"></script>'}
  ${demo ? '' : renderWatchlistAddLoadingOverlay()}
  ${!demo && !tracked.length ? '<script src="/assets/anim/guez-anim.js?v=20261024a" defer></script>' : ''}
</body></html>`);
});

async function handleWatchlistAdd(req, res) {
  const name = (req.body.name || '').trim();
  const realm = (req.body.realm || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const userId = req.user.id;
  const user = db.getUserById(userId);
  const grouped = hasWatchlistGroups(user);
  let groupId = null;
  if (grouped) {
    groupId = parseInt(req.body.groupId, 10);
    if (!db.getWatchlistGroup(userId, groupId)) {
      return res.redirect(watchlistAddLocation(req, null, 'errorKey=watchlist.error.groupNotFound'));
    }
  }
  if (!name || !realm) return res.redirect(watchlistAddLocation(req, groupId));

  const watchlistMax = watchlistMaxForUser(user);
  const tracked = grouped
    ? db.getTrackedCharacters(userId, { groupId })
    : db.getTrackedCharacters(userId);
  const alreadyTracked = grouped
    ? Boolean(db.getTrackedCharacterInGroup(userId, groupId, name, realm))
    : Boolean(db.getLegacyTrackedCharacter(userId, name, realm));
  if (alreadyTracked) {
    return res.redirect(watchlistAddLocation(req, groupId, 'errorKey=watchlist.error.alreadyInGroup'));
  }
  if (!grouped && isAtWatchlistLimit(tracked.length, watchlistMax)) {
    const max = watchlistMaxLabel(watchlistMax);
    return res.redirect(watchlistAddLocation(req, groupId, `errorKey=watchlist.error.limitReached&errorVars=${encodeURIComponent(JSON.stringify({ max }))}`));
  }

  try {
    const verified = await verifyCharacterExists(name, realm);
    const beforeCount = tracked.length;
    db.addTrackedCharacter(userId, verified.name, verified.realmSlug, groupId);

    const chars = grouped ? db.getAllTrackedCharacters(userId) : db.getTrackedCharacters(userId);
    const username = user.username;
    const { runWithWclUsageSource } = require('../lib/wcl-api-usage');
    void runWithWclUsageSource('watchlist:live-refresh', () => refreshUserRecentKeys(DATA_DIR, userId, username, chars)).catch((err) => {
      console.error(`[watchlist] background refresh failed user=${userId}:`, err.message);
    });

    const addedGroupName = grouped && groupId != null
      ? (db.getWatchlistGroup(userId, groupId)?.name || '')
      : '';

    if (beforeCount === 0) {
      return res.redirect(watchlistAddLocation(req, groupId, watchlistAddedQuery('first=keys', addedGroupName)));
    }

    if (hasInstantWatchlistRefresh(user)) {
      return res.redirect(watchlistAddLocation(req, groupId, watchlistAddedQuery('added=1', addedGroupName)));
    }

    return res.redirect(watchlistAddLocation(req, groupId, watchlistAddedQuery('pending=keys', addedGroupName)));
  } catch (e) {
    const mapped = watchlistErrorI18nKey(e.message);
    if (typeof mapped === 'string') {
      return res.redirect(watchlistAddLocation(req, groupId, `errorKey=${encodeURIComponent(mapped)}`));
    }
    if (mapped && mapped.key) {
      return res.redirect(watchlistAddLocation(req, groupId, `errorKey=${encodeURIComponent(mapped.key)}&errorVars=${encodeURIComponent(JSON.stringify(mapped.vars))}`));
    }
    return res.redirect(watchlistAddLocation(req, groupId, `error=${encodeURIComponent(e.message)}`));
  }
}

function handleWatchlistRemove(req, res) {
  const trackedId = parseInt(req.body.trackedId, 10);
  const groupId = parseInt(req.body.groupId, 10);
  if (trackedId) db.removeTrackedCharacter(req.user.id, trackedId);
  res.redirect(watchlistRedirectQuery(Number.isFinite(groupId) ? groupId : null));
}

function requireWatchlistGroups(req, res, next) {
  const user = db.getUserById(req.user.id);
  if (!hasWatchlistGroups(user)) return res.redirect('/watchlist');
  next();
}

function watchlistGroupErrorRedirect(groupId, message) {
  const mapped = watchlistErrorI18nKey(message);
  if (typeof mapped === 'string') {
    return watchlistRedirectQuery(groupId, `errorKey=${encodeURIComponent(mapped)}`);
  }
  if (mapped && mapped.key) {
    return watchlistRedirectQuery(groupId, `errorKey=${encodeURIComponent(mapped.key)}&errorVars=${encodeURIComponent(JSON.stringify(mapped.vars))}`);
  }
  return watchlistRedirectQuery(groupId, `error=${encodeURIComponent(message)}`);
}

app.post('/watchlist/groups/create', requireAuth, requireWatchlistGroups, (req, res) => {
  try {
    const groupId = db.createWatchlistGroup(req.user.id, req.body.name);
    res.redirect(`/watchlist?group=${groupId}`);
  } catch (e) {
    res.redirect(watchlistGroupErrorRedirect(null, e.message));
  }
});

app.post('/watchlist/groups/rename', requireAuth, requireWatchlistGroups, (req, res) => {
  const groupId = parseInt(req.body.groupId, 10);
  try {
    db.renameWatchlistGroup(req.user.id, groupId, req.body.name);
    res.redirect(`/watchlist?group=${groupId}`);
  } catch (e) {
    res.redirect(watchlistGroupErrorRedirect(groupId, e.message));
  }
});

app.post('/watchlist/groups/delete', requireAuth, requireWatchlistGroups, (req, res) => {
  const groupId = parseInt(req.body.groupId, 10);
  try {
    db.deleteWatchlistGroup(req.user.id, groupId);
    // After delete, return to the "All" view.
    res.redirect('/watchlist');
  } catch (e) {
    res.redirect(watchlistGroupErrorRedirect(groupId, e.message));
  }
});

app.post('/watchlist/add', requireAuth, handleWatchlistAdd);
app.post('/watchlist/remove', requireAuth, handleWatchlistRemove);
app.get('/my-setup', requireAuth, (req, res) => res.redirect('/watchlist'));
app.get(['/cles', '/cles/', '/cles/index.html'], (req, res) => res.redirect(301, '/watchlist'));
app.post('/my-setup/add', requireAuth, handleWatchlistAdd);
app.post('/my-setup/remove', requireAuth, handleWatchlistRemove);

function requireAdmin(req, res, next) {
  if (!isAdmin(req.user)) return res.status(403).send('Forbidden');
  next();
}

function renderStatsPage(user, siteLabel, csrfInput = '', csrfToken = '', cspNonce = '') {
  const raw = fs.readFileSync(path.join(ROOT, 'stats/index.html'), 'utf8');
  const header = `    ${renderSiteHeader(user, 'admin', { siteLabel, csrfInput })}
    ${renderAdminToolsNav(user, 'stats')}
    <p class="text-zinc-400 text-base mb-1">Unique IP visits. Private dashboard.</p>
    <p class="text-zinc-500 text-sm mb-4">Heures selon le fuseau de votre navigateur • compteurs réinitialisés à minuit (serveur) • bots exclus</p>
    <div class="flex justify-end mb-2">
      <button type="button" id="stats-reload-btn"
              class="inline-flex items-center gap-2 px-4 py-2 text-sm border border-zinc-700 hover:border-accent text-zinc-400 hover:text-accent transition-colors">
        <i class="fa-solid fa-sync"></i><span>Reload</span>
      </button>
    </div>`;

  const html = raw
    .replace(
      /<!-- STATS_HEADER_BEGIN -->[\s\S]*?<!-- STATS_HEADER_END -->/,
      `<!-- STATS_HEADER_BEGIN -->\n${header}\n    <!-- STATS_HEADER_END -->`
    )
    .replace('</style>', `${AUTH_LINK_CSS}\n${SITE_LOGO_CSS}\n${SITE_FOOTER_CSS}\n${ACTIVITY_NOTIFICATIONS_CSS}\n${ADMIN_TOOLS_CSS}</style>`)
    .replace(
      '  </div>\n\n  <script src="/js/local-datetime.js',
      `    ${renderSiteFooter(user)}\n  </div>\n\n  <script src="/js/local-datetime.js`
    )
    .replace('</head>', `${renderActivityNotificationsAssets()}\n${renderFooterScrollAssets()}\n${renderFormConfirmAssets()}\n${inlineScript(cspNonce, `window.__GUEZ_AUTH__=${JSON.stringify({
      user: {
        id: user.id,
        username: user.username,
        avatarUrl: avatarUrl(user),
        hasEmail: Boolean(user.email),
        isAdmin: isAdmin(user)
      },
      csrfToken
    })};`)}\n</head>`)
    .replace(/<title>Stats [^<]+<\/title>/, `<title>Stats ${siteLabel}</title>`);
  return tagInlineScriptsWithNonce(html, cspNonce);
}

// Stats dashboard tab removed from Admin tools; keep a redirect for old bookmarks.
app.get('/stats', requireAuth, requireAdmin, (_req, res) => {
  res.redirect(302, '/admin/users');
});

app.get('/visits-dashboard.json', requireAuth, requireAdmin, (req, res) => {
  const file = path.join(ROOT, 'visits-dashboard.json');
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Not found' });
  res.sendFile(file);
});

app.get('/api/user-visits-summary', requireAuth, requireAdmin, (req, res) => {
  const users = db.getUsersActivitySummary().map((user) => ({
    ...user,
    last_seen_at: sqliteUtcToIso(user.last_seen_at),
    recentVisits: (user.recentVisits || []).map((visit) => ({
      ...visit,
      visited_at: sqliteUtcToIso(visit.visited_at)
    }))
  }));
  res.json({ users, browserTimezoneHint: 'Client should format timestamps with Intl using the browser timezone.' });
});

registerProfileRoutes(app, { DATA_DIR, requireAuth, checkRateLimit, errorPage, pageShell });
// 2026-10-31 tabs-cleanup : onglets admin Audit, Web3 et Welcome retirés (plus utilisés). Les anciennes URL
// répondent 302 (no-store, rien en cache navigateur) vers / AVANT les routes d'origine (audit-routes, admin, /welcome),
// dont le code est conservé tel quel (aucune suppression sans accord). La redirection ne compte pas comme une visite
// (skipPageVisit). Les API /api/audit/*, /api/welcome-*, /welcome/v2-live et ?welcome ne changent pas.
app.get(['/audit', '/admin/web3', '/welcome'], (req, res) => {
  res.locals.skipPageVisit = true;
  res.set('Cache-Control', 'no-store').redirect(302, '/');
});
registerAdminRoutes(app, { DATA_DIR, requireAuth, checkRateLimit });
// 2026-10-24 preview admin polices auto-hébergées (/admin/previews/fonts) : rendu du leaderboard réutilisé.
app.locals.guezRenderLeaderboardPage = renderLeaderboardPage;
// 2026-10-20 onglet admin « Chantiers » (/admin/previews + brouillon récap M+), see AGENTS.md
require('./admin-previews').registerAdminPreviewsRoutes(app, { db, requireAuth, adminPageShell: require('./admin').adminPageShell });
registerAuditRoutes(app, { DATA_DIR, requireAuth });
registerSiteEventsRoutes(app);
// 2026-10-27 perf-monitor : mesures de chargement (beacon /api/perf + sonde 5 min) et push admin « Latence anormale ».
const perfMonitor = require('../lib/perf-monitor');
{
  const pushLib = require('../lib/push-notifications');
  perfMonitor.init({
    db,
    notify: { anomaly: pushLib.notifyAdminsOfPerfAnomaly, recovery: pushLib.notifyAdminsOfPerfRecovery }
  });
}
require('./perf-routes').registerPerfRoutes(app);
registerFavoritesRoutes(app, { db, ROOT, DATA_DIR, requireAuth, issueCsrfToken });
registerPlayerRoutes(app, {
  ROOT,
  DATA_DIR,
  requireAuth,
  db,
  issueCsrfToken,
  getSessionUser: sessionUserForClient
});
registerWclBenchRoutes(app, {
  ROOT,
  requireAuth,
  getSessionUser: sessionUserForClient,
  issueCsrfToken,
  assertValidCsrf
});
registerTwitchRoutes(app, { ROOT, DATA_DIR });
registerTwitchPageRoutes(app, { db, getSessionUser: sessionUserForClient, ROOT, DATA_DIR });
registerPushRoutes(app, { db, requireAuth });
registerDiscordRoutes(app, { db });
registerWidgetRoutes(app);
registerTwitchExtRoutes(app);

function sessionUserForClient(req) {
  const sessionId = readSessionId(req);
  const user = auth.getUserFromSession(sessionId);
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    avatarUrl: avatarUrl(user),
    hasEmail: Boolean(user.email),
    isAdmin: isAdmin(user)
  };
}

registerDiscordGuideRoutes(app, { db, getSessionUser: sessionUserForClient, checkRateLimit });
registerContactRoutes(app, { db, getSessionUser: sessionUserForClient, checkRateLimit });
registerLegalRoutes(app, { db, getSessionUser: sessionUserForClient });
registerChangelogRoutes(app, { db, getSessionUser: sessionUserForClient });
// 2026-10-19 noindex article previews (/news/preview/:id), see AGENTS.md
require('./news-preview-routes').registerNewsPreviewRoutes(app, { db, getSessionUser: sessionUserForClient });
// 2026-10-20 aperçu non public « Activité FR en Mythique+ » (/stats/activite-mplus), see AGENTS.md
require('./mplus-activity-preview').registerMplusActivityPreviewRoutes(app, { db, getSessionUser: sessionUserForClient });
registerNewsRoutes(app, { db, getSessionUser: sessionUserForClient });
registerRioRoutes(app, { db, requireAuth });
registerBattlenetRoutes(app, { ROOT, requireAuth, errorPage });
registerAvailabilityRoutes(app, { requireAuth, checkRateLimit });
registerPrivateMessageRoutes(app, { requireAuth, checkRateLimit });
registerUserBlockRoutes(app, { requireAuth, checkRateLimit });
registerRoadmapRoutes(app, { requireAuth, ROOT });
registerUsefulLinksRoutes(app, { db, getSessionUser: sessionUserForClient });
registerMfaRoutes(app, {
  requireAuth,
  checkRateLimit,
  pageShell,
  issueCsrfToken,
  csrfField
});

function twitchLiveClientPayload(regionId = 'fr') {
  const summaryPath = twitchLiveSummaryPath(DATA_DIR, regionId);
  let summary = readTwitchLiveSummaryFile(summaryPath);
  if (!summary && regionId === 'fr') {
    const legacyPath = path.join(DATA_DIR, 'twitch-live-summary.json');
    summary = readTwitchLiveSummaryFile(legacyPath);
  }
  if (!summary) return null;
  return {
    liveCount: summary.liveCount,
    liveEntries: summary.liveEntries,
    liveCharacters: summary.liveCharacters,
    updatedAt: summary.updatedAt || null
  };
}

function twitchLiveLabelText(liveCount) {
  const count = Number(liveCount) || 0;
  return count === 1 ? '1 live on Twitch' : `${count} live on Twitch`;
}

function clientIp(req) {
  return req.ip || req.connection?.remoteAddress || 'unknown';
}

function renderWelcomeModalAssets(csrfToken, cspNonce = '', user = null, opts = {}) {
  const payload = { csrfToken };
  if (opts.forcePreview && userCanAccess(user, 'welcome_preview')) payload.forcePreview = true;
  // 2026-10-09 : welcome v2 (server/welcome-v2.js) : interrupteur data/welcome-v2.on, aperçus ?welcome=v2 (admins) et /welcome/v2-live.
  const welcomeV2Assets = welcomeV2Head(payload, { dataDir: DATA_DIR, canPreview: userCanAccess(user, 'welcome_preview'), live: Boolean(opts.v2Live) });
  return `${welcomeV2Assets}
  <link rel="stylesheet" href="/vendor/slot-text/style.css">
  <link rel="stylesheet" href="/assets/landing-kit.css?v=20261024fonts">
  <link rel="stylesheet" href="/assets/welcome-modal.css?v=20261024fonts">
  <script src="/assets/landing-kit.js?v=20261114rankings2" defer></script>
  <script type="module" src="/assets/auth-signup-motion.js"></script>
  ${inlineScript(cspNonce, `window.__GUEZ_WELCOME__=${JSON.stringify(payload)};`)}
  <script src="/assets/welcome-modal.js?v=20261009noip" defer></script>`;
}

// 2026-10-24 tri du classement : ?tri=gain24h rendu côté serveur (pas de flash). Le CSS lit #content-0[data-lb-sort].
function applyLeaderboardSortSsr(html, req) {
  if (!req || !req.query || req.query.tri !== 'gain24h') return html;
  return html
    .replace('<div id="content-0" class="lb-first-load" data-lb-sort="default">', '<div id="content-0" class="lb-first-load" data-lb-sort="gain24h">')
    .replace('<th id="lb-score-header" class="text-center py-4" aria-sort="descending">', '<th id="lb-score-header" class="text-center py-4" aria-sort="none">')
    .replace('<th id="gain-24h-header" class="w-28 text-center py-4" aria-sort="none">', '<th id="gain-24h-header" class="w-28 text-center py-4" aria-sort="descending">')
    .replace('data-lb-sort-set="default" aria-pressed="true"', 'data-lb-sort-set="default" aria-pressed="false"')
    .replace('data-lb-sort-set="gain24h" aria-pressed="false"', 'data-lb-sort-set="gain24h" aria-pressed="true"');
}

// Le gabarit est immuable entre deux écritures : éviter sa lecture/décodage à chaque requête.
let leaderboardTemplateCache = null;
function readLeaderboardTemplate() {
  const file = path.join(ROOT, 'leaderboard/index.html');
  const stat = fs.statSync(file);
  const stamp = `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  if (leaderboardTemplateCache?.stamp !== stamp) {
    leaderboardTemplateCache = { stamp, html: fs.readFileSync(file, 'utf8') };
  }
  return leaderboardTemplateCache.html;
}

async function renderLeaderboardPage(req, res, regionId = 'fr') {
  const regionConfig = getLeaderboardRegionClientConfig(regionId);
  if (!regionConfig) {
    res.status(404).send('Leaderboard region not found.');
    return null;
  }

  const { season, fromArchivePath, fromPreviewPath } = resolveSeasonFromRequest(req);
  const template = readLeaderboardTemplate();
  const raw = applyLeaderboardSortSsr(season.id === ACTIVE_SEASON_ID && regionId === 'fr'
    ? renderRankingsPagination(template) : template, req);
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  const user = sessionUser ? db.getUserById(sessionUser.id) : null;
  const s2PreviewUnlocked = isGuezioPreviewUser(user);
  const seasonPayload = seasonClientPayload(season.id, {
    fromArchivePath,
    fromPreviewPath,
    s2PreviewUnlocked
  });
  const boardsPayload = clientBoardsForSeason(season.id);
  const clientUser = sessionUserForClient(req);
  const csrfToken = issueCsrfToken(req, res);
  const logoHref = fromArchivePath ? '/s1' : (fromPreviewPath ? '/s2' : '/');
  const headerBlock = renderSiteHeader(user, 'leaderboard', {
    authAreaId: 'auth-area',
    csrfInput: csrfField(csrfToken),
    logoHref
  });
  const cspNonce = res.locals.cspNonce;
  const authScript = inlineScript(cspNonce, `window.__GUEZ_AUTH__=${JSON.stringify({ user: clientUser, csrfToken })};`);
  const regionScript = inlineScript(cspNonce, `window.__GUEZ_LEADERBOARD_REGION__=${JSON.stringify(regionConfig)};`);
  const seasonScript = inlineScript(cspNonce, `window.__GUEZ_SEASON__=${JSON.stringify(seasonPayload)};`);
  const boardsScript = inlineScript(cspNonce, `window.__GUEZ_BOARDS__=${JSON.stringify(boardsPayload)};`);
  const specIconsScript = inlineScript(cspNonce, `window.__GUEZ_SPEC_ICONS__=${JSON.stringify(specIconsClientPayload())};`);
  const twitchPayload = twitchLiveClientPayload(regionId);
  const twitchScript = twitchPayload
    ? inlineScript(cspNonce, `window.__GUEZ_TWITCH_LIVE__=${JSON.stringify(twitchPayload)};`)
    : '';
  const siteAccessScript = inlineScript(cspNonce, `window.__GUEZ_SITE_ACCESS__=${JSON.stringify(clientSiteAccessPayload())};`);
  let rioTiersScript = '';
  let preloadedRioTiers = null;
  try {
    const rioTiers = await fetchRioScoreTiers();
    if (isValidRioTiers(rioTiers)) {
      preloadedRioTiers = rioTiers;
      rioTiersScript = inlineScript(cspNonce, `window.__GUEZ_RIO_TIERS__=${JSON.stringify(rioTiers)};`);
    }
  } catch (err) {
    console.warn('[leaderboard] Rio score tiers preload failed', err);
  }
  const showBnetPromo = shouldShowBnetPromo(user, db);
  const bnetPromoBlock = showBnetPromo ? renderBnetPromoBlock(user, db) : '';
  const bnetPromoStyles = showBnetPromo ? renderBnetFeaturePromoStyles() : '';

  const welcomeAssets = renderWelcomeModalAssets(csrfToken, cspNonce, user, { v2Live: Boolean(res.locals && res.locals.welcomeV2Live) });
  // 2026-10-09 (welcome v2 fast + no-ip) : overlay pré-rendu dans le HTML pour s'afficher avant le leaderboard.
  // Injecté pour TOUT invité (aucune session) sur / quand l'interrupteur est actif, sans ?welcome / ?modal (ceux-là
  // gardent le chemin client). Plus de filtre IP : le script noncé en début de <body> retire l'overlay avant la
  // première peinture si localStorage guez-welcome-seen est déjà posé (aucun flash).
  let welcomeV2Prerender = '';
  if (!sessionUser && (req.path === '/' || req.path === '/index.html') && !(res.locals && res.locals.welcomeV2Live)
    && req.query.welcome === undefined && req.query.modal === undefined
    && isWelcomeV2On(DATA_DIR)) {
    welcomeV2Prerender = await welcomeV2PrerenderBlock({ nonce: cspNonce, inlineScript });
  }
  const faviconHtml = renderFaviconLinkFromRequest(req);
  let html = raw
    .replace(/<!-- SITE_HEADER_BEGIN -->[\s\S]*?<!-- SITE_HEADER_END -->/, `<!-- SITE_HEADER_BEGIN -->\n    ${headerBlock}\n    <!-- SITE_HEADER_END -->`)
    .replace('<!-- BNET_PROMO_SLOT -->', bnetPromoBlock)
    .replace('</head>', `<style>${SITE_LOGO_CSS}\n${SITE_FOOTER_CSS}\n${ACTIVITY_NOTIFICATIONS_CSS}${bnetPromoStyles ? `\n${bnetPromoStyles}` : ''}</style>\n${renderActivityNotificationsAssets()}\n${renderFooterScrollAssets()}\n${renderFormConfirmAssets()}\n${welcomeAssets}\n${authScript}\n${regionScript}\n${seasonScript}\n${boardsScript}\n${specIconsScript}\n${twitchScript}\n${siteAccessScript}\n${rioTiersScript}\n</head>`)
    .replace(/<!-- SITE_FOOTER_BEGIN -->[\s\S]*?<!-- SITE_FOOTER_END -->/, `<!-- SITE_FOOTER_BEGIN -->\n    ${renderSiteFooter(user)}\n    <!-- SITE_FOOTER_END -->`);
  if (welcomeV2Prerender) html = html.replace(/<body[^>]*>/, (m) => `${m}\n${welcomeV2Prerender}`);
  // Safari A2HS reads apple-touch-icon from server HTML (cookie-selected theme)
  if (html.includes('id="guez-apple-touch-icon"')) {
    html = html
      .replace(/<link rel="icon" id="guez-icon-svg"[^>]*>/, '')
      .replace(/<link rel="icon" id="guez-icon-png"[^>]*>/, '')
      .replace(/<link rel="icon" id="guez-icon-png-192"[^>]*>/, '')
      .replace(/<link rel="apple-touch-icon" id="guez-apple-touch-icon"[^>]*>/, '')
      .replace(/<link rel="apple-touch-icon" sizes="180x180"[^>]*>/g, '')
      .replace(/<link rel="manifest" id="guez-pwa-manifest"[^>]*>/, '')
      .replace(/<script src="\/assets\/pwa-icon-theme\.js[^"]*"[^>]*><\/script>/, '')
      .replace(/<script>window\.__GUEZ_PWA_ICON__=.*?<\/script>/, '')
      .replace(/<meta name="apple-mobile-web-app-capable"[^>]*>/g, '')
      .replace(/<meta name="apple-mobile-web-app-status-bar-style"[^>]*>/g, '')
      .replace(/<meta name="mobile-web-app-capable"[^>]*>/g, '')
      .replace(/<meta name="theme-color"[^>]*>/g, '')
      .replace(/<meta name="apple-mobile-web-app-title"[^>]*>/g, '');
  }
  html = html.replace('</head>', `${faviconHtml}\n</head>`);
  // 2026-10-08 : toolbar + cut-offs header rendus côté serveur (fix flash de l'ancienne UI).
  if (canRenderRoles(boardsPayload)) {
    let cutoffsInnerHtml = null;
    if (seasonPayload.isActive && !fromArchivePath && !fromPreviewPath) {
      let timer = null;
      try {
        const cutoffs = await Promise.race([
          fetchSeasonCutoffs('eu'),
          new Promise((resolve) => { timer = setTimeout(() => resolve(null), 800); })
        ]);
        if (cutoffs) {
          cutoffsInnerHtml = renderEuCutoffsInnerHtml({
            top01: getTop01CutoffScore(cutoffs),
            top1: getTop1CutoffScore(cutoffs),
            tiers: preloadedRioTiers,
            seasonSlug: seasonPayload.rioSlug || seasonPayload.id,
            lang: /(?:^|;\s*)guez_lang=fr(?:;|$)/.test(req.headers.cookie || '') ? 'fr' : 'en'
          });
        }
      } catch (err) {
        console.warn('[leaderboard] cutoffs preload failed', err && err.message);
      } finally {
        clearTimeout(timer);
      }
    }
    html = renderLeaderboardToolbarSsr(html, { boardsPayload, nonce: cspNonce, cutoffsInnerHtml });
  }
  if (twitchPayload) {
    html = html.replace(
      '<span id="twitch-live-global-label">Live on Twitch: …</span>',
      `<span id="twitch-live-global-label">${escapeHtml(twitchLiveLabelText(twitchPayload.liveCount))}</span>`
    );
    if (twitchPayload.liveCount > 0) {
      html = html.replace(
        'id="twitch-live-global-btn" class="text-xs px-3 py-1.5 border border-zinc-700 text-zinc-400',
        'id="twitch-live-global-btn" class="text-xs px-3 py-1.5 border border-zinc-700 text-zinc-400 has-live'
      );
    }
  }
  return tagInlineScriptsWithNonce(html, cspNonce);
}

async function serveLeaderboard(req, res) {
  try {
    const html = await renderLeaderboardPage(req, res, 'fr');
    if (html) res.type('html').send(html);
  } catch (err) {
    console.error('[leaderboard]', err);
    res.status(500).send('Leaderboard unavailable.');
  }
}

function renderLandingPage(req, res) {
  const raw = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  const user = sessionUser ? db.getUserById(sessionUser.id) : null;
  const csrfToken = issueCsrfToken(req, res);
  const authNav = renderLandingAuthNav(user, csrfField(csrfToken));
  const cspNonce = res.locals.cspNonce;
  const langScript = inlineScript(cspNonce, 'window.__GUEZ_LANDING_LANG__="en";');
  const clientUser = sessionUserForClient(req);
  const landingAuthScript = clientUser
    ? inlineScript(cspNonce, `window.__GUEZ_AUTH__=${JSON.stringify({ user: clientUser, csrfToken })};`)
    : '';
  const landingNotifyAssets = clientUser ? renderActivityNotificationsAssets() : renderPwaRefreshAssets();
  const welcomeAssets = renderWelcomeModalAssets(csrfToken, cspNonce, user);
  const html = raw
    .replace(/<!-- LANDING_AUTH_BEGIN -->[\s\S]*?<!-- LANDING_AUTH_END -->/, authNav)
    .replace(/<!-- LANDING_LANG_BEGIN -->[\s\S]*?<!-- LANDING_LANG_END -->/, langScript)
    .replace('</head>', `<style>${AUTH_LINK_CSS}\n${SITE_LOGO_CSS}${clientUser ? `\n${ACTIVITY_NOTIFICATIONS_CSS}` : ''}</style>\n${landingNotifyAssets}\n${renderFooterScrollAssets()}\n${renderFormConfirmAssets()}\n${welcomeAssets}\n${landingAuthScript}\n</head>`);
  return tagInlineScriptsWithNonce(html, cspNonce);
}

function serveLanding(req, res) {
  res.type('html').send(renderLandingPage(req, res));
}

function renderWelcomePage(req, res) {
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  const user = sessionUser ? db.getUserById(sessionUser.id) : null;
  const csrfToken = issueCsrfToken(req, res);
  const clientUser = sessionUserForClient(req);
  const cspNonce = res.locals.cspNonce;
  const welcomeAssets = renderWelcomeModalAssets(csrfToken, cspNonce, user, { forcePreview: true });
  const authScript = clientUser
    ? inlineScript(cspNonce, `window.__GUEZ_AUTH__=${JSON.stringify({ user: clientUser, csrfToken })};`)
    : '';
  const notifyAssets = clientUser ? renderActivityNotificationsAssets() : renderPwaRefreshAssets();

  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Welcome · guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>
    body { background: #0a0a0a; }
    ${AUTH_LINK_CSS}
    ${SITE_LOGO_CSS}
    ${SITE_FOOTER_CSS}
    ${clientUser ? ACTIVITY_NOTIFICATIONS_CSS : ''}
    .welcome-page-shell { margin: 0 auto; padding: 0.5rem 0 2rem; }
    .welcome-page-shell .welcome-modal__panel { width: 100%; max-height: none; }
    .welcome-page-tools {
      margin-top: 1.75rem;
      padding-top: 1.25rem;
      border-top: 1px solid #27272a;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      align-items: stretch;
    }
    .welcome-page-tools__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .welcome-page-tool-btn,
    .welcome-page-tool-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0.45rem 0.75rem;
      border: 1px solid #3f3f46;
      background: #09090b;
      font-size: 0.8125rem;
      color: #d4d4d8;
      text-decoration: none;
      transition: border-color 0.15s ease, color 0.15s ease;
    }
    .welcome-page-tool-btn { cursor: pointer; }
    .welcome-page-tool-btn:hover,
    .welcome-page-tool-link:hover { border-color: #52525b; color: #f4f4f5; }
    .welcome-page-tool-link--accent { border-color: rgba(167, 139, 250, 0.45); color: #c4b5fd; }
    .welcome-page-tool-link--accent:hover { border-color: rgba(167, 139, 250, 0.7); color: #ddd6fe; }
    .welcome-page-note {
      margin: 0.35rem 0 0;
      font-size: 0.75rem;
      line-height: 1.55;
      color: #52525b;
    }
    .welcome-page-note code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.92em;
      color: #71717a;
    }
    .welcome-page-back { display: block; margin-top: 1.5rem; text-align: center; font-size: 0.875rem; color: #a1a1aa; text-decoration: none; transition: color 0.15s ease; }
    .welcome-page-back:hover { color: var(--guez-accent); }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
  </style>
  ${notifyAssets}
  ${renderFooterScrollAssets()}
  ${welcomeAssets}
  ${authScript}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
    ${renderSiteHeader(user, 'welcome', { csrfInput: csrfField(csrfToken) })}
    <div class="welcome-page-shell" id="welcome-page">
      <div class="welcome-modal__panel">
        <div class="welcome-modal__copy">
          <h2 class="welcome-modal__title" id="welcome-page-title" data-i18n-html="welcome.title">French M+, <span>right here.</span></h2>
          <p class="welcome-modal__lead" id="welcome-page-lead" data-i18n-html="welcome.lead">
            Hourly <strong>French-realm Mythic+ rankings</strong>. If someone on the board is live, they show up in the
            <span class="welcome-modal__twitch">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11.64 5.5H9.5V11h2.14V5.5zm5.14 0h-2.14V11h2.14V5.5zM4.5 2 2 4.5v15h5.25V22h2.75l2.5-2.5h3.86L21 15.36V2H4.5zm14.25 11.86L16.36 16H12l-2.5 2.5V16H6.75V4.5h12v9.36z"/></svg>
              <span>Twitch</span>
            </span>
            strip: click a name to watch. Wowhead <strong>news in French</strong>, and a player search.
          </p>
          <p class="welcome-modal__sub" id="welcome-page-sub" data-i18n-html="welcome.sub">
            <strong>No account:</strong> browse rankings, player pages and news.<br><strong>Free account:</strong> follow your characters, star players, post LFG hours to find a group, and open Warcraft Logs (DPS, deaths, defensives) on /player.
          </p>
          <a href="/register" class="welcome-modal__signup auth-signup-cta" id="welcome-page-signup">
            <span class="auth-signup-label" aria-hidden="true"></span>
            <span class="sr-only" data-i18n="welcome.signup">Sign up</span>
          </a>
        </div>
        <div class="welcome-modal__mock" id="welcome-page-mock" aria-hidden="true"></div>
      </div>
      <div class="welcome-page-tools">
        <div class="welcome-page-tools__actions">
          <button type="button" class="welcome-page-tool-btn" id="welcome-page-preview-modal" data-i18n="welcome.previewModal">Preview popup</button>
          <a href="/?welcome" class="welcome-page-tool-link welcome-page-tool-link--accent" data-i18n="welcome.previewLeaderboard">Preview on leaderboard</a>
        </div>
        <p class="welcome-page-note" data-i18n-html="welcome.editHint">Edit copy in <code>assets/i18n.js</code> (<code>welcome.*</code>), layout in <code>assets/welcome-modal.js</code>, styles in <code>assets/welcome-modal.css</code>.</p>
      </div>
      <a href="/" class="welcome-page-back" data-i18n="welcome.pageBack">← Back to leaderboard</a>
    </div>
    ${renderSiteFooter(user)}
  </div>
  ${inlineScript(cspNonce, `(function () {
    function mountMock() {
      var host = document.getElementById('welcome-page-mock');
      if (!host || typeof window.guezMountWelcomeShots !== 'function') return;
      window.guezMountWelcomeShots(host);
    }
    function initMotion() {
      var root = document.getElementById('welcome-page');
      if (!root) return;
      var run = function () { return window.guezAuthSignupMotion?.init?.(root); };
      if (run()) return;
      var n = 0;
      var timer = window.setInterval(function () {
        n += 1;
        if (run() || n > 50) window.clearInterval(timer);
      }, 40);
    }
    function boot() {
      mountMock();
      initMotion();
      document.getElementById('welcome-page-preview-modal')?.addEventListener('click', function () {
        if (typeof window.guezWelcomePreview === 'function') {
          window.guezWelcomePreview();
          return;
        }
        var tries = 0;
        var wait = window.setInterval(function () {
          tries += 1;
          if (typeof window.guezWelcomePreview === 'function') {
            window.clearInterval(wait);
            window.guezWelcomePreview();
          } else if (tries > 80) {
            window.clearInterval(wait);
          }
        }, 50);
      });
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  })();`)}
</body></html>`;
}

function serveWelcome(req, res) {
  res.type('html').send(renderWelcomePage(req, res));
}

app.get('/api/rio-score-tiers', async (_req, res) => {
  try {
    const tiers = await fetchRioScoreTiers();
    if (!isValidRioTiers(tiers)) {
      return res.status(503).json({ error: 'Rio score tiers unavailable.' });
    }
    res.json(tiers);
  } catch (err) {
    console.error('[rio-score-tiers]', err);
    res.status(500).json({ error: 'Failed to load Rio score tiers.' });
  }
});

// 2026-10-22 : état Warcraft Logs (sonde cachée, 1 appel WCL / 5 min max, lib/wcl-status.js).
const { startWclStatusMonitor, getWclStatus } = require('../lib/wcl-status');
startWclStatusMonitor();
app.get('/api/wcl-status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getWclStatus());
});

app.get('/api/season-cutoffs', async (_req, res) => {
  try {
    const cutoffs = await fetchSeasonCutoffs('eu');
    const top01 = getTop01CutoffScore(cutoffs);
    const top1 = getTop1CutoffScore(cutoffs);
    if (top01 == null && top1 == null) {
      return res.status(503).json({ error: 'Season cutoffs unavailable.' });
    }
    res.json({ top01, top1 });
  } catch (err) {
    console.error('[season-cutoffs]', err);
    res.status(500).json({ error: 'Failed to load season cutoffs.' });
  }
});

app.get('/api/welcome-state', (req, res) => {
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  if (req.query.force === '1') {
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    if (userCanAccess(user, 'welcome_preview')) return res.json({ show: true });
  }
  // Logged-in accounts never get the first-visit welcome popup.
  if (sessionUser) return res.json({ show: false });
  // 2026-10-09 (no-ip) : plus de filtre IP ; « déjà vu » = localStorage guez-welcome-seen côté navigateur seulement.
  res.json({ show: true });
});

// 2026-10-09 (no-ip) : no-op conservé pour les anciens scripts en cache (n'enregistre plus rien, plus d'IP).
app.post('/api/welcome-dismiss', (req, res) => {
  res.status(204).end();
});

function redirectWithQuery(req, res, targetPath) {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect(301, targetPath + qs);
}

// 2026-10-08 : aperçus de welcome (publics, noindex, hors menu) : /welcome/previews, /welcome/v1…v4 (server/welcome-previews.js)
require('./welcome-previews').registerWelcomePreviewRoutes(app, { db, getSessionUser: sessionUserForClient, twitchLiveClientPayload, ROOT });
// 2026-10-09 : welcome v2 : GET /api/welcome-v2 (fragment) + /welcome/v2-live (aperçu public noindex). Interrupteur : data/welcome-v2.on
require('./welcome-v2').registerWelcomeV2Routes(app, { ROOT, twitchLiveClientPayload, serveLeaderboard });
// 2026-10-09 : /welcome (aperçu admin) affiche la v2 (leaderboard + overlay v2 ouvert, fermeture sans marquer vu) quand data/welcome-v2.on est présent ; sinon l ancien aperçu.
app.get(['/welcome', '/welcome/'], featureGate('welcome_preview'), (req, res, next) => {
  if (isWelcomeV2On(DATA_DIR)) {
    res.setHeader('X-Robots-Tag', 'noindex');
    res.locals.welcomeV2Live = true;
    return serveLeaderboard(req, res, next);
  }
  return serveWelcome(req, res);
});
// Même visibilité publique que les fichiers JSON existants ; page limitée à 1000 joueurs.
app.get('/api/leaderboard-rankings', (req, res) => {
  const { getRankingsPageBody } = require('../lib/leaderboard-lookup');
  res.set('Cache-Control', 'public, max-age=30');
  res.type('json').send(getRankingsPageBody(ROOT, {
    offset: req.query.offset, limit: req.query.limit,
    query: req.query.query, sort: req.query.sort
  }));
});

app.get('/', serveLeaderboard);
app.get('/index.html', serveLeaderboard);

function requireGuezioS2Preview(req, res, next) {
  if (ACTIVE_SEASON_ID === SEASON_MN_2) {
    const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    return res.redirect(302, `/${qs}`);
  }
  const sessionId = readSessionId(req);
  const sessionUser = auth.getUserFromSession(sessionId);
  const user = sessionUser ? db.getUserById(sessionUser.id) : null;
  if (userCanAccess(user, 's2_preview')) {
    res.setHeader('Cache-Control', 'no-store');
    return next();
  }
  if (!user) return res.redirect('/login?error=Please+log+in+to+continue');
  return res.status(404).end();
}

// S1 is a backend archive only (seasons/season-mn-1/). Not served publicly.
app.get(['/s1', '/s1/', '/s1/index.html'], (_req, res) => res.status(404).end());

// Season 2 preview (guezio only) until cutover flips ACTIVE to S2
app.get(['/s2', '/s2/'], requireGuezioS2Preview, serveLeaderboard);
app.get('/s2/index.html', requireGuezioS2Preview, serveLeaderboard);

// /s1/watchlist and /s1/player: same handlers, season resolved from path (archive S1 scores).
// Availability (/lfg) stays global (user-managed schedules).
app.get(['/s1/watchlist', '/s1/watchlist/'], (_req, res) => res.status(404).end());
app.get('/s1/player/:realmSlug/:name', (_req, res) => res.status(404).end());

app.get(['/s2/watchlist', '/s2/watchlist/'], requireGuezioS2Preview, (req, res) => {
  req.url = '/watchlist' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '');
  return app.handle(req, res);
});
app.get('/s2/player/:realmSlug/:name', requireGuezioS2Preview, (req, res) => {
  req.url = `/player/${encodeURIComponent(req.params.realmSlug)}/${encodeURIComponent(req.params.name)}`;
  req.originalSeasonPath = `/s2/player/${req.params.realmSlug}/${req.params.name}`;
  return app.handle(req, res);
});

app.get(['/de', '/de/', '/leaderboard/de', '/leaderboard/de/'], (req, res) => redirectWithQuery(req, res, '/'));
app.get(['/leaderboard', '/leaderboard/'], (req, res) => redirectWithQuery(req, res, '/'));
app.get(['/leaderboard/new-badge-demos', '/leaderboard/new-badge-demos/'], (_req, res) => {
  res.sendFile(path.join(ROOT, 'tools/all-spec-new-demos.html'));
});
app.get(['/landing-page', '/landing-page/'], (_req, res) => res.redirect(301, '/'));

// Dynamic PWA manifest (icon theme from cookie / ?icon=)
// Use /api/… so nginx proxies to node (static /manifest.webmanifest is not proxied).
const {
  resolvePwaIconThemeFromRequest,
  buildPwaManifest
} = require('../lib/pwa-icon-themes');
app.get(['/api/pwa-manifest', '/manifest.webmanifest', '/manifest.json'], (req, res) => {
  const themeId = resolvePwaIconThemeFromRequest(req);
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.json(buildPwaManifest(themeId));
});

// Static files en dernier (ne pas écraser /login, /watchlist, etc.)
// 2026-09-30: the static fallback serves the whole source tree (ROOT). Never let it
// hand out secrets, source, docs, VCS or backups, even if a proxy rule changes.
const INTERNAL_STATIC_RE = /^\/(?:backend|server|config|data|lib|scripts|node_modules)(?:\/|$)|\/\.(?!well-known(?:\/|$))|\.(?:md|markdown|orig|old|swp|tmp|env|ini|log|sql|sqlite3?|db|pem|key|sh)$|\.bak[^/]*$|~$|^\/package(?:-lock)?\.json$/i;
app.use((req, res, next) => {
  let p = req.path;
  try { p = decodeURIComponent(p); } catch { return res.status(400).end(); }
  if (INTERNAL_STATIC_RE.test(p)) return res.status(404).send('Not found');
  return next();
});
app.use(express.static(ROOT));

// 2026-10-24 : vraie page 404 (404.html, Bitbug Piixpal) pour les routes HTML inconnues proxifiées par nginx
// (/lfg/xxx, /admin/xxx...). /api/* et les requêtes sans Accept text/html gardent le 404 Express par défaut.
const NOT_FOUND_PAGE = path.join(ROOT, '404.html');
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.path === '/api' || req.path.startsWith('/api/')) return next();
  // Seulement les navigations (Accept contient explicitement text/html) : un fetch() en Accept */* garde le 404 Express par défaut.
  if (!/\btext\/html\b/i.test(String(req.headers.accept || ''))) return next();
  res.status(404);
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(NOT_FOUND_PAGE, (err) => {
    if (err && !res.headersSent) res.type('text/plain').send('Not found');
  });
});

readLeaderboardTemplate();
require('../lib/leaderboard-lookup').warmLeaderboardCache(ROOT);

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[guez.io auth] http://127.0.0.1:${PORT}`);
  perfMonitor.startTimers();
  console.log('  Routes: /login /register /watchlist /profile /profile/battlenet /auth/battlenet /lfg /admin /stats /player /forgot-password /api/me /api/favorites /api/availability /api/user-visits-summary /api/rio-score-tiers /api/discord/interactions');
  fetchRioScoreTiers().catch((err) => {
    console.warn('[rio-score-tiers] Warmup failed', err);
  });
});
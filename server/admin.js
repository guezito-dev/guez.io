const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const auth = require('./auth');
const db = require('./db');
const {
  avatarUrl,
  escapeHtml,
  userAvatarHtml,
  renderSiteHeader,
  renderSiteFooter,
  SITE_FOOTER_CSS,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  ACTIVITY_NOTIFICATIONS_CSS,
  FAVICON_LINK,
  isAdmin,
  renderActivityNotificationsAssets,
  renderFooterScrollAssets,
  renderAdminToolsNav,
  ADMIN_TOOLS_CSS
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
// 2026-10-08 : /admin → Notifications push (préférences push de l'admin)
const { registerAdminPushRoutes, renderAdminPushSection, ADMIN_PUSH_CSS } = require('./admin-push');
// 2026-10-27 perf-monitor : section « Performance » (temps de chargement par onglet)
const { renderPerfSection } = require('./admin-perf');
const { releaseSuspectContactMessage, contactNotifyMode } = require('./contact-routes');
const { readSessionId } = require('./session-cookie');
const { inlineScript, renderFormConfirmAssets } = require('../lib/csp');
const { auditAuth } = require('../lib/security-audit');
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { loadWowNewsStore, isArticlePublicReady } = require('../lib/wow-news-store');
const {
  getNewsPublishMonitorForAdmin,
  channelLabel: newsPipelineChannelLabel
} = require('../lib/news-pipeline-monitor');
const {
  listNewsDiscordWebhooks,
  addNewsDiscordWebhook,
  updateNewsDiscordWebhook,
  deleteNewsDiscordWebhook,
  sendLatestNewsToDiscord,
  sendDailyNewsRecapToDiscord,
  parseWebhookChannelsFromBody,
  defaultWebhookChannels,
  MAX_WEBHOOKS
} = require('../lib/news-discord-webhook');
const {
  listPendingNewsWebhookRequests,
  listAllNewsWebhookRequests,
  approveNewsWebhookRequest,
  rejectNewsWebhookRequest
} = require('../lib/discord-news-webhook-requests');
const {
  listPendingWatchlistWebhookRequests,
  listAllWatchlistWebhookRequests,
  approveWatchlistWebhookRequest,
  rejectWatchlistWebhookRequest
} = require('../lib/discord-watchlist-webhook-requests');
const { sendLatestMamytwinkToDiscord } = require('../lib/mamytwink-discord');
const { summarize: summarizeDiscordStats } = require('../lib/discord-stats');
const { fetchDiscordBotGuilds } = require('../lib/discord-interactions');
const {
  WATCHLIST_MAX_DEFAULT,
  WATCHLIST_MAX_ADMIN_CEILING,
  watchlistMaxForUser,
  hasWatchlistGroups,
  watchlistMaxLabel,
  watchlistMaxDescription,
  parseAdminWatchlistMaxInput
} = require('./watchlist-limits');
const { playerPagePath } = require('../lib/player-profile');
const { renderSpecIcon } = require('../lib/board-icons');
const { resolveSpecIdByNames } = require('../lib/spec-meta');
const BOARDS = require('../backend/config/boards');
const { classColorForClassId } = require('../lib/private-message-notifications');
const { getAdminWclUsageReport, formatHourKeyLabel, getRecentPlayerPanelLoads } = require('../lib/wcl-api-usage');
const {
  getLlmUsageReport,
  formatTokens: formatLlmTokens,
  formatUsd: formatLlmUsd,
  purposeLabel: llmPurposeLabel
} = require('../lib/llm-usage');
const {
  fetchWclRateLimitData,
  wclTierLabelFromLimit,
  wclQuotaUsageRatio
} = require('../lib/wcl-rate-limit');
const {
  dayKeyInStatsTz,
  summarizeEventsForDay,
  summarizeEventsForRange,
  summarizeDiscordGuideForDay,
  summarizeDiscordGuideForRange
} = require('../lib/site-events');
const {
  loadDiscoveryStore,
  loadLowRioDailyRecap,
  removeAsideEntry,
  MIN_SCORE: FR_STREAMER_MIN_SCORE,
  LOW_RIO_THRESHOLD: FR_STREAMER_LOW_RIO
} = require('../lib/rio-fr-streaming');
const {
  listDynamicPrimaryOverrides,
  assignStreamerPrimaryCharacter,
  removePrimaryOverride
} = require('../lib/twitch-live-overrides');
const { SEASON: LIVE_SEASON } = require('../config/seasons');
const { fetchRioScoreTiers, rioScoreColor } = require('../lib/rio-score');
const { RIO_ICON, renderGuezPlayerLink } = require('../lib/player-external-links');
const {
  DISCORD_WATCHLIST_ADMIN_CSS,
  BT_GUEZ_QUEUE_SCRIPT,
  renderDiscordWatchlistAdminBody,
  renderDiscordBotGuildsSection
} = require('./admin-discord-watchlist');
const {
  parseDiscordWatchlistFilterForm,
  saveDiscordWatchlistFilterSettings,
  resetDiscordWatchlistFilterSettings
} = require('../lib/discord-watchlist-filters');
const {
  sendDiscordWatchlistFilterTest,
  sendQueuedGuezRunToBlueTeam,
  ignoreQueuedGuezRun
} = require('../lib/discord-watchlist-notify');
const {
  addWatchlistDiscordWebhook,
  updateWatchlistDiscordWebhook,
  deleteWatchlistDiscordWebhook,
  parseWatchlistWebhookForm,
  listWatchlistDiscordWebhooks
} = require('../lib/discord-watchlist-webhooks');
const {
  FR_EXCEPTIONS_ADMIN_CSS,
  renderAdminFrExceptionsBody
} = require('./admin-fr-exceptions');
const {
  addFrRegionException,
  removeFrRegionException
} = require('../lib/fr-region-exceptions');
const {
  ACCESS_ADMIN_CSS,
  ACCESS_FILTER_SCRIPT,
  renderAdminSiteAccessBody
} = require('./admin-site-access');
const {
  WEB3_ADMIN_CSS,
  renderAdminWeb3Body
} = require('./admin-web3');
const {
  addSpotlightEntry,
  removeSpotlightEntry,
  setFeatureAudiences,
  resetSpotlightsToDefaults,
  isGuezioUser
} = require('../lib/site-access');
const { renderFavoritesMonitorBody } = require('./admin-favoris');
const {
  renderWatchlistMonitorBody,
  renderWatchlistMonitorOverview,
  WATCHLIST_MONITOR_FILTER_SCRIPT
} = require('./admin-watchlists');
const {
  PERSONAS,
  applyPreviewPersona,
  landingPathForPersona,
  personaNeedsOnboardingCookie
} = require('../lib/preview-sandbox');
const {
  setPreviewPersonaCookie,
  clearPreviewPersonaCookie,
  readPreviewPersona
} = require('../lib/preview-request');
const {
  setOnboardingCookie,
  clearOnboardingCookie,
  sessionCookieOptions
} = require('./session-cookie');

const BOARD_LABELS = Object.fromEntries(BOARDS.map((b) => [b.id, b.label]));
const ADMIN_STATS_TIMEZONE = 'Asia/Dubai';
const ROOT_DIR = path.join(__dirname, '..');

/** Admin private-message vault: unlocked only after personal archive PIN (same as Messages vault). */
const ADMIN_PM_VAULT_TTL_MS = 30 * 60 * 1000;
const adminPmVaultUnlocked = new Map(); // key -> expiresAtMs

function adminPmVaultKey(req) {
  const userId = Number(req.user?.id);
  const sessionId = readSessionId(req) || '';
  if (!Number.isFinite(userId) || userId < 1 || !sessionId) return null;
  return `${userId}:${sessionId}`;
}

function isAdminPmVaultUnlocked(req) {
  const key = adminPmVaultKey(req);
  if (!key) return false;
  const exp = adminPmVaultUnlocked.get(key);
  if (!exp) return false;
  if (Date.now() > exp) {
    adminPmVaultUnlocked.delete(key);
    return false;
  }
  // Sliding TTL while browsing unlocked admin PM pages
  adminPmVaultUnlocked.set(key, Date.now() + ADMIN_PM_VAULT_TTL_MS);
  return true;
}

function markAdminPmVaultUnlocked(req) {
  const key = adminPmVaultKey(req);
  if (!key) return false;
  adminPmVaultUnlocked.set(key, Date.now() + ADMIN_PM_VAULT_TTL_MS);
  return true;
}

function clearAdminPmVaultUnlocked(req) {
  const key = adminPmVaultKey(req);
  if (key) adminPmVaultUnlocked.delete(key);
}

function renderAdminPmVaultLock(csrf, { hasPin, errorText = '' } = {}) {
  const err = errorText
    ? `<div class="mb-4 p-3 border border-red-800 bg-red-900/30 text-red-300 text-sm">${escapeHtml(errorText)}</div>`
    : '';
  if (!hasPin) {
    // No explanatory copy (user request): overview title only + empty state.
    return err || '';
  }
  return `
    <section class="max-w-xl">
      ${err}
      <form method="post" action="/admin/messages/unlock" class="space-y-3" autocomplete="off">
        ${csrf}
        <label class="sr-only" for="admin-pm-vault-pin">Code</label>
        <div class="flex flex-wrap items-center gap-2">
          <input
            type="password"
            id="admin-pm-vault-pin"
            name="pin"
            required
            minlength="4"
            maxlength="64"
            autocomplete="current-password"
            class="min-w-[12rem] flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
            placeholder="Code"
          >
          <button type="submit" class="rounded-md bg-accent-strong hover:bg-accent text-sm font-medium px-4 py-2.5 text-zinc-950">Unlock</button>
        </div>
      </form>
    </section>`;
}

function formatDubaiDateTime(date) {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: ADMIN_STATS_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

function boardLabel(boardId) {
  return BOARD_LABELS[boardId] || boardId || ' · ';
}

function adminFlash(query) {
  if (query.ok === 'logout') return { type: 'ok', text: 'All sessions revoked for this user.' };
  if (query.ok === 'password') return { type: 'ok', text: 'Password updated. User must log in again.' };
  if (query.ok === 'delete') return { type: 'ok', text: 'User account deleted.' };
  if (query.ok === 'avatar') return { type: 'ok', text: 'Profile picture removed.' };
  if (query.ok === 'cooldown') return { type: 'ok', text: 'Username change cooldown reset.' };
  if (query.ok === 'tracked') return { type: 'ok', text: 'Tracked character removed.' };
  if (query.ok === 'watchlist-limit') return { type: 'ok', text: 'Watchlist limit updated.' };
  if (query.ok === 'contact-released') return { type: 'ok', text: 'Message libéré : mail envoyé.' };
  if (query.ok === 'contact-moved') return { type: 'ok', text: 'Message libéré : remis dans la boîte normale, sans mail ni notification.' };
  if (query.ok === 'contact-deleted') return { type: 'ok', text: 'Message suspect supprimé.' };
  if (query.ok === 'webhook-added') return { type: 'ok', text: 'Webhook Discord ajouté.' };
  if (query.ok === 'webhook-updated') return { type: 'ok', text: 'Webhook Discord mis à jour.' };
  if (query.ok === 'webhook-deleted') return { type: 'ok', text: 'Webhook Discord supprimé.' };
  if (query.ok === 'webhook-tested') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Test envoyé : 3 dernières news.${extra}` };
  }
  if (query.ok === 'webhook-recap') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Récap news du jour envoyé.${extra}` };
  }
  if (query.ok === 'webhook-mamytwink') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Test Mamytwink envoyé : 3 dernières news.${extra}` };
  }
  if (query.ok === 'discord-filters') return { type: 'ok', text: 'Filtres Discord watchlist enregistrés. Le prochain cron les applique.' };
  if (query.ok === 'discord-reset') return { type: 'ok', text: 'Filtres Discord watchlist réinitialisés (tous niveaux, WCL si possible).' };
  if (query.ok === 'discord-tested') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Test Discord watchlist envoyé.${extra}` };
  }
  if (query.ok === 'bt-guez-sent') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Run de Guez envoyée sur Blue TEAM.${extra}` };
  }
  if (query.ok === 'bt-guez-resent') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Run de Guez renvoyée sur Blue TEAM (renvoi forcé).${extra}` };
  }
  if (query.ok === 'bt-guez-already') return { type: 'ok', text: 'Cette run était déjà partie sur Blue TEAM : aucun nouvel envoi.' };
  if (query.ok === 'bt-guez-ignored') return { type: 'ok', text: 'Run de Guez ignorée (gardée dans le fichier, non envoyée).' };
  if (query.ok === 'wl-webhook-added') return { type: 'ok', text: 'Webhook watchlist ajouté.' };
  if (query.ok === 'wl-webhook-updated') return { type: 'ok', text: 'Webhook watchlist mis à jour.' };
  if (query.ok === 'wl-webhook-deleted') return { type: 'ok', text: 'Webhook watchlist supprimé.' };
  if (query.ok === 'wh-req-approved') return { type: 'ok', text: 'Demande webhook news approuvée — webhook ajouté.' };
  if (query.ok === 'wh-req-rejected') return { type: 'ok', text: 'Demande webhook news refusée.' };
  if (query.ok === 'wl-req-approved') return { type: 'ok', text: 'Demande webhook Watchlist approuvée — webhook ajouté (ajuste les filtres si besoin).' };
  if (query.ok === 'wl-req-rejected') return { type: 'ok', text: 'Demande webhook Watchlist refusée.' };
  if (query.ok === 'vip-added') return { type: 'ok', text: 'VIP ajouté. Visible au prochain live de ce handle.' };
  if (query.ok === 'vip-removed') return { type: 'ok', text: 'VIP retiré.' };
  if (query.ok === 'fdp-added') return { type: 'ok', text: 'FDP ajouté.' };
  if (query.ok === 'fdp-removed') return { type: 'ok', text: 'FDP retiré.' };
  if (query.ok === 'access-features') return { type: 'ok', text: 'Audiences enregistrées. Effet immédiat au prochain chargement.' };
  if (query.ok === 'access-reset') return { type: 'ok', text: 'VIP et FDP remis aux listes par défaut (vides).' };
  if (query.ok === 'preview-started') return { type: 'ok', text: 'Preview lancé. Le bandeau ambre reste jusqu’à ce que tu quittes.' };
  if (query.ok === 'preview-stopped') return { type: 'ok', text: 'Preview arrêté. Tu es de nouveau guezio.' };
  if (query.ok === 'streamer-primary-assigned') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Perso S2 assigné (override bandeau + store/boards).${extra}` };
  }
  if (query.ok === 'streamer-primary-removed') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Override Twitch retiré.${extra}` };
  }
  if (query.ok === 'streamer-aside-dismissed') {
    const extra = query.detail ? ` ${String(query.detail)}` : '';
    return { type: 'ok', text: `Retiré de Mis de côté (sans assigner de perso S2).${extra}` };
  }
  // Free-form success (e.g. broadcast result).
  if (query.ok && !['1', 'true'].includes(String(query.ok))) {
    return { type: 'ok', text: String(query.ok) };
  }
  if (query.error) return { type: 'err', text: String(query.error) };
  return null;
}

function renderFlash(msg) {
  if (!msg) return '';
  const cls = msg.type === 'ok'
    ? 'bg-emerald-900/30 border-emerald-700 text-emerald-400'
    : 'bg-red-900/30 border-red-800 text-red-300';
  return `<div class="mb-6 p-3 border text-sm ${cls}">${escapeHtml(msg.text)}</div>`;
}

function cleanupUserArtifacts(userId, user, { DATA_DIR, avatarsDir }) {
  if (user?.profile_image) {
    const avatarPath = path.join(avatarsDir, user.profile_image);
    if (fs.existsSync(avatarPath)) fs.unlinkSync(avatarPath);
  }
  const keysFile = path.join(DATA_DIR, `user_${userId}_recent_keys.json`);
  if (fs.existsSync(keysFile)) fs.unlinkSync(keysFile);
}

function adminClientAuth(adminUser, csrfToken) {
  return JSON.stringify({
    user: {
      id: adminUser.id,
      username: adminUser.username,
      avatarUrl: avatarUrl(adminUser),
      hasEmail: Boolean(adminUser.email),
      isAdmin: true
    },
    csrfToken
  });
}

const ADMIN_SECTION_CSS = `
  .admin-section { margin-bottom: 0.75rem; border: 1px solid #242424; background: #141414; border-radius: 0; }
  .admin-section--flat { margin-bottom: 0; }
  .admin-section__head { padding: 0.7rem 0.85rem; border-bottom: 1px solid #242424; }
  .admin-section[data-open="0"] .admin-section__head { border-bottom: 0; }
  .admin-section__body { padding: 0.85rem; }
  .admin-section__body--scroll { max-height: min(42vh, 28rem); overflow: auto; }
  .admin-section[data-open="0"] .admin-section__body,
  .admin-section__body[hidden] { display: none !important; }
  .admin-section[data-open="0"] .admin-section__chevron { transform: rotate(-90deg); }
  .admin-section[data-open="1"] .admin-section__chevron { transform: rotate(0deg); }
  .admin-section__chevron { transition: transform 0.15s ease; display: inline-block; }
  .admin-section__toggle { background: transparent; border: 0; color: inherit; cursor: pointer; padding: 0; }
  .admin-section__toggle:hover .admin-section__title { color: #f0f0f0; }
  .admin-section__title { font-size: 0.92rem !important; letter-spacing: 0.01em; }
  .admin-section__subtitle { font-size: 0.75rem !important; }
  .admin-wh-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: stretch;
    padding: 0.65rem 0;
    border-bottom: 1px solid #27272a;
  }
  .admin-wh-row:last-of-type { border-bottom: 0; }
  .admin-wh-row input[type="url"],
  .admin-wh-row input[type="text"] {
    background: #09090b;
    border: 1px solid #3f3f46;
    color: #e4e4e7;
    padding: 0.5rem 0.65rem;
    font-size: 0.8125rem;
    min-width: 0;
  }
  .admin-wh-row input[type="url"] { flex: 1 1 16rem; }
  .admin-wh-row input[type="text"] { flex: 0 1 12rem; }
  .admin-wh-row input:focus {
    outline: none;
    border-color: #8a8a8a;
  }
  .admin-wh-row input[readonly],
  .admin-wh-row input:disabled {
    color: #a1a1aa;
    border-color: #27272a;
    background: #0c0c0e;
    cursor: default;
  }
  .admin-wh-view {
    flex: 1 1 16rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.15rem;
    padding: 0.15rem 0;
  }
  .admin-wh-view__label {
    font-size: 0.875rem;
    font-weight: 650;
    color: #f4f4f5;
  }
  .admin-wh-view__url {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.7rem;
    color: #71717a;
    word-break: break-all;
    line-height: 1.35;
  }
  a.admin-wh-btn {
    text-decoration: none;
    display: inline-flex;
    align-items: center;
  }
  .admin-wh-row__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .admin-wh-btn {
    padding: 0.45rem 0.75rem;
    font-size: 0.75rem;
    border: 1px solid #3f3f46;
    background: transparent;
    color: #d4d4d8;
    cursor: pointer;
  }
  .admin-wh-btn:hover { border-color: #f0f0f0; color: #f0f0f0; }
  .admin-wh-btn--danger:hover { border-color: #f87171; color: #fca5a5; }
  .admin-wh-btn[aria-current="page"] { border-color: #ff8000; color: #ff8000; }
  .admin-dstats__box { background: #0e0e10; border: 1px solid #1a1a1e; overflow-x: auto; }
  .admin-dstats__box table { width: 100%; border-collapse: collapse; }
  .admin-dstats__box th { font-weight: 500; font-size: 0.7rem; text-transform: uppercase; color: #71717a; }
  .admin-dstats__box td, .admin-dstats__box th { padding: 0.4rem 0.75rem; white-space: nowrap; }
  .admin-dstats__num { color: #ff8000; }
  @media (max-width: 640px) { .admin-dstats__box td { white-space: normal; overflow-wrap: anywhere; } }
  .admin-wh-add {
    margin-top: 0.75rem;
    padding-top: 0.85rem;
    border-top: 1px dashed #3f3f46;
  }
  .admin-wh-chans {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 0.9rem;
    align-items: center;
    flex: 1 1 100%;
  }
  .admin-wh-chan {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.75rem;
    color: #d4d4d8;
    cursor: pointer;
    user-select: none;
  }
  .admin-wh-chan input[type="checkbox"] {
    width: 0.95rem;
    height: 0.95rem;
    accent-color: #34d399;
    cursor: pointer;
  }
  .admin-fr-streamers__live {
    display: inline-block;
    font-size: 0.625rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: #6ee7b7;
    background: rgba(16, 185, 129, 0.15);
    border: 1px solid rgba(16, 185, 129, 0.45);
    border-radius: 0.25rem;
    padding: 0.1rem 0.35rem;
  }
  .admin-fr-streamers__row--live { background: rgba(16, 185, 129, 0.04); }
  .admin-fr-streamers__badge {
    display: inline-block;
    font-size: 0.65rem;
    color: #a1a1aa;
    background: #27272a;
    border: 1px solid #3f3f46;
    border-radius: 0.25rem;
    padding: 0.1rem 0.4rem;
    margin: 0.1rem;
    white-space: nowrap;
  }
  .news-cc-toolbar { display:flex; flex-wrap:wrap; gap:0.55rem 0.75rem; align-items:center; margin-bottom:0.75rem; }
  .news-cc-select, .news-cc-search {
    background:#0b0b0b; border:1px solid #2e2e2e; color:#f0f0f0; border-radius:0;
    font-size:0.8rem; padding:0.35rem 0.55rem;
  }
  .news-cc-search { min-width:11rem; }
  .news-cc-chips { display:flex; flex-wrap:wrap; gap:0.35rem; }
  .news-cc-chip {
    background:#0b0b0b; border:1px solid #2e2e2e; color:#8a8a8a; border-radius:0;
    font-size:0.72rem; font-weight:600; letter-spacing:0.04em; text-transform:uppercase;
    padding:0.35rem 0.65rem; cursor:pointer; line-height:1.3;
  }
  .news-cc-chip:hover { border-color:#8a8a8a; color:#f0f0f0; }
  .news-cc-chip.is-active { background:#f0f0f0; border-color:#f0f0f0; color:#0a0a0a; }
  .news-cc-meta { font-size:0.75rem; color:#71717a; }
  .news-ip-mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:0.78rem; }
  .news-cc-flag { font-size:1rem; line-height:1; }
  .news-articles-day-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.5rem;
    margin-bottom: 0.75rem;
  }
  .news-articles-day-nav input[type="date"],
  .news-articles-day-nav select {
    background: #09090b;
    border: 1px solid #3f3f46;
    color: #e4e4e7;
    border-radius: 0;
    font-size: 0.8rem;
    padding: 0.28rem 0.5rem;
    color-scheme: dark;
  }
  .news-articles-day-nav .admin-range-chip[disabled] {
    opacity: 0.4;
    cursor: default;
    pointer-events: none;
  }
  .admin-fr-streamers__badge--other {
    color: #c4b5fd;
    background: rgba(139, 92, 246, 0.12);
    border-color: rgba(139, 92, 246, 0.35);
  }
  .admin-fr-streamers__season {
    display: inline-block;
    font-size: 0.6rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 0.05rem 0.3rem;
    border-radius: 0.2rem;
    margin-left: 0.25rem;
    vertical-align: middle;
  }
  .admin-fr-streamers__season--s1 {
    color: #fcd34d;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.4);
  }
  .admin-fr-streamers__season--s2 {
    color: #a1a1aa;
    background: #18181b;
    border: 1px solid #3f3f46;
  }
  .admin-table-cards { width: 100%; }
  @media (max-width: 767px) {
    .admin-table-cards { min-width: 0 !important; }
    .admin-table-cards thead { display: none; }
    .admin-table-cards,
    .admin-table-cards tbody { display: block; width: 100%; }
    .admin-table-cards tr {
      display: block;
      margin: 0 0 0.75rem;
      padding: 0.65rem 0.8rem;
      border: 1px solid #242424;
      background: #141414;
      border-radius: 0;
    }
    .admin-table-cards td {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.75rem;
      border-right: none !important;
      border-bottom: 1px solid #27272a;
      padding: 0.4rem 0 !important;
      text-align: right !important;
      white-space: normal !important;
    }
    .admin-table-cards td:last-child { border-bottom: none; }
    .admin-table-cards td::before {
      content: attr(data-label);
      flex: 0 0 38%;
      max-width: 42%;
      text-align: left;
      font-size: 0.65rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #71717a;
    }
    .overflow-x-auto:has(> .admin-table-cards),
    .overflow-x-auto:has(> table.admin-table-cards) {
      overflow-x: visible;
    }
  }

  .admin-cc { margin-bottom: 1rem; }
  .admin-cc__title { font-size: 1.35rem; font-weight: 650; letter-spacing: -0.02em; margin: 0 0 0.2rem; color: #f0f0f0; }
  .admin-cc__sub { font-size: 0.8rem; color: #8a8a8a; margin: 0 0 1rem; line-height: 1.4; }
  .admin-band { margin: 0 0 14px; }
  .admin-band__title {
    margin: 0 0 8px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #5c5c5c;
  }
  .admin-cc__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }
  @media (min-width: 640px) {
    .admin-cc__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 1024px) {
    .admin-cc__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  .admin-kpi {
    background: #141414;
    border: 1px solid #242424;
    border-left-width: 2px;
    border-radius: 0;
    padding: 0.7rem 0.8rem;
    min-height: 0;
  }
  .admin-kpi__label {
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #71717a;
    line-height: 1.2;
    margin-bottom: 0.2rem;
  }
  .admin-kpi__value {
    font-size: 1.35rem;
    font-weight: 700;
    line-height: 1.1;
    color: #f0f0f0;
    font-variant-numeric: tabular-nums;
  }
  .admin-kpi__hint {
    font-size: 0.65rem;
    color: #52525b;
    margin-top: 0.2rem;
    line-height: 1.25;
  }
  .admin-kpi--ok { border-left-color: #2e2e2e; }
  .admin-kpi--info { border-left-color: #2e2e2e; }
  .admin-kpi--violet { border-left-color: #2e2e2e; }
  .admin-kpi--warn { border-left-color: #fbbf24; }
  .admin-kpi--warn .admin-kpi__value { color: #fbbf24; }
  .admin-kpi--hot { border-left-color: #f87171; }
  .admin-kpi--hot .admin-kpi__value { color: #f87171; }
  .admin-kpi-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }
  @media (min-width: 768px) {
    .admin-kpi-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }

  .admin-cc__panels {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.5rem;
    margin-top: 0.65rem;
  }
  @media (min-width: 1024px) {
    .admin-cc__panels { grid-template-columns: 1.2fr 1fr 1fr; }
  }
  .admin-panel {
    background: #141414;
    border: 1px solid #242424;
    border-radius: 0;
    padding: 0.75rem 0.85rem;
    min-height: 0;
  }
  .admin-panel__title {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #71717a;
    margin-bottom: 0.45rem;
  }
  .admin-panel__list { margin: 0; padding: 0; list-style: none; }
  .admin-panel__list li {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.78rem;
    padding: 0.2rem 0;
    border-bottom: 1px solid #1f1f23;
  }
  .admin-panel__list li:last-child { border-bottom: 0; }
  .admin-panel__list .k { color: #d4d4d8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .admin-panel__list .v { color: #a1a1aa; font-variant-numeric: tabular-nums; flex-shrink: 0; }
  .admin-panel__empty { font-size: 0.75rem; color: #52525b; }
  .admin-bar {
    height: 4px;
    background: #242424;
    border-radius: 0;
    overflow: hidden;
    margin: 0.35rem 0 0.25rem;
  }
  .admin-bar > span { display: block; height: 100%; border-radius: 0; }
  .admin-details-label {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #52525b;
    margin: 1rem 0 0.5rem;
  }
  .admin-visits-chart {
    width: 100%;
    height: 8.5rem;
    display: block;
  }
  .admin-visits-block {
    margin-bottom: 1.25rem;
    padding-bottom: 1.15rem;
    border-bottom: 1px solid #27272a;
  }
  .admin-visits-block:last-child {
    margin-bottom: 0;
    padding-bottom: 0;
    border-bottom: 0;
  }
  .admin-visits-heading {
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #a1a1aa;
    margin: 0 0 0.55rem;
  }
  .admin-visits-intro {
    font-size: 0.86rem;
    color: #a1a1aa;
    margin: 0 0 0.35rem;
    line-height: 1.45;
  }
  .admin-visits-intro strong { color: #e4e4e7; font-weight: 650; }
  .admin-visits-meta {
    font-size: 0.72rem;
    color: #71717a;
    margin: 0 0 1rem;
  }
  .admin-visits-hero {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.55rem 1.4rem;
    margin-bottom: 0.85rem;
  }
  .admin-visits-hero__value {
    font-size: 2.45rem;
    font-weight: 800;
    line-height: 1;
    color: #6ee7b7;
    font-variant-numeric: tabular-nums;
  }
  .admin-visits-hero__label {
    font-size: 0.92rem;
    font-weight: 650;
    color: #e4e4e7;
  }
  .admin-visits-hero__hint {
    font-size: 0.75rem;
    color: #71717a;
    margin-top: 0.18rem;
    line-height: 1.35;
  }
  .admin-visits-hours {
    margin-top: 0.85rem;
  }
  .admin-visits-day-today td { background: rgba(16, 185, 129, 0.08); }
  .admin-visits-more {
    margin-top: 0.15rem;
  }
  .admin-visits-more > summary {
    cursor: pointer;
    color: #a1a1aa;
    font-size: 0.82rem;
    padding: 0.35rem 0;
    list-style: none;
  }
  .admin-visits-more > summary::-webkit-details-marker { display: none; }
  .admin-visits-more > summary::before {
    content: '▸ ';
    color: #71717a;
  }
  .admin-visits-more[open] > summary::before { content: '▾ '; }
  .admin-visits-more__body { margin-top: 0.75rem; }
  .admin-range-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0 0 0.75rem;
  }
  .admin-range-chip {
    background: #0b0b0b;
    border: 1px solid #2e2e2e;
    color: #8a8a8a;
    border-radius: 0;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 0.35rem 0.7rem;
    cursor: pointer;
    line-height: 1.3;
  }
  .admin-range-chip:hover { border-color: #8a8a8a; color: #f0f0f0; }
  .admin-range-chip.is-active {
    background: #f0f0f0;
    border-color: #f0f0f0;
    color: #0a0a0a;
  }
  .admin-contact-preview {
    max-width: 28rem;
    color: #a1a1aa;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .admin-mail-ok { color: #6ee7b7; }
  .admin-mail-err { color: #fca5a5; }
  .admin-mail-unknown { color: #71717a; }
  .admin-contact-score { color: #ff8000; font-variant-numeric: tabular-nums; }
  .admin-contact-reasons { color: #71717a; font-size: 0.7rem; line-height: 1.35; max-width: 14rem; }
  .admin-contact-cell { min-width: 0; overflow-wrap: anywhere; }
  /* 2026-10-27 contact-push: row opened from the push (#contact-msg-N) */
  .admin-contact-row:target > td { background: rgba(255, 128, 0, 0.08); }
  .admin-contact-row:target > td:first-child { box-shadow: inset 2px 0 0 #ff8000; }
  .admin-visits th[title],
  .admin-visits .admin-kpi[title] {
    cursor: help;
  }
`;

const ADMIN_SECTIONS_SCRIPT = `(function () {
  // v2: old key mixed Tailwind class "hidden" with data-open and broke toggles
  var KEY = 'guez-admin-sections-v2';
  function readState() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function writeState(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function setOpen(section, open) {
    section.dataset.open = open ? '1' : '0';
    var body = section.querySelector('.admin-section__body');
    var btn = section.querySelector('[data-admin-section-toggle]');
    if (body) {
      // Prefer HTML hidden attribute (not Tailwind .hidden class)
      if (open) body.removeAttribute('hidden');
      else body.setAttribute('hidden', '');
      body.classList.remove('hidden');
    }
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function initAdminSections() {
    var state = readState();
    document.querySelectorAll('[data-admin-section]').forEach(function (section) {
      var id = section.getAttribute('data-admin-section');
      var btn = section.querySelector('[data-admin-section-toggle]');
      // Start from markup default, then apply saved preference
      var open = section.dataset.open !== '0';
      if (Object.prototype.hasOwnProperty.call(state, id)) {
        open = state[id] === true;
      }
      setOpen(section, open);
      if (!btn || btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var next = section.dataset.open === '0';
        setOpen(section, next);
        state[id] = next;
        writeState(state);
      });
    });
  }
  function labelAdminTables() {
    document.querySelectorAll('.max-w-7xl table').forEach(function (table) {
      if (table.closest('nav')) return;
      var headers = [];
      table.querySelectorAll('thead th').forEach(function (th) {
        headers.push((th.textContent || '').replace(/\\s+/g, ' ').trim());
      });
      if (!headers.length) return;
      table.classList.add('admin-table-cards');
      table.querySelectorAll('tbody tr').forEach(function (tr) {
        var cells = tr.children;
        for (var i = 0; i < cells.length; i++) {
          var td = cells[i];
          if (td.getAttribute('data-label')) continue;
          if (headers[i]) td.setAttribute('data-label', headers[i]);
        }
      });
    });
  }
  // 2026-10-27 contact-push: the push opens /admin?contact=N#contact-msg-N; open its section even if folded.
  function revealContactTarget() {
    var m = /^#contact-msg-([0-9]+)$/.exec(window.location.hash || '');
    var row = m && document.getElementById('contact-msg-' + m[1]);
    if (!row) return;
    var section = row.closest('[data-admin-section]');
    if (section) setOpen(section, true);
    var details = row.querySelector('details');
    if (details) details.open = true;
    row.scrollIntoView({ block: 'center' });
  }
  function initAdminUi() {
    initAdminSections();
    labelAdminTables();
    revealContactTarget();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdminUi);
  } else {
    initAdminUi();
  }
})();`;

const ADMIN_VISITS_RANGE_SCRIPT = `(function () {
  var root = document.getElementById('admin-visits-ranges');
  var hold = document.getElementById('admin-visits-history');
  var chart = document.getElementById('admin-visits-chart');
  var meta = document.getElementById('admin-visits-chart-meta');
  var body = document.getElementById('admin-visits-day-body');
  if (!root || !hold || !chart) return;
  var history = [];
  try { history = JSON.parse(hold.textContent || '[]'); } catch (e) { return; }
  function sliceRows(days) {
    if (!days || days >= history.length) return history;
    return history.slice(-days);
  }
  function totalOf(row) { return Number(row && row.total) || 0; }
  function newsOf(row) { return (Number(row && row.news) || 0) + (Number(row && row['news-article']) || 0); }
  function lbOf(row) { return Number((row && (row['leaderboard-fr'] != null ? row['leaderboard-fr'] : row.leaderboard))) || 0; }
  function escapeHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function renderChart(rows) {
    if (!rows.length) { chart.innerHTML = '<p class="text-sm text-zinc-500">Pas encore d’historique.</p>'; return; }
    var w = 720, h = 128;
    var max = 1;
    rows.forEach(function (r) { if (totalOf(r) > max) max = totalOf(r); });
    var barW = w / rows.length;
    var bars = rows.map(function (row, i) {
      var v = totalOf(row);
      var bh = v ? Math.max(2, (v / max) * 104) : 0;
      var x = i * barW;
      var y = 108 - bh;
      return '<rect x="' + (x + 0.4).toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + Math.max(0.6, barW - 0.8).toFixed(2) + '" height="' + bh.toFixed(2) + '" fill="#34d399" fill-opacity="' + (v ? 0.88 : 0.12) + '"><title>' + escapeHtml(row.date) + ' · ' + v + '</title></rect>';
    }).join('');
    var every = Math.max(1, Math.ceil(rows.length / 8));
    var labels = rows.map(function (row, i) {
      if (i % every !== 0 && i !== rows.length - 1) return '';
      var x = i * barW + barW / 2;
      return '<text x="' + x.toFixed(1) + '" y="124" text-anchor="middle" fill="#71717a" font-size="9">' + escapeHtml(String(row.date || '').slice(5)) + '</text>';
    }).join('');
    chart.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="admin-visits-chart" role="img">' + bars + labels + '</svg>';
  }
  var monthsFr = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
  function formatDay(dateStr) {
    var m = String(dateStr || '').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
    if (!m) return dateStr || '…';
    return Number(m[3]) + ' ' + (monthsFr[Number(m[2]) - 1] || m[2]);
  }
  var wrap = document.querySelector('.admin-visits');
  var todayAttr = wrap ? (wrap.getAttribute('data-today') || '') : '';
  function renderDays(rows) {
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="8" class="py-3 text-zinc-600 text-sm">Pas encore d’historique.</td></tr>';
      return;
    }
    var shown = rows.slice().reverse();
    body.innerHTML = shown.map(function (d) {
      var isToday = todayAttr && d.date === todayAttr;
      return '<tr class="border-t border-zinc-800' + (isToday ? ' admin-visits-day-today' : '') + '">'
        + '<td class="py-1.5 pr-3 text-zinc-300 text-xs" title="' + escapeHtml(d.date) + '">' + escapeHtml(formatDay(d.date)) + (isToday ? ' <span class="text-emerald-400/80">aujourd’hui</span>' : '') + '</td>'
        + '<td class="py-1.5 pr-3 text-right">' + lbOf(d) + '</td>'
        + '<td class="py-1.5 pr-3 text-right text-emerald-400/90">' + (d.news || 0) + '</td>'
        + '<td class="py-1.5 pr-3 text-right text-emerald-400/90">' + (d['news-article'] || 0) + '</td>'
        + '<td class="py-1.5 pr-3 text-right">' + newsOf(d) + '</td>'
        + '<td class="py-1.5 pr-3 text-right">' + (d.lfg || 0) + '</td>'
        + '<td class="py-1.5 pr-3 text-right">' + (d.player || 0) + '</td>'
        + '<td class="py-1.5 text-right text-zinc-200 font-medium">' + totalOf(d) + '</td>'
        + '</tr>';
    }).join('');
  }
  function apply(days) {
    var rows = sliceRows(days);
    var sum = 0;
    rows.forEach(function (r) { sum += totalOf(r); });
    var avg = rows.length ? Math.round(sum / rows.length) : 0;
    renderChart(rows);
    renderDays(rows);
    if (meta) meta.textContent = 'Total ' + sum.toLocaleString('fr-FR') + ' · moyenne ' + avg + '/j · ' + rows.length + ' jour' + (rows.length > 1 ? 's' : '');
    root.querySelectorAll('[data-visits-range]').forEach(function (btn) {
      var val = btn.getAttribute('data-visits-range');
      var active = (days == null && val === 'all') || String(days) === val;
      btn.classList.toggle('is-active', active);
    });
  }
  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-visits-range]');
    if (!btn) return;
    var raw = btn.getAttribute('data-visits-range');
    apply(raw === 'all' ? null : Number(raw));
  });
  apply(7);
})();`;

function renderAdminSection(id, title, bodyHtml, opts = {}) {
  const {
    actions = '',
    subtitle = '',
    defaultOpen = true,
    className = '',
    scrollBody = false
  } = opts;
  const openVal = defaultOpen ? '1' : '0';
  const expanded = defaultOpen ? 'true' : 'false';
  const bodyHiddenAttr = defaultOpen ? '' : ' hidden';
  const sectionClass = className ? ` admin-section--${className}` : '';
  const bodyClass = scrollBody ? ' admin-section__body--scroll' : '';
  return `<section class="admin-section${sectionClass}" id="${escapeHtml(id)}" data-admin-section="${escapeHtml(id)}" data-open="${openVal}">
    <div class="admin-section__head flex flex-wrap items-center justify-between gap-3">
      <button type="button" class="admin-section__toggle flex items-center gap-2.5 text-left min-w-0 flex-1" data-admin-section-toggle aria-expanded="${expanded}">
        <span class="admin-section__chevron text-zinc-500 text-[0.65rem] leading-none" aria-hidden="true">▼</span>
        <span class="min-w-0">
          <span class="admin-section__title text-lg font-semibold text-zinc-100">${escapeHtml(title)}</span>
          ${subtitle ? `<span class="admin-section__subtitle block text-sm text-zinc-500 mt-0.5 font-normal">${subtitle}</span>` : ''}
        </span>
      </button>
      ${actions ? `<div class="admin-section__actions shrink-0">${actions}</div>` : ''}
    </div>
    <div class="admin-section__body${bodyClass}"${bodyHiddenAttr}>
      ${bodyHtml}
    </div>
  </section>`;
}

function renderKpiCard({ label, value, hint = '', tone = '' }) {
  const toneClass = tone ? ` admin-kpi--${tone}` : '';
  return `<div class="admin-kpi${toneClass}">
    <div class="admin-kpi__label">${escapeHtml(label)}</div>
    <div class="admin-kpi__value">${escapeHtml(String(value))}</div>
    ${hint ? `<div class="admin-kpi__hint">${escapeHtml(hint)}</div>` : ''}
  </div>`;
}

function renderPanelList(title, rows, emptyText = 'Rien pour l’instant') {
  if (!rows?.length) {
    return `<div class="admin-panel">
      <div class="admin-panel__title">${escapeHtml(title)}</div>
      <p class="admin-panel__empty">${escapeHtml(emptyText)}</p>
    </div>`;
  }
  return `<div class="admin-panel">
    <div class="admin-panel__title">${escapeHtml(title)}</div>
    <ul class="admin-panel__list">
      ${rows.map((r) => `<li><span class="k">${escapeHtml(r.k)}</span><span class="v">${escapeHtml(String(r.v))}</span></li>`).join('')}
    </ul>
  </div>`;
}

function loadVisitsDashboard() {
  try {
    const file = path.join(__dirname, '..', 'visits-dashboard.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function loadVisitsHistoryFile() {
  try {
    const file = path.join(__dirname, '..', 'visits-history.json');
    if (!fs.existsSync(file)) return {};
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function isIsoDay(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

function shiftIsoDay(dateStr, deltaDays) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays)));
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function newsArticleHistoryDays(historyMap, todayDate) {
  const days = [];
  for (const [date, row] of Object.entries(historyMap || {})) {
    if (!isIsoDay(date)) continue;
    if (Array.isArray(row?.newsArticles)) days.push(date);
  }
  if (todayDate && isIsoDay(todayDate) && !days.includes(todayDate)) days.push(todayDate);
  days.sort((a, b) => b.localeCompare(a));
  return days;
}

function clampNewsArticlesDay(raw, { todayDate, minDate, maxDate }) {
  const day = String(raw || '').trim();
  if (!isIsoDay(day)) return todayDate || '';
  if (minDate && day < minDate) return minDate;
  if (maxDate && day > maxDate) return maxDate;
  return day;
}

function newsArticlesForHistoryDay(historyMap, date, { todayDate, todayArticles } = {}) {
  if (todayDate && date === todayDate && Array.isArray(todayArticles)) return todayArticles;
  const row = historyMap?.[date];
  return Array.isArray(row?.newsArticles) ? row.newsArticles : [];
}

function enrichNewsArticles(rows, titles) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const id = String(row?.id ?? '');
    const meta = titles.get(id) || {};
    return {
      id,
      uniqueIps: Number(row?.uniqueIps) || 0,
      title: meta.title || `Article ${id}`,
      published: Boolean(meta.published)
    };
  });
}

function loadVisitsTodaySnapshot() {
  try {
    const data = loadVisitsDashboard();
    if (!data) return null;
    const t = data.today || {};
    return {
      date: data.date || null,
      total: t.total || 0,
      leaderboard: t['leaderboard-fr'] || 0,
      news: t.news || 0,
      newsArticle: t['news-article'] || 0,
      lfg: t.lfg || 0,
      player: t.player || 0,
      watchlist: t.watchlist || 0,
      register: t.register || 0,
      profile: t.profile || 0,
      stats: t.stats || 0,
      countries: t.countries || {},
      countriesByPage: t.countriesByPage || {},
      history: Array.isArray(data.history) ? data.history : [],
      lastUpdated: data.lastUpdated || null,
      pageMeta: data.meta?.pages || {},
      hourly: t.hourly || {},
      newsHourly: t.newsHourly || t.hourly || {},
      newsArticles: Array.isArray(t.newsArticles) ? t.newsArticles : []
    };
  } catch {
    return null;
  }
}

const VISIT_COL_TITLES = {
  jour: 'Jour calendaire (fuseau Asia/Dubai).',
  mois: 'Mois calendaire (fuseau Asia/Dubai).',
  semaine: 'Semaine ISO (lundi au dimanche), fuseau Asia/Dubai.',
  jours: 'Nombre de jours agrégés dans cette ligne.',
  lb: 'IPs uniques sur le leaderboard (page d\'accueil / et /leaderboard). GET 200, bots exclus, invités inclus.',
  newsList: 'IPs uniques sur la liste News (/news).',
  newsArticle: 'IPs uniques sur un article News (/news/123).',
  newsSum: 'Somme liste News + articles. Un même IP compte deux fois s\'il a ouvert les deux.',
  lfg: 'IPs uniques sur /lfg et /availability.',
  player: 'IPs uniques sur les pages joueur (/player/…).',
  watchlist: 'IPs uniques sur /watchlist.',
  register: 'IPs uniques sur /register.',
  profile: 'IPs uniques sur /profile.',
  stats: 'IPs uniques sur /stats.',
  total: 'Somme des IPs uniques de toutes les pages suivies. Un même IP peut compter sur plusieurs pages.'
};

function visitTh(label, titleKey, extraClass = 'text-right py-1.5 pr-3 font-medium') {
  const title = VISIT_COL_TITLES[titleKey] || '';
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  return `<th class="${extraClass}"${titleAttr}>${escapeHtml(label)}</th>`;
}

const VISIT_MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

function formatVisitDayFr(dateStr, withYear = false) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr || '…';
  const day = Number(m[3]);
  const month = VISIT_MONTHS_FR[Number(m[2]) - 1] || m[2];
  return withYear ? `${day} ${month} ${m[1]}` : `${day} ${month}`;
}

function visitRowTotal(row) {
  return Number(row?.total) || 0;
}

function visitRowNews(row) {
  return (Number(row?.news) || 0) + (Number(row?.['news-article']) || 0);
}

function visitRowLb(row) {
  return Number(row?.['leaderboard-fr'] ?? row?.leaderboard) || 0;
}

function sumVisitRows(rows, getter) {
  return (rows || []).reduce((sum, row) => sum + getter(row), 0);
}

function avgVisitRows(rows, getter) {
  if (!rows?.length) return 0;
  return sumVisitRows(rows, getter) / rows.length;
}

function peakVisitRow(rows) {
  return (rows || []).reduce((best, row) => (
    visitRowTotal(row) > visitRowTotal(best || {}) ? row : best
  ), null);
}

function sliceVisitHistory(history, days) {
  const rows = Array.isArray(history) ? history : [];
  if (!days || days >= rows.length) return rows;
  return rows.slice(-days);
}

function isoWeekKey(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(dateStr || '');
  const tmp = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function groupVisitHistory(rows, keyFn) {
  const map = new Map();
  for (const row of rows || []) {
    const key = keyFn(row);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, {
        key,
        days: 0,
        total: 0,
        lb: 0,
        news: 0,
        newsList: 0,
        newsArticle: 0,
        lfg: 0,
        player: 0
      });
    }
    const bucket = map.get(key);
    bucket.days += 1;
    bucket.total += visitRowTotal(row);
    bucket.lb += visitRowLb(row);
    bucket.news += visitRowNews(row);
    bucket.newsList += Number(row.news) || 0;
    bucket.newsArticle += Number(row['news-article']) || 0;
    bucket.lfg += Number(row.lfg) || 0;
    bucket.player += Number(row.player) || 0;
  }
  return [...map.values()];
}

function renderVisitsBarChart(rows) {
  const data = rows || [];
  if (!data.length) return '<p class="text-sm text-zinc-500">Pas encore d’historique.</p>';
  const w = 720;
  const h = 128;
  const max = Math.max(1, ...data.map(visitRowTotal));
  const barW = w / data.length;
  const bars = data.map((row, i) => {
    const v = visitRowTotal(row);
    const bh = v ? Math.max(2, (v / max) * 104) : 0;
    const x = i * barW;
    const y = 108 - bh;
    return `<rect x="${(x + 0.4).toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0.6, barW - 0.8).toFixed(2)}" height="${bh.toFixed(2)}" fill="#34d399" fill-opacity="${v ? 0.88 : 0.12}"><title>${escapeHtml(row.date)} · ${v}</title></rect>`;
  }).join('');
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));
  const labels = data.map((row, i) => {
    if (i % labelEvery !== 0 && i !== data.length - 1) return '';
    const x = i * barW + barW / 2;
    const short = String(row.date || '').slice(5);
    return `<text x="${x.toFixed(1)}" y="124" text-anchor="middle" fill="#71717a" font-size="9">${escapeHtml(short)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="admin-visits-chart" role="img" aria-label="Visites quotidiennes">${bars}${labels}</svg>`;
}

function renderVisitDayRows(rows, { newestFirst = true, highlightDate = '' } = {}) {
  if (!rows?.length) {
    return '<tr><td colspan="8" class="py-3 text-zinc-600 text-sm">Pas encore d’historique.</td></tr>';
  }
  const list = newestFirst ? [...rows].reverse() : rows;
  return list.map((d) => {
    const news = visitRowNews(d);
    const isToday = highlightDate && d.date === highlightDate;
    const rowClass = isToday ? 'border-t border-zinc-800 admin-visits-day-today' : 'border-t border-zinc-800';
    const todayMark = isToday ? ' <span class="text-emerald-400/80">aujourd’hui</span>' : '';
    return `<tr class="${rowClass}">
      <td class="py-1.5 pr-3 text-zinc-300 text-xs" title="${escapeHtml(d.date)}">${escapeHtml(formatVisitDayFr(d.date))}${todayMark}</td>
      <td class="py-1.5 pr-3 text-right">${visitRowLb(d)}</td>
      <td class="py-1.5 pr-3 text-right text-emerald-400/90">${d.news ?? 0}</td>
      <td class="py-1.5 pr-3 text-right text-emerald-400/90">${d['news-article'] ?? 0}</td>
      <td class="py-1.5 pr-3 text-right">${news}</td>
      <td class="py-1.5 pr-3 text-right">${d.lfg ?? 0}</td>
      <td class="py-1.5 pr-3 text-right">${d.player ?? 0}</td>
      <td class="py-1.5 text-right text-zinc-200 font-medium">${visitRowTotal(d)}</td>
    </tr>`;
  }).join('');
}

function renderVisitGroupRows(groups) {
  if (!groups.length) {
    return '<tr><td colspan="6" class="py-3 text-zinc-600 text-sm">Pas encore d’agrégat.</td></tr>';
  }
  return groups.map((g) => `<tr class="border-t border-zinc-800">
    <td class="py-1.5 pr-3 text-zinc-300 font-mono text-xs">${escapeHtml(g.key)}</td>
    <td class="py-1.5 pr-3 text-right text-zinc-500">${g.days}</td>
    <td class="py-1.5 pr-3 text-right">${g.lb}</td>
    <td class="py-1.5 pr-3 text-right">${g.news}</td>
    <td class="py-1.5 pr-3 text-right">${g.lfg}</td>
    <td class="py-1.5 text-right text-zinc-200 font-medium">${g.total}</td>
  </tr>`).join('');
}

function renderPeriodVisitKpis(rows, label) {
  const total = sumVisitRows(rows, visitRowTotal);
  const avg = Math.round(avgVisitRows(rows, visitRowTotal));
  const news = sumVisitRows(rows, visitRowNews);
  const peak = peakVisitRow(rows);
  return [
    renderKpiCard({
      label: `Total ${label}`,
      value: total.toLocaleString('fr-FR'),
      hint: `${rows.length} jour${rows.length > 1 ? 's' : ''} · moyenne ${avg}/j`,
      tone: 'info'
    }),
    renderKpiCard({
      label: `News ${label}`,
      value: news.toLocaleString('fr-FR'),
      hint: 'liste + articles',
      tone: 'violet'
    }),
    renderKpiCard({
      label: `Meilleur jour ${label}`,
      value: peak ? visitRowTotal(peak) : '…',
      hint: peak ? formatVisitDayFr(peak.date, true) : 'aucun jour',
      tone: 'ok'
    })
  ].join('');
}

function renderVisitHourBars(hourly) {
  const hours = Object.keys(hourly || {}).sort();
  if (!hours.length) return '';
  const max = Math.max(1, ...hours.map((h) => Number(hourly[h]) || 0));
  const total = hours.reduce((sum, h) => sum + (Number(hourly[h]) || 0), 0);
  if (!total) return '';
  return `<div class="admin-visits-hours">
    <p class="text-xs text-zinc-500 mb-2">Répartition aujourd’hui, heure par heure</p>
    <div class="flex items-end gap-1" style="min-height:5.5rem">
      ${hours.map((h) => {
        const n = Number(hourly[h]) || 0;
        const pct = Math.max(n ? 8 : 2, Math.round((n / max) * 100));
        return `<div class="flex-1 flex flex-col items-center justify-end gap-1" title="${escapeHtml(h)}h · ${n} visites">
          <div class="w-full rounded-sm ${n ? 'bg-emerald-500/80' : 'bg-zinc-800'}" style="height:${pct}%"></div>
          <span class="text-[9px] text-zinc-600">${escapeHtml(String(Number(h)))}</span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

/** Unique-IP page breakdown for admin (nginx logs · guests included). */
function renderVisitsPagesSection(visits) {
  if (!visits) {
    return '<p class="text-zinc-500 text-sm">Fichier visites manquant. Le cron <code class="text-zinc-400">update-visits.js</code> tourne toutes les 10 min.</p>';
  }
  const history = Array.isArray(visits.history) ? visits.history : [];
  const last7 = sliceVisitHistory(history, 7);
  const last30 = sliceVisitHistory(history, 30);
  const last90 = sliceVisitHistory(history, 90);
  const weeks = [...groupVisitHistory(history, (row) => isoWeekKey(row.date))].reverse();
  const months = [...groupVisitHistory(history, (row) => String(row.date || '').slice(0, 7))].reverse();
  const historyJson = JSON.stringify(history).replace(/</g, '\\u003c');

  const todayTotal = Number(visits.total) || 0;
  const todayNews = (Number(visits.news) || 0) + (Number(visits.newsArticle) || 0);
  const avg7 = Math.round(avgVisitRows(last7, visitRowTotal));
  const total7 = sumVisitRows(last7, visitRowTotal);
  const peak7 = peakVisitRow(last7);
  let vsAvg = '';
  if (avg7 > 0) {
    if (todayTotal > avg7) vsAvg = `au-dessus de la moyenne 7j (${avg7}/j)`;
    else if (todayTotal < avg7) vsAvg = `en dessous de la moyenne 7j (${avg7}/j)`;
    else vsAvg = `dans la moyenne des 7 jours (${avg7}/j)`;
  }
  const todayLabel = visits.date ? formatVisitDayFr(visits.date, true) : 'aujourd’hui';

  const pages = [
    { key: 'leaderboard', label: 'Accueil', count: visits.leaderboard, titleKey: 'lb' },
    { key: 'news', label: 'Liste News', count: visits.news, titleKey: 'newsList' },
    { key: 'newsArticle', label: 'Articles News', count: visits.newsArticle, titleKey: 'newsArticle' },
    { key: 'player', label: 'Pages joueur', count: visits.player, titleKey: 'player' },
    { key: 'lfg', label: 'LFG', count: visits.lfg, titleKey: 'lfg' },
    { key: 'register', label: 'Inscription', count: visits.register, titleKey: 'register' },
    { key: 'watchlist', label: 'Watchlist', count: visits.watchlist, titleKey: 'watchlist' },
    { key: 'profile', label: 'Profil', count: visits.profile, titleKey: 'profile' },
    { key: 'stats', label: 'Stats', count: visits.stats, titleKey: 'stats' }
  ].sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0));

  const todayCards = pages.map((p) => {
    const title = VISIT_COL_TITLES[p.titleKey] || '';
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    return `
    <div class="admin-kpi"${titleAttr} style="min-height:auto;padding:0.65rem 0.75rem">
      <div class="admin-kpi__label">${escapeHtml(p.label)}</div>
      <div class="admin-kpi__value" style="font-size:1.35rem">${p.count ?? 0}</div>
      <div class="admin-kpi__hint">personnes différentes</div>
    </div>`;
  }).join('');

  const kpis7 = [
    renderKpiCard({
      label: 'Total 7 jours',
      value: total7.toLocaleString('fr-FR'),
      hint: `${last7.length} jour${last7.length > 1 ? 's' : ''} cumulés`,
      tone: 'info'
    }),
    renderKpiCard({
      label: 'Moyenne par jour',
      value: avg7.toLocaleString('fr-FR'),
      hint: 'sur les 7 derniers jours',
      tone: 'ok'
    }),
    renderKpiCard({
      label: 'Meilleur jour',
      value: peak7 ? visitRowTotal(peak7) : '…',
      hint: peak7 ? formatVisitDayFr(peak7.date, true) : 'aucun jour',
      tone: 'ok'
    }),
    renderKpiCard({
      label: 'News 7 jours',
      value: sumVisitRows(last7, visitRowNews).toLocaleString('fr-FR'),
      hint: 'liste + articles',
      tone: 'violet'
    })
  ].join('');

  return `
    <div class="admin-visits" data-today="${escapeHtml(visits.date || '')}">
    <p class="admin-visits-intro">
      Nombre de <strong>personnes différentes</strong> (adresses IP) qui ont ouvert une page.
      Invités et comptes connectés sont comptés. Les robots sont exclus.
    </p>
    <p class="admin-visits-meta">
      Journée du ${escapeHtml(todayLabel)}
      ${visits.lastUpdated ? ` · mise à jour ${escapeHtml(visits.lastUpdated)}` : ''}
      · <a href="/stats" class="text-emerald-400 hover:underline">tableau détaillé /stats</a>
    </p>

    <div class="admin-visits-block">
      <h3 class="admin-visits-heading">Aujourd’hui</h3>
      <div class="admin-visits-hero">
        <div class="admin-visits-hero__value">${todayTotal.toLocaleString('fr-FR')}</div>
        <div>
          <div class="admin-visits-hero__label">visites aujourd’hui</div>
          <div class="admin-visits-hero__hint">
            Accueil ${visits.leaderboard || 0} · News ${todayNews} · Inscription ${visits.register || 0}
            ${vsAvg ? ` · ${escapeHtml(vsAvg)}` : ''}
          </div>
        </div>
      </div>
      <p class="text-xs text-zinc-500 mb-2">Par page. Un même visiteur peut compter sur plusieurs pages.</p>
      <div class="admin-cc__grid" style="grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr))">${todayCards}</div>
      ${renderVisitHourBars(visits.hourly)}
    </div>

    <div class="admin-visits-block">
      <h3 class="admin-visits-heading">7 derniers jours</h3>
      <div class="admin-cc__grid mb-4" style="grid-template-columns:repeat(auto-fill,minmax(10rem,1fr))">${kpis7}</div>
      <div class="admin-range-chips" id="admin-visits-ranges" role="group" aria-label="Période du graphique">
        <button type="button" class="admin-range-chip is-active" data-visits-range="7">7 jours</button>
        <button type="button" class="admin-range-chip" data-visits-range="30">30 jours</button>
        <button type="button" class="admin-range-chip" data-visits-range="90">90 jours</button>
        <button type="button" class="admin-range-chip" data-visits-range="all">Toute la période (${history.length}j)</button>
      </div>
      <div id="admin-visits-chart">${renderVisitsBarChart(last7)}</div>
      <p class="text-[11px] text-zinc-600 mt-1 mb-3" id="admin-visits-chart-meta">Total ${total7.toLocaleString('fr-FR')} · moyenne ${avg7}/j · ${last7.length} jour${last7.length > 1 ? 's' : ''}</p>
      <div class="overflow-x-auto">
        <p class="text-xs uppercase tracking-wide text-zinc-500 mb-2">Jour par jour (le plus récent en premier)</p>
        <table class="w-full text-sm">
          <thead class="text-xs uppercase text-zinc-500">
            <tr>
              ${visitTh('Jour', 'jour', 'text-left py-1.5 pr-3 font-medium')}
              ${visitTh('Accueil', 'lb')}
              ${visitTh('Liste News', 'newsList')}
              ${visitTh('Articles', 'newsArticle')}
              ${visitTh('News', 'newsSum')}
              ${visitTh('LFG', 'lfg')}
              ${visitTh('Joueur', 'player')}
              ${visitTh('Total pages', 'total', 'text-right py-1.5 font-medium')}
            </tr>
          </thead>
          <tbody id="admin-visits-day-body">${renderVisitDayRows(last7, { newestFirst: true, highlightDate: visits.date || '' })}</tbody>
        </table>
        <p class="text-[11px] text-zinc-600 mt-2">Total pages = somme des personnes par page. Un même visiteur peut compter plusieurs fois s’il a ouvert plusieurs pages.</p>
      </div>
    </div>

    <details class="admin-visits-more">
      <summary>30 jours, 90 jours et historique mensuel</summary>
      <div class="admin-visits-more__body">
        <div class="admin-cc__grid mb-4">${renderPeriodVisitKpis(last30, '30j')}${renderPeriodVisitKpis(last90, '90j')}${renderPeriodVisitKpis(history, 'période')}</div>
        <div class="grid gap-4 lg:grid-cols-2">
          <div class="overflow-x-auto">
            <p class="text-xs uppercase tracking-wide text-zinc-500 mb-2">Par mois</p>
            <table class="w-full text-sm">
              <thead class="text-xs uppercase text-zinc-500">
                <tr>
                  ${visitTh('Mois', 'mois', 'text-left py-1.5 pr-3 font-medium')}
                  ${visitTh('Jours', 'jours')}
                  ${visitTh('Accueil', 'lb')}
                  ${visitTh('News', 'newsSum')}
                  ${visitTh('LFG', 'lfg')}
                  ${visitTh('Total', 'total', 'text-right py-1.5 font-medium')}
                </tr>
              </thead>
              <tbody>${renderVisitGroupRows(months)}</tbody>
            </table>
          </div>
          <div class="overflow-x-auto">
            <p class="text-xs uppercase tracking-wide text-zinc-500 mb-2">Par semaine</p>
            <table class="w-full text-sm">
              <thead class="text-xs uppercase text-zinc-500">
                <tr>
                  ${visitTh('Semaine', 'semaine', 'text-left py-1.5 pr-3 font-medium')}
                  ${visitTh('Jours', 'jours')}
                  ${visitTh('Accueil', 'lb')}
                  ${visitTh('News', 'newsSum')}
                  ${visitTh('LFG', 'lfg')}
                  ${visitTh('Total', 'total', 'text-right py-1.5 font-medium')}
                </tr>
              </thead>
              <tbody>${renderVisitGroupRows(weeks)}</tbody>
            </table>
          </div>
        </div>
      </div>
    </details>
    <script type="application/json" id="admin-visits-history">${historyJson}</script>
    </div>
  `;
}

function contactMailStatusHtml(row) {
  if (row.owner_sent === 1) {
    const ack = row.ack_sent === 1 ? ' · accusé ok' : (row.mail_error ? ` · accusé: ${row.mail_error}` : '');
    const released = row.status === 'released' ? ' · libéré' : '';
    return `<span class="admin-mail-ok">mail envoyé${escapeHtml(ack + released)}</span>`;
  }
  // 2026-10-27 contact-push
  const push = {
    sent: ['admin-mail-ok', 'push envoyé'],
    pending: ['admin-mail-unknown', 'push en cours'],
    failed: ['admin-mail-err', 'push échec (voir logs)'],
    off: ['admin-mail-unknown', 'push coupé (préférence)'],
    none: ['admin-mail-unknown', 'push non envoyé (aucun appareil ou VAPID, voir logs)']
  }[row.push_status];
  // S1: a restart (or an endpoint hung before the 15 s timeout) can leave 'pending' forever.
  const pendingMs = Date.now() - Date.parse(`${String(row.created_at || '').replace(' ', 'T')}Z`);
  if (row.push_status === 'pending' && pendingMs > 10 * 60 * 1000) return '<span class="admin-mail-err">push perdu (redémarrage ?)</span>';
  if (push) return `<span class="${push[0]}">${push[1]}</span>`;
  // S3: a 'released' row with no push_status was released in push mode (a mail release sets owner_sent), even if an
  // earlier mail-mode release left mail_error.
  if (row.status === 'released') return '<span class="admin-mail-unknown">libéré · sans notification</span>';
  if (row.mail_error) {
    return `<span class="admin-mail-err" title="${escapeHtml(row.mail_error)}">mail échec</span>`;
  }
  return '<span class="admin-mail-unknown">avant suivi SMTP</span>';
}

function renderContactInboxSection(messages, total) {
  const rows = Array.isArray(messages) ? messages : [];
  if (!rows.length) {
    return '<p class="text-sm text-zinc-500">Aucun message enregistré depuis le formulaire /contact.</p>';
  }
  const trs = rows.map((row) => {
    const preview = String(row.message || '').replace(/\s+/g, ' ').trim();
    return `<tr id="contact-msg-${Number(row.id)}" class="admin-contact-row border-t border-zinc-800 align-top">
      <td class="py-2 pr-3 text-zinc-500 text-xs whitespace-nowrap">${row.created_at ? localTimeTag(row.created_at) : '…'}</td>
      <td class="py-2 pr-3">
        <div class="text-zinc-100">${escapeHtml(row.name || '')}</div>
        <a class="text-emerald-400 hover:underline text-xs" href="mailto:${escapeHtml(row.email || '')}">${escapeHtml(row.email || '')}</a>
      </td>
      <td class="py-2 pr-3">
        <details>
          <summary class="admin-contact-preview cursor-pointer">${escapeHtml(preview.slice(0, 140) || '…')}</summary>
          <pre class="mt-2 text-xs text-zinc-300 whitespace-pre-wrap break-words">${escapeHtml(row.message || '')}</pre>
        </details>
      </td>
      <td class="py-2 text-xs">${contactMailStatusHtml(row)}</td>
    </tr>`;
  }).join('');
  return `
    <p class="text-xs text-zinc-500 mb-3">
      Tous les envois /contact sont enregistrés ici, même si Proton SMTP refuse le mail (SpamAssassin 550).
      ${total} message${total > 1 ? 's' : ''} au total.
    </p>
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-xs uppercase text-zinc-500">
          <tr>
            <th class="text-left py-1.5 pr-3 font-medium">Date</th>
            <th class="text-left py-1.5 pr-3 font-medium">De</th>
            <th class="text-left py-1.5 pr-3 font-medium">Message</th>
            <th class="text-left py-1.5 font-medium">Suivi</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>
  `;
}

const NEWS_COUNTRY_NAMES = {
  AE: 'Émirats', AT: 'Autriche', AU: 'Australie', BE: 'Belgique', BR: 'Brésil',
  CA: 'Canada', CH: 'Suisse', CN: 'Chine', CZ: 'Tchéquie', DE: 'Allemagne',
  DK: 'Danemark', ES: 'Espagne', FI: 'Finlande', FR: 'France', GB: 'Royaume-Uni',
  GR: 'Grèce', HK: 'Hong Kong', HU: 'Hongrie', IE: 'Irlande', IL: 'Israël',
  IN: 'Inde', IT: 'Italie', JP: 'Japon', KR: 'Corée', LU: 'Luxembourg',
  MX: 'Mexique', NL: 'Pays-Bas', NO: 'Norvège', PL: 'Pologne', PT: 'Portugal',
  RO: 'Roumanie', RU: 'Russie', SE: 'Suède', SG: 'Singapour', TR: 'Turquie',
  TW: 'Taïwan', UA: 'Ukraine', US: 'États-Unis', ZA: 'Afrique du Sud'
};


// 2026-10-27 contact-quarantine: messages held by lib/contact-spam-score (no mail sent yet).
function renderContactSuspectsSection(messages, total, csrf) {
  const rows = Array.isArray(messages) ? messages : [];
  if (!rows.length) {
    return '<p class="text-sm text-zinc-500">Aucun message suspect.</p>';
  }
  // 2026-10-27 contact-push: no mail or push on release unless CONTACT_NOTIFY=mail.
  const releaseText = contactNotifyMode() === 'push'
    ? 'Il rejoint la boîte normale de /admin. Aucun mail ni notification n’est envoyé.'
    : 'Le mail part maintenant vers la boîte de contact. Le message rejoint la liste normale.';
  const trs = rows.map((row) => {
    const id = Number(row.id);
    const preview = String(row.message || '').replace(/\s+/g, ' ').trim();
    const reasons = String(row.spam_reasons || '');
    const releasing = row.status === 'releasing';
    return `<tr class="border-t border-zinc-800 align-top">
      <td class="py-2 pr-3 text-zinc-500 text-xs whitespace-nowrap">${row.created_at ? localTimeTag(row.created_at) : '…'}</td>
      <td class="py-2 pr-3">
        <div class="admin-contact-cell">
          <div class="text-zinc-100">${escapeHtml(row.name || '')}</div>
          <span class="text-zinc-500 text-xs">${escapeHtml(row.email || '')}</span>
        </div>
      </td>
      <td class="py-2 pr-3">
        <details class="admin-contact-cell">
          <summary class="admin-contact-preview cursor-pointer">${escapeHtml(preview.slice(0, 140) || '…')}</summary>
          <pre class="mt-2 text-xs text-zinc-300 whitespace-pre-wrap break-words">${escapeHtml(row.message || '')}</pre>
        </details>
      </td>
      <td class="py-2 pr-3 text-xs">
        <div class="admin-contact-cell">
          <div class="admin-contact-score">score ${escapeHtml(String(row.spam_score ?? '?'))}</div>
          ${reasons ? `<div class="admin-contact-reasons">${escapeHtml(reasons)}</div>` : ''}
          ${row.mail_error ? `<div class="admin-mail-err" title="${escapeHtml(row.mail_error)}">envoi échoué</div>` : ''}
        </div>
      </td>
      <td class="py-2">
        ${releasing ? '<span class="admin-mail-err" title="Libération lancée : vérifier la boîte de contact avant toute action en base.">envoi en cours / à vérifier</span>' : `
        <form method="post" action="/admin/contact/${id}/release" class="admin-wh-row__actions" data-contact-suspect-form>
          ${csrf}
          <button type="submit" class="admin-wh-btn" data-contact-modal-title="Libérer ce message ?" data-contact-modal-message="${releaseText}" data-contact-modal-ok="Libérer">Libérer</button>
          <button type="submit" class="admin-wh-btn admin-wh-btn--danger" formaction="/admin/contact/${id}/delete" data-contact-modal-title="Supprimer ce message ?" data-contact-modal-message="Il est effacé de la base. Action définitive." data-contact-modal-ok="Supprimer" data-contact-modal-danger="1">Supprimer</button>
        </form>`}
      </td>
    </tr>`;
  }).join('');
  return `
    <p class="text-xs text-zinc-500 mb-3">
      Messages mis de côté par le score anti-spam ou le plafond de mails du jour : aucun mail envoyé, le visiteur a vu « message envoyé ».
      ${total} message${total > 1 ? 's' : ''} en attente.
    </p>
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-xs uppercase text-zinc-500">
          <tr>
            <th class="text-left py-1.5 pr-3 font-medium">Date</th>
            <th class="text-left py-1.5 pr-3 font-medium">De</th>
            <th class="text-left py-1.5 pr-3 font-medium">Message</th>
            <th class="text-left py-1.5 pr-3 font-medium">Score</th>
            <th class="text-left py-1.5 font-medium">Action</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>
  `;
}

// Site-styled confirm (pm-dialog classes from private-messages.css), never window.confirm.
const ADMIN_CONTACT_CONFIRM_SCRIPT = `(function () {
  var forms = document.querySelectorAll('[data-contact-suspect-form]');
  if (!forms.length) return;
  var root = document.createElement('div');
  root.className = 'pm-dialog';
  root.hidden = true;
  root.innerHTML = '<div class="pm-dialog__backdrop" data-cd-cancel></div>'
    + '<div class="pm-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="admin-contact-dialog-title">'
    + '<h3 class="pm-dialog__title" id="admin-contact-dialog-title"></h3>'
    + '<p class="pm-dialog__message"></p>'
    + '<div class="pm-dialog__actions">'
    + '<button type="button" class="pm-dialog__btn pm-dialog__btn--ghost" data-cd-cancel>Annuler</button>'
    + '<button type="button" class="pm-dialog__btn pm-dialog__btn--primary" data-cd-ok></button>'
    + '</div></div>';
  document.body.appendChild(root);
  var titleEl = root.querySelector('.pm-dialog__title');
  var msgEl = root.querySelector('.pm-dialog__message');
  var okBtn = root.querySelector('[data-cd-ok]');
  var pending = null;
  function close() { root.hidden = true; pending = null; }
  root.querySelectorAll('[data-cd-cancel]').forEach(function (el) { el.addEventListener('click', close); });
  document.addEventListener('keydown', function (e) {
    if (!root.hidden && e.key === 'Escape') { e.preventDefault(); close(); }
  });
  okBtn.addEventListener('click', function () {
    if (!pending) return close();
    var form = pending.form;
    form.action = pending.action;
    close();
    form.submit();
  });
  forms.forEach(function (form) {
    var baseAction = form.getAttribute('action');
    form.addEventListener('submit', function (e) {
      var btn = e.submitter;
      if (!btn || !btn.dataset.contactModalTitle) return;
      e.preventDefault();
      pending = { form: form, action: btn.hasAttribute('formaction') ? btn.getAttribute('formaction') : baseAction };
      titleEl.textContent = btn.dataset.contactModalTitle;
      msgEl.textContent = btn.dataset.contactModalMessage || '';
      okBtn.textContent = btn.dataset.contactModalOk || 'Confirmer';
      okBtn.classList.toggle('pm-dialog__btn--danger', btn.dataset.contactModalDanger === '1');
      root.hidden = false;
      okBtn.focus();
    });
  });
})();`;

function countryFlagEmoji(code) {
  const cc = String(code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return '';
  return String.fromCodePoint(...[...cc].map((ch) => 0x1F1E6 + ch.charCodeAt(0) - 65));
}

function countryLabel(code) {
  if (!code) return 'Inconnu';
  return NEWS_COUNTRY_NAMES[code] || code;
}

function loadNewsVisitors() {
  try {
    const file = path.join(__dirname, '..', 'backend', 'state', 'visits-news-ips.json');
    if (!fs.existsSync(file)) return { date: null, lastUpdated: null, visitors: [] };
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      date: data.date || null,
      lastUpdated: data.lastUpdated || null,
      visitors: Array.isArray(data.visitors) ? data.visitors : []
    };
  } catch {
    return { date: null, lastUpdated: null, visitors: [] };
  }
}

function newsArticleTitleMap() {
  const store = loadWowNewsStore();
  const map = new Map();
  for (const article of store.articles || []) {
    const title = article.titleFr || article.title || article.titleEn || `#${article.id}`;
    map.set(String(article.id), {
      title,
      published: isArticlePublicReady(article),
      qaStatus: article.qaStatus || '',
      translationStatus: article.translationStatus || ''
    });
  }
  return map;
}

function renderNewsHourBars(hourly) {
  const hours = Object.keys(hourly || {}).sort();
  if (!hours.length) return '<p class="text-sm text-zinc-500">Pas encore de répartition horaire News.</p>';
  const max = Math.max(1, ...hours.map((h) => Number(hourly[h]) || 0));
  return `<div class="flex items-end gap-1" style="min-height:6.5rem">
    ${hours.map((h) => {
      const n = Number(hourly[h]) || 0;
      const pct = Math.max(n ? 8 : 2, Math.round((n / max) * 100));
      return `<div class="flex-1 flex flex-col items-center justify-end gap-1" title="${escapeHtml(h)}h · ${n} hits">
        <div class="w-full rounded-sm ${n ? 'bg-emerald-500/80' : 'bg-zinc-800'}" style="height:${pct}%"></div>
        <span class="text-[9px] text-zinc-600">${escapeHtml(String(Number(h)))}</span>
      </div>`;
    }).join('')}
  </div>
  <p class="text-[11px] text-zinc-600 mt-2">Hits News (liste + articles) par heure, fuseau du dashboard visites.</p>`;
}

function renderNewsIpSection(newsIpData, titles) {
  const visitors = newsIpData?.visitors || [];
  const counts = new Map();
  for (const v of visitors) {
    const cc = v.country || '';
    counts.set(cc, (counts.get(cc) || 0) + 1);
  }
  const countries = [...counts.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return String(a[0]).localeCompare(String(b[0]));
    });

  const selectOptions = [
    `<option value="">Tous les pays (${visitors.length})</option>`,
    ...countries.map(([cc, n]) => {
      const value = cc || 'unknown';
      const name = cc ? `${countryFlagEmoji(cc)} ${countryLabel(cc)}` : 'Inconnu';
      return `<option value="${escapeHtml(value)}">${escapeHtml(name)} (${n})</option>`;
    })
  ].join('');

  const chips = [
    `<button type="button" class="news-cc-chip is-active" data-news-cc="">Tous · ${visitors.length}</button>`,
    ...countries.map(([cc, n]) => {
      const value = cc || 'unknown';
      const flag = cc ? countryFlagEmoji(cc) : '';
      const name = countryLabel(cc);
      return `<button type="button" class="news-cc-chip" data-news-cc="${escapeHtml(value)}">${flag ? `${flag} ` : ''}${escapeHtml(name)} · ${n}</button>`;
    })
  ].join('');

  const rows = visitors.length
    ? visitors.map((v) => {
      const cc = v.country || '';
      const filterCc = cc || 'unknown';
      const pages = Array.isArray(v.pages) ? v.pages : [];
      const pageBits = [];
      if (pages.includes('news')) pageBits.push('Liste');
      if (pages.includes('news-article')) pageBits.push('Article');
      const articleLinks = (v.articleIds || []).slice(0, 6).map((id) => {
        const meta = titles.get(String(id));
        const label = meta?.title ? String(meta.title).slice(0, 42) : `#${id}`;
        return `<a href="/news/${encodeURIComponent(id)}" class="text-zinc-400 hover:text-accent" title="${escapeHtml(meta?.title || id)}">${escapeHtml(label)}</a>`;
      }).join('<span class="text-zinc-700"> · </span>');
      const more = (v.articleIds || []).length > 6
        ? ` <span class="text-zinc-600">+${(v.articleIds || []).length - 6}</span>`
        : '';
      return `<tr class="border-t border-zinc-800" data-news-row data-news-cc="${escapeHtml(filterCc)}" data-news-ip="${escapeHtml(v.ip)}">
        <td class="py-1.5 pr-3 whitespace-nowrap text-zinc-400">${v.lastSeen ? localTimeTag(v.lastSeen) : '…'}</td>
        <td class="py-1.5 pr-3 news-ip-mono text-zinc-100">${escapeHtml(v.ip)}</td>
        <td class="py-1.5 pr-3 whitespace-nowrap">
          ${cc ? `<span class="news-cc-flag" title="${escapeHtml(cc)}">${countryFlagEmoji(cc)}</span> ` : ''}
          <span class="text-zinc-200">${escapeHtml(countryLabel(cc))}</span>
          ${cc ? `<span class="text-zinc-600 text-xs ml-1">${escapeHtml(cc)}</span>` : ''}
        </td>
        <td class="py-1.5 pr-3 text-zinc-400 text-xs">${escapeHtml(pageBits.join(' + ') || '…')}</td>
        <td class="py-1.5 pr-3 text-right font-mono text-xs text-zinc-400">${v.hits || 1}</td>
        <td class="py-1.5 text-xs">${articleLinks || '<span class="text-zinc-600">Liste seulement</span>'}${more}</td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="6" class="py-3 text-zinc-600 text-sm">Aucune IP News aujourd’hui. Relance le cron visites ou attends ~10 min.</td></tr>';

  return `
    <div class="news-cc-toolbar">
      <label class="text-xs text-zinc-500">Pays
        <select id="news-cc-select" class="news-cc-select ml-1">${selectOptions}</select>
      </label>
      <label class="text-xs text-zinc-500">IP
        <input id="news-cc-search" class="news-cc-search ml-1" type="search" placeholder="filtrer une IP" autocomplete="off">
      </label>
      <span class="news-cc-meta" data-news-cc-count>${visitors.length} IP${visitors.length > 1 ? 's' : ''} aujourd’hui</span>
    </div>
    <div class="news-cc-chips mb-3">${chips}</div>
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-xs uppercase text-zinc-500">
          <tr>
            <th class="text-left py-1.5 pr-3 font-medium">Dernière visite</th>
            <th class="text-left py-1.5 pr-3 font-medium">IP</th>
            <th class="text-left py-1.5 pr-3 font-medium">Pays</th>
            <th class="text-left py-1.5 pr-3 font-medium">Pages</th>
            <th class="text-right py-1.5 pr-3 font-medium">Hits</th>
            <th class="text-left py-1.5 font-medium">Articles</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="text-[11px] text-zinc-600 mt-2">IPs issues des logs nginx (guests inclus, bots exclus). Pays via géoloc IP mise en cache. Pas exposé hors /admin.</p>
  `;
}

const NEWS_IP_FILTER_SCRIPT = `(function () {
  var root = document.querySelector('[data-news-ip-monitor]');
  if (!root) return;
  var select = document.getElementById('news-cc-select');
  var search = document.getElementById('news-cc-search');
  var countEl = root.querySelector('[data-news-cc-count]');
  var rows = Array.prototype.slice.call(root.querySelectorAll('[data-news-row]'));
  var chips = Array.prototype.slice.call(root.querySelectorAll('.news-cc-chip'));
  var activeCc = '';

  function apply() {
    var q = ((search && search.value) || '').trim().toLowerCase();
    var shown = 0;
    rows.forEach(function (row) {
      var cc = row.getAttribute('data-news-cc') || '';
      var ip = (row.getAttribute('data-news-ip') || '').toLowerCase();
      var matchCc = !activeCc || cc === activeCc;
      var matchIp = !q || ip.indexOf(q) !== -1;
      var ok = matchCc && matchIp;
      row.hidden = !ok;
      if (ok) shown += 1;
    });
    if (countEl) {
      var label = shown + ' IP' + (shown > 1 ? 's' : '');
      if (activeCc) label += ' · ' + (activeCc === 'unknown' ? 'pays inconnu' : activeCc);
      if (q) label += ' · filtre IP';
      countEl.textContent = label;
    }
    chips.forEach(function (chip) {
      chip.classList.toggle('is-active', (chip.getAttribute('data-news-cc') || '') === activeCc);
    });
    if (select && select.value !== activeCc) select.value = activeCc;
  }

  function setCountry(cc) {
    activeCc = cc || '';
    apply();
  }

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var next = chip.getAttribute('data-news-cc') || '';
      setCountry(next === activeCc ? '' : next);
    });
  });
  if (select) select.addEventListener('change', function () { setCountry(select.value); });
  if (search) search.addEventListener('input', apply);
})();`;

const NEWS_ARTICLES_DAY_SCRIPT = `(function () {
  var root = document.querySelector('[data-news-articles-day]');
  var hold = document.getElementById('news-articles-by-day');
  if (!root || !hold) return;
  var data = {};
  try { data = JSON.parse(hold.textContent || '{}'); } catch (e) { return; }
  var today = data.today || '';
  var minDate = data.minDate || '';
  var maxDate = data.maxDate || today;
  var selected = data.selected || today;
  var articlesByDay = data.articles || {};
  var dateInput = root.querySelector('[data-news-articles-date]');
  var selectEl = root.querySelector('[data-news-articles-select]');
  var prevBtn = root.querySelector('[data-news-articles-prev]');
  var nextBtn = root.querySelector('[data-news-articles-next]');
  var todayBtn = root.querySelector('[data-news-articles-today]');
  var tbody = root.querySelector('[data-news-articles-body]');
  var countEl = root.querySelector('[data-news-articles-count]');
  var section = document.getElementById('news-articles');
  var titleEl = section ? section.querySelector('.admin-section__title') : null;
  var subtitleEl = section ? section.querySelector('.admin-section__subtitle') : null;
  var months = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];

  function escapeHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function formatDay(dateStr) {
    var m = String(dateStr || '').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
    if (!m) return dateStr || '…';
    var month = months[Number(m[2]) - 1] || m[2];
    return Number(m[3]) + ' ' + month + ' ' + m[1];
  }
  function shiftDay(dateStr, delta) {
    var m = String(dateStr || '').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
    if (!m) return '';
    var dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta));
    if (isNaN(dt.getTime())) return '';
    return dt.toISOString().slice(0, 10);
  }
  function rowsHtml(list) {
    if (!list.length) {
      return '<tr><td colspan="3" class="py-3 text-zinc-600 text-sm">Aucun article visité pour ce jour (ou le détail par article n’était pas encore enregistré).</td></tr>';
    }
    return list.map(function (a) {
      return '<tr class="border-t border-zinc-800">'
        + '<td class="py-1.5 pr-3 font-mono text-xs text-zinc-500">' + escapeHtml(String(a.id)) + '</td>'
        + '<td class="py-1.5 pr-3"><a href="/news/' + encodeURIComponent(a.id) + '" class="text-zinc-200 hover:text-accent">' + escapeHtml(a.title) + '</a>'
        + (a.published ? '' : '<span class="ml-2 text-[10px] uppercase text-amber-400">non publié</span>')
        + '</td>'
        + '<td class="py-1.5 text-right font-mono">' + a.uniqueIps + '</td>'
        + '</tr>';
    }).join('');
  }
  function titleFor(day) {
    if (day && day === today) return 'Articles les plus lus aujourd’hui';
    return 'Articles les plus lus · ' + formatDay(day);
  }
  function subtitleFor(day, list) {
    var base = 'Une personne = une IP, même si elle relit l’article';
    if (day && day !== today) base += ' · ' + formatDay(day);
    if (list.length) base += ' · ' + list.length + ' article' + (list.length > 1 ? 's' : '');
    return base;
  }
  function setDay(day, push) {
    if (!day) return;
    if (minDate && day < minDate) day = minDate;
    if (maxDate && day > maxDate) day = maxDate;
    selected = day;
    var list = articlesByDay[day] || [];
    if (tbody) tbody.innerHTML = rowsHtml(list);
    if (countEl) countEl.textContent = list.length ? (list.length + ' article' + (list.length > 1 ? 's' : '')) : 'aucun article';
    if (dateInput && dateInput.value !== day) dateInput.value = day;
    if (selectEl && selectEl.value !== day) selectEl.value = day;
    if (titleEl) titleEl.textContent = titleFor(day);
    if (subtitleEl) subtitleEl.textContent = subtitleFor(day, list);
    if (prevBtn) prevBtn.disabled = !!(minDate && shiftDay(day, -1) < minDate);
    if (nextBtn) nextBtn.disabled = !!(maxDate && shiftDay(day, 1) > maxDate);
    if (todayBtn) todayBtn.classList.toggle('is-active', day === today);
    var url = new URL(window.location.href);
    if (day === today) url.searchParams.delete('day');
    else url.searchParams.set('day', day);
    if (push) url.hash = 'news-articles';
    var next = url.pathname + url.search + url.hash;
    if (push) history.pushState({ newsArticlesDay: day }, '', next);
    else if (next !== window.location.pathname + window.location.search + window.location.hash) {
      history.replaceState({ newsArticlesDay: day }, '', next);
    }
  }
  if (dateInput) dateInput.addEventListener('change', function () { setDay(dateInput.value, true); });
  if (selectEl) selectEl.addEventListener('change', function () { setDay(selectEl.value, true); });
  if (prevBtn) prevBtn.addEventListener('click', function () { setDay(shiftDay(selected, -1), true); });
  if (nextBtn) nextBtn.addEventListener('click', function () { setDay(shiftDay(selected, 1), true); });
  if (todayBtn) todayBtn.addEventListener('click', function () { setDay(today, true); });
  document.addEventListener('click', function (e) {
    var link = e.target.closest('a[data-news-articles-day-link]');
    if (!link) return;
    var day = link.getAttribute('data-news-articles-day-link');
    if (!day) return;
    e.preventDefault();
    setDay(day, true);
    if (section && section.scrollIntoView) section.scrollIntoView({ block: 'start' });
  });
  window.addEventListener('popstate', function () {
    var params = new URLSearchParams(window.location.search);
    setDay(params.get('day') || today, false);
  });
  setDay(selected, false);
})();`;

function renderWebhookChannelChecks(channels) {
  const ch = channels || defaultWebhookChannels();
  const items = [
    { name: 'channel_news', on: ch.news, label: 'News guez.io' },
    { name: 'channel_mamytwink', on: ch.mamytwink, label: 'Mamytwink' }
  ];
  return `<div class="admin-wh-chans" role="group" aria-label="Types d’envoi">
    ${items.map((it) => `<label class="admin-wh-chan"><input type="checkbox" name="${it.name}" value="1"${it.on ? ' checked' : ''}><span>${it.label}</span></label>`).join('')}
  </div>`;
}

function renderNewsWebhookRequestRows(csrf, pending) {
  return pending.map((r) => {
    const id = encodeURIComponent(r.id);
    const chans = [
      r.channels?.news ? 'News' : null,
      r.channels?.mamytwink ? 'Mamytwink' : null
    ].filter(Boolean).join(' · ') || '—';
    const when = r.createdAt ? escapeHtml(String(r.createdAt).replace('T', ' ').slice(0, 16)) : '';
    return `<form method="post" action="/admin/discord/webhook-requests/${id}/approve" class="admin-wh-row admin-wh-row--locked">
      ${csrf}
      <div class="admin-wh-view">
        <div class="admin-wh-view__label"><span class="text-sky-400 text-xs uppercase tracking-wide mr-2">News</span>${escapeHtml(r.label || 'Sans nom')} <span class="text-zinc-500 font-normal">· ${escapeHtml(chans)}</span></div>
        <div class="admin-wh-view__url">${escapeHtml(r.contact || '')} · ${escapeHtml(r.url)}${r.note ? ` · ${escapeHtml(r.note)}` : ''}${when ? ` · ${when}` : ''}</div>
      </div>
      <div class="admin-wh-row__actions">
        <button type="submit" class="admin-wh-btn" data-confirm="Approuver et ajouter ce webhook news ?">Approuver</button>
        <button type="submit" class="admin-wh-btn admin-wh-btn--danger" formaction="/admin/discord/webhook-requests/${id}/reject" data-confirm="Refuser cette demande ?">Refuser</button>
      </div>
    </form>`;
  }).join('');
}

function renderWatchlistWebhookRequestRows(csrf, pending) {
  return pending.map((r) => {
    const id = encodeURIComponent(r.id);
    const when = r.createdAt ? escapeHtml(String(r.createdAt).replace('T', ' ').slice(0, 16)) : '';
    return `<form method="post" action="/admin/discord/watchlist-webhook-requests/${id}/approve" class="admin-wh-row admin-wh-row--locked">
      ${csrf}
      <div class="admin-wh-view">
        <div class="admin-wh-view__label"><span class="text-emerald-400 text-xs uppercase tracking-wide mr-2">Watchlist</span>${escapeHtml(r.label || 'Sans nom')} <span class="text-zinc-500 font-normal">· compte ${escapeHtml(r.guezUsername || '—')}</span></div>
        <div class="admin-wh-view__url">${escapeHtml(r.contact || '')} · ${escapeHtml(r.url)}${when ? ` · ${when}` : ''}</div>
        ${r.note ? `<div class="admin-wh-view__url mt-1 text-zinc-400">Filtres / note : ${escapeHtml(r.note)}</div>` : ''}
      </div>
      <div class="admin-wh-row__actions">
        <button type="submit" class="admin-wh-btn" data-confirm="Approuver et ajouter ce webhook watchlist (filtres à peaufiner ensuite) ?">Approuver</button>
        <button type="submit" class="admin-wh-btn admin-wh-btn--danger" formaction="/admin/discord/watchlist-webhook-requests/${id}/reject" data-confirm="Refuser cette demande Watchlist ?">Refuser</button>
      </div>
    </form>`;
  }).join('');
}

function renderResolvedWebhookRequestHistory() {
  const newsIds = new Set(listNewsDiscordWebhooks().map((w) => w.id));
  const wlIds = new Set(listWatchlistDiscordWebhooks().map((w) => w.id));
  const rows = [
    ...listAllNewsWebhookRequests()
      .filter((r) => r.status && r.status !== 'pending')
      .map((r) => ({ ...r, kind: 'news' })),
    ...listAllWatchlistWebhookRequests()
      .filter((r) => r.status && r.status !== 'pending')
      .map((r) => ({ ...r, kind: 'watchlist' }))
  ].sort((a, b) => String(b.resolvedAt || b.createdAt || '').localeCompare(String(a.resolvedAt || a.createdAt || '')));

  if (!rows.length) {
    return `<details class="admin-wl-fieldset mt-4">
      <summary class="admin-wl-legend cursor-pointer select-none">Historique · 0 traitée</summary>
      <p class="text-sm text-zinc-500 mt-3">Aucune demande traitée pour l’instant.</p>
    </details>`;
  }

  const body = rows.map((r) => {
    const approved = r.status === 'approved';
    const status = approved ? 'Approuvée' : (r.status === 'rejected' ? 'Refusée' : escapeHtml(String(r.status)));
    const statusClass = approved ? 'text-emerald-400' : 'text-red-300';
    const kind = r.kind === 'watchlist' ? 'Watchlist' : 'News';
    const kindClass = r.kind === 'watchlist' ? 'text-emerald-400' : 'text-sky-400';
    const stillActive = approved && r.webhookId && (r.kind === 'watchlist' ? wlIds.has(r.webhookId) : newsIds.has(r.webhookId));
    const presence = !approved
      ? ''
      : (stillActive ? 'Toujours dans les webhooks actifs.' : 'Plus dans les webhooks actifs.');
    const who = r.resolvedBy ? `par ${escapeHtml(r.resolvedBy)}` : '';
    const when = r.resolvedAt ? localTimeTag(r.resolvedAt) : '';
    const submitted = r.createdAt ? localTimeTag(r.createdAt) : '';
    const account = r.kind === 'watchlist' && r.guezUsername
      ? ` · compte ${escapeHtml(r.guezUsername)}`
      : '';
    return `<div class="admin-wh-row admin-wh-row--locked">
      <div class="admin-wh-view">
        <div class="admin-wh-view__label"><span class="${statusClass} text-xs uppercase tracking-wide mr-2">${status}</span><span class="${kindClass} text-xs uppercase tracking-wide mr-2">${kind}</span>${escapeHtml(r.label || 'Sans nom')}${account}</div>
        <div class="admin-wh-view__url">${r.contact ? `${escapeHtml(r.contact)} · ` : ''}${escapeHtml(r.url || '')}</div>
        ${r.note ? `<div class="admin-wh-view__url mt-1 text-zinc-400">${escapeHtml(r.note)}</div>` : ''}
        <div class="admin-wh-view__url mt-1">Soumise ${submitted}${when ? ` · traitée ${when}` : ''}${who ? ` ${who}` : ''}${r.webhookId ? ` · ${escapeHtml(r.webhookId)}` : ''}${presence ? ` · ${presence}` : ''}</div>
      </div>
    </div>`;
  }).join('');

  const noun = rows.length > 1 ? 'traitées' : 'traitée';
  return `<details class="admin-wl-fieldset mt-4" open>
    <summary class="admin-wl-legend cursor-pointer select-none">Historique · ${rows.length} ${noun}</summary>
    <p class="text-sm text-zinc-500 mt-3 mb-2">Demandes approuvées et refusées. L’URL reste ici pour la recopier.</p>
    <div class="mt-2">${body}</div>
  </details>`;
}

function renderPendingWebhookRequestsSection(csrf) {
  const newsPending = listPendingNewsWebhookRequests();
  const wlPending = listPendingWatchlistWebhookRequests();
  const total = newsPending.length + wlPending.length;

  const newsBlock = newsPending.length
    ? renderNewsWebhookRequestRows(csrf, newsPending)
    : `<p class="text-sm text-zinc-500 mb-1">Aucune demande News. Formulaire : <a class="text-emerald-400 hover:underline" href="/discord#news-webhook">/discord#news-webhook</a>.</p>`;

  const wlBlock = wlPending.length
    ? renderWatchlistWebhookRequestRows(csrf, wlPending)
    : `<p class="text-sm text-zinc-500 mb-1">Aucune demande Watchlist. Formulaire : <a class="text-emerald-400 hover:underline" href="/discord#watchlist-webhook">/discord#watchlist-webhook</a>.</p>`;

  return `
    <p class="text-sm text-zinc-400 mb-4">
      ${total} demande(s) publique(s) en attente. News et Watchlist sont listées à part.
      Approuver ajoute le webhook tout de suite. L’historique en bas garde l’URL, le contact et la date.
      Après une approbation Watchlist, ajuste les filtres dans la section clés timed.
    </p>
    <details class="admin-wl-fieldset mb-4" open>
      <summary class="admin-wl-legend cursor-pointer select-none">News · ${newsPending.length} en attente</summary>
      <div class="mt-3">${newsBlock}</div>
    </details>
    <details class="admin-wl-fieldset" open>
      <summary class="admin-wl-legend cursor-pointer select-none">Watchlist · ${wlPending.length} en attente</summary>
      <div class="mt-3">${wlBlock}</div>
    </details>
    ${renderResolvedWebhookRequestHistory()}
  `;
}

function renderNewsDiscordWebhooksSection(csrf, { editId = '' } = {}) {
  const hooks = listNewsDiscordWebhooks();
  const editing = String(editId || '').trim();
  const rows = hooks.length
    ? hooks.map((w) => {
      const id = encodeURIComponent(w.id);
      const isEdit = editing && editing === w.id;
      const testBtn = `<button type="submit" class="admin-wh-btn" formaction="/admin/discord/news-webhooks/${id}/test" data-confirm="Envoyer les 3 dernières news guez.io sur ce serveur Discord ?">Tester 3 news</button>`;
      const mamyBtn = `<button type="submit" class="admin-wh-btn" formaction="/admin/discord/news-webhooks/${id}/mamytwink-test" data-confirm="Envoyer les 3 dernières news Mamytwink sur ce serveur Discord ?">Tester Mamytwink</button>`;
      const delBtn = `<button type="submit" class="admin-wh-btn admin-wh-btn--danger" formaction="/admin/discord/news-webhooks/${id}/delete" data-confirm="Supprimer ce webhook ?">Supprimer</button>`;
      const chans = renderWebhookChannelChecks(w.channels);
      if (!isEdit) {
        return `
      <form method="post" action="/admin/discord/news-webhooks/${id}" class="admin-wh-row admin-wh-row--locked">
        ${csrf}
        <input type="hidden" name="url" value="${escapeHtml(w.url)}">
        <input type="hidden" name="label" value="${escapeHtml(w.label || '')}">
        <div class="admin-wh-view">
          <div class="admin-wh-view__label">${escapeHtml(w.label || 'Sans nom')}</div>
          <div class="admin-wh-view__url">${escapeHtml(w.url)}</div>
        </div>
        ${chans}
        <div class="admin-wh-row__actions">
          <button type="submit" class="admin-wh-btn">Enregistrer</button>
          <a class="admin-wh-btn" href="/admin/discord?edit=${id}">Modifier</a>
          ${testBtn}
          ${mamyBtn}
          ${delBtn}
        </div>
      </form>`;
      }
      return `
      <form method="post" action="/admin/discord/news-webhooks/${id}" class="admin-wh-row admin-wh-row--edit">
        ${csrf}
        <input type="url" name="url" required value="${escapeHtml(w.url)}" placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false">
        <input type="text" name="label" maxlength="80" value="${escapeHtml(w.label || '')}" placeholder="Nom du serveur (rappel)">
        ${chans}
        <div class="admin-wh-row__actions">
          <button type="submit" class="admin-wh-btn">Enregistrer</button>
          <a class="admin-wh-btn" href="/admin/discord">Annuler</a>
          ${testBtn}
          ${mamyBtn}
          ${delBtn}
        </div>
      </form>`;
    }).join('')
    : '<p class="text-sm text-zinc-500 mb-2">Aucun webhook pour l’instant. Ajoute-en un ci-dessous.</p>';

  const addDefaults = defaultWebhookChannels();
  return `
    <p class="text-sm text-zinc-400 mb-3">
      Coche, pour chaque salon, ce qu’il reçoit : <strong class="text-zinc-200">News guez.io</strong> (articles /news)
      et <strong class="text-zinc-200">Mamytwink</strong> (RSS).
      Les cases actuelles suivent le setup déjà en place (news partout, Mamytwink sur Nirinah).
      L’URL vient de Discord (Paramètres du salon, Intégrations, Webhooks).
    </p>
    ${rows}
    <form method="post" action="/admin/discord/news-webhooks" class="admin-wh-row admin-wh-add">
      ${csrf}
      <input type="url" name="url" required placeholder="https://discord.com/api/webhooks/…" autocomplete="off" spellcheck="false">
      <input type="text" name="label" maxlength="80" placeholder="Nom du serveur (rappel)">
      ${renderWebhookChannelChecks(addDefaults)}
      <div class="admin-wh-row__actions">
        <button type="submit" class="admin-wh-btn"${hooks.length >= MAX_WEBHOOKS ? ' disabled' : ''}>${hooks.length >= MAX_WEBHOOKS ? 'Limite atteinte' : 'Ajouter'}</button>
      </div>
    </form>
    ${hooks.length ? `
    <div class="mt-3 flex flex-wrap gap-2">
      <form method="post" action="/admin/discord/news-webhooks-test">
        ${csrf}
        <button type="submit" class="admin-wh-btn" data-confirm="Envoyer les 3 dernières news guez.io aux salons cochés News guez.io ?">Tester les 3 dernières news (salons cochés)</button>
      </form>
      <form method="post" action="/admin/discord/mamytwink-test">
        ${csrf}
        <button type="submit" class="admin-wh-btn" data-confirm="Envoyer les 3 dernières news Mamytwink aux salons cochés Mamytwink ?">Tester 3 news Mamytwink (salons cochés)</button>
      </form>
    </div>` : ''}
    <p class="text-xs text-zinc-600 mt-2">${hooks.length} / ${MAX_WEBHOOKS} webhooks</p>
  `;
}

function renderNewsArticleTableRows(articles) {
  if (!articles.length) {
    return '<tr><td colspan="3" class="py-3 text-zinc-600 text-sm">Aucun article visité pour ce jour (ou le détail par article n’était pas encore enregistré).</td></tr>';
  }
  return articles.map((a) => `
      <tr class="border-t border-zinc-800">
        <td class="py-1.5 pr-3 font-mono text-xs text-zinc-500">${escapeHtml(String(a.id))}</td>
        <td class="py-1.5 pr-3">
          <a href="/news/${encodeURIComponent(a.id)}" class="text-zinc-200 hover:text-accent">${escapeHtml(a.title)}</a>
          ${a.published ? '' : '<span class="ml-2 text-[10px] uppercase text-amber-400">non publié</span>'}
        </td>
        <td class="py-1.5 text-right font-mono">${a.uniqueIps}</td>
      </tr>`).join('');
}

function newsPipelineStatusBadge(status) {
  const map = {
    published: { label: 'Publié', cls: 'text-emerald-400' },
    qa_fail: { label: 'QA fail', cls: 'text-rose-400' },
    pending_enrich: { label: 'Enrich…', cls: 'text-amber-400' },
    pending_translate: { label: 'Trad…', cls: 'text-amber-400' },
    error: { label: 'Erreur', cls: 'text-rose-400' },
    skipped: { label: 'Ignoré', cls: 'text-zinc-500' },
    missing: { label: 'Absent store', cls: 'text-rose-400' },
    incomplete: { label: 'Incomplet', cls: 'text-amber-400' }
  };
  const m = map[status] || { label: String(status || '?'), cls: 'text-zinc-400' };
  return `<span class="text-[11px] uppercase tracking-wide font-medium ${m.cls}">${escapeHtml(m.label)}</span>`;
}

function formatPipelineAge(ageMs) {
  if (!Number.isFinite(ageMs) || ageMs === Number.POSITIVE_INFINITY) return '—';
  const h = ageMs / 3600000;
  if (h < 1) return `${Math.max(1, Math.round(ageMs / 60000))} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} j`;
}

function renderNewsPipelineMonitorSection(pipeline) {
  if (!pipeline) {
    return renderAdminSection('news-pipeline', 'Publication Wowhead (LIVE + PTR)', `
      <p class="text-sm text-zinc-500">Monitoring indisponible pour le moment.</p>
    `, { subtitle: 'comparaison store guez.io vs flux Wowhead', defaultOpen: true });
  }

  const c = pipeline.counts || {};
  const unpublished = pipeline.unpublished || [];
  const grace = pipeline.pendingGraceMinutes || 90;
  const toneOk = pipeline.ok ? 'ok' : (c.qa_fail || c.error || c.missing ? 'hot' : 'warn');
  const statusLine = pipeline.ok
    ? 'Toutes les news LIVE/PTR du store sont publiées (ou volontairement ignorées).'
    : `${unpublished.length} article(s) non publié(s) sur guez.io — la cloche te prévient quand c’est bloqué (compte guezio).`;

  const kpis = `
    <div class="admin-cc__grid mb-4" style="grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr))">
      <div class="admin-kpi admin-kpi--${toneOk}">
        <div class="admin-kpi__label">État pipeline</div>
        <div class="admin-kpi__value">${pipeline.ok ? 'OK' : 'À traiter'}</div>
        <div class="admin-kpi__hint">${pipeline.ok ? 'rien de bloqué' : `${c.alertable || 0} alerte(s)`}</div>
      </div>
      <div class="admin-kpi admin-kpi--ok">
        <div class="admin-kpi__label">Publiées</div>
        <div class="admin-kpi__value">${c.published || 0}</div>
        <div class="admin-kpi__hint">LIVE ${c.live || 0} · PTR ${c.ptr || 0}</div>
      </div>
      <div class="admin-kpi admin-kpi--hot">
        <div class="admin-kpi__label">QA fail</div>
        <div class="admin-kpi__value">${c.qa_fail || 0}</div>
        <div class="admin-kpi__hint">gate traduction</div>
      </div>
      <div class="admin-kpi admin-kpi--warn">
        <div class="admin-kpi__label">En cours</div>
        <div class="admin-kpi__value">${(c.pending_enrich || 0) + (c.pending_translate || 0)}</div>
        <div class="admin-kpi__hint">enrich / trad (&lt; ${grace} min = normal)</div>
      </div>
      <div class="admin-kpi admin-kpi--hot">
        <div class="admin-kpi__label">Erreurs / absents</div>
        <div class="admin-kpi__value">${(c.error || 0) + (c.missing || 0) + (c.incomplete || 0)}</div>
        <div class="admin-kpi__hint">trad error · manquant RSS</div>
      </div>
      <div class="admin-kpi">
        <div class="admin-kpi__label">Ignorés</div>
        <div class="admin-kpi__value">${c.skipped || 0}</div>
        <div class="admin-kpi__hint">dumps dataminés</div>
      </div>
    </div>`;

  const metaBits = [
    pipeline.fetchedAt ? `RSS store ${escapeHtml(String(pipeline.fetchedAt))}` : null,
    pipeline.snapshotUpdatedAt ? `snapshot ${escapeHtml(String(pipeline.snapshotUpdatedAt))}` : null,
    pipeline.rssItemCount != null ? `RSS monitor ${pipeline.rssItemCount} items` : null
  ].filter(Boolean).join(' · ');

  const rows = unpublished.length
    ? unpublished.map((r) => {
      const ch = newsPipelineChannelLabel(r.channel);
      const wowUrl = r.url
        ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" class="text-sky-400 hover:underline">Wowhead</a>`
        : '—';
      const guezUrl = r.status === 'published'
        ? `<a href="/news/${encodeURIComponent(r.id)}" class="text-emerald-400 hover:underline">/news/${escapeHtml(r.id)}</a>`
        : `<span class="text-zinc-600">non publié</span>`;
      const errs = (r.qaErrors || []).slice(0, 3).map((e) => escapeHtml(String(e))).join('<br>');
      const reason = escapeHtml(String(r.reason || '—'));
      return `<tr class="border-t border-zinc-800 align-top">
        <td class="py-1.5 pr-3 font-mono text-xs text-zinc-500">${escapeHtml(String(r.id))}</td>
        <td class="py-1.5 pr-3 text-xs text-zinc-400">${escapeHtml(ch)}</td>
        <td class="py-1.5 pr-3 text-zinc-200">${escapeHtml(r.title || '')}</td>
        <td class="py-1.5 pr-3">${newsPipelineStatusBadge(r.status)}</td>
        <td class="py-1.5 pr-3 text-xs text-zinc-400 max-w-[18rem]">
          <div>${reason}</div>
          ${errs ? `<div class="mt-1 text-rose-300/90 font-mono text-[10px] leading-snug">${errs}</div>` : ''}
        </td>
        <td class="py-1.5 pr-3 text-right text-xs text-zinc-500 whitespace-nowrap">${escapeHtml(formatPipelineAge(r.ageMs))}</td>
        <td class="py-1.5 text-xs whitespace-nowrap">${wowUrl} · ${guezUrl}</td>
      </tr>`;
    }).join('')
    : `<tr><td colspan="7" class="py-3 text-zinc-500 text-sm">Aucune news LIVE/PTR en attente ou bloquée — tout est aligné avec le store.</td></tr>`;

  return renderAdminSection('news-pipeline', 'Publication Wowhead (LIVE + PTR)', `
    <p class="text-sm text-zinc-400 mb-3">${escapeHtml(statusLine)}</p>
    ${kpis}
    ${metaBits ? `<p class="text-[11px] text-zinc-600 mb-3 font-mono">${metaBits}</p>` : ''}
    <div class="overflow-x-auto" style="max-height:min(42vh,28rem);overflow:auto">
      <table class="w-full text-sm">
        <thead class="text-xs uppercase text-zinc-500 sticky top-0 bg-zinc-950">
          <tr>
            <th class="text-left py-1.5 pr-3 font-medium">ID</th>
            <th class="text-left py-1.5 pr-3 font-medium">Canal</th>
            <th class="text-left py-1.5 pr-3 font-medium">Titre</th>
            <th class="text-left py-1.5 pr-3 font-medium">Statut</th>
            <th class="text-left py-1.5 pr-3 font-medium">Détail</th>
            <th class="text-right py-1.5 pr-3 font-medium">Âge</th>
            <th class="text-left py-1.5 font-medium">Liens</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `, {
    subtitle: 'Live store + snapshot cron · alerte cloche guezio si bloqué',
    defaultOpen: true,
    scrollBody: false
  });
}

function newsArticlesSectionTitle(selectedDay, todayDate) {
  if (selectedDay && selectedDay === todayDate) return 'Articles les plus lus aujourd’hui';
  return `Articles les plus lus · ${formatVisitDayFr(selectedDay, true)}`;
}

function newsArticlesSectionSubtitle(selectedDay, todayDate, count) {
  let subtitle = 'Une personne = une IP, même si elle relit l’article';
  if (selectedDay && selectedDay !== todayDate) subtitle += ` · ${formatVisitDayFr(selectedDay, true)}`;
  if (count) subtitle += ` · ${count} article${count > 1 ? 's' : ''}`;
  return subtitle;
}

function renderNewsMonitoringPage({
  visits,
  loggedVisits,
  optIns,
  llmReport,
  newsIpData,
  csrf = '',
  editWebhookId = '',
  historyMap = {},
  selectedDay = '',
  pipeline = null
}) {
  const today = visits?.today || visits || null;
  const todayDate = visits?.date || null;
  const listIps = today?.news ?? visits?.news ?? 0;
  const articleIps = today?.['news-article'] ?? visits?.newsArticle ?? 0;
  const newsTotal = listIps + articleIps;
  const hourly = today?.newsHourly || today?.hourly || {};
  const titles = newsArticleTitleMap();
  const availableDays = newsArticleHistoryDays(historyMap, todayDate);
  const minDate = availableDays.length ? availableDays[availableDays.length - 1] : todayDate;
  const maxDate = todayDate || (availableDays[0] || '');
  const day = clampNewsArticlesDay(selectedDay, { todayDate, minDate, maxDate });
  const topArticles = enrichNewsArticles(
    newsArticlesForHistoryDay(historyMap, day, {
      todayDate,
      todayArticles: today?.newsArticles || visits?.newsArticles || []
    }),
    titles
  );
  const articlesByDay = {};
  for (const d of availableDays) {
    articlesByDay[d] = enrichNewsArticles(
      newsArticlesForHistoryDay(historyMap, d, {
        todayDate,
        todayArticles: today?.newsArticles || visits?.newsArticles || []
      }),
      titles
    );
  }
  const articlesPayload = JSON.stringify({
    today: todayDate || '',
    selected: day,
    minDate: minDate || '',
    maxDate: maxDate || '',
    articles: articlesByDay
  }).replace(/</g, '\\u003c');
  const dayOptions = availableDays.map((d) => {
    const label = d === todayDate
      ? `${formatVisitDayFr(d, true)} · aujourd’hui`
      : formatVisitDayFr(d, true);
    return `<option value="${escapeHtml(d)}"${d === day ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');
  const prevDay = shiftIsoDay(day, -1);
  const nextDay = shiftIsoDay(day, 1);
  const prevDisabled = minDate && prevDay < minDate ? ' disabled' : '';
  const nextDisabled = maxDate && nextDay > maxDate ? ' disabled' : '';

  const hist = (visits?.history || []).slice(-21);
  const histRows = hist.length
    ? hist.map((d) => {
      const news = (d.news || 0) + (d['news-article'] || 0);
      const canOpenArticles = Object.prototype.hasOwnProperty.call(articlesByDay, d.date);
      const dayCell = canOpenArticles
        ? `<a href="/admin/news?day=${encodeURIComponent(d.date)}#news-articles" data-news-articles-day-link="${escapeHtml(d.date)}" class="text-zinc-300 hover:text-accent">${escapeHtml(d.date)}</a>`
        : escapeHtml(d.date);
      return `<tr class="border-t border-zinc-800">
        <td class="py-1.5 pr-3 text-zinc-400 font-mono text-xs">${dayCell}</td>
        <td class="py-1.5 pr-3 text-right">${d.news ?? 0}</td>
        <td class="py-1.5 pr-3 text-right">${d['news-article'] ?? 0}</td>
        <td class="py-1.5 text-right text-emerald-400/90 font-medium">${news}</td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="4" class="py-3 text-zinc-600 text-sm">Pas encore d’historique News.</td></tr>';

  const articleRows = renderNewsArticleTableRows(topArticles);

  const loggedRows = (loggedVisits || []).length
    ? loggedVisits.map((v) => {
      const articleMatch = String(v.path || '').match(/^\/news\/(\d+)/);
      const meta = articleMatch ? titles.get(articleMatch[1]) : null;
      const what = articleMatch
        ? (meta?.title || `Article ${articleMatch[1]}`)
        : 'Liste /news';
      return `<tr class="border-t border-zinc-800">
        <td class="py-1.5 pr-3 whitespace-nowrap text-zinc-400">${localTimeTag(v.visited_at)}</td>
        <td class="py-1.5 pr-3"><a href="/admin/users/${v.user_id}" class="text-emerald-400 hover:underline">${escapeHtml(v.username || `user#${v.user_id}`)}</a></td>
        <td class="py-1.5 pr-3 text-zinc-200">${escapeHtml(what)}</td>
        <td class="py-1.5 text-zinc-500 font-mono text-xs">${escapeHtml(v.path)}</td>
      </tr>`;
    }).join('')
    : '<tr><td colspan="4" class="py-3 text-zinc-600 text-sm">Aucun compte connecté n’a ouvert /news récemment (les guests n’apparaissent que dans les IPs uniques).</td></tr>';

  const llmUsd = llmReport?.today?.usd != null ? `$${Number(llmReport.today.usd).toFixed(2)}` : '…';
  const uniqueNewsIps = (newsIpData?.visitors || []).length;
  const uniqueCountries = new Set(
    (newsIpData?.visitors || []).map((v) => v.country).filter(Boolean)
  ).size;

  return `
    ${renderNewsPipelineMonitorSection(pipeline)}

    <p class="text-sm text-zinc-400 mb-4 mt-6">
      Deux mesures distinctes. <strong class="text-zinc-200">IPs uniques</strong> = tous les visiteurs (y compris non connectés), via les logs nginx, bots exclus.
      <strong class="text-zinc-200">Comptes connectés</strong> = membres guez.io qui ont ouvert une page News (historique limité par compte).
      Le tableau IPs liste chaque visiteur et son pays, avec un filtre.
    </p>
    <div class="admin-cc__grid mb-5" style="grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr))">
      <div class="admin-kpi admin-kpi--ok">
        <div class="admin-kpi__label">News aujourd’hui</div>
        <div class="admin-kpi__value">${uniqueNewsIps || newsTotal}</div>
        <div class="admin-kpi__hint">IPs uniques (liste ou article)</div>
      </div>
      <div class="admin-kpi admin-kpi--info">
        <div class="admin-kpi__label">Page liste /news</div>
        <div class="admin-kpi__value">${listIps}</div>
        <div class="admin-kpi__hint">personnes différentes</div>
      </div>
      <div class="admin-kpi admin-kpi--info">
        <div class="admin-kpi__label">Articles lus</div>
        <div class="admin-kpi__value">${articleIps}</div>
        <div class="admin-kpi__hint">personnes différentes sur /news/id</div>
      </div>
      <div class="admin-kpi">
        <div class="admin-kpi__label">Pays détectés</div>
        <div class="admin-kpi__value">${uniqueCountries}</div>
        <div class="admin-kpi__hint">filtre dans le tableau IPs</div>
      </div>
      <div class="admin-kpi">
        <div class="admin-kpi__label">Alertes News opt-in</div>
        <div class="admin-kpi__value">${optIns}</div>
        <div class="admin-kpi__hint">comptes qui veulent la cloche News</div>
      </div>
      <div class="admin-kpi admin-kpi--warn">
        <div class="admin-kpi__label">Coût LLM du jour</div>
        <div class="admin-kpi__value">${escapeHtml(String(llmUsd))}</div>
        <div class="admin-kpi__hint">traduction / polish News</div>
      </div>
    </div>

    ${renderAdminSection('news-ips', 'Visiteurs News (IP + pays)', `
      <div data-news-ip-monitor>${renderNewsIpSection(newsIpData, titles)}</div>
    `, {
      subtitle: newsIpData?.lastUpdated
        ? `${(newsIpData.visitors || []).length} IP uniques · maj ${newsIpData.lastUpdated}`
        : 'liste des IPs nginx du jour, filtrable par pays',
      defaultOpen: true,
      scrollBody: true
    })}

    ${renderAdminSection('news-hours', 'Aujourd’hui par heure', renderNewsHourBars(hourly), {
      subtitle: visits?.lastUpdated ? `maj ${visits.lastUpdated}` : 'cron visites ~10 min',
      defaultOpen: true
    })}

    ${renderAdminSection('news-articles', newsArticlesSectionTitle(day, todayDate), `
      <div data-news-articles-day>
        <div class="news-articles-day-nav">
          <button type="button" class="admin-range-chip" data-news-articles-prev${prevDisabled} aria-label="Jour précédent">←</button>
          <input type="date" data-news-articles-date value="${escapeHtml(day || '')}"${minDate ? ` min="${escapeHtml(minDate)}"` : ''}${maxDate ? ` max="${escapeHtml(maxDate)}"` : ''} aria-label="Jour des articles les plus lus">
          <button type="button" class="admin-range-chip" data-news-articles-next${nextDisabled} aria-label="Jour suivant">→</button>
          <select data-news-articles-select aria-label="Choisir un jour">${dayOptions}</select>
          <button type="button" class="admin-range-chip${day === todayDate ? ' is-active' : ''}" data-news-articles-today>Aujourd’hui</button>
          <span class="news-cc-meta" data-news-articles-count>${topArticles.length ? `${topArticles.length} article${topArticles.length > 1 ? 's' : ''}` : 'aucun article'}</span>
        </div>
        <div class="overflow-x-auto" style="max-height:min(36vh,24rem);overflow:auto">
          <table class="w-full text-sm">
            <thead class="text-xs uppercase text-zinc-500">
              <tr>
                <th class="text-left py-1.5 pr-3 font-medium">ID</th>
                <th class="text-left py-1.5 pr-3 font-medium">Titre</th>
                <th class="text-right py-1.5 font-medium">IPs uniques</th>
              </tr>
            </thead>
            <tbody data-news-articles-body>${articleRows}</tbody>
          </table>
        </div>
      </div>
      <script type="application/json" id="news-articles-by-day">${articlesPayload}</script>
    `, {
      subtitle: newsArticlesSectionSubtitle(day, todayDate, topArticles.length),
      defaultOpen: true
    })}

    ${renderAdminSection('news-logged', 'Comptes connectés qui ont ouvert News', `
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="text-xs uppercase text-zinc-500">
            <tr>
              <th class="text-left py-1.5 pr-3 font-medium">Quand</th>
              <th class="text-left py-1.5 pr-3 font-medium">Compte</th>
              <th class="text-left py-1.5 pr-3 font-medium">Page</th>
              <th class="text-left py-1.5 font-medium">URL</th>
            </tr>
          </thead>
          <tbody>${loggedRows}</tbody>
        </table>
      </div>
    `, { subtitle: `${(loggedVisits || []).length} dernières lectures identifiées`, defaultOpen: true, scrollBody: true })}

    ${renderAdminSection('news-history', 'Historique 3 semaines', `
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="text-xs uppercase text-zinc-500">
            <tr>
              <th class="text-left py-1.5 pr-3 font-medium">Jour</th>
              <th class="text-right py-1.5 pr-3 font-medium">Liste</th>
              <th class="text-right py-1.5 pr-3 font-medium">Articles</th>
              <th class="text-right py-1.5 font-medium">Total</th>
            </tr>
          </thead>
          <tbody>${histRows}</tbody>
        </table>
      </div>
    `, { subtitle: 'IPs uniques par jour · clic sur une date pour voir les articles', defaultOpen: false, scrollBody: true })}
  `;
}

function loadFrStreamerLastRun() {
  try {
    const file = path.join(ROOT_DIR, 'backend', 'state', 'rio-fr-streaming-last-run.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function isPinnedFrStreamer(p) {
  // No hard-coded pinned streamer; order by score only.
  return false;
}

function loadFrStreamerDiscoveryRows() {
  const store = loadDiscoveryStore(ROOT_DIR);
  const players = Object.values(store.players || {});
  players.sort((a, b) => {
    const pinA = isPinnedFrStreamer(a) ? 0 : 1;
    const pinB = isPinnedFrStreamer(b) ? 0 : 1;
    if (pinA !== pinB) return pinA - pinB;
    const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (scoreDiff !== 0) return scoreDiff;
    return String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' });
  });
  return {
    updatedAt: store.updatedAt || null,
    players
  };
}

function isRecentlySeenLive(iso, withinMs = 25 * 60 * 1000) {
  if (!iso) return false;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return false;
  return Date.now() - t <= withinMs;
}

function formatSeasonBadge(scoreSeason) {
  if (!scoreSeason) return '';
  if (scoreSeason === LIVE_SEASON) {
    return '<span class="admin-fr-streamers__season admin-fr-streamers__season--s2">S2</span>';
  }
  if (String(scoreSeason).includes('mn-1')) {
    return '<span class="admin-fr-streamers__season admin-fr-streamers__season--s1">S1</span>';
  }
  return `<span class="admin-fr-streamers__season">${escapeHtml(scoreSeason)}</span>`;
}

function renderFrStreamerIdentityCell(p) {
  const playerUrl = playerPagePath(p.name, p.realmSlug);
  const specIcon = p.specIcon
    ? `<img src="${escapeHtml(p.specIcon)}" class="w-6 h-6 rounded-sm shrink-0" alt="" title="${escapeHtml(p.specName || '')}">`
    : (p.specId ? renderSpecIcon(p.specId, escapeHtml, { sizeClass: 'w-6 h-6' }) : '<span class="w-6 h-6 rounded-sm bg-zinc-800 shrink-0"></span>');
  const classSpec = [p.className, p.specName].filter(Boolean).join(' · ') || '…';
  const prevSpec = (p.prevSpecName || p.prevClassName)
    ? `<div class="text-[11px] text-amber-400/80">avant ${escapeHtml([p.prevClassName, p.prevSpecName].filter(Boolean).join(' · '))}</div>`
    : '';
  return `<div class="flex items-center gap-2.5 min-w-0">
    ${specIcon}
    <div class="min-w-0">
      <a href="${escapeHtml(playerUrl)}" class="text-zinc-100 font-medium hover:text-accent">${escapeHtml(p.name)}</a>
      <span class="text-zinc-500 text-sm"> ${escapeHtml(p.realmName || p.realmSlug || '')}</span>
      <div class="text-[11px] text-zinc-500">${escapeHtml(classSpec)}</div>
      ${prevSpec}
    </div>
  </div>`;
}

function renderFrStreamerTwitchCell(p) {
  const twitch = p.twitch ? String(p.twitch).toLowerCase() : '';
  if (!twitch) return '<span class="text-zinc-600">…</span>';
  const twitchUrl = `https://www.twitch.tv/${encodeURIComponent(twitch)}`;
  return `<a href="${escapeHtml(twitchUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 text-purple-300 hover:text-purple-200 text-sm">
    <i class="fa-brands fa-twitch"></i>
    <span>${escapeHtml(twitch)}</span>
  </a>`;
}

function renderFrStreamerScoreCell(p, rioTiers) {
  const score = Number(p.score) || 0;
  const scoreColor = rioScoreColor(score, rioTiers);
  const prev = p.prevSeasonScore != null && Number(p.prevSeasonScore) > 0
    ? `<div class="text-[10px] text-zinc-500 font-normal">S1 ${Number(p.prevSeasonScore).toFixed(0)}</div>`
    : '';
  return `<div class="font-mono font-semibold tabular-nums" style="color:${escapeHtml(scoreColor)}">${score.toFixed(1)}${formatSeasonBadge(p.scoreSeason)}</div>${prev}`;
}

function renderFrStreamersRecapTable(rows, rioTiers, emptyLabel) {
  if (!rows.length) {
    return `<p class="text-sm text-zinc-500 text-center py-4">${escapeHtml(emptyLabel)}</p>`;
  }
  const trs = rows.map((p) => {
    const playerUrl = playerPagePath(p.name, p.realmSlug);
    const rioUrl = p.profile_url || playerUrl;
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-2.5 px-3">${renderFrStreamerIdentityCell(p)}</td>
      <td class="py-2.5 px-3 text-center">${renderFrStreamerScoreCell(p, rioTiers)}</td>
      <td class="py-2.5 px-3">${renderFrStreamerTwitchCell(p)}</td>
      <td class="py-2.5 px-3 text-center text-xs text-zinc-400 whitespace-nowrap">${p.lastSeenLiveAt ? localTimeTag(p.lastSeenLiveAt) : '…'}</td>
      <td class="py-2.5 pr-3 text-center">
        <div class="inline-flex items-center justify-center gap-2.5">
          ${renderGuezPlayerLink(playerUrl)}
          <a href="${escapeHtml(rioUrl)}" target="_blank" rel="noopener" title="Raider.io" class="inline-flex items-center justify-center hover:scale-110 transition-transform shrink-0">
            <img src="${escapeHtml(RIO_ICON)}" class="w-5 h-5" alt="">
          </a>
        </div>
      </td>
    </tr>`;
  }).join('');
  return `<div class="bg-zinc-950/50 border border-zinc-800 overflow-x-auto rounded">
    <table class="w-full text-sm min-w-[40rem]">
      <thead class="text-zinc-400 text-[10px] uppercase tracking-wide border-b border-zinc-800">
        <tr>
          <th class="text-left py-2.5 px-3">Personnage</th>
          <th class="text-center py-2.5 px-3">Score S2</th>
          <th class="text-left py-2.5 px-3">Twitch</th>
          <th class="text-center py-2.5 px-3">Dernier live</th>
          <th class="text-center py-2.5 pr-3">Liens</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

const STREAMERS_ASSIGN_ADMIN_CSS = `
  .admin-streamer-aside-actions {
    display: flex; flex-direction: column; gap: 0.4rem; align-items: flex-end;
    min-width: 14rem; max-width: 24rem; margin-left: auto;
  }
  .admin-streamer-assign {
    display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; justify-content: flex-end;
    width: 100%;
  }
  .admin-streamer-assign input {
    background: #09090b; border: 1px solid #3f3f46; color: #e4e4e7;
    padding: 0.32rem 0.45rem; font-size: 0.75rem; min-width: 0; flex: 1 1 5.5rem;
  }
  .admin-streamer-assign input:focus { outline: none; border-color: #a78bfa; }
  .admin-streamer-assign .admin-wh-btn,
  .admin-streamer-aside-actions > form .admin-wh-btn {
    padding: 0.32rem 0.55rem; font-size: 0.7rem; white-space: nowrap;
  }
  .admin-streamer-overrides { margin-top: 1.25rem; }
  .admin-streamer-overrides table { width: 100%; font-size: 0.8125rem; }
  .admin-streamer-overrides th {
    font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.06em;
    color: #a1a1aa; font-weight: 650; text-align: left; padding: 0.45rem 0.5rem;
    border-bottom: 1px solid #27272a;
  }
  .admin-streamer-overrides td { padding: 0.55rem 0.5rem; border-bottom: 1px solid #18181b; vertical-align: top; }
  .admin-streamer-overrides tr:last-child td { border-bottom: 0; }
  .admin-streamer-badge {
    display: inline-flex; font-size: 0.65rem; font-weight: 700; letter-spacing: 0.04em;
    padding: 0.12rem 0.4rem; border: 1px solid #3f3f46; color: #d4d4d8;
  }
  .admin-streamer-badge--admin { border-color: rgba(167,139,250,0.45); color: #c4b5fd; }
  .admin-streamer-hint { font-size: 0.75rem; color: #71717a; margin: 0.35rem 0 0.75rem; }
  .admin-streamer-add { margin: 0.15rem 0 0.25rem; }
  .admin-streamer-add__fields {
    display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: flex-end;
  }
  .admin-streamer-add label {
    display: flex; flex-direction: column; gap: 0.28rem;
    font-size: 0.65rem; letter-spacing: 0.06em; text-transform: uppercase;
    color: #a1a1aa; font-weight: 650; flex: 1 1 11rem; min-width: 0;
  }
  .admin-streamer-add input {
    background: #09090b; border: 1px solid #3f3f46; color: #e4e4e7;
    padding: 0.42rem 0.5rem; font-size: 0.8125rem;
    text-transform: none; letter-spacing: normal; font-weight: 450;
  }
  .admin-streamer-add input:focus { outline: none; border-color: #a78bfa; }
  .admin-streamer-add .admin-wh-btn { height: 2.1rem; }
  .admin-realm-suggest {
    position: fixed; z-index: 80; margin: 0; padding: 0.2rem 0;
    background: #09090b; border: 1px solid #3f3f46; border-radius: 0;
    max-height: 16rem; overflow-y: auto;
  }
  .admin-realm-suggest[hidden] { display: none !important; }
  .admin-realm-suggest button {
    display: block; width: 100%; text-align: left; background: transparent;
    border: 0; border-radius: 0; color: #e4e4e7; font-size: 0.8125rem;
    font-weight: 450; letter-spacing: normal; text-transform: none;
    padding: 0.38rem 0.55rem; cursor: pointer;
  }
  .admin-realm-suggest button[aria-selected="true"],
  .admin-realm-suggest button:hover { background: #18181b; color: #fff; }
  .admin-realm-suggest__empty {
    padding: 0.45rem 0.55rem; color: #71717a; font-size: 0.75rem;
  }
  .admin-sort-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.25rem;
    background: transparent; border: 0; color: inherit; font: inherit; letter-spacing: inherit;
    text-transform: inherit; cursor: pointer; padding: 0; margin: 0;
  }
  .admin-sort-btn:hover { color: #e4e4e7; }
  .admin-sort-btn[data-active="1"] { color: var(--guez-accent); }
  .admin-sort-btn .admin-sort-ind { font-size: 0.65rem; opacity: 0.35; }
  .admin-sort-btn[data-active="1"] .admin-sort-ind { opacity: 1; }
  .admin-fr-streamers__row--pin {
    background: rgba(167, 139, 250, 0.07);
    box-shadow: inset 3px 0 0 rgba(167, 139, 250, 0.65);
  }
  .admin-fr-streamers__row--pin.admin-fr-streamers__row--live {
    background: rgba(16, 185, 129, 0.06);
  }
  .admin-fr-streamers__pin {
    display: inline-block; margin-left: 0.35rem; font-size: 0.6rem; font-weight: 700;
    letter-spacing: 0.04em; text-transform: uppercase; color: #c4b5fd;
    border: 1px solid rgba(167, 139, 250, 0.45); border-radius: 0.2rem;
    padding: 0.05rem 0.3rem; vertical-align: middle;
  }
`;

const STREAMERS_DISCOVERY_SORT_SCRIPT = `(function () {
  var table = document.getElementById('admin-fr-streamers-discovery');
  if (!table) return;
  var tbody = table.tBodies[0];
  if (!tbody) return;
  var state = { key: 'score', dir: 'desc', type: 'num' };

  function attrKey(key) {
    return 'data-sort-' + key;
  }

  function rowValue(tr, key, type) {
    var raw = tr.getAttribute(attrKey(key));
    if (raw == null) raw = '';
    if (type === 'str') return String(raw).toLowerCase();
    var n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  function compareRows(a, b, key, dir, type) {
    var pinA = a.getAttribute('data-pin') === '1' ? 0 : 1;
    var pinB = b.getAttribute('data-pin') === '1' ? 0 : 1;
    if (pinA !== pinB) return pinA - pinB;
    var va = rowValue(a, key, type);
    var vb = rowValue(b, key, type);
    var cmp = 0;
    if (type === 'str') {
      cmp = String(va).localeCompare(String(vb), 'fr', { sensitivity: 'base', numeric: true });
    } else {
      cmp = va === vb ? 0 : (va < vb ? -1 : 1);
    }
    if (dir === 'desc') cmp = -cmp;
    if (cmp === 0) {
      cmp = String(rowValue(a, 'name', 'str')).localeCompare(String(rowValue(b, 'name', 'str')), 'fr', { sensitivity: 'base' });
    }
    return cmp;
  }

  function applySort(key, type, dir) {
    state.key = key;
    state.type = type;
    state.dir = dir;
    var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
    rows.sort(function (a, b) { return compareRows(a, b, key, dir, type); });
    rows.forEach(function (tr) { tbody.appendChild(tr); });
    table.querySelectorAll('.admin-sort-btn').forEach(function (btn) {
      var active = btn.getAttribute('data-sort-key') === key;
      btn.setAttribute('data-active', active ? '1' : '0');
      var ind = btn.querySelector('.admin-sort-ind');
      if (ind) ind.textContent = active ? (dir === 'asc' ? '↑' : '↓') : '↕';
    });
  }

  table.querySelectorAll('.admin-sort-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-sort-key');
      var type = btn.getAttribute('data-sort-type') || 'num';
      var defaultDir = btn.getAttribute('data-sort-dir') || 'desc';
      var dir = (state.key === key)
        ? (state.dir === 'asc' ? 'desc' : 'asc')
        : defaultDir;
      applySort(key, type, dir);
    });
  });
})();`;

// Display names on the FR merged board (French realms + exceptions already ranked).
const FR_STREAMER_REALM_NAMES = [
  'Arak-arahm', 'Arathi', 'Archimonde', 'Chants éternels', "Cho'gall",
  'Confrérie du Thorium', 'Conseil des Ombres', 'Culte de la Rive noire',
  'Dalaran', "Drek'Thar", 'Eitrigg', "Eldre'Thalas", 'Elune', 'Garona',
  'Hyjal', 'Illidan', "Kael'thas", 'Khaz Modan', 'Kirin Tor', 'Krasus',
  'La Croisade écarlate', 'Les Clairvoyants', 'Les Sentinelles',
  'Marécage de Zangar', 'Medivh', 'Naxxramas', "Ner'zhul", 'Rashgarroth',
  'Ravencrest', 'Sargeras', 'Sinstralis', 'Suramar', 'Sylvanas',
  'Tarren Mill', 'Temple noir', "Throk'Feroth", 'Twisting Nether',
  'Uldaman', 'Varimathras', "Vol'jin", 'Ysondre'
];

const STREAMERS_REALM_SUGGEST_SCRIPT = `(function () {
  var REALMS = ${JSON.stringify(FR_STREAMER_REALM_NAMES)};
  function fold(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .replace(/['’\\-]/g, '')
      .replace(/\\s+/g, ' ')
      .trim();
  }
  function squash(value) {
    return fold(value).replace(/ /g, '');
  }
  var folded = REALMS.map(function (name) {
    return { name: name, key: squash(name) };
  });

  function matchesFor(query) {
    var q = squash(query);
    var rows = folded.filter(function (row) { return !q || row.key.indexOf(q) !== -1; });
    rows.sort(function (a, b) {
      var as = q && a.key.indexOf(q) === 0 ? 0 : 1;
      var bs = q && b.key.indexOf(q) === 0 ? 0 : 1;
      if (as !== bs) return as - bs;
      return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
    });
    return rows;
  }

  function uniqueMatch(query) {
    var q = squash(query);
    if (!q) return null;
    var exact = folded.filter(function (row) { return row.key === q; });
    if (exact.length === 1) return exact[0].name;
    var prefix = folded.filter(function (row) { return row.key.indexOf(q) === 0; });
    if (prefix.length === 1 && q.length >= 2) return prefix[0].name;
    return null;
  }

  var panel = document.createElement('div');
  panel.id = 'admin-realm-suggest';
  panel.className = 'admin-realm-suggest';
  panel.setAttribute('role', 'listbox');
  panel.hidden = true;
  document.body.appendChild(panel);

  var active = null;
  var items = [];
  var hi = -1;
  var skipComplete = false;
  var justPicked = false;

  function close() {
    panel.hidden = true;
    if (active) active.setAttribute('aria-expanded', 'false');
    active = null;
    items = [];
    hi = -1;
  }

  function position() {
    if (!active) return;
    var rect = active.getBoundingClientRect();
    var width = Math.max(rect.width, 220);
    panel.style.width = width + 'px';
    panel.hidden = false;
    var height = panel.offsetHeight || 0;
    var below = window.innerHeight - rect.bottom;
    var top = (below < height + 8 && rect.top > height + 8)
      ? (rect.top - height - 4)
      : (rect.bottom + 4);
    var left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    panel.style.left = left + 'px';
    panel.style.top = Math.max(8, top) + 'px';
  }

  function paint() {
    panel.innerHTML = '';
    items.forEach(function (name, index) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.setAttribute('data-realm', name);
      btn.setAttribute('aria-selected', index === hi ? 'true' : 'false');
      btn.id = 'admin-realm-opt-' + index;
      btn.textContent = name;
      panel.appendChild(btn);
    });
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'admin-realm-suggest__empty';
      empty.textContent = 'Aucun serveur connu. Le texte saisi part tel quel.';
      panel.appendChild(empty);
    }
    if (active) {
      active.setAttribute('aria-activedescendant', hi >= 0 ? ('admin-realm-opt-' + hi) : '');
    }
    var selected = panel.querySelector('[aria-selected="true"]');
    if (selected && selected.scrollIntoView) selected.scrollIntoView({ block: 'nearest' });
    position();
  }

  function render(query) {
    var rows = matchesFor(query);
    items = rows.map(function (row) { return row.name; });
    if (items.length === 1) hi = 0;
    else if (hi >= items.length) hi = -1;
    paint();
  }

  function openFor(input) {
    active = input;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'admin-realm-suggest');
    input.setAttribute('aria-expanded', 'true');
    render(input.value);
  }

  function pick(name) {
    if (!active) return;
    active.value = name;
    var input = active;
    close();
    if (document.activeElement !== input) {
      justPicked = true;
      input.focus();
    }
  }

  function applyUnique(input) {
    var next = uniqueMatch(input.value);
    if (next && next !== input.value) input.value = next;
  }

  document.querySelectorAll('input[data-realm-suggest]').forEach(function (input) {
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'admin-realm-suggest');
    input.setAttribute('aria-expanded', 'false');
    input.addEventListener('focus', function () {
      if (justPicked) { justPicked = false; return; }
      openFor(input);
    });
    input.addEventListener('input', function () {
      if (active !== input) openFor(input);
      else {
        hi = -1;
        render(input.value);
      }
    });
    input.addEventListener('blur', function () {
      setTimeout(function () {
        if (skipComplete) {
          skipComplete = false;
          if (active === input) close();
          return;
        }
        applyUnique(input);
        if (active === input) close();
      }, 0);
    });
    input.addEventListener('keydown', function (e) {
      if (active !== input || panel.hidden) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        hi = Math.min(items.length - 1, hi + 1);
        if (hi < 0 && items.length) hi = 0;
        paint();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        hi = Math.max(-1, hi - 1);
        paint();
      } else if (e.key === 'Escape') {
        skipComplete = true;
        close();
      } else if (e.key === 'Enter' && hi >= 0 && items[hi]) {
        if (squash(input.value) !== squash(items[hi])) {
          e.preventDefault();
          pick(items[hi]);
        } else {
          close();
        }
      }
    });
  });

  panel.addEventListener('pointerdown', function (e) {
    var btn = e.target.closest('[data-realm]');
    if (!btn || !active) return;
    e.preventDefault();
    pick(btn.getAttribute('data-realm'));
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.querySelector) return;
    var input = form.querySelector('input[data-realm-suggest]');
    if (input) applyUnique(input);
  }, true);

  window.addEventListener('resize', function () { if (active) position(); });
  window.addEventListener('scroll', function (e) {
    if (!active || e.target === panel) return;
    position();
  }, true);
})();`;

function renderStreamerAddForm(csrf) {
  return `<form method="post" action="/admin/streamers/assign-primary" class="admin-streamer-add" autocomplete="off">
    ${csrf}
    <div class="admin-streamer-add__fields">
      <label>Nom
        <input type="text" name="name" placeholder="Khaidegare" required maxlength="48" autocomplete="off">
      </label>
      <label>Serveur
        <input type="text" name="realm" placeholder="Culte de la Rive noire" required maxlength="64" autocomplete="off" spellcheck="false" data-realm-suggest>
      </label>
      <label>Twitch
        <input type="text" name="twitch" placeholder="https://www.twitch.tv/khaidegare" required maxlength="160" autocomplete="off" inputmode="url" spellcheck="false">
      </label>
      <button type="submit" class="admin-wh-btn">Ajouter</button>
    </div>
    <p class="admin-streamer-hint">Colle le nom, le serveur et le lien Twitch (ou seulement le pseudo). Le champ serveur propose les royaumes du classement. Raider.io confirme le perso, puis le lien est posé sur le classement, la fiche et le bandeau.</p>
  </form>`;
}

function renderFrStreamersAsideAssignForm(p, csrf) {
  const twitch = p.twitch ? String(p.twitch).toLowerCase() : '';
  if (!twitch) {
    return '<span class="text-zinc-600 text-xs">Pas de Twitch</span>';
  }
  const hintName = p.name || '';
  const hintRealm = p.realmName || p.realmSlug || '';
  const label = escapeHtml(p.name || twitch);
  return `<div class="admin-streamer-aside-actions">
    <form method="post" action="/admin/streamers/assign-primary" class="admin-streamer-assign" autocomplete="off">
      ${csrf}
      <input type="hidden" name="twitch" value="${escapeHtml(twitch)}">
      <input type="hidden" name="asideKey" value="${escapeHtml(p.key || '')}">
      <input type="text" name="name" placeholder="${escapeHtml(hintName || 'Nom S2')}" required maxlength="48" title="Nouveau perso S2 (pas forcément celui détecté)">
      <input type="text" name="realm" placeholder="${escapeHtml(hintRealm || 'Royaume')}" required maxlength="64" title="Royaume" data-realm-suggest autocomplete="off" spellcheck="false">
      <button type="submit" class="admin-wh-btn" title="Force ce perso sur le bandeau, injecte store/boards, retire de Mis de côté">Assigner</button>
    </form>
    <form method="post" action="/admin/streamers/dismiss-aside" data-confirm="Retirer ${label} de Mis de côté sans assigner de perso S2 ?">
      ${csrf}
      <input type="hidden" name="twitch" value="${escapeHtml(twitch)}">
      <input type="hidden" name="asideKey" value="${escapeHtml(p.key || '')}">
      <button type="submit" class="admin-wh-btn admin-wh-btn--danger" title="Retire de la file sans override bandeau">Supprimer</button>
    </form>
  </div>`;
}

function renderFrStreamersAsideTable(rows, rioTiers, emptyLabel, csrf) {
  if (!rows.length) {
    return `<p class="text-sm text-zinc-500 text-center py-4">${escapeHtml(emptyLabel)}</p>`;
  }
  const trs = rows.map((p) => {
    const title = p.streamTitle
      ? `<div class="text-[11px] text-zinc-500 truncate max-w-[14rem]" title="${escapeHtml(p.streamTitle)}">${escapeHtml(p.streamTitle)}</div>`
      : '';
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-2.5 px-3">${renderFrStreamerIdentityCell(p)}</td>
      <td class="py-2.5 px-3 text-center">${renderFrStreamerScoreCell(p, rioTiers)}</td>
      <td class="py-2.5 px-3">${renderFrStreamerTwitchCell(p)}${title}</td>
      <td class="py-2.5 px-3 text-center text-xs text-zinc-400 whitespace-nowrap">
        <div title="Dernière détection live RIO Twitch (score &lt; seuil)">${p.lastSeenLiveAt ? localTimeTag(p.lastSeenLiveAt) : '…'}</div>
        <div class="text-zinc-600 mt-0.5" title="Première détection dans cette fenêtre fraîche">1ʳᵉ ${p.firstDetectedAt ? localTimeTag(p.firstDetectedAt) : '…'}</div>
        <div class="text-zinc-600" title="Nombre de détections live sous le seuil">×${escapeHtml(String(p.seenCount || 1))}</div>
      </td>
      <td class="py-2.5 px-3 pr-3">${renderFrStreamersAsideAssignForm(p, csrf)}</td>
    </tr>`;
  }).join('');
  return `<div class="bg-zinc-950/50 border border-zinc-800 overflow-x-auto rounded">
    <table class="w-full text-sm min-w-[52rem] admin-table-cards">
      <thead class="text-zinc-400 text-[10px] uppercase tracking-wide border-b border-zinc-800">
        <tr>
          <th class="text-left py-2.5 px-3">Personnage détecté</th>
          <th class="text-center py-2.5 px-3">Score S2</th>
          <th class="text-left py-2.5 px-3">Twitch</th>
          <th class="text-center py-2.5 px-3" title="Dernier stream détecté via RIO Twitch pendant que le score était &lt; seuil">Dernier stream</th>
          <th class="text-right py-2.5 px-3 pr-3">Nouveau perso S2 / actions</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function renderStreamerPrimaryOverridesSection(csrf) {
  const entries = listDynamicPrimaryOverrides();
  if (!entries.length) {
    return `<div class="admin-streamer-overrides">
      <h3 class="text-sm font-semibold text-zinc-200 mb-1">Overrides admin (bandeau)</h3>
      <p class="admin-streamer-hint">Aucun override dynamique pour l’instant. Les assigns ci-dessus apparaissent ici (Kissmah / Rougetreize… restent en code).</p>
    </div>`;
  }
  const trs = entries.map((e) => {
    const p = e.primary || {};
    const meta = [
      p.className && p.specName ? `${p.className} · ${p.specName}` : (p.specName || p.className || null),
      p.score != null ? `RIO ${Number(p.score).toFixed(0)}` : null,
      e.addedBy ? `par ${e.addedBy}` : null
    ].filter(Boolean).join(' · ');
    return `<tr>
      <td>
        <div class="font-medium text-zinc-200">${escapeHtml(p.name || '?')} <span class="text-zinc-500">·</span> ${escapeHtml(p.realm || '')}</div>
        <div class="text-[11px] text-zinc-500">${escapeHtml(meta || '—')}</div>
      </td>
      <td><a href="https://www.twitch.tv/${encodeURIComponent(e.handle)}" target="_blank" rel="noopener" class="text-purple-300 hover:text-purple-200">${escapeHtml(e.handle)}</a></td>
      <td><span class="admin-streamer-badge admin-streamer-badge--admin">admin</span></td>
      <td>
        <form method="post" action="/admin/streamers/remove-primary" data-confirm="Retirer l’override ${escapeHtml(e.handle)} ?">
          ${csrf}
          <input type="hidden" name="twitch" value="${escapeHtml(e.handle)}">
          <button type="submit" class="admin-wh-btn admin-wh-btn--danger">Retirer</button>
        </form>
      </td>
    </tr>`;
  }).join('');
  return `<div class="admin-streamer-overrides">
    <h3 class="text-sm font-semibold text-zinc-200 mb-1">Overrides admin (bandeau)</h3>
    <p class="admin-streamer-hint">${entries.length} assignation(s) dynamique(s). Retirer = le Twitch peut revenir dans Mis de côté au prochain live RIO &lt; seuil.</p>
    <div class="overflow-x-auto bg-zinc-950/50 border border-zinc-800 rounded">
      <table>
        <thead>
          <tr>
            <th>Perso forcé</th>
            <th>Twitch</th>
            <th>Source</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>
  </div>`;
}

function renderFrStreamersLowRioSection(recap, rioTiers, csrf) {
  const counts = recap?.counts || {};
  const asideCount = counts.aside ?? counts.lowScore ?? 0;
  const threshold = recap?.threshold ?? FR_STREAMER_LOW_RIO;
  const started = recap?.startedAt
    ? localTimeTag(recap.startedAt)
    : '<span class="text-zinc-600">pas encore démarré</span>';
  const updated = recap?.updatedAt || recap?.generatedAt
    ? localTimeTag(recap.updatedAt || recap.generatedAt)
    : '<span class="text-zinc-600">…</span>';
  const rows = Array.isArray(recap?.aside) && recap.aside.length
    ? recap.aside
    : (recap?.lowScore || []);
  const kpis = `
    <div class="admin-kpi-grid mb-4">
      ${renderKpiCard({
        label: `Mis de côté (< ${threshold})`,
        value: asideCount,
        hint: 'RIO Twitch live · à vérifier',
        tone: asideCount > 0 ? 'warn' : 'ok'
      })}
      ${renderKpiCard({
        label: 'Fenêtre fraîche',
        value: 'S2',
        hint: 'depuis le purge'
      })}
      ${renderKpiCard({
        label: 'Dernière màj',
        value: 'cron',
        hint: 'discovery ~15 min'
      })}
      ${renderKpiCard({
        label: 'Seuil',
        value: String(threshold),
        hint: 'score S2'
      })}
    </div>
    <p class="text-xs text-zinc-500 mb-3">
      <strong class="text-zinc-300">Comportement :</strong> détecté live via Raider.io Twitch,
      mais score S2 &lt; ${threshold} (y compris 0) → mis de côté ici pour revue manuelle
      (pas injecté board / pas bandeau auto). Assigne le <strong class="text-zinc-300">nouveau perso S2</strong>
      (nom + royaume) : override bandeau, lien Twitch manuel, upsert store + boards, retrait de cette file.
      Ou <strong class="text-zinc-300">Supprimer</strong> pour retirer de la file sans assigner (peut revenir au prochain live sous seuil).
      Fenêtre démarrée ${started}. Dernière màj ${updated}.
    </p>`;

  return `${kpis}
    <h3 class="text-sm font-semibold text-zinc-200 mb-2">Users mis de côté · RIO Twitch &lt; ${threshold}</h3>
    ${renderFrStreamersAsideTable(rows, rioTiers, `Personne en file pour le moment (aucune détection live RIO Twitch sous ${threshold} depuis le début de la fenêtre).`, csrf)}
    ${renderStreamerPrimaryOverridesSection(csrf)}`;
}

function formatBoardBadges(boards) {
  const ids = Array.isArray(boards) ? boards.filter(Boolean) : [];
  if (!ids.length) {
    return '<span class="admin-fr-streamers__badge admin-fr-streamers__badge--other">ALL SPECS · other</span>';
  }
  return ids
    .map((id) => {
      const label = boardLabel(id);
      return `<span class="admin-fr-streamers__badge" title="${escapeHtml(id)}">${escapeHtml(label)}</span>`;
    })
    .join(' ');
}

function renderFrStreamersDiscoverySection(discovery, lastRun, rioTiers) {
  const players = discovery?.players || [];
  const liveCount = players.filter((p) => isRecentlySeenLive(p.lastSeenLiveAt)).length;
  const withTwitch = players.filter((p) => p.twitch).length;
  const storeUpdated = discovery?.updatedAt
    ? localTimeTag(discovery.updatedAt)
    : '<span class="text-zinc-600">Jamais</span>';
  const lastRunAt = lastRun?.fetchedAt
    ? localTimeTag(lastRun.fetchedAt)
    : '<span class="text-zinc-600">…</span>';
  const lastQualifying = lastRun?.mergeStats?.liveQualifying ?? lastRun?.liveQualifying?.length ?? '…';
  const lastSkipped = lastRun?.skippedNonRetail?.length
    ?? lastRun?.mergeStats?.skippedNonRetail
    ?? 0;

  const kpis = `
    <div class="admin-kpi-grid mb-4">
      ${renderKpiCard({
        label: 'Découverts (store)',
        value: players.length,
        hint: `score ≥ ${FR_STREAMER_MIN_SCORE}`
      })}
      ${renderKpiCard({
        label: 'Vus live récemment',
        value: liveCount,
        hint: 'fenêtre ~25 min',
        tone: liveCount > 0 ? 'ok' : ''
      })}
      ${renderKpiCard({
        label: 'Avec Twitch',
        value: withTwitch,
        hint: `${players.length - withTwitch} sans handle`
      })}
      ${renderKpiCard({
        label: 'Dernier cron',
        value: String(lastQualifying),
        hint: `qualifiants · skip non-retail ${lastSkipped}`
      })}
    </div>
    <p class="text-xs text-zinc-500 mb-3">
      Source RIO search-advanced (FR + streaming). Store mis à jour ${storeUpdated}.
      Dernier run ${lastRunAt}. Cron toutes les 5 min.
      Board de spec si tracké, sinon ALL SPECS other, puis fusion ALL SPECS + marquee si live retail.
    </p>`;

  if (!players.length) {
    return `${kpis}<p class="text-sm text-zinc-500 text-center py-6">Aucun streameur découvert pour l’instant. Le prochain cron <code class="text-zinc-400">discover-fr-streamers.js</code> remplira ce tableau.</p>`;
  }

  const sortBtn = (key, label, { type = 'num', dir = 'desc', align = 'center', title = '', active = false } = {}) => {
    const thAlign = align === 'left' ? 'text-left' : 'text-center';
    const btnAlign = align === 'left' ? 'justify-start' : 'justify-center';
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    const activeAttr = active ? ' data-active="1"' : '';
    const ind = active ? (dir === 'asc' ? '↑' : '↓') : '↕';
    return `<th class="${thAlign} py-2.5 px-3"${titleAttr}>
      <button type="button" class="admin-sort-btn ${btnAlign} w-full" data-sort-key="${escapeHtml(key)}" data-sort-type="${escapeHtml(type)}" data-sort-dir="${escapeHtml(dir)}"${activeAttr}>
        <span>${escapeHtml(label)}</span><span class="admin-sort-ind" aria-hidden="true">${ind}</span>
      </button>
    </th>`;
  };

  const trs = players.map((p) => {
    const live = isRecentlySeenLive(p.lastSeenLiveAt);
    const pinned = isPinnedFrStreamer(p);
    const playerUrl = playerPagePath(p.name, p.realmSlug);
    const rioUrl = p.profile_url || playerUrl;
    const twitch = p.twitch ? String(p.twitch).toLowerCase() : '';
    const scoreNum = Number(p.score) || 0;
    const viewersNum = p.viewers != null && Number.isFinite(Number(p.viewers)) ? Number(p.viewers) : -1;
    const viewers = viewersNum >= 0 ? viewersNum.toLocaleString('fr-FR') : '…';
    const lastLiveMs = p.lastSeenLiveAt ? Date.parse(p.lastSeenLiveAt) : 0;
    const lastLiveSort = Number.isFinite(lastLiveMs) ? lastLiveMs : 0;
    const title = p.streamTitle
      ? `<div class="text-[11px] text-zinc-500 truncate max-w-[14rem]" title="${escapeHtml(p.streamTitle)}">${escapeHtml(p.streamTitle)}</div>`
      : '';
    const rowClass = [
      'table-row',
      'border-b',
      'border-zinc-800',
      live ? 'admin-fr-streamers__row--live' : '',
      pinned ? 'admin-fr-streamers__row--pin' : ''
    ].filter(Boolean).join(' ');
    const pinBadge = pinned
      ? '<span class="admin-fr-streamers__pin" title="Toujours affiché en premier">pin</span>'
      : '';

    return `<tr class="${rowClass}" data-pin="${pinned ? '1' : '0'}" data-sort-live="${live ? '1' : '0'}" data-sort-name="${escapeHtml(String(p.name || ''))}" data-sort-score="${scoreNum}" data-sort-twitch="${escapeHtml(twitch)}" data-sort-viewers="${viewersNum}" data-sort-lastLive="${lastLiveSort}" data-sort-seen="${Number(p.seenCount) || 0}">
      <td class="py-2.5 px-3 text-center whitespace-nowrap">
        ${live
          ? '<span class="admin-fr-streamers__live" title="Vu live récemment">LIVE</span>'
          : '<span class="text-zinc-600 text-[10px] uppercase tracking-wide">off</span>'}
      </td>
      <td class="py-2.5 px-3"><div class="flex items-start gap-2 min-w-0">${renderFrStreamerIdentityCell(p)}${pinBadge}</div></td>
      <td class="py-2.5 px-3 text-center">${renderFrStreamerScoreCell(p, rioTiers)}</td>
      <td class="py-2.5 px-3 text-center text-sm">${formatBoardBadges(p.boards)}</td>
      <td class="py-2.5 px-3">
        ${twitch
          ? `${renderFrStreamerTwitchCell(p)}${title}`
          : '<span class="text-zinc-600">…</span>'}
      </td>
      <td class="py-2.5 px-3 text-center text-sm tabular-nums text-zinc-300" title="Spectateurs Twitch (concurrent) à la dernière détection live">${viewers}</td>
      <td class="py-2.5 px-3 text-center text-xs text-zinc-400 whitespace-nowrap">
        <div title="Dernière fois vu live par le cron discovery (toutes les 15 min)">${p.lastSeenLiveAt ? localTimeTag(p.lastSeenLiveAt) : '…'}</div>
        <div class="text-zinc-600 mt-0.5" title="Nombre de détections live par le cron discovery (pas les vues Twitch)">×${escapeHtml(String(p.seenCount || 1))} détections</div>
      </td>
      <td class="py-2.5 pr-3 text-center text-sm whitespace-nowrap">
        <div class="inline-flex items-center justify-center gap-2.5">
          ${renderGuezPlayerLink(playerUrl)}
          <a href="${escapeHtml(rioUrl)}" target="_blank" rel="noopener" title="Raider.io" aria-label="Raider.io" class="inline-flex items-center justify-center hover:scale-110 transition-transform shrink-0">
            <img src="${escapeHtml(RIO_ICON)}" class="w-5 h-5" alt="">
          </a>
        </div>
      </td>
    </tr>`;
  }).join('');

  return `${kpis}
  <p class="text-[11px] text-zinc-500 mb-2">Clique une colonne pour trier (Dernier live, Score, Viewers…).</p>
  <div class="bg-zinc-950/50 border border-zinc-800 overflow-x-auto rounded">
    <table id="admin-fr-streamers-discovery" class="w-full text-sm min-w-[56rem]" data-admin-sort-table>
      <thead class="text-zinc-400 text-[10px] uppercase tracking-wide border-b border-zinc-800">
        <tr>
          ${sortBtn('live', 'Statut', { type: 'num', dir: 'desc' })}
          ${sortBtn('name', 'Personnage', { type: 'str', dir: 'asc', align: 'left' })}
          ${sortBtn('score', 'Score', { type: 'num', dir: 'desc', active: true })}
          <th class="text-center py-2.5 px-3">Board</th>
          ${sortBtn('twitch', 'Twitch', { type: 'str', dir: 'asc', align: 'left' })}
          ${sortBtn('viewers', 'Viewers', { type: 'num', dir: 'desc', title: 'Spectateurs Twitch (concurrent) au moment de la dernière détection live via RIO' })}
          ${sortBtn('lastLive', 'Dernier live', { type: 'num', dir: 'desc', title: 'Horodatage de la dernière détection live (cron ~15 min). ×N = nombre de fois vus live par le discovery, pas les vues Twitch.' })}
          <th class="text-center py-2.5 pr-3">Liens</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function loadPrewarmTodayCount() {
  try {
    const day = dayKeyInStatsTz();
    const file = path.join(__dirname, '..', 'data', `prewarm-${day}.json`);
    if (!fs.existsSync(file)) return 0;
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0;
  }
}

function renderAdminCommandCenter({
  stats,
  wclQuota,
  wclReport,
  llmReport,
  messageStats,
  eventsToday,
  eventsWeek,
  visits,
  visits7d = null,
  visits7dHint = '',
  contactCount = 0,
  prewarmCount,
  panelLoads
}) {
  const spent = Number(wclQuota?.pointsSpentThisHour) || 0;
  const limit = Number(wclQuota?.limitPerHour) || 0;
  const ratio = limit > 0 ? spent / limit : 0;
  const pct = Math.round(ratio * 1000) / 10;
  const resetMin = Number(wclQuota?.pointsResetIn) > 0
    ? Math.ceil(wclQuota.pointsResetIn / 60)
    : null;
  const wclTone = ratio >= 0.8 ? 'hot' : ratio >= 0.5 ? 'warn' : 'ok';
  const barColor = ratio >= 0.8 ? '#ef4444' : ratio >= 0.5 ? '#f59e0b' : '#10b981';

  const loads = panelLoads || [];
  const coldCount = loads.filter((l) => l.cold).length;
  const coldPct = loads.length ? Math.round((coldCount / loads.length) * 100) : 0;
  const avgMs = loads.length
    ? Math.round(loads.reduce((s, l) => s + (l.clientElapsedMs ?? l.durationMs ?? 0), 0) / loads.length)
    : 0;
  const avgLabel = avgMs >= 1000 ? `${(avgMs / 1000).toFixed(1)}s` : `${avgMs}ms`;

  const topCountries = Object.entries(visits?.countries || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([cc, n]) => ({ k: cc, v: n }));

  const topTwitch = (eventsToday?.topTwitch || []).slice(0, 5)
    .map((r) => ({ k: r.key, v: r.count }));

  const topSources = (wclReport?.sources || []).slice(0, 5).map((s) => {
    let label = s.label || s.sourceKey;
    const key = String(s.sourceKey || label);
    if (key.includes('prewarm')) label = 'Pré-warm';
    else if (key.includes('log-panel')) label = 'Pages joueur';
    else if (key.includes('recent-keys')) label = 'Clés récentes';
    else if (key.includes('unattributed')) label = 'Non attribué';
    else if (key.includes('admin')) label = 'Admin';
    return { k: label, v: `${formatWclPoints(s.hourPoints)} pts` };
  });

  const kpis = [
    renderKpiCard({
      label: 'Users',
      value: stats.users,
      hint: `+${stats.recentUsers} / 7j · ${stats.sessions} sessions`,
      tone: 'ok'
    }),
    renderKpiCard({
      label: 'Aujourd’hui',
      value: visits?.total ?? '…',
      hint: visits
        ? `accueil ${visits.leaderboard} · news ${(visits.news || 0) + (visits.newsArticle || 0)} · insc. ${visits.register}`
        : 'fichier visites manquant',
      tone: 'info'
    }),
    renderKpiCard({
      label: '7 jours',
      value: visits7d != null ? visits7d.toLocaleString('fr-FR') : '…',
      hint: visits7dHint || 'historique visites',
      tone: 'info'
    }),
    renderKpiCard({
      label: 'News today',
      value: visits ? (visits.news || 0) + (visits.newsArticle || 0) : '…',
      hint: visits
        ? `liste ${visits.news || 0} · articles ${visits.newsArticle || 0}`
        : 'IPs uniques /news',
      tone: 'violet'
    }),
    renderKpiCard({
      label: 'Interactions today',
      value: eventsToday?.total || 0,
      hint: `${eventsWeek?.total || 0} sur 7j · ${eventsToday?.uniqueVisitors || 0} visiteurs`,
      tone: 'info'
    }),
    renderKpiCard({
      label: 'Clics Twitch',
      value: eventsToday?.byType?.twitch_click || 0,
      hint: 'Marquee + liste',
      tone: 'violet'
    }),
    renderKpiCard({
      label: 'WCL quota',
      value: limit ? `${Math.round(spent)}` : '…',
      hint: limit
        ? `/ ${limit} · ${pct}%${resetMin != null ? ` · reset ~${resetMin}m` : ''}`
        : 'quota indisponible',
      tone: wclTone
    }),
    renderKpiCard({
      label: '/player (récent)',
      value: loads.length,
      hint: loads.length ? `froid ${coldPct}% · moy. ${avgLabel}` : 'aucune donnée',
      tone: coldPct >= 50 ? 'warn' : 'ok'
    }),
    renderKpiCard({
      label: 'Pré-warm today',
      value: prewarmCount,
      hint: 'joueurs préchauffés'
    }),
    renderKpiCard({
      label: 'Messages LFG',
      value: messageStats.unread,
      hint: `${messageStats.total} total · ${messageStats.threads} threads`,
      tone: messageStats.unread > 0 ? 'warn' : ''
    }),
    renderKpiCard({
      label: '/contact',
      value: contactCount,
      hint: 'messages enregistrés (inbox admin)',
      tone: 'info'
    }),
    renderKpiCard({
      label: 'Battle.net',
      value: stats.battlenetLinked,
      hint: `${stats.battlenetVerified} chars vérifiés`
    }),
    renderKpiCard({
      label: 'Watchlist chars',
      value: stats.tracked,
      hint: 'personnages suivis'
    }),
    renderKpiCard({
      label: 'WCL local /h',
      value: formatWclPoints(wclReport?.estimatedHourPoints || 0),
      hint: `${wclReport?.estimatedHourCalls || 0} appels estimés`
    }),
    renderKpiCard({
      label: 'LLM today',
      value: formatLlmTokens(llmReport?.today?.totalTokens || 0),
      hint: `${llmReport?.today?.calls || 0} appels · ${formatLlmUsd(llmReport?.today?.estimatedUsd || 0)}`,
      tone: (llmReport?.today?.errors || 0) > 0 ? 'warn' : 'violet'
    }),
    renderKpiCard({
      label: 'LLM lifetime',
      value: formatLlmTokens(llmReport?.lifetime?.totalTokens || 0),
      hint: `${llmReport?.lifetime?.calls || 0} appels · ${formatLlmUsd(llmReport?.lifetime?.estimatedUsd || 0)}`,
      tone: 'info'
    }),
    renderKpiCard({
      label: 'Chgmt de board',
      value: eventsToday?.byType?.board_switch || 0,
      hint: 'clics pour changer de spec (leaderboard)'
    })
  ];

  const audience = [kpis[0], kpis[1], kpis[2], kpis[3], kpis[4], kpis[16]];
  const accounts = [kpis[11], kpis[12], kpis[9], kpis[10]];
  const tech = [kpis[6], kpis[13], kpis[14], kpis[15], kpis[7], kpis[8], kpis[5]];
  const band = (title, cards) => `<section class="admin-band"><h2 class="admin-band__title">${title}</h2><div class="admin-cc__grid">${cards.join('')}</div></section>`;

  return `<div class="admin-cc">
    <h1 class="admin-cc__title">Vue d’ensemble</h1>
    <p class="admin-cc__sub">Chiffres en direct. Le détail est dans les blocs repliables. Fuseau des stats: Dubaï.</p>
    ${band('Audience', audience)}
    ${band('Comptes', accounts)}
    ${band('Technique', tech)}
    ${limit ? `
      <div class="admin-bar" title="Quota WCL officiel">
        <span style="width:${Math.max(3, Math.min(100, pct))}%;background:${barColor}"></span>
      </div>
      <p class="text-[11px] text-zinc-600 mb-0">Quota WCL officiel: ${Math.round(spent).toLocaleString('fr-FR')} / ${limit.toLocaleString('fr-FR')} pts (${pct}%)</p>
    ` : ''}
    <div class="admin-cc__panels">
      ${renderPanelList('Top Twitch (today)', topTwitch, 'Aucun clic Twitch aujourd’hui')}
      ${renderPanelList('Sources WCL (heure)', topSources, 'Pas encore de source cette heure')}
      ${renderPanelList('Pays (visites today)', topCountries, 'Pas de géo pour l’instant')}
    </div>
  </div>`;
}

function adminPageShell(adminUser, title, body, opts = {}) {
  const { csrfInput = '', csrfToken = '', adminToolsActive = 'overview', extraScript = '', extraCss = '' } = opts;
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>${escapeHtml(title)} Admin guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>
    body { background: #0a0a0a; }
    .table-row:hover { background: rgba(255, 255, 255, 0.04) !important; }
    th, td { border-right: 0; }
    body:has(.admin-tools) .rounded,
    body:has(.admin-tools) .rounded-sm,
    body:has(.admin-tools) .rounded-md,
    body:has(.admin-tools) .rounded-lg,
    body:has(.admin-tools) .rounded-xl { border-radius: 0 !important; }
    ${AUTH_LINK_CSS}
    ${SITE_LOGO_CSS}
    ${SITE_FOOTER_CSS}
    ${ACTIVITY_NOTIFICATIONS_CSS}
    ${ADMIN_SECTION_CSS}
    ${DISCORD_WATCHLIST_ADMIN_CSS}
    ${ADMIN_TOOLS_CSS}
    ${extraCss}
  </style>
  ${renderActivityNotificationsAssets()}
  ${renderFooterScrollAssets()}
  ${inlineScript(opts.cspNonce || '', `window.__GUEZ_AUTH__=${adminClientAuth(adminUser, csrfToken)};`)}
  ${renderFormConfirmAssets()}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
    ${renderSiteHeader(adminUser, 'admin', { csrfInput })}
    ${renderAdminToolsNav(adminUser, adminToolsActive)}
    ${body}
    ${renderSiteFooter(adminUser)}
  </div>
  ${LOCAL_DATETIME_SCRIPT}
  ${inlineScript(opts.cspNonce || '', ADMIN_SECTIONS_SCRIPT)}
  ${extraScript ? inlineScript(opts.cspNonce || '', extraScript) : ''}
</body></html>`;
}

function formatWclPoints(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n));
}

function renderWclQuotaSummary(quota, report) {
  if (!quota?.limitPerHour) {
    return `<div class="mb-6">
      <h3 class="text-base font-semibold text-zinc-100 mb-1">Points WCL utilisés cette heure</h3>
      <p class="text-sm text-red-400/90 mb-2">Impossible de charger le <strong>quota officiel</strong> Warcraft Logs pour le moment.</p>
      <p class="text-xs text-zinc-500">Estimation locale (guez.io) : <strong>${formatWclPoints(report?.estimatedHourPoints || 0)}</strong> pts · ${report?.estimatedHourCalls || 0} requêtes cette heure.</p>
    </div>`;
  }
  const limit = Number(quota.limitPerHour) || 0;
  const spent = Number(quota.pointsSpentThisHour) || 0;
  const estimated = Number(report?.estimatedHourPoints) || 0;
  const ratio = Math.min(1, wclQuotaUsageRatio(quota));
  const pct = Math.round(ratio * 1000) / 10;
  const tier = wclTierLabelFromLimit(limit);
  const barTone = ratio >= 0.8 ? 'bg-red-500' : ratio >= 0.5 ? 'bg-amber-400' : 'bg-emerald-500';
  const resetMin = Number(quota.pointsResetIn) > 0 ? Math.ceil(quota.pointsResetIn / 60) : null;
  const spentExact = Math.round(spent * 10) / 10;
  const gap = Math.max(0, Math.round(spent - estimated));

  return `<div class="mb-6">
    <h3 class="text-base font-semibold text-zinc-100 mb-1">Points WCL utilisés cette heure</h3>
    <p class="text-sm text-zinc-400 mb-3">Chiffre <strong class="text-zinc-200">officiel Warcraft Logs</strong> (API rateLimitData). C’est la source de vérité pour le plafond ${formatWclPoints(limit)} pts/h (${escapeHtml(tier)}).</p>
    
    <div class="flex items-baseline gap-3 mb-1">
      <span class="text-3xl font-bold tabular-nums text-emerald-300">${spentExact.toLocaleString('fr-FR')}</span>
      <span class="text-xl text-zinc-400">/ ${limit.toLocaleString('fr-FR')}</span>
      <span class="text-sm px-2 py-0.5 bg-zinc-800 rounded text-emerald-400">${escapeHtml(tier)}</span>
    </div>
    
    <div class="h-3 bg-zinc-800 rounded overflow-hidden mb-2">
      <div class="${barTone} h-full transition-all" style="width:${Math.max(3, pct)}%"></div>
    </div>
    <div class="flex justify-between text-xs text-zinc-500">
      <div>${pct}% utilisés (officiel)</div>
      ${resetMin ? `<div>Remise à zéro dans ~${resetMin} min</div>` : ''}
    </div>
    <p class="text-xs text-zinc-500 mt-2">
      Suivi local guez.io (approx.) : <strong>${formatWclPoints(estimated)}</strong> pts · ${report?.estimatedHourCalls || 0} requêtes.
      ${gap > 50 ? ` Écart ~${formatWclPoints(gap)} pts non attribués finement (crons multi-process, cache, appels hors contexte).` : ''}
    </p>
    <p class="text-xs text-zinc-600 mt-1">Si les cartes ci-dessous affichent 0 alors que le quota officiel est haut : le détail par source/user est une estimation locale et peut être en retard par rapport au compteur WCL.</p>
  </div>`;
}

function renderWclSourceUsageTable(sources) {
  const rows = sources || [];
  if (!rows.length) {
    return '<p class="text-sm text-zinc-500 text-center py-6">No WCL source usage recorded yet this hour.</p>';
  }
  const trs = rows.map((row) => `<tr class="table-row border-b border-zinc-800">
    <td class="py-2 px-4 text-zinc-200">${escapeHtml(row.label || row.sourceKey)}</td>
    <td class="py-2 px-4 text-center text-zinc-100 font-semibold tabular-nums">${formatWclPoints(row.hourPoints)}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${row.hourCalls}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${formatWclPoints(row.lifetimePoints)}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${row.lifetimeCalls}</td>
  </tr>`).join('');
  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full text-sm min-w-[40rem]">
      <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-left py-2 px-4">Source</th>
          <th class="text-center py-2 px-4">Pts (hour)</th>
          <th class="text-center py-2 px-4">Calls (hour)</th>
          <th class="text-center py-2 px-4">Pts (lifetime)</th>
          <th class="text-center py-2 px-4">Calls (lifetime)</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function renderWclKindUsageTable(kinds) {
  const rows = kinds || [];
  if (!rows.length) {
    return '<p class="text-sm text-zinc-500 text-center py-6">No query types recorded yet this hour.</p>';
  }
  const trs = rows.map((row) => `<tr class="table-row border-b border-zinc-800">
    <td class="py-2 px-4 text-zinc-200">${escapeHtml(row.label || row.kind)}</td>
    <td class="py-2 px-4 text-center text-zinc-100 font-semibold tabular-nums">${formatWclPoints(row.points)}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${row.calls}</td>
  </tr>`).join('');
  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full text-sm min-w-[28rem]">
      <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-left py-2 px-4">Query type</th>
          <th class="text-center py-2 px-4">Est. pts (hour)</th>
          <th class="text-center py-2 px-4">Calls (hour)</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function renderWclUserUsageTable(usage) {
  const rows = usage?.rows || [];
  if (!rows.length) {
    return '<p class="text-sm text-zinc-500 text-center py-6">No logged-in player WCL usage recorded yet this hour.</p>';
  }
  const trs = rows.map((row) => `<tr class="table-row border-b border-zinc-800">
    <td class="py-2 px-4">
      <a href="/admin/users/${row.userId}" class="text-emerald-400 hover:underline font-medium">${escapeHtml(row.username || `user#${row.userId}`)}</a>
    </td>
    <td class="py-2 px-4 text-center text-zinc-100 font-semibold tabular-nums">${formatWclPoints(row.hourPoints)}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${row.hourCalls}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${formatWclPoints(row.lifetimePoints)}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${row.lifetimeCalls}</td>
  </tr>`).join('');
  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full text-sm min-w-[36rem]">
      <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-left py-2 px-4">User</th>
          <th class="text-center py-2 px-4">Pts (hour)</th>
          <th class="text-center py-2 px-4">Calls (hour)</th>
          <th class="text-center py-2 px-4">Pts (lifetime)</th>
          <th class="text-center py-2 px-4">Calls (lifetime)</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function renderLlmUsageSection(report) {
  const r = report || getLlmUsageReport();
  const today = r.today || {};
  const life = r.lifetime || {};
  const dayRows = (r.days || []).slice(0, 14).map((d) => `<tr class="table-row border-b border-zinc-800">
    <td class="py-2 px-4 text-zinc-200 tabular-nums">${escapeHtml(d.label || d.dayKey)}</td>
    <td class="py-2 px-4 text-center text-zinc-100 font-semibold tabular-nums">${formatLlmTokens(d.totalTokens)}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${d.calls || 0}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${d.ok || 0}/${d.errors || 0}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${formatLlmUsd(d.estimatedUsd)}</td>
  </tr>`).join('') || '<tr><td colspan="5" class="py-4 px-4 text-center text-zinc-500">Aucune conso LLM enregistrée pour l’instant.</td></tr>';

  const purposeRows = (r.byPurposeLifetime || []).map((row) => `<tr class="table-row border-b border-zinc-800">
    <td class="py-2 px-4 text-zinc-200">${escapeHtml(row.label || row.key)}</td>
    <td class="py-2 px-4 text-center text-zinc-100 font-semibold tabular-nums">${formatLlmTokens(row.totalTokens)}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${row.calls || 0}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${formatLlmUsd(row.estimatedUsd)}</td>
  </tr>`).join('') || '<tr><td colspan="4" class="py-4 px-4 text-center text-zinc-500">—</td></tr>';

  const modelRows = (r.byModelLifetime || []).map((row) => `<tr class="table-row border-b border-zinc-800">
    <td class="py-2 px-4 text-zinc-200 font-mono text-xs">${escapeHtml(row.key)}</td>
    <td class="py-2 px-4 text-center text-zinc-100 font-semibold tabular-nums">${formatLlmTokens(row.totalTokens)}</td>
    <td class="py-2 px-4 text-center text-zinc-400 tabular-nums">${row.calls || 0}</td>
    <td class="py-2 px-4 text-center text-zinc-500 tabular-nums">${formatLlmUsd(row.estimatedUsd)}</td>
  </tr>`).join('') || '<tr><td colspan="4" class="py-4 px-4 text-center text-zinc-500">—</td></tr>';

  const recentRows = (r.recent || []).slice(0, 25).map((c) => {
    const when = c.at ? localTimeTag(c.at) : '—';
    const tok = c.totalTokens
      ? `${formatLlmTokens(c.promptTokens)}→${formatLlmTokens(c.completionTokens)}`
      : '—';
    const status = c.ok
      ? '<span class="text-emerald-400">ok</span>'
      : `<span class="text-red-400" title="${escapeHtml(c.error || '')}">err</span>`;
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-500 text-xs whitespace-nowrap">${when}</td>
      <td class="py-1.5 px-3 text-zinc-300 text-xs">${escapeHtml(llmPurposeLabel(c.purpose))}</td>
      <td class="py-1.5 px-3 text-zinc-400 font-mono text-[11px]">${escapeHtml(c.model || '')}</td>
      <td class="py-1.5 px-3 text-center tabular-nums text-zinc-200 text-xs">${tok}</td>
      <td class="py-1.5 px-3 text-center tabular-nums text-zinc-500 text-xs">${c.durationMs || 0}ms</td>
      <td class="py-1.5 px-3 text-center text-xs">${status}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="py-4 px-4 text-center text-zinc-500">Aucun appel récent.</td></tr>';

  const updated = r.updatedAt ? localTimeTag(r.updatedAt) : 'jamais';
  return `<div class="space-y-5">
    <div>
      <h3 class="text-base font-semibold text-zinc-100 mb-1">Consommation LLM (News FR)</h3>
      <p class="text-sm text-zinc-400 mb-3">
        Suivi local des appels <strong class="text-zinc-200">xAI / OpenAI</strong> (traduction News).
        Coût estimatif (~USD) via tarifs configurables env
        (<code class="text-zinc-500">XAI_PRICE_INPUT_PER_MTOK</code> /
        <code class="text-zinc-500">XAI_PRICE_OUTPUT_PER_MTOK</code>).
        Dernière activité&nbsp;: ${updated}.
      </p>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-2">
        <div class="bg-zinc-950 border border-zinc-800 p-3">
          <div class="text-[10px] uppercase tracking-wide text-zinc-500">Tokens today</div>
          <div class="text-xl font-bold text-violet-300 tabular-nums">${formatLlmTokens(today.totalTokens || 0)}</div>
          <div class="text-xs text-zinc-500">${today.calls || 0} appels · ${formatLlmUsd(today.estimatedUsd)}</div>
        </div>
        <div class="bg-zinc-950 border border-zinc-800 p-3">
          <div class="text-[10px] uppercase tracking-wide text-zinc-500">Tokens lifetime</div>
          <div class="text-xl font-bold text-zinc-100 tabular-nums">${formatLlmTokens(life.totalTokens || 0)}</div>
          <div class="text-xs text-zinc-500">${life.calls || 0} appels · ${formatLlmUsd(life.estimatedUsd)}</div>
        </div>
        <div class="bg-zinc-950 border border-zinc-800 p-3">
          <div class="text-[10px] uppercase tracking-wide text-zinc-500">Prompt / completion (today)</div>
          <div class="text-sm font-semibold text-zinc-200 tabular-nums mt-1">${formatLlmTokens(today.promptTokens || 0)} / ${formatLlmTokens(today.completionTokens || 0)}</div>
          <div class="text-xs text-zinc-500">in → out</div>
        </div>
        <div class="bg-zinc-950 border border-zinc-800 p-3">
          <div class="text-[10px] uppercase tracking-wide text-zinc-500">Succès (lifetime)</div>
          <div class="text-xl font-bold text-emerald-300 tabular-nums">${life.ok || 0}</div>
          <div class="text-xs text-zinc-500">${life.errors || 0} erreurs</div>
        </div>
      </div>
    </div>

    <div>
      <h4 class="text-sm font-semibold text-zinc-300 mb-2">Par jour (UTC)</h4>
      <div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
        <table class="w-full text-sm min-w-[32rem]">
          <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
            <tr>
              <th class="text-left py-2 px-4">Jour</th>
              <th class="text-center py-2 px-4">Tokens</th>
              <th class="text-center py-2 px-4">Appels</th>
              <th class="text-center py-2 px-4">ok / err</th>
              <th class="text-center py-2 px-4">USD ~</th>
            </tr>
          </thead>
          <tbody>${dayRows}</tbody>
        </table>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div>
        <h4 class="text-sm font-semibold text-zinc-300 mb-2">Par usage (lifetime)</h4>
        <div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
          <table class="w-full text-sm min-w-[22rem]">
            <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
              <tr>
                <th class="text-left py-2 px-4">Usage</th>
                <th class="text-center py-2 px-4">Tokens</th>
                <th class="text-center py-2 px-4">Appels</th>
                <th class="text-center py-2 px-4">USD ~</th>
              </tr>
            </thead>
            <tbody>${purposeRows}</tbody>
          </table>
        </div>
      </div>
      <div>
        <h4 class="text-sm font-semibold text-zinc-300 mb-2">Par modèle (lifetime)</h4>
        <div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
          <table class="w-full text-sm min-w-[22rem]">
            <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
              <tr>
                <th class="text-left py-2 px-4">Modèle</th>
                <th class="text-center py-2 px-4">Tokens</th>
                <th class="text-center py-2 px-4">Appels</th>
                <th class="text-center py-2 px-4">USD ~</th>
              </tr>
            </thead>
            <tbody>${modelRows}</tbody>
          </table>
        </div>
      </div>
    </div>

    <div>
      <h4 class="text-sm font-semibold text-zinc-300 mb-2">Derniers appels</h4>
      <div class="bg-zinc-900 border border-zinc-800 overflow-x-auto max-h-80 overflow-y-auto">
        <table class="w-full text-sm min-w-[40rem]">
          <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800 sticky top-0 bg-zinc-900">
            <tr>
              <th class="text-left py-2 px-3">Quand</th>
              <th class="text-left py-2 px-3">Usage</th>
              <th class="text-left py-2 px-3">Modèle</th>
              <th class="text-center py-2 px-3">Tokens</th>
              <th class="text-center py-2 px-3">Durée</th>
              <th class="text-center py-2 px-3">Statut</th>
            </tr>
          </thead>
          <tbody>${recentRows}</tbody>
        </table>
      </div>
    </div>
  </div>`;
}

function renderWclApiUsageSection(quota, report) {
  const loads = getRecentPlayerPanelLoads(40);
  
  // Simple friendly labels for sources
  const friendlySources = (report?.sources || []).map(s => {
    let label = s.label || s.sourceKey;
    const key = String(s.sourceKey || label);
    if (key.includes('prewarm') || label.includes('prewarm')) label = 'Pré-warm automatique (pour rendre les pages rapides)';
    else if (key.includes('log-panel') || label.includes('log-panel')) label = 'Visites de pages joueurs par les membres';
    else if (key.includes('ssr') || label.includes('ssr')) label = 'Chargement initial des pages';
    else if (key.includes('recent-keys') || label.includes('recent-keys')) label = 'Mise à jour des clés récentes';
    else if (key.includes('unattributed') || label.includes('Unattributed')) label = 'Non attribué (appels hors contexte user/cron)';
    else if (key.includes('admin:dashboard')) label = 'Dashboard admin (check quota)';
    return { ...s, friendlyLabel: label };
  });

  return `
    <div class="mb-2">
      ${renderWclQuotaSummary(quota, report)}
    </div>

    <div class="mb-6">
      <h3 class="text-base font-semibold text-zinc-100 mb-2">Temps de chargement des stats sur /player</h3>
      <p class="text-sm text-zinc-400 mb-3">
        Quand quelqu’un ouvre la page d’un joueur, combien de temps ça prend avant d’avoir les vrais chiffres <strong>DPS + Deaths + Def %</strong> ?
        <br>"Cache froid" = première fois ou sans préparation = plus lent. Le pré-warm sert justement à éviter ça.
      </p>
      ${renderPlayerPanelLoadTimesTable(loads)}
    </div>

    <div class="mb-6">
      <h3 class="text-base font-semibold text-zinc-100 mb-2">Qui utilise les points en ce moment ?</h3>
      <p class="text-sm text-zinc-400 mb-3">Voici ce qui consomme les points WCL. Le "pré-warm" prépare les stats des bons joueurs à l'avance pour que tout le monde ait des chargements rapides.</p>
      
      ${friendlySources.length ? `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${friendlySources.map(s => `
            <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
              <div class="flex justify-between items-start">
                <div>
                  <div class="font-medium">${escapeHtml(s.friendlyLabel)}</div>
                  <div class="text-xs text-zinc-500 mt-0.5">Cette heure : <strong>${formatWclPoints(s.hourPoints)}</strong> pts</div>
                </div>
                <div class="text-right text-xs text-zinc-400">
                  ${s.hourCalls} appels
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      ` : '<p class="text-sm text-zinc-500">Aucune donnée pour l’instant.</p>'}
    </div>
  `;
}

// 2026-11-01 discord-stats : compteurs bot (commandes) + webhooks (envois confirmés). Filtre GET ?periode=7j|30j|tout
// (liste blanche, sans JS). Noms de serveurs lus via fetchDiscordBotGuilds (cache 2 min), sinon l'id ; guild null = MP.
const DISCORD_STATS_PERIODS = {
  '7j': { label: '7 derniers jours', days: 7 },
  '30j': { label: '30 derniers jours', days: 30 },
  tout: { label: 'depuis le début', days: null }
};
const DISCORD_STATS_TIME_FMT = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
});

function discordStatsWhen(iso) {
  const ms = Date.parse(iso || '');
  return Number.isFinite(ms) ? escapeHtml(DISCORD_STATS_TIME_FMT.format(new Date(ms))) : '—';
}

async function renderDiscordStatsSection(period) {
  const def = Object.hasOwn(DISCORD_STATS_PERIODS, period) ? DISCORD_STATS_PERIODS[period] : DISCORD_STATS_PERIODS['30j'];
  const from = def.days ? Date.now() - def.days * 24 * 60 * 60 * 1000 : null;
  const stats = summarizeDiscordStats({ from });
  const guildNames = new Map();
  try {
    const g = await fetchDiscordBotGuilds();
    if (g && g.ok) for (const guild of g.guilds || []) guildNames.set(String(guild.id), String(guild.name || ''));
  } catch { /* noms indisponibles : on affiche l'id */ }
  const hookLabels = new Map();
  try {
    for (const w of listNewsDiscordWebhooks()) hookLabels.set(w.id, w.label || 'Sans nom');
  } catch { /* labels indisponibles : on affiche l'id */ }

  const filters = Object.entries(DISCORD_STATS_PERIODS).map(([key, p]) => `<a class="admin-wh-btn" href="/admin/discord?periode=${key}#discord-stats"${key === period ? ' aria-current="page"' : ''}>${escapeHtml(key === 'tout' ? 'Tout' : key)}</a>`).join('');

  const guildCell = (id) => {
    if (!id) return '<span class="text-zinc-300">MP</span>';
    const name = guildNames.get(id);
    return name
      ? `<span class="text-zinc-200">${escapeHtml(name)}</span> <span class="text-zinc-500 font-mono text-xs">${escapeHtml(id)}</span>`
      : `<span class="text-zinc-400 font-mono text-xs">${escapeHtml(id)}</span>`;
  };
  const cmdRows = stats.commands.map((r) => `<tr class="border-b border-zinc-800">
      <td class="text-left">${guildCell(r.guildId)}</td>
      <td class="text-left font-mono text-zinc-200">/${escapeHtml(r.cmd)}</td>
      <td class="text-right tabular-nums admin-dstats__num">${r.count}</td>
      <td class="text-right tabular-nums ${r.failed ? 'text-red-400' : 'text-zinc-500'}">${r.failed}</td>
      <td class="text-right tabular-nums text-zinc-400">${discordStatsWhen(r.lastAt)}</td>
    </tr>`).join('');
  const hookRows = stats.webhooks.map((r) => {
    const label = hookLabels.get(r.hookId);
    const name = label != null
      ? `<span class="text-zinc-200">${escapeHtml(label)}</span>`
      : `<span class="text-zinc-400">${escapeHtml(r.hookId)}</span> <span class="text-zinc-500 text-xs">(supprimé)</span>`;
    return `<tr class="border-b border-zinc-800">
      <td class="text-left">${name}</td>
      <td class="text-right tabular-nums admin-dstats__num">${r.news}</td>
      <td class="text-right tabular-nums admin-dstats__num">${r.mamytwink}</td>
      <td class="text-right tabular-nums ${r.failed ? 'text-red-400' : 'text-zinc-500'}">${r.failed}</td>
      <td class="text-right tabular-nums text-zinc-400">${discordStatsWhen(r.lastAt)}</td>
    </tr>`;
  }).join('');

  return `<div class="space-y-4">
    <div class="flex flex-wrap gap-2 items-center">
      <span class="text-xs text-zinc-500 uppercase">Période</span>${filters}
      <span class="text-xs text-zinc-500 tabular-nums">${stats.totals.commands} commande(s) · ${stats.totals.news} news · ${stats.totals.mamytwink} Mamytwink · ${stats.totals.failed} échec(s) webhook</span>
    </div>${stats.skippedBytes > 0 ? `
    <p class="text-xs text-amber-400" role="status">Données partielles : un fichier de stats dépasse 32 Mo, seule sa fin est lue (${Math.ceil(stats.skippedBytes / 1048576)} Mo ignoré(s)).</p>` : ''}
    <div class="admin-dstats__box">
      <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800">Commandes du bot par serveur</div>
      <table class="text-sm">
        <thead><tr class="border-b border-zinc-800"><th class="text-left">Serveur</th><th class="text-left">Commande</th><th class="text-right">Utilisations</th><th class="text-right">Échecs</th><th class="text-right">Dernière (Dubai)</th></tr></thead>
        <tbody>${cmdRows || '<tr><td colspan="5" class="text-zinc-500">Aucune commande sur la période.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="text-xs text-zinc-500">Comptage depuis la mise en ligne (pas d’historique par serveur avant). MP = commande en message privé (sans serveur).</p>
    <div class="admin-dstats__box">
      <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800">Envois webhook confirmés (HTTP 2xx)</div>
      <table class="text-sm">
        <thead><tr class="border-b border-zinc-800"><th class="text-left">Webhook</th><th class="text-right">News</th><th class="text-right">Mamytwink</th><th class="text-right">Échecs</th><th class="text-right">Dernier envoi (Dubai)</th></tr></thead>
        <tbody>${hookRows || '<tr><td colspan="5" class="text-zinc-500">Aucun envoi sur la période.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="text-xs text-zinc-500">News : historique reconstruit depuis les logs du cron (18/08 → mise en ligne), puis comptage live. Mamytwink : comptage live uniquement. Les tests admin (« Tester ») comptent comme envois.</p>
  </div>`;
}

function renderDiscordGuideMonitorSection() {
  const today = dayKeyInStatsTz();
  const weekFrom = (() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 6);
    return dayKeyInStatsTz(d);
  })();
  const todaySummary = summarizeDiscordGuideForDay(today);
  const weekSummary = summarizeDiscordGuideForRange(weekFrom, today);

  const clickRows = (todaySummary.topClicks || []).slice(0, 12).map((row) => `<tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-200">${escapeHtml(row.key)}</td>
      <td class="py-1.5 px-3 text-right tabular-nums text-zinc-100">${row.count}</td>
    </tr>`).join('');

  const weekClickRows = (weekSummary.topClicks || []).slice(0, 15).map((row) => `<tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-200">${escapeHtml(row.key)}</td>
      <td class="py-1.5 px-3 text-right tabular-nums text-zinc-100">${row.count}</td>
    </tr>`).join('');

  const typeRows = Object.entries(todaySummary.byType || {})
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => `<tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-300 font-mono text-xs">${escapeHtml(type)}</td>
      <td class="py-1.5 px-3 text-right tabular-nums text-zinc-100">${count}</td>
    </tr>`)
    .join('');

  return `<div class="space-y-4">
    <p class="text-sm text-zinc-400">
      Visites (<code class="text-zinc-300">page_view</code>) et clics CTA sur
      <a class="text-emerald-400 hover:underline" href="/discord" target="_blank" rel="noopener">/discord</a>
      (invite bot, ancres TOC, formulaires News / Watchlist, liens externes).
      Jour Dubai : <strong class="text-zinc-200">${escapeHtml(today)}</strong>.
      Semaine : ${escapeHtml(weekFrom)} → ${escapeHtml(today)}.
    </p>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Visites today</div>
        <div class="text-2xl font-bold tabular-nums text-emerald-300">${todaySummary.pageViews || 0}</div>
      </div>
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Visiteurs today</div>
        <div class="text-2xl font-bold tabular-nums">${todaySummary.uniqueVisitors || 0}</div>
      </div>
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Clics today</div>
        <div class="text-2xl font-bold tabular-nums text-sky-300">${todaySummary.clicks || 0}</div>
      </div>
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Visites 7d</div>
        <div class="text-2xl font-bold tabular-nums text-violet-300">${weekSummary.pageViews || 0}</div>
      </div>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
        <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800">Types (today)</div>
        <table class="w-full text-sm">
          <tbody>${typeRows || '<tr><td class="py-3 px-3 text-zinc-500">Aucun event /discord aujourd’hui.</td></tr>'}</tbody>
        </table>
      </div>
      <div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
        <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800">Top clics (today)</div>
        <table class="w-full text-sm">
          <tbody>${clickRows || '<tr><td class="py-3 px-3 text-zinc-500">Aucun clic tracké aujourd’hui.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
    <div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
      <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800 flex items-center justify-between gap-2">
        <span>Top clics (7d)</span>
        <span class="normal-case text-zinc-400 tabular-nums">${weekSummary.clicks || 0} clics</span>
      </div>
      <table class="w-full text-sm">
        <tbody>${weekClickRows || '<tr><td class="py-3 px-3 text-zinc-500">Aucun clic /discord sur 7 jours.</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
}

function renderSiteEventsSection() {
  const today = dayKeyInStatsTz();
  const weekFrom = (() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 6);
    return dayKeyInStatsTz(d);
  })();
  const todaySummary = summarizeEventsForDay(today);
  const weekSummary = summarizeEventsForRange(weekFrom, today);

  const typeRows = Object.entries(todaySummary.byType || {})
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => `<tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-300 font-mono text-xs">${escapeHtml(type)}</td>
      <td class="py-1.5 px-3 text-right tabular-nums text-zinc-100">${count}</td>
    </tr>`)
    .join('');

  const twitchRows = (todaySummary.topTwitch || []).slice(0, 8).map((row) => `<tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-200">${escapeHtml(row.key)}</td>
      <td class="py-1.5 px-3 text-right tabular-nums text-zinc-100">${row.count}</td>
    </tr>`).join('');

  const twitchWeekRows = (weekSummary.topTwitch || []).slice(0, 12).map((row) => `<tr class="border-b border-zinc-800">
      <td class="py-1.5 px-3 text-zinc-200">${escapeHtml(row.key)}</td>
      <td class="py-1.5 px-3 text-right tabular-nums text-zinc-100">${row.count}</td>
    </tr>`).join('');

  return `<div class="space-y-4">
    <p class="text-sm text-zinc-400">
      Clics et interactions first-party (Twitch marquee/liste, boards, profils, liens externes, favoris).
      Jour Dubai : <strong class="text-zinc-200">${escapeHtml(today)}</strong>.
      Semaine glissante : ${escapeHtml(weekFrom)} → ${escapeHtml(today)}.
      Liens Twitch sortants : <code class="text-zinc-300">utm_source=guez.io</code> (sauf carte FDP / spotlight).
    </p>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Events today</div>
        <div class="text-2xl font-bold tabular-nums text-emerald-300">${todaySummary.total || 0}</div>
      </div>
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Visitors today</div>
        <div class="text-2xl font-bold tabular-nums">${todaySummary.uniqueVisitors || 0}</div>
      </div>
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Events 7d</div>
        <div class="text-2xl font-bold tabular-nums text-sky-300">${weekSummary.total || 0}</div>
      </div>
      <div class="bg-zinc-950 border border-zinc-800 p-3 rounded">
        <div class="text-xs text-zinc-500 uppercase">Twitch clicks today</div>
        <div class="text-2xl font-bold tabular-nums text-purple-300">${(todaySummary.byType && todaySummary.byType.twitch_click) || 0}</div>
      </div>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
        <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800">Types (today)</div>
        <table class="w-full text-sm">
          <tbody>${typeRows || '<tr><td class="py-3 px-3 text-zinc-500">No events yet today.</td></tr>'}</tbody>
        </table>
      </div>
      <div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
        <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800">Top Twitch clicks (today)</div>
        <table class="w-full text-sm">
          <tbody>${twitchRows || '<tr><td class="py-3 px-3 text-zinc-500">No Twitch clicks yet today.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
    <div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
      <div class="px-3 py-2 text-xs uppercase text-zinc-500 border-b border-zinc-800 flex items-center justify-between gap-2">
        <span>Top Twitch clicks (7d)</span>
        <span class="normal-case text-zinc-400 tabular-nums">${(weekSummary.byType && weekSummary.byType.twitch_click) || 0} clics</span>
      </div>
      <table class="w-full text-sm">
        <tbody>${twitchWeekRows || '<tr><td class="py-3 px-3 text-zinc-500">No Twitch clicks in the last 7 days.</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
}

function renderViewedPlayerAdminCell(load) {
  const playerUrl = playerPagePath(load.viewedName, load.viewedRealm);
  const specId = Number(load.viewedSpecId) > 0
    ? Number(load.viewedSpecId)
    : resolveSpecIdByNames(load.viewedClassName, load.viewedSpecName);
  const specIcon = specId
    ? renderSpecIcon(specId, escapeHtml, { sizeClass: 'w-5 h-5 rounded-sm shrink-0' })
    : '';
  const specTitle = load.viewedSpecName
    ? ` title="${escapeHtml(load.viewedClassName ? `${load.viewedClassName} ${load.viewedSpecName}` : load.viewedSpecName)}"`
    : '';
  return `<a href="${escapeHtml(playerUrl)}" class="inline-flex items-center gap-1.5 hover:underline text-emerald-400"${specTitle} target="_blank" rel="noopener">
    ${specIcon}
    <span>${escapeHtml(load.viewedName)} <span class="text-xs text-zinc-500">(${escapeHtml(load.viewedRealm)})</span></span>
  </a>`;
}

function renderPlayerPanelLoadTimesTable(loads) {
  if (!loads || !loads.length) {
    return `<div class="bg-zinc-950 border border-zinc-800 p-4 text-sm text-zinc-400">
      Aucune donnée pour l’instant. Les temps apparaîtront dès que des membres consulteront des pages joueurs.
    </div>`;
  }

  const trs = loads.slice(0, 25).map((l) => {
    const dt = new Date(l.ts);
    const timeStr = formatDubaiDateTime(dt);
    const coldText = l.cold ? 'Cache froid (plus lent)' : 'Cache chaud (rapide)';
    const coldClass = l.cold ? 'text-amber-400' : 'text-emerald-400';
    const displayMs = l.clientElapsedMs != null ? l.clientElapsedMs : l.durationMs;
    const dur = displayMs >= 1000 ? `${(displayMs / 1000).toFixed(1)}s` : `${displayMs}ms`;
    const serverNote = (l.clientElapsedMs != null && l.serverDurationMs)
      ? ` <span class="text-[10px] text-zinc-500">(srv ${l.serverDurationMs}ms)</span>`
      : '';
    const userCell = l.userId
      ? `<a href="/admin/users/${l.userId}" class="text-emerald-400 hover:underline">${escapeHtml(l.username)}</a>`
      : escapeHtml(l.username || '—');

    return `<tr class="table-row border-b border-zinc-800 text-sm">
      <td class="py-2 px-3 text-zinc-400 whitespace-nowrap">${timeStr}</td>
      <td class="py-2 px-3 font-medium">${userCell}</td>
      <td class="py-2 px-3">${renderViewedPlayerAdminCell(l)}</td>
      <td class="py-2 px-3 text-right font-mono font-semibold">${dur}${serverNote}</td>
      <td class="py-2 px-3 ${coldClass} text-xs">${coldText}</td>
    </tr>`;
  }).join('');

  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full">
      <thead>
        <tr class="text-left text-xs text-zinc-400 border-b border-zinc-700">
          <th class="py-2 px-3 whitespace-nowrap">Date (Dubai)</th>
          <th class="py-2 px-3">Utilisateur</th>
          <th class="py-2 px-3">Joueur consulté</th>
          <th class="py-2 px-3 text-right">Temps</th>
          <th class="py-2 px-3">Type de chargement</th>
        </tr>
      </thead>
      <tbody class="text-sm">${trs}</tbody>
    </table>
    <div class="px-3 py-2 text-[11px] text-zinc-500 border-t border-zinc-800 bg-zinc-950">
      Temps affiché = temps côté client jusqu'à ce que DPS + Deaths + Def soient visibles (le plus représentatif).<br>
      "Cache froid" = première fois ou données pas prêtes → plus long. Le (srv Xms) est le temps de réponse serveur pour info.<br>
      Le pré-warm + SSR aide à réduire les temps froids.
    </div>
  </div>`;
}

function renderStatsCards(stats) {
  const cards = [
    { label: 'Users', value: stats.users },
    { label: 'Active sessions', value: stats.sessions },
    { label: 'Tracked characters', value: stats.tracked },
    { label: 'New users (7d)', value: stats.recentUsers },
    { label: 'Bnet linked', value: stats.battlenetLinked },
    { label: 'Verified chars', value: stats.battlenetVerified }
  ];
  return `<div class="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-8">
    ${cards.map((c) => `
      <div class="bg-zinc-900 border border-zinc-800 p-4">
        <p class="text-xs text-zinc-500 uppercase tracking-wide">${c.label}</p>
        <p class="text-2xl font-bold mt-1">${c.value}</p>
      </div>`).join('')}
  </div>`;
}

function adminVisitPageHref(path) {
  const raw = String(path || '').trim();
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('://')) return null;
  // Keep relative site paths only (no protocol-relative / absolute URLs).
  return raw;
}

function renderAdminVisitPageLink(visit, { className = 'text-emerald-400 hover:underline' } = {}) {
  const label = escapeHtml(visit?.page_label || visit?.path || '…');
  const href = adminVisitPageHref(visit?.path);
  if (!href) return `<span class="text-zinc-300">${label}</span>`;
  return `<a href="${escapeHtml(href)}" class="${escapeHtml(className)}" title="${escapeHtml(href)}">${label}</a>`;
}

function renderRecentVisitsCell(visits) {
  const list = Array.isArray(visits) ? visits : [];
  if (!list.length) {
    return '<span class="text-zinc-600">…</span>';
  }
  // Same spacing as former Stats table: chips wrap, at most ~2 lines visible.
  const chips = list.slice(0, 6).map((visit) => {
    const when = localTimeTag(visit.visited_at);
    return `<span class="inline-block mr-3 mb-1.5 text-xs leading-5 text-zinc-400">${renderAdminVisitPageLink(visit)} <span class="text-zinc-600">·</span> ${when}</span>`;
  }).join('');
  return `<div class="admin-users-recent-pages">${chips}</div>`;
}

function renderUsersTable(rows, adminId) {
  if (!rows.length) {
    return `<p class="text-zinc-400 text-center py-8">No users yet.</p>`;
  }
  const trs = rows.map((u) => {
    const isSelf = u.id === adminId;
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-3 px-4 text-center text-zinc-500">${u.id}</td>
      <td class="py-3 px-4">
        <a href="/admin/users/${u.id}" class="inline-flex items-center gap-2 hover:opacity-90 no-underline">
          ${userAvatarHtml(u, 'w-6 h-6')}
          <span class="text-emerald-400 font-medium">${escapeHtml(u.username)}</span>
          ${isSelf ? '<span class="text-xs text-amber-400">(you)</span>' : ''}
        </a>
      </td>
      <td class="py-3 px-4 text-center text-sm text-zinc-400">${escapeHtml(u.email || '…')}</td>
      <td class="py-3 px-4 text-sm text-zinc-300 whitespace-nowrap">
        ${u.last_seen_at ? localTimeTag(u.last_seen_at) : '<span class="text-zinc-600">Never</span>'}
      </td>
      <td class="py-3 px-4 text-sm min-w-[14rem] max-w-xl">${renderRecentVisitsCell(u.recentVisits)}</td>
      <td class="py-3 pr-4 text-center">
        <a href="/admin/users/${u.id}" class="text-sm text-zinc-400 hover:text-accent">View →</a>
      </td>
    </tr>`;
  }).join('');

  return `<div class="bg-zinc-900 border border-zinc-800 overflow-hidden">
    <style>
      .admin-users-recent-pages {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        overflow: hidden;
        max-height: 2.75rem; /* ~2 lines of leading-5 chips */
      }
    </style>
    <table class="w-full text-sm">
      <thead class="text-zinc-400 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-center py-3 px-4">ID</th>
          <th class="text-left py-3 px-4">User</th>
          <th class="text-center py-3 px-4">Email</th>
          <th class="text-left py-3 px-4">Last seen</th>
          <th class="text-left py-3 px-4">Recent pages</th>
          <th class="text-center py-3 px-4">Actions</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

/**
 * Multi-select recipient list for admin targeted PMs.
 * @param {Array<{id:number,username:string,character_name?:string,class_id?:number}>} targets
 * @param {string} csrf
 * @param {{ formId?: string, redirect?: string, filterId?: string, confirm?: string|false }} [opts]
 */
function renderAdminSelectiveSendForm(targets, csrf, opts = {}) {
  if (!targets.length) {
    return `<p class="text-zinc-500 text-sm">No users to message yet.</p>`;
  }
  const formId = opts.formId || 'admin-pm-send-selected-form';
  const filterId = opts.filterId || `${formId}-filter`;
  const redirect = opts.redirect === '/admin/users' ? '/admin/users' : '/admin/messages';
  // false = no confirmation dialog; string = custom confirm; undefined = default confirm
  const confirmAttr = opts.confirm === false
    ? ''
    : ` data-confirm="${escapeHtml(opts.confirm || 'Send this message to the selected users?')}"`;
  const rows = targets.map((u) => {
    const char = u.character_name
      ? renderAdminMessageUserLabel(u.username, u.character_name, u.class_id)
      : escapeHtml(u.username || `user#${u.id}`);
    const badge = u.has_verified
      ? ''
      : '<span class="text-[0.65rem] uppercase tracking-wide text-zinc-500 border border-zinc-700 px-1.5 py-0.5 shrink-0">No Bnet</span>';
    const searchBits = [
      String(u.id),
      u.username || '',
      u.character_name || '',
      u.has_verified ? '' : 'no bnet'
    ].join(' ').toLowerCase();
    return `<label class="flex items-center gap-3 px-3 py-2 border-b border-zinc-800/80 hover:bg-zinc-800/40 cursor-pointer" data-admin-send-row data-admin-send-q="${escapeHtml(searchBits)}">
      <input type="checkbox" name="userIds" value="${Number(u.id)}" class="rounded border-zinc-600 bg-zinc-950 text-emerald-500 focus:ring-accent/40" data-admin-send-check>
      <span class="text-sm text-zinc-200 min-w-0 flex-1 truncate">${char}</span>
      ${badge}
      <span class="text-xs text-zinc-600 shrink-0">#${Number(u.id)}</span>
    </label>`;
  }).join('');

  return `
    <form method="post" action="/admin/messages/send-selected" class="space-y-3" id="${escapeHtml(formId)}" data-admin-send-form${confirmAttr}>
      ${csrf}
      <input type="hidden" name="redirect" value="${escapeHtml(redirect)}">
      <div class="flex flex-wrap items-center gap-2">
        <label class="sr-only" for="${escapeHtml(filterId)}">Filter users</label>
        <input
          type="search"
          id="${escapeHtml(filterId)}"
          data-admin-send-filter
          class="w-full max-w-md rounded-md border border-zinc-700 bg-zinc-950 py-2 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
          placeholder="Filter users…"
          autocomplete="off"
          spellcheck="false"
        >
        <button type="button" class="rounded-md border border-zinc-700 text-zinc-300 hover:text-accent text-xs px-3 py-2" data-admin-send-select-visible>Select visible</button>
        <button type="button" class="rounded-md border border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs px-3 py-2" data-admin-send-clear>Clear</button>
        <span class="text-xs text-zinc-500" data-admin-send-count>0 selected</span>
      </div>
      <div class="max-h-64 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950/60" data-admin-send-list>
        ${rows}
      </div>
      <textarea name="body" rows="4" maxlength="500" required
        class="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent focus:outline-none"
        placeholder="Message…"></textarea>
      <div class="flex flex-wrap items-center gap-3">
        <button type="submit" class="rounded-md bg-accent-strong hover:bg-accent text-sm font-medium px-4 py-2 text-zinc-950">Send to selected</button>
        <span class="text-zinc-500 text-xs">${targets.length} account${targets.length === 1 ? '' : 's'} (Battle.net optional)</span>
      </div>
    </form>`;
}

function adminSelectiveSendScript() {
  return `(function () {
    function wireForm(form) {
      if (!form || form.getAttribute('data-admin-send-wired') === '1') return;
      form.setAttribute('data-admin-send-wired', '1');
      var filter = form.querySelector('[data-admin-send-filter]');
      var list = form.querySelector('[data-admin-send-list]');
      var countEl = form.querySelector('[data-admin-send-count]');
      var selectVisibleBtn = form.querySelector('[data-admin-send-select-visible]');
      var clearBtn = form.querySelector('[data-admin-send-clear]');
      function rows() { return list ? list.querySelectorAll('[data-admin-send-row]') : []; }
      function updateCount() {
        var n = form.querySelectorAll('[data-admin-send-check]:checked').length;
        if (countEl) {
          countEl.textContent = n + ' selected';
          countEl.classList.remove('text-amber-400');
        }
      }
      function applyFilter() {
        var q = String(filter && filter.value || '').trim().toLowerCase();
        rows().forEach(function (row) {
          var hay = (row.getAttribute('data-admin-send-q') || '');
          row.hidden = Boolean(q) && hay.indexOf(q) === -1;
        });
      }
      if (filter) {
        filter.addEventListener('input', applyFilter);
        filter.addEventListener('search', applyFilter);
      }
      form.addEventListener('change', function (e) {
        if (e.target && e.target.matches('[data-admin-send-check]')) updateCount();
      });
      if (selectVisibleBtn) {
        selectVisibleBtn.addEventListener('click', function () {
          rows().forEach(function (row) {
            if (row.hidden) return;
            var cb = row.querySelector('[data-admin-send-check]');
            if (cb) cb.checked = true;
          });
          updateCount();
        });
      }
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          form.querySelectorAll('[data-admin-send-check]').forEach(function (cb) { cb.checked = false; });
          updateCount();
        });
      }
      form.addEventListener('submit', function (e) {
        var n = form.querySelectorAll('[data-admin-send-check]:checked').length;
        if (n < 1) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (countEl) {
            countEl.textContent = 'Select at least one user';
            countEl.classList.add('text-amber-400');
          }
        }
      });
      updateCount();
    }
    document.querySelectorAll('[data-admin-send-form]').forEach(wireForm);
  })();`;
}

function renderVerificationsTable(rows) {
  if (!rows.length) {
    return `<p class="text-zinc-500 text-center py-6 text-sm">No verified characters yet.</p>`;
  }

  const trs = rows.map((row) => {
    const playerUrl = playerPagePath(row.name, row.realm_slug);
    const userStub = { id: row.user_id, username: row.username, profile_image: row.profile_image };
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-3 px-4">
        <a href="/admin/users/${row.user_id}" class="inline-flex items-center gap-2 hover:opacity-90 no-underline">
          ${userAvatarHtml(userStub, 'w-6 h-6')}
          <span class="text-emerald-400 font-medium">${escapeHtml(row.username)}</span>
        </a>
      </td>
      <td class="py-3 px-4 text-sm text-zinc-400">${escapeHtml(row.battle_tag || ' · ')}</td>
      <td class="py-3 px-4">
        <a href="${escapeHtml(playerUrl)}" class="text-zinc-200 hover:text-accent font-medium">${escapeHtml(row.name)}</a>
        <span class="text-zinc-500 text-sm"> · ${escapeHtml(row.realm_slug)}</span>
      </td>
      <td class="py-3 px-4 text-sm text-zinc-400">${escapeHtml(boardLabel(row.board_id))}</td>
      <td class="py-3 px-4 text-center text-sm text-zinc-300">${row.score_at_verify != null ? escapeHtml(String(row.score_at_verify)) : ' · '}</td>
      <td class="py-3 px-4 text-center text-sm text-zinc-400 whitespace-nowrap">${localTimeTag(row.verified_at)}</td>
      <td class="py-3 pr-4 text-center text-sm">
        <a href="/admin/users/${row.user_id}" class="text-zinc-400 hover:text-accent">User →</a>
      </td>
    </tr>`;
  }).join('');

  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full text-sm min-w-[52rem]">
      <thead class="text-zinc-400 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-left py-3 px-4">User</th>
          <th class="text-left py-3 px-4">BattleTag</th>
          <th class="text-left py-3 px-4">Character</th>
          <th class="text-left py-3 px-4">Board</th>
          <th class="text-center py-3 px-4">Score</th>
          <th class="text-center py-3 px-4">Verified</th>
          <th class="text-center py-3 px-4">Actions</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

const BNET_EVENT_LABELS = {
  link_success: 'Linked',
  link_failed: 'Link failed',
  link_oauth_error: 'OAuth error',
  link_oauth_cancelled: 'OAuth cancelled',
  link_oauth_expired: 'OAuth expired',
  link_conflict: 'Link conflict',
  roster_loaded: 'Roster loaded',
  roster_error: 'Roster error',
  verify_attempt: 'Verify attempt',
  verify_success: 'Verified',
  verify_failed: 'Verify failed',
  onboarding_skip: 'Onboarding skip',
  onboarding_finish: 'Onboarding finish',
  unlink: 'Unlinked',
  sso_signup: 'SSO signup',
  sso_login: 'SSO login',
  sso_failed: 'SSO failed',
  sso_oauth_error: 'SSO OAuth error',
  sso_oauth_cancelled: 'SSO OAuth cancelled',
  sso_oauth_expired: 'SSO OAuth expired'
};

function renderBattlenetEventsTable(rows) {
  if (!rows.length) {
    return '<p class="text-sm text-zinc-500 mb-6">No Battle.net events logged yet.</p>';
  }

  const trs = rows.map((row) => {
    const label = BNET_EVENT_LABELS[row.event_type] || row.event_type;
    const tone = row.event_type.includes('success') || row.event_type === 'link_success' || row.event_type === 'verify_success'
      ? 'text-emerald-400'
      : row.event_type.includes('fail') || row.event_type.includes('error') || row.event_type === 'link_conflict'
        ? 'text-red-300'
        : 'text-zinc-300';
    const userCell = row.user_id
      ? `<a href="/admin/users/${row.user_id}" class="text-emerald-400 hover:underline">${escapeHtml(row.username || `user#${row.user_id}`)}</a>`
      : escapeHtml(row.username || '—');
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-2 px-4 text-sm whitespace-nowrap text-zinc-400">${localTimeTag(row.created_at)}</td>
      <td class="py-2 px-4 text-sm">${userCell}</td>
      <td class="py-2 px-4 text-sm font-medium ${tone}">${escapeHtml(label)}</td>
      <td class="py-2 px-4 text-sm text-zinc-400">${escapeHtml(row.detail || '—')}</td>
    </tr>`;
  }).join('');

  return `
    <h3 class="text-sm font-medium text-zinc-400 mb-2 mt-6">Recent Battle.net events (${rows.length})</h3>
    <div class="bg-zinc-900/60 border border-zinc-800 overflow-x-auto mb-6">
      <table class="w-full text-sm min-w-[40rem]">
        <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
          <tr>
            <th class="text-left py-2 px-4">When</th>
            <th class="text-left py-2 px-4">User</th>
            <th class="text-left py-2 px-4">Event</th>
            <th class="text-left py-2 px-4">Detail</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>`;
}

function renderBattlenetLinkOnlyTable(rows) {
  if (!rows.length) return '';

  const trs = rows.map((row) => {
    const userStub = { id: row.user_id, username: row.username, profile_image: row.profile_image };
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-2 px-4">
        <a href="/admin/users/${row.user_id}" class="inline-flex items-center gap-2 hover:opacity-90 no-underline">
          ${userAvatarHtml(userStub, 'w-6 h-6')}
          <span class="text-emerald-400 font-medium">${escapeHtml(row.username)}</span>
        </a>
      </td>
      <td class="py-2 px-4 text-sm text-zinc-400">${escapeHtml(row.battle_tag || ' · ')}</td>
      <td class="py-2 px-4 text-center text-sm text-zinc-400 whitespace-nowrap">${localTimeTag(row.linked_at)}</td>
      <td class="py-2 pr-4 text-center text-sm">
        <a href="/admin/users/${row.user_id}" class="text-zinc-400 hover:text-accent">User →</a>
      </td>
    </tr>`;
  }).join('');

  return `
    <h3 class="text-sm font-medium text-zinc-400 mb-2 mt-6">Linked but not verified (${rows.length})</h3>
    <div class="bg-zinc-900/60 border border-zinc-800 overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
          <tr>
            <th class="text-left py-2 px-4">User</th>
            <th class="text-left py-2 px-4">BattleTag</th>
            <th class="text-center py-2 px-4">Linked</th>
            <th class="text-center py-2 px-4">Actions</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>`;
}

function adminMessagePreviewText(row, max = 120) {
  const body = String(row?.body || '').replace(/\s+/g, ' ').trim();
  if (body) return truncateAdminMessage(body, max);
  if (row?.media_kind === 'video' || (row?.media_filename && /\.(mp4|webm)$/i.test(row.media_filename))) {
    return '🎬 Video';
  }
  if (row?.media_kind === 'image' || row?.media_filename) {
    return '📷 Photo';
  }
  return '…';
}

function truncateAdminMessage(body, max = 120) {
  const text = String(body || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function adminMessageUserLabel(username, characterName) {
  if (characterName) return `${characterName} (${username})`;
  return username || '…';
}

function adminParticipantFromRow(row, userId) {
  if (Number(row.sender_id) === Number(userId)) {
    return {
      username: row.sender_username,
      character: row.sender_character,
      classId: row.sender_class_id
    };
  }
  return {
    username: row.recipient_username,
    character: row.recipient_character,
    classId: row.recipient_class_id
  };
}

function renderAdminMessageUserLabel(username, characterName, classId) {
  const user = escapeHtml(username || '…');
  if (!characterName) return user;
  const color = escapeHtml(classColorForClassId(classId));
  const character = escapeHtml(characterName);
  return `<span style="color:${color}">${character}</span> <span class="text-zinc-500">(${user})</span>`;
}

function adminThreadPath(userA, userB) {
  const a = Math.min(userA, userB);
  const b = Math.max(userA, userB);
  return `/admin/messages/thread/${a}/${b}`;
}

function renderAdminMessageDirection(row) {
  const from = renderAdminMessageUserLabel(row.sender_username, row.sender_character, row.sender_class_id);
  const to = renderAdminMessageUserLabel(row.recipient_username, row.recipient_character, row.recipient_class_id);
  return `${from} <span class="text-zinc-600">→</span> ${to}`;
}

function renderAdminMessagesTable(rows, { showThreadLink = true } = {}) {
  if (!rows.length) {
    return `<p class="text-zinc-500 text-center py-6 text-sm">No availability messages yet.</p>`;
  }

  const trs = rows.map((row) => {
    const unread = !row.read_at;
    const threadLink = showThreadLink
      ? `<a href="${adminThreadPath(row.sender_id, row.recipient_id)}" class="text-zinc-400 hover:text-accent">Thread</a>`
      : '';
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-2 px-4 text-center text-zinc-500 text-xs">${row.id}</td>
      <td class="py-2 px-4 text-sm text-zinc-300 whitespace-nowrap">${renderAdminMessageDirection(row)}</td>
      <td class="py-2 px-4 text-sm text-zinc-400 max-w-md">${escapeHtml(adminMessagePreviewText(row))}${row.media_filename ? ' <span class="text-zinc-600 text-xs">· media</span>' : ''}</td>
      <td class="py-2 px-4 text-center text-sm text-zinc-400 whitespace-nowrap">${localTimeTag(row.created_at)}</td>
      <td class="py-2 px-4 text-center text-sm ${unread ? 'text-amber-300' : 'text-zinc-600'}">${unread ? 'Unread' : 'Read'}</td>
      <td class="py-2 pr-4 text-center text-sm">${threadLink}</td>
    </tr>`;
  }).join('');

  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full text-sm min-w-[52rem]">
      <thead class="text-zinc-400 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-center py-3 px-4">ID</th>
          <th class="text-left py-3 px-4">Participants</th>
          <th class="text-left py-3 px-4">Message</th>
          <th class="text-center py-3 px-4">Sent</th>
          <th class="text-center py-3 px-4">Status</th>
          <th class="text-center py-3 px-4">Actions</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function renderAdminThreadsTable(rows) {
  if (!rows.length) {
    return `<p class="text-zinc-500 text-center py-6 text-sm">No conversations yet.</p>`;
  }

  const trs = rows.map((row) => {
    const userA = Math.min(row.sender_id, row.recipient_id);
    const userB = Math.max(row.sender_id, row.recipient_id);
    const partA = adminParticipantFromRow(row, userA);
    const partB = adminParticipantFromRow(row, userB);
    const labelA = renderAdminMessageUserLabel(partA.username, partA.character, partA.classId);
    const labelB = renderAdminMessageUserLabel(partB.username, partB.character, partB.classId);
    const lastFrom = renderAdminMessageUserLabel(row.sender_username, row.sender_character, row.sender_class_id);
    const archivedFlags = [];
    if (row.archived_by_a) archivedFlags.push('A archived');
    if (row.archived_by_b) archivedFlags.push('B archived');
    const archivedBadge = archivedFlags.length
      ? `<span class="ml-2 text-[0.65rem] uppercase tracking-wide text-violet-300 border border-violet-700/50 px-1.5 py-0.5">${escapeHtml(archivedFlags.join(' · '))}</span>`
      : '';
    const mediaBadge = Number(row.media_count) > 0
      ? `<span class="ml-1 text-[0.65rem] text-sky-300/90">${Number(row.media_count)} media</span>`
      : '';
    return `<tr class="table-row border-b border-zinc-800">
      <td class="py-3 px-4 text-sm text-zinc-200">${labelA} <span class="text-zinc-600">↔</span> ${labelB}${archivedBadge}${mediaBadge}</td>
      <td class="py-3 px-4 text-sm text-zinc-400 max-w-lg">${lastFrom}: ${escapeHtml(adminMessagePreviewText(row, 90))}</td>
      <td class="py-3 px-4 text-center text-sm text-zinc-400">${row.message_count}</td>
      <td class="py-3 px-4 text-center text-sm ${row.unread_count ? 'text-amber-300' : 'text-zinc-600'}">${row.unread_count || 0}</td>
      <td class="py-3 px-4 text-center text-sm text-zinc-400 whitespace-nowrap">${localTimeTag(row.created_at)}</td>
      <td class="py-3 pr-4 text-center text-sm">
        <a href="${adminThreadPath(userA, userB)}" class="text-emerald-400 hover:underline">Open →</a>
      </td>
    </tr>`;
  }).join('');

  return `<div class="bg-zinc-900 border border-zinc-800 overflow-x-auto">
    <table class="w-full text-sm min-w-[48rem]">
      <thead class="text-zinc-400 text-xs uppercase border-b border-zinc-800">
        <tr>
          <th class="text-left py-3 px-4">Conversation</th>
          <th class="text-left py-3 px-4">Last message</th>
          <th class="text-center py-3 px-4">Total</th>
          <th class="text-center py-3 px-4">Unread</th>
          <th class="text-center py-3 px-4">Updated</th>
          <th class="text-center py-3 px-4">Actions</th>
        </tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  </div>`;
}

function renderAdminThreadMedia(row) {
  if (!row?.media_filename) return '';
  const url = `/admin/messages/media/${row.id}`;
  if (row.media_kind === 'video') {
    return `<div class="mt-2 max-w-sm">
      <video class="w-full max-h-64 border border-zinc-700 bg-black" src="${escapeHtml(url)}" controls playsinline preload="metadata"></video>
      <a href="${escapeHtml(url)}" class="text-xs text-sky-400 hover:underline" target="_blank" rel="noopener">Open video</a>
    </div>`;
  }
  return `<div class="mt-2 max-w-sm">
    <a href="${escapeHtml(url)}" target="_blank" rel="noopener">
      <img class="w-full max-h-64 object-contain border border-zinc-700 bg-black" src="${escapeHtml(url)}" alt="Attachment" loading="lazy" decoding="async">
    </a>
    <a href="${escapeHtml(url)}" class="text-xs text-sky-400 hover:underline" target="_blank" rel="noopener">Open image</a>
  </div>`;
}

function renderAdminThreadMessages(messages, userA, userB, participants = {}) {
  if (!messages.length) {
    return `<p class="text-zinc-500 text-sm">No messages in this thread.</p>`;
  }

  const bubbles = messages.map((row) => {
    const mine = row.sender_id === userA;
    const align = mine ? 'items-end text-right' : 'items-start text-left';
    const tone = mine ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-100' : 'bg-zinc-950 border-zinc-800 text-zinc-200';
    const sender = participants[row.sender_id] || { username: row.sender_username };
    const label = renderAdminMessageUserLabel(sender.username, sender.character, sender.classId);
    const read = row.read_at ? `<span class="text-zinc-600"> · read ${localTimeTag(row.read_at)}</span>` : '<span class="text-amber-400/80"> · unread</span>';
    const media = renderAdminThreadMedia(row);
    const body = String(row.body || '').trim()
      ? `<div class="whitespace-pre-wrap break-words">${escapeHtml(row.body)}</div>`
      : (media ? '' : '<div class="text-zinc-500 italic">Empty message</div>');
    return `<div class="flex flex-col ${align}">
      <div class="max-w-[85%] border px-3 py-2 text-sm ${tone}">
        <div class="text-xs text-zinc-500 mb-1">#${row.id} · ${label} · ${localTimeTag(row.created_at)}${read}</div>
        ${media}
        ${body}
      </div>
    </div>`;
  }).join('');

  return `<div class="space-y-3 max-h-[40rem] overflow-y-auto pr-1">${bubbles}</div>`;
}

function loadRecentKeysMeta(userId, DATA_DIR) {
  try {
    const file = path.join(DATA_DIR, `user_${userId}_recent_keys.json`);
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      count: data.count ?? data.runs?.length ?? 0,
      tracked: data.tracked ?? 0,
      generatedAt: data.generatedAt || null
    };
  } catch {
    return null;
  }
}

function registerAdminRoutes(app, { DATA_DIR, requireAuth, checkRateLimit }) {
  const avatarsDir = path.join(DATA_DIR, 'avatars');

  function requireAdmin(req, res, next) {
    if (!isAdmin(req.user)) return res.status(403).send('Forbidden');
    next();
  }

  // 2026-10-08 : POST /admin/push/prefs et /admin/push/test (server/admin-push.js)
  registerAdminPushRoutes(app, { db, requireAuth, requireAdmin });

  app.get('/admin', requireAuth, requireAdmin, async (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const stats = db.getAdminStats();
    const verifications = db.getAdminVerificationRows();
    const linkOnly = db.getAdminBattlenetLinkOnlyRows();
    const bnetEvents = db.getAdminBattlenetEventRows(30);
    const messageStats = db.getAdminPrivateMessageStats();
    const wclReport = getAdminWclUsageReport({ sourceLimit: 20, userLimit: 30 });
    const wclQuota = await fetchWclRateLimitData({ usageSource: 'admin:dashboard' }).catch(() => null);
    const llmReport = getLlmUsageReport({ dayLimit: 14, recentLimit: 40 });
    const msg = adminFlash(req.query);

    const today = dayKeyInStatsTz();
    const weekFrom = (() => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - 6);
      return dayKeyInStatsTz(d);
    })();
    const eventsToday = summarizeEventsForDay(today);
    const eventsWeek = summarizeEventsForRange(weekFrom, today);
    const visits = loadVisitsTodaySnapshot();
    const visitHistory = Array.isArray(visits?.history) ? visits.history : [];
    const visits7Rows = sliceVisitHistory(visitHistory, 7);
    const visits7d = sumVisitRows(visits7Rows, visitRowTotal);
    const visits7dHint = visits7Rows.length
      ? `moyenne ${Math.round(avgVisitRows(visits7Rows, visitRowTotal))}/j`
      : 'historique visites';
    const contactMessages = db.listContactMessages(80);
    const contactCount = db.countContactMessages();
    const contactSuspects = db.listContactMessages(80, { suspect: true });
    const contactSuspectCount = db.countContactMessages({ suspect: true });
    const prewarmCount = loadPrewarmTodayCount();
    const panelLoads = getRecentPlayerPanelLoads(40);

    res.send(adminPageShell(adminUser, 'Overview', `
      ${renderFlash(msg)}
      ${renderAdminCommandCenter({
        stats,
        wclQuota,
        wclReport,
        llmReport,
        messageStats,
        eventsToday,
        eventsWeek,
        visits,
        visits7d,
        visits7dHint,
        contactCount,
        prewarmCount,
        panelLoads
      })}

      <p class="admin-details-label">Détails (repliables)</p>

      ${renderAdminPushSection(db, adminUser, { csrfInput: csrf })}
      ${renderAdminSection('overview-watchlists', 'Watchlist · qui a ajouté qui', renderWatchlistMonitorOverview(40), {
        subtitle: `${stats.tracked} perso(s) suivis`,
        defaultOpen: true,
        scrollBody: true,
        actions: '<a href="/admin/watchlists" class="text-sm text-emerald-400 hover:underline">Tout voir →</a>'
      })}
      ${renderAdminSection('overview-visits', 'Consultations du site', renderVisitsPagesSection(visits), {
        subtitle: visits
          ? `Aujourd’hui ${visits.total ?? 0} · 7j ${visits7d.toLocaleString('fr-FR')}`
          : 'compteurs de visites',
        defaultOpen: true,
        scrollBody: false
      })}
      ${renderPerfSection(renderAdminSection)}
      ${renderAdminSection('overview-contact', 'Formulaire /contact', renderContactInboxSection(contactMessages, contactCount), {
        subtitle: `${contactCount} message${contactCount > 1 ? 's' : ''} enregistrés (indépendant du SMTP)`,
        defaultOpen: true,
        scrollBody: true
      })}
      ${renderAdminSection('overview-contact-suspects', 'Suspects', renderContactSuspectsSection(contactSuspects, contactSuspectCount, csrf), {
        subtitle: `${contactSuspectCount} message${contactSuspectCount > 1 ? 's' : ''} mis de côté (aucun mail envoyé)`,
        defaultOpen: contactSuspectCount > 0,
        scrollBody: true
      })}
      ${renderAdminSection('overview-llm', 'LLM · conso News', renderLlmUsageSection(llmReport), {
        subtitle: 'Tokens xAI/OpenAI · coût estimé · derniers appels',
        defaultOpen: false,
        scrollBody: true
      })}
      ${renderAdminSection('overview-wcl-api', 'WCL · détail', renderWclApiUsageSection(wclQuota, wclReport), {
        subtitle: 'Quota, temps /player, sources',
        defaultOpen: false,
        scrollBody: true
      })}
      ${renderAdminSection('overview-clicks', 'Clics · détail', renderSiteEventsSection(), {
        subtitle: 'Twitch, boards, profils, liens',
        defaultOpen: false,
        scrollBody: true
      })}
      ${renderAdminSection('overview-bnet', 'Battle.net', `
        ${renderVerificationsTable(verifications)}
        ${renderBattlenetEventsTable(bnetEvents)}
        ${renderBattlenetLinkOnlyTable(linkOnly)}
      `, {
        subtitle: `${verifications.length} vérifiés · ${stats.battlenetLinked} linked`,
        defaultOpen: false,
        scrollBody: true
      })}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'overview',
      extraCss: ADMIN_PUSH_CSS,
      extraScript: ADMIN_VISITS_RANGE_SCRIPT + '\n' + ADMIN_CONTACT_CONFIRM_SCRIPT
    }));
  });

  app.get('/admin/news', requireAuth, requireAdmin, (req, res) => {
    if (req.query.edit) {
      return res.redirect(`/admin/discord?edit=${encodeURIComponent(String(req.query.edit))}`);
    }
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const visits = loadVisitsTodaySnapshot();
    const historyMap = loadVisitsHistoryFile();
    const newsIpData = loadNewsVisitors();
    const loggedVisits = db.getNewsPageVisits(80);
    const optIns = db.countNewsAlertOptIns();
    const llmReport = getLlmUsageReport({ dayLimit: 7, recentLimit: 10 });
    const flash = adminFlash(req.query);
    const selectedDay = String(req.query.day || '').trim();
    let pipeline = null;
    try {
      pipeline = getNewsPublishMonitorForAdmin();
    } catch (err) {
      console.warn('[admin/news] pipeline monitor:', err.message);
    }
    res.send(adminPageShell(adminUser, 'News monitoring', `
      ${renderFlash(flash)}
      ${renderNewsMonitoringPage({
        visits,
        loggedVisits,
        optIns,
        llmReport,
        newsIpData,
        csrf,
        historyMap,
        selectedDay,
        pipeline
      })}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'news',
      extraScript: NEWS_IP_FILTER_SCRIPT + '\n' + NEWS_ARTICLES_DAY_SCRIPT
    }));
  });

  app.post('/admin/contact/:id/release', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const mode = await releaseSuspectContactMessage(db, req.params.id);
      res.redirect(`/admin?ok=${mode === 'push' ? 'contact-moved' : 'contact-released'}#overview-contact-suspects`);
    } catch (e) {
      res.redirect(`/admin?error=${encodeURIComponent(e.message)}#overview-contact-suspects`);
    }
  });

  app.post('/admin/contact/:id/delete', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      if (!db.deleteSuspectContactMessage(req.params.id)) throw new Error('Message introuvable ou déjà traité.');
      res.redirect('/admin?ok=contact-deleted#overview-contact-suspects');
    } catch (e) {
      res.redirect(`/admin?error=${encodeURIComponent(e.message)}#overview-contact-suspects`);
    }
  });

  app.post('/admin/news/webhooks', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      addNewsDiscordWebhook({
        url: req.body.url,
        label: req.body.label,
        channels: parseWebhookChannelsFromBody(req.body)
      });
      res.redirect('/admin/discord?ok=webhook-added');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/news/webhooks/:id', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      updateNewsDiscordWebhook(req.params.id, {
        url: req.body.url,
        label: req.body.label,
        channels: parseWebhookChannelsFromBody(req.body)
      });
      res.redirect('/admin/discord?ok=webhook-updated');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/news/webhooks/:id/delete', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      deleteNewsDiscordWebhook(req.params.id);
      res.redirect('/admin/discord?ok=webhook-deleted');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  async function handleNewsWebhookTest(req, res, webhookId) {
    try {
      checkRateLimit(req, 'admin-action', 20, 15 * 60 * 1000);
      const result = await sendLatestNewsToDiscord(3, {
        force: true,
        webhookId: webhookId || null
      });
      if (!result.articles) {
        throw new Error('Aucune news publique à envoyer');
      }
      if (!result.sent) {
        throw new Error(webhookId ? 'Échec de l’envoi sur ce webhook' : 'Échec de l’envoi Discord');
      }
      const detail = result.failed
        ? ` (${result.sent} ok, ${result.failed} échec)`
        : '';
      res.redirect(`/admin/discord?ok=webhook-tested&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  }

  async function handleMamytwinkWebhookTest(req, res, webhookId) {
    try {
      checkRateLimit(req, 'admin-action', 12, 15 * 60 * 1000);
      const result = await sendLatestMamytwinkToDiscord(3, {
        force: true,
        webhookId: webhookId || null
      });
      if (result.error) {
        throw new Error(`Flux Mamytwink indisponible (${result.error})`);
      }
      if (!result.articles) {
        throw new Error('Aucune news Mamytwink à envoyer');
      }
      if (!result.sent) {
        throw new Error(webhookId ? 'Échec de l’envoi Mamytwink sur ce webhook' : 'Échec de l’envoi Mamytwink');
      }
      const detail = result.failed
        ? ` (${result.sent} ok, ${result.failed} échec)`
        : '';
      res.redirect(`/admin/discord?ok=webhook-mamytwink&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  }

  async function handleNewsWebhookRecap(req, res, webhookId) {
    try {
      checkRateLimit(req, 'admin-action', 12, 15 * 60 * 1000);
      const result = await sendDailyNewsRecapToDiscord({
        webhookId: webhookId || null
      });
      if (result.skipped === 'no_articles') {
        throw new Error('Aucune news publique datée d’aujourd’hui (fuseau Paris)');
      }
      if (result.skipped === 'no_webhook') {
        throw new Error('Aucun webhook Discord news');
      }
      if (!result.sent) {
        throw new Error(webhookId ? 'Échec du récap sur ce webhook' : 'Échec du récap Discord');
      }
      const detail = ` ${result.articles} article${result.articles > 1 ? 's' : ''}${result.failed ? ` (${result.failed} échec)` : ''}`;
      res.redirect(`/admin/discord?ok=webhook-recap&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  }

  app.post('/admin/news/webhooks-test', requireAuth, requireAdmin, (req, res) => {
    handleNewsWebhookTest(req, res, null);
  });

  app.post('/admin/news/webhooks/:id/test', requireAuth, requireAdmin, (req, res) => {
    handleNewsWebhookTest(req, res, req.params.id);
  });

  app.post('/admin/discord/news-webhooks', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      addNewsDiscordWebhook({
        url: req.body.url,
        label: req.body.label,
        channels: parseWebhookChannelsFromBody(req.body)
      });
      res.redirect('/admin/discord?ok=webhook-added');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/news-webhooks/:id', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      updateNewsDiscordWebhook(req.params.id, {
        url: req.body.url,
        label: req.body.label,
        channels: parseWebhookChannelsFromBody(req.body)
      });
      res.redirect('/admin/discord?ok=webhook-updated');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/news-webhooks/:id/delete', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      deleteNewsDiscordWebhook(req.params.id);
      res.redirect('/admin/discord?ok=webhook-deleted');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/news-webhooks-test', requireAuth, requireAdmin, (req, res) => {
    handleNewsWebhookTest(req, res, null);
  });

  app.post('/admin/discord/news-webhooks/:id/test', requireAuth, requireAdmin, (req, res) => {
    handleNewsWebhookTest(req, res, req.params.id);
  });

  app.post('/admin/discord/mamytwink-test', requireAuth, requireAdmin, (req, res) => {
    handleMamytwinkWebhookTest(req, res, null);
  });

  app.post('/admin/discord/news-webhooks/:id/mamytwink-test', requireAuth, requireAdmin, (req, res) => {
    handleMamytwinkWebhookTest(req, res, req.params.id);
  });

  // 2026-11-01 discord-stats : récap news du jour retiré (plus utilisé). Anciennes URL -> 302 no-store vers
  // /admin/discord, rien envoyé ; CSRF global inchangé (POST sans jeton -> 403 avant cette route).
  // handleNewsWebhookRecap / sendDailyNewsRecapToDiscord conservés tels quels (suppression = accord séparé).
  app.post(['/admin/discord/news-webhooks-recap', '/admin/discord/news-webhooks/:id/recap'], requireAuth, requireAdmin, (req, res) => {
    res.set('Cache-Control', 'no-store').redirect(302, '/admin/discord');
  });

  app.post('/admin/discord/webhook-requests/:id/approve', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const adminUser = db.getUserById(req.user.id);
      approveNewsWebhookRequest(req.params.id, { by: adminUser?.username || 'admin' });
      res.redirect('/admin/discord?ok=wh-req-approved');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/webhook-requests/:id/reject', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const adminUser = db.getUserById(req.user.id);
      rejectNewsWebhookRequest(req.params.id, { by: adminUser?.username || 'admin' });
      res.redirect('/admin/discord?ok=wh-req-rejected');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/watchlist-webhook-requests/:id/approve', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const adminUser = db.getUserById(req.user.id);
      approveWatchlistWebhookRequest(req.params.id, { by: adminUser?.username || 'admin' });
      res.redirect('/admin/discord?ok=wl-req-approved');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/watchlist-webhook-requests/:id/reject', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const adminUser = db.getUserById(req.user.id);
      rejectWatchlistWebhookRequest(req.params.id, { by: adminUser?.username || 'admin' });
      res.redirect('/admin/discord?ok=wl-req-rejected');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/admin/discord', requireAuth, requireAdmin, async (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const flash = adminFlash(req.query);
    const guildsHtml = await renderDiscordBotGuildsSection();
    const statsPeriod = typeof req.query.periode === 'string' && Object.hasOwn(DISCORD_STATS_PERIODS, req.query.periode)
      ? req.query.periode
      : '30j';
    const statsHtml = await renderDiscordStatsSection(statsPeriod);
    res.send(adminPageShell(adminUser, 'Discord', `
      ${renderFlash(flash)}
      <h1 class="admin-cc__title">Discord</h1>
      <p class="admin-cc__sub">Bot, demandes webhook (News + Watchlist), flux actifs, et monitoring /discord.</p>
      ${renderAdminSection('discord-bot-guilds', 'Bot guezio · serveurs', guildsHtml, {
        subtitle: 'Invitation + serveurs où le bot slash (/rank, /cutoffs) est installé',
        defaultOpen: true
      })}
      ${renderAdminSection('discord-stats', 'Bot & webhooks · compteurs', statsHtml, {
        subtitle: `Commandes par serveur, envois news / Mamytwink confirmés par webhook — ${DISCORD_STATS_PERIODS[statsPeriod].label}`,
        defaultOpen: true
      })}
      ${renderAdminSection('webhook-requests', 'Demandes webhook', renderPendingWebhookRequestsSection(csrf), {
        subtitle: `${listPendingNewsWebhookRequests().length + listPendingWatchlistWebhookRequests().length} en attente. News, Watchlist, et l’historique des demandes traitées`,
        defaultOpen: true
      })}
      ${renderAdminSection('news-discord-webhooks', 'News · webhooks', renderNewsDiscordWebhooksSection(csrf, { editId: String(req.query.edit || '') }), {
        subtitle: `${listNewsDiscordWebhooks().length} salon(s) — articles /news, Mamytwink`,
        defaultOpen: true
      })}
      ${renderAdminSection('watchlist-discord-webhooks', 'Watchlist · clés timed', renderDiscordWatchlistAdminBody({
        csrf,
        DATA_DIR,
        editWlId: String(req.query.wl || '')
      }), {
        subtitle: 'Ajout webhook d’abord, Blue TEAM en dernier. Filtres : niveau + WCL.',
        defaultOpen: true
      })}
      ${renderAdminSection('discord-guide-monitor', '/discord · visites & clics', renderDiscordGuideMonitorSection(), {
        subtitle: 'Page publique guez.io/discord — page_view + CTA (bot / news / watchlist)',
        defaultOpen: true
      })}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'discord',
      extraScript: BT_GUEZ_QUEUE_SCRIPT
    }));
  });

  // 2026-10-31 bt-guez-queue : file manuelle Blue TEAM pour Guez-Vol'jin.
  const BT_GUEZ_REFUSED = {
    sending: 'Envoi déjà en cours pour cette run (double clic ?). Recharge la page dans quelques secondes.',
    ignored: 'Cette run a été ignorée : elle ne peut plus être envoyée.',
    expired: 'Cette run a plus de 7 jours : expirée, plus envoyable.',
    not_found: 'Run introuvable dans la file de Guez.',
    bad_state: 'État de run inattendu dans la file : rien envoyé.',
    sent: 'Cette run est déjà partie sur Blue TEAM : impossible de l’ignorer.',
    sent_unknown: 'Envoi non confirmé pour cette run : vérifie le salon Blue TEAM, puis « Renvoyer quand même » ou « Ignorer ».'
  };
  // 2026-10-31 bt-guez-queue-fix : messages fixes (jamais e.message dans l'URL/flash : chemins, détails I/O).
  const BT_GUEZ_ERRORS = {
    bad_id: 'Identifiant de run invalide.',
    no_webhook: 'Webhook Blue TEAM absent : rien envoyé.',
    disabled: 'Blue TEAM est désactivé dans les filtres : réactive-le avant d’envoyer.',
    claim_failed: 'Verrou anti-doublon indisponible : rien envoyé, la run reste en file.',
    discord_refused: 'Discord a refusé l’envoi (erreur HTTP ou connexion impossible) : rien posté, la run reste en file.',
    discord_uncertain: 'Discord n’a pas confirmé l’envoi (timeout ou coupure) : peut-être posté, vérifie le salon Blue TEAM. Run marquée « envoi non confirmé ».',
    resend_failed: 'Renvoi non confirmé : peut-être posté, vérifie le salon Blue TEAM. La run reste « envoi non confirmé ».',
    discord_failed: 'Envoi Discord en échec : peut-être posté, vérifie le salon Blue TEAM et la carte de la run.',
    sent_unrecorded: 'Envoyé sur Discord, mais l’état n’a pas pu être enregistré : run marquée « envoi non confirmé ». Ne pas renvoyer.'
  };
  const btGuezErrorText = (e, what) => {
    if (e?.btqCode && BT_GUEZ_ERRORS[e.btqCode]) return BT_GUEZ_ERRORS[e.btqCode];
    if (/rate limit|too many/i.test(String(e?.message || ''))) return 'Trop d’actions admin : réessaie dans quelques minutes.';
    return `${what} impossible (fichier de file ou verrou indisponible) : voir le journal guez-auth.`;
  };
  const btGuezBack = (query) => `/admin/discord?${query}#bt-guez`;

  app.post('/admin/discord/bt-guez/:runId/send', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 20, 15 * 60 * 1000);
      const force = req.body?.force === '1';
      const result = await sendQueuedGuezRunToBlueTeam(db, { dataDir: DATA_DIR, runId: req.params.runId, force });
      if (result.status === 'sent') {
        return res.redirect(btGuezBack(`ok=${result.forced ? 'bt-guez-resent' : 'bt-guez-sent'}&detail=${encodeURIComponent(result.label || '')}`));
      }
      if (result.status === 'already_notified' || result.status === 'sent_before') {
        return res.redirect(btGuezBack('ok=bt-guez-already'));
      }
      res.redirect(btGuezBack(`error=${encodeURIComponent(BT_GUEZ_REFUSED[result.status] || 'Envoi refusé.')}`));
    } catch (e) {
      console.error(`[bt-guez-queue] admin send run=${String(req.params.runId).slice(0, 20)} : ${e?.message}`);
      res.redirect(btGuezBack(`error=${encodeURIComponent(btGuezErrorText(e, 'Envoi'))}`));
    }
  });

  app.post('/admin/discord/bt-guez/:runId/ignore', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const result = await ignoreQueuedGuezRun({ dataDir: DATA_DIR, runId: req.params.runId });
      if (result.status === 'ignored') return res.redirect(btGuezBack('ok=bt-guez-ignored'));
      res.redirect(btGuezBack(`error=${encodeURIComponent(BT_GUEZ_REFUSED[result.status] || 'Action refusée.')}`));
    } catch (e) {
      console.error(`[bt-guez-queue] admin ignore run=${String(req.params.runId).slice(0, 20)} : ${e?.message}`);
      res.redirect(btGuezBack(`error=${encodeURIComponent(btGuezErrorText(e, 'Ignorer'))}`));
    }
  });

  app.post('/admin/discord', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const settings = parseDiscordWatchlistFilterForm(req.body);
      saveDiscordWatchlistFilterSettings(settings);
      res.redirect('/admin/discord?ok=discord-filters');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/reset', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 20, 15 * 60 * 1000);
      resetDiscordWatchlistFilterSettings();
      res.redirect('/admin/discord?ok=discord-reset');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/test', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 12, 15 * 60 * 1000);
      const result = await sendDiscordWatchlistFilterTest(db, { dataDir: DATA_DIR, destId: 'legacy' });
      const who = (result.players || []).join(', ');
      const detail = ` +${result.level || '?'} ${result.dungeon || ''}${who ? ` (${who})` : ''}`.trim();
      res.redirect(`/admin/discord?ok=discord-tested&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/watchlist-webhooks', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      addWatchlistDiscordWebhook(parseWatchlistWebhookForm(req.body));
      res.redirect('/admin/discord?ok=wl-webhook-added');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/watchlist-webhooks/:id', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      updateWatchlistDiscordWebhook(req.params.id, parseWatchlistWebhookForm(req.body));
      res.redirect('/admin/discord?ok=wl-webhook-updated');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/watchlist-webhooks/:id/delete', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      deleteWatchlistDiscordWebhook(req.params.id);
      res.redirect('/admin/discord?ok=wl-webhook-deleted');
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/discord/watchlist-webhooks/:id/test', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 12, 15 * 60 * 1000);
      const result = await sendDiscordWatchlistFilterTest(db, {
        dataDir: DATA_DIR,
        destId: req.params.id
      });
      const who = (result.players || []).join(', ');
      const detail = ` +${result.level || '?'} ${result.dungeon || ''}${who ? ` (${who})` : ''}`.trim();
      res.redirect(`/admin/discord?ok=discord-tested&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/discord?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/admin/users', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const rows = db.getAdminUserRows();
    const stats = db.getAdminStats();
    const flash = adminFlash(req.query);
    const sendTargets = db.listUsersForAdminMessaging({ excludeUserId: req.user.id });
    const sendSection = renderAdminSection(
      'users-send',
      'Send message',
      renderAdminSelectiveSendForm(sendTargets, csrf, {
        formId: 'admin-users-send-form',
        filterId: 'admin-users-send-filter',
        redirect: '/admin/users',
        confirm: false
      }),
      { subtitle: 'Any guez.io account (Battle.net not required)', defaultOpen: false }
    );

    res.send(adminPageShell(adminUser, 'Users', `
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold mb-1">Users</h1>
          <p class="text-zinc-400 text-sm">${stats.users} comptes · +${stats.recentUsers} / 7j · ${stats.sessions} sessions actives</p>
        </div>
      </div>
      ${renderFlash(flash)}
      ${sendSection}
      <div class="mb-4 max-w-md">
        <label class="sr-only" for="admin-users-search">Search users</label>
        <input
          type="search"
          id="admin-users-search"
          class="w-full rounded-md border border-zinc-700 bg-zinc-950 py-2.5 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
          placeholder="Search users… (username, email, id)"
          autocomplete="off"
          spellcheck="false"
        >
        <p class="text-zinc-600 text-xs mt-1.5" id="admin-users-search-hint">${rows.length} user${rows.length === 1 ? '' : 's'}</p>
      </div>
      <div data-admin-users-table>
        ${renderUsersTable(rows, req.user.id)}
      </div>
      ${inlineScript(res.locals.cspNonce || '', adminSelectiveSendScript())}
      ${inlineScript(res.locals.cspNonce || '', `(function () {
        var input = document.getElementById('admin-users-search');
        var hint = document.getElementById('admin-users-search-hint');
        var root = document.querySelector('[data-admin-users-table]');
        if (!input || !root) return;
        function apply() {
          var q = String(input.value || '').trim().toLowerCase();
          var visible = 0;
          root.querySelectorAll('tbody tr').forEach(function (tr) {
            var text = (tr.textContent || '').toLowerCase();
            var show = !q || text.indexOf(q) !== -1;
            tr.hidden = !show;
            if (show) visible += 1;
          });
          if (hint) {
            hint.textContent = q
              ? (visible + ' result' + (visible === 1 ? '' : 's'))
              : (${rows.length} + ' user' + (${rows.length} === 1 ? '' : 's'));
          }
        }
        input.addEventListener('input', apply);
        input.addEventListener('search', apply);
      })();`)}
    `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce, adminToolsActive: 'users' }));
  });

  app.get('/admin/watchlists', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    res.send(adminPageShell(adminUser, 'Watchlist', `
      <h1 class="text-2xl font-bold mb-1">Watchlist</h1>
      <p class="text-zinc-400 text-sm mb-6">Qui a ajouté quel perso dans sa watchlist, et qui est suivi par qui.</p>
      ${renderWatchlistMonitorBody()}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'watchlists',
      extraScript: WATCHLIST_MONITOR_FILTER_SCRIPT
    }));
  });

  app.get('/admin/favoris', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    res.send(adminPageShell(adminUser, 'Favoris', `
      <h1 class="text-2xl font-bold mb-1">Favoris</h1>
      <p class="text-zinc-400 text-sm mb-6">Qui a mis des joueurs en étoile, et par quel canal une alerte peut partir.</p>
      ${renderFavoritesMonitorBody(DATA_DIR)}
    `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce, adminToolsActive: 'favoris' }));
  });

  function requireGuezio(req, res, next) {
    if (!isGuezioUser(req.user)) return res.status(403).send('Forbidden');
    next();
  }

  function renderPreviewAdminBody(csrf, currentPersona) {
    const cards = [
      { id: 'guest', title: 'Invité', desc: 'Pas connecté. Modal welcome, news, classements. Idéal pour l’accueil public.' },
      { id: 'fresh', title: 'Compte tout neuf', desc: 'Onboarding cookie, pas de Battle.net. Email / mot de passe / profil.' },
      { id: 'bnet', title: 'Battle.net fictif', desc: 'Compte lié OnboardDemo#0000, roster fictif (Previewbrew, Previewmw, Previewdh). À vérifier.' },
      { id: 'verified', title: 'Perso vérifié', desc: 'Previewbrew Hyjal déjà vérifié. Suite onboarding (continuer compte).' },
      { id: 'member', title: 'Compte terminé', desc: 'Email fictif + Battle.net + perso vérifié. Vue membre normale.' }
    ];
    const list = cards.map((c) => {
      const on = currentPersona === c.id;
      return `<form method="post" action="/admin/preview/start" class="bg-zinc-900 border ${on ? 'border-amber-600' : 'border-zinc-800'} p-4 flex flex-col gap-2">
        ${csrf}
        <input type="hidden" name="persona" value="${c.id}">
        <p class="font-semibold text-zinc-100">${escapeHtml(c.title)}${on ? ' <span class="text-amber-400 text-xs font-normal">actif</span>' : ''}</p>
        <p class="text-sm text-zinc-400 flex-1">${escapeHtml(c.desc)}</p>
        <button type="submit" class="mt-1 px-3 py-2 text-sm bg-amber-700 hover:bg-amber-600 text-amber-50">${on ? 'Relancer' : 'Voir le site ainsi'}</button>
      </form>`;
    }).join('');
    return `
      <h1 class="text-2xl font-bold mb-1">Preview onboarding</h1>
      <p class="text-zinc-400 text-sm mb-4">Réservé à guezio. Ta session reste la tienne. Un bandeau ambre s’affiche partout sauf ici. Relancer remet le compte fictif <code class="text-zinc-300">onboard-demo</code> à zéro.</p>
      <p class="text-xs text-zinc-500 mb-6">Battle.net est simulé : pas d’appel Blizzard. Tu peux vérifier Previewbrew dans le roster, skip, ou finir l’onboarding, puis Relancer.</p>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">${list}</div>
      <form method="post" action="/admin/preview/stop">${csrf}
        <button type="submit" class="text-sm text-zinc-400 hover:text-zinc-200 underline underline-offset-2">Quitter le preview</button>
      </form>`;
  }

  app.get('/admin/preview', requireAuth, requireAdmin, requireGuezio, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const current = readPreviewPersona(req);
    const flash = adminFlash(req.query);
    res.send(adminPageShell(adminUser, 'Preview', `
      ${renderFlash(flash)}
      ${renderPreviewAdminBody(csrf, current)}
    `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce, adminToolsActive: 'preview' }));
  });

  app.get('/admin/preview/stop', requireAuth, requireAdmin, requireGuezio, (req, res) => {
    clearPreviewPersonaCookie(res, req, sessionCookieOptions(undefined, req));
    clearOnboardingCookie(res, req);
    res.redirect('/admin/preview?ok=preview-stopped');
  });

  app.post('/admin/preview/stop', requireAuth, requireAdmin, requireGuezio, (req, res) => {
    clearPreviewPersonaCookie(res, req, sessionCookieOptions(undefined, req));
    clearOnboardingCookie(res, req);
    res.redirect('/admin/preview?ok=preview-stopped');
  });

  app.post('/admin/preview/start', requireAuth, requireAdmin, requireGuezio, async (req, res) => {
    try {
      const persona = String(req.body?.persona || 'fresh');
      const applied = await applyPreviewPersona(persona);
      setPreviewPersonaCookie(res, req, applied.persona, sessionCookieOptions(8 * 60 * 60 * 1000, req));
      if (personaNeedsOnboardingCookie(applied.persona)) setOnboardingCookie(res, req);
      else clearOnboardingCookie(res, req);
      res.redirect(landingPathForPersona(applied.persona));
    } catch (e) {
      res.redirect(`/admin/preview?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/admin/access', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const flash = adminFlash(req.query);
    res.send(adminPageShell(adminUser, 'Accès', `
      ${renderFlash(flash)}
      ${renderAdminSiteAccessBody({ csrf })}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'access',
      extraCss: ACCESS_ADMIN_CSS,
      extraScript: ACCESS_FILTER_SCRIPT
    }));
  });

  app.get('/admin/web3', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    res.send(adminPageShell(adminUser, 'Web3 · $GUEZ', `
      ${renderAdminWeb3Body()}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'web3',
      extraCss: WEB3_ADMIN_CSS
    }));
  });

  app.post('/admin/access/vip', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      addSpotlightEntry('vip', req.body, { username: req.user.username });
      res.redirect('/admin/access?ok=vip-added');
    } catch (e) {
      res.redirect(`/admin/access?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/access/vip/remove', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      removeSpotlightEntry('vip', req.body.handle, { username: req.user.username });
      res.redirect('/admin/access?ok=vip-removed');
    } catch (e) {
      res.redirect(`/admin/access?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/access/fdp', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      addSpotlightEntry('fdp', req.body, { username: req.user.username });
      res.redirect('/admin/access?ok=fdp-added');
    } catch (e) {
      res.redirect(`/admin/access?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/access/fdp/remove', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      removeSpotlightEntry('fdp', req.body.handle, { username: req.user.username });
      res.redirect('/admin/access?ok=fdp-removed');
    } catch (e) {
      res.redirect(`/admin/access?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/access/reset-spotlights', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 12, 15 * 60 * 1000);
      resetSpotlightsToDefaults({ username: req.user.username });
      res.redirect('/admin/access?ok=access-reset');
    } catch (e) {
      res.redirect(`/admin/access?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/admin/fr-exceptions', requireAuth, requireAdmin, (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const flash = adminFlash(req.query);
    res.send(adminPageShell(adminUser, 'FR exceptions', `
      ${renderFlash(flash)}
      ${renderAdminFrExceptionsBody({ csrf })}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'fr-exceptions',
      extraCss: FR_EXCEPTIONS_ADMIN_CSS
    }));
  });

  app.post('/admin/fr-exceptions', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      const board = String(req.body?.board || '').trim();
      addFrRegionException({
        name: req.body?.name,
        realm: req.body?.realm,
        boards: board ? [board] : [],
        note: req.body?.note
      }, { username: req.user.username });
      res.redirect('/admin/fr-exceptions?ok=fr-exception-added');
    } catch (e) {
      res.redirect(`/admin/fr-exceptions?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/fr-exceptions/remove', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      removeFrRegionException(req.body?.key);
      res.redirect('/admin/fr-exceptions?ok=fr-exception-removed');
    } catch (e) {
      res.redirect(`/admin/fr-exceptions?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/access/features', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const updates = {};
      for (const [key, value] of Object.entries(req.body || {})) {
        if (!key.startsWith('feature_')) continue;
        updates[key.slice('feature_'.length)] = value;
      }
      setFeatureAudiences(updates, { username: req.user.username });
      res.redirect('/admin/access?ok=access-features');
    } catch (e) {
      res.redirect(`/admin/access?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/admin/streamers', requireAuth, requireAdmin, async (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const adminUser = db.getUserById(req.user.id);
    const frStreamers = loadFrStreamerDiscoveryRows();
    const frStreamersLastRun = loadFrStreamerLastRun();
    const frStreamersRecap = loadLowRioDailyRecap(ROOT_DIR);
    const rioTiers = await fetchRioScoreTiers().catch(() => null);
    const liveCount = frStreamers.players.filter((p) => isRecentlySeenLive(p.lastSeenLiveAt)).length;
    const asideCount = frStreamersRecap?.counts?.aside ?? frStreamersRecap?.counts?.lowScore ?? 0;
    const asideThreshold = frStreamersRecap?.threshold ?? FR_STREAMER_LOW_RIO;
    const msg = adminFlash(req.query);

    res.send(adminPageShell(adminUser, 'Streameurs FR', `
      <div class="mt-4 mb-4">
        <h1 class="text-xl font-semibold text-zinc-100 mb-1">Streameurs FR découverts</h1>
        <p class="text-sm text-zinc-500 mb-0">
          Via Raider.io (FR + streaming) · score ≥ ${FR_STREAMER_MIN_SCORE} · cron toutes les 15 min ·
          board de spé si tracké, sinon ALL SPECS other · marquee si live retail.
          Bandeau : override admin, sinon max RIO ; score &lt; ${asideThreshold} → mis de côté ci-dessous
          (sauf handles déjà assignés à la main). Tu peux aussi ajouter un stream à la main : nom, serveur, lien Twitch.
        </p>
        ${msg ? `<div class="mt-3 text-sm ${msg.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'}">${escapeHtml(msg.text)}</div>` : ''}
      </div>
      ${renderAdminSection(
        'fr-streamers-add',
        'Ajouter un stream',
        renderStreamerAddForm(csrf),
        {
          subtitle: 'Nom du joueur, serveur, lien Twitch',
          defaultOpen: true,
          scrollBody: false
        }
      )}
      ${renderAdminSection(
        'fr-streamers-low-rio',
        'Mis de côté · RIO Twitch < ' + asideThreshold,
        renderFrStreamersLowRioSection(frStreamersRecap, rioTiers, csrf),
        {
          subtitle: `${asideCount} détecté(s) live avec score < ${asideThreshold}`,
          defaultOpen: true,
          scrollBody: false
        }
      )}
      ${renderAdminSection(
        'fr-streamers-main',
        'Découverte RIO',
        renderFrStreamersDiscoverySection(frStreamers, frStreamersLastRun, rioTiers),
        {
          subtitle: `${frStreamers.players.length} en store · ${liveCount} vus live récemment`,
          defaultOpen: true,
          scrollBody: false
        }
      )}
    `, {
      csrfInput: csrf,
      csrfToken,
      cspNonce: res.locals.cspNonce,
      adminToolsActive: 'streamers',
      extraCss: STREAMERS_ASSIGN_ADMIN_CSS,
      extraScript: STREAMERS_REALM_SUGGEST_SCRIPT + '\n' + STREAMERS_DISCOVERY_SORT_SCRIPT
    }));
  });

  app.post('/admin/streamers/assign-primary', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const result = await assignStreamerPrimaryCharacter(ROOT_DIR, {
        handle: req.body?.twitch,
        name: req.body?.name,
        realm: req.body?.realm,
        note: req.body?.note || null,
        username: req.user.username
      });
      const detail = `${result.profile.name}-${result.profile.realm} → ${result.override.handle}`
        + (result.asideRemoved ? ` · −${result.asideRemoved} mis de côté` : '');
      res.redirect(`/admin/streamers?ok=streamer-primary-assigned&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/streamers?error=${encodeURIComponent(e.message || 'assign failed')}`);
    }
  });

  app.post('/admin/streamers/remove-primary', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 40, 15 * 60 * 1000);
      const removed = removePrimaryOverride(req.body?.twitch);
      const detail = removed?.handle
        ? `${removed.handle} (${removed.primary?.name || '?'})`
        : '';
      res.redirect(`/admin/streamers?ok=streamer-primary-removed&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/streamers?error=${encodeURIComponent(e.message || 'remove failed')}`);
    }
  });

  app.post('/admin/streamers/dismiss-aside', requireAuth, requireAdmin, (req, res) => {
    try {
      checkRateLimit(req, 'admin-action', 60, 15 * 60 * 1000);
      const result = removeAsideEntry(ROOT_DIR, {
        key: req.body?.asideKey || null,
        twitch: req.body?.twitch || null
      });
      if (!result.removed) {
        res.redirect(`/admin/streamers?error=${encodeURIComponent('Entrée introuvable dans Mis de côté')}`);
        return;
      }
      const sample = result.rows[0];
      const detail = sample
        ? `${sample.name || '?'} · ${sample.twitch || sample.key || ''}`
        : `${result.removed} retiré(s)`;
      res.redirect(`/admin/streamers?ok=streamer-aside-dismissed&detail=${encodeURIComponent(detail)}`);
    } catch (e) {
      res.redirect(`/admin/streamers?error=${encodeURIComponent(e.message || 'dismiss failed')}`);
    }
  });

  app.get('/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    if (!Number.isFinite(userId)) return res.redirect('/admin');

    const adminUser = db.getUserById(req.user.id);
    const user = db.getUserById(userId);
    if (!user) return res.redirect('/admin?error=User%20not%20found');

    const tracked = hasWatchlistGroups(user)
      ? db.getAllTrackedCharacters(userId)
      : db.getTrackedCharacters(userId);
    const bnetLink = db.getBattlenetLinkByUserId(userId);
    const signupInfo = typeof db.getUserSignupInfo === 'function'
      ? db.getUserSignupInfo(userId)
      : { method: 'password', label: 'Username / password', battleTag: null, at: null };
    const verifiedChar = db.getVerifiedCharacterByUserId(userId);
    const watchlistMax = watchlistMaxForUser(user);
    const watchlistLimitInput = user.watchlist_max == null ? '' : String(user.watchlist_max);
    const sessions = db.getSessionsForUser(userId);
    const recentVisits = db.getUserRecentVisits(userId, 25);
    const recentKeys = loadRecentKeysMeta(userId, DATA_DIR);
    const pmVaultUnlocked = isAdminPmVaultUnlocked(req);
    const userMessages = pmVaultUnlocked ? db.getAdminPrivateMessagesForUser(userId, 40) : [];
    const isSelf = userId === req.user.id;
    const msg = adminFlash(req.query);
    const img = avatarUrl(user);
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);

    const trackedRows = tracked.length
      ? tracked.map((t) => `
          <tr class="table-row border-b border-zinc-800">
            <td class="py-2 px-3 font-medium">${escapeHtml(t.name)}</td>
            <td class="py-2 px-3 text-zinc-400">${escapeHtml(t.realm_slug)}</td>
            <td class="py-2 px-3 text-zinc-500 text-sm">${localTimeTag(t.created_at)}</td>
            <td class="py-2 pr-3 text-right">
              <form method="post" action="/admin/users/${userId}/tracked/${t.id}/delete" class="inline" data-confirm="Remove ${escapeHtml(t.name)} from watchlist?">
                ${csrf}
                <button class="text-red-400 hover:text-red-300 text-xs border border-red-400/40 px-2 py-1">Remove</button>
              </form>
            </td>
          </tr>`).join('')
      : `<tr><td colspan="4" class="py-4 text-center text-zinc-500">No tracked characters.</td></tr>`;

    const sessionRows = sessions.length
      ? sessions.map((s) => {
          const active = new Date(s.expires_at).getTime() > Date.now();
          return `<tr class="table-row border-b border-zinc-800">
            <td class="py-2 px-3 font-mono text-xs text-zinc-500">${escapeHtml(s.id.slice(0, 12))}…</td>
            <td class="py-2 px-3 text-sm text-zinc-400">${localTimeTag(s.created_at)}</td>
            <td class="py-2 px-3 text-sm text-zinc-400">${localTimeTag(s.expires_at)}</td>
            <td class="py-2 px-3 text-center">${s.remember ? 'Yes' : 'No'}</td>
            <td class="py-2 pr-3 text-center text-sm ${active ? 'text-emerald-400' : 'text-zinc-600'}">${active ? 'Active' : 'Expired'}</td>
          </tr>`;
        }).join('')
      : `<tr><td colspan="5" class="py-4 text-center text-zinc-500">No sessions.</td></tr>`;

    const avatarBlock = img
      ? `<img src="${img}" alt="" class="w-16 h-16 rounded-full object-cover border border-zinc-700">`
      : `<span class="w-16 h-16 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xl font-bold text-emerald-400">${escapeHtml(user.username.charAt(0).toUpperCase())}</span>`;

    res.send(adminPageShell(adminUser, user.username, `
      <div class="mb-4">
        <a href="/admin/users" class="text-sm text-zinc-400 hover:text-accent">← Back to users</a>
      </div>
      ${renderFlash(msg)}

      <div class="bg-zinc-900 border border-zinc-800 p-6 mb-6">
        <div class="flex flex-wrap items-start gap-5">
          ${avatarBlock}
          <div class="flex-1 min-w-[200px]">
            <h1 class="text-2xl font-bold flex items-center gap-2">
              ${escapeHtml(user.username)}
              ${isSelf ? '<span class="text-sm text-amber-400 font-normal">(your account)</span>' : ''}
            </h1>
            <dl class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div><dt class="text-zinc-500 inline">ID: </dt><dd class="inline text-zinc-300">${user.id}</dd></div>
              <div><dt class="text-zinc-500 inline">Email: </dt><dd class="inline text-zinc-300">${escapeHtml(user.email || '…')}</dd></div>
              <div><dt class="text-zinc-500 inline">Registered: </dt><dd class="inline text-zinc-300">${localTimeTag(user.created_at)}</dd></div>
              <div><dt class="text-zinc-500 inline">Signup: </dt><dd class="inline ${signupInfo.method === 'bnet_sso' ? 'text-sky-300' : 'text-zinc-300'}">${escapeHtml(signupInfo.label)}${signupInfo.battleTag ? ` <span class="text-zinc-500">(${escapeHtml(signupInfo.battleTag)})</span>` : ''}</dd></div>
              <div><dt class="text-zinc-500 inline">Username changed: </dt><dd class="inline text-zinc-300">${localTimeTag(user.username_changed_at)}</dd></div>
              <div><dt class="text-zinc-500 inline">Recent keys file: </dt><dd class="inline text-zinc-300">${recentKeys ? `${recentKeys.count} run(s), updated ${localTimeTag(recentKeys.generatedAt)}` : '…'}</dd></div>
              <div><dt class="text-zinc-500 inline">Profile image: </dt><dd class="inline text-zinc-300">${user.profile_image ? escapeHtml(user.profile_image) : '…'}</dd></div>
              <div><dt class="text-zinc-500 inline">Last seen: </dt><dd class="inline text-zinc-300">${recentVisits[0] ? `${localTimeTag(recentVisits[0].visited_at)}, ${renderAdminVisitPageLink(recentVisits[0])}` : '…'}</dd></div>
              <div><dt class="text-zinc-500 inline">Watchlist limit: </dt><dd class="inline text-zinc-300">${escapeHtml(watchlistMaxDescription(user))}. ${tracked.length} / ${watchlistMaxLabel(watchlistMax)} used</dd></div>
              <div><dt class="text-zinc-500 inline">Battle.net: </dt><dd class="inline text-zinc-300">${bnetLink ? escapeHtml(bnetLink.battle_tag || 'Linked') : 'Not linked'}${bnetLink && signupInfo.method === 'password' ? ' <span class="text-zinc-500">(linked after signup)</span>' : ''}</dd></div>
              <div><dt class="text-zinc-500 inline">Verified char: </dt><dd class="inline text-zinc-300">${verifiedChar
                ? `<a href="${escapeHtml(playerPagePath(verifiedChar.name, verifiedChar.realm_slug))}" class="text-emerald-400 hover:underline">${escapeHtml(verifiedChar.name)} · ${escapeHtml(verifiedChar.realm_slug)}</a> (${escapeHtml(boardLabel(verifiedChar.board_id))})`
                : ' · '}</dd></div>
            </dl>
          </div>
        </div>
      </div>

      ${renderAdminSection('user-visits', 'Recent page visits', recentVisits.length ? `
        <div class="overflow-x-auto max-h-72 overflow-y-auto">
          <table class="w-full text-sm">
            <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800 sticky top-0 bg-zinc-900">
              <tr>
                <th class="text-left py-2 px-3">When</th>
                <th class="text-left py-2 px-3">Page</th>
                <th class="text-left py-2 px-3">Path</th>
              </tr>
            </thead>
            <tbody>
              ${recentVisits.map((visit) => `
                <tr class="table-row border-b border-zinc-800">
                  <td class="py-2 px-3 text-zinc-400 whitespace-nowrap">${localTimeTag(visit.visited_at)}</td>
                  <td class="py-2 px-3">${renderAdminVisitPageLink(visit, { className: 'text-emerald-400 hover:underline' })}</td>
                  <td class="py-2 px-3 text-zinc-500 font-mono text-xs">${adminVisitPageHref(visit.path)
                    ? `<a href="${escapeHtml(visit.path)}" class="hover:text-accent hover:underline">${escapeHtml(visit.path)}</a>`
                    : escapeHtml(visit.path || '')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>` : `<p class="text-sm text-zinc-500">No visits recorded yet (tracking starts after the next authenticated page view).</p>`, {
        subtitle: `${recentVisits.length} recent visit${recentVisits.length === 1 ? '' : 's'}`
      })}

      ${renderAdminSection('user-messages', pmVaultUnlocked ? `Availability messages (${userMessages.length})` : 'Availability messages', pmVaultUnlocked
        ? renderAdminMessagesTable(userMessages)
        : `<p class="text-zinc-500 text-sm">Private messages are locked. <a href="/admin/messages" class="text-emerald-400 hover:underline">Unlock on Admin → Messages</a> with your personal code first.</p>`, {
        actions: '<a href="/admin/messages" class="text-sm text-emerald-400 hover:underline">All chats →</a>'
      })}

      <div class="grid lg:grid-cols-2 gap-6 mb-6">
        ${renderAdminSection('user-watchlist', `Watchlist (${tracked.length} / ${watchlistMaxLabel(watchlistMax)})`, `
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800">
                <tr>
                  <th class="text-left py-2 px-3">Character</th>
                  <th class="text-left py-2 px-3">Realm</th>
                  <th class="text-left py-2 px-3">Added</th>
                  <th class="text-right py-2 px-3"></th>
                </tr>
              </thead>
              <tbody>${trackedRows}</tbody>
            </table>
          </div>
        `, { className: 'flat' })}

        ${renderAdminSection('user-sessions', `Sessions (${sessions.length})`, `
          <div class="overflow-x-auto max-h-64 overflow-y-auto">
            <table class="w-full text-sm">
              <thead class="text-zinc-500 text-xs uppercase border-b border-zinc-800 sticky top-0 bg-zinc-900">
                <tr>
                  <th class="text-left py-2 px-3">Session</th>
                  <th class="text-left py-2 px-3">Created</th>
                  <th class="text-left py-2 px-3">Expires</th>
                  <th class="text-center py-2 px-3">Remember</th>
                  <th class="text-center py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody>${sessionRows}</tbody>
            </table>
          </div>
        `, { className: 'flat' })}
      </div>

      ${renderAdminSection('user-actions', 'Admin actions', `<div class="grid md:grid-cols-2 gap-6">
          <form method="post" action="/admin/users/${userId}/logout-all" class="space-y-2" data-confirm="Revoke all sessions for ${escapeHtml(user.username)}?">
            ${csrf}
            <p class="text-sm text-zinc-400">Force logout. Revoke every active session.</p>
            <button type="submit" class="px-4 py-2 text-sm border border-zinc-700 hover:border-amber-500 text-zinc-300 hover:text-amber-400">Revoke all sessions</button>
          </form>

          <form method="post" action="/admin/users/${userId}/reset-cooldown" class="space-y-2">
            ${csrf}
            <p class="text-sm text-zinc-400">Allow username change before the 7-day cooldown ends.</p>
            <button type="submit" class="px-4 py-2 text-sm border border-zinc-700 hover:border-accent text-zinc-300 hover:text-accent">Reset username cooldown</button>
          </form>

          <form method="post" action="/admin/users/${userId}/watchlist-limit" class="space-y-2">
            ${csrf}
            <p class="text-sm text-zinc-400">Watchlist character limit (default ${WATCHLIST_MAX_DEFAULT}). Use 0 for unlimited.</p>
            <div class="flex flex-wrap items-center gap-2">
              <input type="number" name="watchlistMax" min="0" max="${WATCHLIST_MAX_ADMIN_CEILING}" value="${escapeHtml(watchlistLimitInput)}" placeholder="Default (${WATCHLIST_MAX_DEFAULT})" class="w-28 bg-black border border-zinc-700 p-2 text-sm focus:outline-none focus:border-accent">
              <button type="submit" class="px-4 py-2 text-sm border border-zinc-700 hover:border-accent text-zinc-300 hover:text-accent">Save limit</button>
              <button type="submit" name="reset" value="1" class="px-4 py-2 text-sm border border-zinc-700 hover:border-zinc-600 text-zinc-500 hover:text-zinc-300">Reset to default</button>
            </div>
          </form>

          ${user.profile_image ? `
          <form method="post" action="/admin/users/${userId}/avatar/delete" class="space-y-2" data-confirm="Remove profile picture?">
            ${csrf}
            <p class="text-sm text-zinc-400">Delete avatar file and clear DB reference.</p>
            <button type="submit" class="px-4 py-2 text-sm border border-zinc-700 hover:border-red-500 text-zinc-300 hover:text-red-400">Remove profile picture</button>
          </form>` : ''}

          <form method="post" action="/admin/users/${userId}/password" class="space-y-2">
            ${csrf}
            <p class="text-sm text-zinc-400">Set a new password (min. 8 chars). Revokes all sessions.</p>
            <input type="password" name="newPassword" placeholder="New password" class="w-full bg-black border border-zinc-700 p-2 text-sm focus:outline-none focus:border-accent" required minlength="8">
            <button type="submit" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950">Set password</button>
          </form>

          ${!isSelf ? `
          <form method="post" action="/admin/users/${userId}/delete" class="space-y-2 md:col-span-2 border-t border-zinc-800 pt-4" data-confirm="Permanently delete ${escapeHtml(user.username)}? This cannot be undone.">
            ${csrf}
            <p class="text-sm text-red-400/80">Delete account. Removes user, watchlist, sessions, avatar and recent-keys cache.</p>
            <button type="submit" class="px-4 py-2 text-sm border border-red-800 text-red-400 hover:bg-red-950/50">Delete user</button>
          </form>` : `<p class="text-sm text-zinc-500 md:col-span-2 border-t border-zinc-800 pt-4">You cannot delete your own admin account from here.</p>`}
        </div>`)}
    `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce }));
  });

  app.post('/admin/users/:id/logout-all', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      if (!db.getUserById(userId)) throw new Error('User not found');
      db.deleteAllSessionsForUser(userId);
      res.redirect(`/admin/users/${userId}?ok=logout`);
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/users/:id/reset-cooldown', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    try {
      if (!db.getUserById(userId)) throw new Error('User not found');
      db.resetUsernameChangedAt(userId);
      res.redirect(`/admin/users/${userId}?ok=cooldown`);
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/users/:id/avatar/delete', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    try {
      const user = db.getUserById(userId);
      if (!user) throw new Error('User not found');
      if (user.profile_image) {
        const avatarPath = path.join(avatarsDir, user.profile_image);
        if (fs.existsSync(avatarPath)) fs.unlinkSync(avatarPath);
      }
      db.clearProfileImage(userId);
      res.redirect(`/admin/users/${userId}?ok=avatar`);
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/users/:id/password', requireAuth, requireAdmin, async (req, res) => {
    const userId = parseInt(req.params.id, 10);
    try {
      checkRateLimit(req, 'admin-action', 30, 15 * 60 * 1000);
      const target = db.getUserById(userId);
      await auth.adminSetPassword(userId, req.body.newPassword);
      auditAuth('admin.password.reset', req, {
        adminId: req.user.id,
        userId,
        username: target?.username
      });
      res.redirect(`/admin/users/${userId}?ok=password`);
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/users/:id/watchlist-limit', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    try {
      if (!db.getUserById(userId)) throw new Error('User not found');
      const watchlistMax = parseAdminWatchlistMaxInput(req.body.watchlistMax, req.body.reset);
      db.updateWatchlistMax(userId, watchlistMax);
      res.redirect(`/admin/users/${userId}?ok=watchlist-limit`);
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/admin/users/:id/tracked/:trackedId/delete', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    const trackedId = parseInt(req.params.trackedId, 10);
    try {
      db.adminDeleteTrackedCharacter(trackedId, userId);
      res.redirect(`/admin/users/${userId}?ok=tracked`);
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/admin/messages', requireAuth, requireAdmin, (req, res) => {
    const adminUser = db.getUserById(req.user.id);
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const flash = adminFlash(req.query);
    const hasPin = db.userHasPmArchiveCode(req.user.id);
    const unlocked = isAdminPmVaultUnlocked(req);
    const sendTargets = db.listUsersForAdminMessaging({ excludeUserId: req.user.id });

    const sendSection = renderAdminSection(
      'messages-send',
      'Send to selected users',
      renderAdminSelectiveSendForm(sendTargets, csrf, {
        formId: 'admin-pm-send-selected-form',
        filterId: 'admin-send-user-filter',
        redirect: '/admin/messages'
      }),
      { subtitle: 'Any guez.io account (Battle.net not required)', defaultOpen: true }
    );
    const sendScript = inlineScript(res.locals.cspNonce || '', adminSelectiveSendScript());

    if (!unlocked) {
      const lockError = req.query.unlock_error ? String(req.query.unlock_error) : '';
      return res.send(adminPageShell(adminUser, 'Messages', `
        <h1 class="text-2xl font-bold mb-6">Admin Messages Overview</h1>
        ${renderFlash(flash)}
        <div class="mb-6">
          ${renderAdminPmVaultLock(csrf, { hasPin, errorText: lockError })}
        </div>
        ${sendSection}
        ${sendScript}
      `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce, adminToolsActive: 'messages' }));
    }

    // Unlocked: load private data only after PIN verify (never embed when locked).
    const stats = db.getAdminPrivateMessageStats();
    const threads = db.getAdminPrivateMessageThreads();
    const messages = db.getAdminPrivateMessageRows(200);

    res.send(adminPageShell(adminUser, 'Messages', `
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold mb-2">Admin Messages Overview</h1>
          <p class="text-zinc-400 text-sm">${stats.total} messages · ${stats.threads} conversations · ${stats.unread} unread</p>
        </div>
        <form method="post" action="/admin/messages/lock" class="shrink-0">
          ${csrf}
          <button type="submit" class="rounded-md border border-zinc-700 hover:border-amber-500/60 text-zinc-300 hover:text-amber-300 text-sm px-3 py-2">Lock</button>
        </form>
      </div>
      ${renderFlash(flash)}

      <div class="mb-5">
        <label class="sr-only" for="admin-pm-search">Search conversations</label>
        <div class="relative max-w-xl">
          <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500 text-sm" aria-hidden="true">⌕</span>
          <input
            type="search"
            id="admin-pm-search"
            class="w-full rounded-md border border-zinc-700 bg-zinc-950 py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
            placeholder="Search conversations… (username, character)"
            autocomplete="off"
            spellcheck="false"
          >
        </div>
        <p class="text-zinc-600 text-xs mt-1.5" id="admin-pm-search-hint">Filter private conversations and messages like the Messages inbox.</p>
      </div>

      ${sendSection}
      ${sendScript}

      ${renderAdminSection('messages-threads', 'Conversations', `<div data-admin-pm-filter-root data-admin-pm-filter-kind="threads">${renderAdminThreadsTable(threads)}</div>`, {
        subtitle: `${stats.threads} active conversation${stats.threads === 1 ? '' : 's'}`
      })}
      ${renderAdminSection('messages-all', 'All messages', `<div data-admin-pm-filter-root data-admin-pm-filter-kind="messages">${renderAdminMessagesTable(messages)}</div>`, {
        subtitle: `${stats.total} message${stats.total === 1 ? '' : 's'} total`
      })}
      ${inlineScript(res.locals.cspNonce || '', `(function () {
        var input = document.getElementById('admin-pm-search');
        var hint = document.getElementById('admin-pm-search-hint');
        if (!input) return;
        function apply() {
          var q = String(input.value || '').trim().toLowerCase();
          var roots = document.querySelectorAll('[data-admin-pm-filter-root]');
          var visible = 0;
          roots.forEach(function (root) {
            root.querySelectorAll('tbody tr').forEach(function (tr) {
              var text = (tr.textContent || '').toLowerCase();
              var show = !q || text.indexOf(q) !== -1;
              tr.hidden = !show;
              if (show) visible += 1;
            });
          });
          if (hint) {
            hint.textContent = q
              ? (visible + ' result' + (visible === 1 ? '' : 's') + ' for \"' + input.value.trim().replace(/\"/g, '') + '\"')
              : 'Filter private conversations and messages like the Messages inbox.';
          }
        }
        input.addEventListener('input', apply);
        input.addEventListener('search', apply);
      })();`)}
    `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce, adminToolsActive: 'messages' }));
  });

  app.post('/admin/messages/unlock', requireAuth, requireAdmin, async (req, res) => {
    try {
      checkRateLimit(req, 'admin-pm-vault-unlock', 40, 15 * 60 * 1000);
      if (!db.userHasPmArchiveCode(req.user.id)) {
        return res.redirect('/admin/messages?unlock_error=' + encodeURIComponent('No personal code set yet. Create one by archiving a conversation in Messages.'));
      }
      const pin = String(req.body?.pin ?? req.body?.code ?? '').trim();
      if (!pin || pin.length < 4) {
        return res.redirect('/admin/messages?unlock_error=' + encodeURIComponent('Code required.'));
      }
      const hash = db.getPmArchiveCodeHash(req.user.id);
      const ok = hash ? await bcrypt.compare(pin, hash) : false;
      if (!ok) {
        return res.redirect('/admin/messages?unlock_error=' + encodeURIComponent('Incorrect code.'));
      }
      if (!markAdminPmVaultUnlocked(req)) {
        return res.redirect('/admin/messages?unlock_error=' + encodeURIComponent('Session missing. Sign in again.'));
      }
      return res.redirect('/admin/messages?ok=' + encodeURIComponent('Private messages unlocked for this session.'));
    } catch (e) {
      return res.redirect('/admin/messages?unlock_error=' + encodeURIComponent(e.message || 'Unlock failed'));
    }
  });

  app.post('/admin/messages/lock', requireAuth, requireAdmin, (req, res) => {
    clearAdminPmVaultUnlocked(req);
    return res.redirect('/admin/messages?ok=' + encodeURIComponent('Private messages locked.'));
  });

  app.post('/admin/messages/send-selected', requireAuth, requireAdmin, (req, res) => {
    const redirectRaw = String(req.body?.redirect || '').trim();
    const back = redirectRaw === '/admin/users' ? '/admin/users' : '/admin/messages';
    try {
      checkRateLimit(req, 'admin-pm-send-selected', 20, 15 * 60 * 1000);
      const body = String(req.body?.body || req.body?.message || '').trim();
      if (!body) {
        return res.redirect(back + '?error=' + encodeURIComponent('Message required.'));
      }
      if (body.length > 500) {
        return res.redirect(back + '?error=' + encodeURIComponent('Message too long (max 500).'));
      }
      if (!db.getVerifiedCharacterByUserId(req.user.id)) {
        return res.redirect(back + '?error=' + encodeURIComponent('Your account needs a verified character to send messages.'));
      }

      const rawIds = req.body?.userIds;
      const idList = Array.isArray(rawIds)
        ? rawIds
        : (rawIds != null && rawIds !== '' ? [rawIds] : []);
      const selectedIds = [...new Set(
        idList
          .map((v) => parseInt(String(v), 10))
          .filter((id) => Number.isFinite(id) && id >= 1 && id !== req.user.id)
      )];
      if (!selectedIds.length) {
        return res.redirect(back + '?error=' + encodeURIComponent('Select at least one user.'));
      }
      if (selectedIds.length > 100) {
        return res.redirect(back + '?error=' + encodeURIComponent('Too many recipients (max 100).'));
      }

      // Any platform account may be a recipient (verified Battle.net not required).
      const allowed = new Set(
        db.listUsersForAdminMessaging({ excludeUserId: req.user.id }).map((u) => Number(u.id))
      );

      let sent = 0;
      let skipped = 0;
      const senderVerified = db.getVerifiedCharacterByUserId(req.user.id);
      const sender = db.getUserById(req.user.id);
      const senderLabel = senderVerified?.name || sender?.username || 'guez.io';

      for (const targetId of selectedIds) {
        try {
          if (!allowed.has(targetId) || !db.getUserById(targetId)) {
            skipped += 1;
            continue;
          }
          if (db.areUsersBlocked(req.user.id, targetId)) {
            skipped += 1;
            continue;
          }
          db.insertPrivateMessage(req.user.id, targetId, body, null);
          sent += 1;
          try {
            const { notifyUserOfPrivateMessage } = require('../lib/push-notifications');
            void notifyUserOfPrivateMessage(db, targetId, {
              senderId: req.user.id,
              senderLabel,
              body,
              stealth: false,
              hasMedia: false
            }).catch(() => {});
          } catch (_) { /* ignore push errors */ }
        } catch (_) {
          skipped += 1;
        }
      }
      return res.redirect(`${back}?ok=${encodeURIComponent(`Message sent to ${sent} user${sent === 1 ? '' : 's'}${skipped ? ` (${skipped} skipped)` : ''}.`)}`);
    } catch (e) {
      return res.redirect(`${back}?error=${encodeURIComponent(e.message || 'Send failed')}`);
    }
  });

  app.get('/admin/messages/thread/:userA/:userB', requireAuth, requireAdmin, (req, res) => {
    if (!isAdminPmVaultUnlocked(req)) {
      return res.redirect('/admin/messages?unlock_error=' + encodeURIComponent('Unlock private messages first.'));
    }

    const userA = parseInt(req.params.userA, 10);
    const userB = parseInt(req.params.userB, 10);
    if (!Number.isFinite(userA) || !Number.isFinite(userB) || userA === userB) {
      return res.redirect('/admin/messages');
    }

    const a = Math.min(userA, userB);
    const b = Math.max(userA, userB);
    const adminUser = db.getUserById(req.user.id);
    const userLeft = db.getUserById(a);
    const userRight = db.getUserById(b);
    if (!userLeft || !userRight) return res.redirect('/admin/messages?error=User%20not%20found');

    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const verifiedLeft = db.getVerifiedCharacterByUserId(a);
    const verifiedRight = db.getVerifiedCharacterByUserId(b);
    // Full history for admin: ignores per-user clear and archive filters (no message cap).
    const messages = db.getAdminPrivateThread(a, b);
    const prefs = db.getAdminConversationPrefs(a, b);
    const titleLeft = renderAdminMessageUserLabel(userLeft.username, verifiedLeft?.name, verifiedLeft?.class_id);
    const titleRight = renderAdminMessageUserLabel(userRight.username, verifiedRight?.name, verifiedRight?.class_id);
    const participants = {
      [a]: { username: userLeft.username, character: verifiedLeft?.name, classId: verifiedLeft?.class_id },
      [b]: { username: userRight.username, character: verifiedRight?.name, classId: verifiedRight?.class_id }
    };
    const mediaCount = messages.filter((m) => m.media_filename).length;
    const prefNotes = [];
    if (prefs[a]?.is_archived) prefNotes.push(`${userLeft.username}: archived`);
    if (prefs[b]?.is_archived) prefNotes.push(`${userRight.username}: archived`);
    if (prefs[a]?.cleared_before_id) prefNotes.push(`${userLeft.username}: cleared up to #${prefs[a].cleared_before_id}`);
    if (prefs[b]?.cleared_before_id) prefNotes.push(`${userRight.username}: cleared up to #${prefs[b].cleared_before_id}`);
    const prefLine = prefNotes.length
      ? `<p class="text-violet-300/90 text-sm mb-4">User-side state: ${escapeHtml(prefNotes.join(' · '))}</p>`
      : '';

    res.send(adminPageShell(adminUser, 'Thread', `
      <div class="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <a href="/admin/messages" class="text-zinc-400 hover:text-accent">← All chats</a>
        <span class="text-zinc-600">·</span>
        <a href="/admin/users/${a}" class="text-zinc-400 hover:text-accent">${titleLeft}</a>
        <span class="text-zinc-600">↔</span>
        <a href="/admin/users/${b}" class="text-zinc-400 hover:text-accent">${titleRight}</a>
      </div>
      <h1 class="text-2xl font-bold mb-2">${titleLeft} <span class="text-zinc-600">↔</span> ${titleRight}</h1>
      <p class="text-zinc-400 text-sm mb-2">${messages.length} message${messages.length === 1 ? '' : 's'} in this conversation · ${mediaCount} media · full admin history (cleared messages included)</p>
      ${prefLine}
      <section class="bg-zinc-900 border border-zinc-800 p-5">
        ${renderAdminThreadMessages(messages, a, b, participants)}
      </section>
    `, { csrfInput: csrf, csrfToken, cspNonce: res.locals.cspNonce }));
  });

  app.get('/admin/messages/media/:messageId', requireAuth, requireAdmin, (req, res) => {
    if (!isAdminPmVaultUnlocked(req)) {
      return res.status(403).send('Unlock private messages first');
    }
    const messageId = parseInt(req.params.messageId, 10);
    if (!Number.isInteger(messageId) || messageId < 1) {
      return res.status(400).send('Invalid media');
    }
    const row = db.getPrivateMessageById(messageId);
    if (!row || !row.media_filename) {
      return res.status(404).send('Media not found');
    }
    const { resolvePmMediaPath } = require('../lib/pm-media');
    const filePath = resolvePmMediaPath(DATA_DIR, row.media_filename);
    if (!filePath) return res.status(404).send('Media not found');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Type', row.media_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(filePath);
  });

  app.post('/admin/users/:id/delete', requireAuth, requireAdmin, (req, res) => {
    const userId = parseInt(req.params.id, 10);
    try {
      checkRateLimit(req, 'admin-delete', 10, 15 * 60 * 1000);
      if (userId === req.user.id) throw new Error('Cannot delete your own account from admin');
      const user = db.getUserById(userId);
      if (!user) throw new Error('User not found');
      cleanupUserArtifacts(userId, user, { DATA_DIR, avatarsDir });
      db.deleteUser(userId);
      res.redirect('/admin?ok=delete');
    } catch (e) {
      res.redirect(`/admin/users/${userId}?error=${encodeURIComponent(e.message)}`);
    }
  });
}

module.exports = { registerAdminRoutes, isAdmin, adminPageShell };
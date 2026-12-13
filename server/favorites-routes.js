const fs = require('fs');
const path = require('path');
const { lookupFavoritePlayers, playerKey, normalizeRealmSlug } = require('../lib/leaderboard-lookup');
const { buildSnapshot, computeActivitySummary } = require('../lib/activity-summary');
const { buildWatchlistHintNotification } = require('../lib/watchlist-hint-notification');
const { buildPlayerLogPanelNotification } = require('../lib/player-log-panel-notification');
const { buildPlayerLayoutDefStanceNotification } = require('../lib/player-layout-defstance-notification');
const { buildNewsPageNotification } = require('../lib/news-page-notification');
const { buildLinksPageNotification } = require('../lib/links-page-notification');
const { buildSiteRedesignNotification } = require('../lib/site-redesign-notification');
const { buildDiscordTabNotification } = require('../lib/discord-tab-notification');
const { readWatchlistHintCookie, clearWatchlistHintCookie } = require('./session-cookie');

const { buildRecoveryEmailNotification } = require('../lib/recovery-email-notification');
const { buildNewUserRegistrationNotifications } = require('../lib/new-user-registration-notification');
const { buildDiscordWebhookRequestNotifications } = require('../lib/discord-webhook-request-notification');
const { buildLfgListingNotifications } = require('../lib/lfg-listing-notification');
const { buildSecretPrivateMessageNotifications } = require('../lib/private-message-notifications');
const { buildLlmBudgetNotifications } = require('../lib/llm-usage-alert');
const { buildNewsPipelineNotifications } = require('../lib/news-pipeline-alert');
const { buildSiteUptimeNotifications } = require('../lib/site-uptime-alert');
const { buildNewsUpdateNotifications } = require('../lib/news-update-notification');
const { buildLfgSeasonResetNotification } = require('../lib/lfg-season-reset-notification');
const { watchlistRunsForDisplay } = require('../lib/recent-keys');
const boardsMod = require('../config/boards');
const { ACTIVE_SEASON_ID } = require('../config/seasons');

const FAVORITES_MAX = 20;

function collectFavoriteBoardIds() {
  const ids = [];
  const add = (list) => {
    if (!Array.isArray(list)) return;
    for (const board of list) {
      if (board?.id) ids.push(board.id);
    }
  };
  if (typeof boardsMod.getBoardsForSeason === 'function') {
    add(boardsMod.getBoardsForSeason(ACTIVE_SEASON_ID));
  }
  add(boardsMod.BOARDS_S1);
  add(boardsMod.BOARDS_S2);
  if (Array.isArray(boardsMod)) add(boardsMod);
  return ids;
}

/** Spec boards (S1 + S2) + ALL SPECS pseudo-boards (other / merged fallback). */
const VALID_BOARDS = new Set([
  ...collectFavoriteBoardIds(),
  'all-specs-other',
  'all-specs'
]);

function seedDismissExistingWatchlistKeys(db, rootDir, dataDir, userId) {
  const payload = loadUserRecentKeys(dataDir, userId);
  const ids = (payload?.runs || [])
    .map((item) => item?.run?.keystone_run_id)
    .filter(Boolean)
    .map((id) => `wl:${id}`);
  if (ids.length) db.dismissNotifications(userId, ids);
  const favoritesWithData = lookupFavoritePlayers(rootDir, db.getFavoritePlayers(userId));
  const watchlistRuns = watchlistRunsForDisplay(payload)?.runs || [];
  db.saveActivitySnapshot(userId, buildSnapshot(favoritesWithData, watchlistRuns));
}

function loadUserRecentKeys(dataDir, userId) {
  try {
    const file = path.join(dataDir, `user_${userId}_recent_keys.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function registerFavoritesRoutes(app, { db, ROOT, DATA_DIR, requireAuth, issueCsrfToken }) {
  app.get('/api/favorites', requireAuth, (req, res) => {
    const favorites = lookupFavoritePlayers(ROOT, db.getFavoritePlayers(req.user.id));
    res.json({
      favorites: favorites.map((f) => ({
        id: f.id,
        name: f.name,
        realm_slug: f.realm_slug,
        board_id: f.board_id,
        board_label: f.board?.label || f.board_id,
        created_at: f.created_at,
        player: f.player
          ? {
            rank: f.player.rank,
            score: f.player.score,
            delta: f.player.delta,
            change: f.player.change || f.player.frChange || 0,
            euRank: f.player.euRank || f.player.regionRank,
            realm: f.player.realm,
            profile_url: f.player.profile_url
          }
          : null
      })),
      max: FAVORITES_MAX,
      count: favorites.length
    });
  });

  app.post('/api/favorites/toggle', requireAuth, (req, res) => {
    const name = String(req.body.name || '').trim();
    const realmSlug = normalizeRealmSlug(req.body.realm || req.body.realm_slug);
    const boardId = String(req.body.boardId || req.body.board_id || '').trim();

    if (!name || !realmSlug || !boardId || !VALID_BOARDS.has(boardId)) {
      return res.status(400).json({ error: 'Invalid favorite payload.' });
    }

    const userId = req.user.id;
    const existing = db.getFavoritePlayer(userId, name, realmSlug, boardId);

    if (existing) {
      db.removeFavoriteByKey(userId, name, realmSlug, boardId);
      return res.json({ favorited: false, id: null });
    }

    const count = db.countFavoritePlayers(userId);
    if (count >= FAVORITES_MAX) {
      return res.status(400).json({ error: `Favorite limit reached (${FAVORITES_MAX} max). Remove one first.` });
    }

    db.addFavoritePlayer(userId, name, realmSlug, boardId);
    const fav = db.getFavoritePlayer(userId, name, realmSlug, boardId);
    res.json({ favorited: true, id: fav?.id || null });
  });

  app.get('/api/favorite-keys', requireAuth, (req, res) => {
    const favorites = db.getFavoritePlayers(req.user.id);
    const keys = new Set(
      favorites.map((f) => `${playerKey(f.name, f.realm_slug)}|${f.board_id}`)
    );
    res.json({ keys: [...keys] });
  });

  app.get('/api/activity-summary', requireAuth, (req, res) => {
    const persist = req.query.persist !== '0';
    const hadWatchlistHint = readWatchlistHintCookie(req);
    const summary = buildActivitySummary(db, ROOT, DATA_DIR, req.user.id, { persist, req });
    if (hadWatchlistHint) clearWatchlistHintCookie(res, req);
    res.json(summary);
  });

  app.post('/api/activity-notifications/dismiss', requireAuth, (req, res) => {
    let ids = req.body?.ids;
    if (typeof ids === 'string') {
      try {
        ids = JSON.parse(ids);
      } catch {
        ids = [];
      }
    }
    if (!Array.isArray(ids)) ids = [];
    const clean = [...new Set(ids.map(String).filter(Boolean))].slice(0, 64);
    if (clean.length) db.dismissNotifications(req.user.id, clean);
    res.json({ ok: true, dismissedIds: db.getDismissedNotificationIds(req.user.id) });
  });

  /** Toggle opt-in for new translated /news (bell + browser push if enabled). */
  app.post('/api/notification-prefs/news', requireAuth, (req, res) => {
    const raw = req.body?.enabled ?? req.body?.notify_news;
    const enabled = raw === true || raw === 1 || raw === '1' || raw === 'true' || raw === 'on';
    const userId = req.user.id;
    const wasOn = db.userWantsNewsNotifications(userId);
    if (enabled && !wasOn) {
      try {
        const { seedDismissExistingNews } = require('../lib/news-update-notification');
        seedDismissExistingNews(db, userId);
      } catch (err) {
        console.warn('[news-notify] seed on enable failed:', err.message);
      }
    }
    db.updateNotifyNews(userId, enabled);
    res.json({ ok: true, notifyNews: enabled });
  });

  /** Toggle opt-in for new watchlist timed keys (bell + browser push if enabled). */
  app.post('/api/notification-prefs/watchlist', requireAuth, (req, res) => {
    const raw = req.body?.enabled ?? req.body?.notify_watchlist;
    const enabled = raw === true || raw === 1 || raw === '1' || raw === 'true' || raw === 'on';
    const userId = req.user.id;
    const wasOn = db.userWantsWatchlistNotifications(userId);
    if (enabled && !wasOn) {
      try {
        seedDismissExistingWatchlistKeys(db, ROOT, DATA_DIR, userId);
      } catch (err) {
        console.warn('[watchlist-notify] seed on enable failed:', err.message);
      }
    }
    db.updateNotifyWatchlist(userId, enabled);
    res.json({ ok: true, notifyWatchlist: enabled });
  });

  app.get('/api/notification-prefs', requireAuth, (req, res) => {
    res.json({
      ok: true,
      notifyNews: db.userWantsNewsNotifications(req.user.id),
      notifyWatchlist: db.userWantsWatchlistNotifications(req.user.id)
    });
  });
}

function buildActivitySummary(db, rootDir, dataDir, userId, { persist = true, req = null } = {}) {
  const previousSnapshot = db.getActivitySnapshot(userId);
  const favoritesWithData = lookupFavoritePlayers(rootDir, db.getFavoritePlayers(userId));
  const watchlistRuns = watchlistRunsForDisplay(loadUserRecentKeys(dataDir, userId))?.runs || [];
  const summary = computeActivitySummary(previousSnapshot, favoritesWithData, watchlistRuns);
  const dismissedIds = new Set(db.getDismissedNotificationIds(userId));
  const viewer = db.getUserById(userId);
  const systemNotifications = [
    buildRecoveryEmailNotification(db, userId),
    buildNewsPageNotification(),
    buildLinksPageNotification(),
    buildSiteRedesignNotification(),
    buildDiscordTabNotification(),
    buildPlayerLogPanelNotification(),
    buildPlayerLayoutDefStanceNotification(),
    buildLfgSeasonResetNotification(userId),
    req && readWatchlistHintCookie(req) ? buildWatchlistHintNotification() : null,
    ...buildNewUserRegistrationNotifications(db, viewer),
    ...buildDiscordWebhookRequestNotifications(viewer),
    ...buildLfgListingNotifications(db, dataDir, viewer),
    // Secret (archived) PM alerts — discreet site-themed entries as a bell fallback.
    ...buildSecretPrivateMessageNotifications(db, userId),
    // LLM daily budget (guezio only, no Discord)
    ...buildLlmBudgetNotifications(viewer),
    // Stuck Wowhead LIVE/PTR news (guezio only) → /admin/news
    ...buildNewsPipelineNotifications(viewer),
    // Site accessibility / DNS / HTTPS (guezio only)
    ...buildSiteUptimeNotifications(viewer),
    // Opt-in Wowhead news (notify_news)
    ...buildNewsUpdateNotifications(db, viewer)
  ].filter(Boolean).filter((n) => !dismissedIds.has(n.id));
  let wantsWatchlist = true;
  try {
    wantsWatchlist = db.userWantsWatchlistNotifications(userId);
  } catch {
    wantsWatchlist = viewer?.notify_watchlist !== 0;
  }
  const activityNotifications = (summary.notifications || []).filter((n) => {
    if (dismissedIds.has(n.id)) return false;
    if (!wantsWatchlist && n.type === 'watchlist_run') return false;
    return true;
  });
  summary.notifications = [...systemNotifications, ...activityNotifications];
  summary.dismissedIds = [...dismissedIds];
  summary.unreadCount = summary.notifications.length;
  try {
    summary.notifyNews = Boolean(viewer && db.userWantsNewsNotifications(userId));
  } catch {
    summary.notifyNews = Boolean(viewer?.notify_news);
  }
  summary.notifyWatchlist = Boolean(wantsWatchlist);
  if (persist) {
    db.saveActivitySnapshot(userId, buildSnapshot(favoritesWithData, watchlistRuns));
  }
  return summary;
}

function consumeActivitySummary(db, rootDir, dataDir, userId) {
  return buildActivitySummary(db, rootDir, dataDir, userId, { persist: true });
}

module.exports = {
  registerFavoritesRoutes,
  FAVORITES_MAX,
  loadUserRecentKeys,
  buildActivitySummary,
  consumeActivitySummary
};
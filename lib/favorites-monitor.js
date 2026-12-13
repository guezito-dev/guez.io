/**
 * Admin monitoring: who starred FR players, and which notify channels can fire.
 *
 * Channels today:
 * - Bell: favorite score/rank gains are NOT in the activity bell anymore.
 *   Watchlist timed keys use notify_watchlist (default on) + the cloche.
 * - Browser push: favorited leaderboard player goes live on Twitch
 *   (needs a push subscription). Independent of notify_watchlist.
 * - Email: notify_profile_changes is account email, not favorites.
 */

const fs = require('fs');
const path = require('path');
const db = require('../server/db');
const { playerKey } = require('./leaderboard-lookup');

function loadTwitchLiveClaims(dataDir) {
  try {
    const file = path.join(dataDir, 'favorite-twitch-live-notified.json');
    if (!fs.existsSync(file)) return { claims: {}, updatedAt: null };
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      claims: raw?.claims && typeof raw.claims === 'object' ? raw.claims : {},
      updatedAt: raw?.updatedAt || null
    };
  } catch {
    return { claims: {}, updatedAt: null };
  }
}

function claimsByUser(claims) {
  const map = new Map();
  for (const [key, meta] of Object.entries(claims || {})) {
    const userId = Number(String(key).split('|')[0]);
    if (!Number.isFinite(userId)) continue;
    if (!map.has(userId)) map.set(userId, []);
    map.get(userId).push({
      handle: meta?.handle || null,
      name: meta?.name || null,
      notifiedAt: meta?.notifiedAt || null,
      streamStartedAt: meta?.streamStartedAt || null
    });
  }
  for (const list of map.values()) {
    list.sort((a, b) => String(b.notifiedAt || '').localeCompare(String(a.notifiedAt || '')));
  }
  return map;
}

function lastVisitMap() {
  try {
    const rows = db.db.prepare(`
      SELECT user_id, MAX(visited_at) AS last_visit
      FROM user_page_visits
      GROUP BY user_id
    `).all();
    return new Map(rows.map((r) => [r.user_id, r.last_visit]));
  } catch {
    return new Map();
  }
}

function collectFavoritesMonitor(dataDir) {
  const favRows = db.db.prepare(`
    SELECT f.id, f.user_id, f.name, f.realm_slug, f.board_id, f.created_at,
           u.username, u.notify_news, u.notify_watchlist, u.notify_profile_changes
    FROM user_favorite_players f
    JOIN users u ON u.id = f.user_id
    ORDER BY u.username COLLATE NOCASE, f.created_at DESC
  `).all();

  const pushRows = db.db.prepare(`
    SELECT user_id, COUNT(*) AS n FROM push_subscriptions GROUP BY user_id
  `).all();
  const pushByUser = new Map(pushRows.map((r) => [r.user_id, r.n]));

  const twitch = loadTwitchLiveClaims(dataDir);
  const twitchByUser = claimsByUser(twitch.claims);
  const visits = lastVisitMap();

  const byUser = new Map();
  for (const row of favRows) {
    if (!byUser.has(row.user_id)) {
      const push = Number(pushByUser.get(row.user_id) || 0);
      byUser.set(row.user_id, {
        userId: row.user_id,
        username: row.username,
        lastVisit: visits.get(row.user_id) || null,
        notifyWatchlist: row.notify_watchlist !== 0,
        notifyNews: Boolean(row.notify_news),
        notifyProfileEmail: Boolean(row.notify_profile_changes),
        pushSubs: push,
        twitchLivePush: push > 0,
        bellFavoriteScore: false,
        bellWatchlistKeys: row.notify_watchlist !== 0,
        twitchClaims: twitchByUser.get(row.user_id) || [],
        favorites: []
      });
    }
    byUser.get(row.user_id).favorites.push({
      name: row.name,
      realmSlug: row.realm_slug,
      boardId: row.board_id,
      createdAt: row.created_at,
      playerKey: playerKey(row.name, row.realm_slug)
    });
  }

  const users = [...byUser.values()].sort((a, b) => b.favorites.length - a.favorites.length
    || String(a.username).localeCompare(String(b.username), 'fr', { sensitivity: 'base' }));

  const usersWithPush = users.filter((u) => u.twitchLivePush).length;
  const usersWatchlistBell = users.filter((u) => u.bellWatchlistKeys).length;
  const uniquePlayers = new Set(favRows.map((r) => playerKey(r.name, r.realm_slug))).size;

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      usersTotal: Number(db.db.prepare('SELECT COUNT(*) AS n FROM users').get()?.n) || 0,
      usersWithFavorites: users.length,
      stars: favRows.length,
      uniquePlayers,
      usersWithTwitchLivePush: usersWithPush,
      usersWithWatchlistBell: usersWatchlistBell,
      twitchClaims: Object.keys(twitch.claims).length,
      twitchUpdatedAt: twitch.updatedAt
    },
    users,
    notes: {
      bell: 'Les gains de score / rang des favoris ne sont plus dans la cloche. La cloche sert surtout aux clés watchlist (si notify_watchlist), news (opt-in), LFG, messages.',
      push: 'Le navigateur push « Favorite is live » part si le compte a une subscription push et qu’un perso favori passe live sur Twitch.',
      email: 'notify_profile_changes = email de sécurité du compte, pas les favoris.'
    }
  };
}

module.exports = {
  collectFavoritesMonitor
};

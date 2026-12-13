const { playerKey } = require('./leaderboard-lookup');
const { playerPagePath } = require('./player-profile');

function buildSnapshot(favoritesWithData, watchlistRuns) {
  const favoriteState = {};
  for (const fav of favoritesWithData) {
    const key = `${playerKey(fav.name, fav.realm_slug)}|${fav.board_id}`;
    const p = fav.player;
    favoriteState[key] = {
      name: fav.name,
      realm_slug: fav.realm_slug,
      board_id: fav.board_id,
      score: p?.score ?? null,
      rank: p?.rank ?? null,
      delta: p?.delta ?? 0,
      change: p?.change ?? p?.frChange ?? 0
    };
  }

  const watchlistRunIds = (watchlistRuns || [])
    .map((item) => item.run?.keystone_run_id)
    .filter(Boolean)
    .map(String);

  return {
    favoriteState,
    watchlistRunIds,
    savedAt: new Date().toISOString()
  };
}

function buildRankDismissToken(favoritesWithData) {
  return (favoritesWithData || [])
    .filter((f) => f.player?.rank != null)
    .map((f) => `${playerKey(f.name, f.realm_slug)}|${f.board_id}:${f.player.rank}`)
    .sort()
    .join(';');
}

function leaderboardFocusUrl(boardId, name, realmSlug) {
  const params = new URLSearchParams();
  if (boardId) params.set('board', boardId);
  params.set('focusName', name);
  params.set('focusRealm', realmSlug);
  return `/leaderboard?${params.toString()}`;
}

function buildActivityNotifications(details, { isFirstVisit = false } = {}) {
  if (isFirstVisit) return [];

  const notifications = [];

  for (const run of details.newWatchlistRuns || []) {
    const dungeon = run.dungeon || 'key';
    const runId = run.keystone_run_id;
    notifications.push({
      id: `wl:${runId}`,
      type: 'watchlist_run',
      category: 'watchlist',
      titleKey: 'notif.watchlistRun.title',
      messageKey: 'notif.watchlistRun.message',
      i18nVars: {
        name: run.name || 'Player',
        level: String(run.level ?? '?'),
        dungeon
      },
      title: 'New watchlist key',
      message: `${run.name} +${run.level} ${dungeon}`,
      url: runId ? `/watchlist#run-${runId}` : '/watchlist',
      runId: runId || null,
      name: run.name,
      realm_slug: run.realm_slug,
      completed_at: run.completed_at || null
    });
  }

  // Favorite score / rank gains: no longer shown in the activity bell
  // (still tracked in summary.details if needed elsewhere).

  return notifications;
}

function computeActivitySummary(previousSnapshot, favoritesWithData, watchlistRuns) {
  const lines = [];
  const details = {
    favoriteScoreGains: [],
    favoriteRankGains: [],
    newWatchlistRuns: []
  };

  const prevFavorites = previousSnapshot?.favoriteState || {};
  for (const fav of favoritesWithData) {
    const p = fav.player;
    if (!p) continue;
    const key = `${playerKey(fav.name, fav.realm_slug)}|${fav.board_id}`;
    const prev = prevFavorites[key];
    if (!prev) continue;

    const scoreDelta = Number(p.score || 0) - Number(prev.score || 0);
    const rankDelta = Number(prev.rank || 0) - Number(p.rank || 0);

    if (Math.abs(scoreDelta) >= 0.5) {
      details.favoriteScoreGains.push({
        name: fav.name,
        realm_slug: fav.realm_slug,
        board_id: fav.board_id,
        board_label: fav.board?.label || fav.board_id,
        delta: Math.round(scoreDelta * 10) / 10,
        score: p.score,
        rank: p.rank
      });
    }

    if (rankDelta > 0) {
      details.favoriteRankGains.push({
        name: fav.name,
        realm_slug: fav.realm_slug,
        board_id: fav.board_id,
        board_label: fav.board?.label || fav.board_id,
        change: rankDelta,
        rank: p.rank,
        previousRank: prev.rank
      });
    }
  }

  // Normalize to strings: JSON/snapshot may mix number|string ids and Set.has is strict.
  const prevRunIds = new Set(
    (previousSnapshot?.watchlistRunIds || []).map((id) => String(id))
  );
  // Only treat as "new since last visit" if completed after the previous snapshot.
  // Prevents old runs that re-enter the payload (OUTPUT_LIMIT rotation, temporary
  // Raider.io gaps) from re-firing "New watchlist key" for Akyria-style stale keys.
  const prevVisitMs = previousSnapshot?.savedAt
    ? new Date(previousSnapshot.savedAt).getTime()
    : NaN;

  for (const item of watchlistRuns || []) {
    const runId = item.run?.keystone_run_id;
    if (!runId || prevRunIds.has(String(runId))) continue;
    const r = item.run;
    const completedAt = r.completed_at || r.completedAt || null;
    if (!completedAt) continue;
    if (Number.isFinite(prevVisitMs) && new Date(completedAt).getTime() <= prevVisitMs) {
      continue;
    }
    details.newWatchlistRuns.push({
      keystone_run_id: runId,
      name: item.player?.name,
      realm_slug: item.player?.realmSlug || item.player?.realm,
      dungeon: r.dungeon || r.dungeonName || r.short_name,
      level: r.mythic_level,
      chests: r.num_keystone_upgrades || r.chests,
      completed_at: completedAt,
      player_url: item.player
        ? playerPagePath(item.player.name, item.player.realmSlug || item.player.realm)
        : null
    });
  }

  details.favoriteScoreGains.sort((a, b) => b.delta - a.delta);
  details.favoriteRankGains.sort((a, b) => b.change - a.change);
  details.newWatchlistRuns.sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));

  if (details.favoriteScoreGains.length) {
    const top = details.favoriteScoreGains.slice(0, 3)
      .map((x) => `${x.name} ${x.delta > 0 ? '+' : ''}${x.delta} pts`)
      .join(', ');
    lines.push(`Favorites: ${top}`);
  }

  if (details.favoriteRankGains.length) {
    const top = details.favoriteRankGains.slice(0, 3)
      .map((x) => `${x.name} +${x.change} rank${x.change > 1 ? 's' : ''} (#${x.previousRank}→#${x.rank})`)
      .join(', ');
    lines.push(`Rank ups: ${top}`);
  }

  if (details.newWatchlistRuns.length) {
    const count = details.newWatchlistRuns.length;
    const sample = details.newWatchlistRuns.slice(0, 2)
      .map((x) => `${x.name} +${x.level} ${x.dungeon || 'key'}`)
      .join(', ');
    lines.push(`${count} new watchlist key${count > 1 ? 's' : ''}${sample ? `: ${sample}` : ''}`);
  }

  const hasChanges = lines.length > 0;
  const isFirstVisit = !previousSnapshot;

  const notifications = buildActivityNotifications(details, { isFirstVisit });

  return {
    isFirstVisit,
    hasChanges,
    headline: isFirstVisit
      ? 'Star FR players on the leaderboard to track their score and rank changes here.'
      : hasChanges
        ? 'Since your last visit'
        : 'No changes since your last visit.',
    lines,
    details,
    notifications,
    unreadCount: notifications.length,
    previousVisitAt: previousSnapshot?.savedAt || null,
    rankDismissToken: buildRankDismissToken(favoritesWithData)
  };
}

module.exports = {
  buildSnapshot,
  buildRankDismissToken,
  buildActivityNotifications,
  computeActivitySummary
};
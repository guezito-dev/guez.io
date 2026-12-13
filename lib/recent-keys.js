const fs = require('fs');
const path = require('path');
const { fetchJson, DEFAULT_TIMEOUT_MS } = require('./fetch-json');
const { enrichRunsWithWclUrls } = require('./wcl-run-url');

const { SEASON } = require('../config/seasons');
const MAX_RUNS_PER_PLAYER = 10;
const OUTPUT_LIMIT = 60;
const WATCHLIST_RUN_MAX_AGE_DAYS = 20;

function formatRealmDisplay(realm) {
  const map = {
    hyjal: 'Hyjal',
    voljin: "Vol'jin",
    alexstrasza: 'Alexstrasza'
  };
  return map[realm] || realm;
}

const VERIFY_CHARACTER_TIMEOUT_MS = 8000;

async function verifyCharacterExists(name, realmSlug) {
  const encodedName = encodeURIComponent(name);
  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${realmSlug}&name=${encodedName}`;
  const { status, data, timedOut } = await fetchJson(url, VERIFY_CHARACTER_TIMEOUT_MS);

  if (status === 200 && data?.name) {
    return { name: data.name, realmSlug };
  }
  if (status === 0) {
    throw new Error(
      timedOut
        ? 'Raider.io took too long to respond. Check the name and realm slug, then try again.'
        : 'Could not reach Raider.io. Try again in a moment.'
    );
  }

  const msg = data?.message || '';
  if (/realm/i.test(msg)) {
    throw new Error(`Realm "${realmSlug}" not found. Use the Raider.io slug (e.g. voljin, hyjal).`);
  }
  throw new Error(`Character "${name}" not found on ${realmSlug}. Check the exact name and realm slug from Raider.io.`);
}

function formatTimeAgo(isoDate) {
  const then = new Date(isoDate).getTime();
  const diff = Math.floor((Date.now() - then) / 1000);
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function msToTime(ms) {
  if (!ms) return '?';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

function filterRunsWithinDays(runs, maxAgeDays = WATCHLIST_RUN_MAX_AGE_DAYS) {
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  return (runs || []).filter((item) => {
    const iso = item.run?.completed_at || item.run?.completedAt;
    if (!iso) return false;
    return new Date(iso).getTime() >= cutoff;
  });
}

function watchlistRunsForDisplay(userRecent) {
  if (!userRecent) return userRecent;
  const runs = filterRunsWithinDays(userRecent.runs);
  return { ...userRecent, runs, count: runs.length };
}

function playerFilterKeyFromParts(name, realmOrSlug) {
  const realm = String(realmOrSlug || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  return `${String(name || '').toLowerCase().trim()}-${realm}`;
}

function buildWatchlistPlayerMeta(profile, friend, run = null) {
  const encodedName = encodeURIComponent(friend.name);
  const classId = Number(run?.spec?.class_id)
    || Number(profile?.class_id)
    || 0;
  return {
    name: profile?.name || friend.name,
    realm: profile?.realm || formatRealmDisplay(friend.realm),
    realmSlug: friend.realm,
    profile_url: `https://raider.io/characters/eu/${friend.realm}/${encodedName}?season=${SEASON}`,
    class: profile?.class || run?.spec?.class || null,
    class_id: classId || null,
    spec_name: run?.spec?.name || profile?.active_spec_name || null,
    spec_id: Number(run?.spec?.id) || null,
    role: run?.role || run?.spec?.role || null
  };
}

function addWatchlistPlayerToEntry(entry, playerMeta) {
  if (!entry || !playerMeta?.name) return;
  if (!Array.isArray(entry.watchlistPlayers)) entry.watchlistPlayers = [];
  const key = playerFilterKeyFromParts(playerMeta.name, playerMeta.realmSlug || playerMeta.realm);
  const exists = entry.watchlistPlayers.some(
    (p) => playerFilterKeyFromParts(p.name, p.realmSlug || p.realm) === key
  );
  if (!exists) entry.watchlistPlayers.push(playerMeta);
  // Keep player = first watchlist member for backward compatibility
  if (!entry.player?.name) entry.player = playerMeta;
}

async function collectRunsForFriends(friends, seenRunIds = new Set()) {
  const allRuns = [];
  /** @type {Map<string, object>} */
  const runIdToEntry = new Map();

  for (const friend of friends) {
    const encodedName = encodeURIComponent(friend.name);
    const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${friend.realm}&name=${encodedName}&fields=mythic_plus_recent_runs`;
    const { status, data: profile } = await fetchJson(url, DEFAULT_TIMEOUT_MS);

    if (status !== 200 || !profile?.mythic_plus_recent_runs) continue;

    const basePlayer = buildWatchlistPlayerMeta(profile, friend);
    const playerRuns = [];

    for (const run of profile.mythic_plus_recent_runs.slice(0, MAX_RUNS_PER_PLAYER)) {
      if (!run.num_keystone_upgrades || run.num_keystone_upgrades < 1) continue;
      if (!run.completed_at) continue;
      const cutoff = Date.now() - WATCHLIST_RUN_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
      if (new Date(run.completed_at).getTime() < cutoff) continue;

      const runId = run.keystone_run_id;
      const runKey = runId != null ? String(runId) : '';
      const playerMeta = buildWatchlistPlayerMeta(profile, friend, run);

      // Same timed key already collected for another watchlist member: attach co-player.
      if (runKey && runIdToEntry.has(runKey)) {
        addWatchlistPlayerToEntry(runIdToEntry.get(runKey), playerMeta);
        continue;
      }
      if (runKey && seenRunIds.has(runKey)) {
        const existing = allRuns.find((e) => String(e?.run?.keystone_run_id) === runKey);
        if (existing) addWatchlistPlayerToEntry(existing, playerMeta);
        continue;
      }
      if (runKey) seenRunIds.add(runKey);

      const remainingMs = (run.par_time_ms || 0) - (run.clear_time_ms || 0);
      const enrichedRun = {
        ...run,
        dungeonName: run.dungeon || run.short_name || 'Unknown',
        timeDisplay: `${msToTime(run.clear_time_ms)} / ${msToTime(run.par_time_ms)}`,
        timeAgo: formatTimeAgo(run.completed_at),
        completedAt: run.completed_at,
        chests: run.num_keystone_upgrades,
        time_remaining_ms: remainingMs,
        time_remaining_display: remainingMs > 0
          ? `+${msToTime(remainingMs)}`
          : `-${msToTime(Math.abs(remainingMs))}`
      };

      playerRuns.push({ playerMeta, enrichedRun, runKey });
    }

    if (playerRuns.length) {
      await enrichRunsWithWclUrls(
        basePlayer,
        playerRuns.map((x) => x.enrichedRun),
        { persistCache: true }
      );
      for (const { playerMeta, enrichedRun, runKey } of playerRuns) {
        const entry = {
          player: playerMeta,
          watchlistPlayers: [playerMeta],
          run: enrichedRun
        };
        allRuns.push(entry);
        if (runKey) runIdToEntry.set(runKey, entry);
      }
    }

    await new Promise((r) => setTimeout(r, 180));
  }

  allRuns.sort((a, b) => new Date(b.run.completedAt) - new Date(a.run.completedAt));
  return allRuns;
}

function buildUserRecentKeysPayload(userId, username, chars, allRuns) {
  const limited = allRuns.slice(0, OUTPUT_LIMIT);
  return {
    generatedAt: new Date().toISOString(),
    lastUpdated: new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }),
    season: SEASON,
    userId,
    username,
    tracked: chars.length,
    trackedFriends: chars.map((c) => ({
      name: c.name,
      realm: formatRealmDisplay(c.realm_slug)
    })),
    count: limited.length,
    runs: limited
  };
}

function writeUserRecentKeysFile(dataDir, userId, payload) {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const outFile = path.join(dataDir, `user_${userId}_recent_keys.json`);
  // 2026-10-25 security-fixes: per-user file, never world/group-readable (mode applies on creation; existing files chmod'ed once at deploy).
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), { mode: 0o660 });
  return outFile;
}

function loadUserRecentKeysFile(dataDir, userId) {
  try {
    const fs = require('fs');
    const path = require('path');
    const file = path.join(dataDir, `user_${userId}_recent_keys.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function dedupeTrackedChars(chars) {
  const seen = new Set();
  return (chars || []).filter((c) => {
    const key = `${String(c.name || '').toLowerCase()}-${String(c.realm_slug || '').toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function refreshUserRecentKeys(dataDir, userId, username, chars) {
  const previousPayload = loadUserRecentKeysFile(dataDir, userId);
  const uniqueChars = dedupeTrackedChars(chars);
  const friends = uniqueChars.map((c) => ({ name: c.name, realm: c.realm_slug }));
  const allRuns = friends.length ? await collectRunsForFriends(friends) : [];
  const recentRuns = filterRunsWithinDays(allRuns);
  const payload = buildUserRecentKeysPayload(userId, username, uniqueChars, recentRuns);
  writeUserRecentKeysFile(dataDir, userId, payload);
  try {
    const { notifyUserOfNewWatchlistRuns } = require('./push-notifications');
    const { notifyDiscordWatchlistRuns } = require('./discord-watchlist-notify');
    const db = require('../server/db');
    // Await so cron (update-recent-keys) does not exit before webhooks finish.
    await Promise.all([
      notifyUserOfNewWatchlistRuns(db, userId, previousPayload, payload, dataDir).then((result) => {
        if (result?.sent > 0 || (result?.skipped && result.skipped !== 'no_new_runs' && result.skipped !== 'already_notified' && result.skipped !== 'no_subscription')) {
          console.log(
            `[push-watchlist] user=${userId} sent=${result.sent || 0} failed=${result.failed || 0}` +
            (result.skipped ? ` skipped=${result.skipped}` : '') +
            (result.keys ? ` keys=${result.keys}` : '')
          );
        }
      }).catch((err) => {
        console.error(`[push-watchlist] notify failed user=${userId}:`, err.message);
      }),
      notifyDiscordWatchlistRuns(db, userId, previousPayload, payload, dataDir).catch((err) => {
        console.error(`[discord-watchlist] notify failed user=${userId}:`, err.message);
      })
    ]);
  } catch (err) {
    console.warn(`[watchlist-notify] optional path failed user=${userId}:`, err.message);
  }
  return payload;
}

module.exports = {
  SEASON,
  OUTPUT_LIMIT,
  WATCHLIST_RUN_MAX_AGE_DAYS,
  formatRealmDisplay,
  verifyCharacterExists,
  filterRunsWithinDays,
  watchlistRunsForDisplay,
  collectRunsForFriends,
  dedupeTrackedChars,
  buildUserRecentKeysPayload,
  writeUserRecentKeysFile,
  loadUserRecentKeysFile,
  refreshUserRecentKeys
};
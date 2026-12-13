/**
 * Push users when a favorited leaderboard player goes live on Twitch.
 *
 * Runs from the 2-min update-twitch-live cron. Compares previous vs next
 * live summary (handle + streamStartedAt) and only notifies offline→live
 * (or a new stream session). Durable claim file avoids re-spam if a handle
 * briefly drops out of the summary then reappears on the same stream.
 */

const fs = require('fs');
const path = require('path');
const { playerKey } = require('./leaderboard-lookup');
const { normalizeTwitchHandle } = require('./twitch-live');
const { sendPushToSubscriptions, configureWebPush } = require('./push-notifications');
const { allowsPushForUserId } = require('./admin-push-prefs');

const RETAIN_MS = 48 * 60 * 60 * 1000;
const MAX_PUSHES_PER_USER_PER_RUN = 5;

function notifiedStorePath(dataDir) {
  return path.join(dataDir, 'favorite-twitch-live-notified.json');
}

function loadNotifiedStore(dataDir) {
  try {
    const file = notifiedStorePath(dataDir);
    if (!fs.existsSync(file)) return { claims: {} };
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const claims = raw && typeof raw.claims === 'object' && raw.claims ? raw.claims : {};
    return { claims };
  } catch {
    return { claims: {} };
  }
}

function pruneClaims(claims, now = Date.now()) {
  const next = {};
  for (const [key, meta] of Object.entries(claims || {})) {
    const at = meta && typeof meta === 'object'
      ? Date.parse(meta.notifiedAt || '') || Number(meta.notifiedAtMs) || 0
      : Number(meta) || 0;
    if (at && now - at < RETAIN_MS) {
      next[key] = typeof meta === 'object' && meta
        ? meta
        : { notifiedAt: new Date(at).toISOString(), notifiedAtMs: at };
    }
  }
  return next;
}

function saveNotifiedStore(dataDir, store) {
  const file = notifiedStorePath(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    claims: pruneClaims(store.claims || {})
  };
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), { mode: 0o660 });
}

function claimKey(userId, handle, streamStartedAt) {
  return `${userId}|${handle}|${streamStartedAt || ''}`;
}

function liveSessionKey(entry) {
  const handle = normalizeTwitchHandle(entry?.handle);
  if (!handle) return null;
  return `${handle}|${entry.streamStartedAt || ''}`;
}

/**
 * Entries present in next but not in prev (by handle + streamStartedAt).
 * First run with no previous summary: no notifications (avoid mass spam).
 */
function findNewlyLiveEntries(previousSummary, nextSummary) {
  if (!previousSummary || !Array.isArray(previousSummary.liveEntries)) return [];
  if (!nextSummary || !Array.isArray(nextSummary.liveEntries)) return [];

  const prevKeys = new Set();
  for (const entry of previousSummary.liveEntries) {
    const key = liveSessionKey(entry);
    if (key) prevKeys.add(key);
  }

  const newly = [];
  const seen = new Set();
  for (const entry of nextSummary.liveEntries) {
    const key = liveSessionKey(entry);
    if (!key || prevKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    newly.push(entry);
  }
  return newly;
}

function primaryCharacter(entry) {
  const chars = Array.isArray(entry?.characters) ? entry.characters : [];
  if (!chars.length) return null;
  return [...chars].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))[0];
}

function characterKeysForEntry(entry) {
  const keys = new Set();
  for (const ch of entry?.characters || []) {
    keys.add(playerKey(ch.name, ch.realm));
  }
  return keys;
}

/**
 * @returns {{ newlyLive: number, usersNotified: number, sent: number, failed: number, skipped: string|null }}
 */
async function notifyFavoriteTwitchLive(db, dataDir, previousSummary, nextSummary) {
  const empty = { newlyLive: 0, usersNotified: 0, sent: 0, failed: 0, skipped: null };

  if (!configureWebPush()) {
    return { ...empty, skipped: 'push_not_configured' };
  }

  const newlyLive = findNewlyLiveEntries(previousSummary, nextSummary);
  if (!newlyLive.length) {
    return { ...empty, skipped: previousSummary ? 'no_new_live' : 'no_previous_summary' };
  }

  let favoriteRows = [];
  try {
    favoriteRows = db.getFavoritePlayersWithPushSubscriptions?.() || [];
  } catch (err) {
    console.warn('[favorite-twitch-live] favorites query failed:', err.message);
    return { ...empty, newlyLive: newlyLive.length, skipped: 'db_error' };
  }
  if (!favoriteRows.length) {
    return { ...empty, newlyLive: newlyLive.length, skipped: 'no_favorites_with_push' };
  }

  // userId → Set of favorited playerKeys
  const favoritesByUser = new Map();
  for (const row of favoriteRows) {
    const uid = Number(row.user_id);
    if (!Number.isFinite(uid)) continue;
    const key = playerKey(row.name, row.realm_slug);
    if (!favoritesByUser.has(uid)) favoritesByUser.set(uid, new Set());
    favoritesByUser.get(uid).add(key);
  }

  const store = loadNotifiedStore(dataDir);
  store.claims = pruneClaims(store.claims);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  let usersNotified = 0;
  let sent = 0;
  let failed = 0;

  for (const [userId, favKeys] of favoritesByUser) {
    // 2026-10-08 : préférence push de l'admin (/admin), avant tout claim. Sans effet pour les autres comptes.
    if (!allowsPushForUserId(db, userId, 'twitch_fav')) continue;
    const matches = [];
    for (const entry of newlyLive) {
      const handle = normalizeTwitchHandle(entry.handle);
      if (!handle) continue;
      const charKeys = characterKeysForEntry(entry);
      let matchedKey = null;
      for (const ck of charKeys) {
        if (favKeys.has(ck)) {
          matchedKey = ck;
          break;
        }
      }
      if (!matchedKey) continue;

      const ck = claimKey(userId, handle, entry.streamStartedAt);
      if (store.claims[ck]) continue;

      const primary = primaryCharacter(entry);
      matches.push({ entry, handle, primary, claim: ck });
    }

    if (!matches.length) continue;

    const limited = matches.slice(0, MAX_PUSHES_PER_USER_PER_RUN);
    const subscriptions = db.getPushSubscriptions(userId);
    if (!subscriptions.length) continue;

    for (const match of limited) {
      const name = match.primary?.name || match.handle;
      const viewers = Number(match.entry.viewersCount);
      const viewerPart = Number.isFinite(viewers) && viewers >= 0
        ? ` · ${viewers} viewer${viewers === 1 ? '' : 's'}`
        : '';
      const payload = {
        title: 'Favorite is live',
        body: `${name} is live on Twitch${viewerPart}`,
        url: `https://www.twitch.tv/${match.handle}`,
        tag: `favorite-live-${match.handle}`
      };

      const result = await sendPushToSubscriptions(subscriptions, payload);
      sent += result.sent || 0;
      failed += result.failed || 0;

      // Claim even on partial failure so a flaky endpoint does not re-spam.
      store.claims[match.claim] = {
        notifiedAt: nowIso,
        notifiedAtMs: now,
        handle: match.handle,
        name,
        streamStartedAt: match.entry.streamStartedAt || null
      };
    }
    usersNotified += 1;
  }

  saveNotifiedStore(dataDir, store);

  return {
    newlyLive: newlyLive.length,
    usersNotified,
    sent,
    failed,
    skipped: null
  };
}

module.exports = {
  notifyFavoriteTwitchLive,
  findNewlyLiveEntries,
  liveSessionKey,
  claimKey,
  notifiedStorePath
};

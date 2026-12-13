const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const { allowsPushForUserId } = require('./admin-push-prefs');

const VAPID_JSON = path.join(__dirname, '../data/vapid-keys.json');

let configured = false;
let cachedVapid = null;

function loadVapidConfig() {
  if (cachedVapid) return cachedVapid;

  if (fs.existsSync(VAPID_JSON)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(VAPID_JSON, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) {
        cachedVapid = {
          subject: parsed.subject || 'https://guez.io',
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey
        };
        return cachedVapid;
      }
    } catch { /* ignore */ }
  }

  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cachedVapid = {
      subject: process.env.VAPID_SUBJECT || 'https://guez.io',
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY
    };
    return cachedVapid;
  }

  return null;
}

function decodeBase64Url(base64url) {
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base64, 'base64');
}

function configureWebPush() {
  if (configured) return Boolean(loadVapidConfig());
  const vapid = loadVapidConfig();
  if (!vapid) return false;
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  configured = true;
  return true;
}

function getVapidPublicKey() {
  return loadVapidConfig()?.publicKey || null;
}

function getVapidPublicKeyBytes() {
  const publicKey = getVapidPublicKey();
  if (!publicKey) return null;
  return [...decodeBase64Url(publicKey)];
}

function parseSubscription(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function dedupePushSubscriptions(subscriptions) {
  const seen = new Set();
  const unique = [];
  for (const row of subscriptions) {
    const subscription = parseSubscription(row.subscription_json);
    const endpoint = subscription?.endpoint;
    if (!endpoint || seen.has(endpoint)) continue;
    seen.add(endpoint);
    unique.push(row);
  }
  return unique;
}

async function sendPushToSubscriptions(subscriptions, payload) {
  if (!configureWebPush() || !subscriptions?.length) return { sent: 0, failed: 0 };

  const targets = dedupePushSubscriptions(subscriptions);
  if (!targets.length) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  const body = JSON.stringify(payload);
  // TTL + high urgency help Apple/Android deliver background alerts more reliably.
  // Do not set `topic`: Apple rejects non-conforming Web Push topics (400 BadWebPushTopic).
  const pushOptions = {
    TTL: 60 * 60 * 24,
    urgency: 'high',
    // 2026-10-27 contact-push (S1) : web-push n'a pas de délai par défaut, un endpoint muet bloquerait l'envoi.
    timeout: 15000
  };

  await Promise.all(targets.map(async (row) => {
    const subscription = parseSubscription(row.subscription_json);
    if (!subscription) {
      failed += 1;
      return;
    }
    try {
      await webpush.sendNotification(subscription, body, pushOptions);
      sent += 1;
    } catch (err) {
      failed += 1;
      const status = err?.statusCode;
      if (status === 404 || status === 410) {
        try {
          const db = require('../server/db');
          db.removePushSubscription(row.id);
        } catch { /* ignore */ }
      } else {
        console.warn(
          `[push] send failed status=${status || 'n/a'} endpoint=${String(subscription.endpoint || '').slice(0, 48)}:`,
          err?.body || err?.message || err
        );
      }
    }
  }));

  return { sent, failed };
}

function extractRunIds(payload) {
  return new Set(
    (payload?.runs || [])
      .map((item) => item?.run?.keystone_run_id)
      .filter(Boolean)
      .map(String)
  );
}

/**
 * Camouflaged push copy for archived (secret) conversations.
 * Site-themed, bland background-sync wording — not about chat/delivery packages.
 * Click does not open anything (badge-only intent); unlock stays in the app search.
 */
const STEALTH_PM_PUSH_TEMPLATES = [
  { title: 'guez.io', body: 'Leaderboard scores refreshed.' },
  { title: 'guez.io', body: 'Watchlist sync complete.' },
  { title: 'guez.io', body: 'Hourly data update finished.' },
  { title: 'guez.io', body: 'Rankings cache updated.' },
  { title: 'guez.io', body: 'Recent keys snapshot ready.' },
  { title: 'guez.io', body: 'Player profiles reindexed.' },
  { title: 'guez.io', body: 'Twitch live list refreshed.' },
  { title: 'guez.io', body: 'Background score check done.' },
  { title: 'guez.io', body: 'Mythic+ stats updated.' },
  { title: 'guez.io', body: 'Site data is up to date.' },
  { title: 'guez.io', body: 'LFG listings reindexed.' },
  { title: 'guez.io', body: 'Season ladder refresh complete.' }
];

function pickStealthPrivateMessagePush() {
  const i = Math.floor(Math.random() * STEALTH_PM_PUSH_TEMPLATES.length);
  return STEALTH_PM_PUSH_TEMPLATES[i] || STEALTH_PM_PUSH_TEMPLATES[0];
}

function resolvePmBadgeCount(db, userId, { min = 0 } = {}) {
  let total = 0;
  try {
    if (typeof db.countUnreadPrivateMessages === 'function') {
      const main = Number(db.countUnreadPrivateMessages(userId, { includeArchived: false })) || 0;
      const secret = Number(db.countUnreadPrivateMessages(userId, { archivedOnly: true })) || 0;
      // App icon badge = normal + secret unread (envelope UI still uses main only).
      total = main + secret;
    }
  } catch { /* ignore */ }
  return Math.max(Number(min) || 0, total);
}

async function notifyUserOfPrivateMessage(db, recipientId, {
  senderId,
  senderLabel,
  body,
  stealth = false,
  hasMedia = false
} = {}) {
  if (!configureWebPush()) return { sent: 0, failed: 0 };
  // 2026-10-08 : préférences push de l'admin (/admin). Sans effet pour les autres comptes.
  if (!allowsPushForUserId(db, recipientId, 'pm')) return { sent: 0, failed: 0, skipped: 'admin_pref' };

  const subscriptions = db.getPushSubscriptions(recipientId);
  if (!subscriptions.length) return { sent: 0, failed: 0 };

  const openUrl = Number.isFinite(Number(senderId)) && Number(senderId) > 0
    ? `/?openPm=${encodeURIComponent(String(senderId))}`
    : '/';
  // Stealth always bumps the app-icon badge to at least 1 so the user gets a
  // red marker even if unread accounting is still 0 (e.g. test push).
  const badgeCount = resolvePmBadgeCount(db, recipientId, { min: stealth ? 1 : 0 });

  let payload;
  if (stealth) {
    const decoy = pickStealthPrivateMessagePush();
    payload = {
      title: decoy.title,
      body: decoy.body,
      // No deep-link: click must not open a conversation.
      url: null,
      noNavigate: true,
      badgeCount,
      // Keep private-message- prefix so the service worker refreshes the inbox.
      tag: `private-message-stealth-${senderId || 'unknown'}`,
      silent: true
    };
  } else {
    const label = String(senderLabel || 'Player').trim() || 'Player';
    const preview = String(body || '').replace(/\s+/g, ' ').trim();
    let shortBody = preview.length > 100 ? `${preview.slice(0, 99)}…` : preview;
    if (!shortBody) {
      shortBody = hasMedia ? 'Sent a media attachment' : 'New message';
    }
    payload = {
      title: label,
      body: shortBody,
      url: openUrl,
      badgeCount: resolvePmBadgeCount(db, recipientId, { min: 1 }),
      tag: `private-message-${senderId || 'unknown'}`
    };
  }

  return sendPushToSubscriptions(subscriptions, payload);
}

async function notifyUserOfNewWatchlistRuns(db, userId, previousPayload, nextPayload, dataDir) {
  if (!configureWebPush()) return { sent: 0, failed: 0, skipped: 'push_not_configured' };

  try {
    if (!db.userWantsWatchlistNotifications(userId)) {
      return { sent: 0, failed: 0, skipped: 'opted_out' };
    }
  } catch { /* column missing: keep previous always-on behaviour */ }
  // 2026-10-08 : préférence push de l'admin (/admin), vérifiée avant le claim comme opted_out.
  if (!allowsPushForUserId(db, userId, 'watchlist')) {
    return { sent: 0, failed: 0, skipped: 'admin_pref' };
  }

  // Require a live subscription BEFORE claiming, otherwise runs are permanently
  // marked notified and never retried after the user re-enables push.
  const subscriptions = db.getPushSubscriptions(userId);
  if (!subscriptions.length) return { sent: 0, failed: 0, skipped: 'no_subscription' };

  // Same discovery rules as Discord watchlist webhooks (RIO lag lookback).
  let newRuns = [];
  try {
    const { findNewWatchlistRuns } = require('./discord-watchlist-notify');
    newRuns = findNewWatchlistRuns(previousPayload, nextPayload);
  } catch {
    const prevGeneratedAt = previousPayload?.generatedAt
      ? new Date(previousPayload.generatedAt).getTime()
      : NaN;
    if (!Number.isFinite(prevGeneratedAt)) return { sent: 0, failed: 0, skipped: 'no_previous' };
    const prevIds = extractRunIds(previousPayload);
    newRuns = (nextPayload?.runs || []).filter((item) => {
      const id = item?.run?.keystone_run_id;
      if (!id || prevIds.has(String(id))) return false;
      const completed = item?.run?.completed_at || item?.run?.completedAt;
      if (!completed) return false;
      return new Date(completed).getTime() > prevGeneratedAt;
    });
  }
  if (!newRuns.length) return { sent: 0, failed: 0, skipped: 'no_new_runs' };

  let claimedIds = new Set();
  // Durable claim (same bug class as Discord: snapshot drop → reappear → re-notify).
  if (dataDir) {
    try {
      const { claimNotifiedRunIds } = require('./watchlist-notified-runs');
      const claimMetas = newRuns.map((item) => ({
        id: String(item?.run?.keystone_run_id || ''),
        completedAt: item?.run?.completed_at || item?.run?.completedAt || null
      })).filter((m) => m.id);
      claimedIds = await claimNotifiedRunIds(
        dataDir,
        userId,
        'push',
        claimMetas,
        previousPayload
      );
      newRuns = newRuns.filter((item) => claimedIds.has(String(item?.run?.keystone_run_id || '')));
      if (!newRuns.length) return { sent: 0, failed: 0, skipped: 'already_notified' };
    } catch (err) {
      console.warn(`[push-watchlist] claim failed user=${userId}:`, err.message);
      return { sent: 0, failed: 0, skipped: 'claim_failed' };
    }
  }

  const latest = newRuns[0];
  const player = latest.player || {};
  const run = latest.run || {};
  const dungeon = run.dungeon || run.dungeonName || run.short_name || 'key';
  const runId = run.keystone_run_id;
  const count = newRuns.length;
  const payload = {
    title: count === 1 ? 'New watchlist key' : 'New watchlist keys',
    body: count === 1
      ? `${player.name || 'Player'} +${run.mythic_level || '?'} ${dungeon}`
      : `${count} new keys · latest: ${player.name || 'Player'} +${run.mythic_level || '?'} ${dungeon}`,
    url: runId ? `/watchlist#run-${runId}` : '/watchlist',
    tag: 'watchlist-new-keys'
  };

  const result = await sendPushToSubscriptions(subscriptions, payload);

  // If every endpoint failed, release claims so the next cron can retry.
  if (dataDir && result.sent === 0 && result.failed > 0 && claimedIds.size) {
    try {
      const { releaseNotifiedRunIds } = require('./watchlist-notified-runs');
      await releaseNotifiedRunIds(dataDir, userId, 'push', claimedIds);
      console.warn(
        `[push-watchlist] user=${userId} send failed (released ${claimedIds.size} claim(s) for retry)`
      );
    } catch (err) {
      console.warn(`[push-watchlist] release failed user=${userId}:`, err.message);
    }
  } else if (result.sent > 0) {
    console.log(
      `[push-watchlist] user=${userId} sent=${result.sent} failed=${result.failed} keys=${count}`
    );
  }

  return { ...result, keys: count };
}

/**
 * Push admins when a new account is created (mirrors the admin bell notif).
 */
async function notifyAdminsOfNewUser(db, newUser) {
  if (!configureWebPush() || !newUser?.id) return { sent: 0, failed: 0, skipped: 'invalid' };

  let admins = [];
  try {
    const { listAdminUsers } = require('./admin-auth');
    admins = listAdminUsers(db);
  } catch {
    try {
      const u = db.getUserById(1);
      if (u) admins = [u];
    } catch { /* ignore */ }
  }

  admins = admins.filter((u) => u && Number(u.id) !== Number(newUser.id));

  if (!admins.length) return { sent: 0, failed: 0, skipped: 'no_admins' };

  const username = String(newUser.username || 'player').trim() || 'player';
  const payload = {
    title: 'New account',
    body: `${username} just signed up`,
    url: `/admin/users/${newUser.id}`,
    tag: `new-user-${newUser.id}`
  };

  let sent = 0;
  let failed = 0;
  let users = 0;
  for (const admin of admins) {
    // 2026-10-08 : préférence push de l'admin (/admin).
    if (!allowsPushForUserId(db, admin.id, 'new_user', admin)) continue;
    const subscriptions = db.getPushSubscriptions(admin.id);
    if (!subscriptions.length) continue;
    users += 1;
    const result = await sendPushToSubscriptions(subscriptions, payload);
    sent += result.sent || 0;
    failed += result.failed || 0;
  }

  if (sent > 0) {
    console.log(`[push-new-user] username=${username} admins=${users} sent=${sent}`);
  }
  return { sent, failed, users, skipped: users ? null : 'no_admin_subscription' };
}

/**
 * Push admins when the public /discord form receives a webhook request.
 * The URL stays on /admin/discord. The push only names the server.
 */
async function notifyAdminsOfDiscordWebhookRequest(db, request) {
  if (!configureWebPush() || !request?.id) return { sent: 0, failed: 0, skipped: 'invalid' };

  let admins = [];
  try {
    const { listAdminUsers } = require('./admin-auth');
    admins = listAdminUsers(db);
  } catch {
    try {
      const u = db.getUserById(1);
      if (u) admins = [u];
    } catch { /* ignore */ }
  }

  admins = admins.filter(Boolean);

  if (!admins.length) return { sent: 0, failed: 0, skipped: 'no_admins' };

  const kind = request.kind === 'watchlist' ? 'Watchlist' : 'News';
  const label = String(request.label || 'Discord').trim() || 'Discord';
  const payload = {
    title: 'Discord webhook request',
    body: `${kind}: ${label}`,
    url: '/admin/discord',
    tag: `discord-wh-${request.id}`
  };

  let sent = 0;
  let failed = 0;
  let users = 0;
  for (const admin of admins) {
    if (!allowsPushForUserId(db, admin.id, 'discord_webhook', admin)) continue;
    const subscriptions = db.getPushSubscriptions(admin.id);
    if (!subscriptions.length) continue;
    users += 1;
    const result = await sendPushToSubscriptions(subscriptions, payload);
    sent += result.sent || 0;
    failed += result.failed || 0;
  }

  if (sent > 0) {
    console.log(`[push-discord-webhook] kind=${kind} label=${label} admins=${users} sent=${sent}`);
  }
  return { sent, failed, users, skipped: users ? null : 'no_admin_subscription' };
}

// 2026-10-27 contact-push : nom du visiteur nettoyé (contrôles, bidi, espaces) et tronqué à 40 caractères.
function contactPushName(name) {
  const clean = String(name || '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim();
  const chars = Array.from(clean);
  if (!chars.length) return 'Visiteur';
  return chars.length > 40 ? `${chars.slice(0, 39).join('')}…` : clean;
}

/**
 * 2026-10-27 contact-push : push aux admins pour un message /contact normal (jamais un suspect).
 * Le contenu passe par les serveurs push : seulement le nom nettoyé, ni e-mail ni texte du message.
 * Le tap ouvre /admin sur la ligne du message (le paramètre force un rechargement si /admin est déjà ouvert).
 */
async function notifyAdminsOfContactMessage(db, { id, name } = {}) {
  if (!id) return { sent: 0, failed: 0, skipped: 'invalid' };
  if (!configureWebPush()) return { sent: 0, failed: 0, skipped: 'push_not_configured' };
  return pushToContactAdmins(db, {
    title: 'Nouveau message de contact',
    body: contactPushName(name),
    url: `/admin?contact=${Number(id)}#contact-msg-${Number(id)}`,
    tag: `contact-${Number(id)}`
  });
}

/**
 * 2026-10-27 contact-push (R1) : récap « plafond 24 h » (messages humains mis en Suspects global-cap).
 * Compteur seulement, aucun nom. Tag fixe : l'OS remplace la notification au lieu d'empiler.
 */
async function notifyAdminsOfContactCap(db, { count } = {}) {
  if (!configureWebPush()) return { sent: 0, failed: 0, skipped: 'push_not_configured' };
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return pushToContactAdmins(db, {
    title: 'Messages de contact en attente',
    body: `${n} message(s) mis de côté (plafond 24 h)`,
    url: '/admin#overview-contact-suspects',
    tag: 'contact-cap'
  });
}

// Admins dont la préférence « contact » est active, chacun sur ses appareils.
// 2026-10-27 perf-monitor : catégorie paramétrable (défaut 'contact', appels existants inchangés).
async function pushToContactAdmins(db, payload, category = 'contact') {
  let admins = [];
  try {
    const { listAdminUsers } = require('./admin-auth');
    admins = listAdminUsers(db);
  } catch {
    try {
      const u = db.getUserById(1);
      if (u) admins = [u];
    } catch { /* ignore */ }
  }
  admins = admins.filter(Boolean);
  if (!admins.length) return { sent: 0, failed: 0, skipped: 'no_admins' };

  let sent = 0;
  let failed = 0;
  let users = 0;
  let off = 0;
  for (const admin of admins) {
    if (!allowsPushForUserId(db, admin.id, category, admin)) { off += 1; continue; }
    const subscriptions = db.getPushSubscriptions(admin.id);
    if (!subscriptions.length) continue;
    users += 1;
    const result = await sendPushToSubscriptions(subscriptions, payload);
    sent += result.sent || 0;
    failed += result.failed || 0;
  }
  const skipped = users ? null : (off === admins.length ? 'admin_pref' : 'no_admin_subscription');
  return { sent, failed, users, skipped };
}

/**
 * 2026-10-27 perf-monitor : « Latence anormale : <onglet> » (préférence admin « perf »).
 * info = { route, label, text } construit par lib/perf-monitor (onglet + valeur, aucune donnée visiteur).
 * Tag par onglet : une nouvelle alerte du même onglet remplace la précédente côté OS.
 */
async function notifyAdminsOfPerfAnomaly(db, info = {}) {
  if (!configureWebPush()) return { sent: 0, failed: 0, skipped: 'push_not_configured' };
  const route = String(info.route || 'other').replace(/[^a-z_]/g, '').slice(0, 32) || 'other';
  return pushToContactAdmins(db, {
    title: `Latence anormale : ${String(info.label || route).slice(0, 40)}`,
    body: String(info.text || '').slice(0, 160),
    url: '/admin#overview-perf',
    tag: `perf-${route}`
  }, 'perf');
}

async function notifyAdminsOfPerfRecovery(db, info = {}) {
  if (!configureWebPush()) return { sent: 0, failed: 0, skipped: 'push_not_configured' };
  const route = String(info.route || 'other').replace(/[^a-z_]/g, '').slice(0, 32) || 'other';
  return pushToContactAdmins(db, {
    title: `Latence revenue à la normale : ${String(info.label || route).slice(0, 40)}`,
    body: String(info.text || '').slice(0, 160),
    url: '/admin#overview-perf',
    tag: `perf-${route}`
  }, 'perf');
}

/**
 * Push admins only when someone publishes a LFG schedule.
 * Other users still get the in-app bell (buildLfgListingNotifications) — no push spam.
 */
async function notifyUsersOfLfgListing(db, event, { excludeUserId } = {}) {
  if (!configureWebPush() || !event) return { sent: 0, failed: 0, skipped: 'invalid' };

  let admins = [];
  try {
    const { listAdminUsers } = require('./admin-auth');
    admins = listAdminUsers(db);
  } catch {
    try {
      const u = db.getUserById(1);
      if (u) admins = [u];
    } catch { /* ignore */ }
  }

  const exclude = Number(excludeUserId);
  admins = admins.filter((u) => u && Number(u.id) !== exclude);

  if (!admins.length) return { sent: 0, failed: 0, skipped: 'no_admins' };

  const name = String(event.playerName || event.name || 'Player').trim() || 'Player';
  const activity = event.activityLabel ? ` · ${event.activityLabel}` : '';
  const isNew = event.isNewListing !== false;
  const payload = {
    title: isNew ? 'New LFG listing' : 'LFG schedule updated',
    body: isNew
      ? `${name} published a schedule${activity}`
      : `${name} updated their LFG schedule${activity}`,
    url: '/lfg',
    tag: `lfg-listing-${event.verifiedCharacterId || event.id || 'new'}`
  };

  let sent = 0;
  let failed = 0;
  let users = 0;
  for (const admin of admins) {
    // 2026-10-08 : préférence push de l'admin (/admin).
    if (!allowsPushForUserId(db, admin.id, 'lfg', admin)) continue;
    const subscriptions = db.getPushSubscriptions(admin.id);
    if (!subscriptions.length) continue;
    users += 1;
    const result = await sendPushToSubscriptions(subscriptions, payload);
    sent += result.sent || 0;
    failed += result.failed || 0;
  }

  if (sent > 0) {
    console.log(`[push-lfg] player=${name} admins=${users} sent=${sent}`);
  }
  return { sent, failed, users, skipped: users ? null : 'no_admin_subscription' };
}

module.exports = {
  configureWebPush,
  getVapidPublicKey,
  getVapidPublicKeyBytes,
  parseSubscription,
  sendPushToSubscriptions,
  notifyUserOfPrivateMessage,
  notifyUserOfNewWatchlistRuns,
  notifyAdminsOfNewUser,
  notifyAdminsOfDiscordWebhookRequest,
  notifyAdminsOfContactMessage,
  notifyAdminsOfContactCap,
  notifyAdminsOfPerfAnomaly,
  notifyAdminsOfPerfRecovery,
  notifyUsersOfLfgListing
};

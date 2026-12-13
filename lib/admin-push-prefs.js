/**
 * 2026-10-08: ADMIN push preferences (per admin account, not per device).
 * 
 * /admin → « Notifications push » section: the admin chooses, by category, what he receives on
 * ITS devices. Server storage: data/admin-push-prefs.json (mode 600), only values
 * explicit are written; an absent category = activated (= previous behavior).
 * 
 * Golden rule: change NOTHING for other users. allowsPushForUserId() returns
 * always true for a non-admin account, and true in case of error (fail-open = previous behavior).
 * Existing sends pass through this filter (lib/push-notifications.js,
 * lib/favorite-twitch-live-notify.js, lib/news-update-notification.js).
 */

const fs = require('fs');
const path = require('path');

const PREFS_PATH = process.env.GUEZ_ADMIN_PUSH_PREFS_PATH
  || path.join(__dirname, '../data/admin-push-prefs.json');

/** Display order in /admin. The labels are in assets/i18n.js (adminPush.cat.<id>.*). */
const ADMIN_PUSH_CATEGORIES = [
  { id: 'new_user', label: 'Nouveaux comptes', hint: 'Un compte vient d’être créé (formulaire ou Battle.net). Admins uniquement.' },
  // 2026-10-27 contact-push: replaces the email in the /contact form (Proton 550). Enabled by default like the others.
  { id: 'contact', label: 'Nouveau message de contact', hint: 'Message reçu via /contact (pas les suspects). Seul le nom du visiteur apparaît. Admins uniquement.' },
  // 2026-10-27 perf-monitor: alert « Latence anormale : <onglet> » (server probe 5 min + browser measurements).
  { id: 'perf', label: 'Latence anormale', hint: 'Un onglet charge anormalement lentement ou le serveur ne répond plus. 1 alerte max par onglet toutes les 2 h. Admins uniquement.' },
  { id: 'discord_webhook', label: 'Demandes webhook Discord', hint: 'Quelqu’un envoie un webhook news ou watchlist depuis /discord. Admins uniquement.' },
  { id: 'lfg', label: 'Annonces LFG', hint: 'Un joueur publie ou met à jour ses dispos LFG. Admins uniquement.' },
  { id: 'pm', label: 'Messages privés', hint: 'Un message privé t’est adressé.' },
  { id: 'twitch_fav', label: 'Favoris en live', hint: 'Un joueur de tes favoris passe en live sur Twitch.' },
  { id: 'watchlist', label: 'Clés watchlist', hint: 'Nouvelle clé terminée par un perso de ta watchlist.', requires: 'notify_watchlist' },
  { id: 'news', label: 'News Wowhead', hint: 'Nouvel article publié en français sur /news.', requires: 'notify_news' }
];
const CATEGORY_IDS = new Set(ADMIN_PUSH_CATEGORIES.map((c) => c.id));

let cache = { mtimeMs: -1, data: null };

function emptyStore() {
  return { version: 1, users: {} };
}

function readStore() {
  try {
    const st = fs.statSync(PREFS_PATH);
    if (cache.data && cache.mtimeMs === st.mtimeMs) return cache.data;
    const raw = JSON.parse(fs.readFileSync(PREFS_PATH, 'utf8'));
    const data = raw && typeof raw === 'object' && raw.users && typeof raw.users === 'object'
      ? { version: 1, users: raw.users }
      : emptyStore();
    cache = { mtimeMs: st.mtimeMs, data };
    return data;
  } catch {
    return emptyStore();
  }
}

function writeStore(data) {
  const dir = path.dirname(PREFS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${PREFS_PATH}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o660 });
  fs.renameSync(tmp, PREFS_PATH);
  cache = { mtimeMs: -1, data: null };
}

/** { new_user: true, lfg: false, … }: all categories, default true. */
function getAdminPushPrefs(userId) {
  const row = readStore().users[String(Number(userId))];
  const explicit = row && row.prefs && typeof row.prefs === 'object' ? row.prefs : {};
  const out = {};
  for (const c of ADMIN_PUSH_CATEGORIES) out[c.id] = explicit[c.id] !== false;
  return out;
}

function getAdminPushPrefsUpdatedAt(userId) {
  const row = readStore().users[String(Number(userId))];
  return row && row.updatedAt ? row.updatedAt : null;
}

function setAdminPushPref(userId, category, enabled) {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) throw new Error('invalid user');
  if (!CATEGORY_IDS.has(category)) throw new Error('invalid category');
  const data = readStore();
  const next = { version: 1, users: { ...data.users } };
  const key = String(uid);
  const prev = next.users[key] && next.users[key].prefs ? next.users[key].prefs : {};
  next.users[key] = { prefs: { ...prev, [category]: Boolean(enabled) }, updatedAt: new Date().toISOString() };
  writeStore(next);
  return getAdminPushPrefs(uid);
}

function isAdminUsername(username) {
  // Username-only checks are insufficient (case collision). Prefer isAdminUser(user) with id.
  return false;
}

function userIsAdmin(user) {
  try {
    const { isAdminUser } = require('./admin-auth');
    return isAdminUser(user);
  } catch {
    return Number(user && user.id) === 1;
  }
}

/**
 * Filter applied just before a push to `userId` for `category`.
 * No admin → true (unchanged). Admin → his preference (default true). Error → true.
 */
function allowsPushForUserId(db, userId, category, user = null) {
  try {
    if (!CATEGORY_IDS.has(category)) return true;
    const u = user || (db && typeof db.getUserById === 'function' ? db.getUserById(userId) : null);
    if (!u || !userIsAdmin(u)) return true;
    return getAdminPushPrefs(u.id != null ? u.id : userId)[category] !== false;
  } catch {
    return true;
  }
}

module.exports = {
  ADMIN_PUSH_CATEGORIES,
  PREFS_PATH,
  getAdminPushPrefs,
  getAdminPushPrefsUpdatedAt,
  setAdminPushPref,
  allowsPushForUserId,
  isAdminUsername
};

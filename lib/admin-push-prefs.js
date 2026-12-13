/**
 * 2026-10-08 : préférences push de l'ADMIN (par compte admin, pas par appareil).
 *
 * /admin → section « Notifications push » : l'admin choisit, par catégorie, ce qu'il reçoit sur
 * SES appareils. Stockage serveur : data/admin-push-prefs.json (mode 600), seules les valeurs
 * explicites sont écrites ; une catégorie absente = activée (= comportement d'avant).
 *
 * Règle d'or : ne change RIEN pour les autres utilisateurs. allowsPushForUserId() renvoie
 * toujours true pour un compte non admin, et true en cas d'erreur (fail-open = comportement d'avant).
 * Les envois existants passent par ce filtre (lib/push-notifications.js,
 * lib/favorite-twitch-live-notify.js, lib/news-update-notification.js).
 */

const fs = require('fs');
const path = require('path');

const PREFS_PATH = process.env.GUEZ_ADMIN_PUSH_PREFS_PATH
  || path.join(__dirname, '../data/admin-push-prefs.json');

/** Ordre d'affichage dans /admin. Les libellés sont dans assets/i18n.js (adminPush.cat.<id>.*). */
const ADMIN_PUSH_CATEGORIES = [
  { id: 'new_user', label: 'Nouveaux comptes', hint: 'Un compte vient d’être créé (formulaire ou Battle.net). Admins uniquement.' },
  // 2026-10-27 contact-push : remplace le mail du formulaire /contact (Proton 550). Activé par défaut comme les autres.
  { id: 'contact', label: 'Nouveau message de contact', hint: 'Message reçu via /contact (pas les suspects). Seul le nom du visiteur apparaît. Admins uniquement.' },
  // 2026-10-27 perf-monitor : alerte « Latence anormale : <onglet> » (sonde serveur 5 min + mesures navigateur).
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

/** { new_user: true, lfg: false, … } : toutes les catégories, défaut true. */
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
 * Filtre appliqué juste avant un envoi push à `userId` pour `category`.
 * Non admin → true (inchangé). Admin → sa préférence (défaut true). Erreur → true.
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

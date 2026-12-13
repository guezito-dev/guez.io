/**
 * Public requests to add a Discord watchlist (timed keys) webhook.
 * Store: data/discord-watchlist-webhook-requests.json (chmod 600).
 * Admin approves on /admin/discord → addWatchlistDiscordWebhook.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  isValidDiscordWebhookUrl,
  normalizeWebhookUrl,
  addWatchlistDiscordWebhook,
  listWatchlistDiscordWebhooks,
  MAX_WEBHOOKS
} = require('./discord-watchlist-webhooks');

const REQUESTS_PATH = path.join(__dirname, '../data/discord-watchlist-webhook-requests.json');
const LABEL_MAX = 80;
const CONTACT_MAX = 120;
const USERNAME_MAX = 32;
const NOTE_MAX = 500;
const MAX_PENDING = 50;

function emptyStore() {
  return { updatedAt: null, requests: [] };
}

function newRequestId() {
  return `wlr_${crypto.randomBytes(6).toString('hex')}`;
}

function loadStore() {
  try {
    if (!fs.existsSync(REQUESTS_PATH)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(REQUESTS_PATH, 'utf8'));
    const list = Array.isArray(raw?.requests) ? raw.requests : [];
    return {
      updatedAt: raw.updatedAt || null,
      requests: list.filter((r) => r && r.id && r.url)
    };
  } catch {
    return emptyStore();
  }
}

function saveStore(store) {
  const dir = path.dirname(REQUESTS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    requests: store.requests || []
  };
  const tmp = `${REQUESTS_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, REQUESTS_PATH);
  try {
    fs.chmodSync(REQUESTS_PATH, 0o660);
  } catch {
    /* ignore */
  }
  return payload;
}

function listPendingWatchlistWebhookRequests() {
  return loadStore().requests.filter((r) => r.status === 'pending');
}

function listAllWatchlistWebhookRequests() {
  return loadStore().requests.slice();
}

function findWatchlistRequest(id) {
  const clean = String(id || '').trim();
  return loadStore().requests.find((r) => r.id === clean) || null;
}

function validatePublicWatchlistRequestBody(body) {
  const src = body && typeof body === 'object' ? body : {};
  if (src.website) throw new Error('Rejected.');
  const url = normalizeWebhookUrl(src.url);
  if (!isValidDiscordWebhookUrl(url)) {
    throw new Error('URL webhook Discord invalide. Colle l’URL complète (discord.com/api/webhooks/…).');
  }
  const label = String(src.label || src.server || '').trim().slice(0, LABEL_MAX);
  if (!label) throw new Error('Indique le nom de ton serveur Discord.');
  const contact = String(src.contact || '').trim().slice(0, CONTACT_MAX);
  if (!contact) throw new Error('Indique un contact (Discord, e-mail…).');
  const guezUsername = String(src.guezUsername || src.username || '').trim().slice(0, USERNAME_MAX);
  if (!guezUsername) throw new Error('Indique ton compte guez.io (username).');
  const note = String(src.note || '').trim().slice(0, NOTE_MAX);
  if (!note) {
    throw new Error('Indique les filtres souhaités (niveau mini, WCL, groupe Watchlist…).');
  }
  const existing = listWatchlistDiscordWebhooks();
  if (existing.some((w) => normalizeWebhookUrl(w.url) === url)) {
    throw new Error('Ce webhook watchlist est déjà enregistré.');
  }
  const pending = listPendingWatchlistWebhookRequests();
  if (pending.some((r) => normalizeWebhookUrl(r.url) === url)) {
    throw new Error('Une demande watchlist pour ce webhook est déjà en attente.');
  }
  if (pending.length >= MAX_PENDING) {
    throw new Error('Trop de demandes en attente. Réessaie plus tard ou contacte-nous.');
  }
  if (existing.length >= MAX_WEBHOOKS) {
    throw new Error('Limite de webhooks watchlist atteinte côté guez.io. Contacte-nous.');
  }
  return { url, label, contact, guezUsername, note };
}

function submitWatchlistWebhookRequest(body, meta = {}) {
  const payload = validatePublicWatchlistRequestBody(body);
  const store = loadStore();
  const row = {
    id: newRequestId(),
    status: 'pending',
    url: payload.url,
    label: payload.label,
    contact: payload.contact,
    guezUsername: payload.guezUsername,
    note: payload.note,
    createdAt: new Date().toISOString(),
    ip: meta.ip ? String(meta.ip).slice(0, 64) : null,
    userId: meta.userId || null,
    username: meta.username || null
  };
  store.requests.unshift(row);
  store.requests = store.requests.slice(0, 200);
  saveStore(store);
  return row;
}

function rejectWatchlistWebhookRequest(id, { by = null } = {}) {
  const store = loadStore();
  const row = store.requests.find((r) => r.id === String(id || '').trim());
  if (!row) throw new Error('Demande introuvable.');
  if (row.status !== 'pending') throw new Error('Cette demande n’est plus en attente.');
  row.status = 'rejected';
  row.resolvedAt = new Date().toISOString();
  row.resolvedBy = by || null;
  saveStore(store);
  return row;
}

function approveWatchlistWebhookRequest(id, { by = null } = {}) {
  const store = loadStore();
  const row = store.requests.find((r) => r.id === String(id || '').trim());
  if (!row) throw new Error('Demande introuvable.');
  if (row.status !== 'pending') throw new Error('Cette demande n’est plus en attente.');
  const added = addWatchlistDiscordWebhook({
    url: row.url,
    label: row.label,
    username: row.guezUsername,
    enabled: true
  });
  row.status = 'approved';
  row.resolvedAt = new Date().toISOString();
  row.resolvedBy = by || null;
  row.webhookId = added?.id || null;
  saveStore(store);
  return { request: row, webhook: added };
}

module.exports = {
  listPendingWatchlistWebhookRequests,
  listAllWatchlistWebhookRequests,
  findWatchlistRequest,
  submitWatchlistWebhookRequest,
  approveWatchlistWebhookRequest,
  rejectWatchlistWebhookRequest,
  validatePublicWatchlistRequestBody,
  REQUESTS_PATH,
  MAX_WEBHOOKS
};

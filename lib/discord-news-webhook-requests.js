/**
 * Public requests to add a Discord news webhook.
 * Store: data/discord-news-webhook-requests.json (chmod 600).
 * Admin approves on /admin/discord → addNewsDiscordWebhook.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  isValidDiscordWebhookUrl,
  normalizeWebhookUrl,
  addNewsDiscordWebhook,
  listNewsDiscordWebhooks,
  MAX_WEBHOOKS,
  LABEL_MAX
} = require('./news-discord-webhook');

const REQUESTS_PATH = path.join(__dirname, '../data/discord-news-webhook-requests.json');
const CONTACT_MAX = 120;
const NOTE_MAX = 400;
const MAX_PENDING = 50;

function emptyStore() {
  return { updatedAt: null, requests: [] };
}

function newRequestId() {
  return `req_${crypto.randomBytes(6).toString('hex')}`;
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

function listPendingNewsWebhookRequests() {
  return loadStore().requests.filter((r) => r.status === 'pending');
}

function listAllNewsWebhookRequests() {
  return loadStore().requests.slice();
}

function findRequest(id) {
  const clean = String(id || '').trim();
  return loadStore().requests.find((r) => r.id === clean) || null;
}

function validatePublicRequestBody(body) {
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
  const note = String(src.note || '').trim().slice(0, NOTE_MAX);
  // Public /discord form is News guez.io only (no Mamytwink / recap pickers).
  const channels = { news: true, mamytwink: false, recap: false };
  const existing = listNewsDiscordWebhooks();
  if (existing.some((w) => normalizeWebhookUrl(w.url) === url)) {
    throw new Error('Ce webhook est déjà enregistré.');
  }
  const pending = listPendingNewsWebhookRequests();
  if (pending.some((r) => normalizeWebhookUrl(r.url) === url)) {
    throw new Error('Une demande pour ce webhook est déjà en attente.');
  }
  if (pending.length >= MAX_PENDING) {
    throw new Error('Trop de demandes en attente. Réessaie plus tard ou contacte-nous.');
  }
  if (existing.length >= MAX_WEBHOOKS) {
    throw new Error('Limite de webhooks atteinte côté guez.io. Contacte-nous.');
  }
  return { url, label, contact, note, channels };
}

function submitNewsWebhookRequest(body, meta = {}) {
  const payload = validatePublicRequestBody(body);
  const store = loadStore();
  const row = {
    id: newRequestId(),
    status: 'pending',
    url: payload.url,
    label: payload.label,
    contact: payload.contact,
    note: payload.note,
    channels: payload.channels,
    createdAt: new Date().toISOString(),
    ip: meta.ip ? String(meta.ip).slice(0, 64) : null,
    userId: meta.userId || null,
    username: meta.username || null
  };
  store.requests.unshift(row);
  // Keep last 200 rows (pending + history)
  store.requests = store.requests.slice(0, 200);
  saveStore(store);
  return row;
}

function rejectNewsWebhookRequest(id, { by = null } = {}) {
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

function approveNewsWebhookRequest(id, { by = null } = {}) {
  const store = loadStore();
  const row = store.requests.find((r) => r.id === String(id || '').trim());
  if (!row) throw new Error('Demande introuvable.');
  if (row.status !== 'pending') throw new Error('Cette demande n’est plus en attente.');
  const added = addNewsDiscordWebhook({
    url: row.url,
    label: row.label,
    channels: row.channels
  });
  row.status = 'approved';
  row.resolvedAt = new Date().toISOString();
  row.resolvedBy = by || null;
  row.webhookId = added?.id || null;
  saveStore(store);
  return { request: row, webhook: added };
}

module.exports = {
  listPendingNewsWebhookRequests,
  listAllNewsWebhookRequests,
  findRequest,
  submitNewsWebhookRequest,
  approveNewsWebhookRequest,
  rejectNewsWebhookRequest,
  validatePublicRequestBody,
  REQUESTS_PATH
};

/**
 * Extra Discord webhooks for watchlist timed keys (besides Blue TEAM env URL).
 * Store: data/discord-watchlist-webhooks.json
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { normalizeSettings, DEFAULTS } = require('./discord-watchlist-filters');

const WEBHOOKS_PATH = path.join(__dirname, '../data/discord-watchlist-webhooks.json');
const MAX_WEBHOOKS = 20;
const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{10,25}\/[A-Za-z0-9_-]{20,}$/;

function normalizeWebhookUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

function isValidDiscordWebhookUrl(url) {
  return DISCORD_WEBHOOK_RE.test(normalizeWebhookUrl(url));
}

function newWebhookId() {
  return `wl_${crypto.randomBytes(6).toString('hex')}`;
}

function emptyStore() {
  return { updatedAt: null, webhooks: [] };
}

function destSettingsFromRaw(raw) {
  const s = normalizeSettings({
    ...DEFAULTS,
    enabled: raw?.enabled !== false,
    username: raw?.username,
    groupId: raw?.groupId,
    minLevel: raw?.minLevel,
    maxLevel: raw?.maxLevel,
    wclMode: raw?.wclMode,
    wclDeferMinutes: raw?.wclDeferMinutes,
    includeDeaths: raw?.includeDeaths,
    maxDeaths: raw?.maxDeaths
  });
  return {
    enabled: s.enabled,
    username: s.username,
    groupId: s.groupId,
    minLevel: s.minLevel,
    maxLevel: s.maxLevel,
    wclMode: s.wclMode,
    wclDeferMinutes: s.wclDeferMinutes,
    includeDeaths: s.includeDeaths,
    maxDeaths: s.maxDeaths
  };
}

function normalizeHook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const url = normalizeWebhookUrl(raw.url);
  if (!isValidDiscordWebhookUrl(url)) return null;
  const settings = destSettingsFromRaw(raw);
  return {
    id: String(raw.id || newWebhookId()),
    url,
    label: String(raw.label || '').trim().slice(0, 80),
    ...settings
  };
}

function loadStore() {
  try {
    if (!fs.existsSync(WEBHOOKS_PATH)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(WEBHOOKS_PATH, 'utf8'));
    const webhooks = Array.isArray(raw.webhooks)
      ? raw.webhooks.map(normalizeHook).filter(Boolean)
      : [];
    return { updatedAt: raw.updatedAt || null, webhooks };
  } catch {
    return emptyStore();
  }
}

function saveStore(webhooks) {
  const dir = path.dirname(WEBHOOKS_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    webhooks
  };
  const tmp = `${WEBHOOKS_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, WEBHOOKS_PATH);
  try { fs.chmodSync(WEBHOOKS_PATH, 0o660); } catch { /* ignore */ }
  return payload;
}

function listWatchlistDiscordWebhooks() {
  return loadStore().webhooks;
}

function getWatchlistDiscordWebhook(id) {
  const key = String(id || '');
  return listWatchlistDiscordWebhooks().find((w) => w.id === key) || null;
}

function addWatchlistDiscordWebhook(input) {
  const store = loadStore();
  if (store.webhooks.length >= MAX_WEBHOOKS) {
    throw new Error('Limite de webhooks watchlist atteinte');
  }
  const hook = normalizeHook({ ...input, id: newWebhookId() });
  if (!hook) throw new Error('URL Discord webhook invalide');
  store.webhooks.push(hook);
  saveStore(store.webhooks);
  return hook;
}

function updateWatchlistDiscordWebhook(id, input) {
  const store = loadStore();
  const idx = store.webhooks.findIndex((w) => w.id === String(id || ''));
  if (idx < 0) throw new Error('Webhook watchlist introuvable');
  const hook = normalizeHook({ ...store.webhooks[idx], ...input, id: store.webhooks[idx].id });
  if (!hook) throw new Error('URL Discord webhook invalide');
  store.webhooks[idx] = hook;
  saveStore(store.webhooks);
  return hook;
}

function deleteWatchlistDiscordWebhook(id) {
  const store = loadStore();
  const next = store.webhooks.filter((w) => w.id !== String(id || ''));
  if (next.length === store.webhooks.length) throw new Error('Webhook watchlist introuvable');
  saveStore(next);
}

function parseWatchlistWebhookForm(body) {
  const b = body || {};
  return {
    url: b.url,
    label: b.label,
    enabled: b.enabled === '1' || b.enabled === 'on',
    username: b.username,
    groupId: b.groupId,
    minLevel: b.minLevel,
    maxLevel: b.maxLevel,
    wclMode: b.wclMode,
    wclDeferMinutes: b.wclDeferMinutes,
    includeDeaths: b.includeDeaths === '1' || b.includeDeaths === 'on',
    maxDeaths: b.maxDeaths
  };
}

module.exports = {
  MAX_WEBHOOKS,
  normalizeWebhookUrl,
  isValidDiscordWebhookUrl,
  listWatchlistDiscordWebhooks,
  getWatchlistDiscordWebhook,
  addWatchlistDiscordWebhook,
  updateWatchlistDiscordWebhook,
  deleteWatchlistDiscordWebhook,
  parseWatchlistWebhookForm,
  destSettingsFromRaw
};

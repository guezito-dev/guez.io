/**
 * Admin-pinned /news articles.
 * Kept outside wow-news.json so the Wowhead cron cannot wipe pins.
 */

const fs = require('fs');
const path = require('path');

const PINS_PATH = path.join(__dirname, '../data/news-pins.json');
const MAX_PINS = 5;
const MAX_PIN_TITLE = 160;
const ID_RE = /^\d{4,12}$/;

function emptyStore() {
  return { updatedAt: null, pins: [] };
}

function normalizeId(raw) {
  const id = String(raw || '').trim();
  return ID_RE.test(id) ? id : '';
}

function normalizePinTitle(raw) {
  const t = String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  return t.slice(0, MAX_PIN_TITLE);
}

function loadNewsPinsStore(storePath = PINS_PATH) {
  try {
    if (!fs.existsSync(storePath)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    const list = Array.isArray(raw?.pins)
      ? raw.pins
      : Array.isArray(raw?.ids)
        ? raw.ids.map((id) => ({ id, pinnedAt: null, pinnedBy: null }))
        : [];
    const seen = new Set();
    const pins = [];
    for (const item of list) {
      const id = normalizeId(item?.id ?? item);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      pins.push({
        id,
        pinnedAt: item?.pinnedAt || null,
        pinnedBy: String(item?.pinnedBy || '').trim().slice(0, 40) || null,
        title: normalizePinTitle(item?.title)
      });
      if (pins.length >= MAX_PINS) break;
    }
    return { updatedAt: raw?.updatedAt || null, pins };
  } catch {
    return emptyStore();
  }
}

function saveNewsPinsStore(store, storePath = PINS_PATH) {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    pins: (store.pins || []).slice(0, MAX_PINS).map((p) => {
      const title = normalizePinTitle(p.title);
      const row = {
        id: p.id,
        pinnedAt: p.pinnedAt || null,
        pinnedBy: p.pinnedBy || null
      };
      if (title) row.title = title;
      return row;
    })
  };
  const tmp = `${storePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  try { fs.chmodSync(tmp, 0o660); } catch { /* 2b : tmp laissé par l'autre uid */ }
  fs.renameSync(tmp, storePath);
  try {
    fs.chmodSync(storePath, 0o660);
  } catch {
    /* ignore */
  }
  return payload;
}

function listPinnedIds(store = loadNewsPinsStore()) {
  return (store.pins || []).map((p) => p.id);
}

function isPinned(id, store = loadNewsPinsStore()) {
  const key = normalizeId(id);
  return Boolean(key && (store.pins || []).some((p) => p.id === key));
}

function setPinned(id, { pinned = true, username = null, title } = {}, storePath = PINS_PATH) {
  const key = normalizeId(id);
  if (!key) throw new Error('Invalid article id');
  const store = loadNewsPinsStore(storePath);
  const existing = (store.pins || []).find((p) => p.id === key);
  const rest = (store.pins || []).filter((p) => p.id !== key);
  if (pinned) {
    const nextTitle = title !== undefined
      ? normalizePinTitle(title)
      : (existing?.title || null);
    store.pins = [
      {
        id: key,
        pinnedAt: new Date().toISOString(),
        pinnedBy: String(username || '').trim().slice(0, 40) || null,
        title: nextTitle
      },
      ...rest
    ].slice(0, MAX_PINS);
  } else {
    store.pins = rest;
  }
  return saveNewsPinsStore(store, storePath);
}

function setPinnedTitle(id, title, { username = null } = {}, storePath = PINS_PATH) {
  const key = normalizeId(id);
  if (!key) throw new Error('Invalid article id');
  const store = loadNewsPinsStore(storePath);
  const pin = (store.pins || []).find((p) => p.id === key);
  if (!pin) throw new Error('Not pinned');
  pin.title = normalizePinTitle(title);
  if (username) {
    pin.pinnedBy = String(username).trim().slice(0, 40) || pin.pinnedBy;
  }
  return saveNewsPinsStore(store, storePath);
}

module.exports = {
  PINS_PATH,
  MAX_PINS,
  MAX_PIN_TITLE,
  loadNewsPinsStore,
  saveNewsPinsStore,
  listPinnedIds,
  isPinned,
  setPinned,
  setPinnedTitle,
  normalizeId,
  normalizePinTitle
};

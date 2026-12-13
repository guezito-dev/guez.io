/**
 * Admin-managed FR region exceptions: EU players on non-FR realms who should
 * appear on FR leaderboards (e.g. EN-realm mains who are French).
 * Kept outside config/regions.js so guezio can add/remove without code edits.
 */

const fs = require('fs');
const path = require('path');
const { canonicalRealmSlug } = require('./realm-slug');

const STORE_PATH = path.join(__dirname, '../data/fr-region-exceptions.json');
const MAX_ENTRIES = 200;
const MAX_NOTE = 120;

function emptyStore() {
  return { updatedAt: null, entries: [] };
}

function normalizeName(name) {
  return String(name || '')
    .replace(/-\d+$/, '')
    .toLowerCase()
    .trim();
}

function exceptionKey(name, realm) {
  const n = normalizeName(name);
  const r = canonicalRealmSlug(realm);
  if (!n || !r) return '';
  return `${n}-${r}`;
}

/** Accent-stripped name variant so "Héléna" / "Helena" both match. */
function exceptionKeyFold(name, realm) {
  const n = normalizeName(name)
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  const r = canonicalRealmSlug(realm);
  if (!n || !r) return '';
  return `${n}-${r}`;
}

function sanitizeBoards(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const b of raw) {
    const id = String(b || '').trim().toLowerCase();
    if (!id || !/^[a-z0-9-]{2,40}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 8) break;
  }
  return out;
}

function normalizeEntry(raw) {
  const name = String(raw?.name || '').trim().slice(0, 48);
  const realm = String(raw?.realm || '')
    .trim()
    .toLowerCase()
    .slice(0, 64);
  const key = exceptionKey(name, realm);
  if (!key) return null;
  const note = String(raw?.note || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NOTE);
  return {
    key,
    name,
    realm: realm.replace(/\s+/g, '-'),
    boards: sanitizeBoards(raw?.boards),
    note: note || null,
    addedAt: raw?.addedAt || null,
    addedBy: String(raw?.addedBy || '').trim().slice(0, 40) || null
  };
}

function loadFrRegionExceptionsStore(storePath = STORE_PATH) {
  try {
    if (!fs.existsSync(storePath)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    const list = Array.isArray(raw?.entries) ? raw.entries : [];
    const seen = new Set();
    const entries = [];
    for (const item of list) {
      const entry = normalizeEntry(item);
      if (!entry || seen.has(entry.key)) continue;
      seen.add(entry.key);
      entries.push(entry);
      if (entries.length >= MAX_ENTRIES) break;
    }
    return { updatedAt: raw?.updatedAt || null, entries };
  } catch {
    return emptyStore();
  }
}

function saveFrRegionExceptionsStore(store, storePath = STORE_PATH) {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    entries: (store.entries || []).slice(0, MAX_ENTRIES).map((e) => {
      const entry = normalizeEntry(e);
      if (!entry) return null;
      const row = {
        key: entry.key,
        name: entry.name,
        realm: entry.realm,
        boards: entry.boards,
        addedAt: entry.addedAt || null,
        addedBy: entry.addedBy || null
      };
      if (entry.note) row.note = entry.note;
      return row;
    }).filter(Boolean)
  };
  const tmp = `${storePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  try { fs.chmodSync(tmp, 0o660); } catch { /* 2b : tmp laissé par l'autre uid */ }
  fs.renameSync(tmp, storePath);
  return payload;
}

function addFrRegionException({ name, realm, boards, note }, meta = {}, storePath = STORE_PATH) {
  const entry = normalizeEntry({ name, realm, boards, note });
  if (!entry) throw new Error('Nom et royaume requis (ex. Yursh / sylvanas)');
  const store = loadFrRegionExceptionsStore(storePath);
  if (store.entries.some((e) => e.key === entry.key)) {
    throw new Error(`Déjà présent : ${entry.name}-${entry.realm}`);
  }
  if (store.entries.length >= MAX_ENTRIES) {
    throw new Error(`Limite atteinte (${MAX_ENTRIES})`);
  }
  entry.addedAt = new Date().toISOString();
  entry.addedBy = String(meta.username || meta.addedBy || '').trim().slice(0, 40) || null;
  store.entries.push(entry);
  saveFrRegionExceptionsStore(store, storePath);
  return entry;
}

function removeFrRegionException(keyOrNameRealm, storePath = STORE_PATH) {
  const raw = String(keyOrNameRealm || '').trim();
  if (!raw) throw new Error('Clé manquante');
  const store = loadFrRegionExceptionsStore(storePath);
  const before = store.entries.length;
  store.entries = store.entries.filter((e) => e.key !== raw.toLowerCase());
  if (store.entries.length === before) {
    // Allow "Name/realm" form
    const m = raw.match(/^(.+?)[\/\s]+(.+)$/);
    if (m) {
      const k = exceptionKey(m[1], m[2]);
      store.entries = store.entries.filter((e) => e.key !== k);
    }
  }
  if (store.entries.length === before) throw new Error('Exception introuvable');
  saveFrRegionExceptionsStore(store, storePath);
  return true;
}

/** All keys the updater / client should treat as FR exceptions (static + dynamic). */
function mergeExceptionKeys(staticKeys = [], storePath = STORE_PATH) {
  const set = new Set();
  const add = (nameOrKey, realm) => {
    if (realm != null) {
      const k = exceptionKey(nameOrKey, realm);
      const kf = exceptionKeyFold(nameOrKey, realm);
      if (k) set.add(k);
      if (kf) set.add(kf);
      return;
    }
    const key = String(nameOrKey || '').toLowerCase().trim();
    if (!key) return;
    set.add(key);
    // If key looks like name-realm, also add folded name form
    const dash = key.indexOf('-');
    if (dash > 0) {
      const n = key.slice(0, dash);
      const r = key.slice(dash + 1);
      const kf = exceptionKeyFold(n, r);
      if (kf) set.add(kf);
    }
  };
  for (const k of staticKeys) add(k);
  const store = loadFrRegionExceptionsStore(storePath);
  for (const e of store.entries) add(e.name, e.realm);
  return [...set];
}

function loadFrRegionExceptionSeeds(storePath = STORE_PATH) {
  return loadFrRegionExceptionsStore(storePath).entries.map((e) => ({
    name: e.name,
    realm: e.realm,
    boards: e.boards || []
  }));
}

module.exports = {
  STORE_PATH,
  MAX_ENTRIES,
  exceptionKey,
  loadFrRegionExceptionsStore,
  saveFrRegionExceptionsStore,
  addFrRegionException,
  removeFrRegionException,
  mergeExceptionKeys,
  loadFrRegionExceptionSeeds
};

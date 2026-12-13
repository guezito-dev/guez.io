/**
 * Durable per-user memory of watchlist runs already notified (Discord / push).
 *
 * Dedup used to compare only the previous recent-keys snapshot. When a run
 * temporarily vanished (RIO timeout, partial collect, OUTPUT_LIMIT churn,
 * concurrent refresh) then reappeared inside the lookback window, the same
 * keystone_run_id was notified again hours later.
 *
 * This store keeps claimed IDs across snapshots so each channel sends once.
 */

const fs = require('fs');
const path = require('path');

const CHANNELS = Object.freeze(['discord', 'push']);
/** Keep IDs a bit longer than the 20-day watchlist window. */
const RETAIN_MS = 25 * 24 * 60 * 60 * 1000;
const LOCK_WAIT_MS = 8000;
const LOCK_POLL_MS = 40;

function storePath(dataDir, userId) {
  return path.join(dataDir, `user_${userId}_watchlist_notified_runs.json`);
}

function lockPath(dataDir, userId) {
  return path.join(dataDir, `user_${userId}_watchlist_notified_runs.lock`);
}

function emptyStore() {
  return {
    updatedAt: new Date().toISOString(),
    discord: {},
    push: {},
    discordDests: {}
  };
}

function copyRunMap(src, dest, fallbackAt) {
  if (!src || typeof src !== 'object') return;
  for (const [id, meta] of Object.entries(src)) {
    if (!id) continue;
    if (meta && typeof meta === 'object') {
      dest[String(id)] = {
        notifiedAt: meta.notifiedAt || fallbackAt,
        completedAt: meta.completedAt || null
      };
    } else if (typeof meta === 'string') {
      dest[String(id)] = { notifiedAt: meta, completedAt: null };
    }
  }
}

function normalizeStore(raw) {
  const store = emptyStore();
  if (!raw || typeof raw !== 'object') return store;
  if (raw.updatedAt) store.updatedAt = String(raw.updatedAt);
  for (const channel of CHANNELS) {
    copyRunMap(raw[channel], store[channel], store.updatedAt);
  }
  if (raw.discordDests && typeof raw.discordDests === 'object') {
    for (const [destId, bucket] of Object.entries(raw.discordDests)) {
      if (!destId) continue;
      store.discordDests[destId] = {};
      copyRunMap(bucket, store.discordDests[destId], store.updatedAt);
    }
  }
  return store;
}

function readStoreUnlocked(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return normalizeStore(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

function writeStoreUnlocked(file, store) {
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    discord: store.discord || {},
    push: store.push || {},
    discordDests: store.discordDests || {}
  };
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  // 2026-10-25 security-fixes: tmp+rename replaces the inode, so the tmp file must be created 0600.
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o660 });
  fs.renameSync(tmp, file);
}

function pruneChannel(map, nowMs) {
  const out = {};
  for (const [id, meta] of Object.entries(map || {})) {
    const notifiedAt = meta?.notifiedAt ? new Date(meta.notifiedAt).getTime() : NaN;
    const completedAt = meta?.completedAt ? new Date(meta.completedAt).getTime() : NaN;
    const anchor = Number.isFinite(completedAt)
      ? completedAt
      : (Number.isFinite(notifiedAt) ? notifiedAt : nowMs);
    if (nowMs - anchor > RETAIN_MS) continue;
    out[id] = {
      notifiedAt: meta?.notifiedAt || new Date(nowMs).toISOString(),
      completedAt: meta?.completedAt || null
    };
  }
  return out;
}

function pruneStore(store) {
  const nowMs = Date.now();
  const discordDests = {};
  for (const [destId, bucket] of Object.entries(store.discordDests || {})) {
    discordDests[destId] = pruneChannel(bucket, nowMs);
  }
  return {
    updatedAt: new Date().toISOString(),
    discord: pruneChannel(store.discord, nowMs),
    push: pruneChannel(store.push, nowMs),
    discordDests
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Exclusive lock around store read-modify-write (cron + live refresh).
 * @template T
 * @param {string} dataDir
 * @param {number|string} userId
 * @param {() => T | Promise<T>} fn
 * @returns {Promise<T>}
 */
async function withStoreLock(dataDir, userId, fn) {
  const lockFile = lockPath(dataDir, userId);
  const dir = path.dirname(lockFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const started = Date.now();
  let fd;
  while (true) {
    try {
      fd = fs.openSync(lockFile, 'wx');
      break;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      // Stale lock (crashed process): reclaim after timeout window.
      try {
        const st = fs.statSync(lockFile);
        if (Date.now() - st.mtimeMs > LOCK_WAIT_MS) {
          fs.unlinkSync(lockFile);
          continue;
        }
      } catch { /* retry */ }
      if (Date.now() - started > LOCK_WAIT_MS) {
        throw new Error(`watchlist notified-runs lock timeout user=${userId}`);
      }
      await sleep(LOCK_POLL_MS);
    }
  }

  try {
    return await fn();
  } finally {
    try { fs.closeSync(fd); } catch { /* ignore */ }
    try { fs.unlinkSync(lockFile); } catch { /* ignore */ }
  }
}

function extractRunIdMeta(payload) {
  /** @type {Map<string, string|null>} */
  const map = new Map();
  for (const item of payload?.runs || []) {
    const id = item?.run?.keystone_run_id;
    if (id == null || id === '') continue;
    const completed = item?.run?.completed_at || item?.run?.completedAt || null;
    map.set(String(id), completed ? String(completed) : null);
  }
  return map;
}

/**
 * Ensure store exists. First create: seed both channels from previous snapshot
 * so we never re-notify runs already present before durable memory existed.
 * @returns {object} store
 */
function ensureStoreSeededUnlocked(dataDir, userId, previousPayload) {
  const file = storePath(dataDir, userId);
  const existing = readStoreUnlocked(file);
  if (existing) return pruneStore(existing);

  const store = emptyStore();
  const now = store.updatedAt;
  for (const [id, completedAt] of extractRunIdMeta(previousPayload)) {
    store.discord[id] = { notifiedAt: now, completedAt };
    store.push[id] = { notifiedAt: now, completedAt };
  }
  writeStoreUnlocked(file, store);
  return store;
}

/**
 * Mark run IDs as notified for a channel; return only IDs that were newly claimed.
 * @param {string} dataDir
 * @param {number|string} userId
 * @param {'discord'|'push'} channel
 * @param {Array<{ id: string, completedAt?: string|null }>} runMetas
 * @param {object|null} previousPayload used to seed on first run
 * @param {string|null} [destId] extra Discord webhook dest (independent claims)
 * @returns {Promise<Set<string>>}
 */
async function claimNotifiedRunIds(dataDir, userId, channel, runMetas, previousPayload = null, destId = null) {
  if (!CHANNELS.includes(channel)) {
    throw new Error(`unknown notify channel: ${channel}`);
  }
  const metas = (runMetas || [])
    .map((m) => ({
      id: String(m?.id || '').trim(),
      completedAt: m?.completedAt ? String(m.completedAt) : null
    }))
    .filter((m) => m.id);
  if (!metas.length) return new Set();

  return withStoreLock(dataDir, userId, () => {
    const file = storePath(dataDir, userId);
    let store = ensureStoreSeededUnlocked(dataDir, userId, previousPayload);
    store = pruneStore(store);

    const claimed = new Set();
    const now = new Date().toISOString();
    let bucket;
    if (channel === 'discord' && destId && destId !== 'legacy') {
      if (!store.discordDests) store.discordDests = {};
      if (!store.discordDests[destId]) store.discordDests[destId] = {};
      bucket = store.discordDests[destId];
    } else {
      bucket = store[channel] || (store[channel] = {});
    }

    for (const meta of metas) {
      if (bucket[meta.id]) continue;
      bucket[meta.id] = {
        notifiedAt: now,
        completedAt: meta.completedAt
      };
      claimed.add(meta.id);
    }

    writeStoreUnlocked(file, store);
    return claimed;
  });
}

/**
 * Seed / refresh durable memory from a payload without claiming "new" notifications.
 * Used at deploy time so currently known runs never re-fire.
 */
async function seedNotifiedRunsFromPayload(dataDir, userId, payload, channels = CHANNELS) {
  const metas = [...extractRunIdMeta(payload).entries()].map(([id, completedAt]) => ({
    id,
    completedAt
  }));
  if (!metas.length) {
    await withStoreLock(dataDir, userId, () => {
      ensureStoreSeededUnlocked(dataDir, userId, payload || { runs: [] });
    });
    return { seeded: 0 };
  }

  return withStoreLock(dataDir, userId, () => {
    const file = storePath(dataDir, userId);
    let store = readStoreUnlocked(file) || emptyStore();
    store = pruneStore(store);
    const now = new Date().toISOString();
    let seeded = 0;
    for (const channel of channels) {
      if (!CHANNELS.includes(channel)) continue;
      const bucket = store[channel] || (store[channel] = {});
      for (const meta of metas) {
        if (bucket[meta.id]) continue;
        bucket[meta.id] = { notifiedAt: now, completedAt: meta.completedAt };
        seeded += 1;
      }
    }
    writeStoreUnlocked(file, store);
    return { seeded };
  });
}

function isRunNotified(dataDir, userId, channel, runId) {
  const store = readStoreUnlocked(storePath(dataDir, userId));
  if (!store) return false;
  return Boolean(store[channel]?.[String(runId)]);
}

/**
 * Drop claims so a later cron can retry after a failed delivery (e.g. dead push endpoint).
 * @param {string} dataDir
 * @param {number|string} userId
 * @param {'discord'|'push'} channel
 * @param {Iterable<string>} runIds
 * @returns {Promise<number>} number of ids released
 */
async function releaseNotifiedRunIds(dataDir, userId, channel, runIds) {
  if (!CHANNELS.includes(channel)) {
    throw new Error(`unknown notify channel: ${channel}`);
  }
  const ids = [...new Set([...(runIds || [])].map((id) => String(id || '').trim()).filter(Boolean))];
  if (!ids.length) return 0;

  return withStoreLock(dataDir, userId, () => {
    const file = storePath(dataDir, userId);
    const store = readStoreUnlocked(file);
    if (!store) return 0;
    const bucket = store[channel];
    if (!bucket) return 0;
    let released = 0;
    for (const id of ids) {
      if (!bucket[id]) continue;
      delete bucket[id];
      released += 1;
    }
    if (released) writeStoreUnlocked(file, pruneStore(store));
    return released;
  });
}

module.exports = {
  CHANNELS,
  RETAIN_MS,
  storePath,
  claimNotifiedRunIds,
  releaseNotifiedRunIds,
  seedNotifiedRunsFromPayload,
  isRunNotified,
  extractRunIdMeta
};

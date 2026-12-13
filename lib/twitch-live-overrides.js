/**
 * Admin-managed Twitch marquee primary characters + manual handle links.
 * Complements the static maps in lib/twitch-handles.js so guezio can assign
 * Season 2 mains from /admin/streamers without code edits.
 */

const fs = require('fs');
const path = require('path');
const { canonicalRealmSlug, resolveApiRealmSlug } = require('./realm-slug');
const { normalizeTwitchHandle } = require('./twitch-live');
const {
  fetchCharacterProfile,
  extractSeasonScore,
  classIdFromProfile
} = require('./player-profile');
const { SPEC_META, CLASS_NAMES, resolveSpecIdByNames } = require('./spec-meta');
const { SEASON } = require('../config/seasons');

const STORE_PATH = path.join(__dirname, '../data/twitch-live-overrides.json');
const MAX_ENTRIES = 200;
const MAX_NOTE = 120;

function emptyStore() {
  return { updatedAt: null, primaries: {}, manualHandles: {} };
}

function normalizeHandle(handle) {
  return normalizeTwitchHandle(handle) || '';
}

/** Twitch logins: 4 to 25 chars, letters, digits, underscore. */
const TWITCH_HANDLE_RE = /^[a-z0-9_]{4,25}$/;
const TWITCH_URL_RESERVED = new Set([
  'directory', 'downloads', 'jobs', 'p', 'settings', 'subscriptions', 'videos', 'wallet'
]);

/**
 * Accept a bare login, @login, or a twitch.tv profile URL.
 * Returns a lowercase handle, or null when the input is empty or not a login.
 */
function parseTwitchHandleInput(raw) {
  let value = String(raw || '').trim();
  if (!value) return null;
  value = value.replace(/\s+/g, '');

  const withProto = /^https?:\/\//i.test(value)
    ? value
    : (/^(?:www\.|m\.)?twitch\.tv\//i.test(value) ? `https://${value.replace(/^(?:www\.|m\.)/i, '')}` : null);
  if (withProto) {
    let url;
    try {
      url = new URL(withProto);
    } catch {
      return null;
    }
    const host = url.hostname.replace(/^(?:www|m)\./, '').toLowerCase();
    if (host !== 'twitch.tv') return null;
    const seg = (url.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
    if (!seg || TWITCH_URL_RESERVED.has(seg)) return null;
    value = seg;
  }

  value = value.replace(/^@+/, '').split(/[/?#]/)[0];
  const handle = normalizeTwitchHandle(value);
  if (!handle || !TWITCH_HANDLE_RE.test(handle)) return null;
  return handle;
}

function leaderboardPlayerKey(name, realm) {
  return `${String(name || '').toLowerCase().trim()}-${String(realm || '').toLowerCase().trim()}`;
}

function sanitizePrimary(raw) {
  const name = String(raw?.name || '').trim().slice(0, 48);
  const realm = String(raw?.realm || '').trim().slice(0, 64);
  if (!name || !realm) return null;
  const out = {
    name,
    realm,
    realmSlug: resolveApiRealmSlug(realm) || canonicalRealmSlug(realm) || null
  };
  if (raw?.className) out.className = String(raw.className).trim().slice(0, 40);
  if (raw?.specName) out.specName = String(raw.specName).trim().slice(0, 40);
  if (raw?.specIcon) out.specIcon = String(raw.specIcon).trim().slice(0, 240);
  const classId = Number(raw?.classId);
  if (Number.isFinite(classId) && classId >= 1 && classId <= 13) out.classId = classId;
  const score = Number(raw?.score);
  if (Number.isFinite(score) && score >= 0) out.score = score;
  if (Array.isArray(raw?.boards)) {
    out.boards = raw.boards
      .map((b) => String(b || '').trim().toLowerCase())
      .filter((b) => /^[a-z0-9-]{2,40}$/.test(b))
      .slice(0, 8);
  }
  return out;
}

function sanitizeNote(raw) {
  return String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NOTE) || null;
}

function normalizePrimaryEntry(handle, raw) {
  const key = normalizeHandle(handle);
  if (!key) return null;
  const primary = sanitizePrimary(raw?.primary || raw);
  if (!primary) return null;
  return {
    handle: key,
    primary,
    displayName: String(raw?.displayName || primary.name).trim().slice(0, 48) || primary.name,
    note: sanitizeNote(raw?.note),
    addedAt: raw?.addedAt || null,
    addedBy: String(raw?.addedBy || '').trim().slice(0, 40) || null,
    updatedAt: raw?.updatedAt || null
  };
}

function loadTwitchLiveOverridesStore(storePath = STORE_PATH) {
  try {
    if (!fs.existsSync(storePath)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    const primaries = {};
    const src = raw?.primaries && typeof raw.primaries === 'object' ? raw.primaries : {};
    for (const [handle, entry] of Object.entries(src)) {
      const normalized = normalizePrimaryEntry(handle, entry);
      if (!normalized) continue;
      primaries[normalized.handle] = normalized;
      if (Object.keys(primaries).length >= MAX_ENTRIES) break;
    }
    const manualHandles = {};
    const mh = raw?.manualHandles && typeof raw.manualHandles === 'object' ? raw.manualHandles : {};
    for (const [playerKey, handle] of Object.entries(mh)) {
      const k = String(playerKey || '').toLowerCase().trim();
      const h = normalizeHandle(handle);
      if (!k || !h) continue;
      manualHandles[k] = h;
    }
    return {
      updatedAt: raw?.updatedAt || null,
      primaries,
      manualHandles
    };
  } catch {
    return emptyStore();
  }
}

function saveTwitchLiveOverridesStore(store, storePath = STORE_PATH) {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const primaries = {};
  for (const entry of Object.values(store.primaries || {})) {
    const normalized = normalizePrimaryEntry(entry.handle, entry);
    if (!normalized) continue;
    primaries[normalized.handle] = {
      handle: normalized.handle,
      primary: normalized.primary,
      displayName: normalized.displayName,
      note: normalized.note,
      addedAt: normalized.addedAt,
      addedBy: normalized.addedBy,
      updatedAt: normalized.updatedAt
    };
  }
  const manualHandles = {};
  for (const [k, h] of Object.entries(store.manualHandles || {})) {
    const key = String(k || '').toLowerCase().trim();
    const handle = normalizeHandle(h);
    if (!key || !handle) continue;
    manualHandles[key] = handle;
  }
  const payload = {
    updatedAt: new Date().toISOString(),
    primaries,
    manualHandles
  };
  const tmp = `${storePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  try { fs.chmodSync(tmp, 0o660); } catch { /* 2b : tmp laissé par l'autre uid */ }
  fs.renameSync(tmp, storePath);
  return payload;
}

function getDynamicPrimaryOverride(handle, storePath = STORE_PATH) {
  const key = normalizeHandle(handle);
  if (!key) return null;
  const store = loadTwitchLiveOverridesStore(storePath);
  return store.primaries[key] || null;
}

function listDynamicPrimaryOverrides(storePath = STORE_PATH) {
  const store = loadTwitchLiveOverridesStore(storePath);
  return Object.values(store.primaries).sort((a, b) =>
    String(a.handle).localeCompare(String(b.handle), 'fr')
  );
}

function getDynamicManualHandleMap(storePath = STORE_PATH) {
  return { ...loadTwitchLiveOverridesStore(storePath).manualHandles };
}

function setPrimaryOverride({ handle, name, realm, displayName, note, primaryMeta }, meta = {}, storePath = STORE_PATH) {
  const key = normalizeHandle(handle);
  if (!key) throw new Error('Handle Twitch requis');
  const primary = sanitizePrimary({ name, realm, ...(primaryMeta || {}) });
  if (!primary) throw new Error('Nom et royaume requis (ex. Kolle / Khaz Modan)');

  const store = loadTwitchLiveOverridesStore(storePath);
  const prev = store.primaries[key];
  const now = new Date().toISOString();
  const entry = {
    handle: key,
    primary,
    displayName: String(displayName || primary.name).trim().slice(0, 48) || primary.name,
    note: sanitizeNote(note),
    addedAt: prev?.addedAt || now,
    addedBy: prev?.addedBy
      || String(meta.username || meta.addedBy || '').trim().slice(0, 40)
      || null,
    updatedAt: now
  };
  store.primaries[key] = entry;

  // Link the assigned character → Twitch so marquee / cache resolve the handle.
  const playerKey = leaderboardPlayerKey(primary.name, primary.realm);
  store.manualHandles[playerKey] = key;
  if (primary.realmSlug && primary.realmSlug !== String(primary.realm).toLowerCase()) {
    store.manualHandles[leaderboardPlayerKey(primary.name, primary.realmSlug)] = key;
  }

  saveTwitchLiveOverridesStore(store, storePath);
  return entry;
}

function removePrimaryOverride(handle, storePath = STORE_PATH) {
  const key = normalizeHandle(handle);
  if (!key) throw new Error('Handle Twitch requis');
  const store = loadTwitchLiveOverridesStore(storePath);
  if (!store.primaries[key]) throw new Error(`Override introuvable : ${key}`);
  const removed = store.primaries[key];
  delete store.primaries[key];
  // Drop manual links that pointed at this handle for the removed primary only.
  const primaryKey = leaderboardPlayerKey(removed.primary?.name, removed.primary?.realm);
  const primarySlugKey = removed.primary?.realmSlug
    ? leaderboardPlayerKey(removed.primary.name, removed.primary.realmSlug)
    : null;
  for (const [pk, h] of Object.entries(store.manualHandles)) {
    if (h !== key) continue;
    if (pk === primaryKey || pk === primarySlugKey) delete store.manualHandles[pk];
  }
  saveTwitchLiveOverridesStore(store, storePath);
  return removed;
}

/**
 * Full admin assign: RIO lookup → override store → discovery store → boards →
 * aside purge → twitch cache hint. Returns a summary for flash messages.
 */
async function assignStreamerPrimaryCharacterUnlocked(rootDir, {
  handle,
  name,
  realm,
  note,
  username
} = {}, options = {}) {
  const twitch = parseTwitchHandleInput(handle);
  if (!twitch) {
    throw new Error('Lien ou pseudo Twitch invalide (ex. https://www.twitch.tv/khaidegare)');
  }
  const charName = String(name || '').trim();
  const charRealm = String(realm || '').trim();
  if (!charName || !charRealm) throw new Error('Nom et royaume du perso S2 requis');

  const rioClient = require('./rio-fr-streaming').createFrRioClient(rootDir, 'admin-assignment');
  const profile = await fetchCharacterProfile(charName, charRealm, {
    rioTransport: rioClient.request,
    timeoutMs: 8000,
    retries: 1,
    bypassCache: true
  });
  if (!profile?.name) {
    throw new Error(`Perso introuvable sur Raider.io : ${charName}-${charRealm}`);
  }

  const className = String(profile.class || '').trim() || null;
  const specName = String(profile.active_spec_name || '').trim() || null;
  const classId = classIdFromProfile(profile);
  const specId = resolveSpecIdByNames(className, specName);
  const specMeta = SPEC_META[specId] || {};
  const score = Number(extractSeasonScore(profile)) || 0;
  const realmName = String(profile.realm || charRealm).trim();
  const realmSlug = resolveApiRealmSlug(realmName) || resolveApiRealmSlug(charRealm);

  const {
    boardsForCharacter,
    loadDiscoveryStore,
    saveDiscoveryStore,
    injectDiscoveredIntoLeaderboards,
    syncPublicLeaderboards,
    loadAsideStore,
    writeLowRioDailyRecap
  } = require('./rio-fr-streaming');

  const boards = boardsForCharacter(classId, specId, specName, className);
  const primaryMeta = {
    name: profile.name,
    realm: realmName,
    realmSlug,
    classId,
    className: className || CLASS_NAMES[classId] || null,
    specName,
    specIcon: specMeta.icon || null,
    score,
    boards
  };

  const override = setPrimaryOverride({
    handle: twitch,
    name: profile.name,
    realm: realmName,
    displayName: profile.name,
    note,
    primaryMeta
  }, { username });

  // Discovery store upsert (even below the usual ≥3000 live gate).
  const store = loadDiscoveryStore(rootDir);
  const now = new Date().toISOString();
  const key = `${String(profile.name).toLowerCase()}-${canonicalRealmSlug(realmSlug || realmName)}`;
  const prev = store.players[key];
  store.players[key] = {
    key,
    name: profile.name,
    realmSlug,
    realmName,
    classId,
    className: className || CLASS_NAMES[classId] || null,
    specId: specId || null,
    specName,
    specIcon: specMeta.icon || null,
    role: profile.active_spec_role || specMeta.role || null,
    score,
    scoreSeason: SEASON,
    boards,
    twitch,
    viewers: prev?.viewers ?? null,
    streamTitle: prev?.streamTitle || null,
    profile_url: profile.profile_url
      || `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(profile.name)}?season=${SEASON}`,
    firstSeenAt: prev?.firstSeenAt || now,
    lastSeenLiveAt: prev?.lastSeenLiveAt || null,
    lastScore: score,
    seenCount: (prev?.seenCount || 0) + 1,
    rioRefreshedAt: now,
    source: 'admin-assign-primary'
  };
  store.updatedAt = now;
  saveDiscoveryStore(rootDir, store);

  // Board inject only when the S2 score is positive. Score 0 would pollute
  // early-season boards (ALL_SPECS floor is 0); marquee still works via the
  // synthesized primary in applyTwitchLivePrimaryCharacter.
  let injectStats = { injected: 0, boards: [], skipped: score <= 0 ? 'non-positive-score' : null };
  if (score > 0) {
    const injectPlayer = {
      name: profile.name,
      realmSlug,
      realmName,
      score,
      scoreSeason: SEASON,
      boards,
      twitch,
      specName,
      specIcon: specMeta.icon || null,
      profile_url: store.players[key].profile_url
    };
    injectStats = injectDiscoveredIntoLeaderboards(rootDir, [injectPlayer], { minScore: 0 });
  }

  // Drop this Twitch from the “mis de côté” queue.
  const asideStore = loadAsideStore(rootDir);
  let asideRemoved = 0;
  for (const [asideKey, row] of Object.entries(asideStore.players || {})) {
    if (normalizeHandle(row?.twitch) === twitch) {
      delete asideStore.players[asideKey];
      asideRemoved += 1;
    }
  }
  asideStore.updatedAt = now;
  writeLowRioDailyRecap(rootDir, asideStore);

  // Seed twitch cache so the new char resolves to this handle.
  try {
    const cachePath = path.join(rootDir, 'data', 'twitch-profiles-cache.json');
    let cache = {};
    if (fs.existsSync(cachePath)) {
      cache = JSON.parse(fs.readFileSync(cachePath, 'utf8')) || {};
    }
    const cacheKey = leaderboardPlayerKey(profile.name, realmName);
    const slugKey = realmSlug ? leaderboardPlayerKey(profile.name, realmSlug) : null;
    const prevCache = cache[cacheKey] || (slugKey && cache[slugKey]) || {};
    const seeded = {
      ...prevCache,
      twitch,
      fetchedAt: Date.now(),
      liveAt: prevCache.liveAt || Date.now(),
      live: Boolean(prevCache.live),
      viewersCount: prevCache.viewersCount ?? null,
      streamStartedAt: prevCache.streamStartedAt || null,
      source: 'admin-assign-primary'
    };
    cache[cacheKey] = seeded;
    if (slugKey && slugKey !== cacheKey) cache[slugKey] = { ...seeded };
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  } catch {
    /* non-fatal */
  }

  if (options.syncLive !== false) {
    try {
      syncPublicLeaderboards(rootDir, options.liveRoot || '/var/www/guez.io');
    } catch {
      /* non-fatal */
    }
  }

  // Refresh live summary so the marquee picks up the new primary soon.
  if (options.refreshLive !== false) {
    try {
      const {
        refreshAndSaveTwitchLiveSummary,
        twitchLiveSummaryPath
      } = require('./twitch-handles');
      const cachePath = path.join(rootDir, 'data', 'twitch-profiles-cache.json');
      const summaryPath = twitchLiveSummaryPath(path.join(rootDir, 'regions', 'fr'), 'fr');
      await refreshAndSaveTwitchLiveSummary(rootDir, cachePath, summaryPath, { regionId: 'fr' });
    } catch {
      /* non-fatal — cron update-twitch-live will catch up */
    }
  }

  return {
    override,
    profile: {
      name: profile.name,
      realm: realmName,
      realmSlug,
      className,
      specName,
      score,
      boards
    },
    injectStats,
    asideRemoved
  };
}

function assignStreamerPrimaryCharacter(rootDir, ...args) {
  return require('./rio-fr-streaming').withFrWriterLock(rootDir, () => assignStreamerPrimaryCharacterUnlocked(rootDir, ...args));
}

module.exports = {
  STORE_PATH,
  MAX_ENTRIES,
  loadTwitchLiveOverridesStore,
  saveTwitchLiveOverridesStore,
  getDynamicPrimaryOverride,
  listDynamicPrimaryOverrides,
  getDynamicManualHandleMap,
  setPrimaryOverride,
  removePrimaryOverride,
  assignStreamerPrimaryCharacter,
  leaderboardPlayerKey,
  parseTwitchHandleInput
};

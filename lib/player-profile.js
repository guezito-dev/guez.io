const {
  hasCyrillicLetters,
  isUnresolvedCyrillicRealm,
  resolveApiRealmSlug,
  RUSSIAN_EU_REALM_SLUGS
} = require('./realm-slug');
const { fetchJson, DEFAULT_TIMEOUT_MS } = require('./fetch-json');

const { SEASON, ACTIVE_SEASON_ID, getSeason } = require('../config/seasons');
// SEASON === ACTIVE_SEASON_ID until cutover
const RECENT_TIMED_RUNS_LIMIT = 8;
const RIO_DETAILS_CACHE_TTL_MS = 60 * 60 * 1000;
const PROFILE_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_PROFILE_FIELDS = `mythic_plus_scores_by_season:${SEASON},mythic_plus_best_runs:all,mythic_plus_recent_runs,gear,raid_progression`;
/** Lighter payload for RESI / Discord (no gear / recent). */
const RESI_PROFILE_FIELDS = `mythic_plus_scores_by_season:${SEASON},mythic_plus_best_runs:all`;
const rioDetailsCache = new Map();
const profileCache = new Map();

function msToTime(ms) {
  if (!ms) return '?';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

function formatTimeAgo(isoDate) {
  const then = new Date(isoDate).getTime();
  const diff = Math.floor((Date.now() - then) / 1000);
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function rioAccessKeyQuery() {
  try {
    const { getRioAccessKey } = require('./load-api-secrets');
    const key = getRioAccessKey();
    return key ? `&access_key=${encodeURIComponent(key)}` : '';
  } catch {
    return '';
  }
}

// 2026-10-30 (lot player-swr) : stale-while-revalidate pour la page /player uniquement (option staleWhileRevalidate).
// Fiche expirée (> 10 min) mais âgée de moins de PROFILE_STALE_MAX_MS → servie tout de suite, Raider.io relu en arrière-plan.
// Une seule requête en vol par clé (profileRefreshes, entrée retirée dès la fin de la requête).
// Un échec (timeout, 429, 5xx, réponse vide) ne touche jamais au cache ; 400/404 (perso renommé / supprimé) retire l'entrée.
const PROFILE_STALE_MAX_MS = 60 * 60 * 1000;
// 2026-11-11 (lot player-bnet-fallback) : fiche de 1 h à 24 h servie si Raider.io échoue (hors 400/404) au lieu d'une erreur.
const PROFILE_STALE_IF_ERROR_MS = 24 * 60 * 60 * 1000;
const profileRefreshes = new Map();

function refreshProfile(name, apiRealmSlug, fields, timeoutMs, cacheKey) {
  const pending = profileRefreshes.get(cacheKey);
  if (pending) return pending;
  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${encodeURIComponent(apiRealmSlug)}&name=${encodeURIComponent(name)}&fields=${fields}${rioAccessKeyQuery()}`;
  const p = fetchJson(url, timeoutMs)
    .then((r) => {
      if (r.status === 200 && r.data?.name) profileCache.set(cacheKey, { data: r.data, cachedAt: Date.now() });
      else if (r.status === 400 || r.status === 404) profileCache.delete(cacheKey);
      return r;
    })
    .finally(() => profileRefreshes.delete(cacheKey));
  profileRefreshes.set(cacheKey, p);
  return p;
}

/**
 * @param {string} name
 * @param {string} apiRealmSlug
 * @param {{ fields?: string, timeoutMs?: number, retries?: number, bypassCache?: boolean, staleWhileRevalidate?: boolean, rioUnavailableError?: boolean }} [options]
 */
async function fetchCharacterProfileFromApi(name, apiRealmSlug, options = {}) {
  const fields = options.fields || DEFAULT_PROFILE_FIELDS;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const retries = Math.max(0, Number(options.retries) || 0);
  const cacheKey = `${String(name).toLowerCase()}|${apiRealmSlug}|${fields}`;
  if (!options.bypassCache) {
    const cached = profileCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < PROFILE_CACHE_TTL_MS) {
      return cached.data;
    }
    if (options.staleWhileRevalidate) {
      if (cached && Date.now() - cached.cachedAt < PROFILE_STALE_MAX_MS) {
        const ageMin = Math.round((Date.now() - cached.cachedAt) / 60000);
        refreshProfile(name, apiRealmSlug, fields, timeoutMs, cacheKey)
          .then((r) => {
            if (r.status === 200 && r.data?.name) return;
            const gone = r.status === 400 || r.status === 404;
            console.warn(`[player-profile] SWR ${name}|${apiRealmSlug} : rafraîchissement Raider.io en échec (HTTP ${r.status || 0}${r.timedOut ? ', timeout' : ''}) — ${gone ? 'entrée retirée du cache' : `fiche gardée (âge ${ageMin} min)`}`);
          })
          .catch((err) => console.warn(`[player-profile] SWR ${name}|${apiRealmSlug} : rafraîchissement Raider.io en erreur — fiche gardée (âge ${ageMin} min) :`, err && err.message ? err.message : err));
        return cached.data;
      }
      // 1re visite (ou fiche > 1 h) : on attend Raider.io (timeout timeoutMs), requête partagée avec les visites concurrentes.
      const r = await refreshProfile(name, apiRealmSlug, fields, timeoutMs, cacheKey);
      if (r.status === 200 && r.data?.name) return r.data;
      if (r.status !== 400 && r.status !== 404 && cached && Date.now() - cached.cachedAt < PROFILE_STALE_IF_ERROR_MS) {
        console.warn(`[player-profile] ${name}|${apiRealmSlug} : Raider.io en échec (HTTP ${r.status || 0}${r.timedOut ? ', timeout' : ''}) — fiche en cache servie (âge ${Math.round((Date.now() - cached.cachedAt) / 60000)} min)`);
        return cached.data;
      }
      // 2026-11-11 (lot player-rio-timeout) : option rioUnavailableError (page /player seulement). Seul 400/404 = perso introuvable ;
      // timeout, HTTP 0, 429, 5xx ou 200 vide lèvent RIO_UNAVAILABLE au lieu de null. Sans l'option : contrat null inchangé.
      if (options.rioUnavailableError && r.status !== 400 && r.status !== 404) {
        const err = new Error(`Raider.io indisponible (HTTP ${r.status || 0}${r.timedOut ? ', timeout' : ''})`);
        err.code = 'RIO_UNAVAILABLE';
        throw err;
      }
      return null;
    }
  }

  const encodedName = encodeURIComponent(name);
  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${encodeURIComponent(apiRealmSlug)}&name=${encodedName}&fields=${fields}${rioAccessKeyQuery()}`;
  const { status, data, timedOut } = await (options.rioTransport || fetchJson)(url, timeoutMs);
  if (status === 200 && data?.name) {
    profileCache.set(cacheKey, { data, cachedAt: Date.now() });
    // Also seed the default-fields cache key when this is a full fetch
    if (fields === DEFAULT_PROFILE_FIELDS) {
      profileCache.set(`${String(name).toLowerCase()}|${apiRealmSlug}|${DEFAULT_PROFILE_FIELDS}`, {
        data,
        cachedAt: Date.now()
      });
    }
    return data;
  }

  if (retries > 0) {
    const waitMs = timedOut || status === 429 || status === 0 ? 450 : 200;
    await sleep(waitMs);
    return fetchCharacterProfileFromApi(name, apiRealmSlug, {
      ...options,
      retries: retries - 1,
      bypassCache: true
    });
  }
  return null;
}

/**
 * @param {string} name
 * @param {string} realmSlug
 * @param {{ fields?: string, timeoutMs?: number, retries?: number, bypassCache?: boolean }} [options]
 */
async function fetchCharacterProfile(name, realmSlug, options = {}) {
  const apiRealmSlug = resolveApiRealmSlug(realmSlug);
  let profile = await fetchCharacterProfileFromApi(name, apiRealmSlug, options);
  if (profile) return profile;

  const needsRussianFallback = hasCyrillicLetters(name)
    || isUnresolvedCyrillicRealm(realmSlug)
    || hasCyrillicLetters(realmSlug);
  if (!needsRussianFallback) return null;

  for (const fallbackRealm of RUSSIAN_EU_REALM_SLUGS) {
    if (fallbackRealm === apiRealmSlug) continue;
    profile = await fetchCharacterProfileFromApi(name, fallbackRealm, options);
    if (profile) return profile;
  }

  return null;
}

async function fetchCharacterRioDetails(name, realmSlug, options = {}) {
  const apiRealmSlug = resolveApiRealmSlug(realmSlug);
  const cacheKey = `${String(name).toLowerCase()}|${apiRealmSlug}`;
  const cached = rioDetailsCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < RIO_DETAILS_CACHE_TTL_MS) {
    return cached.data;
  }

  const url = `https://raider.io/api/characters/eu/${encodeURIComponent(apiRealmSlug)}/${encodeURIComponent(name)}`;
  const { status, data } = await (options.rioTransport || fetchJson)(url, 5000);
  if (status !== 200 || !data?.characterDetails) return null;
  const details = data.characterDetails;
  const payload = {
    customizations: details.characterCustomizations || null,
    stream: details.stream || null,
    loggedOutAt: details.meta?.loggedOutAt || null
  };
  rioDetailsCache.set(cacheKey, { data: payload, cachedAt: Date.now() });
  return payload;
}

async function fetchCharacterRioCustomizations(name, realmSlug) {
  const details = await fetchCharacterRioDetails(name, realmSlug);
  return details?.customizations || null;
}

function extractTwitchProfile(customizations) {
  const handle = String(customizations?.twitch_profile || '').trim();
  return handle || null;
}

function isTwitchLive(stream) {
  return String(stream?.type || '').toLowerCase() === 'live';
}

function extractTwitchInfo(detailsOrCustomizations, stream) {
  const customizations = detailsOrCustomizations?.customizations || detailsOrCustomizations;
  const streamInfo = detailsOrCustomizations?.stream ?? stream;
  const handle = extractTwitchProfile(customizations);
  return {
    handle,
    live: Boolean(handle && isTwitchLive(streamInfo)),
    streamKnown: streamInfo != null
  };
}

function resolveTwitchLiveStatus(details) {
  const { handle, live } = extractTwitchInfo(details);
  return { handle, live: Boolean(handle && live) };
}

function remainingMsForRun(run) {
  return (run?.par_time_ms || 0) - (run?.clear_time_ms || 0);
}

function sortTimedRunsByRemaining(runs) {
  return [...(runs || [])].sort((a, b) => {
    const levelDiff = (Number(b?.mythic_level) || 0) - (Number(a?.mythic_level) || 0);
    if (levelDiff !== 0) return levelDiff;
    return remainingMsForRun(b) - remainingMsForRun(a);
  });
}

function enrichTimedRun(run) {
  const remainingMs = remainingMsForRun(run);
  return {
    ...run,
    dungeonName: run.dungeon || run.short_name || 'Unknown',
    timeDisplay: `${msToTime(run.clear_time_ms)} / ${msToTime(run.par_time_ms)}`,
    timeAgo: formatTimeAgo(run.completed_at),
    time_remaining_display: remainingMs > 0
      ? `+${msToTime(remainingMs)}`
      : `-${msToTime(Math.abs(remainingMs))}`
  };
}

function activeSeasonStartMs() {
  const season = getSeason(SEASON);
  const iso = season?.starts?.eu || season?.starts?.us || null;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
}

function runBelongsToActiveSeason(run) {
  const at = run?.completed_at || run?.completedAt;
  if (!at) return false;
  const t = new Date(at).getTime();
  return Number.isFinite(t) && t >= activeSeasonStartMs();
}

function enrichRecentRuns(runs) {
  return (runs || [])
    .filter((run) => run.num_keystone_upgrades >= 1)
    .filter(runBelongsToActiveSeason)
    .slice(0, RECENT_TIMED_RUNS_LIMIT)
    .map(enrichTimedRun);
}

function enrichBestTimedRuns(runs) {
  return sortTimedRunsByRemaining(
    (runs || [])
      .filter((run) => run.num_keystone_upgrades >= 1)
      .filter(runBelongsToActiveSeason)
  ).map(enrichTimedRun);
}

function dungeonKey(run) {
  return String(run?.dungeon || run?.dungeonName || run?.short_name || '').trim().toLowerCase();
}

/** Highest key level per dungeon, then the most recent run at that level. */
function pickDisplayedTimedRuns(bestRuns, recentRuns) {
  const seen = new Set();
  const byDungeon = new Map();
  for (const run of [...(bestRuns || []), ...(recentRuns || [])]) {
    if (!run || run.num_keystone_upgrades < 1) continue;
    const id = run.keystone_run_id != null ? String(run.keystone_run_id) : '';
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const key = dungeonKey(run);
    if (!key) continue;
    if (!byDungeon.has(key)) byDungeon.set(key, []);
    byDungeon.get(key).push(run);
  }
  const picked = [];
  for (const runs of byDungeon.values()) {
    const maxLevel = Math.max(...runs.map((run) => Number(run.mythic_level) || 0));
    const atMax = runs.filter((run) => Number(run.mythic_level) === maxLevel);
    atMax.sort((a, b) => {
      const ta = new Date(a.completed_at || a.completedAt || 0).getTime() || 0;
      const tb = new Date(b.completed_at || b.completedAt || 0).getTime() || 0;
      return tb - ta;
    });
    if (atMax[0]) picked.push(atMax[0]);
  }
  return picked;
}

function extractSeasonScore(profile) {
  const seasons = profile?.mythic_plus_scores_by_season || [];
  const current = seasons.find((s) => s.season === SEASON);
  return current?.scores?.all || 0;
}

const CLASS_NAME_TO_ID = {
  warrior: 1,
  paladin: 2,
  hunter: 3,
  rogue: 4,
  priest: 5,
  'death knight': 6,
  shaman: 7,
  mage: 8,
  warlock: 9,
  monk: 10,
  druid: 11,
  'demon hunter': 12,
  evoker: 13
};

function classIdFromProfile(profile) {
  const direct = Number(profile?.class_id);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const name = String(profile?.class || '').trim().toLowerCase();
  return CLASS_NAME_TO_ID[name] || null;
}

function playerPagePath(name, realmSlug) {
  const apiRealmSlug = resolveApiRealmSlug(realmSlug);
  return `/player/${encodeURIComponent(apiRealmSlug)}/${encodeURIComponent(name)}`;
}

module.exports = {
  SEASON,
  DEFAULT_PROFILE_FIELDS,
  RESI_PROFILE_FIELDS,
  fetchCharacterProfile,
  fetchCharacterProfileFromApi,
  fetchCharacterRioDetails,
  fetchCharacterRioCustomizations,
  extractTwitchProfile,
  extractTwitchInfo,
  resolveTwitchLiveStatus,
  isTwitchLive,
  enrichRecentRuns,
  enrichBestTimedRuns,
  enrichTimedRun,
  activeSeasonStartMs,
  pickDisplayedTimedRuns,
  remainingMsForRun,
  sortTimedRunsByRemaining,
  extractSeasonScore,
  classIdFromProfile,
  playerPagePath,
  msToTime,
  formatTimeAgo
};
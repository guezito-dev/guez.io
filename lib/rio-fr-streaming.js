/**
 * Discover FR characters currently streaming (Raider.io advanced search)
 * and map them to guez.io boards / ALL SPECS.
 *
 * Source: GET /api/search-advanced?type=character&streaming[0][eq]=1&region[0][eq]=french
 * (same filters as https://raider.io/search?...&streaming[0][eq]=1&region[0][eq]=french)
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const boardsMod = require('../config/boards');
const { SEASON } = require('../config/seasons');
const BOARDS = typeof boardsMod.getBoardsForSeason === 'function'
  ? boardsMod.getBoardsForSeason(SEASON)
  : boardsMod;
const { SPEC_META, CLASS_NAMES, resolveSpecIdByNames, resolveMainSpec, specScoreFromSeason } = require('./spec-meta');
const { resolveApiRealmSlug, canonicalRealmSlug } = require('./realm-slug');
const {
  mergeAllSpecsPlayers,
  compareAllSpecsPlayers,
  playerKey: allSpecsPlayerKey
} = require('./leaderboard-lookup');
const { leaderboardPlayerKey, hasTwitchLivePrimaryOverride } = require('./twitch-handles');
const { normalizeTwitchHandle, NON_RETAIL_STREAM_TITLE_RE, foreverStreamReason } = require('./twitch-live');
const {
  fetchCharacterProfile,
  fetchCharacterRioDetails,
  extractTwitchProfile
} = require('./player-profile');

const MIN_SCORE = 3000;
/**
 * Admin “mis de côté”: RIO Twitch live detections with S2 score below this.
 * Fresh detection window starts when the aside file is purged / recreated.
 */
const LOW_RIO_THRESHOLD = 1500;
const OTHER_BOARD_ID = 'all-specs-other';
const STORE_REL = path.join('data', 'discovered-fr-streamers.json');
const DAILY_RECAP_REL = path.join('data', 'streamer-low-rio-daily.json');
/** Current RIO “streaming now” snapshot (class/spec of the live character). */
const LIVE_SNAPSHOT_REL = path.join('data', 'rio-fr-streaming-live.json');
const LIVE_SNAPSHOT_TTL_MS = 20 * 60 * 1000;
const TOP_SIZE = 100;

/**
 * Twitch game ids for current retail WoW (and PTR).
 * Classic / SoD / Era use other ids (e.g. 516575) and must be excluded.
 * @see lib/twitch-live.js WOW_TWITCH_GAME_IDS
 */
const RETAIL_WOW_TWITCH_GAME_IDS = new Set([
  '18122', // World of Warcraft (retail)
  '490422' // World of Warcraft PTR
]);

/** Known non-retail Twitch categories (Classic family and similar). */
const CLASSIC_WOW_TWITCH_GAME_IDS = new Set([
  '516575' // World of Warcraft Classic
]);

/**
 * Title keywords: stream tagged as retail but clearly Classic / private server (WoW Forever is kept, flagged on /twitch).
 * Same rule as the /twitch live check (lib/twitch-live.js).
 */
const NON_RETAIL_TITLE_RE = NON_RETAIL_STREAM_TITLE_RE;

/**
 * Returns { ok: true } or { ok: false, reason: string }.
 * stream: Raider.io search `data.stream` object.
 */
function isCurrentRetailWowStream(stream, title = '') {
  const gameId = String(stream?.game_id || stream?.gameId || '').trim();
  const streamTitle = String(title || stream?.title || '');

  if (gameId && CLASSIC_WOW_TWITCH_GAME_IDS.has(gameId)) {
    return { ok: false, reason: `classic-game-id:${gameId}` };
  }
  if (gameId && !RETAIL_WOW_TWITCH_GAME_IDS.has(gameId)) {
    // Other game (Valorant, Just Chatting, unknown classic variant, etc.)
    return { ok: false, reason: `non-retail-game-id:${gameId || 'missing'}` };
  }
  // No game_id: still require title not obviously classic/private
  if (NON_RETAIL_TITLE_RE.test(streamTitle) && !foreverStreamReason({ title: streamTitle })) {
    return { ok: false, reason: 'title-non-retail' };
  }
  // game_id empty + clean title → allow (RIO already said streaming on a claimed retail char)
  if (!gameId) {
    return { ok: true, reason: 'no-game-id' };
  }
  return { ok: true, reason: `retail-game-id:${gameId}` };
}

/**
 * Map WoW spec id → tracked board id.
 * Official retail ids: 268 Brewmaster, 269 Windwalker, 270 Mistweaver.
 */
const SPEC_ID_TO_BOARD = {
  268: 'monk-tank',
  270: 'monk-heal',
  104: 'druid-tank',
  103: 'druid-feral',
  105: 'druid-resto',
  1480: 'dh-devourer',
  581: 'dh-vengeance',
  252: 'dk-unholy',
  260: 'rogue-outlaw',
  1473: 'evoker-aug',
  1467: 'evoker-dev',
  1468: 'evoker-pres',
  264: 'shaman-heal',
  70: 'paladin-ret',
  266: 'warlock-demonology',
  256: 'priest-discipline',
  258: 'priest-shadow',
  62: 'mage-arcane',
  63: 'mage-fire',
  64: 'mage-frost'
};

const SPEC_NAME_TO_BOARD = {
  brewmaster: 'monk-tank',
  mistweaver: 'monk-heal',
  guardian: 'druid-tank',
  feral: 'druid-feral',
  devourer: 'dh-devourer',
  vengeance: 'dh-vengeance',
  unholy: 'dk-unholy',
  frost: null, // ambiguous (DK / Mage)
  outlaw: 'rogue-outlaw',
  augmentation: 'evoker-aug',
  devastation: 'evoker-dev',
  restoration: null, // ambiguous (druid/shaman) — resolved with class
  retribution: 'paladin-ret',
  demonology: 'warlock-demonology',
  discipline: 'priest-discipline',
  shadow: 'priest-shadow',
  arcane: 'mage-arcane',
  fire: 'mage-fire'
};

/**
 * Characters known live on RIO profile pages but sometimes missing from
 * search-advanced?streaming + region=french (index lag / gap). Checked via
 * /api/characters/… (stream) when absent from the live search list.
 */
const PROFILE_STREAM_SEEDS = [
  { name: 'Lalwena', realm: 'krasus' }, // Mage Arcane Krasus — Twitch lalwena (lang en)
  { name: 'Aseylia', realm: 'hyjal' }, // Druid Resto Hyjal — Twitch aseylia (non lié RIO)
  { name: 'Aseylïa', realm: 'hyjal' } // Evoker Pres Hyjal — même Twitch aseylia
];

const CLASS_ID_TO_ALL_BOARD = {
  1: 'warrior-all',
  3: 'hunter-all',
  4: 'rogue-all'
};

function getJson(url, rioTransport) {
  if (rioTransport) return rioTransport(url, 25000, { 'User-Agent': 'guez.io/fr-streamer-discovery', Accept: 'application/json', Referer: 'https://raider.io/search' });
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'guez.io/fr-streamer-discovery',
          Accept: 'application/json',
          Referer: 'https://raider.io/search'
        },
        timeout: 25000
      },
      (res) => {
        // utf8 decoder: a multi-byte char split across chunks must not become U+FFFD (Rélìums bug 2026-10-24)
        res.setEncoding('utf8');
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, data: null, raw: data.slice(0, 400) });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 0, data: null, error: 'timeout' });
    });
    req.on('error', (err) => resolve({ status: 0, data: null, error: err.message }));
  });
}

function loadJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function saveJson(filePath, value, compact = false) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, compact ? 0 : 2) + '\n');
}

function storePath(rootDir) {
  return path.join(rootDir, STORE_REL);
}

function liveSnapshotPath(rootDir) {
  return path.join(rootDir, LIVE_SNAPSHOT_REL);
}

function saveLiveSnapshot(rootDir, fetchResult) {
  if (!fetchResult?.ok) return;
  saveJson(liveSnapshotPath(rootDir), {
    fetchedAt: fetchResult.fetchedAt || new Date().toISOString(),
    players: fetchResult.players || []
  });
}

function readLiveSnapshot(rootDir, { maxAgeMs = LIVE_SNAPSHOT_TTL_MS } = {}) {
  const raw = loadJson(liveSnapshotPath(rootDir), null);
  if (!raw || !Array.isArray(raw.players)) return null;
  const t = Date.parse(raw.fetchedAt);
  if (!Number.isFinite(t) || Date.now() - t > maxAgeMs) return null;
  return raw;
}

/**
 * RIO French “streaming now” list, cached on disk so twitch-live (2 min)
 * does not hit search-advanced on every tick.
 */
async function getLiveFrenchStreamersCached(rootDir, { maxAgeMs = LIVE_SNAPSHOT_TTL_MS, refresh = false } = {}) {
  if (!refresh) {
    const cached = readLiveSnapshot(rootDir, { maxAgeMs });
    if (cached) {
      return { ok: true, fromCache: true, fetchedAt: cached.fetchedAt, players: cached.players };
    }
  }
  const result = await fetchLiveFrenchStreamers();
  if (result.ok) saveLiveSnapshot(rootDir, result);
  return result;
}

function loadDiscoveryStore(rootDir) {
  const raw = loadJson(storePath(rootDir), null);
  if (!raw || typeof raw !== 'object') {
    return { updatedAt: null, players: {} };
  }
  return {
    updatedAt: raw.updatedAt || null,
    players: raw.players && typeof raw.players === 'object' ? raw.players : {}
  };
}

function saveDiscoveryStore(rootDir, store) {
  saveJson(storePath(rootDir), {
    updatedAt: store.updatedAt || new Date().toISOString(),
    players: store.players || {}
  });
}

/**
 * Seeds for update-leaderboard SUPPLEMENTAL_SEEDS merge.
 * @returns {{ name: string, realm: string, boards: string[] }[]}
 */
function loadDiscoveredSeeds(rootDir) {
  const store = loadDiscoveryStore(rootDir);
  const seeds = [];
  for (const entry of Object.values(store.players || {})) {
    if (!entry?.name || !entry?.realmSlug) continue;
    if (String(entry.name).includes('\uFFFD')) continue;
    if ((Number(entry.score) || 0) < MIN_SCORE) continue;
    seeds.push({
      name: entry.name,
      realm: entry.realmSlug,
      boards: Array.isArray(entry.boards) ? entry.boards : []
    });
  }
  return seeds;
}

function buildSearchUrl() {
  const params = new URLSearchParams();
  params.set('type', 'character');
  params.set('streaming[0][eq]', '1');
  params.set('region[0][eq]', 'french');
  // Soft raid filter used by the public UI (keeps “real” characters in the index)
  params.set('raiding.tier-mn-1.normal.progress[0][gte]', '0');
  return `https://raider.io/api/search-advanced?${params.toString()}`;
}

function extractSeasonScore(mplus) {
  if (!mplus || typeof mplus !== 'object') return 0;
  // Never fall back to another season: S1 leftovers would be injected onto S2 boards.
  const season = mplus[SEASON];
  if (!season) return 0;
  const all = season.all?.score;
  if (Number.isFinite(Number(all))) return Number(all);
  // fallback: max role score
  let best = 0;
  for (const key of ['tank', 'healer', 'dps', 'all']) {
    const s = Number(season[key]?.score);
    if (Number.isFinite(s) && s > best) best = s;
  }
  return best;
}

function readSeasonBucketScore(bucket) {
  if (bucket && typeof bucket === 'object') return Number(bucket.score) || 0;
  return Number(bucket) || 0;
}

/** Role scores for the live season. Search-advanced nests `{ score }` per role. */
function extractRoleScores(mplus) {
  const season = mplus && typeof mplus === 'object' ? mplus[SEASON] : null;
  if (!season || typeof season !== 'object') {
    return { all: 0, tank: 0, healer: 0, dps: 0 };
  }
  return {
    all: readSeasonBucketScore(season.all),
    tank: readSeasonBucketScore(season.tank),
    healer: readSeasonBucketScore(season.healer),
    dps: readSeasonBucketScore(season.dps)
  };
}

function rioRoleLabel(metaRole, fallback) {
  if (metaRole === 'tank') return 'TANK';
  if (metaRole === 'healer') return 'HEALING';
  if (metaRole === 'dps') return 'DPS';
  return fallback || null;
}

function specsForClass(classId) {
  const id = Number(classId);
  const out = [];
  for (const [specId, meta] of Object.entries(SPEC_META)) {
    if (meta.classId === id) out.push({ specId: Number(specId), ...meta });
  }
  return out;
}

/**
 * Board and label follow the spec that holds the score.
 * The logged-in spec is only a fallback when it is the highest role,
 * or when several specs share that role and no stored main exists.
 * A tank logged as Restoration must not be injected onto druid-resto with scores.all.
 */
function resolveDiscoverySpec(player, stored) {
  const className = player.className || stored?.className || '';
  const classId = Number(player.classId) || classIdFromClassName(className) || Number(stored?.classId) || 0;
  const activeSpecId = Number(player.specId) || resolveSpecIdByNames(className, player.specName) || 0;
  const roles = player.roleScores || null;
  let specId = activeSpecId;

  const hasRoleScore = Boolean(roles && (roles.tank || roles.healer || roles.dps || roles.all));
  if (player.mainFromScores && Number(player.mainSpecId) > 0) {
    specId = Number(player.mainSpecId);
  } else if (hasRoleScore && classId) {
    const activeMeta = SPEC_META[activeSpecId] || {};
    const ranked = ['tank', 'healer', 'dps']
      .map((roleName) => ({ roleName, score: Number(roles[roleName]) || 0 }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (a.roleName === activeMeta.role) return -1;
        if (b.roleName === activeMeta.role) return 1;
        return 0;
      });
    const best = ranked[0];
    if (best && best.score > 0) {
      const candidates = specsForClass(classId).filter((spec) => spec.role === best.roleName);
      const storedId = Number(stored?.mainSpecId) || 0;
      const storedSpecId = Number(stored?.specId) || 0;
      const storedPick = [storedId, storedSpecId].find((id) => candidates.some((spec) => spec.specId === id));
      if (candidates.length === 1) specId = candidates[0].specId;
      else if (storedPick) specId = storedPick;
      else if (activeMeta.role === best.roleName && candidates.some((spec) => spec.specId === activeSpecId)) {
        specId = activeSpecId;
      } else {
        specId = 0;
      }
    }
  } else if (Number(stored?.mainSpecId) > 0 && SPEC_META[stored.mainSpecId]?.classId === classId) {
    specId = Number(stored.mainSpecId);
  }

  const meta = SPEC_META[specId] || {};
  const specName = (specId && meta.name) || player.specName || stored?.specName || null;
  const boards = boardsForCharacter(classId, specId, specId ? specName : '', className);
  let score = Number(player.score) || 0;
  if (player.mainFromScores && Number(player.mainSpecScore) > 0) {
    score = Number(player.mainSpecScore);
  } else if (specId && specId !== activeSpecId && roles && meta.role) {
    const roleScore = Number(roles[meta.role]) || 0;
    if (roleScore > 0) score = roleScore;
  }
  const aligned = {
    classId: classId || player.classId || null,
    specId: specId || null,
    specName,
    specIcon: (specId && meta.icon) || player.specIcon || stored?.specIcon || null,
    role: meta.role ? rioRoleLabel(meta.role, player.role) : (player.role || stored?.role || null),
    boards,
    score
  };
  if (specId) aligned.mainSpecId = specId;
  return aligned;
}

function boardsForCharacter(classId, specId, specName = '', className = '') {
  const boards = [];
  const bySpec = SPEC_ID_TO_BOARD[specId];
  if (bySpec) boards.push(bySpec);

  const byClass = CLASS_ID_TO_ALL_BOARD[classId];
  if (byClass && !boards.includes(byClass)) boards.push(byClass);

  // Prefer RIO active spec name (more reliable than local SPEC_META id quirks)
  const sn = String(specName || '').toLowerCase().trim();
  const cn = String(className || CLASS_NAMES[classId] || '').toLowerCase();
  if (sn === 'brewmaster' && !boards.includes('monk-tank')) boards.push('monk-tank');
  if (sn === 'mistweaver' && !boards.includes('monk-heal')) boards.push('monk-heal');
  if (sn === 'guardian' && cn.includes('druid') && !boards.includes('druid-tank')) boards.push('druid-tank');
  if (sn === 'feral' && !boards.includes('druid-feral')) boards.push('druid-feral');
  if (sn === 'devourer' && !boards.includes('dh-devourer')) boards.push('dh-devourer');
  if (sn === 'vengeance' && !boards.includes('dh-vengeance')) boards.push('dh-vengeance');
  if (sn === 'unholy' && !boards.includes('dk-unholy')) boards.push('dk-unholy');
  if (sn === 'outlaw' && !boards.includes('rogue-outlaw')) boards.push('rogue-outlaw');
  if (sn === 'augmentation' && !boards.includes('evoker-aug')) boards.push('evoker-aug');
  if (sn === 'devastation' && !boards.includes('evoker-dev')) boards.push('evoker-dev');
  if (sn === 'restoration' && cn.includes('shaman') && !boards.includes('shaman-heal')) {
    boards.push('shaman-heal');
  }
  if (sn === 'restoration' && cn.includes('druid') && !boards.includes('druid-resto')) {
    boards.push('druid-resto');
  }
  if (sn === 'preservation' && !boards.includes('evoker-pres')) boards.push('evoker-pres');
  if (sn === 'retribution' && !boards.includes('paladin-ret')) boards.push('paladin-ret');
  if (sn === 'demonology' && !boards.includes('warlock-demonology')) boards.push('warlock-demonology');
  if (sn === 'arcane' && cn.includes('mage') && !boards.includes('mage-arcane')) boards.push('mage-arcane');
  if (sn === 'fire' && cn.includes('mage') && !boards.includes('mage-fire')) boards.push('mage-fire');
  if (sn === 'frost' && cn.includes('mage') && !boards.includes('mage-frost')) boards.push('mage-frost');
  // Windwalker / other untracked specs intentionally stay boardless → all-specs-other

  return boards;
}

function parseSearchMatch(match) {
  const d = match?.data || {};
  const name = d.name || match?.name;
  if (!name) return null;
  // Defensive: never persist a name carrying U+FFFD (broken decoding) as a new character.
  if (String(name).includes('\uFFFD')) return null;

  const realmSlug = resolveApiRealmSlug(d.realm?.slug || d.realm?.name || '');
  const realmName = d.realm?.name || d.realm?.slug || realmSlug;
  if (!realmSlug) return null;

  const classId = Number(d.classId) || Number(d.class?.id) || null;
  const specId = Number(d.specId) || Number(d.spec?.id) || null;
  const className = d.class?.name || CLASS_NAMES[classId] || null;
  const specMeta = SPEC_META[specId] || {};
  const specName = d.spec?.name || specMeta.name || null;
  const roleScores = extractRoleScores(d.mplus);
  const score = roleScores.all > 0 ? roleScores.all : extractSeasonScore(d.mplus);
  const stream = d.stream || null;
  const streamTitle = stream?.title || null;
  const streamGameId = stream?.game_id != null ? String(stream.game_id) : null;
  const retailCheck = isCurrentRetailWowStream(stream, streamTitle);
  const twitch = normalizeTwitchHandle(stream?.name || stream?.user_login || '');
  const viewers = Number.isFinite(Number(stream?.viewer_count))
    ? Number(stream.viewer_count)
    : null;
  const boards = boardsForCharacter(classId, specId, specName, className);

  return {
    key: `${String(name).toLowerCase()}-${canonicalRealmSlug(realmSlug)}`,
    name,
    realmSlug,
    realmName,
    classId,
    className,
    specId,
    specName,
    specIcon: specMeta.icon || null,
    role: d.role || specMeta.role || null,
    score,
    roleScores,
    boards,
    twitch,
    viewers,
    streamTitle,
    streamLanguage: stream?.language || null,
    streamGameId,
    isRetailStream: retailCheck.ok,
    skipReason: retailCheck.ok ? null : retailCheck.reason,
    itemLevel: d.itemLevelEquipped || null,
    thumbnailUrl: d.thumbnailUrl || null,
    profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(name)}?season=${SEASON}`
  };
}

async function fetchLiveFrenchStreamers(rioTransport) {
  const url = buildSearchUrl();
  const res = await getJson(url, rioTransport);
  if (res.status !== 200 || !res.data) {
    return {
      ok: false,
      error: res.error || `HTTP ${res.status}`,
      raw: res.raw || null,
      players: [],
      skipped: []
    };
  }
  const matches = Array.isArray(res.data.matches) ? res.data.matches : [];
  const total =
    typeof res.data.total === 'object' ? res.data.total.value : res.data.total;
  const players = [];
  const skipped = [];
  for (const match of matches) {
    const parsed = parseSearchMatch(match);
    if (!parsed) continue;
    if (!parsed.isRetailStream) {
      skipped.push({
        name: parsed.name,
        realm: parsed.realmName,
        score: parsed.score,
        twitch: parsed.twitch,
        gameId: parsed.streamGameId,
        title: parsed.streamTitle,
        reason: parsed.skipReason
      });
      continue;
    }
    players.push(parsed);
  }
  return {
    ok: true,
    total,
    players,
    skipped,
    fetchedAt: new Date().toISOString()
  };
}

/**
 * Build a discovery player from RIO character page stream + v1 profile score.
 * Used when search-advanced omits a known live FR character.
 */
async function buildPlayerFromProfileStream(seed, rioTransport) {
  const name = seed?.name;
  const realmSlug = resolveApiRealmSlug(seed?.realm || seed?.realmSlug || '');
  if (!name || !realmSlug) return null;

  const details = await fetchCharacterRioDetails(name, realmSlug, { rioTransport });
  const stream = details?.stream || null;
  if (!stream || String(stream.type || '').toLowerCase() !== 'live') return null;

  const retailCheck = isCurrentRetailWowStream(stream, stream.title || '');
  const twitch =
    normalizeTwitchHandle(stream.name || stream.user_login || '') ||
    normalizeTwitchHandle(extractTwitchProfile(details?.customizations) || '');

  const profile = await fetchCharacterProfile(name, realmSlug, {
    fields: `mythic_plus_scores_by_season:${SEASON}`,
    timeoutMs: 12000,
    retries: 1,
    bypassCache: true,
    rioTransport
  });
  if (!profile?.name) return null;

  const className = profile.class || null;
  const activeSpecName = profile.active_spec_name || null;
  const classIdNum = classIdFromClassName(className);
  const main = resolveMainSpec(profile);
  const specId = main.specId || resolveSpecIdByNames(className, activeSpecName) || Number(profile.active_spec_id) || null;
  const specName = main.specName || activeSpecName;
  const specMeta = SPEC_META[specId] || {};
  const seasons = profile.mythic_plus_scores_by_season || [];
  const currentSeason = seasons.find((row) => row && row.season === SEASON) || seasons[0];
  const mainSpecScore = specScoreFromSeason(currentSeason, specId);
  const score = mainSpecScore > 0 ? mainSpecScore : scoreFromRioProfile(profile);
  const boards = boardsForCharacter(classIdNum || main.classId, specId, specName, className || main.className);
  const realmName = profile.realm || seed.realmName || realmSlug;

  return {
    key: `${String(profile.name).toLowerCase()}-${canonicalRealmSlug(realmSlug)}`,
    name: profile.name,
    realmSlug,
    realmName,
    classId: classIdNum,
    className,
    specId,
    specName,
    specIcon: specMeta.icon || null,
    role: rioRoleLabel(specMeta.role, profile.active_spec_role),
    score,
    mainFromScores: true,
    mainSpecId: specId || null,
    mainSpecScore: mainSpecScore > 0 ? mainSpecScore : score,
    boards,
    twitch,
    viewers: Number.isFinite(Number(stream.viewer_count))
      ? Number(stream.viewer_count)
      : null,
    streamTitle: stream.title || null,
    streamLanguage: stream.language || null,
    streamGameId: stream.game_id != null ? String(stream.game_id) : null,
    isRetailStream: retailCheck.ok,
    skipReason: retailCheck.ok ? null : retailCheck.reason,
    itemLevel: profile.gear?.item_level_equipped || null,
    thumbnailUrl: profile.thumbnail_url || null,
    profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(profile.name)}?season=${SEASON}`,
    source: 'profile-stream-seed'
  };
}

/**
 * Supplement search-advanced with PROFILE_STREAM_SEEDS that are live on their
 * character page but missing from the French streaming index.
 */
async function hydrateProfileStreamSeeds(existingPlayers = [], rioTransport) {
  const have = new Set(
    (existingPlayers || []).map((p) =>
      allSpecsPlayerKey(p.name, p.realmSlug || p.realmName)
    )
  );
  const added = [];
  const skipped = [];
  for (const seed of PROFILE_STREAM_SEEDS) {
    const key = allSpecsPlayerKey(seed.name, seed.realm);
    if (have.has(key)) continue;
    try {
      const parsed = await buildPlayerFromProfileStream(seed, rioTransport);
      if (!parsed) continue;
      if (!parsed.isRetailStream) {
        skipped.push({
          name: parsed.name,
          realm: parsed.realmName,
          score: parsed.score,
          twitch: parsed.twitch,
          gameId: parsed.streamGameId,
          title: parsed.streamTitle,
          reason: parsed.skipReason
        });
        continue;
      }
      added.push(parsed);
      have.add(key);
    } catch (e) {
      if (['FR_ADMISSION_CLOSED','FR_RIO_TERMINAL'].includes(e?.code)) throw e;
      /* ignore seed failures */
    }
  }
  return { added, skipped };
}

function loadAsideStore(rootDir) {
  const raw = loadJson(recapPath(rootDir), null);
  if (!raw || typeof raw !== 'object') {
    return {
      startedAt: new Date().toISOString(),
      updatedAt: null,
      season: SEASON,
      threshold: LOW_RIO_THRESHOLD,
      players: {}
    };
  }
  const players = {};
  // New shape: players map. Legacy shape: lowScore array (ignored after purge).
  if (raw.players && typeof raw.players === 'object' && !Array.isArray(raw.players)) {
    Object.assign(players, raw.players);
  }
  return {
    startedAt: raw.startedAt || raw.generatedAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.generatedAt || null,
    season: raw.season || SEASON,
    threshold: Number(raw.threshold) > 0 ? Number(raw.threshold) : LOW_RIO_THRESHOLD,
    players
  };
}

function upsertAsidePlayer(asideStore, p, now) {
  if (!asideStore?.players || !p?.key) return;
  // Manual marquee primary already chosen by admin → not a "mis de côté" candidate.
  if (hasTwitchLivePrimaryOverride(p.twitch)) return;
  const prev = asideStore.players[p.key];
  asideStore.players[p.key] = {
    key: p.key,
    name: p.name,
    realmSlug: p.realmSlug,
    realmName: p.realmName,
    classId: p.classId,
    className: p.className,
    specId: p.specId,
    specName: p.specName,
    specIcon: p.specIcon,
    role: p.role,
    score: Number(p.score) || 0,
    scoreSeason: SEASON,
    boards: Array.isArray(p.boards) ? p.boards : [],
    twitch: p.twitch || prev?.twitch || null,
    viewers: p.viewers,
    streamTitle: p.streamTitle || prev?.streamTitle || null,
    profile_url: p.profile_url || prev?.profile_url || null,
    reason: 'rio-twitch-below-threshold',
    firstDetectedAt: prev?.firstDetectedAt || now,
    lastSeenLiveAt: now,
    seenCount: (prev?.seenCount || 0) + 1,
    prevSeasonScore: prev?.prevSeasonScore != null ? prev.prevSeasonScore : null,
    prevSeasonId: prev?.prevSeasonId || null,
    prevClassName: prev?.prevClassName || null,
    prevSpecName: prev?.prevSpecName || null
  };
}

function mergeIntoStore(store, livePlayers, { minScore = MIN_SCORE, asideStore = null, lowThreshold = LOW_RIO_THRESHOLD } = {}) {
  const now = new Date().toISOString();
  let added = 0;
  let updated = 0;
  let skippedLow = 0;
  let asideAdded = 0;
  let asideUpdated = 0;
  let asideCleared = 0;

  for (const p of livePlayers) {
    const score = Number(p.score) || 0;

    // Fresh “mis de côté”: RIO Twitch live + score < threshold (default 1500).
    if (score < lowThreshold) {
      skippedLow += 1;
      if (asideStore) {
        const existed = Boolean(asideStore.players[p.key]);
        upsertAsidePlayer(asideStore, p, now);
        if (existed) asideUpdated += 1;
        else asideAdded += 1;
      }
      continue;
    }

    // Crossed the aside threshold → leave the review queue.
    if (asideStore?.players?.[p.key]) {
      delete asideStore.players[p.key];
      asideCleared += 1;
    }

    if (score < minScore) {
      skippedLow += 1;
      continue;
    }
    const prev = store.players[p.key];
    if (!prev) added += 1;
    else updated += 1;

    const next = {
      key: p.key,
      name: p.name,
      realmSlug: p.realmSlug,
      realmName: p.realmName,
      classId: p.classId,
      className: p.className,
      specId: p.specId,
      specName: p.specName,
      specIcon: p.specIcon,
      role: p.role,
      score: p.score,
      scoreSeason: SEASON,
      boards: p.boards,
      mainSpecId: p.mainSpecId || prev?.mainSpecId || null,
      twitch: p.twitch || prev?.twitch || null,
      viewers: p.viewers,
      streamTitle: p.streamTitle,
      profile_url: p.profile_url,
      firstSeenAt: prev?.firstSeenAt || now,
      lastSeenLiveAt: now,
      lastScore: p.score,
      seenCount: (prev?.seenCount || 0) + 1,
      rioRefreshedAt: now
    };
    if (prev?.scoreSeason && prev.scoreSeason !== SEASON && Number(prev.score) > 0) {
      next.prevSeasonId = prev.scoreSeason;
      next.prevSeasonScore = Number(prev.score);
      next.prevSpecName = prev.specName || null;
      next.prevClassName = prev.className || null;
    } else {
      if (prev?.prevSeasonId) next.prevSeasonId = prev.prevSeasonId;
      if (prev?.prevSeasonScore != null) next.prevSeasonScore = prev.prevSeasonScore;
      if (prev?.prevSpecName) next.prevSpecName = prev.prevSpecName;
      if (prev?.prevClassName) next.prevClassName = prev.prevClassName;
    }
    if (foldToken(next.prevSpecName) && foldToken(next.prevSpecName) === foldToken(next.specName)) {
      next.prevSpecName = null;
      if (foldToken(next.prevClassName) === foldToken(next.className)) next.prevClassName = null;
    }
    store.players[p.key] = next;
  }

  store.updatedAt = now;
  if (asideStore) asideStore.updatedAt = now;
  return {
    added,
    updated,
    skippedLow,
    asideAdded,
    asideUpdated,
    asideCleared,
    liveQualifying: livePlayers.filter((p) => (Number(p.score) || 0) >= minScore).length
  };
}

function playerRowKey(row) {
  return allSpecsPlayerKey(row.name, row.realmSlug || row.realm);
}

/** True when rank is a real positive EU/region rank (not missing / streamer placeholder / 9999 sentinel). */
function isValidLeaderboardRank(value) {
  const rank = Number(value);
  return Number.isFinite(rank) && rank > 0 && rank !== 9999;
}

/**
 * Prefer a valid rank from the inject entry; otherwise keep the existing row rank.
 * Streamer discovery never has ranks from search-advanced, so without this every
 * 15 min inject rewrites euRank/regionRank to 0 and the UI shows "?".
 */
function pickLeaderboardRank(entryVal, existingVal) {
  if (isValidLeaderboardRank(entryVal)) return Number(entryVal);
  if (isValidLeaderboardRank(existingVal)) return Number(existingVal);
  const entryN = Number(entryVal);
  if (Number.isFinite(entryN) && entryN === 9999) return 9999;
  const existingN = Number(existingVal);
  if (Number.isFinite(existingN) && existingN === 9999) return 9999;
  return 0;
}

function reRank(rows) {
  rows.sort((a, b) => {
    const byScore = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (byScore !== 0) return byScore;
    return String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' });
  });
  rows.forEach((row, i) => {
    row.rank = i + 1;
  });
  return rows;
}

function upsertPlayerRow(filePath, entry, { boardId = null } = {}) {
  const rows = loadJson(filePath, []);
  const key = playerRowKey(entry);
  const existing = rows.find((r) => playerRowKey(r) === key) || null;
  const filtered = rows.filter((r) => playerRowKey(r) !== key);

  const entryScore = Number(entry.score);
  const score =
    Number.isFinite(entryScore) && entryScore > 0
      ? entryScore
      : Number(existing?.score) || 0;

  const entryDelta = Number(entry.delta);
  const delta =
    Number.isFinite(entryDelta) && entryDelta !== 0
      ? entryDelta
      : Number(existing?.delta) || 0;

  const recentFromEntry =
    Array.isArray(entry.recent_dungeons) && entry.recent_dungeons.length > 0
      ? entry.recent_dungeons
      : null;

  const row = {
    rank: 0,
    name: entry.name || existing?.name,
    realm: entry.realmName || entry.realm || existing?.realm,
    score,
    regionRank: pickLeaderboardRank(entry.regionRank, existing?.regionRank),
    euRank: pickLeaderboardRank(entry.euRank, existing?.euRank),
    delta,
    profile_url: entry.profile_url || existing?.profile_url,
    recent_dungeons: recentFromEntry || existing?.recent_dungeons || []
  };
  if (entry.twitch) row.twitch_profile = entry.twitch;
  else if (existing?.twitch_profile) row.twitch_profile = existing.twitch_profile;
  // Always keep spec for marquee / ALL SPECS (hunter-all historically omitted it)
  if (entry.specName) row.spec_name = entry.specName;
  else if (existing?.spec_name) row.spec_name = existing.spec_name;
  if (entry.specIcon) row.spec_icon = entry.specIcon;
  else if (existing?.spec_icon) row.spec_icon = existing.spec_icon;
  if (boardId) row.boardId = boardId;
  else if (existing?.boardId) row.boardId = existing.boardId;
  // Garde le score Raider.io global posé par update-leaderboard (ALL SPECS, 12/11 lb-merged-overall).
  if (existing?.scoreAll) row.scoreAll = existing.scoreAll;
  filtered.push(row);
  reRank(filtered);
  saveJson(filePath, filtered);
  return filtered.find((r) => playerRowKey(r) === key);
}

function writeTwitchCacheEntries(rootDir, liveEntries = [], offlineEntries = []) {
  const cachePath = path.join(rootDir, 'data', 'twitch-profiles-cache.json');
  const cache = loadJson(cachePath, {});
  const now = Date.now();
  let liveN = 0;
  let offlineN = 0;

  for (const entry of liveEntries) {
    if (!entry.twitch || !entry.name) continue;
    const key = leaderboardPlayerKey(entry.name, entry.realmName || entry.realmSlug);
    const prev = cache[key] || {};
    cache[key] = {
      twitch: entry.twitch,
      live: true,
      viewersCount: entry.viewers ?? null,
      streamStartedAt: prev.streamStartedAt || null,
      // Forever flag + retail activity check belong to update-twitch-live (lib/twitch-handles.js): keep them.
      forever: prev.forever,
      foreverReason: prev.foreverReason,
      retailNamed: prev.retailNamed,
      retailLogoutAt: prev.retailLogoutAt,
      retailCheckedAt: prev.retailCheckedAt,
      fetchedAt: now,
      liveAt: now,
      source: 'rio-fr-streaming'
    };
    liveN += 1;
  }

  // Non-retail streams (Classic / COA…): keep handle but force offline for marquee
  for (const entry of offlineEntries) {
    if (!entry.twitch || !entry.name) continue;
    const key = leaderboardPlayerKey(entry.name, entry.realmName || entry.realm || entry.realmSlug);
    const prev = cache[key] || {};
    cache[key] = {
      twitch: entry.twitch || prev.twitch,
      live: false,
      viewersCount: null,
      streamStartedAt: null,
      fetchedAt: prev.fetchedAt || now,
      liveAt: now,
      source: 'rio-fr-streaming-non-retail'
    };
    offlineN += 1;
  }

  saveJson(cachePath, cache);
  return { liveN, offlineN };
}

/**
 * Inject qualifying discovered players into public leaderboard JSON trees.
 * @param {{ minScore?: number }} [options] — default MIN_SCORE (3000).
 *   Pass minScore: 0 for admin-forced Season 2 mains (may still have low RIO).
 */
function injectDiscoveredIntoLeaderboardsUnlocked(rootDir, players, options = {}) {
  const roots = [
    rootDir,
    path.join(rootDir, 'regions', 'fr')
  ];
  const minScore = Number.isFinite(Number(options.minScore))
    ? Number(options.minScore)
    : MIN_SCORE;
  const allowZero = minScore <= 0;
  const qualifying = players.filter((p) => {
    const score = Number(p.score) || 0;
    if (score < minScore) return false;
    if (!allowZero && score <= 0) return false;
    if (p.scoreSeason && p.scoreSeason !== SEASON) return false;
    return true;
  });
  const boardIdsTouched = new Set();

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;

    for (const p of qualifying) {
      // Do not set euRank/regionRank/delta/recent_dungeons here: search-advanced has no
      // ranks. upsertPlayerRow keeps existing leaderboard ranks from update-leaderboard.
      const entry = {
        name: p.name,
        realmName: p.realmName,
        realmSlug: p.realmSlug,
        score: p.score,
        profile_url: p.profile_url,
        twitch: p.twitch,
        specName: p.specName,
        specIcon: p.specIcon
      };

      const trackedBoards = (p.boards || []).filter((id) => BOARDS.some((b) => b.id === id));
      if (trackedBoards.length) {
        for (const boardId of trackedBoards) {
          boardIdsTouched.add(boardId);
          upsertPlayerRow(path.join(root, `full-leaderboard-${boardId}.json`), entry);
          // Keep top slice in sync when file exists
          const topPath = path.join(root, `leaderboard-${boardId}.json`);
          if (fs.existsSync(topPath) || true) {
            const full = loadJson(path.join(root, `full-leaderboard-${boardId}.json`), []);
            saveJson(topPath, full.slice(0, TOP_SIZE));
          }
        }
      } else {
        boardIdsTouched.add(OTHER_BOARD_ID);
        upsertPlayerRow(path.join(root, `full-leaderboard-${OTHER_BOARD_ID}.json`), entry);
      }
    }

    // Rebuild ALL SPECS merged from boards + other
    const merged = mergeAllSpecsPlayers(root);
    // Preserve twitch + spec from inject when merge dropped them
    const byKey = new Map(merged.map((r) => [playerRowKey(r), r]));
    for (const p of qualifying) {
      const key = allSpecsPlayerKey(p.name, p.realmSlug);
      const row = byKey.get(key);
      if (!row) continue;
      if (p.twitch && !row.twitch_profile) row.twitch_profile = p.twitch;
      if (p.specName && !row.spec_name) row.spec_name = p.specName;
      if (p.specIcon && !row.spec_icon) row.spec_icon = p.specIcon;
    }
    const payload = Array.from(byKey.values()).sort(compareAllSpecsPlayers);
    payload.forEach((row, i) => {
      row.rank = i + 1;
    });
    // 14/11 rankings-fr : ALL SPECS en JSON compact (fichier le plus lourd chargé par le navigateur).
    saveJson(path.join(root, 'full-leaderboard-all-specs-merged.json'), payload, true);
  }

  return { injected: qualifying.length, boards: [...boardIdsTouched] };
}

function syncPublicLeaderboardsUnlocked(rootDir, liveRoot = '/var/www/guez.io', { classificationsOnly = false } = {}) {
  // Exact equivalents of the two historical FR cron copy commands.
  if (classificationsOnly) {
    for (const [src, dst] of [[rootDir, liveRoot], [path.join(rootDir, 'regions', 'fr'), path.join(liveRoot, 'regions', 'fr')]]) {
      if (!fs.statSync(dst).isDirectory()) throw new Error('FR mirror destination is not a directory');
      const names = fs.readdirSync(src);
      for (const prefix of ['leaderboard-', 'full-leaderboard-']) {
        if (!names.some((name) => name.startsWith(prefix) && name.endsWith('.json'))) throw new Error('FR mirror source group missing');
      }
    }
  }
  if (!fs.existsSync(liveRoot)) return { synced: false, reason: 'live root missing' };
  const files = [];
  // Plain cp preserves existing destination permissions and applies umask on creation.
  const copy = classificationsOnly
    ? (src, dst) => fs.writeFileSync(dst, fs.readFileSync(src), { mode: fs.statSync(src).mode & 0o777 })
    : fs.copyFileSync;
  for (const name of fs.readdirSync(rootDir)) {
    if ((
      name.startsWith('leaderboard-') ||
      name.startsWith('full-leaderboard-')
    ) && (!classificationsOnly || name.endsWith('.json'))) {
      files.push(name);
      copy(path.join(rootDir, name), path.join(liveRoot, name));
    }
  }
  const frSrc = path.join(rootDir, 'regions', 'fr');
  const frDst = path.join(liveRoot, 'regions', 'fr');
  if (fs.existsSync(frSrc)) {
    fs.mkdirSync(frDst, { recursive: true });
    for (const name of fs.readdirSync(frSrc)) {
      if ((name.startsWith('leaderboard-') || name.startsWith('full-leaderboard-')) && (!classificationsOnly || name.endsWith('.json'))) {
        files.push(`regions/fr/${name}`);
        copy(path.join(frSrc, name), path.join(frDst, name));
      }
    }
  }
  // Twitch cache lives under the app data directory; optional mirror onto the live root
  const cacheSrc = path.join(rootDir, 'data', 'twitch-profiles-cache.json');
  const cacheDst = path.join(liveRoot, 'data', 'twitch-profiles-cache.json');
  if (!classificationsOnly && fs.existsSync(cacheSrc) && fs.existsSync(path.dirname(cacheDst))) {
    try {
      fs.copyFileSync(cacheSrc, cacheDst);
    } catch {
      /* ignore */
    }
  }
  return { synced: true, files: files.length };
}

/**
 * Full discovery pass: fetch live FR streamers, persist, inject boards, sync live.
 */
async function runFrStreamerDiscoveryUnlocked(rootDir, options = {}) {
  const minScore = options.minScore ?? MIN_SCORE;
  const syncLive = options.syncLive !== false;
  const liveRoot = options.liveRoot || '/var/www/guez.io';

  const rioClient = createFrRioClient(rootDir, 'discovery');
  const fetchResult = await fetchLiveFrenchStreamers(rioClient.request);
  if (!fetchResult.ok) {
    return {
      ok: false,
      error: fetchResult.error || 'fetch failed',
      fetchedAt: new Date().toISOString()
    };
  }

  // RIO search-advanced sometimes omits live FR chars still shown on profile pages.
  const hydrated = await hydrateProfileStreamSeeds(fetchResult.players, rioClient.request);
  if (hydrated.added.length) {
    fetchResult.players = fetchResult.players.concat(hydrated.added);
  }
  if (hydrated.skipped.length) {
    fetchResult.skipped = (fetchResult.skipped || []).concat(hydrated.skipped);
  }

  saveLiveSnapshot(rootDir, fetchResult);

  const store = loadDiscoveryStore(rootDir);
  for (const player of fetchResult.players) {
    Object.assign(player, resolveDiscoverySpec(player, store.players[player.key]));
  }
  const asideStore = loadAsideStore(rootDir);
  const mergeStats = mergeIntoStore(store, fetchResult.players, {
    minScore,
    asideStore,
    lowThreshold: LOW_RIO_THRESHOLD
  });
  mergeStats.skippedNonRetail = (fetchResult.skipped || []).length;
  mergeStats.profileSeedHydrated = hydrated.added.length;
  saveDiscoveryStore(rootDir, store);
  const asideRecap = writeLowRioDailyRecap(rootDir, asideStore);
  mergeStats.asideSize = asideRecap?.counts?.aside ?? 0;

  const qualifyingLive = fetchResult.players.filter((p) => (Number(p.score) || 0) >= minScore);
  // Also re-inject previously discovered still above min (keeps them if live list drops them mid-hour)
  const fromStore = Object.values(store.players)
    .filter((p) => (Number(p.score) || 0) >= minScore && (Number(p.score) || 0) > 0 && p.scoreSeason === SEASON)
    .map((p) => ({
      name: p.name,
      realmSlug: p.realmSlug,
      realmName: p.realmName,
      score: p.score,
      boards: p.boards || [],
      twitch: p.twitch,
      viewers: p.viewers,
      specName: p.specName,
      specIcon: p.specIcon,
      profile_url: p.profile_url
    }));

  // Prefer freshest live data when present
  const byKey = new Map(fromStore.map((p) => [allSpecsPlayerKey(p.name, p.realmSlug), p]));
  for (const p of qualifyingLive) {
    byKey.set(allSpecsPlayerKey(p.name, p.realmSlug), p);
  }
  const toInject = [...byKey.values()];

  const injectStats = injectDiscoveredIntoLeaderboards(rootDir, toInject);
  // Offline cache for Classic / COA / Ascension streams so marquee drops them immediately
  const offlineFromSkip = (fetchResult.skipped || []).map((s) => ({
    name: s.name,
    realmName: s.realm,
    realmSlug: s.realm,
    twitch: s.twitch
  }));
  const twitchWritten = writeTwitchCacheEntries(rootDir, qualifyingLive, offlineFromSkip);

  let syncStats = { synced: false };
  if (syncLive) {
    syncStats = syncPublicLeaderboards(rootDir, liveRoot);
    try {
      const asideSrc = recapPath(rootDir);
      const asideDst = path.join(liveRoot, DAILY_RECAP_REL);
      if (fs.existsSync(asideSrc) && fs.existsSync(liveRoot)) {
        fs.mkdirSync(path.dirname(asideDst), { recursive: true });
        fs.copyFileSync(asideSrc, asideDst);
        syncStats.asideSynced = true;
      }
    } catch {
      syncStats.asideSynced = false;
    }
  }

  // Last-run report for debugging
  saveJson(path.join(rootDir, 'backend', 'state', 'rio-fr-streaming-last-run.json'), {
    fetchedAt: fetchResult.fetchedAt,
    rioTotal: fetchResult.total,
    liveReturned: fetchResult.players.length,
    skippedNonRetail: fetchResult.skipped || [],
    mergeStats,
    injectStats,
    twitchWritten,
    syncStats,
    liveQualifying: qualifyingLive.map((p) => ({
      name: p.name,
      realm: p.realmName,
      score: p.score,
      boards: p.boards,
      twitch: p.twitch,
      viewers: p.viewers,
      gameId: p.streamGameId
    })),
    storeSize: Object.keys(store.players).length
  });

  return {
    ok: true,
    fetchedAt: fetchResult.fetchedAt,
    rioTotal: fetchResult.total,
    liveReturned: fetchResult.players.length,
    skippedNonRetail: fetchResult.skipped || [],
    mergeStats,
    injectStats,
    twitchWritten,
    syncStats,
    storeSize: Object.keys(store.players).length,
    liveQualifying: qualifyingLive
  };
}

function foldToken(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function classIdFromClassName(className) {
  const n = foldToken(className);
  if (!n) return null;
  for (const [id, label] of Object.entries(CLASS_NAMES)) {
    if (foldToken(label) === n) return Number(id);
  }
  return null;
}

function scoreFromRioProfile(profile) {
  const seasons = profile?.mythic_plus_scores_by_season || [];
  const current = seasons.find((row) => row && row.season === SEASON);
  const all = Number(current?.scores?.all);
  return Number.isFinite(all) ? all : 0;
}

function applyRioProfileToStoreEntry(entry, profile) {
  const prevSeason = entry.scoreSeason || null;
  const prevScore = Number(entry.score) || 0;
  const prevSpec = entry.specName || null;
  const prevClass = entry.className || null;
  const className = profile.class || entry.className;
  const main = resolveMainSpec(profile);
  const specName = main.specName || profile.active_spec_name || entry.specName;
  const specId = main.specId || resolveSpecIdByNames(className, specName) || entry.specId;
  const specMeta = SPEC_META[specId] || {};
  const classId = main.classId || classIdFromClassName(className) || entry.classId;
  const seasons = profile?.mythic_plus_scores_by_season || [];
  const currentSeason = seasons.find((row) => row && row.season === SEASON) || seasons[0];
  const mainSpecScore = specScoreFromSeason(currentSeason, specId);
  const allScore = scoreFromRioProfile(profile);
  const score = mainSpecScore > 0 ? mainSpecScore : allScore;
  const now = new Date().toISOString();
  const prevMain = Number(entry.mainSpecId) || 0;
  const specChanged = Boolean(prevMain && specId && prevMain !== specId);

  const next = { ...entry };
  if (prevSeason && prevSeason !== SEASON && prevScore > 0) {
    next.prevSeasonId = prevSeason;
    next.prevSeasonScore = prevScore;
    next.prevSpecName = prevSpec;
    next.prevClassName = prevClass;
  }
  next.score = score;
  next.scoreSeason = SEASON;
  next.lastScore = score;
  next.className = className;
  next.classId = classId;
  next.specName = specName;
  next.specId = specId;
  next.specIcon = specMeta.icon || entry.specIcon || null;
  next.role = rioRoleLabel(specMeta.role, profile.active_spec_role || entry.role);
  next.boards = boardsForCharacter(classId, specId, specName, className);
  next.mainSpecId = specId || entry.mainSpecId || null;
  next.profile_url = `https://raider.io/characters/eu/${entry.realmSlug}/${encodeURIComponent(entry.name)}?season=${SEASON}`;
  next.rioRefreshedAt = now;
  if (specChanged) {
    next.specChangedAt = now;
    next.prevSpecName = SPEC_META[prevMain]?.name || prevSpec;
    next.prevClassName = prevClass;
  } else if (foldToken(next.prevSpecName) && foldToken(next.prevSpecName) === foldToken(next.specName)) {
    next.prevSpecName = null;
    if (foldToken(next.prevClassName) === foldToken(next.className)) next.prevClassName = null;
  }
  return next;
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: n }, worker));
  return out;
}

/**
 * Refresh stored FR streamer RIO scores for the live season (S2).
 * Does not drop low scores: those stay in the store for the admin recap.
 */
async function refreshDiscoveredStreamerRioScoresUnlocked(rootDir, options = {}) {
  const concurrency = Number(options.concurrency) > 0 ? Number(options.concurrency) : 4;
  const rioClient = createFrRioClient(rootDir, 'refresh-scores');
  let terminal = null;
  const store = loadDiscoveryStore(rootDir);
  const entries = Object.values(store.players || {});
  let updated = 0;
  let failed = 0;
  let specChanged = 0;
  const started = Date.now();

  await mapPool(entries, concurrency, async (entry) => {
    if (terminal) return;
    if (!entry?.name || !entry?.realmSlug) {
      failed += 1;
      return;
    }
    try {
      const profile = await fetchCharacterProfile(entry.name, entry.realmSlug, {
        fields: `mythic_plus_scores_by_season:${SEASON}`,
        timeoutMs: 12000,
        retries: 1,
        bypassCache: true,
        rioTransport: rioClient.request
      });
      if (!profile) {
        failed += 1;
        return;
      }
      const next = applyRioProfileToStoreEntry(entry, profile);
      if (next.specChangedAt && next.specChangedAt !== entry.specChangedAt) specChanged += 1;
      store.players[entry.key] = next;
      updated += 1;
    } catch (e) {
      if (['FR_ADMISSION_CLOSED','FR_RIO_TERMINAL'].includes(e?.code)) terminal ||= e;
      else failed += 1;
    }
  });
  // Tous les workers sont drainés avant l’échec et avant de rendre R3 ; aucun export sur refus.
  if (terminal) throw terminal;

  store.updatedAt = new Date().toISOString();
  saveDiscoveryStore(rootDir, store);
  // Aside queue is only filled by live RIO-Twitch detections (discovery cron),
  // not by the daily score refresh of already-qualified store rows.
  const recap = loadLowRioDailyRecap(rootDir);
  return {
    ok: true,
    total: entries.length,
    updated,
    failed,
    specChanged,
    recap,
    ms: Date.now() - started
  };
}

function recapPlayerRow(p, extra = {}) {
  return {
    key: p.key,
    name: p.name,
    realmSlug: p.realmSlug,
    realmName: p.realmName,
    className: p.className || null,
    specName: p.specName || null,
    specIcon: p.specIcon || null,
    score: Number(p.score) || 0,
    scoreSeason: p.scoreSeason || null,
    prevSeasonScore: p.prevSeasonScore != null ? Number(p.prevSeasonScore) : null,
    prevSeasonId: p.prevSeasonId || null,
    prevClassName: p.prevClassName || null,
    prevSpecName: p.prevSpecName || null,
    twitch: p.twitch || null,
    boards: Array.isArray(p.boards) ? p.boards : [],
    viewers: p.viewers != null ? Number(p.viewers) : null,
    streamTitle: p.streamTitle || null,
    firstDetectedAt: p.firstDetectedAt || null,
    lastSeenLiveAt: p.lastSeenLiveAt || null,
    seenCount: p.seenCount || 0,
    reason: p.reason || 'rio-twitch-below-threshold',
    rioRefreshedAt: p.rioRefreshedAt || null,
    profile_url: p.profile_url || null,
    ...extra
  };
}

/**
 * Admin payload for /admin/streamers (Twitch): only RIO-Twitch live detections
 * with score < threshold, accumulated since startedAt (fresh window).
 */
function buildLowRioDailyRecap(asideStore, { threshold = LOW_RIO_THRESHOLD } = {}) {
  const store = asideStore && typeof asideStore === 'object'
    ? asideStore
    : { startedAt: null, players: {} };
  // Drop rows whose Twitch already has an admin-forced primary (Kissmah/manzai_tv, etc.).
  if (store.players && typeof store.players === 'object') {
    for (const [key, p] of Object.entries(store.players)) {
      if (hasTwitchLivePrimaryOverride(p?.twitch)) delete store.players[key];
    }
  }
  const aside = Object.values(store.players || {})
    .filter((p) => !hasTwitchLivePrimaryOverride(p?.twitch))
    .map((p) => recapPlayerRow(p))
    .sort((a, b) => {
      const liveDiff = String(b.lastSeenLiveAt || '').localeCompare(String(a.lastSeenLiveAt || ''));
      if (liveDiff) return liveDiff;
      return (Number(a.score) || 0) - (Number(b.score) || 0)
        || String(a.name).localeCompare(String(b.name), 'fr');
    });
  const now = new Date().toISOString();
  return {
    generatedAt: now,
    updatedAt: store.updatedAt || now,
    startedAt: store.startedAt || now,
    season: store.season || SEASON,
    threshold: Number(store.threshold) > 0 ? Number(store.threshold) : threshold,
    source: 'rio-twitch-live-below-threshold',
    counts: {
      aside: aside.length,
      lowScore: aside.length,
      store: aside.length,
      s2: aside.length,
      s1: 0,
      specChanged: 0
    },
    // Canonical list
    aside,
    // Backward-compatible alias used by older admin renderers
    lowScore: aside,
    specChanged: [],
    stillS1: [],
    players: store.players || {}
  };
}

function recapPath(rootDir) {
  return path.join(rootDir, DAILY_RECAP_REL);
}

function writeLowRioDailyRecap(rootDir, asideStore = null) {
  const store = asideStore || loadAsideStore(rootDir);
  if (!store.startedAt) store.startedAt = new Date().toISOString();
  store.season = SEASON;
  store.threshold = LOW_RIO_THRESHOLD;
  const payload = buildLowRioDailyRecap(store);
  // Persist both the admin view fields and the players map for incremental updates.
  saveJson(recapPath(rootDir), payload);
  return payload;
}

function loadLowRioDailyRecap(rootDir) {
  const asideStore = loadAsideStore(rootDir);
  const before = Object.keys(asideStore.players || {}).length;
  // Always rebuild view rows from the players map (source of truth).
  // Also drop + persist admin-forced primaries so they leave the queue for good.
  const payload = buildLowRioDailyRecap(asideStore);
  const after = Object.keys(asideStore.players || {}).length;
  if (after < before) {
    return writeLowRioDailyRecap(rootDir, asideStore);
  }
  return payload;
}

function purgeLowRioAsideUnlocked(rootDir, { startedAt = null } = {}) {
  const now = startedAt || new Date().toISOString();
  const empty = {
    startedAt: now,
    updatedAt: now,
    season: SEASON,
    threshold: LOW_RIO_THRESHOLD,
    players: {}
  };
  return writeLowRioDailyRecap(rootDir, empty);
}

/**
 * Drop one (or matching Twitch) entry from the “mis de côté” queue without
 * assigning a S2 primary. Discovery may re-add them on a later live detect.
 */
function removeAsideEntryUnlocked(rootDir, { key = null, twitch = null } = {}) {
  const asideStore = loadAsideStore(rootDir);
  const wantKey = key ? String(key) : '';
  const wantTwitch = twitch ? (normalizeTwitchHandle(twitch) || '') : '';
  if (!wantKey && !wantTwitch) {
    throw new Error('asideKey ou twitch requis');
  }
  let removed = 0;
  const removedRows = [];
  for (const [asideKey, row] of Object.entries(asideStore.players || {})) {
    const matchKey = wantKey && asideKey === wantKey;
    const matchTwitch = wantTwitch && (normalizeTwitchHandle(row?.twitch) || '') === wantTwitch;
    if (matchKey || matchTwitch) {
      removedRows.push(row);
      delete asideStore.players[asideKey];
      removed += 1;
    }
  }
  if (!removed) {
    return { removed: 0, rows: [] };
  }
  asideStore.updatedAt = new Date().toISOString();
  writeLowRioDailyRecap(rootDir, asideStore);
  return { removed, rows: removedRows };
}

// Admission HTTP FR : coordination des producteurs de ce module, indépendante du cœur R3.
function createFrRioAdmissionProtocol() {
  // Un callback = un seul transport HTTP attendu, jamais un helper multi-requêtes.
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const { spawnSync } = require('child_process');
  const { AsyncLocalStorage } = require('async_hooks');
  const context = new AsyncLocalStorage();
  const callbackFailure = Symbol('callbackFailure');
  const CAP = 200, WINDOW_MS = 60000, RETENTION_MS = WINDOW_MS + 1, MAX_BYTES = 32768;
  const PRODUCERS = new Set(['collection', 'discovery', 'refresh-scores', 'backfill', 'admin-assignment']);
  const systemClock = {
    now: () => ({ mono: Number(process.hrtime.bigint() / 1000000n), wall: Date.now(),
      boot: fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim() }),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms))
  };
  function fail(reason) { const e = new Error('Admission FR refusée : ' + reason); e.code = 'FR_ADMISSION_CLOSED'; return e; }
  function envelope(state) { const body = JSON.stringify(state); return JSON.stringify({ state, sha256: crypto.createHash('sha256').update(body).digest('hex') }); }
  function initialState(anchor, clock = systemClock) {
    const t = clock.now();
    return envelope({ version: 1, dev: anchor.dev, ino: anchor.ino, boot: t.boot,
      lastMono: t.mono, lastWall: t.wall, completed: [], active: false });
  }
  function createAdmission({ root, anchor, producer, clock = systemClock, maxWaitMs = 120000 }) {
    if (!PRODUCERS.has(producer)) throw fail('producteur hors périmètre');
    const required = ['dev', 'ino', 'parentDev', 'parentIno', 'uid', 'gid', 'mode'];
    if (!anchor || required.some(k => !Number.isSafeInteger(anchor[k])) || typeof anchor.acl !== 'string') throw fail('ancre admin absente');
    const parent = path.join(root, 'fr-writers'), file = 'fr-admission.v1';
    function checkParent(fd) {
      const a = fs.fstatSync(fd), b = fs.lstatSync(parent);
      if (!a.isDirectory() || a.dev !== anchor.parentDev || a.ino !== anchor.parentIno ||
        a.uid !== anchor.uid || a.gid !== anchor.gid || (a.mode & 0o7777) !== 0o755 || b.dev !== a.dev || b.ino !== a.ino || b.isSymbolicLink()) throw fail('parent remplacé ou permissions différentes');
    }
    function checkFile(parentFd, fd) {
      checkParent(parentFd);
      const a = fs.fstatSync(fd), b = fs.lstatSync(`/proc/self/fd/${parentFd}/${file}`);
      if (!a.isFile() || a.nlink !== 1 || a.dev !== anchor.dev || a.ino !== anchor.ino ||
        a.uid !== anchor.uid || a.gid !== anchor.gid || (a.mode & 0o7777) !== anchor.mode || b.dev !== a.dev || b.ino !== a.ino || b.isSymbolicLink()) throw fail('registre remplacé ou permissions différentes');
      const acl = spawnSync('/usr/bin/getfacl', ['--omit-header', '--numeric', '--absolute-names', '--', '/proc/self/fd/3'],
        { stdio: ['ignore', 'pipe', 'pipe', fd], encoding: 'utf8', timeout: 2000, maxBuffer: 4096 });
      if (acl.error || acl.status !== 0 || acl.stdout.trim() !== anchor.acl) throw fail('ACL du registre différente ou illisible');
    }
    function read(fd) {
      const size = fs.fstatSync(fd).size;
      if (size < 2 || size > MAX_BYTES) throw fail('taille du registre invalide');
      const buffer = Buffer.alloc(size); if (fs.readSync(fd, buffer, 0, size, 0) !== size) throw fail('lecture incomplète');
      let parsed; try { parsed = JSON.parse(buffer.toString('utf8')); } catch (_) { throw fail('JSON déchiré'); }
      const s = parsed.state;
      if (!s || envelope(s) !== buffer.toString('utf8') || s.version !== 1 || s.dev !== anchor.dev || s.ino !== anchor.ino ||
        typeof s.boot !== 'string' || !s.boot || s.boot.length > 64 || !Number.isSafeInteger(s.lastMono) || s.lastMono < 0 || !Number.isSafeInteger(s.lastWall) || s.lastWall < 0 ||
        !Array.isArray(s.completed) || s.completed.length > CAP || s.completed.some((v, i) => !Number.isSafeInteger(v) || v < 0 || v > s.lastMono || (i && v < s.completed[i - 1])) ||
        typeof s.active !== 'boolean' || (s.active && s.completed.length >= CAP)) throw fail('checksum ou état invalide');
      return s;
    }
    function time(s) {
      const t = clock.now();
      if (!Number.isSafeInteger(t.mono) || !Number.isSafeInteger(t.wall) || t.boot !== s.boot || t.mono < s.lastMono || t.wall < s.lastWall) throw fail('reboot ou horloge reculée');
      return t;
    }
    function persist(fd, s, t) {
      s.lastMono = t.mono; s.lastWall = t.wall;
      const body = Buffer.from(envelope(s)); if (body.length > MAX_BYTES) throw fail('état trop grand');
      let offset = 0; while (offset < body.length) { const n = fs.writeSync(fd, body, offset, body.length - offset, offset); if (!n) throw fail('écriture incomplète'); offset += n; }
      fs.ftruncateSync(fd, body.length); fs.fdatasyncSync(fd);
    }
    async function run(start) {
      if (context.getStore()) throw fail('admission imbriquée interdite');
      if (typeof start !== 'function') throw fail('transport attendu requis');
      return context.run(true, async () => {
        let parentFd, fd;
        const deadline = clock.now().mono + maxWaitMs;
        try {
          parentFd = fs.openSync(parent, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
          checkParent(parentFd);
          fd = fs.openSync(`/proc/self/fd/${parentFd}/${file}`, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
          checkFile(parentFd, fd);
          for (;;) {
            const locked = spawnSync('/usr/bin/flock', ['--exclusive', '--nonblock', '3'],
              { stdio: ['ignore', 'pipe', 'pipe', fd], timeout: 2000, maxBuffer: 4096 });
            if (locked.error || ![0, 1].includes(locked.status)) throw fail('mutex indisponible');
            if (!locked.status) break;
            if (clock.now().mono >= deadline) throw fail('attente mutex expirée');
            await clock.sleep(25);
          }
          checkFile(parentFd, fd);
          const s = read(fd);
          let t = time(s);
          if (s.active) { // Ancien détenteur mort : l’envoi possible est antérieur à cette observation.
            s.completed.push(t.mono); s.active = false; persist(fd, s, t);
          }
          for (;;) {
            t = time(s);
            if (t.mono >= deadline) throw fail('attente budget expirée');
            // Les timestamps sont tronqués à la ms : +1ms garde un majorant sûr du départ réel.
            s.completed = s.completed.filter(v => t.mono - v < RETENTION_MS);
            if (s.completed.length < CAP) break;
            await clock.sleep(Math.min(s.completed[0] + RETENTION_MS - t.mono + 1, Math.max(1, deadline - t.mono)));
            checkFile(parentFd, fd);
          }
          s.active = true; persist(fd, s, t); // Durable AVANT le callback, mutex toujours détenu.
          checkFile(parentFd, fd); time(s);
          let value, original, rejected = false;
          try { value = await start(); } catch (e) { original = e; rejected = true; }
          try {
            checkFile(parentFd, fd); t = time(s);
            s.completed.push(t.mono); s.active = false; persist(fd, s, t);
          } catch (e) { if (rejected) e.cause = original; throw e; }
          if (rejected) throw { [callbackFailure]: true, original };
          return value;
        } finally {
          if (fd !== undefined) fs.closeSync(fd);
          if (parentFd !== undefined) fs.closeSync(parentFd);
        }
      }).catch(e => {
        if (e && e[callbackFailure]) throw e.original;
        if (e?.code === 'FR_ADMISSION_CLOSED') throw e;
        const closed = fail('I/O du registre indisponible (' + (e?.code || e?.name || 'erreur') + ')'); closed.cause = e; throw closed;
      });
    }
    return { run };
  }
  return { createAdmission, initialState, CAP, WINDOW_MS };
}
const FR_RIO_ADMISSION_ANCHOR = {"dev":2049,"ino":1603693,"parentDev":2049,"parentIno":1585128,"uid":1000,"gid":110,"mode":432,"acl":"user::rw-\nuser:997:rw-\ngroup::r--\nmask::rw-\nother::---"}; // FR_ADMISSION_ANCHOR_V1 : rendu admin déterministe avant activation.
const frRioAdmissionProtocol = createFrRioAdmissionProtocol();
function assertPublicUrl142(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'raider.io' || parsed.port || parsed.username || parsed.password) throw new Error('Raider.io URL refusée');
}
function frRioTerminal(message) { const e = new Error(message); e.code = 'FR_RIO_TERMINAL'; return e; }
// Un seul https.request natif, agent dédié : aucun retry interne ni suivi de redirection.
function frRioFetchOnce(url, options = {}) {
  assertPublicUrl142(url);
  return new Promise((resolve, reject) => {
    let req, response, timer, ended = false, closed = false, result, error;
    const signal = options.signal;
    const settle = () => {
      if (!closed || (!ended && !error)) return;
      clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(result);
    };
    const stop = e => {
      const headers = response?.headers || {};
      const refused = [401,403,429].includes(response?.statusCode) || headers['retry-after'] !== undefined ||
        String(headers['x-ratelimit-remaining']) === '0' || headers['cf-mitigated'] === 'challenge' || headers['www-authenticate'] !== undefined;
      // Des en-têtes de refus déjà reçus ne redeviennent pas un timeout réseau réessayable.
      error ||= refused && e?.code !== 'FR_RIO_TERMINAL'
        ? frRioTerminal(`Réponse RIO interrompue après refus HTTP ${response.statusCode}`) : e;
      response?.destroy();
      if (req) req.destroy(); else closed = true;
      settle();
    };
    const abort = () => stop(signal?.reason instanceof Error ? signal.reason : new Error('Transport RIO annulé'));
    timer = setTimeout(() => { const e = new Error('Transport RIO expiré'); e.name = 'TimeoutError'; stop(e); }, options.timeoutMs || 20000);
    try {
      req = https.request(url, { method: 'GET', headers: options.headers || {}, agent: false }, res => {
        response = res;
        const chunks = []; let length = 0;
        const limit = res.statusCode >= 400 ? 4096 : 16 * 1024 * 1024;
        res.on('data', chunk => {
          length += chunk.length;
          if (length > limit) { stop(frRioTerminal('Réponse RIO trop grande : arrêt sans exception privée')); return; }
          chunks.push(Buffer.from(chunk));
        });
        res.on('error', stop);
        res.on('aborted', () => stop(new Error('Réponse RIO interrompue')));
        res.on('end', () => {
          if (error) return;
          try {
            const headers = Object.fromEntries(Object.entries(res.headers).filter(([,v]) => v !== undefined).map(([k,v]) => [k, Array.isArray(v) ? v.join(', ') : String(v)]));
            let bytes = Buffer.concat(chunks);
            const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
            try {
              if (encoding === 'gzip') bytes = require('zlib').gunzipSync(bytes, { maxOutputLength: limit });
              else if (encoding === 'deflate') bytes = require('zlib').inflateSync(bytes, { maxOutputLength: limit });
              else if (encoding === 'br') bytes = require('zlib').brotliDecompressSync(bytes, { maxOutputLength: limit });
              else if (encoding && encoding !== 'identity') throw new Error('encodage refusé');
            } catch (_) { throw frRioTerminal('Encodage/taille RIO invalide : arrêt'); }
            const body = [204,205,304].includes(res.statusCode) ? null : bytes;
            result = new Response(body, { status: res.statusCode, headers }); ended = true;
          } catch (e) { stop(e); return; }
          settle();
        });
      });
      req.on('error', stop);
      req.on('close', () => { closed = true; if (!ended && !error) { stop(new Error('Transport RIO fermé avant fin')); return; } settle(); });
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) { abort(); return; }
      req.end();
    } catch (e) { stop(e); }
  });
}
function createFrRioClient(root, producer) {
  const admission = frRioAdmissionProtocol.createAdmission({ root, producer, anchor: FR_RIO_ADMISSION_ANCHOR });
  let fatal = null;
  const run = operation => admission.run(async () => { if (fatal) throw fatal; return operation(); }).catch(e => {
    if (['FR_ADMISSION_CLOSED','FR_RIO_TERMINAL'].includes(e?.code)) fatal ||= e;
    throw e;
  });
  const request = (url, timeoutMs = 7000, headers = { 'User-Agent': 'Mozilla/5.0 (compatible; guez.io-wow-news/1.1; +https://guez.io)' }) => run(async () => {
    let res;
    try { res = await frRioFetchOnce(url, { timeoutMs, headers }); }
    catch (e) { if (e.code === 'FR_RIO_TERMINAL') { fatal ||= e; throw fatal; } return { status: 0, data: null, timedOut: e.name === 'TimeoutError' }; }
    if ([401,403,429].includes(res.status) || (res.status >= 300 && res.status < 400) || res.headers.has('retry-after') ||
      res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('cf-mitigated') === 'challenge' || res.headers.has('www-authenticate')) {
      fatal ||= frRioTerminal('Accès RIO refusé : arrêt du producteur FR'); throw fatal;
    }
    let data; try { data = await res.json(); } catch (_) { console.warn('[RIO FR] réponse JSON invalide'); data = null; }
    return { status: res.status, data };
  });
  return { run, request };
}
// Fin admission HTTP FR.

// FR writer protocol v1. flock belongs to the Node-owned open file description.
const { AsyncLocalStorage } = require('node:async_hooks');
const { spawnSync: frSpawnSync } = require('node:child_process');
const frWriterContext = new AsyncLocalStorage();
const FR_LOCK_HELPER = String.raw`import os,sys,stat,fcntl
fd=3;parent=4;p=sys.argv[1];directory=os.path.dirname(p);name=os.path.basename(p)
s=os.fstat(fd);d=os.fstat(parent)
def check():
 n=os.stat(p,follow_symlinks=False);r=os.stat(name,dir_fd=parent,follow_symlinks=False);q=os.stat(directory,follow_symlinks=False)
 if not stat.S_ISDIR(d.st_mode) or stat.S_IMODE(d.st_mode)!=0o755 or (d.st_dev,d.st_ino)!=(q.st_dev,q.st_ino):sys.exit(74)
 if not stat.S_ISREG(s.st_mode) or s.st_nlink!=1 or stat.S_IMODE(s.st_mode)!=0o640:sys.exit(74)
 if (s.st_dev,s.st_ino)!=(n.st_dev,n.st_ino) or (s.st_dev,s.st_ino)!=(r.st_dev,r.st_ino):sys.exit(74)
check()
try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
except BlockingIOError:sys.exit(73)
check()
if os.pread(fd,128,0)!=b'fr-writers-v1:active\n':sys.exit(75)
`;
function withFrWriterLock(rootDir, operation) {
  const root = fs.realpathSync(rootDir);
  const dataPath = path.join(root, 'data');
  if (fs.realpathSync(dataPath) !== dataPath || !fs.lstatSync(dataPath).isDirectory()) throw new Error('Noncanonical FR data directory');
  const lockDir = path.join(root, 'fr-writers');
  const lockPath = path.join(lockDir, 'fr-writers.lock');
  const current = frWriterContext.getStore();
  const verify = (context) => {
    const d = fs.fstatSync(context.parentFd), q = fs.lstatSync(lockDir);
    const a = fs.fstatSync(context.fd), b = fs.lstatSync(lockPath);
    const anchored = fs.lstatSync(`/proc/self/fd/${context.parentFd}/fr-writers.lock`);
    if (!d.isDirectory() || !q.isDirectory() || (d.mode & 0o7777) !== 0o755
        || d.dev !== q.dev || d.ino !== q.ino || d.dev !== context.parentDev || d.ino !== context.parentIno
        || !a.isFile() || !b.isFile() || !anchored.isFile() || a.nlink !== 1 || (a.mode & 0o7777) !== 0o640
        || a.dev !== b.dev || a.ino !== b.ino || a.dev !== anchored.dev || a.ino !== anchored.ino
        || a.dev !== context.dev || a.ino !== context.ino) throw new Error('FR writer lock parent/inode changed');
  };
  if (current && current.active) {
    if (current.root !== root) throw new Error('Nested FR writer roots differ');
    verify(current);
    return operation();
  }
  const parentFd = fs.openSync(lockDir, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  let fd = null, closed = false;
  const close = () => { if (!closed) { closed = true; try { if (fd !== null) fs.closeSync(fd); } finally { fs.closeSync(parentFd); } } };
  try {
    // No O_CREAT: only the separately reviewed installer may create this inode.
    fd = fs.openSync(lockPath, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd), parent = fs.fstatSync(parentFd);
    const context = { root, fd, parentFd, dev: st.dev, ino: st.ino, parentDev: parent.dev, parentIno: parent.ino, active: true };
    verify(context);
    const result = frSpawnSync('/usr/bin/python3', ['-I', '-c', FR_LOCK_HELPER, lockPath], {
      stdio: ['ignore', 'pipe', 'pipe', fd, parentFd], timeout: 1500, maxBuffer: 8192
    });
    if (result.error || result.status !== 0) {
      const error = new Error(result.status === 73 ? 'FR writer busy; retry after the current operation' : 'FR writer lock unavailable or inactive');
      error.code = result.status === 73 ? 'FR_WRITER_BUSY' : 'FR_WRITER_LOCK_INVALID';
      throw error;
    }
    verify(context);
    const release = () => { context.active = false; close(); };
    return frWriterContext.run(context, () => {
      try {
        const value = operation();
        if (value && typeof value.then === 'function') return Promise.resolve(value).finally(release);
        release();
        return value;
      } catch (error) { release(); throw error; }
    });
  } catch (error) { close(); throw error; }
}

function injectDiscoveredIntoLeaderboards(...args) { return withFrWriterLock(args[0], () => injectDiscoveredIntoLeaderboardsUnlocked(...args)); }
function syncPublicLeaderboards(...args) { return withFrWriterLock(args[0], () => syncPublicLeaderboardsUnlocked(...args)); }
function runFrStreamerDiscovery(...args) { return withFrWriterLock(args[0], () => runFrStreamerDiscoveryUnlocked(...args)); }
function refreshDiscoveredStreamerRioScores(...args) { return withFrWriterLock(args[0], () => refreshDiscoveredStreamerRioScoresUnlocked(...args)); }
function purgeLowRioAside(...args) { return withFrWriterLock(args[0], () => purgeLowRioAsideUnlocked(...args)); }
function removeAsideEntry(...args) { return withFrWriterLock(args[0], () => removeAsideEntryUnlocked(...args)); }
module.exports = {
  createFrRioAdmissionProtocol, createFrRioClient, frRioFetchOnce,
  withFrWriterLock,
  MIN_SCORE,
  LOW_RIO_THRESHOLD,
  STORE_REL,
  DAILY_RECAP_REL,
  RETAIL_WOW_TWITCH_GAME_IDS,
  CLASSIC_WOW_TWITCH_GAME_IDS,
  isCurrentRetailWowStream,
  fetchLiveFrenchStreamers,
  hydrateProfileStreamSeeds,
  buildPlayerFromProfileStream,
  PROFILE_STREAM_SEEDS,
  getLiveFrenchStreamersCached,
  saveLiveSnapshot,
  loadDiscoveryStore,
  saveDiscoveryStore,
  loadAsideStore,
  loadDiscoveredSeeds,
  mergeIntoStore,
  injectDiscoveredIntoLeaderboards,
  syncPublicLeaderboards,
  runFrStreamerDiscovery,
  refreshDiscoveredStreamerRioScores,
  buildLowRioDailyRecap,
  writeLowRioDailyRecap,
  loadLowRioDailyRecap,
  purgeLowRioAside,
  removeAsideEntry,
  boardsForCharacter,
  parseSearchMatch,
  resolveDiscoverySpec
};

const fs = require('fs');
const path = require('path');
const boardsMod = require('../config/boards');
const { ACTIVE_SEASON_ID, allSpecsMinScore } = require('../config/seasons');
const BOARDS = typeof boardsMod.getBoardsForSeason === 'function'
  ? boardsMod.getBoardsForSeason(ACTIVE_SEASON_ID)
  : boardsMod;
const { resolveSpecIcon } = require('./wow-spec-icons');
const { SPEC_META } = require('./spec-meta');
const { REGIONS, getLeaderboardDataDir } = require('./leaderboard-region');
const { fetchCharacterRioDetails, extractTwitchProfile } = require('./player-profile');
const { normalizeTwitchHandle, fetchTwitchLiveByHandles, resolveStreamStatus } = require('./twitch-live');
const { resolvePlayerRealmSlug, canonicalRealmSlug } = require('./realm-slug');
const {
  getDynamicPrimaryOverride,
  getDynamicManualHandleMap,
  listDynamicPrimaryOverrides
} = require('./twitch-live-overrides');

const HANDLE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Align with the 2-min cron so offline→live transitions are picked up every run. */
const LIVE_CACHE_TTL_MS = 100 * 1000;
/**
 * Hard ceiling for reusing a cached `live` flag when Twitch could not be checked
 * (failed/skipped GQL batch). Based on `liveAt` = timestamp of the last successful
 * live check (GQL or RIO streaming), NOT `streamStartedAt` (stream start: a 6 h stream
 * is legitimately old) nor `fetchedAt` (handle/RIO profile fetch, 7 d TTL).
 */
const LIVE_STATUS_MAX_AGE_MS = 10 * 60 * 1000;
const ALL_SPECS_MIN_SCORE = allSpecsMinScore(ACTIVE_SEASON_ID);
const ALL_SPECS_OTHER_BOARD_ID = 'all-specs-other';

function resolvePlayerSpecIcon(player) {
  return resolveSpecIcon({
    spec_icon: player?.spec_icon,
    specId: player?.specId || player?.spec_id,
    spec_name: player?.spec_name,
    className: player?.class || player?.className,
    boardId: player?.boardId
  });
}

/** Per-handle display overrides for the global Twitch live panel. */
const TWITCH_LIVE_ENTRY_OVERRIDES = {
  lafrenchpatate: {
    boardIds: ['dk-unholy'],
    displayName: 'Rottenpotato'
  },
  // RIO “streaming now” stays on Lapigeon (Twitch linked there). Marquee main = shaman.
  lapi: {
    primary: { name: 'Lapinacolada', realm: 'Archimonde' }
  },
  // RIO stays on Taylorfist (WW). Marquee main = DH Devourer.
  tyyra: {
    primary: { name: 'Tÿyra', realm: 'Hyjal' }
  },
  // RIO stays on Kissmah (monk). Marquee main = Holy Paladin.
  manzai_tv: {
    primary: { name: 'Kyrshaa', realm: 'Archimonde' }
  },
  // RIO / store may stay on another alt; marquee main = requested character.
  rouge_treize: {
    primary: { name: 'Kolle', realm: 'Khaz Modan' }
  },
  solkarine: {
    primary: { name: 'Solkamage', realm: 'Hyjal' }
  },
  gromaya: {
    // Meta filled at runtime from boards (score/spec); boards hint for synth.
    primary: { name: 'Gromleboeuf', realm: 'Hyjal', boards: ['dk-blood'] }
  },
  razhagtw: {
    primary: { name: 'Razhag', realm: 'Draenor' }
  },
  // RIO “streaming now” stays on Nstab (Assassination, Twitch linked there).
  // Marquee main = Nsdh Havoc (admin override — never auto title-parse).
  nstab_: {
    primary: { name: 'Nsdh', realm: 'Hyjal' }
  },
  // Twitch non lié sur RIO ; marquee main = Louveaytchou Frost.
  huskaxs: {
    primary: { name: 'Louveaytchou', realm: 'Hyjal' }
  },
  // Twitch non lié sur RIO ; marquee main = Aseylia Resto (alt Aseylïa Pres).
  aseylia: {
    primary: { name: 'Aseylia', realm: 'Hyjal', boards: ['druid-resto'] }
  },
  // Twitch non lié sur RIO ; hors classements (crawl). Main = Fakevoker Pres (alt Fakëheal Holy).
  // Méta figée au 14/11/2026 (RIO S2 3460.2), remplacée par la ligne du classement dès qu'il y entre.
  fakeheal66: {
    primary: {
      name: 'Fakevoker',
      realm: 'Ysondre',
      boards: ['evoker-pres'],
      classId: 13,
      specName: 'Preservation',
      specIcon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-preservation-class-icon.webp',
      score: 3460.2
    }
  }
};

/** Below this S2 score, auto marquee rows are set aside for /admin Twitch review. */
const MARQUEE_ASIDE_MAX_SCORE = 1500;

/**
 * Manual Twitch handles for players who did not link Twitch on Raider.io.
 * Keys match leaderboardPlayerKey(name, realm): lowercased "name-realm".
 */
const MANUAL_TWITCH_HANDLES = {
  'meliáná-hyjal': 'oo_babydooll_oo',
  'tomthxx-hyjal': 'tomthxtv',
  'tomthxtv-hyjal': 'tomthxtv',
  // flyeretyankee multi-char (Yänkwild has no RIO social; others already linked)
  'yänkwild-hyjal': 'flyeretyankee',
  'flyermonk-hyjal': 'flyeretyankee',
  'flyerwïng-hyjal': 'flyeretyankee',
  // Marquee Twitch links (RIO social often missing or on another alt)
  'kolle-khaz modan': 'rouge_treize',
  'razhag-draenor': 'razhagtw',
  'maysx-ysondre': 'maylie_tv',
  'kwality-archimonde': 'sickhots',
  'hénouch-dalaran': 'aaliienor',
  'solkamage-hyjal': 'solkarine',
  'azgarok-tarren mill': 'azgarok',
  'astralâya-dalaran': 'astralaya',
  'magélius-hyjal': 'boubou_xe',
  'mostharanir-ysondre': 'mostawow',
  'ønoo-hyjal': 'oonolive',
  'gromleboeuf-hyjal': 'gromaya',
  'naeshka-hyjal': 'whast__',
  // Mage Frost Hyjal — Twitch non lié sur RIO
  'louveaytchou-hyjal': 'huskaxs',
  // Druid Resto + Evoker Pres Hyjal — Twitch non lié sur RIO
  'aseylia-hyjal': 'aseylia',
  'aseylïa-hyjal': 'aseylia',
  // Warlock Demo Ysondre — Twitch non lié sur RIO (alt Holypotato a le social)
  'darthpotato-ysondre': 'lafrenchpatate',
  // Evoker Pres + Priest Holy Ysondre — Twitch non lié sur RIO
  'fakevoker-ysondre': 'fakeheal66',
  'fakëheal-ysondre': 'fakeheal66'
};

function resolveLiveEntryOverride(handle) {
  const key = String(handle || '').toLowerCase().trim();
  if (!key) return null;
  const dynamic = getDynamicPrimaryOverride(key);
  const staticOverride = TWITCH_LIVE_ENTRY_OVERRIDES[key] || null;
  if (!dynamic && !staticOverride) return null;
  // Dynamic admin assign wins for primary / displayName; static boardIds kept if any.
  return {
    ...(staticOverride || {}),
    ...(dynamic
      ? {
          primary: dynamic.primary,
          displayName: dynamic.displayName || dynamic.primary?.name || staticOverride?.displayName
        }
      : {})
  };
}

function resolveManualTwitchHandle(player) {
  if (!player) return null;
  const key = leaderboardPlayerKey(player.name, player.realm);
  const dynamicMap = getDynamicManualHandleMap();
  return normalizeTwitchHandle(
    dynamicMap[key] || MANUAL_TWITCH_HANDLES[key] || null
  );
}

function applyTwitchLiveEntryOverrides(entry) {
  const override = resolveLiveEntryOverride(entry.handle);
  if (!override) return entry;

  let next = { ...entry };
  if (Array.isArray(override.boardIds) && override.boardIds.length) {
    const allowedBoards = new Set(override.boardIds);
    const characters = (next.characters || []).filter((character) => allowedBoards.has(character.boardId));
    if (!characters.length) return null;
    next = {
      ...next,
      displayName: override.displayName || next.displayName || null,
      boardIds: (next.boardIds || []).filter((boardId) => allowedBoards.has(boardId)),
      characters
    };
  } else if (override.displayName) {
    next = { ...next, displayName: override.displayName };
  }
  return next;
}

/**
 * Fill thin primary overrides (often only name/realm in code) from board rows.
 */
function enrichPrimaryFromPlayers(primary, players = []) {
  if (!primary?.name) return primary;
  const primaryKey = characterIdentityKey(primary.name, primary.realm);
  const hit = (players || []).find(
    (p) => characterIdentityKey(p.name, p.realm || p.realmName) === primaryKey
  );
  if (!hit) return primary;
  const hitScore = Number(hit.score);
  const primaryScore = Number(primary.score);
  const boards =
    Array.isArray(primary.boards) && primary.boards.length
      ? primary.boards
      : hit.boardId
        ? [hit.boardId]
        : Array.isArray(hit.boards)
          ? hit.boards
          : [];
  return {
    ...primary,
    score:
      Number.isFinite(primaryScore) && primaryScore > 0
        ? primaryScore
        : Number.isFinite(hitScore) && hitScore > 0
          ? hitScore
          : primary.score,
    specName: primary.specName || hit.spec_name || hit.specName || null,
    specIcon: primary.specIcon || hit.spec_icon || hit.specIcon || null,
    boards,
    classId: primary.classId || classIdFromCharacter(hit) || hit.classId || null
  };
}

function applyTwitchLivePrimaryCharacter(entry, enrichPlayers = []) {
  const override = resolveLiveEntryOverride(entry.handle);
  const rawPrimary = override?.primary;
  if (!rawPrimary?.name) return entry;

  const primary = enrichPrimaryFromPlayers(rawPrimary, [
    ...(entry.characters || []),
    ...(enrichPlayers || [])
  ]);

  const primaryKey = characterIdentityKey(primary.name, primary.realm);
  let characters = (entry.characters || []).map((character) => ({
    ...character,
    streaming: characterIdentityKey(character.name, character.realm) === primaryKey
  }));
  let chosen = characters.find((character) => character.streaming);

  // Admin-assigned S2 main may not be on a board yet (score < floor) — synthesize.
  if (!chosen) {
    const synthScore = Number(primary.score);
    chosen = {
      name: primary.name,
      realm: primary.realm,
      boardId: Array.isArray(primary.boards) && primary.boards[0] ? primary.boards[0] : null,
      spec_name: primary.specName || null,
      spec_icon: primary.specIcon || null,
      score: Number.isFinite(synthScore) && synthScore > 0 ? synthScore : null,
      streaming: true
    };
    characters = [...characters.map((c) => ({ ...c, streaming: false })), chosen];
  } else if (!chosen.spec_name || !(Number(chosen.score) > 0) || !chosen.spec_icon) {
    // Thin synth / stale alt row — merge enriched primary meta onto the streaming char.
    const synthScore = Number(primary.score);
    const chosenScore = Number(chosen.score);
    chosen = {
      ...chosen,
      boardId: chosen.boardId
        || (Array.isArray(primary.boards) && primary.boards[0] ? primary.boards[0] : null),
      spec_name: chosen.spec_name || primary.specName || null,
      spec_icon: chosen.spec_icon || primary.specIcon || null,
      score:
        Number.isFinite(chosenScore) && chosenScore > 0
          ? chosenScore
          : Number.isFinite(synthScore) && synthScore > 0
            ? synthScore
            : chosen.score,
      streaming: true
    };
    characters = characters.map((c) =>
      characterIdentityKey(c.name, c.realm) === primaryKey ? chosen : c
    );
  }

  const classId =
    classIdFromCharacter(chosen)
    || Number(primary.classId)
    || null;
  const outScore = Number(chosen.score) > 0
    ? chosen.score
    : (Number(primary.score) > 0 ? primary.score : null);
  return {
    ...entry,
    displayName: override.displayName || chosen.name,
    characters,
    streamingClassId: classId,
    streaming: {
      name: chosen.name,
      realm: chosen.realm,
      classId,
      spec_name: chosen.spec_name || primary.specName || null,
      spec_icon: chosen.spec_icon || primary.specIcon || null,
      score: outScore
    }
  };
}

function shouldIncludeLiveCharacter(character) {
  const override = resolveLiveEntryOverride(character.handle);
  if (!override) return true;
  if (!Array.isArray(override.boardIds) || !override.boardIds.length) return true;
  return override.boardIds.includes(character.boardId);
}

function characterIdentityKey(name, realm) {
  return `${String(name || '').toLowerCase().trim()}-${canonicalRealmSlug(realm || '')}`;
}

function classIdFromStreamingPlayer(player) {
  const n = Number(player?.classId);
  if (Number.isFinite(n) && n >= 1 && n <= 13) return n;
  return null;
}

function foldToken(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const BOARD_CLASS_ID = {
  'warrior-all': 1,
  'warrior-arms': 1,
  'paladin-holy': 2,
  'paladin-prot': 2,
  'paladin-ret': 2,
  'hunter-all': 3,
  'hunter-survival': 3,
  'rogue-all': 4,
  'rogue-assassination': 4,
  'rogue-outlaw': 4,
  'rogue-subtlety': 4,
  'priest-discipline': 5,
  'priest-shadow': 5,
  'dk-blood': 6,
  'dk-frost': 6,
  'dk-unholy': 6,
  'shaman-ele': 7,
  'shaman-enh': 7,
  'shaman-heal': 7,
  'mage-arcane': 8,
  'warlock-demonology': 9,
  'monk-tank': 10,
  'monk-heal': 10,
  'monk-dps': 10,
  'druid-balance': 11,
  'druid-feral': 11,
  'druid-resto': 11,
  'druid-tank': 11,
  'dh-devourer': 12,
  'dh-havoc': 12,
  'dh-vengeance': 12,
  'evoker-aug': 13,
  'evoker-dev': 13,
  'evoker-pres': 13
};

function classIdFromCharacter(character) {
  const spec = foldToken(character?.spec_name);
  if (spec) {
    const hits = Object.values(SPEC_META).filter((meta) => foldToken(meta.name) === spec);
    if (hits.length === 1) return hits[0].classId;
    // Protection / Holy / Frost / Restoration exist in several classes:
    // the spec icon file names the class (paladin-protection-class-icon.webp).
    const iconFile = String(character?.spec_icon || '').split(/[?#]/)[0].split('/').pop();
    const byIcon = iconFile
      ? hits.filter((meta) => String(meta.icon || '').split('/').pop() === iconFile)
      : [];
    if (byIcon.length === 1) return byIcon[0].classId;
  }
  const boardId = String(character?.boardId || '');
  if (BOARD_CLASS_ID[boardId]) return BOARD_CLASS_ID[boardId];
  return null;
}

/**
 * Marquee character pick (no Twitch-title parsing):
 * highest S2 RIO among tracked alts on that handle.
 */
function pickHighestScoreCharacter(characters) {
  const list = Array.isArray(characters) ? characters : [];
  if (!list.length) return null;
  return [...list].sort(
    (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0)
      || String(a.name || '').localeCompare(String(b.name || ''), 'fr')
  )[0];
}

function hasTwitchLivePrimaryOverride(handle) {
  const override = resolveLiveEntryOverride(handle);
  return Boolean(override?.primary?.name);
}

/** Static + admin primary overrides — polled for marquee even if S2 score < ALL_SPECS floor. */
function listPrimaryOverrideHandles() {
  const handles = new Set();
  for (const [handle, ov] of Object.entries(TWITCH_LIVE_ENTRY_OVERRIDES)) {
    if (ov?.primary?.name) {
      const key = normalizeTwitchHandle(handle);
      if (key) handles.add(key);
    }
  }
  for (const entry of listDynamicPrimaryOverrides()) {
    if (!entry?.primary?.name) continue;
    const key = normalizeTwitchHandle(entry.handle);
    if (key) handles.add(key);
  }
  return [...handles];
}

function rioStreamingByHandle(players) {
  const map = new Map();
  for (const player of players || []) {
    const handle = normalizeTwitchHandle(player.twitch);
    if (!handle) continue;
    const prev = map.get(handle);
    if (!prev) {
      map.set(handle, player);
      continue;
    }
    // Prefer the row with more viewers if the same Twitch is on several chars.
    if ((Number(player.viewers) || 0) > (Number(prev.viewers) || 0)) {
      map.set(handle, player);
    }
  }
  return map;
}

async function loadRioStreamingByHandle(rootDir) {
  try {
    const { getLiveFrenchStreamersCached } = require('./rio-fr-streaming');
    const result = await getLiveFrenchStreamersCached(rootDir);
    if (!result?.ok) return new Map();
    return rioStreamingByHandle(result.players);
  } catch {
    return new Map();
  }
}

/**
 * Mark the marquee character for a live Twitch handle.
 * Priority for display happens later via TWITCH_LIVE_ENTRY_OVERRIDES.primary.
 * Default: highest S2 RIO among tracked alts (never Twitch-title parsing).
 * RIO “streaming now” only fills gaps (classId / missing alt).
 */
function annotateLiveEntryStreaming(entry, rioByHandle) {
  const handle = normalizeTwitchHandle(entry.handle);
  const rio = handle ? rioByHandle.get(handle) : null;
  const best = pickHighestScoreCharacter(entry.characters || []);
  const rioKey = rio ? characterIdentityKey(rio.name, rio.realmSlug || rio.realmName) : '';
  const rioOnBoard = rioKey
    ? (entry.characters || []).find((character) => characterIdentityKey(character.name, character.realm) === rioKey)
    : null;

  const liveChar = best || rioOnBoard || null;
  if (!liveChar && !rio) {
    return { ...entry, streamingClassId: null, streaming: null };
  }

  const liveKey = liveChar
    ? characterIdentityKey(liveChar.name, liveChar.realm)
    : rioKey;
  const classId = liveChar
    ? (classIdFromCharacter(liveChar) || classIdFromStreamingPlayer(rio))
    : classIdFromStreamingPlayer(rio);
  const characters = (entry.characters || []).map((character) => ({
    ...character,
    streaming: characterIdentityKey(character.name, character.realm) === liveKey
  }));
  const streamDisplayScore = Number(liveChar?.score);
  const streamDisplayScoreOk = Number.isFinite(streamDisplayScore) && streamDisplayScore > 0;
  const rioScore = Number(rio?.score);
  const rioScoreOk = Number.isFinite(rioScore) && rioScore > 0;
  return {
    ...entry,
    characters,
    streamingClassId: classId,
    streaming: liveChar
      ? {
          name: liveChar.name,
          realm: liveChar.realm,
          classId,
          spec_name: liveChar.spec_name || rio?.specName || null,
          spec_icon: liveChar.spec_icon || rio?.specIcon || null,
          score: streamDisplayScoreOk ? streamDisplayScore : (rioScoreOk ? rioScore : null)
        }
      : {
          name: rio.name,
          realm: rio.realmName || rio.realmSlug,
          classId,
          spec_name: rio.specName || null,
          spec_icon: rio.specIcon || null,
          score: rioScoreOk ? rioScore : null
        }
  };
}

function shouldKeepLiveEntryOnMarquee(entry) {
  if (hasTwitchLivePrimaryOverride(entry?.handle)) return true;
  return displayedLiveEntryScore(entry) >= MARQUEE_ASIDE_MAX_SCORE;
}

function liveCharacterIdentityKey(character) {
  return characterIdentityKey(character?.name, character?.realm || character?.realmSlug);
}

/**
 * Same character as the marquee/list row: streaming annotation (max RIO or
 * admin primary override). Sort/filter must use this score, not max(alts)
 * after overrides flip the streaming flag.
 */
function getPrimaryLiveCharacter(entry) {
  const characters = entry?.characters || [];
  const stream = entry?.streaming;
  if (stream?.name) {
    const streamKey = characterIdentityKey(stream.name, stream.realm);
    const streamName = String(stream.name || '').toLowerCase().trim();
    const matched = characters.find((character) => liveCharacterIdentityKey(character) === streamKey)
      || characters.find((character) => String(character.name || '').toLowerCase().trim() === streamName)
      || characters.find((character) => character.streaming);
    if (matched) return matched;
    const fallbackScore = Number(stream.score);
    return {
      name: stream.name,
      realm: stream.realm,
      spec_name: stream.spec_name || null,
      spec_icon: stream.spec_icon || null,
      classId: stream.classId || null,
      score: Number.isFinite(fallbackScore) && fallbackScore > 0 ? fallbackScore : 0,
      boardId: null
    };
  }
  const flagged = characters.find((character) => character.streaming);
  if (flagged) return flagged;
  const scored = characters.filter((character) => Number(character.score) > 0);
  const pool = scored.length ? scored : characters;
  return [...pool].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))[0] || null;
}

function displayedLiveEntryScore(entry) {
  const score = Number(getPrimaryLiveCharacter(entry)?.score);
  return Number.isFinite(score) && score > 0 ? score : 0;
}

function liveMetaForHandle(handle, cache, players) {
  const target = normalizeTwitchHandle(handle);
  if (!target) return { viewersCount: null, streamStartedAt: null, foreverReason: null, retailNamed: false };
  const fromCached = (cached) => {
    if (normalizeTwitchHandle(cached?.twitch) !== target || !cached?.live) return null;
    if (!isLiveStatusWithinMaxAge(cached)) return null;
    const count = Number(cached.viewersCount);
    return {
      viewersCount: Number.isFinite(count) && count >= 0 ? count : null,
      streamStartedAt: cached.streamStartedAt ? String(cached.streamStartedAt) : null,
      foreverReason: cached.forever ? cached.foreverReason || 'named' : null,
      retailNamed: Boolean(cached.retailNamed)
    };
  };
  for (const player of players) {
    const key = leaderboardPlayerKey(player.name, player.realm);
    const hit = fromCached(cache[key]);
    if (hit) return hit;
  }
  // Override-only / sub-floor mains: not in all-specs players, still in cache.
  for (const cached of Object.values(cache || {})) {
    const hit = fromCached(cached);
    if (hit) return hit;
  }
  return { viewersCount: null, streamStartedAt: null, foreverReason: null, retailNamed: false };
}

function viewersCountForHandle(handle, cache, players) {
  return liveMetaForHandle(handle, cache, players).viewersCount;
}

function sortLiveEntriesByScore(entries) {
  return entries
    .map((entry) => ({
      ...entry,
      characters: [...(entry.characters || [])].sort(
        (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0)
      )
    }))
    .sort((a, b) => {
      const scoreDiff = displayedLiveEntryScore(b) - displayedLiveEntryScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return String(a.handle || '').localeCompare(String(b.handle || ''), 'fr', { sensitivity: 'base' });
    });
}

function leaderboardPlayerKey(name, realm) {
  return `${String(name || '').toLowerCase().trim()}-${String(realm || '').toLowerCase().trim()}`;
}

function loadCache(cachePath) {
  try {
    if (!fs.existsSync(cachePath)) return {};
    return JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch {
    return {};
  }
}

function saveCache(cachePath, cache) {
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
}

function normalizeRegionId(regionId) {
  const id = String(regionId || 'fr').toLowerCase();
  return REGIONS[id] ? id : 'fr';
}

function readLeaderboardPlayers(dataDir, boardId) {
  const file = path.join(dataDir, `leaderboard-${boardId}.json`);
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function readFullLeaderboardPlayers(dataDir, boardId) {
  const file = path.join(dataDir, `full-leaderboard-${boardId}.json`);
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function collectAllSpecsLeaderboardPlayers(dataDir, { minScore = ALL_SPECS_MIN_SCORE, includeRankings = true } = {}) {
  const floor = Number.isFinite(Number(minScore)) ? Number(minScore) : ALL_SPECS_MIN_SCORE;
  const byKey = new Map();

  for (const board of BOARDS) {
    const fullRows = readFullLeaderboardPlayers(dataDir, board.id);
    const topByKey = new Map(
      readLeaderboardPlayers(dataDir, board.id).map((player) => [
        leaderboardPlayerKey(player.name, player.realm),
        player
      ])
    );
    for (const player of fullRows) {
      const score = Number(player.score) || 0;
      if (score < floor) continue;
      const key = leaderboardPlayerKey(player.name, player.realm);
      const top = topByKey.get(key);
      const entry = {
        ...player,
        boardId: board.id,
        boardLabel: board.label,
        twitch_profile: player.twitch_profile || top?.twitch_profile || null
      };
      const existing = byKey.get(key);
      if (!existing || score > (Number(existing.score) || 0)) {
        byKey.set(key, entry);
      }
    }
  }

  for (const player of readFullLeaderboardPlayers(dataDir, ALL_SPECS_OTHER_BOARD_ID)) {
    const score = Number(player.score) || 0;
    if (score < floor) continue;
    const key = leaderboardPlayerKey(player.name, player.realm);
    const entry = {
      ...player,
      boardId: ALL_SPECS_OTHER_BOARD_ID,
      boardLabel: player.spec_name || 'Other specs',
      twitch_profile: player.twitch_profile || null
    };
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, entry);
      continue;
    }
    // Overall RIO `all` on all-specs-other (active spec) must not beat a
    // tracked role board for the same toon (Oshuu 3521 WW vs 3442 Brew).
    if (existing.boardId !== ALL_SPECS_OTHER_BOARD_ID) continue;
    if (score > (Number(existing.score) || 0)) byKey.set(key, entry);
  }

  // Le pool de découverte inclut tous les liens. Le transport navigateur n'envoie
  // pas les liens hors écran : les lignes paginées les portent déjà, et le résumé
  // global fusionne leur statut live dans le client existant.
  if (includeRankings) {
    const { getRankingsStreamers } = require('./leaderboard-lookup');
    for (const player of getRankingsStreamers(dataDir)) {
      if ((Number(player.score) || 0) < floor) continue;
      const key = leaderboardPlayerKey(player.name, player.realm);
      const existing = byKey.get(key);
      if (!existing) byKey.set(key, player);
      else if (!existing.twitch_profile) existing.twitch_profile = player.twitch_profile;
    }
  }
  return Array.from(byKey.values());
}

async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await fn(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function isHandleCacheFresh(cached) {
  return Boolean(cached?.twitch && Date.now() - (cached.fetchedAt || 0) < HANDLE_CACHE_TTL_MS);
}

function isLiveCacheFresh(cached) {
  return Date.now() - (cached.liveAt || 0) < LIVE_CACHE_TTL_MS;
}

/** True when the cached live status was confirmed less than LIVE_STATUS_MAX_AGE_MS ago. */
function isLiveStatusWithinMaxAge(cached) {
  const liveAt = Number(cached?.liveAt) || 0;
  return liveAt > 0 && Date.now() - liveAt <= LIVE_STATUS_MAX_AGE_MS;
}

function profileFromSources(player, cached) {
  const handle = player.twitch_profile || resolveManualTwitchHandle(player) || cached?.twitch || null;
  if (!handle) return null;
  const live = cached && isLiveCacheFresh(cached) ? !!cached.live : false;
  const viewersRaw = Number(cached?.viewersCount);
  return {
    handle,
    live,
    viewersCount: live && Number.isFinite(viewersRaw) && viewersRaw >= 0 ? viewersRaw : null,
    streamStartedAt: live && cached?.streamStartedAt ? String(cached.streamStartedAt) : null
  };
}

function resolveTwitchProfilesFromCache(players, cachePath) {
  const cache = loadCache(cachePath);
  const profiles = {};
  for (const player of players) {
    const key = leaderboardPlayerKey(player.name, player.realm);
    const profile = profileFromSources(player, cache[key]);
    if (profile) profiles[key] = profile;
  }
  return profiles;
}

function resolveKnownTwitchHandle(player, cached = {}) {
  return normalizeTwitchHandle(
    player.twitch_profile || resolveManualTwitchHandle(player) || cached.twitch
  );
}

/**
 * Resolve a Twitch handle for a player page / extras without requiring RIO socials.
 * Order: RIO handle (caller) → leaderboard twitch_profile → manual override → cache.
 */
function resolveFallbackTwitchHandle(name, realm, cachePath) {
  const player = { name, realm };
  const cache = loadCache(cachePath);
  const key = leaderboardPlayerKey(name, realm);
  return resolveKnownTwitchHandle(player, cache[key] || {});
}

/**
 * Same handle as resolveFallbackTwitchHandle, plus the cached live flag.
 * The player page looks the character up by realm slug, while the live cache
 * is often keyed by the realm display name. Match either key, then any cache
 * row for this name and handle.
 */
function resolveFallbackTwitchStatus(name, realm, cachePath) {
  const handle = resolveFallbackTwitchHandle(name, realm, cachePath);
  if (!handle) return { handle: null, live: false };
  const cache = loadCache(cachePath);
  const target = normalizeTwitchHandle(handle);
  const namePrefix = `${String(name || '').toLowerCase().trim()}-`;
  const slug = resolvePlayerRealmSlug({ name, realm }) || '';
  const keys = [
    leaderboardPlayerKey(name, realm),
    slug ? leaderboardPlayerKey(name, slug) : null
  ].filter(Boolean);
  let cached = null;
  for (const key of keys) {
    const row = cache[key];
    if (row && normalizeTwitchHandle(row.twitch) === target) {
      cached = row;
      break;
    }
  }
  if (!cached && namePrefix !== '-') {
    for (const [key, row] of Object.entries(cache)) {
      if (!key.startsWith(namePrefix)) continue;
      if (normalizeTwitchHandle(row && row.twitch) !== target) continue;
      cached = row;
      break;
    }
  }
  return {
    handle,
    live: Boolean(cached && cached.live && isLiveCacheFresh(cached))
  };
}

async function refreshTwitchLiveForPlayer(player, cache, cachePath, liveByHandle) {
  const key = leaderboardPlayerKey(player.name, player.realm);
  const cached = cache[key] || {};
  const knownHandle = resolveKnownTwitchHandle(player, cached);
  if (!knownHandle) return null;

  let resolvedHandle = knownHandle;
  const realmSlug = resolvePlayerRealmSlug(player);
  const details = await fetchCharacterRioDetails(player.name, realmSlug);
  if (details) {
    const handle = normalizeTwitchHandle(extractTwitchProfile(details.customizations));
    if (handle) resolvedHandle = handle;
  }

  const handleKey = normalizeTwitchHandle(resolvedHandle);
  if (!liveByHandle || !liveByHandle.has(handleKey)) {
    const kept = profileFromCachedLive(resolvedHandle, cached);
    return { key, ...kept };
  }

  const status = resolveStreamStatus(liveByHandle, resolvedHandle);
  cache[key] = {
    twitch: resolvedHandle,
    live: status.live,
    viewersCount: status.viewersCount,
    streamStartedAt: status.streamStartedAt,
    fetchedAt: details ? Date.now() : (cached.fetchedAt || Date.now()),
    liveAt: Date.now()
  };
  saveCache(cachePath, cache);
  return {
    key,
    handle: resolvedHandle,
    live: status.live,
    viewersCount: status.viewersCount,
    streamStartedAt: status.streamStartedAt
  };
}

async function discoverTwitchForPlayer(player, cache, cachePath) {
  const key = leaderboardPlayerKey(player.name, player.realm);
  const cached = cache[key] || {};
  if (isHandleCacheFresh(cached) && isLiveCacheFresh(cached)) {
    const viewersRaw = Number(cached.viewersCount);
    return {
      key,
      handle: cached.twitch,
      live: !!cached.live,
      viewersCount: cached.live && Number.isFinite(viewersRaw) && viewersRaw >= 0 ? viewersRaw : null,
      streamStartedAt: cached.live && cached.streamStartedAt ? String(cached.streamStartedAt) : null
    };
  }

  const realmSlug = resolvePlayerRealmSlug(player);
  const details = await fetchCharacterRioDetails(player.name, realmSlug);
  if (!details) {
    const fallbackHandle = normalizeTwitchHandle(cached.twitch);
    if (!fallbackHandle) return null;
    const liveByHandle = await fetchTwitchLiveByHandles([fallbackHandle]);
    if (!liveByHandle.has(fallbackHandle)) {
      const kept = profileFromCachedLive(fallbackHandle, cached);
      return { key, ...kept };
    }
    const status = resolveStreamStatus(liveByHandle, fallbackHandle);
    cache[key] = {
      twitch: fallbackHandle,
      live: status.live,
      viewersCount: status.viewersCount,
      streamStartedAt: status.streamStartedAt,
      fetchedAt: cached.fetchedAt || Date.now(),
      liveAt: Date.now()
    };
    saveCache(cachePath, cache);
    return {
      key,
      handle: fallbackHandle,
      live: status.live,
      viewersCount: status.viewersCount,
      streamStartedAt: status.streamStartedAt
    };
  }

  const handle = normalizeTwitchHandle(extractTwitchProfile(details.customizations));
  if (!handle && !cached.twitch) return null;

  const resolvedHandle = handle || normalizeTwitchHandle(cached.twitch);
  if (!resolvedHandle) return null;

  const liveByHandle = await fetchTwitchLiveByHandles([resolvedHandle]);
  if (!liveByHandle.has(resolvedHandle)) {
    const kept = profileFromCachedLive(resolvedHandle, { ...cached, twitch: resolvedHandle });
    if (handle) {
      cache[key] = {
        ...cache[key],
        twitch: resolvedHandle,
        fetchedAt: Date.now(),
        live: kept.live,
        viewersCount: kept.viewersCount,
        streamStartedAt: kept.streamStartedAt,
        liveAt: cached.liveAt || Date.now()
      };
      saveCache(cachePath, cache);
    }
    return { key, ...kept };
  }
  const status = resolveStreamStatus(liveByHandle, resolvedHandle);
  cache[key] = {
    twitch: resolvedHandle,
    live: status.live,
    viewersCount: status.viewersCount,
    streamStartedAt: status.streamStartedAt,
    fetchedAt: handle ? Date.now() : (cached.fetchedAt || Date.now()),
    liveAt: Date.now()
  };
  saveCache(cachePath, cache);
  return {
    key,
    handle: resolvedHandle,
    live: status.live,
    viewersCount: status.viewersCount,
    streamStartedAt: status.streamStartedAt
  };
}

function needsLiveStatusRefresh(player, cache) {
  const key = leaderboardPlayerKey(player.name, player.realm);
  const handle = player.twitch_profile || cache[key]?.twitch;
  if (!handle) return false;
  const cached = cache[key];
  // Always re-check live=true entries so offline transitions are not stuck behind the TTL.
  if (cached?.live) return true;
  return !isLiveCacheFresh(cached);
}

function playersWithKnownTwitchHandle(players, cache) {
  return players.filter((player) => {
    const key = leaderboardPlayerKey(player.name, player.realm);
    return resolveKnownTwitchHandle(player, cache[key]);
  });
}

function collectHandlesForPlayers(players, cache) {
  const handles = new Set();
  for (const player of players) {
    const key = leaderboardPlayerKey(player.name, player.realm);
    const handle = resolveKnownTwitchHandle(player, cache[key]);
    if (handle) handles.add(handle);
  }
  return handles;
}

function profileFromCachedLive(handle, cached) {
  // Fail-soft keeps the previous flag only while it is recent (<= 10 min, liveAt).
  const live = !!cached?.live && isLiveStatusWithinMaxAge(cached);
  const viewersRaw = Number(cached?.viewersCount);
  return {
    handle,
    live,
    viewersCount: live && Number.isFinite(viewersRaw) && viewersRaw >= 0 ? viewersRaw : null,
    streamStartedAt: live && cached?.streamStartedAt ? String(cached.streamStartedAt) : null
  };
}

function applyTwitchLiveStatuses(players, cache, liveByHandle) {
  const profiles = {};
  for (const player of players) {
    const key = leaderboardPlayerKey(player.name, player.realm);
    const cached = cache[key] || {};
    const handle = resolveKnownTwitchHandle(player, cached);
    if (!handle) continue;
    const handleKey = normalizeTwitchHandle(handle);
    // GQL batch failed/skipped → keep previous live flag (do not wipe marquee).
    if (!liveByHandle || !liveByHandle.has(handleKey)) {
      profiles[key] = profileFromCachedLive(handle, cached);
      continue;
    }
    const status = resolveStreamStatus(liveByHandle, handle);
    cache[key] = {
      twitch: handle,
      live: status.live,
      viewersCount: status.viewersCount,
      streamStartedAt: status.streamStartedAt,
      forever: status.forever,
      foreverReason: status.foreverReason,
      retailNamed: status.retailNamed,
      retailLogoutAt: cached.retailLogoutAt,
      retailCheckedAt: cached.retailCheckedAt,
      fetchedAt: cached.fetchedAt || Date.now(),
      liveAt: Date.now()
    };
    profiles[key] = {
      handle,
      live: status.live,
      viewersCount: status.viewersCount,
      streamStartedAt: status.streamStartedAt
    };
  }
  return profiles;
}

async function refreshTwitchLiveForPlayers(players, cachePath, { concurrency = 10, checkAll = false } = {}) {
  const cache = loadCache(cachePath);
  const profiles = resolveTwitchProfilesFromCache(players, cachePath);
  const toRefresh = checkAll
    ? playersWithKnownTwitchHandle(players, cache)
    : players.filter((player) => needsLiveStatusRefresh(player, cache));
  if (!toRefresh.length) return profiles;

  const liveByHandle = await fetchTwitchLiveByHandles([...collectHandlesForPlayers(toRefresh, cache)]);

  if (checkAll) {
    const updated = applyTwitchLiveStatuses(toRefresh, cache, liveByHandle);
    saveCache(cachePath, cache);
    return { ...profiles, ...updated };
  }

  const refreshed = await mapWithConcurrency(toRefresh, concurrency, (player) =>
    refreshTwitchLiveForPlayer(player, cache, cachePath, liveByHandle)
  );
  for (const entry of refreshed) {
    if (entry) {
      profiles[entry.key] = {
        handle: entry.handle,
        live: !!entry.live,
        viewersCount: entry.viewersCount ?? null,
        streamStartedAt: entry.streamStartedAt ?? null
      };
    }
  }
  return profiles;
}

async function resolveTwitchProfilesForPlayers(players, cachePath, { concurrency = 5 } = {}) {
  const cache = loadCache(cachePath);
  const profiles = resolveTwitchProfilesFromCache(players, cachePath);
  const needsFetch = players.filter((player) => {
    const key = leaderboardPlayerKey(player.name, player.realm);
    const cached = cache[key];
    if (player.twitch_profile && isLiveCacheFresh(cached)) return false;
    if (isHandleCacheFresh(cached) && isLiveCacheFresh(cached)) return false;
    return !profileFromSources(player, cached);
  });

  const fetched = await mapWithConcurrency(needsFetch, concurrency, (player) =>
    discoverTwitchForPlayer(player, cache, cachePath)
  );
  for (const entry of fetched) {
    if (entry) {
      profiles[entry.key] = {
        handle: entry.handle,
        live: !!entry.live,
        viewersCount: entry.viewersCount ?? null,
        streamStartedAt: entry.streamStartedAt ?? null
      };
    }
  }
  return profiles;
}

async function resolveTwitchProfilesForBoard(rootDir, boardId, cachePath, { refreshLive = false, regionId = 'fr' } = {}) {
  const dataDir = getLeaderboardDataDir(rootDir, normalizeRegionId(regionId));
  const players = readLeaderboardPlayers(dataDir, boardId);
  if (refreshLive) {
    return refreshTwitchLiveForPlayers(players, cachePath);
  }
  return resolveTwitchProfilesFromCache(players, cachePath);
}

async function resolveTwitchProfilesForAllSpecs(rootDir, cachePath, { refreshLive = false, regionId = 'fr' } = {}) {
  const dataDir = getLeaderboardDataDir(rootDir, normalizeRegionId(regionId));
  const players = collectAllSpecsLeaderboardPlayers(dataDir, { includeRankings: false });
  if (refreshLive) {
    return refreshTwitchLiveForPlayers(players, cachePath, { concurrency: 12, checkAll: true });
  }
  return resolveTwitchProfilesFromCache(players, cachePath);
}

function collectUniqueLeaderboardPlayers(rootDir, regionId = 'fr') {
  const dataDir = getLeaderboardDataDir(rootDir, normalizeRegionId(regionId));
  const seen = new Map();
  for (const board of BOARDS) {
    const players = readLeaderboardPlayers(dataDir, board.id);
    for (const player of players) {
      const key = leaderboardPlayerKey(player.name, player.realm);
      if (seen.has(key)) continue;
      seen.set(key, {
        ...player,
        boardId: board.id,
        boardLabel: board.label
      });
    }
  }
  return Array.from(seen.values());
}

/**
 * WoW Forever shares the retail Twitch category, and many Forever titles say nothing.
 * Second signal: the streamer's tracked retail characters. If none of them logged out
 * of retail in the last RETAIL_IDLE_MS (Raider.io meta.loggedOutAt), the WoW stream is
 * flagged Forever ('retail-idle'), unless the title names retail content (M+, keys, raid).
 * Unknown data never flags. Raider.io reads are cached
 * in the profiles cache (retailLogoutAt / retailCheckedAt) for RETAIL_CHECK_TTL_MS and
 * capped per run.
 */
const RETAIL_IDLE_MS = 72 * 60 * 60 * 1000;
const RETAIL_CHECK_TTL_MS = 6 * 60 * 60 * 1000;
const RETAIL_CHECK_MAX_FETCH = 20;

async function flagForeverFromRetailActivity(entries, cachePath, maxFetch = RETAIL_CHECK_MAX_FETCH) {
  const cache = loadCache(cachePath);
  const now = Date.now();
  let fetches = 0;
  let failed = 0;
  let dirty = false;
  for (const entry of entries) {
    if (entry.forever || entry.retailNamed) continue;
    const characters = (entry.characters || []).filter((c) => c?.name && c?.realm);
    if (!characters.length) continue;
    let newest = 0;
    let known = true;
    for (const character of characters) {
      const key = leaderboardPlayerKey(character.name, character.realm);
      const row = cache[key];
      if (!row) { known = false; break; }
      if (!(now - (Number(row.retailCheckedAt) || 0) < RETAIL_CHECK_TTL_MS)) {
        if (fetches >= maxFetch) { known = false; break; }
        fetches += 1;
        let details = null;
        try {
          details = await fetchCharacterRioDetails(character.name, resolvePlayerRealmSlug(character));
        } catch (err) {
          console.warn(`[twitch-live] retail activity: Raider.io read failed for ${character.name}-${character.realm}: ${err.message || err}`);
        }
        // A miss (not on Raider.io, timeout) is cached too: unknown for RETAIL_CHECK_TTL_MS, never flags.
        if (!details) failed += 1;
        row.retailLogoutAt = details?.loggedOutAt || null;
        row.retailCheckedAt = now;
        dirty = true;
      }
      const at = Date.parse(row.retailLogoutAt || '');
      if (!Number.isFinite(at)) { known = false; break; }
      newest = Math.max(newest, at);
    }
    if (known && newest > 0 && now - newest > RETAIL_IDLE_MS) {
      entry.forever = true;
      entry.foreverReason = 'retail-idle';
    }
  }
  if (dirty) saveCache(cachePath, cache);
  if (failed) console.warn(`[twitch-live] retail activity: ${failed} Raider.io read(s) failed (no Forever flag for those streams)`);
}

async function resolveTwitchLiveSummary(rootDir, cachePath, { refreshLive = false, regionId = 'fr' } = {}) {
  const dataDir = getLeaderboardDataDir(rootDir, normalizeRegionId(regionId));
  // Marquee pool: S2 ≥ 1500 (aside floor). ALL SPECS page still uses 3000 via its own collector.
  const players = collectAllSpecsLeaderboardPlayers(dataDir, {
    minScore: MARQUEE_ASIDE_MAX_SCORE
  });
  const profiles = refreshLive
    ? await refreshTwitchLiveForPlayers(players, cachePath, { concurrency: 12, checkAll: true })
    : resolveTwitchProfilesFromCache(players, cachePath);
  let cache = loadCache(cachePath);

  const liveCharacters = [];
  for (const player of players) {
    const key = leaderboardPlayerKey(player.name, player.realm);
    const profile = profiles[key];
    if (!profile?.live || !profile.handle) continue;
    liveCharacters.push({
      name: player.name,
      realm: player.realm,
      boardId: player.boardId,
      boardLabel: player.boardLabel,
      spec_icon: resolvePlayerSpecIcon(player),
      spec_name: player.spec_name || null,
      score: player.score ?? null,
      handle: profile.handle
    });
  }

  const byHandle = new Map();
  for (const player of liveCharacters) {
    const handleKey = String(player.handle).toLowerCase().trim();
    if (!handleKey) continue;
    let entry = byHandle.get(handleKey);
    if (!entry) {
      entry = {
        handle: player.handle,
        boardIds: new Set(),
        characters: []
      };
      byHandle.set(handleKey, entry);
    }
    entry.boardIds.add(player.boardId);
    entry.characters.push({
      name: player.name,
      realm: player.realm,
      boardId: player.boardId,
      spec_icon: resolvePlayerSpecIcon(player),
      spec_name: player.spec_name || null,
      score: player.score ?? null
    });
  }

  // Primary overrides (static + admin) whose S2 main is below the all-specs
  // floor never enter `players` — still poll Twitch so they can hit the marquee.
  const overrideHandles = listPrimaryOverrideHandles();
  const missingOverrides = overrideHandles.filter((handle) => !byHandle.has(handle));
  if (missingOverrides.length) {
    let liveByHandle = null;
    if (refreshLive) {
      liveByHandle = await fetchTwitchLiveByHandles(missingOverrides);
    }
    let cacheDirty = false;
    for (const handle of missingOverrides) {
      const override = resolveLiveEntryOverride(handle);
      const primary = enrichPrimaryFromPlayers(override?.primary, players);
      if (!primary?.name) continue;

      let status = null;
      if (liveByHandle && liveByHandle.has(handle)) {
        status = resolveStreamStatus(liveByHandle, handle);
      } else {
        // Cache-only path (no refresh): accept a fresh live cache row for this handle.
        const cachedHit = Object.values(cache).find(
          (row) => normalizeTwitchHandle(row?.twitch) === handle && row?.live
        );
        if (cachedHit && isLiveCacheFresh(cachedHit)) {
          status = {
            live: true,
            viewersCount: cachedHit.viewersCount ?? null,
            streamStartedAt: cachedHit.streamStartedAt || null
          };
        }
      }
      if (!status?.live) continue;

      const primaryKey = leaderboardPlayerKey(primary.name, primary.realm);
      const prevCache = cache[primaryKey] || {};
      cache[primaryKey] = {
        ...prevCache,
        twitch: handle,
        live: true,
        viewersCount: status.viewersCount ?? prevCache.viewersCount ?? null,
        streamStartedAt: status.streamStartedAt || prevCache.streamStartedAt || null,
        forever: Boolean(status.forever),
        foreverReason: status.foreverReason || null,
        fetchedAt: prevCache.fetchedAt || Date.now(),
        liveAt: Date.now(),
        source: prevCache.source || 'primary-override-live'
      };
      cacheDirty = true;

      const boardId =
        Array.isArray(primary.boards) && primary.boards[0] ? primary.boards[0] : null;
      const synthScore = Number(primary.score);
      byHandle.set(handle, {
        handle,
        boardIds: new Set(boardId ? [boardId] : []),
        characters: [
          {
            name: primary.name,
            realm: primary.realm,
            boardId,
            spec_icon: primary.specIcon || null,
            spec_name: primary.specName || null,
            score: Number.isFinite(synthScore) && synthScore > 0 ? synthScore : null
          }
        ]
      });
      liveCharacters.push({
        name: primary.name,
        realm: primary.realm,
        boardId,
        boardLabel: primary.specName || boardId || 'Override',
        spec_icon: primary.specIcon || null,
        spec_name: primary.specName || null,
        score: Number.isFinite(synthScore) && synthScore > 0 ? synthScore : null,
        handle
      });
    }
    if (cacheDirty) {
      saveCache(cachePath, cache);
      cache = loadCache(cachePath);
    }
  }

  const boardOrder = [...BOARDS.map((board) => board.id), ALL_SPECS_OTHER_BOARD_ID];
  const rioByHandle = await loadRioStreamingByHandle(rootDir);
  const liveEntries = Array.from(byHandle.values())
    .map((entry) => {
      const { viewersCount, streamStartedAt, foreverReason, retailNamed } = liveMetaForHandle(entry.handle, cache, players);
      return {
        handle: entry.handle,
        viewersCount,
        streamStartedAt,
        forever: Boolean(foreverReason),
        foreverReason,
        retailNamed,
        boardIds: Array.from(entry.boardIds).sort(
          (a, b) => boardOrder.indexOf(a) - boardOrder.indexOf(b)
        ),
        characters: entry.characters
      };
    })
    .map(applyTwitchLiveEntryOverrides)
    .filter(Boolean)
    .map((entry) => annotateLiveEntryStreaming(entry, rioByHandle))
    .map((entry) => applyTwitchLivePrimaryCharacter(entry, players))
    // Auto rows with best S2 score < 1500 are held for /admin Twitch review
    // (admin primary overrides always stay on the marquee).
    .filter(shouldKeepLiveEntryOnMarquee);
  // Best effort: a Raider.io problem must never break the live list (entries simply stay unflagged).
  // Without refreshLive (summary file missing): cached retail activity only, no Raider.io read.
  try {
    await flagForeverFromRetailActivity(liveEntries, cachePath, refreshLive ? RETAIL_CHECK_MAX_FETCH : 0);
  } catch (err) {
    console.warn('[twitch-live] retail activity check skipped:', err.message || err);
  }
  const sortedLiveEntries = sortLiveEntriesByScore(liveEntries);

  const filteredLiveCharacters = liveCharacters.filter(shouldIncludeLiveCharacter);

  return {
    liveCount: sortedLiveEntries.length,
    liveEntries: sortedLiveEntries,
    liveCharacters: filteredLiveCharacters,
    profiles
  };
}

function twitchLiveSummaryPath(dataDir, regionId = 'fr') {
  return path.join(dataDir, `twitch-live-summary-${normalizeRegionId(regionId)}.json`);
}

function readLegacyTwitchLiveSummaryFile(dataDir) {
  try {
    const legacyPath = path.join(dataDir, 'twitch-live-summary.json');
    if (!fs.existsSync(legacyPath)) return null;
    const data = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
    if (!data || !Array.isArray(data.liveEntries)) return null;
    return data;
  } catch {
    return null;
  }
}

function readTwitchLiveSummaryFile(summaryPath) {
  try {
    if (!fs.existsSync(summaryPath)) return null;
    const data = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
    if (!data || !Array.isArray(data.liveEntries)) return null;
    return data;
  } catch {
    return null;
  }
}

function buildTwitchLiveSummaryPayload(summary) {
  return {
    updatedAt: Date.now(),
    liveCount: summary.liveCount,
    liveEntries: summary.liveEntries,
    liveCharacters: summary.liveCharacters
  };
}

async function refreshAndSaveTwitchLiveSummary(rootDir, cachePath, summaryPath, { regionId = 'fr' } = {}) {
  const summary = await resolveTwitchLiveSummary(rootDir, cachePath, { refreshLive: true, regionId });
  const payload = buildTwitchLiveSummaryPayload(summary);
  fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
  fs.writeFileSync(summaryPath, JSON.stringify(payload, null, 2));
  return payload;
}

async function getTwitchLiveSummaryResponse(rootDir, cachePath, summaryPath, { refreshLive = false, regionId = 'fr' } = {}) {
  const normalizedRegion = normalizeRegionId(regionId);
  if (!refreshLive) {
    const cached = readTwitchLiveSummaryFile(summaryPath);
    if (cached) return cached;
    if (normalizedRegion === 'fr') {
      const legacy = readLegacyTwitchLiveSummaryFile(path.dirname(summaryPath));
      if (legacy) return legacy;
    }
  }

  const summary = await resolveTwitchLiveSummary(rootDir, cachePath, { refreshLive, regionId: normalizedRegion });
  return buildTwitchLiveSummaryPayload(summary);
}

module.exports = {
  leaderboardPlayerKey,
  normalizeRegionId,
  resolveTwitchProfilesFromCache,
  resolveTwitchProfilesForBoard,
  resolveTwitchProfilesForAllSpecs,
  resolveTwitchProfilesForPlayers,
  refreshTwitchLiveForPlayers,
  resolveFallbackTwitchHandle,
  resolveFallbackTwitchStatus,
  readLeaderboardPlayers,
  readFullLeaderboardPlayers,
  collectAllSpecsLeaderboardPlayers,
  collectUniqueLeaderboardPlayers,
  resolveTwitchLiveSummary,
  twitchLiveSummaryPath,
  readTwitchLiveSummaryFile,
  refreshAndSaveTwitchLiveSummary,
  pickHighestScoreCharacter,
  MARQUEE_ASIDE_MAX_SCORE,
  LIVE_STATUS_MAX_AGE_MS,
  hasTwitchLivePrimaryOverride,
  getTwitchLiveSummaryResponse
};
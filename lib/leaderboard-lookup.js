const fs = require('fs');
const path = require('path');

const boardsMod = require('../config/boards');
const { ACTIVE_SEASON_ID, allSpecsMinScore } = require('../config/seasons');
const BOARDS = typeof boardsMod.getBoardsForSeason === 'function'
  ? boardsMod.getBoardsForSeason(ACTIVE_SEASON_ID)
  : boardsMod;
const { getLeaderboardDataDir, resolveLeaderboardRegionsForRealm } = require('./leaderboard-region');

const DISPLAY_TOP_SIZE = 100;
const ALL_SPECS_MIN_SCORE = allSpecsMinScore(ACTIVE_SEASON_ID);
const ALL_SPECS_OTHER_BOARD_ID = 'all-specs-other';
const ALL_SPECS_MERGED_FILE = 'full-leaderboard-all-specs-merged.json';
const { canonicalRealmSlug, resolvePlayerRealmSlug } = require('./realm-slug');
const { SPEC_META } = require('./spec-meta');

function normalizeRealmSlug(realm) {
  return canonicalRealmSlug(realm);
}

function playerKey(name, realmSlug) {
  return `${String(name || '').toLowerCase().trim()}-${normalizeRealmSlug(realmSlug)}`;
}

function readJsonIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

// 14/11 rankings-fr : lecture en mémoire, rechargée seulement si le fichier change (mtime/taille).
// Les lignes trouvées sont rendues en copie pour que le cache ne soit jamais modifié par un appelant.
const jsonFileCache = new Map();

function readJsonCached(filePath) {
  let st;
  try {
    st = fs.statSync(filePath);
  } catch {
    jsonFileCache.delete(filePath);
    return null;
  }
  const hit = jsonFileCache.get(filePath);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.ino === st.ino) return hit.data;
  const data = readJsonIfExists(filePath);
  if (data == null) {
    jsonFileCache.delete(filePath);
    return null;
  }
  jsonFileCache.set(filePath, { mtimeMs: st.mtimeMs, size: st.size, ino: st.ino, data });
  return data;
}

// Joueurs FR >= 3000 du classement Raider.io par royaume (écrit par backend/update-leaderboard.js, non public).
const RANKINGS_TAIL_FILE = path.join('data', 'mplus-activity', `rankings-fr-tail-${ACTIVE_SEASON_ID}.json`);
let rankingsTailIndex = null;

function getRankingsTailIndex(rootDir) {
  const filePath = path.join(rootDir, RANKINGS_TAIL_FILE);
  const data = readJsonCached(filePath);
  if (!Array.isArray(data?.players)) return null;
  if (rankingsTailIndex && rankingsTailIndex.data === data) return rankingsTailIndex.byKey;
  const byKey = new Map();
  for (const p of data.players) {
    const key = playerKey(p.name, p.realmSlug || p.realm);
    if (!byKey.has(key)) byKey.set(key, p);
  }
  rankingsTailIndex = { data, byKey };
  return byKey;
}

function tailRowToPlayer(p, season) {
  const prof = p.profile || {};
  return {
    rank: p.rank,
    name: p.name,
    realm: p.realm,
    realmSlug: p.realmSlug,
    score: p.scoreAll,
    regionRank: prof.regionRank ?? null,
    euRank: prof.euRank ?? null,
    delta: p.delta || 0,
    profile_url: `https://raider.io/characters/eu/${p.realmSlug}/${encodeURIComponent(p.name)}?season=${season}`,
    recent_dungeons: prof.recent_dungeons || [],
    spec_name: prof.spec_name || p.specName || null,
    spec_icon: prof.spec_icon || SPEC_META[p.specId]?.icon || null,
    boardId: prof.boardId || ALL_SPECS_OTHER_BOARD_ID,
    twitch_profile: p.twitch_profile || null,
    guild: p.guild || null,
    source: 'rankings'
  };
}

function findPlayerInRankingsTail(rootDir, name, realmSlug) {
  const byKey = getRankingsTailIndex(rootDir);
  const p = byKey?.get(playerKey(name, realmSlug));
  return p ? tailRowToPlayer(p, rankingsTailIndex.data.season || ACTIVE_SEASON_ID) : null;
}

const playerListIndexes = new WeakMap();
function findPlayerInList(players, name, realmSlug) {
  if (!Array.isArray(players)) return null;
  let index = playerListIndexes.get(players);
  if (!index) {
    index = new Map(players.map((p) => [playerKey(p.name, resolvePlayerRealmSlug(p)), p]));
    playerListIndexes.set(players, index);
  }
  return index.get(playerKey(name, realmSlug)) || null;
}

function normalizeEuRank(value) {
  const rank = Number(value);
  return rank > 0 && rank !== 9999 ? rank : null;
}

/** ALL SPECS sort: score desc, then global EU rank asc when tied. */
function compareAllSpecsPlayers(a, b) {
  const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
  if (scoreDiff !== 0) return scoreDiff;

  const euA = normalizeEuRank(a.euRank);
  const euB = normalizeEuRank(b.euRank);
  if (euA != null && euB != null) return euA - euB;
  if (euA != null) return -1;
  if (euB != null) return 1;
  return 0;
}

function findPlayerOnBoard(rootDir, boardId, name, realmSlug) {
  const file = path.join(rootDir, `full-leaderboard-${boardId}.json`);
  const players = readJsonCached(file);
  const player = findPlayerInList(players, name, realmSlug);
  if (!player) return null;
  return { boardId, board: BOARDS.find((b) => b.id === boardId), player: { ...player } };
}

/**
 * ALL SPECS : une ligne par joueur. Spé affichée = ligne de meilleur score de spé ;
 * score = score Raider.io global (scoreAll, saison courante, écrit par update-leaderboard) s'il est connu
 * et plus haut (12/11 lb-merged-overall), sinon score de spé. Les classements par spé ne changent pas.
 */
function mergeAllSpecsPlayers(dataDir, boards = BOARDS) {
  const byKey = new Map();
  const overallByKey = new Map();
  const noteOverall = (key, row) => {
    const all = Number(row.scoreAll) || 0;
    if (all > (overallByKey.get(key) || 0)) overallByKey.set(key, all);
  };

  for (const board of boards) {
    const players = readJsonIfExists(path.join(dataDir, `full-leaderboard-${board.id}.json`)) || [];
    for (const row of players) {
      const score = Number(row.score) || 0;
      if (Math.max(score, Number(row.scoreAll) || 0) < ALL_SPECS_MIN_SCORE) continue;
      const key = playerKey(row.name, resolvePlayerRealmSlug(row));
      noteOverall(key, row);
      const existing = byKey.get(key);
      if (!existing || score > (Number(existing.score) || 0)) {
        byKey.set(key, {
          ...row,
          boardId: board.id,
          euRank: row.euRank ?? existing?.euRank
        });
      } else if (row.euRank != null && existing.euRank == null) {
        existing.euRank = row.euRank;
      }
    }
  }

  const otherPlayers = readJsonIfExists(path.join(dataDir, `full-leaderboard-${ALL_SPECS_OTHER_BOARD_ID}.json`)) || [];
  for (const row of otherPlayers) {
    const score = Number(row.score) || 0;
    if (Math.max(score, Number(row.scoreAll) || 0) < ALL_SPECS_MIN_SCORE) continue;
    const key = playerKey(row.name, resolvePlayerRealmSlug(row));
    noteOverall(key, row);
    const existing = byKey.get(key);
    if (!existing || score > (Number(existing.score) || 0)) {
      byKey.set(key, {
        ...row,
        boardId: ALL_SPECS_OTHER_BOARD_ID,
        euRank: row.euRank ?? existing?.euRank
      });
    } else if (row.euRank != null && existing.euRank == null) {
      existing.euRank = row.euRank;
    }
  }

  for (const [key, row] of byKey) {
    const all = overallByKey.get(key) || 0;
    if (all > (Number(row.score) || 0)) row.score = all;
  }

  const merged = Array.from(byKey.values()).sort(compareAllSpecsPlayers);
  merged.forEach((player, index) => {
    player.rank = index + 1;
  });
  return merged;
}

function readAllSpecsMergedPlayers(dataDir) {
  const mergedFile = readJsonCached(path.join(dataDir, ALL_SPECS_MERGED_FILE));
  if (Array.isArray(mergedFile)) return mergedFile;
  return null;
}

// Version compacte publique paginée : jamais de scores de spé inventés pour les profils en attente.
let rankingsPublicSnapshot = null;
function buildRankingsPublicSnapshot(rootDir) {
  const dataDir = getLeaderboardDataDir(rootDir, 'fr');
  const merged = readAllSpecsMergedPlayers(dataDir) || mergeAllSpecsPlayers(dataDir);
  const tailIndex = getRankingsTailIndex(rootDir);
  if (rankingsPublicSnapshot?.merged === merged && rankingsPublicSnapshot?.tail === tailIndex) return rankingsPublicSnapshot;
  const byKey = new Map();
  for (const p of merged) byKey.set(playerKey(p.name, resolvePlayerRealmSlug(p)), { ...p });
  if (tailIndex) {
    for (const [key, p] of tailIndex) {
      const old = byKey.get(key);
      const row = tailRowToPlayer(p, rankingsTailIndex.data.season || ACTIVE_SEASON_ID);
      byKey.set(key, {
        ...row, ...old, score: p.scoreAll,
        // Le premier rattrapage n'a pas encore de référence à 8 h : garder le gain déjà collecté.
        delta: Object.hasOwn(rankingsTailIndex.data.at8am || {}, key) ? (p.delta || 0) : (old?.delta || p.delta || 0),
        twitch_profile: p.twitch_profile || old?.twitch_profile || null,
        guild: p.guild || old?.guild || null
      });
    }
  }
  const rows = [...byKey.values()].sort(compareAllSpecsPlayers);
  rows.forEach((p, i) => { p.rank = i + 1; });
  const streamers = rows.filter((p) => p.twitch_profile);
  const gain = [...rows].sort((a, b) => (b.delta || 0) - (a.delta || 0) || a.rank - b.rank);
  const index = new Map(rows.map((p) => [playerKey(p.name, resolvePlayerRealmSlug(p)), p]));
  const legacyKeys = (tailIndex && rankingsTailIndex.data.legacySearchKeys) || merged.map((p) => playerKey(p.name, resolvePlayerRealmSlug(p)));
  const searchPlayers = legacyKeys.map((key) => index.get(key)).filter(Boolean).map((p) => ({
    name: p.name, realm: p.realm, realmSlug: p.realmSlug, score: p.score, delta: p.delta,
    rank: p.rank, euRank: p.euRank, regionRank: p.regionRank,
    boardId: p.boardId, spec_icon: p.spec_icon, twitch_profile: p.twitch_profile
  }));
  // Première page publique : sérialiser/encoder hors des requêtes HTTP, aussi dans le worker de reload.
  const initialBody = Buffer.from(JSON.stringify({
    players: rows.slice(0, 1000), total: rows.length, searchPlayers,
    scoreCutoff: rows[Math.min(1000, rows.length) - 1]?.score ?? null
  }));
  rankingsPublicSnapshot = { merged, tail: tailIndex, rows, gain, index, streamers, searchPlayers, initialBody };
  return rankingsPublicSnapshot;
}

const publicSnapshots = new Map();
function getRankingsPublicSnapshot(rootDir) {
  let snapshot = publicSnapshots.get(rootDir);
  if (!snapshot) {
    snapshot = buildRankingsPublicSnapshot(rootDir);
    publicSnapshots.set(rootDir, snapshot);
  }
  return snapshot;
}

function rankingsFileStamp(rootDir) {
  const paths = [
    path.join(getLeaderboardDataDir(rootDir, 'fr'), ALL_SPECS_MERGED_FILE),
    path.join(rootDir, RANKINGS_TAIL_FILE)
  ];
  return paths.map((file) => {
    try { const st = fs.statSync(file); return `${st.ino}:${st.mtimeMs}:${st.ctimeMs}:${st.size}`; }
    catch { return 'missing'; }
  }).join('|');
}

// Parsing/indexation hors du thread HTTP lors d'une mise à jour de la collecte.
const rankingsReloaders = new Map();
function watchRankingsSnapshot(rootDir) {
  if (rankingsReloaders.has(rootDir)) return;
  const state = { stamp: rankingsFileStamp(rootDir), busy: false };
  rankingsReloaders.set(rootDir, state);
  const timer = setInterval(() => {
    const stamp = rankingsFileStamp(rootDir);
    if (state.busy || stamp === state.stamp) return;
    state.busy = true;
    const { Worker } = require('worker_threads');
    const worker = new Worker(__filename, { workerData: { task: 'rankingsSnapshot', rootDir } });
    worker.once('message', (snapshot) => {
      snapshot.initialBody = Buffer.from(snapshot.initialBody);
      publicSnapshots.set(rootDir, snapshot);
      state.stamp = stamp;
    });
    worker.once('error', (err) => console.warn('[rankings] index précédent conservé :', err.message));
    worker.once('exit', () => { state.busy = false; });
    worker.unref();
  }, 1000);
  timer.unref();
}

function getRankingsStreamers(rootDir) {
  return getRankingsPublicSnapshot(rootDir).streamers.map((p) => ({ ...p }));
}

function getRankingsPage(rootDir, { offset = 0, limit = 1000, query = '', sort = 'score' } = {}) {
  const snapshot = getRankingsPublicSnapshot(rootDir);
  offset = Math.max(0, Math.trunc(Number(offset)) || 0);
  limit = Math.min(1000, Math.max(1, Math.trunc(Number(limit)) || 1000));
  let rows = sort === 'gain' ? snapshot.gain : snapshot.rows;
  const q = String(query).trim().toLowerCase().slice(0, 80);
  if (q) rows = rows.filter((p) => p.name.toLowerCase().includes(q) || p.realm.toLowerCase().includes(q));
  return {
    players: rows.slice(offset, offset + limit), total: rows.length,
    searchPlayers: !q && offset === 0 && limit === 1000 ? snapshot.searchPlayers : undefined,
    scoreCutoff: snapshot.rows[Math.min(offset + limit, snapshot.rows.length) - 1]?.score ?? null
  };
}

function getRankingsPageBody(rootDir, options = {}) {
  const { offset = 0, limit = 1000, query = '', sort = 'score' } = options;
  if ((offset === 0 || offset === '0') && (limit === 1000 || limit === '1000') && query === '' && sort === 'score') {
    return getRankingsPublicSnapshot(rootDir).initialBody;
  }
  return Buffer.from(JSON.stringify(getRankingsPage(rootDir, options)));
}

// À appeler avant app.listen : aucune lecture/parsing du gros fichier sur la première requête HTTP.
function warmLeaderboardCache(rootDir) {
  const dataDir = getLeaderboardDataDir(rootDir, 'fr');
  for (const b of BOARDS) {
    const rows = readJsonCached(path.join(dataDir, `full-leaderboard-${b.id}.json`));
    if (rows?.length) findPlayerInList(rows, rows[0].name, resolvePlayerRealmSlug(rows[0]));
  }
  getRankingsPublicSnapshot(rootDir);
  watchRankingsSnapshot(rootDir);
}

function findPlayerInAllSpecs(rootDir, name, realmSlug) {
  const regionIds = resolveLeaderboardRegionsForRealm(realmSlug, name);
  if (regionIds.includes('fr')) {
    const p = getRankingsPublicSnapshot(rootDir).index.get(playerKey(name, realmSlug));
    if (p) return {
      boardId: 'all-specs', board: { id: 'all-specs', label: 'All specs' },
      isAllSpecs: true, regionId: 'fr', player: { ...p }
    };
  }
  return null;
}

function findPlayerAcrossBoards(rootDir, name, realmSlug) {
  const regionIds = resolveLeaderboardRegionsForRealm(realmSlug, name);
  const matches = [];
  const seen = new Set();

  for (const regionId of regionIds) {
    const dataDir = getLeaderboardDataDir(rootDir, regionId);
    for (const board of BOARDS) {
      const hit = findPlayerOnBoard(dataDir, board.id, name, realmSlug);
      if (!hit) continue;
      const dedupeKey = `${regionId}|${board.id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      matches.push({ ...hit, regionId });
    }
  }

  return matches;
}

/** Score of the last displayed player on a board's full leaderboard (FR display threshold). */
function getTopDisplayThreshold(rootDir, boardId, regionId = 'fr') {
  const dataDir = getLeaderboardDataDir(rootDir, regionId);
  const file = path.join(dataDir, `full-leaderboard-${boardId}.json`);
  const players = readJsonIfExists(file);
  if (!players?.length) return null;
  const sorted = [...players].sort((a, b) => (a.rank || 9999) - (b.rank || 9999));
  const effectiveTopSize = Math.min(DISPLAY_TOP_SIZE, sorted.length);
  const entry = sorted[effectiveTopSize - 1];
  if (!entry) return null;
  return { score: Number(entry.score) || 0, rank: effectiveTopSize };
}

/** @deprecated use getTopDisplayThreshold */
function getTop50Threshold(rootDir, boardId) {
  return getTopDisplayThreshold(rootDir, boardId);
}

function boardMetaForId(boardId) {
  if (boardId === ALL_SPECS_OTHER_BOARD_ID) {
    return { id: ALL_SPECS_OTHER_BOARD_ID, label: 'ALL SPECS · other' };
  }
  if (boardId === 'all-specs') {
    return { id: 'all-specs', label: 'All specs' };
  }
  return BOARDS.find((b) => b.id === boardId) || null;
}

function lookupFavoritePlayers(rootDir, favorites) {
  return favorites.map((fav) => {
    let hit = null;
    if (fav.board_id === 'all-specs') {
      hit = findPlayerInAllSpecs(rootDir, fav.name, fav.realm_slug);
    } else {
      hit = findPlayerOnBoard(rootDir, fav.board_id, fav.name, fav.realm_slug);
      if (hit && !hit.board) {
        hit = { ...hit, board: boardMetaForId(fav.board_id) };
      }
    }
    return {
      id: fav.id,
      name: fav.name,
      realm_slug: fav.realm_slug,
      board_id: fav.board_id,
      created_at: fav.created_at,
      player: hit?.player || null,
      board: hit?.board || boardMetaForId(fav.board_id)
    };
  });
}

module.exports = {
  BOARDS,
  DISPLAY_TOP_SIZE,
  playerKey,
  normalizeRealmSlug,
  findPlayerOnBoard,
  findPlayerAcrossBoards,
  findPlayerInAllSpecs,
  mergeAllSpecsPlayers,
  compareAllSpecsPlayers,
  normalizeEuRank,
  getTopDisplayThreshold,
  getTop50Threshold,
  lookupFavoritePlayers,
  readJsonIfExists,
  findPlayerInRankingsTail,
  getRankingsPage,
  getRankingsPageBody,
  getRankingsStreamers,
  warmLeaderboardCache
};
// Même fichier existant pour le worker ; aucune route HTTP et aucun appel réseau ici.
{
  const { isMainThread, workerData, parentPort } = require('worker_threads');
  if (!isMainThread && workerData?.task === 'rankingsSnapshot') {
    const root = workerData.rootDir;
    const tailFile = path.join(root, RANKINGS_TAIL_FILE);
    const mergedFile = path.join(getLeaderboardDataDir(root, 'fr'), ALL_SPECS_MERGED_FILE);
    if (fs.existsSync(tailFile) && !Array.isArray(readJsonCached(tailFile)?.players)) throw new Error('Collecte FR invalide');
    if (fs.existsSync(mergedFile) && !Array.isArray(readJsonCached(mergedFile))) throw new Error('Classement fusionné invalide');
    const snapshot = buildRankingsPublicSnapshot(root);
    parentPort.postMessage({ rows: snapshot.rows, gain: snapshot.gain, index: snapshot.index, streamers: snapshot.streamers, searchPlayers: snapshot.searchPlayers, initialBody: snapshot.initialBody });
  }
}

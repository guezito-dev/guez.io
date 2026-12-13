const fs = require('fs');
const path = require('path');
const { wclGraphql, buildWclReportFightUrl, parseWclFightFromUrl } = require('./wcl-run-url');
const { isWclRateLimited, markWclRateLimited, wclResponseRateLimited } = require('./wcl-rate-limit');
const { resolveWclRealmSlug } = require('./wcl-realm-slug');
const { formatWclMetric, resolveWclFightMetric } = require('./wcl-fight-metrics');
const { wclParseColorForPercent, wclRankPercentFromEntry, wclFightParsePercentFromCharacter } = require('./wcl-parse-color');

const WCL_MYTHIC_PLUS_DIFFICULTY = 10;
const WCL_RANKINGS_CACHE_TTL_MS = 30 * 60 * 1000;
const WCL_RANKINGS_HIDDEN_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WCL_RANKINGS_TIMEOUT_MS = 12000;
const WCL_DURATION_MATCH_TOLERANCE_MS = 2500;
const WCL_RANKINGS_HIDDEN_ERROR = 'You do not have permission to see this character\'s rankings.';

/**
 * WCL encounter IDs by normalized dungeon name.
 * S1 = zone 47 retail; S2 = zone 55 retail (PTR zone 56 has different ids — see dungeon-display).
 * S1/S2 pools do not share names, so a flat map is safe.
 */
const ENCOUNTER_BY_DUNGEON = new Map([
  // --- season-mn-1 (WCL zone 47) ---
  ['algethar academy', 112526],
  ['algeth ar academy', 112526],
  ['algethar', 112526],
  ['magisters terrace', 12811],
  ['magisters', 12811],
  ['maisara caverns', 12874],
  ['maisara', 12874],
  ['nexus point xenas', 12915],
  ['nexus point', 12915],
  ['pit of saron', 10658],
  ['seat of the triumvirate', 361753],
  ['skyreach', 61209],
  ['windrunner spire', 12805],
  // --- season-mn-2 retail (WCL zone 55) — RIO static 2026-08-08 ---
  ['altar of fangs', 12993],
  ['den of nalorakk', 12825],
  ['nalorakk', 12825],
  ['kings rest', 61762],
  ['murder row', 12813],
  ['ruby life pools', 112521],
  ['temple of sethraliss', 61877],
  ['sethraliss', 61877],
  // normalizeDungeonName strips leading "the "
  ['blinding vale', 12859],
  ['the blinding vale', 12859],
  ['voidscar arena', 12923],
  ['voidscar', 12923]
]);

const WCL_RANKINGS_DISK_CACHE_FILE = path.join(__dirname, '../data/wcl_encounter_rankings_cache.json');
const WCL_RANKINGS_STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WCL_FIGHT_RANKINGS_CACHE_TTL_MS = 30 * 60 * 1000;

const rankingsCache = new Map();
const fightRankingsCache = new Map();
let persistRankingsTimer = null;

function loadRankingsDiskCache() {
  try {
    if (!fs.existsSync(WCL_RANKINGS_DISK_CACHE_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(WCL_RANKINGS_DISK_CACHE_FILE, 'utf8'));
    for (const [key, entry] of Object.entries(parsed || {})) {
      if (!entry?.data || !entry?.cachedAt) continue;
      rankingsCache.set(key, entry);
    }
  } catch {
    /* ignore corrupt cache */
  }
}

function persistRankingsDiskCacheNow() {
  try {
    const dir = path.dirname(WCL_RANKINGS_DISK_CACHE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {};
    for (const [key, entry] of rankingsCache.entries()) {
      payload[key] = entry;
    }
    fs.writeFileSync(WCL_RANKINGS_DISK_CACHE_FILE, JSON.stringify(payload));
  } catch {
    /* ignore write errors */
  }
}

function schedulePersistRankingsDiskCache() {
  if (persistRankingsTimer) return;
  persistRankingsTimer = setTimeout(() => {
    persistRankingsTimer = null;
    persistRankingsDiskCacheNow();
  }, 250);
}

function readRankingsCacheEntry(cacheKey, { allowStale = false } = {}) {
  const cached = rankingsCache.get(cacheKey);
  if (!cached?.data) return null;
  const age = Date.now() - (cached.cachedAt || 0);
  if (allowStale && age <= WCL_RANKINGS_STALE_TTL_MS) return cached.data;
  if (age <= WCL_RANKINGS_CACHE_TTL_MS) return cached.data;
  return null;
}

loadRankingsDiskCache();

function normalizeDungeonName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[''`]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function runDungeonName(run) {
  return run?.dungeon || run?.dungeonName || run?.short_name || '';
}

function dungeonLevelKey(run) {
  const dungeon = normalizeDungeonName(runDungeonName(run));
  const level = Number(run?.mythic_level);
  if (!dungeon || !Number.isFinite(level)) return null;
  return `${dungeon}|${level}`;
}

function compactDungeonName(name) {
  return normalizeDungeonName(name).replace(/\s+/g, '');
}

function encounterIdForRun(run) {
  const dungeon = normalizeDungeonName(runDungeonName(run));
  if (!dungeon) return null;
  if (ENCOUNTER_BY_DUNGEON.has(dungeon)) return ENCOUNTER_BY_DUNGEON.get(dungeon);
  const compact = compactDungeonName(runDungeonName(run));
  for (const [key, id] of ENCOUNTER_BY_DUNGEON.entries()) {
    if (dungeon.includes(key) || key.includes(dungeon)) return id;
    const keyCompact = key.replace(/\s+/g, '');
    if (compact.includes(keyCompact) || keyCompact.includes(compact)) return id;
  }
  return null;
}

function rankingsCacheKey(name, realmSlug, encounterId, specName, metric) {
  return `${String(name || '').toLowerCase()}|${String(realmSlug || '').toLowerCase()}|${encounterId}|${specName || ''}|${metric}`;
}

function hiddenRankingsCacheKey(name, realmSlug, specName = '') {
  const slug = resolveWclRealmSlug(realmSlug);
  return `__hidden__|${String(name || '').toLowerCase()}|${String(slug || '').toLowerCase()}|${specName || ''}`;
}

function isWclRankingsHiddenPayload(data) {
  const msg = String(data?.error || '').trim();
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return lower.includes('permission') && lower.includes('rankings');
}

function markWclRankingsHidden(player, specName = '') {
  const name = player?.name;
  const slug = resolveWclRealmSlug(player?.realmSlug || player?.realm);
  if (!name || !slug) return;
  const key = hiddenRankingsCacheKey(name, slug, specName);
  rankingsCache.set(key, { hidden: true, cachedAt: Date.now() });
  schedulePersistRankingsDiskCache();
}

function isWclRankingsHiddenForPlayer(player, specName = '') {
  const name = player?.name;
  const slug = resolveWclRealmSlug(player?.realmSlug || player?.realm);
  if (!name || !slug) return false;
  const key = hiddenRankingsCacheKey(name, slug, specName);
  const entry = rankingsCache.get(key);
  if (!entry?.hidden) return false;
  const age = Date.now() - (entry.cachedAt || 0);
  return age <= WCL_RANKINGS_HIDDEN_CACHE_TTL_MS;
}

function parseEncounterRankings(result, { player, specName } = {}) {
  if (!result || result.errors?.length || wclResponseRateLimited(result)) return null;
  const raw = result?.data?.characterData?.character?.encounterRankings;
  if (!raw) return null;
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (isWclRankingsHiddenPayload(parsed)) {
    if (player?.name) markWclRankingsHidden(player, specName);
    return null;
  }
  if (parsed?.error) return null;
  return parsed;
}

async function fetchEncounterRankings(name, realmSlug, encounterId, {
  specName = '',
  metric = 'dps',
  forceRefresh = false,
  cacheOnly = false,
  timeoutMs = WCL_RANKINGS_TIMEOUT_MS
} = {}) {
  const slug = resolveWclRealmSlug(realmSlug);
  if (!name || !slug || !encounterId) return null;

  const cacheKey = rankingsCacheKey(name, slug, encounterId, specName, metric);
  if (!forceRefresh || cacheOnly) {
    const cached = readRankingsCacheEntry(cacheKey, { allowStale: cacheOnly });
    if (cached) {
      if (isWclRankingsHiddenPayload(cached)) {
        markWclRankingsHidden({ name, realmSlug: slug }, specName);
        return null;
      }
      return cached;
    }
  }
  if (cacheOnly) return null;
  if (isWclRateLimited()) {
    return readRankingsCacheEntry(cacheKey, { allowStale: true });
  }

  const specArg = specName ? `, specName: ${JSON.stringify(specName)}` : '';
  const query = `query ($name: String!, $slug: String!, $encounterId: Int!) {
    characterData {
      character(name: $name, serverSlug: $slug, serverRegion: "EU") {
        encounterRankings(
          encounterID: $encounterId,
          metric: ${metric},
          difficulty: ${WCL_MYTHIC_PLUS_DIFFICULTY},
          byBracket: true${specArg}
        )
      }
    }
  }`;

  const result = await wclGraphql(query, { name, slug, encounterId }, { timeoutMs });
  const data = parseEncounterRankings(result, { player: { name, realmSlug: slug }, specName });
  if (data) {
    rankingsCache.set(cacheKey, { data, cachedAt: Date.now() });
    schedulePersistRankingsDiskCache();
    return data;
  }
  if (wclResponseRateLimited(result)) markWclRateLimited();
  return readRankingsCacheEntry(cacheKey, { allowStale: true });
}

function durationMatchesRun(run, rank) {
  const runClear = Number(run?.clear_time_ms);
  const rankDuration = Number(rank?.duration);
  if (!Number.isFinite(runClear) || !Number.isFinite(rankDuration) || runClear <= 0 || rankDuration <= 0) {
    return false;
  }
  return Math.abs(runClear - rankDuration) <= WCL_DURATION_MATCH_TOLERANCE_MS;
}

function bracketMatchesRun(run, rank) {
  const level = Number(run?.mythic_level);
  const bracket = Number(rank?.bracketData);
  if (!Number.isFinite(level) || !Number.isFinite(bracket)) return false;
  return level === bracket;
}

function wclFightFromRun(run) {
  if (run?.wcl_report_code && run?.wcl_fight_id) {
    return { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) };
  }
  return parseWclFightFromUrl(run?.wcl_url);
}

function normalizePlayerName(name) {
  return String(name || '').toLowerCase().trim();
}

function normalizeServerLabel(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]/g, '');
}

function matchRunToEncounterRankByUrl(run, rankings) {
  const fight = wclFightFromRun(run);
  if (!fight?.code || !Number.isFinite(fight.fightId)) return null;
  let loose = null;
  for (const rank of rankings?.ranks || []) {
    if (rank.report?.code !== fight.code || Number(rank.report?.fightID) !== fight.fightId) continue;
    if (bracketMatchesRun(run, rank)) return rank;
    if (!loose) loose = rank;
  }
  return loose;
}

function parseReportFightRankings(result) {
  if (!result || result.errors?.length || wclResponseRateLimited(result)) return null;
  const raw = result?.data?.reportData?.report?.rankings;
  if (!raw) return null;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

async function fetchReportFightRankings(reportCode, fightId, timeoutMs = WCL_RANKINGS_TIMEOUT_MS, playerMetric = 'dps') {
  const code = String(reportCode || '').trim();
  const fight = Number(fightId);
  const metric = playerMetric === 'hps' ? 'hps' : 'dps';
  if (!code || !Number.isFinite(fight)) return null;

  const cacheKey = `${code}|${fight}|${metric}`;
  const cached = fightRankingsCache.get(cacheKey);
  if (cached?.data && Date.now() - (cached.cachedAt || 0) <= WCL_FIGHT_RANKINGS_CACHE_TTL_MS) {
    return cached.data;
  }
  if (isWclRateLimited()) {
    return cached?.data ?? null;
  }

  const query = `query ($code: String!, $fight: Int!) {
    reportData {
      report(code: $code) {
        rankings(fightIDs: [$fight], playerMetric: ${metric})
      }
    }
  }`;
  const result = await wclGraphql(query, { code, fight }, { timeoutMs });
  const data = parseReportFightRankings(result);
  if (data) {
    fightRankingsCache.set(cacheKey, { data, cachedAt: Date.now() });
    return data;
  }
  if (wclResponseRateLimited(result)) markWclRateLimited();
  return cached?.data ?? null;
}

function fightRankingMetricForSpec(specName) {
  const spec = String(specName || '').trim();
  if (['Restoration', 'Mistweaver', 'Preservation', 'Discipline', 'Holy'].includes(spec)) return 'hps';
  return 'dps';
}

function fightRankingRoleForSpec(specName) {
  const spec = String(specName || '').trim();
  if (['Guardian', 'Brewmaster', 'Vengeance', 'Blood', 'Protection'].includes(spec)) return 'tanks';
  if (fightRankingMetricForSpec(spec) === 'hps') return 'healers';
  return 'dps';
}

function characterMatchesPlayer(char, playerName, realmSlug) {
  if (normalizePlayerName(char?.name) !== normalizePlayerName(playerName)) return false;
  const realm = resolveWclRealmSlug(realmSlug);
  if (!realm) return true;
  const charServer = normalizeServerLabel(char?.server?.name || '');
  const playerServer = normalizeServerLabel(realm);
  if (!charServer || !playerServer) return true;
  return charServer === playerServer
    || charServer.includes(playerServer)
    || playerServer.includes(charServer);
}

function findPlayerInFightRankings(rankingsData, playerName, realmSlug, specName, opts = {}) {
  const fight = rankingsData?.data?.[0];
  if (!fight?.roles) return null;
  const role = fightRankingRoleForSpec(specName, opts);
  const characters = fight.roles?.[role]?.characters || [];
  return characters.find((char) => characterMatchesPlayer(char, playerName, realmSlug)) || null;
}

// Some reports come back with every character at rankPercent 0 / bracketPercent 0
// and rank == totalParses (copy of the key not ranked by WCL). That is "no
// parse", not a real 0 for the whole group.
function fightRankingsUnranked(rankingsData) {
  const fight = rankingsData?.data?.[0];
  const chars = ['tanks', 'healers', 'dps'].flatMap((role) => fight?.roles?.[role]?.characters || []);
  if (!chars.length) return true;
  return chars.every((c) => Number(c?.rankPercent) === 0 && Number(c?.bracketPercent || 0) === 0);
}

function percentFromFightRankingCharacter(char) {
  // report.rankings: bracketPercent = parse shown on the WCL report page.
  // rankPercent there is all key levels (~99) and must not be used.
  return wclFightParsePercentFromCharacter(char);
}

function runNeedsParseMetrics(run) {
  return Boolean(run?.wcl_url) && (
    run.wcl_metric_parse_stale
    || !run.wcl_metric_color
    || run.wcl_metric_rank_percent == null
  );
}

function markParseFresh(run) {
  if (run) run.wcl_metric_parse_stale = false;
}

function applyFightRankingPercentToRun(run, char) {
  const percent = percentFromFightRankingCharacter(char);
  if (percent == null) return false;
  run.wcl_metric_rank_percent = percent;
  run.wcl_metric_rank_percent_metric = 'parse';
  run.wcl_metric_color = wclParseColorForPercent(percent);
  markParseFresh(run);
  return true;
}

async function applyFightRankingsKeyPercentForRuns(runs, player, specName, timeoutMs, wclOpts = {}) {
  // Character rankings omit some logs (re-uploads, a different report for the
  // same key). Only those gaps need a fight lookup. A real 0 stays put.
  const pending = (runs || []).filter((run) => runNeedsParseMetrics(run));
  if (!pending.length) return;

  const byFight = new Map();
  for (const run of pending) {
    const fight = wclFightFromRun(run);
    if (!fight?.code || !Number.isFinite(fight.fightId)) continue;
    const key = `${fight.code}|${fight.fightId}`;
    if (!byFight.has(key)) byFight.set(key, { fight, runs: [] });
    byFight.get(key).runs.push(run);
  }

  const realmSlug = player?.realmSlug || player?.realm || '';
  const playerMetric = fightRankingMetricForSpec(specName);
  const limit = Number(wclOpts.rankingsConcurrency) > 0 ? Number(wclOpts.rankingsConcurrency) : 2;
  await mapWithConcurrency([...byFight.values()], limit, async ({ fight, runs: groupRuns }) => {
    const rankingsData = await fetchReportFightRankings(fight.code, fight.fightId, timeoutMs, playerMetric);
    if (!rankingsData || fightRankingsUnranked(rankingsData)) return;
    const char = findPlayerInFightRankings(rankingsData, player?.name, realmSlug, specName, wclOpts);
    for (const run of groupRuns) {
      if (!runNeedsParseMetrics(run)) continue;
      applyFightRankingPercentToRun(run, char);
    }
  });
}

function matchRunToEncounterRank(run, rankings) {
  const ranks = rankings?.ranks || [];
  let best = null;
  for (const rank of ranks) {
    if (!bracketMatchesRun(run, rank)) continue;
    if (!durationMatchesRun(run, rank)) continue;
    if (!best || Number(rank.amount) > Number(best.amount)) best = rank;
  }
  return best;
}

function resolveDpsRankForRun(run, dpsRankings) {
  if (!run || !dpsRankings) return null;
  if (run?.wcl_url) {
    const byUrl = matchRunToEncounterRankByUrl(run, dpsRankings);
    if (byUrl) return byUrl;
    return null;
  }
  return matchRunToEncounterRank(run, dpsRankings);
}

function resolveBracketPercent(rank, rankings, bracketLevel, extractPercent) {
  if (!rank) return null;
  // rankPercent is the log parse. Do not invent a percent from this player's
  // own runs: a single run became 100 and the worst run became gray.
  return extractPercent(rank);
}

function applyBracketPercentAndColor(run, bestRank, dpsRankings = null) {
  if (!run || !bestRank) return false;
  const bracketLevel = bestRank.bracketData;
  const dpsPercent = resolveBracketPercent(
    bestRank,
    dpsRankings,
    bracketLevel,
    wclRankPercentFromEntry
  );
  if (dpsPercent == null) return false;
  run.wcl_metric_rank_percent = dpsPercent;
  run.wcl_metric_rank_percent_metric = 'parse';
  run.wcl_metric_color = wclParseColorForPercent(dpsPercent);
  markParseFresh(run);
  return true;
}

function runHasResolvedWclUrl(run) {
  return typeof run?.wcl_url === 'string' && run.wcl_url.length > 0;
}

function applyBestBracketMetricsToRuns(targets, bestRank, dpsRankings, specName, wclOpts = {}) {
  if (!bestRank || !targets?.length) return false;
  for (const run of targets) {
    const hasUrl = runHasResolvedWclUrl(run);
    if (!hasUrl && !wclOpts.applyMetricsWithoutUrl) continue;
    if (!hasUrl) {
      // Targets are timed runs: never show an overtime (medal none) run's DPS on them.
      const timedRank = bestTimedBracketRank(dpsRankings, bestRank);
      if (!timedRank) continue;
      attachEncounterRankToRun(run, timedRank);
      attachEncounterRankMetricsToRun(run, timedRank, specName, wclOpts);
      if (!applyBracketPercentAndColor(run, timedRank, dpsRankings)) {
        applyDpsPercentColorToRun(run, dpsRankings);
      }
      continue;
    }
    const fight = wclFightFromRun(run);
    const sameFight = fight
      && bestRank.report
      && fight.code === bestRank.report.code
      && Number(fight.fightId) === Number(bestRank.report.fightID);
    if (sameFight) {
      attachEncounterRankMetricsToRun(run, bestRank, specName, wclOpts);
      if (!applyBracketPercentAndColor(run, bestRank, dpsRankings)) {
        applyDpsPercentColorToRun(run, dpsRankings);
      }
      continue;
    }
    // Keep this run's log. Parse % comes from that fight, not another bracket best.
    applyDpsPercentColorToRun(run, dpsRankings);
  }
  return true;
}

function performanceMetricForSpec() {
  return 'dps';
}

async function fetchDpsRankings(player, encounterId, specName, timeoutMs, wclOpts = {}) {
  return fetchEncounterRankings(player?.name, player?.realmSlug, encounterId, {
    specName,
    timeoutMs,
    forceRefresh: Boolean(wclOpts.forceRefresh),
    cacheOnly: Boolean(wclOpts.rankingsCacheOnly),
    metric: performanceMetricForSpec()
  });
}

async function mapWithConcurrency(items, limit, fn) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];
  const size = Math.max(1, Math.min(limit, list.length));
  const results = new Array(list.length);
  let index = 0;
  async function worker() {
    while (index < list.length) {
      const current = index++;
      results[current] = await fn(list[current], current);
    }
  }
  await Promise.all(Array.from({ length: size }, worker));
  return results;
}

function applyDpsPercentColorToRun(run, dpsRankings = null) {
  if (!run || run.wcl_url === null || !dpsRankings) return;
  const rank = resolveDpsRankForRun(run, dpsRankings);
  if (!rank) return;
  const bracketLevel = rank.bracketData ?? run?.mythic_level;
  const percent = resolveBracketPercent(rank, dpsRankings, bracketLevel, wclRankPercentFromEntry);
  if (percent == null) return;
  const label = metricLabelFromRankAmount(rank.amount);
  if (label) run.wcl_metric_label = label;
  run.wcl_metric_rank_percent = percent;
  run.wcl_metric_rank_percent_metric = 'parse';
  run.wcl_metric_color = wclParseColorForPercent(percent);
  markParseFresh(run);
}

function attachEncounterRankToRun(run, rank) {
  if (!run || run.wcl_url === null) return false;
  if (!rank?.report?.code || !rank?.report?.fightID) return false;
  run.wcl_url = buildWclReportFightUrl(rank.report.code, rank.report.fightID);
  run.wcl_report_code = rank.report.code;
  run.wcl_fight_id = Number(rank.report.fightID);
  return true;
}

function attachEncounterRankMetricsToRun(run, rank, specName, wclOpts = {}) {
  if (!rank) return false;
  const amount = Number(rank.amount);
  if (Number.isFinite(amount) && amount > 0) run.wcl_rank_amount = amount;
  const label = metricLabelFromRankAmount(rank.amount, specName, wclOpts);
  if (label) run.wcl_metric_label = label;
  return Boolean(label);
}

function metricLabelFromRankAmount(amount) {
  const rounded = Math.round(Number(amount));
  if (!Number.isFinite(rounded) || rounded <= 0) return null;
  return formatWclMetric(rounded, 'DPS');
}

async function resolveRunWclUrlFromEncounterRankings(player, run, specName, rankingsTimeoutMs, wclOpts = {}) {
  const encounterId = encounterIdForRun(run);
  if (!encounterId) return null;
  const rankings = await fetchDpsRankings(
    player,
    encounterId,
    specName,
    rankingsTimeoutMs,
    wclOpts
  );
  // Duration(+bracket) match only. Never fall back to bestBracketRank: that is the
  // player's best parse at the same key level and is often a *different* run.
  // Using it here put the wrong Warcraft Logs fight on Discord notifs (and cache).
  const rank = matchRunToEncounterRank(run, rankings);
  if (!rank?.report?.code) return null;
  attachEncounterRankToRun(run, rank);
  applyDpsPercentColorToRun(run, rankings);
  return {
    run,
    rank,
    dps: Number(rank.amount),
    label: metricLabelFromRankAmount(rank.amount, specName, wclOpts),
    percent: run.wcl_metric_rank_percent ?? null,
    color: run.wcl_metric_color ?? null
  };
}

async function resolveRunWclFromEncounterRankings(player, run, specName, rankingsTimeoutMs, wclOpts = {}) {
  return resolveRunWclUrlFromEncounterRankings(player, run, specName, rankingsTimeoutMs, wclOpts);
}

async function resolveRunWclMetric(player, run, specName, rankingsTimeoutMs, wclOpts = {}) {
  if (run.wcl_metric_label) {
    const numeric = parseInt(String(run.wcl_metric_label).replace(/[^\d]/g, ''), 10);
    return {
      run,
      dps: Number.isFinite(numeric) ? numeric : 0,
      label: run.wcl_metric_label,
      percent: run.wcl_metric_rank_percent ?? null,
      color: run.wcl_metric_color ?? null
    };
  }

  const rankHit = await resolveRunWclFromEncounterRankings(player, run, specName, rankingsTimeoutMs, wclOpts);
  if (rankHit?.label) return rankHit;

  if (!run.wcl_url) return null;

  const hit = await resolveWclFightMetric({
    reportCode: run.wcl_report_code,
    fightId: run.wcl_fight_id,
    playerName: player?.name,
    specName,
    className: player?.className || '',
    realmSlug: player?.realmSlug || player?.realm || '',
    rankingAmount: run?.wcl_rank_amount ?? null,
    wclUrl: run.wcl_url,
    preferDps: Boolean(wclOpts.preferDps)
  });
  if (!hit?.label) return null;
  run.wcl_metric_label = hit.label;
  return { run, dps: hit.rate || 0, label: hit.label, percent: null, color: null };
}

function bestBracketRank(rankings, mythicLevel) {
  const level = Number(mythicLevel);
  if (!Number.isFinite(level)) return null;
  let best = null;
  for (const rank of rankings?.ranks || []) {
    if (Number(rank?.bracketData) !== level) continue;
    if (!best || Number(rank.amount) > Number(best.amount)) best = rank;
  }
  return best;
}

function rankIsOvertime(rank) {
  return String(rank?.medal || '').toLowerCase() === 'none';
}

// bestRank if it was timed, else the best non-overtime rank of the same bracket.
// Ranks without a medal field (older cache) are kept, as before.
function bestTimedBracketRank(rankings, bestRank) {
  if (!rankIsOvertime(bestRank)) return bestRank;
  const level = Number(bestRank?.bracketData);
  let best = null;
  for (const rank of rankings?.ranks || []) {
    if (Number(rank?.bracketData) !== level || rankIsOvertime(rank)) continue;
    if (!best || Number(rank.amount) > Number(best.amount)) best = rank;
  }
  return best;
}

function groupTimedRunsByDungeonLevel(runs) {
  const groups = new Map();
  for (const run of runs || []) {
    if (run?.num_keystone_upgrades < 1) continue;
    const key = dungeonLevelKey(run);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(run);
  }
  return groups;
}

async function applyEncounterRankDpsForRunGroups(player, displayedRuns, extraTimedRuns, specName, wclOpts = {}) {
  const rankingsTimeoutMs = wclOpts.rankingsTimeoutMs ?? WCL_RANKINGS_TIMEOUT_MS;
  const displayedByKey = new Map();
  for (const run of displayedRuns || []) {
    const key = dungeonLevelKey(run);
    if (!key) continue;
    if (!displayedByKey.has(key)) displayedByKey.set(key, []);
    displayedByKey.get(key).push(run);
  }

  const pool = [];
  const seen = new Set();
  for (const run of [...(displayedRuns || []), ...(extraTimedRuns || [])]) {
    if (run?.num_keystone_upgrades < 1 || run?.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push(run);
  }
  const poolByKey = groupTimedRunsByDungeonLevel(pool);

  const entries = [...displayedByKey.entries()];
  const encounterIds = [...new Set(
    entries.map(([, targets]) => encounterIdForRun(targets[0])).filter(Boolean)
  )];
  const rankingsByEncounter = new Map();
  const rankingsConcurrency = Number(wclOpts.rankingsConcurrency) > 0
    ? Number(wclOpts.rankingsConcurrency)
    : 2;

  await mapWithConcurrency(encounterIds, rankingsConcurrency, async (encounterId) => {
    const rankings = await fetchDpsRankings(
      player,
      encounterId,
      specName,
      rankingsTimeoutMs,
      wclOpts
    );
    if (rankings) rankingsByEncounter.set(encounterId, rankings);
  });

  await mapWithConcurrency(entries, rankingsConcurrency, async ([key, targets]) => {
    if (!targets?.length) return;
    const sample = targets[0];
    const level = Number(sample?.mythic_level);
    if (!Number.isFinite(level)) return;

    const encounterId = encounterIdForRun(sample);
    const groupRuns = poolByKey.get(key) || targets;

    if (encounterId) {
      const rankings = rankingsByEncounter.get(encounterId);
      if (!rankings) return;
      const bestRank = bestBracketRank(rankings, level);
      if (bestRank) {
        applyBestBracketMetricsToRuns(targets, bestRank, rankings, specName, wclOpts);
      }
      for (const run of targets) {
        if (!runHasResolvedWclUrl(run)) continue;
        if (!runNeedsParseMetrics(run)) continue;
        applyDpsPercentColorToRun(run, rankings);
      }
      if (!wclOpts.skipFightKeyPercent) {
        await applyFightRankingsKeyPercentForRuns(targets, player, specName, rankingsTimeoutMs, wclOpts);
      }
      return;
    }

    const metricHits = await Promise.all(groupRuns.map(async (run) => {
      if (!run?.wcl_url) return null;
      const hit = await resolveWclFightMetric({
        reportCode: run.wcl_report_code,
        fightId: run.wcl_fight_id,
        playerName: player?.name,
        specName,
        className: player?.className || '',
        realmSlug: player?.realmSlug || player?.realm || '',
        rankingAmount: run?.wcl_rank_amount ?? null,
        wclUrl: run.wcl_url,
        timeoutMs: rankingsTimeoutMs,
        preferDps: Boolean(wclOpts.preferDps)
      });
      if (!hit?.label) return null;
      return { run, dps: hit.rate || 0, label: hit.label, percent: null, color: null };
    }));
    let best = null;
    for (const hit of metricHits) {
      if (!hit?.label) continue;
      if (!best || hit.dps > best.dps) best = hit;
    }
    if (!best) return;

    for (const run of targets) {
      run.wcl_metric_label = best.label;
      if (best.color) run.wcl_metric_color = best.color;
      if (best.percent != null) run.wcl_metric_rank_percent = best.percent;
    }
  });
}

async function applyBestDpsWclForRunGroups(player, displayedRuns, extraTimedRuns, specName, wclOpts = {}) {
  const rankingsTimeoutMs = wclOpts.rankingsTimeoutMs ?? WCL_RANKINGS_TIMEOUT_MS;
  const displayedByKey = new Map();
  for (const run of displayedRuns || []) {
    const key = dungeonLevelKey(run);
    if (!key) continue;
    if (!displayedByKey.has(key)) displayedByKey.set(key, []);
    displayedByKey.get(key).push(run);
  }

  const pool = [];
  const seen = new Set();
  for (const run of [...(displayedRuns || []), ...(extraTimedRuns || [])]) {
    if (run?.num_keystone_upgrades < 1 || run?.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push(run);
  }
  const poolByKey = groupTimedRunsByDungeonLevel(pool);

  await Promise.all([...displayedByKey.entries()].map(async ([key, targets]) => {
    if (!targets?.length) return;
    const sample = targets[0];
    const level = Number(sample?.mythic_level);
    if (!Number.isFinite(level)) return;

    const encounterId = encounterIdForRun(sample);
    const groupRuns = poolByKey.get(key) || targets;

    if (encounterId) {
      const rankings = await fetchDpsRankings(
        player,
        encounterId,
        specName,
        rankingsTimeoutMs,
        wclOpts
      );
      const bestRank = bestBracketRank(rankings, level);
      if (bestRank) {
        applyBestBracketMetricsToRuns(targets, bestRank, rankings, specName, wclOpts);
      }
      for (const run of targets) {
        if (!runHasResolvedWclUrl(run)) continue;
        if (!runNeedsParseMetrics(run)) continue;
        applyDpsPercentColorToRun(run, rankings);
      }
      await applyFightRankingsKeyPercentForRuns(targets, player, specName, rankingsTimeoutMs, wclOpts);
      return;
    }

    const metricHits = await Promise.all(
      groupRuns.map((run) => resolveRunWclMetric(player, run, specName, rankingsTimeoutMs, wclOpts))
    );
    let best = null;
    for (const hit of metricHits) {
      if (!hit?.label) continue;
      if (!best || hit.dps > best.dps) best = hit;
    }
    if (!best) return;

    for (const run of targets) {
      if (!runHasResolvedWclUrl(run)) continue;
      run.wcl_url = best.run.wcl_url ?? run.wcl_url;
      run.wcl_report_code = best.run.wcl_report_code ?? run.wcl_report_code;
      run.wcl_fight_id = best.run.wcl_fight_id ?? run.wcl_fight_id;
      run.wcl_metric_label = best.label;
      if (best.color) run.wcl_metric_color = best.color;
      if (best.percent != null) run.wcl_metric_rank_percent = best.percent;
    }
  }));
}

module.exports = {
  dungeonLevelKey,
  encounterIdForRun,
  fetchEncounterRankings,
  isWclRankingsHiddenForPlayer,
  isWclRankingsHiddenPayload,
  markWclRankingsHidden,
  WCL_RANKINGS_HIDDEN_ERROR,
  matchRunToEncounterRank,
  resolveRunWclFromEncounterRankings,
  resolveRunWclUrlFromEncounterRankings,
  applyEncounterRankDpsForRunGroups,
  applyBestDpsWclForRunGroups,
  applyFightRankingsKeyPercentForRuns,
  runNeedsParseMetrics
};
const fs = require('fs');
const path = require('path');
const { wclGraphql, parseWclFightFromUrl } = require('./wcl-run-url');
const { metricConfigForSpec, recordFightMetricFromTable } = require('./wcl-fight-metrics');

const WCL_INSIGHTS_CACHE_FILE = path.join(__dirname, '../data/wcl_fight_insights_cache.json');
const WCL_INSIGHTS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WCL_INSIGHTS_NEGATIVE_TTL_MS = 6 * 60 * 60 * 1000;
const WCL_INSIGHTS_TIMEOUT_MS = 18000;
const WCL_CASTS_EVENT_LIMIT = 3000;

const {
  DEFENSIVE_CONFIG_VERSION,
  minInsightsCacheVersion,
  defensiveConfigForSpec,
  normalizeDefensiveClassSpec,
  filterDefCastsForSpec,
  allDefensiveAbilities
} = require('./wcl-defensive-abilities');
const {
  ACTOR_RESOLVE_VERSION,
  parseWclTableEntries,
  resolveActorId
} = require('./wcl-actor-resolve');

const insightsCache = new Map();
let persistInsightsTimer = null;

function loadInsightsCache() {
  try {
    if (!fs.existsSync(WCL_INSIGHTS_CACHE_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(WCL_INSIGHTS_CACHE_FILE, 'utf8'));
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed || {})) {
      if (!entry?.cachedAt) continue;
      const ttl = entry.value != null ? WCL_INSIGHTS_CACHE_TTL_MS : WCL_INSIGHTS_NEGATIVE_TTL_MS;
      if (now - entry.cachedAt > ttl) continue;
      insightsCache.set(key, entry);
    }
  } catch {
    /* ignore corrupt cache */
  }
}

function persistInsightsCacheNow() {
  try {
    const dir = path.dirname(WCL_INSIGHTS_CACHE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {};
    for (const [key, entry] of insightsCache.entries()) {
      payload[key] = entry;
    }
    fs.writeFileSync(WCL_INSIGHTS_CACHE_FILE, JSON.stringify(payload));
  } catch {
    /* ignore write errors */
  }
}

function schedulePersistInsightsCache() {
  if (persistInsightsTimer) return;
  persistInsightsTimer = setTimeout(() => {
    persistInsightsTimer = null;
    persistInsightsCacheNow();
  }, 250);
}

loadInsightsCache();

function normalizePlayerName(name) {
  return String(name || '').toLowerCase().trim();
}

function insightsCacheKey(reportCode, fightId, playerName, specName, className = '', defVersion = DEFENSIVE_CONFIG_VERSION) {
  if (!reportCode || !fightId || !playerName) return null;
  const resolved = normalizeDefensiveClassSpec(specName, className);
  return `${reportCode}|${fightId}|${normalizePlayerName(playerName)}|${resolved.className || ''}|${resolved.specName || ''}|defv${defVersion}|actorv${ACTOR_RESOLVE_VERSION}`;
}

function legacyInsightsCacheKey(reportCode, fightId, playerName, specName) {
  if (!reportCode || !fightId || !playerName || !specName) return null;
  return `${reportCode}|${fightId}|${normalizePlayerName(playerName)}|${specName}`;
}

function insightsCacheKeyCandidates(reportCode, fightId, playerName, specName, className = '') {
  const keys = [];
  const seen = new Set();
  const add = (key) => {
    if (!key || seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  };

  const resolved = normalizeDefensiveClassSpec(specName, className);
  if (!resolved.specName) return keys;
  const minDefVersion = minInsightsCacheVersion(resolved.specName, resolved.className);
  for (let defVersion = DEFENSIVE_CONFIG_VERSION; defVersion >= minDefVersion; defVersion -= 1) {
    add(insightsCacheKey(reportCode, fightId, playerName, resolved.specName, resolved.className, defVersion));
  }
  add(legacyInsightsCacheKey(reportCode, fightId, playerName, resolved.specName));
  return keys;
}

function readCachedInsightsForFight(reportCode, fightId, playerName, specName, className = '') {
  for (const key of insightsCacheKeyCandidates(reportCode, fightId, playerName, specName, className)) {
    const cached = readCachedInsights(key);
    if (cached !== undefined) return cached;
  }
  return undefined;
}

function classSpecFromInsightsKey(key) {
  const parts = String(key || '').split('|');
  if (parts.length >= 5) {
    return { className: parts[3] || '', specName: parts[4] || '' };
  }
  return { className: '', specName: parts[3] || '' };
}

function iconForDefensiveSpell(spellName, specName, className = '') {
  const target = String(spellName || '').trim();
  if (!target) return null;
  for (const def of defensiveConfigForSpec(specName, className)) {
    if (def.name === target) return def.icon || null;
  }
  for (const def of allDefensiveAbilities()) {
    if (def.name === target) return def.icon || null;
  }
  return null;
}

function isBrokenWclIconUrl(icon) {
  return /render\.worldofwarcraft\.com/i.test(String(icon || ''));
}

function enrichDefCastsIcons(defCasts, specName, className = '') {
  return (defCasts || []).map((cast) => {
    const configIcon = iconForDefensiveSpell(cast?.name, specName, className);
    const cachedIcon = cast?.icon && !isBrokenWclIconUrl(cast.icon) ? cast.icon : null;
    return {
      ...cast,
      icon: configIcon || cachedIcon || null
    };
  });
}

function defCastsFromSummary(defSummary, specName = '', className = '') {
  if (!defSummary) return [];
  return enrichDefCastsIcons(
    String(defSummary)
      .split('·')
      .map((part) => part.trim())
      .map((part) => {
        const match = part.match(/^(\d+)×\s*(.+)$/);
        if (!match) return null;
        return { name: match[2].trim(), count: Number(match[1]), icon: null };
      })
      .filter(Boolean),
    specName,
    className
  );
}

function normalizeCachedInsights(value, specName = '', className = '') {
  if (!value) return value;
  let defCasts = value.defCasts?.length
    ? value.defCasts
    : defCastsFromSummary(value.defSummary, specName, className);
  defCasts = filterDefCastsForSpec(defCasts, specName, className);
  defCasts = enrichDefCastsIcons(defCasts, specName, className);
  const defSummary = defCasts.length
    ? defCasts.map(({ name, count }) => `${count}× ${name}`).join(' · ')
    : null;
  if (!defCasts.length && !value.defSummary) return value;
  return { ...value, defCasts, defSummary };
}

function readCachedInsights(key) {
  const cached = insightsCache.get(key);
  if (!cached?.cachedAt) return undefined;
  const ttl = cached.value != null ? WCL_INSIGHTS_CACHE_TTL_MS : WCL_INSIGHTS_NEGATIVE_TTL_MS;
  if (Date.now() - cached.cachedAt >= ttl) return undefined;
  const { className, specName } = classSpecFromInsightsKey(key);
  return normalizeCachedInsights(cached.value, specName, className);
}

function writeCachedInsights(key, value) {
  insightsCache.set(key, { value: value ?? null, cachedAt: Date.now() });
  schedulePersistInsightsCache();
}

function parseEventsData(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return [];
}

function defensiveGameIds(abilities, specName, className = '') {
  const defs = defensiveConfigForSpec(specName, className);
  if (!defs.length) return new Map();
  const ids = new Map();
  for (const ability of abilities || []) {
    const name = ability?.name || '';
    for (const def of defs) {
      if (def.patterns.some((pattern) => pattern.test(name))) {
        ids.set(ability.gameID, def);
      }
    }
  }
  return ids;
}

function countDeaths(events, playerId) {
  return parseEventsData(events).filter((event) =>
    event?.type === 'death' && event?.targetID === playerId).length;
}

function summarizeDefensiveCasts(casts, defIds, fightDurationMs) {
  const counts = new Map();
  let uptimeMs = 0;
  for (const event of parseEventsData(casts)) {
    if (event?.type !== 'cast') continue;
    const def = defIds.get(event.abilityGameID);
    if (!def) continue;
    const prev = counts.get(def.name) || { count: 0, icon: def.icon || null };
    prev.count += 1;
    counts.set(def.name, prev);
    uptimeMs += def.durationMs;
  }
  if (!counts.size || !fightDurationMs) {
    return { defPct: null, defSummary: null, defCasts: [] };
  }
  const defCasts = [...counts.entries()].map(([name, meta]) => ({
    name,
    count: meta.count,
    icon: meta.icon || null
  }));
  const defSummary = defCasts.map(({ name, count }) => `${count}× ${name}`).join(' · ');
  const defPct = Math.min(100, Math.round((uptimeMs / fightDurationMs) * 1000) / 10);
  return { defPct, defSummary, defCasts };
}

function buildInsightsPayload(deaths, defensive, { defChecked = false } = {}) {
  return {
    deaths: Number.isFinite(deaths) ? deaths : null,
    defPct: defensive?.defPct ?? null,
    defSummary: defensive?.defSummary ?? null,
    defCasts: defensive?.defCasts || [],
    defChecked: Boolean(defChecked)
  };
}

function insightsCacheEntryNeedsDefRefetch(value, specName, className = '') {
  if (!defensiveConfigForSpec(specName, className).length) return false;
  if (value?.defChecked) return false;
  if (value?.defPct != null || value?.defCasts?.length || value?.defSummary) return false;
  return true;
}

function attachInsightsToRun(run, insights, specName = '', className = '') {
  const resolved = normalizeDefensiveClassSpec(specName, className);
  specName = resolved.specName;
  className = resolved.className;
  if (specName) run.wcl_log_spec = specName;
  if (className) run.wcl_log_class = className;
  run.wcl_insights_resolved = true;
  run.wcl_insights_ready = true;
  if (!insights) {
    run.wcl_deaths = null;
    run.wcl_def_pct = null;
    run.wcl_def_summary = null;
    run.wcl_def_casts = [];
    return;
  }
  let defCasts = insights.defCasts?.length
    ? enrichDefCastsIcons(insights.defCasts, specName, className)
    : defCastsFromSummary(insights.defSummary, specName, className);
  defCasts = filterDefCastsForSpec(defCasts, specName, className);
  run.wcl_deaths = insights.deaths;
  run.wcl_def_pct = insights.defPct;
  run.wcl_def_summary = defCasts.length
    ? defCasts.map(({ name, count }) => `${count}× ${name}`).join(' · ')
    : null;
  run.wcl_def_casts = defCasts;
}

function insightsClassSpecForRun(run, specName, className = '') {
  return normalizeDefensiveClassSpec(
    run?.wcl_log_spec || specName,
    run?.wcl_log_class || className
  );
}

function applyCachedFightInsights(player, runs, specName, className = '', {
  skipNegativeCache = false
} = {}) {
  for (const run of runs || []) {
    if (!run?.wcl_url) continue;
    const fight = (run.wcl_report_code && run.wcl_fight_id)
      ? { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) }
      : parseWclFightFromUrl(run.wcl_url);
    if (!fight?.code || !fight?.fightId || !player?.name) continue;
    const insightSpec = insightsClassSpecForRun(run, specName, className);
    const cached = readCachedInsightsForFight(
      fight.code,
      fight.fightId,
      player.name,
      insightSpec.specName,
      insightSpec.className
    );
    if (cached === undefined || cached == null) continue;
    if (insightsCacheEntryNeedsDefRefetch(cached, insightSpec.specName, insightSpec.className)) continue;
    attachInsightsToRun(run, cached, insightSpec.specName, insightSpec.className);
  }
}

async function fetchFightInsights({
  reportCode,
  fightId,
  playerName,
  specName,
  className = '',
  realmSlug = '',
  rankingAmount = null,
  wclUrl,
  timeoutMs = WCL_INSIGHTS_TIMEOUT_MS,
  skipNegativeCache = false
}) {
  const fight = (reportCode && fightId)
    ? { code: reportCode, fightId: Number(fightId) }
    : parseWclFightFromUrl(wclUrl);
  if (!fight?.code || !fight?.fightId || !playerName) return null;

  const resolved = normalizeDefensiveClassSpec(specName, className);
  specName = resolved.specName;
  className = resolved.className;

  const cacheKey = insightsCacheKey(fight.code, fight.fightId, playerName, specName, className);
  if (cacheKey) {
    const cached = readCachedInsightsForFight(fight.code, fight.fightId, playerName, specName, className);
    if (cached !== undefined && (cached != null || !skipNegativeCache)) {
      if (!insightsCacheEntryNeedsDefRefetch(cached, specName, className)) {
        return normalizeCachedInsights(cached, specName, className);
      }
    }
  }

  const { dataType } = metricConfigForSpec(specName);
  const query = `query ($code: String!, $fight: Int!, $dataType: TableDataType!) {
    reportData {
      report(code: $code) {
        fights { id startTime endTime }
        masterData {
          actors { id name type server }
          abilities { gameID name }
        }
        deaths: events(fightIDs: [$fight], dataType: Deaths, limit: 300) { data }
        table(fightIDs: [$fight], dataType: $dataType, viewBy: Default)
      }
    }
  }`;

  const base = await wclGraphql(query, {
    code: fight.code,
    fight: fight.fightId,
    dataType
  }, {
    timeoutMs
  });
  if (!base) return null;
  if (base?.errors?.length) {
    if (cacheKey) writeCachedInsights(cacheKey, null);
    return null;
  }

  const report = base?.data?.reportData?.report;
  if (!report) return null;
  const fightMeta = (report?.fights || []).find((entry) => Number(entry?.id) === Number(fight.fightId));
  const fightDurationMs = fightMeta ? fightMeta.endTime - fightMeta.startTime : null;
  const tableEntries = parseWclTableEntries(report?.table);
  const playerId = resolveActorId({
    actors: report?.masterData?.actors,
    tableEntries,
    playerName,
    realmSlug,
    className,
    specName,
    rankingAmount,
    fightDurationMs
  });
  if (!fightMeta || playerId == null) {
    if (cacheKey) writeCachedInsights(cacheKey, null);
    return null;
  }

  if (!Number.isFinite(fightDurationMs) || fightDurationMs <= 0) {
    if (cacheKey) writeCachedInsights(cacheKey, null);
    return null;
  }

  if (dataType === 'DamageDone') {
    const tableRow = tableEntries.find((entry) => Number(entry?.id) === Number(playerId));
    try {
      recordFightMetricFromTable(fight.code, fight.fightId, playerName, dataType, tableRow?.total, fightDurationMs);
    } catch { /* DPS side-fill is best effort; insights must not fail because of it */ }
  }

  const deaths = countDeaths(report?.deaths?.data, playerId);
  const defIds = defensiveGameIds(report?.masterData?.abilities, specName, className);

  let defensive = { defPct: null, defSummary: null, defCasts: [] };
  let defChecked = false;
  if (defIds.size) {
    const castQuery = `query ($code: String!, $fight: Int!, $source: Int!) {
      reportData {
        report(code: $code) {
          events(fightIDs: [$fight], dataType: Casts, sourceID: $source, limit: ${WCL_CASTS_EVENT_LIMIT}) { data }
        }
      }
    }`;
    const castResult = await wclGraphql(castQuery, {
      code: fight.code,
      fight: fight.fightId,
      source: playerId
    }, { timeoutMs });
    if (castResult?.data?.reportData?.report?.events) {
      const casts = castResult.data.reportData.report.events.data;
      defensive = summarizeDefensiveCasts(casts, defIds, fightDurationMs);
      defChecked = true;
    }
  }

  const payload = normalizeCachedInsights(
    buildInsightsPayload(deaths, defensive, { defChecked }),
    specName,
    className
  );
  if (cacheKey) writeCachedInsights(cacheKey, payload);
  return payload;
}

module.exports = {
  fetchFightInsights,
  applyCachedFightInsights,
  attachInsightsToRun,
  insightsClassSpecForRun
};
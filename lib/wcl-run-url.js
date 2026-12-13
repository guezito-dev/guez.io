const https = require('https');
const fs = require('fs');
const path = require('path');
const { getWclAuthHeader } = require('../backend/lib/wcl');
const { resolveWclRealmSlug } = require('./wcl-realm-slug');
const { verifyPlayerInFight } = require('./wcl-actor-resolve');

/** Default / S1 retail M+ zone (kept for backwards-compatible exports). */
const WCL_MYTHIC_PLUS_ZONE_ID = 47;

/**
 * Zones accepted when matching a report to a run, keyed by RIO season slug.
 * S2 includes PTR (56) so pre-launch / early logs still resolve.
 */
const WCL_M_PLUS_ZONES_BY_SEASON = {
  'season-mn-1': [47],
  'season-mn-2': [55, 56]
};

function seasonSlugFromRun(run) {
  const explicit = String(run?.season || '').trim();
  if (explicit) return explicit;
  const url = String(run?.url || run?.profile_url || '');
  const fromUrl = url.match(/season-mn-\d+/);
  if (fromUrl) return fromUrl[0];
  return '';
}

function wclZonesForRun(run) {
  const season = seasonSlugFromRun(run);
  if (season && WCL_M_PLUS_ZONES_BY_SEASON[season]) {
    return WCL_M_PLUS_ZONES_BY_SEASON[season];
  }
  try {
    const { ACTIVE_SEASON_ID, wclZoneIdsForSeason } = require('../config/seasons');
    const fromConfig = wclZoneIdsForSeason(season || ACTIVE_SEASON_ID);
    if (fromConfig.length) return fromConfig;
  } catch {
    /* config optional at load time */
  }
  return [WCL_MYTHIC_PLUS_ZONE_ID];
}

const WCL_START_MATCH_TOLERANCE_MS = 20 * 60 * 1000;
const WCL_END_MATCH_TOLERANCE_MS = 20 * 60 * 1000;
const WCL_KEYSTONE_TIME_TOLERANCE_MS = 90 * 1000;
const WCL_CACHE_MATCH_VERSION = 10;
// v5 (2026-09-30): fight parse = bracketPercent, character ranks = todayPercent (floor).
const WCL_LOG_PANEL_METRIC_VERSION = 5;
const WCL_URL_CACHE_FILE = path.join(__dirname, '../data/wcl_run_url_cache.json');
const WCL_URL_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WCL_NEGATIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const WCL_REPORTS_CACHE_TTL_MS = 30 * 60 * 1000;
const WCL_REQUEST_TIMEOUT_MS = 8000;
const WCL_PLAYER_REQUEST_TIMEOUT_MS = 12000;
const WCL_REPORTS_LIMIT = 40;

const wclUrlCache = new Map();
const wclReportsCache = new Map();
let persistCacheTimer = null;

function loadWclUrlCache() {
  try {
    if (!fs.existsSync(WCL_URL_CACHE_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(WCL_URL_CACHE_FILE, 'utf8'));
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed || {})) {
      if (!entry?.cachedAt || entry.matchVersion !== WCL_CACHE_MATCH_VERSION) continue;
      const ttl = entry.wcl_url ? WCL_URL_CACHE_TTL_MS : WCL_NEGATIVE_CACHE_TTL_MS;
      if (now - entry.cachedAt > ttl) continue;
      wclUrlCache.set(key, entry);
    }
  } catch {
    /* ignore corrupt cache */
  }
}

function persistWclUrlCacheNow() {
  try {
    const dir = path.dirname(WCL_URL_CACHE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {};
    for (const [key, entry] of wclUrlCache.entries()) {
      payload[key] = entry;
    }
    fs.writeFileSync(WCL_URL_CACHE_FILE, JSON.stringify(payload));
  } catch {
    /* ignore write errors */
  }
}

function schedulePersistWclUrlCache() {
  if (persistCacheTimer) return;
  persistCacheTimer = setTimeout(() => {
    persistCacheTimer = null;
    persistWclUrlCacheNow();
  }, 250);
}

loadWclUrlCache();

/** Re-read disk cache and merge any entries missing from memory (e.g. after prod→test sync without restart). */
function reloadWclUrlCache() {
  try {
    if (!fs.existsSync(WCL_URL_CACHE_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(WCL_URL_CACHE_FILE, 'utf8'));
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed || {})) {
      if (!entry?.cachedAt || entry.matchVersion !== WCL_CACHE_MATCH_VERSION) continue;
      const ttl = entry.wcl_url ? WCL_URL_CACHE_TTL_MS : WCL_NEGATIVE_CACHE_TTL_MS;
      if (now - entry.cachedAt > ttl) continue;
      const prev = wclUrlCache.get(key);
      if (!prev || entry.cachedAt > (prev.cachedAt || 0)) {
        wclUrlCache.set(key, entry);
      }
    }
  } catch {
    /* ignore corrupt cache */
  }
}

function cacheKey(player, run) {
  const name = String(player?.name || '').toLowerCase();
  const realm = String(player?.realmSlug || player?.realm || '').toLowerCase();
  const runId = run?.keystone_run_id;
  if (!name || !realm || !runId) return null;
  return `${name}|${realm}|${runId}`;
}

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

function runCompletedAtMs(run) {
  const iso = run?.completed_at || run?.completedAt;
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function runStartAtMs(run) {
  const completedAtMs = runCompletedAtMs(run);
  if (completedAtMs == null) return null;
  const clearMs = Number(run?.clear_time_ms);
  if (!Number.isFinite(clearMs) || clearMs <= 0) return completedAtMs;
  return completedAtMs - clearMs;
}

function buildWclReportFightUrl(reportCode, fightId) {
  if (!reportCode || !fightId) return null;
  return `https://www.warcraftlogs.com/reports/${reportCode}#fight=${fightId}`;
}

function parseWclFightFromUrl(url) {
  const match = String(url || '').match(/reports\/([^#/?]+)(?:[#?]fight=(\d+))?/i);
  if (!match) return null;
  const fightId = Number(match[2]);
  if (!match[1] || !Number.isFinite(fightId)) return null;
  return { code: match[1], fightId };
}

function attachWclFightMeta(run, match) {
  if (!match) {
    run.wcl_report_code = null;
    run.wcl_fight_id = null;
    return;
  }
  run.wcl_report_code = match.code;
  run.wcl_fight_id = match.fightId;
}

function dungeonFightMatch(run, fight) {
  if (!fight?.kill) return false;
  const runDungeon = normalizeDungeonName(runDungeonName(run));
  const fightDungeon = normalizeDungeonName(fight?.name);
  if (!runDungeon || !fightDungeon) return false;
  return runDungeon === fightDungeon;
}

function fightAbsoluteStartMs(report, fight) {
  if (typeof report?.startTime !== 'number' || typeof fight?.startTime !== 'number') return null;
  return report.startTime + fight.startTime;
}

function fightAbsoluteEndMs(report, fight) {
  if (typeof report?.startTime !== 'number' || typeof fight?.endTime !== 'number') return null;
  return report.startTime + fight.endTime;
}

function keystoneLevelMatch(run, fight) {
  const runLevel = Number(run?.mythic_level);
  const fightLevel = Number(fight?.keystoneLevel);
  if (!Number.isFinite(runLevel) || !Number.isFinite(fightLevel)) return true;
  return runLevel === fightLevel;
}

function keystoneTimeDiff(run, fight) {
  const runClear = Number(run?.clear_time_ms);
  const fightClear = Number(fight?.keystoneTime);
  if (!Number.isFinite(runClear) || !Number.isFinite(fightClear) || runClear <= 0 || fightClear <= 0) {
    return null;
  }
  const diff = Math.abs(fightClear - runClear);
  return diff <= WCL_KEYSTONE_TIME_TOLERANCE_MS ? diff : null;
}

function fightTimeScore(run, report, fight) {
  const completedAtMs = runCompletedAtMs(run);
  const startAtMs = runStartAtMs(run);
  const fightStart = fightAbsoluteStartMs(report, fight);
  const fightEnd = fightAbsoluteEndMs(report, fight);
  const keystoneDiff = keystoneTimeDiff(run, fight);
  const endDiff = (completedAtMs != null && fightEnd != null)
    ? Math.abs(fightEnd - completedAtMs)
    : null;
  // Rio completed_at is the key end. Two logs can share a keystone time;
  // the fight whose end matches completed_at is the run.
  if (keystoneDiff != null && endDiff != null && endDiff <= WCL_END_MATCH_TOLERANCE_MS) {
    return { score: endDiff + keystoneDiff, method: 'keystone-end' };
  }

  if (keystoneDiff != null && startAtMs != null && fightStart != null) {
    const startDiff = Math.abs(fightStart - startAtMs);
    if (startDiff <= WCL_START_MATCH_TOLERANCE_MS) {
      return { score: keystoneDiff + 2000000, method: 'keystone-time' };
    }
  }

  if (endDiff != null && endDiff <= WCL_END_MATCH_TOLERANCE_MS) {
    return { score: endDiff + 3000000, method: 'fight-end' };
  }

  if (startAtMs != null && fightStart != null) {
    const startDiff = Math.abs(fightStart - startAtMs);
    if (startDiff <= WCL_START_MATCH_TOLERANCE_MS) {
      return { score: startDiff + 4000000, method: 'fight-start' };
    }
  }

  return null;
}

function matchWclReportToRun(run, reports) {
  let best = null;
  const allowedZones = new Set(wclZonesForRun(run));

  for (const report of reports || []) {
    const zoneId = report?.zone?.id;
    if (zoneId == null || !allowedZones.has(zoneId)) continue;

    for (const fight of report.fights || []) {
      if (!dungeonFightMatch(run, fight)) continue;
      if (!keystoneLevelMatch(run, fight)) continue;

      const timing = fightTimeScore(run, report, fight);
      if (!timing) continue;

      const candidate = {
        code: report.code,
        fightId: fight.id,
        score: timing.score,
        method: timing.method
      };
      if (!best || candidate.score < best.score) {
        best = candidate;
      }
    }
  }

  return best ? { code: best.code, fightId: best.fightId } : null;
}

const { markWclRateLimited, wclResponseRateLimited } = require('./wcl-rate-limit');
const { recordWclGraphqlCall } = require('./wcl-api-usage');

// Failure reasons only (never the token, the query variables or a response body).
// Per-reason counters since process start; one log line per reason per minute at most.
const WCL_FAILURE_LOG_INTERVAL_MS = 60 * 1000;
const wclGraphqlFailureCounts = Object.create(null);
const wclGraphqlFailureLoggedAt = Object.create(null);

function noteWclGraphqlFailure(reason) {
  const key = Object.keys(wclGraphqlFailureCounts).length < 40 || reason in wclGraphqlFailureCounts
    ? reason
    : 'other';
  wclGraphqlFailureCounts[key] = (wclGraphqlFailureCounts[key] || 0) + 1;
  const now = Date.now();
  if (now - (wclGraphqlFailureLoggedAt[key] || 0) < WCL_FAILURE_LOG_INTERVAL_MS) return;
  wclGraphqlFailureLoggedAt[key] = now;
  console.warn(`[wcl-graphql] request failed reason=${key} count=${wclGraphqlFailureCounts[key]}`);
}

function getWclGraphqlFailureCounts() {
  return { ...wclGraphqlFailureCounts };
}

async function wclGraphqlInner(query, variables = {}, {
  timeoutMs = WCL_REQUEST_TIMEOUT_MS,
  refreshToken = false
} = {}) {
  let auth;
  try {
    auth = await getWclAuthHeader(refreshToken);
  } catch {
    noteWclGraphqlFailure('token_error');
    return null;
  }

  recordWclGraphqlCall(query);
  const body = JSON.stringify({ query, variables });
  return new Promise((resolve) => {
    let settled = false;
    function fail(reason) {
      if (settled) return;
      settled = true;
      noteWclGraphqlFailure(reason);
      resolve(null);
    }
    const req = https.request({
      hostname: 'www.warcraftlogs.com',
      path: '/api/v2/client',
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (settled) return; // already resolved by the timeout
        const status = Number(res.statusCode) || 0;
        if (status === 429) markWclRateLimited();
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          fail(status >= 400 ? `http_${status}` : 'non_json');
          return;
        }
        if (wclResponseRateLimited(parsed)) markWclRateLimited();
        // JSON answers are passed through unchanged (callers already handle them).
        if (status >= 400) noteWclGraphqlFailure(`http_${status}`);
        else if (parsed?.errors?.length) noteWclGraphqlFailure('graphql_errors');
        settled = true;
        resolve(parsed);
      });
    });
    req.setTimeout(timeoutMs, () => {
      fail('timeout');
      req.destroy();
    });
    req.on('error', (err) => fail(err?.code ? `req_${err.code}` : 'req_error'));
    req.write(body);
    req.end();
  });
}

const { isWclGlobalQueueActive, enqueueWclTask } = require('./wcl-global-queue');

async function wclGraphql(query, variables = {}, opts = {}) {
  if (isWclGlobalQueueActive()) {
    return enqueueWclTask(() => wclGraphqlInner(query, variables, opts));
  }
  return wclGraphqlInner(query, variables, opts);
}

function parseWclReportsResult(result) {
  if (!result) return { status: 'error', reports: [] };
  if (result.errors?.length) return { status: 'error', reports: [] };
  const character = result?.data?.characterData?.character;
  if (!character) return { status: 'missing', reports: [] };
  return {
    status: 'ok',
    reports: character.recentReports?.data || []
  };
}

function wclReportsCacheKey(name, realmSlug, limit) {
  return `${String(name || '').toLowerCase()}|${String(realmSlug || '').toLowerCase()}|${limit}`;
}

const WCL_RECENT_REPORTS_QUERY = `query ($name: String!, $slug: String!, $limit: Int!) {
  characterData {
    character(name: $name, serverSlug: $slug, serverRegion: "EU") {
      recentReports(limit: $limit) {
        data {
          code
          startTime
          endTime
          zone { id name }
          fights { id name kill difficulty startTime endTime keystoneLevel keystoneTime }
        }
      }
    }
  }
}`;

async function requestWclRecentReports(name, slug, limit, { timeoutMs = WCL_REQUEST_TIMEOUT_MS } = {}) {
  const variables = { name, slug, limit };
  let parsed = parseWclReportsResult(await wclGraphql(WCL_RECENT_REPORTS_QUERY, variables, { timeoutMs }));
  if (parsed.status !== 'error') return parsed;

  await new Promise((resolve) => setTimeout(resolve, 400));
  parsed = parseWclReportsResult(await wclGraphql(WCL_RECENT_REPORTS_QUERY, variables, {
    timeoutMs,
    refreshToken: true
  }));
  return parsed;
}

async function fetchWclRecentReports(name, realmSlug, limit = WCL_REPORTS_LIMIT, {
  forceRefresh = false,
  timeoutMs = WCL_REQUEST_TIMEOUT_MS
} = {}) {
  const slug = resolveWclRealmSlug(realmSlug);
  if (!name || !slug) return [];

  const cacheKey = wclReportsCacheKey(name, slug, limit);
  if (!forceRefresh) {
    const cached = wclReportsCache.get(cacheKey);
    if (cached?.ok && Date.now() - cached.cachedAt < WCL_REPORTS_CACHE_TTL_MS) {
      return cached.reports;
    }
  }

  const parsed = await requestWclRecentReports(name, slug, limit, { timeoutMs });
  if (parsed.status === 'ok' || parsed.status === 'missing') {
    wclReportsCache.set(cacheKey, { reports: parsed.reports, cachedAt: Date.now(), ok: true });
  }
  return parsed.reports;
}

function cacheEntryTtl(entry) {
  return entry?.wcl_url ? WCL_URL_CACHE_TTL_MS : WCL_NEGATIVE_CACHE_TTL_MS;
}

function fightKeyFromRun(url, reportCode, fightId) {
  if (reportCode && fightId) return `${reportCode}|${fightId}`;
  const fight = parseWclFightFromUrl(url);
  if (!fight?.code || !Number.isFinite(fight.fightId)) return null;
  return `${fight.code}|${fight.fightId}`;
}

function applyCachedLogPanelMetrics(player, runs, { preferDps = false } = {}) {
  const now = Date.now();
  for (const run of runs) {
    const key = cacheKey(player, run);
    if (!key) continue;
    const cached = wclUrlCache.get(key);
    if (!cached?.cachedAt || now - cached.cachedAt >= cacheEntryTtl(cached)) continue;
    if (!cached.wcl_metric_label) continue;
    if (preferDps && /\sHPS$/i.test(String(cached.wcl_metric_label).trim())) continue;
    const cachedFight = fightKeyFromRun(cached.wcl_url, cached.wcl_report_code, cached.wcl_fight_id);
    const runFight = fightKeyFromRun(run.wcl_url, run.wcl_report_code, run.wcl_fight_id);
    if (cachedFight && runFight && cachedFight !== runFight) continue;
    if (cached.wcl_url && !run.wcl_url) {
      run.wcl_url = cached.wcl_url;
      run.wcl_report_code = cached.wcl_report_code || parseWclFightFromUrl(cached.wcl_url)?.code || null;
      run.wcl_fight_id = cached.wcl_fight_id || parseWclFightFromUrl(cached.wcl_url)?.fightId || null;
    }
    run.wcl_metric_label = cached.wcl_metric_label;
    if (cached.wcl_metric_color) run.wcl_metric_color = cached.wcl_metric_color;
    if (cached.wcl_metric_rank_percent != null) {
      run.wcl_metric_rank_percent = cached.wcl_metric_rank_percent;
    }
    if (cached.wcl_metric_rank_percent_metric) {
      run.wcl_metric_rank_percent_metric = cached.wcl_metric_rank_percent_metric;
    }
    // Older cache rows still paint. Opening the player refreshes them to the
    // current parse of that fight (WCL report page figure) instead of leaving DPS white.
    if (cached.logPanelMetricVersion !== WCL_LOG_PANEL_METRIC_VERSION
      && (run.wcl_metric_color || run.wcl_metric_rank_percent != null)) {
      run.wcl_metric_parse_stale = true;
    }
    if (cached.logPanelMetricVersion === WCL_LOG_PANEL_METRIC_VERSION) {
      if (cached.wcl_log_spec) run.wcl_log_spec = cached.wcl_log_spec;
      if (cached.wcl_log_class) run.wcl_log_class = cached.wcl_log_class;
    }
  }
}

function applyCachedWclUrls(player, runs, { skipNegativeCache = false, preferDps = false } = {}) {
  const now = Date.now();
  for (const run of runs) {
    const key = cacheKey(player, run);
    if (!key) continue;
    const cached = wclUrlCache.get(key);
    if (!cached?.cachedAt || now - cached.cachedAt >= cacheEntryTtl(cached)) continue;
    if (cached.wcl_url) {
      run.wcl_url = cached.wcl_url;
      run.wcl_report_code = cached.wcl_report_code || parseWclFightFromUrl(cached.wcl_url)?.code || null;
      run.wcl_fight_id = cached.wcl_fight_id || parseWclFightFromUrl(cached.wcl_url)?.fightId || null;
    } else if (!skipNegativeCache) {
      run.wcl_url = null;
      run.wcl_report_code = null;
      run.wcl_fight_id = null;
    }
  }
  applyCachedLogPanelMetrics(player, runs, { preferDps });
}

function cacheWclUrls(player, runs, { cacheMisses = true } = {}) {
  let changed = false;
  for (const run of runs) {
    const key = cacheKey(player, run);
    if (!key) continue;
    const nextUrl = run.wcl_url || null;
    if (!nextUrl && !cacheMisses) continue;
    const prev = wclUrlCache.get(key);
    if (prev?.wcl_url === nextUrl && prev?.cachedAt
      && Date.now() - prev.cachedAt < cacheEntryTtl(prev)) continue;
    wclUrlCache.set(key, {
      wcl_url: nextUrl,
      wcl_report_code: run.wcl_report_code || parseWclFightFromUrl(nextUrl)?.code || null,
      wcl_fight_id: run.wcl_fight_id || parseWclFightFromUrl(nextUrl)?.fightId || null,
      cachedAt: Date.now(),
      matchVersion: WCL_CACHE_MATCH_VERSION
    });
    changed = true;
  }
  if (changed) schedulePersistWclUrlCache();
}

function cacheLogPanelRunMetrics(player, runs) {
  let changed = false;
  for (const run of runs) {
    const key = cacheKey(player, run);
    if (!key || !run?.wcl_metric_label) continue;
    const prev = wclUrlCache.get(key) || {};
    const next = {
      wcl_url: run.wcl_url ?? prev.wcl_url ?? null,
      wcl_report_code: run.wcl_report_code ?? prev.wcl_report_code ?? null,
      wcl_fight_id: run.wcl_fight_id ?? prev.wcl_fight_id ?? null,
      wcl_metric_label: run.wcl_metric_label || prev.wcl_metric_label,
      wcl_metric_color: run.wcl_metric_color ?? prev.wcl_metric_color ?? null,
      wcl_metric_rank_percent: run.wcl_metric_rank_percent ?? prev.wcl_metric_rank_percent ?? null,
      wcl_metric_rank_percent_metric: run.wcl_metric_rank_percent_metric || prev.wcl_metric_rank_percent_metric || 'key',
      wcl_log_spec: run.wcl_log_spec || prev.wcl_log_spec || null,
      wcl_log_class: run.wcl_log_class || prev.wcl_log_class || null,
      // A carried-over percent is not a fresh parse. Keep the old version so
      // the next player-page open retries instead of freezing a stale figure.
      logPanelMetricVersion: (run.wcl_metric_rank_percent != null
        && run.wcl_metric_color
        && !run.wcl_metric_parse_stale)
        ? WCL_LOG_PANEL_METRIC_VERSION
        : (prev.logPanelMetricVersion ?? null),
      cachedAt: Date.now(),
      matchVersion: WCL_CACHE_MATCH_VERSION
    };
    if (prev.wcl_url === next.wcl_url
      && prev.wcl_metric_label === next.wcl_metric_label
      && prev.wcl_metric_color === next.wcl_metric_color
      && prev.wcl_metric_rank_percent === next.wcl_metric_rank_percent
      && prev.logPanelMetricVersion === next.logPanelMetricVersion
      && prev.cachedAt
      && Date.now() - prev.cachedAt < cacheEntryTtl(prev)) {
      continue;
    }
    wclUrlCache.set(key, next);
    changed = true;
  }
  if (changed) schedulePersistWclUrlCache();
}

function reopenRetryableNullWclUrls(runs, { skipNegativeCache = false } = {}) {
  if (skipNegativeCache) return;
  for (const run of runs || []) {
    if (run?.wcl_url === null) {
      run.wcl_url = undefined;
      run.wcl_report_code = undefined;
      run.wcl_fight_id = undefined;
    }
  }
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

async function enrichRunsWithWclUrls(player, runs, {
  persistCache = true,
  skipNegativeCache = false,
  /** Ignore positive/negative URL cache and re-query WCL (Discord wait path). */
  skipUrlCache = false,
  cacheMisses = true,
  skipRankingsFallback = false,
  wclReports = null,
  wclTimeoutMs = WCL_REQUEST_TIMEOUT_MS,
  specName = '',
  className = '',
  preferDps = false
} = {}) {
  if (!runs?.length) return runs;

  if (!skipUrlCache) {
    applyCachedWclUrls(player, runs, { skipNegativeCache });
    reopenRetryableNullWclUrls(runs, { skipNegativeCache });
  }
  const pending = runs.filter((run) => run.wcl_url === undefined);
  if (!pending.length) return runs;

  let reports = [];
  let fetchOk = false;
  if (wclReports != null) {
    reports = Array.isArray(wclReports) ? wclReports : [];
    fetchOk = reports.length > 0;
  } else {
    const slug = resolveWclRealmSlug(player?.realmSlug || player?.realm);
    const parsed = await requestWclRecentReports(
      player?.name,
      slug,
      WCL_REPORTS_LIMIT,
      { timeoutMs: wclTimeoutMs }
    );
    fetchOk = parsed.status === 'ok' || parsed.status === 'missing';
    reports = parsed.reports || [];
    if (fetchOk) {
      const cacheKey = wclReportsCacheKey(player?.name, slug, WCL_REPORTS_LIMIT);
      wclReportsCache.set(cacheKey, { reports, cachedAt: Date.now(), ok: true });
    }
  }

  if (fetchOk) {
    const realmSlug = resolveWclRealmSlug(player?.realmSlug || player?.realm);
    const resolvedClassName = className || player?.className || '';
    const matched = pending
      .map((run) => ({ run, match: matchWclReportToRun(run, reports) }))
      .filter((entry) => entry.match);
    await mapWithConcurrency(matched, 3, async ({ run, match }) => {
      const inFight = await verifyPlayerInFight({
        reportCode: match.code,
        fightId: match.fightId,
        playerName: player?.name,
        realmSlug,
        className: resolvedClassName,
        specName,
        timeoutMs: wclTimeoutMs
      });
      if (!inFight) return;
      run.wcl_url = buildWclReportFightUrl(match.code, match.fightId);
      attachWclFightMeta(run, match);
    });
  }

  const needsRankingsFallback = pending.filter((run) => run.wcl_url === undefined);
  if (!skipRankingsFallback && needsRankingsFallback.length && specName) {
    const { resolveRunWclUrlFromEncounterRankings } = require('./wcl-encounter-rankings');
    await mapWithConcurrency(needsRankingsFallback, 2, async (run) => {
      if (run.wcl_url) return;
      await resolveRunWclUrlFromEncounterRankings(player, run, specName, wclTimeoutMs, { preferDps });
    });
  }

  for (const run of pending) {
    if (run.wcl_url === undefined && fetchOk) run.wcl_url = null;
  }

  if (fetchOk || needsRankingsFallback.length) {
    if (persistCache) {
      cacheWclUrls(player, pending.filter((run) => run.wcl_url !== undefined), { cacheMisses });
    }
  }

  return runs;
}

const { renderWclRunLink } = require('./run-external-links');

module.exports = {
  WCL_MYTHIC_PLUS_ZONE_ID,
  WCL_M_PLUS_ZONES_BY_SEASON,
  seasonSlugFromRun,
  wclZonesForRun,
  buildWclReportFightUrl,
  parseWclFightFromUrl,
  matchWclReportToRun,
  fetchWclRecentReports,
  applyCachedWclUrls,
  reloadWclUrlCache,
  applyCachedLogPanelMetrics,
  cacheLogPanelRunMetrics,
  cacheWclUrls,
  enrichRunsWithWclUrls,
  renderWclRunLink,
  wclGraphql,
  getWclGraphqlFailureCounts,
  isWclRateLimited: require('./wcl-rate-limit').isWclRateLimited
};
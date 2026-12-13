const fs = require('fs');
const path = require('path');
const { wclGraphql, parseWclFightFromUrl } = require('./wcl-run-url');
const {
  ACTOR_RESOLVE_VERSION,
  parseWclTableEntries,
  resolveActorIdFromFightTable
} = require('./wcl-actor-resolve');

const WCL_METRICS_CACHE_FILE = path.join(__dirname, '../data/wcl_fight_metrics_cache.json');
const WCL_METRICS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WCL_METRICS_NEGATIVE_TTL_MS = 6 * 60 * 60 * 1000;
// Transient failures (timeout, network, HTTP 429/5xx, GraphQL errors, empty payload):
// short TTL so one blip never hides a DPS for 6 h. At most 3 attempts per ~6 h:
// first try, one immediate retry (same request), then one more try >= 10 min later.
const WCL_METRICS_TRANSIENT_TTL_MS = 10 * 60 * 1000;
const WCL_METRICS_TRANSIENT_MAX_ATTEMPTS = 3;
const WCL_METRICS_TIMEOUT_MS = 12000;
// WCL character bracket pages use total / fight duration, not total / activeTime.
const WCL_METRICS_RATE_MODE = 'duration';

const HEALER_SPECS = new Set([
  'Restoration',
  'Mistweaver',
  'Preservation',
  'Holy',
  'Discipline'
]);

const metricsCache = new Map();
let persistMetricsTimer = null;
let lastPersistWarnAt = 0;

// How long an entry is served. A transient null is served 10 min while it still has
// attempts left; after WCL_METRICS_TRANSIENT_MAX_ATTEMPTS failures it is served 6 h
// like any null (a private/deleted report must not be re-queried every 10 min).
function metricEntryTtl(entry) {
  if (entry.value != null) return WCL_METRICS_CACHE_TTL_MS;
  if (entry.transient && Number(entry.attempts || 1) < WCL_METRICS_TRANSIENT_MAX_ATTEMPTS) {
    return WCL_METRICS_TRANSIENT_TTL_MS;
  }
  return WCL_METRICS_NEGATIVE_TTL_MS;
}

// How long an entry is kept (load, merge, prune): nulls 6 h, so the attempt count of a
// transient null survives its 10 min serving window.
function metricEntryLive(entry, now) {
  if (!entry?.cachedAt) return false;
  if (entry.value != null && !Number.isFinite(entry.value)) return false;
  const keep = entry.value != null ? WCL_METRICS_CACHE_TTL_MS : WCL_METRICS_NEGATIVE_TTL_MS;
  return now - entry.cachedAt <= keep;
}

// Positive beats null (a fight's DPS never changes); otherwise the newer entry wins.
function pickMetricEntry(a, b) {
  if (!a) return b;
  if (!b) return a;
  if ((a.value != null) !== (b.value != null)) return a.value != null ? a : b;
  return Number(b.cachedAt) > Number(a.cachedAt) ? b : a;
}

function readMetricsCacheFile() {
  if (!fs.existsSync(WCL_METRICS_CACHE_FILE)) return {};
  return JSON.parse(fs.readFileSync(WCL_METRICS_CACHE_FILE, 'utf8')) || {};
}

function loadMetricsCache() {
  try {
    const parsed = readMetricsCacheFile();
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed)) {
      if (!metricEntryLive(entry, now)) continue;
      metricsCache.set(key, entry);
    }
  } catch {
    /* ignore corrupt cache */
  }
}

// Service and prewarm cron share this file: merge what the other process wrote,
// then write a temp file in the same data/ dir and rename it (never a half-written file).
function persistMetricsCacheNow() {
  const tmp = `${WCL_METRICS_CACHE_FILE}.${process.pid}.tmp`;
  try {
    const dir = path.dirname(WCL_METRICS_CACHE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const now = Date.now();
    let onDisk = {};
    try {
      onDisk = JSON.parse(fs.readFileSync(WCL_METRICS_CACHE_FILE, 'utf8')) || {};
    } catch (err) {
      // Corrupt/partial or missing file: rewritten from memory below. Any other read error
      // (EACCES, EIO...): abort this save so the other process's entries are not lost.
      if (!(err instanceof SyntaxError) && err?.code !== 'ENOENT') throw err;
      onDisk = {};
    }
    for (const [key, entry] of Object.entries(onDisk)) {
      if (!metricEntryLive(entry, now)) continue;
      metricsCache.set(key, pickMetricEntry(metricsCache.get(key), entry));
    }
    const payload = {};
    for (const [key, entry] of metricsCache.entries()) {
      if (!metricEntryLive(entry, now)) {
        metricsCache.delete(key);
        continue;
      }
      payload[key] = entry;
    }
    fs.writeFileSync(tmp, JSON.stringify(payload));
    // Service (guezio, UMask 0007) and crons (admin) both rename over this file: force the
    // 664 of today's file so the other user can still read it even without data/ default ACLs.
    fs.chmodSync(tmp, 0o664);
    fs.renameSync(tmp, WCL_METRICS_CACHE_FILE);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* tmp may not exist */ }
    if (Date.now() - lastPersistWarnAt > 10 * 60 * 1000) {
      lastPersistWarnAt = Date.now();
      console.warn('[wcl-metrics] cache save failed:', err?.code || 'error');
    }
  }
}

function schedulePersistMetricsCache() {
  if (persistMetricsTimer) return;
  persistMetricsTimer = setTimeout(() => {
    persistMetricsTimer = null;
    persistMetricsCacheNow();
  }, 250);
}

loadMetricsCache();

function normalizePlayerName(name) {
  return String(name || '').toLowerCase().trim();
}

function metricConfigForSpec(specName, opts = {}) {
  if (opts?.preferDps) {
    return { dataType: 'DamageDone', suffix: 'DPS' };
  }
  if (HEALER_SPECS.has(String(specName || '').trim())) {
    return { dataType: 'Healing', suffix: 'HPS' };
  }
  return { dataType: 'DamageDone', suffix: 'DPS' };
}

function formatWclMetric(value, suffix) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1000) return `${Math.round(n)} ${suffix}`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}K ${suffix}`;
  return `${(n / 1_000_000).toFixed(1)}M ${suffix}`;
}

function metricsCacheKey(reportCode, fightId, playerName, dataType) {
  if (!reportCode || !fightId || !playerName || !dataType) return null;
  return `${reportCode}|${fightId}|${normalizePlayerName(playerName)}|${dataType}|${WCL_METRICS_RATE_MODE}|actorv${ACTOR_RESOLVE_VERSION}`;
}

function readCachedMetricEntry(key) {
  const cached = metricsCache.get(key);
  if (!cached?.cachedAt) return undefined;
  if (Date.now() - cached.cachedAt >= metricEntryTtl(cached)) return undefined;
  return cached;
}

function readCachedMetric(key) {
  const cached = readCachedMetricEntry(key);
  return cached === undefined ? undefined : cached.value;
}

function writeCachedMetric(key, value, flags = null) {
  metricsCache.set(key, { value: value ?? null, cachedAt: Date.now(), ...(value == null && flags ? flags : {}) });
  schedulePersistMetricsCache();
}

function fightDurationMs(fights, fightId) {
  const fight = (fights || []).find((entry) => entry?.id === Number(fightId));
  if (!fight || typeof fight.startTime !== 'number' || typeof fight.endTime !== 'number') {
    return null;
  }
  const durationMs = fight.endTime - fight.startTime;
  return durationMs > 0 ? durationMs : null;
}

async function fetchWclFightRate(reportCode, fightId, playerName, dataType, {
  timeoutMs = WCL_METRICS_TIMEOUT_MS,
  realmSlug = '',
  className = '',
  specName = '',
  rankingAmount = null
} = {}) {
  const query = `query ($code: String!, $fight: Int!, $dataType: TableDataType!) {
    reportData {
      report(code: $code) {
        fights { id startTime endTime }
        table(fightIDs: [$fight], dataType: $dataType, viewBy: Default)
      }
    }
  }`;
  const result = await wclGraphql(query, {
    code: reportCode,
    fight: Number(fightId),
    dataType
  }, { timeoutMs });
  // Transient: no answer, GraphQL errors or no report payload. Only "player/fight absent
  // from a valid report" is final (negative-cached 6 h as before).
  if (!result || result?.errors?.length) return { rate: null, final: false };

  const report = result?.data?.reportData?.report;
  if (!report || !Array.isArray(report.fights)) return { rate: null, final: false };
  const entries = parseWclTableEntries(report?.table);
  const durationMs = fightDurationMs(report?.fights, fightId);
  const target = normalizePlayerName(playerName);
  let row = entries.find((entry) => normalizePlayerName(entry?.name) === target);
  if (!row) {
    const actorId = resolveActorIdFromFightTable(entries, {
      playerName,
      realmSlug,
      className,
      specName,
      rankingAmount,
      fightDurationMs: durationMs
    });
    if (actorId != null) {
      row = entries.find((entry) => Number(entry?.id) === Number(actorId));
    }
  }
  if (!row?.total || !durationMs) return { rate: null, final: true };
  return { rate: Math.round(row.total / (durationMs / 1000)), final: true };
}

// Same formula as fetchWclFightRate (total / fight duration). The insights query already
// loads this DamageDone table: fill the DPS cache from it for 0 extra WCL points.
function recordFightMetricFromTable(reportCode, fightId, playerName, dataType, total, durationMs) {
  const key = metricsCacheKey(reportCode, fightId, playerName, dataType);
  if (!key || !(Number(total) > 0) || !(Number(durationMs) > 0)) return null;
  const rate = Math.round(Number(total) / (Number(durationMs) / 1000));
  if (readCachedMetric(key) == null) writeCachedMetric(key, rate);
  return rate;
}

async function resolveWclFightMetric({
  reportCode,
  fightId,
  playerName,
  specName,
  className = '',
  realmSlug = '',
  rankingAmount = null,
  wclUrl,
  timeoutMs = WCL_METRICS_TIMEOUT_MS,
  preferDps = false,
  retryTransient = false
}) {
  const fight = (reportCode && fightId)
    ? { code: reportCode, fightId: Number(fightId) }
    : parseWclFightFromUrl(wclUrl);
  if (!fight?.code || !fight?.fightId || !playerName) return null;

  const { dataType, suffix } = metricConfigForSpec(specName, { preferDps });
  const cacheKey = metricsCacheKey(fight.code, fight.fightId, playerName, dataType);
  const cached = cacheKey ? readCachedMetricEntry(cacheKey) : undefined;
  if (cached !== undefined) {
    if (cached.value != null) {
      return { rate: cached.value, label: formatWclMetric(cached.value, suffix), suffix };
    }
    // retryTransient: one immediate retry after a first transient failure, or of a legacy
    // null (pre-fix entries could be a cached timeout). Later tries only once the 10 min
    // serving window is over. Final nulls are never retried.
    const retryable = retryTransient && !cached.final
      && (!cached.transient || Number(cached.attempts || 1) < 2);
    if (!retryable) return null;
  }

  const { rate, final } = await fetchWclFightRate(fight.code, fight.fightId, playerName, dataType, {
    timeoutMs,
    realmSlug,
    className,
    specName,
    rankingAmount
  });
  if (cacheKey) {
    const prev = metricsCache.get(cacheKey);
    // A positive written meanwhile (P2 side-fill, other request) is never replaced by a null.
    if (rate == null && prev?.value != null && metricEntryLive(prev, Date.now())) {
      return { rate: prev.value, label: formatWclMetric(prev.value, suffix), suffix };
    }
    // Count attempts across serving windows (kept 6 h); a legacy null retried once = last try.
    const prevTransient = prev?.transient && prev.value == null && metricEntryLive(prev, Date.now());
    const attempts = prevTransient ? Number(prev.attempts || 1) + 1
      : (cached ? WCL_METRICS_TRANSIENT_MAX_ATTEMPTS : 1);
    writeCachedMetric(cacheKey, rate, final ? { final: true } : { transient: true, attempts });
  }
  if (rate == null) return null;
  return { rate, label: formatWclMetric(rate, suffix), suffix };
}

function appendWclMetricEntry(metrics, colors, runId, run) {
  const id = String(runId);
  if (run.wcl_metric_label) {
    metrics[id] = run.wcl_metric_label;
    if (run.wcl_metric_color) colors[id] = run.wcl_metric_color;
    return 'ready';
  }
  if (!run.wcl_url && run.wcl_url !== null) return 'pending';
  if (!run.wcl_url) {
    metrics[id] = null;
    return 'ready';
  }
  return 'pending';
}

function buildWclMetricsResponse(runs) {
  const metrics = {};
  const colors = {};
  let pending = false;
  for (const run of runs) {
    const runId = run?.keystone_run_id;
    if (runId == null) continue;
    const state = appendWclMetricEntry(metrics, colors, runId, run);
    if (state === 'pending') pending = true;
  }
  return { metrics, colors, pending };
}

async function enrichRunsWithWclMetrics(player, runs, specName) {
  const metrics = {};
  const colors = {};
  let pending = false;

  for (const run of runs) {
    const runId = run?.keystone_run_id;
    if (runId == null) continue;

    if (run.wcl_metric_label) {
      appendWclMetricEntry(metrics, colors, runId, run);
      continue;
    }

    if (!run.wcl_url && run.wcl_url !== null) {
      pending = true;
      continue;
    }
    if (!run.wcl_url) {
      metrics[String(runId)] = null;
      continue;
    }

    const hit = await resolveWclFightMetric({
      reportCode: run.wcl_report_code,
      fightId: run.wcl_fight_id,
      playerName: player?.name,
      specName,
      className: player?.className || '',
      realmSlug: player?.realmSlug || player?.realm || '',
      rankingAmount: run?.wcl_rank_amount ?? null,
      wclUrl: run.wcl_url
    });
    metrics[String(runId)] = hit?.label || null;
    if (run.wcl_metric_color) colors[String(runId)] = run.wcl_metric_color;
  }

  return { metrics, colors, pending };
}

function applyCachedWclMetrics(player, runs, specName, opts = {}) {
  const { dataType, suffix } = metricConfigForSpec(specName, opts);
  for (const run of runs) {
    if (!run?.wcl_url) continue;
    const fight = (run.wcl_report_code && run.wcl_fight_id)
      ? { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) }
      : parseWclFightFromUrl(run.wcl_url);
    if (!fight?.code || !fight?.fightId || !player?.name) continue;
    const cacheKey = metricsCacheKey(fight.code, fight.fightId, player.name, dataType);
    if (!cacheKey) continue;
    const cached = readCachedMetric(cacheKey);
    if (cached === undefined || run.wcl_metric_label) continue;
    if (cached == null && opts.positiveOnly) continue;
    run.wcl_metric_label = cached == null ? null : formatWclMetric(cached, suffix);
  }
}

module.exports = {
  metricConfigForSpec,
  formatWclMetric,
  resolveWclFightMetric,
  enrichRunsWithWclMetrics,
  buildWclMetricsResponse,
  applyCachedWclMetrics,
  recordFightMetricFromTable,
  HEALER_SPECS
};
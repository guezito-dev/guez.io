const { AsyncLocalStorage } = require('async_hooks');
const fs = require('fs');
const path = require('path');

const usageStorage = new AsyncLocalStorage();
const USAGE_FILE = path.join(__dirname, '../data/wcl_api_usage_by_user.json');
const HOUR_MS = 60 * 60 * 1000;

const SOURCE_LABELS = {
  'cron:recent-keys': 'Cron recent-keys (/cles + watchlists)',
  'watchlist:live-refresh': 'Watchlist add (live refresh)',
  'player:log-panel': 'Player page API (logged in)',
  'player:ssr': 'Player page SSR (guezio preview)',
  'admin:dashboard': 'Admin dashboard',
  'bench:wcl': 'WCL benchmark tool',
  'system:quota-check': 'Quota check (unspecified caller)',
  'system:unattributed': 'Unattributed (no source context)',
  'veille:player': 'guez.dev, fiche joueur',
  'veille:quota': 'guez.dev, jauge API'
};

const KIND_LABELS = {
  rateLimit: 'Quota checks (~1 pt)',
  encounterRankings: 'Encounter rankings (~100 pts)',
  reportData: 'Report data (~40 pts)',
  fightData: 'Fight events / table (~30 pts)',
  recentReports: 'Recent reports (~20 pts)',
  character: 'Character data (~15 pts)',
  other: 'Other (~10 pts)'
};

let usageState = {
  hourKey: null,
  hourStartedAt: 0,
  totals: emptyAggregateRow(),
  users: {},
  sources: {},
  lifetime: {
    totals: emptyAggregateRow(),
    users: {},
    sources: {}
  }
};

function emptyAggregateRow() {
  return { points: 0, calls: 0, byKind: {} };
}

function emptyUserRow(userId, username) {
  return {
    userId: Number(userId),
    username: String(username || ''),
    points: 0,
    calls: 0,
    byKind: {}
  };
}

function emptySourceRow(sourceKey) {
  return {
    sourceKey: String(sourceKey || ''),
    label: sourceLabelFor(sourceKey),
    points: 0,
    calls: 0,
    byKind: {}
  };
}

function sourceLabelFor(sourceKey) {
  return SOURCE_LABELS[sourceKey] || String(sourceKey || 'Unknown source');
}

function hourKeyForDate(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(date.getUTCHours()).padStart(2, '0');
  return `${y}${m}${d}${h}`;
}

function bumpAggregateRow(row, points, kind) {
  row.points += points;
  row.calls += 1;
  row.byKind[kind] = (row.byKind[kind] || 0) + 1;
}

function cloneAggregateRow(row) {
  return {
    points: Number(row?.points) || 0,
    calls: Number(row?.calls) || 0,
    byKind: { ...(row?.byKind || {}) }
  };
}

function mergeAggregateRow(into, from) {
  if (!from) return into;
  into.points = Math.max(Number(into.points) || 0, Number(from.points) || 0);
  into.calls = Math.max(Number(into.calls) || 0, Number(from.calls) || 0);
  const kinds = new Set([
    ...Object.keys(into.byKind || {}),
    ...Object.keys(from.byKind || {})
  ]);
  for (const kind of kinds) {
    into.byKind[kind] = Math.max(
      Number(into.byKind?.[kind]) || 0,
      Number(from.byKind?.[kind]) || 0
    );
  }
  return into;
}

function mergeUserMaps(into, from) {
  for (const [id, row] of Object.entries(from || {})) {
    if (!into[id]) {
      into[id] = {
        userId: row.userId,
        username: row.username || '',
        ...cloneAggregateRow(row)
      };
      continue;
    }
    mergeAggregateRow(into[id], row);
    if (row.username) into[id].username = row.username;
  }
  return into;
}

function mergeSourceMaps(into, from) {
  for (const [key, row] of Object.entries(from || {})) {
    if (!into[key]) {
      into[key] = {
        sourceKey: row.sourceKey || key,
        label: row.label || sourceLabelFor(key),
        ...cloneAggregateRow(row)
      };
      continue;
    }
    mergeAggregateRow(into[key], row);
    if (row.label) into[key].label = row.label;
  }
  return into;
}

/**
 * Multi-process safe-ish merge: cron scripts and guez-auth both write this file.
 * Taking max per bucket avoids wiping higher counters written by another process.
 */
function mergeUsageSnapshots(base, incoming) {
  if (!incoming || typeof incoming !== 'object') return base;

  const baseHour = base.hourKey;
  const incHour = incoming.hourKey;
  const out = {
    hourKey: baseHour,
    hourStartedAt: base.hourStartedAt || 0,
    totals: cloneAggregateRow(base.totals),
    users: { ...base.users },
    sources: { ...base.sources },
    lifetime: {
      totals: cloneAggregateRow(base.lifetime?.totals),
      users: { ...(base.lifetime?.users || {}) },
      sources: { ...(base.lifetime?.sources || {}) }
    }
  };

  // Lifetime always merges (monotonic counters)
  mergeAggregateRow(out.lifetime.totals, incoming.lifetime?.totals || incoming.totals);
  mergeUserMaps(out.lifetime.users, incoming.lifetime?.users || {});
  mergeSourceMaps(out.lifetime.sources, incoming.lifetime?.sources || {});

  if (incHour && (!baseHour || incHour > baseHour)) {
    // Disk has a newer hour window: prefer it for current-hour buckets.
    out.hourKey = incHour;
    out.hourStartedAt = Number(incoming.hourStartedAt) || Date.now();
    out.totals = cloneAggregateRow(incoming.totals);
    out.users = { ...(incoming.users || {}) };
    out.sources = { ...(incoming.sources || {}) };
    return out;
  }

  if (incHour && baseHour && incHour === baseHour) {
    mergeAggregateRow(out.totals, incoming.totals);
    mergeUserMaps(out.users, incoming.users || {});
    mergeSourceMaps(out.sources, incoming.sources || {});
    out.hourStartedAt = Math.min(
      Number(out.hourStartedAt) || Date.now(),
      Number(incoming.hourStartedAt) || Date.now()
    );
  }

  return out;
}

function readUsageFileSnapshot() {
  try {
    if (!fs.existsSync(USAGE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const lifetime = parsed.lifetime && typeof parsed.lifetime === 'object'
      ? parsed.lifetime
      : {};
    return {
      hourKey: parsed.hourKey || null,
      hourStartedAt: Number(parsed.hourStartedAt) || 0,
      totals: parsed.totals || emptyAggregateRow(),
      users: parsed.users || {},
      sources: parsed.sources || {},
      lifetime: {
        totals: lifetime.totals || emptyAggregateRow(),
        users: lifetime.users || {},
        sources: lifetime.sources || {}
      }
    };
  } catch {
    return null;
  }
}

function loadUsageState() {
  const parsed = readUsageFileSnapshot();
  if (!parsed) return;
  usageState = parsed;
}

/**
 * Pull other processes' counters into memory (cron + web server share one file).
 */
function reloadUsageStateFromDisk() {
  const disk = readUsageFileSnapshot();
  if (!disk) return;
  usageState = mergeUsageSnapshots(usageState, disk);
}

let persistTimer = null;

function persistUsageStateNow() {
  try {
    const dir = path.dirname(USAGE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    // Merge with whatever another process wrote since our last load.
    const disk = readUsageFileSnapshot();
    if (disk) usageState = mergeUsageSnapshots(usageState, disk);
    fs.writeFileSync(USAGE_FILE, JSON.stringify({
      hourKey: usageState.hourKey,
      hourStartedAt: usageState.hourStartedAt,
      totals: usageState.totals,
      users: usageState.users,
      sources: usageState.sources,
      lifetime: usageState.lifetime
    }));
  } catch {
    /* ignore write errors */
  }
}

function schedulePersistUsageState() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistUsageStateNow();
  }, 400);
}

loadUsageState();

function ensureCurrentHour() {
  const now = Date.now();
  const key = hourKeyForDate(new Date(now));
  if (usageState.hourKey === key) return;
  usageState.hourKey = key;
  usageState.hourStartedAt = now;
  usageState.totals = emptyAggregateRow();
  usageState.users = {};
  usageState.sources = {};
  schedulePersistUsageState();
}

function classifyWclQuery(query) {
  const q = String(query || '');
  if (/rateLimitData/.test(q)) return 'rateLimit';
  if (/encounterRankings/.test(q)) return 'encounterRankings';
  if (/reportData/.test(q)) return 'reportData';
  if (/characterRecentReports/.test(q)) return 'recentReports';
  if (/events|table\(|fight\(|masterData/.test(q)) return 'fightData';
  if (/characterData/.test(q)) return 'character';
  return 'other';
}

function estimateQueryPoints(query) {
  const kind = classifyWclQuery(query);
  switch (kind) {
    case 'rateLimit': return 1;
    case 'encounterRankings': return 100;
    case 'reportData': return 40;
    case 'fightData': return 30;
    case 'recentReports': return 20;
    case 'character': return 15;
    default: return 10;
  }
}

function resolveSourceKey(ctx = {}) {
  if (ctx.source) return ctx.source;
  if (ctx.userId) return 'player:log-panel';
  return 'system:unattributed';
}

function recordWclGraphqlCall(query) {
  try {
    const { recordWclBenchGraphqlCall } = require('./wcl-bench-usage');
    recordWclBenchGraphqlCall(query);
  } catch {
    /* bench module optional */
  }

  ensureCurrentHour();
  const ctx = usageStorage.getStore() || {};
  const points = estimateQueryPoints(query);
  const kind = classifyWclQuery(query);
  const sourceKey = resolveSourceKey(ctx);

  bumpAggregateRow(usageState.totals, points, kind);
  bumpAggregateRow(usageState.lifetime.totals, points, kind);

  if (!usageState.sources[sourceKey]) {
    usageState.sources[sourceKey] = emptySourceRow(sourceKey);
  }
  bumpAggregateRow(usageState.sources[sourceKey], points, kind);

  if (!usageState.lifetime.sources[sourceKey]) {
    usageState.lifetime.sources[sourceKey] = emptySourceRow(sourceKey);
  }
  bumpAggregateRow(usageState.lifetime.sources[sourceKey], points, kind);

  if (ctx.userId) {
    const userId = String(ctx.userId);
    if (!usageState.users[userId]) {
      usageState.users[userId] = emptyUserRow(ctx.userId, ctx.username);
    }
    bumpAggregateRow(usageState.users[userId], points, kind);

    if (!usageState.lifetime.users[userId]) {
      usageState.lifetime.users[userId] = emptyUserRow(ctx.userId, ctx.username);
    }
    bumpAggregateRow(usageState.lifetime.users[userId], points, kind);
    usageState.lifetime.users[userId].username = ctx.username || usageState.lifetime.users[userId].username;
  }

  schedulePersistUsageState();
}

function runWithWclUsageSource(sourceKey, fn, opts = {}) {
  if (!sourceKey || typeof fn !== 'function') return fn();
  const prev = usageStorage.getStore() || {};
  return usageStorage.run({
    ...prev,
    source: sourceKey,
    sourceLabel: opts.label || sourceLabelFor(sourceKey)
  }, fn);
}

function runWithWclUsageUser(user, fn) {
  if (!user?.id || typeof fn !== 'function') return fn();
  const prev = usageStorage.getStore() || {};
  return usageStorage.run({
    ...prev,
    userId: user.id,
    username: user.username || '',
    source: prev.source || 'player:log-panel'
  }, fn);
}

function getWclUsageSource() {
  return usageStorage.getStore()?.source || null;
}

const { isStatsExcludedUsername } = require('./stats-excluded-users');

function mapSourceRows(hourByKey, lifetimeByKey, { limit = 25 } = {}) {
  const keys = new Set([
    ...Object.keys(hourByKey || {}),
    ...Object.keys(lifetimeByKey || {})
  ]);
  const rows = [...keys].map((sourceKey) => {
    const hour = hourByKey?.[sourceKey] || emptySourceRow(sourceKey);
    const life = lifetimeByKey?.[sourceKey] || emptySourceRow(sourceKey);
    return {
      sourceKey,
      label: hour.label || life.label || sourceLabelFor(sourceKey),
      hourPoints: hour.points || 0,
      hourCalls: hour.calls || 0,
      hourByKind: { ...(hour.byKind || {}) },
      lifetimePoints: life.points || 0,
      lifetimeCalls: life.calls || 0
    };
  });
  rows.sort((a, b) => b.hourPoints - a.hourPoints || b.lifetimePoints - a.lifetimePoints);
  return rows.slice(0, Math.max(1, limit));
}

const KIND_QUERY_SAMPLE = {
  rateLimit: 'rateLimitData',
  encounterRankings: 'encounterRankings',
  reportData: 'reportData',
  recentReports: 'characterRecentReports',
  fightData: 'events fight(',
  character: 'characterData',
  other: 'misc'
};

function pointsForKind(kind, calls = 1) {
  const sample = KIND_QUERY_SAMPLE[kind] || KIND_QUERY_SAMPLE.other;
  return calls * estimateQueryPoints(sample);
}

function mapKindRows(byKind, { limit = 12 } = {}) {
  const rows = Object.entries(byKind || {}).map(([kind, calls]) => ({
    kind,
    label: KIND_LABELS[kind] || kind,
    calls,
    points: pointsForKind(kind, calls)
  }));
  rows.sort((a, b) => b.calls - a.calls);
  return rows.slice(0, Math.max(1, limit));
}

function getAdminWclUsageRows({ limit = 25 } = {}) {
  reloadUsageStateFromDisk();
  ensureCurrentHour();
  const hourRows = Object.values(usageState.users || {})
    .filter((row) => !isStatsExcludedUsername(row.username))
    .map((row) => ({
      userId: row.userId,
      username: row.username,
      hourPoints: row.points,
      hourCalls: row.calls,
      hourByKind: { ...row.byKind }
    }));
  const lifetimeById = usageState.lifetime.users || {};
  for (const row of hourRows) {
    const life = lifetimeById[String(row.userId)];
    row.lifetimePoints = life?.points || 0;
    row.lifetimeCalls = life?.calls || 0;
  }
  for (const [userId, life] of Object.entries(lifetimeById)) {
    if (isStatsExcludedUsername(life.username)) continue;
    if (hourRows.some((row) => String(row.userId) === userId)) continue;
    hourRows.push({
      userId: life.userId,
      username: life.username,
      hourPoints: 0,
      hourCalls: 0,
      hourByKind: {},
      lifetimePoints: life.points || 0,
      lifetimeCalls: life.calls || 0
    });
  }
  hourRows.sort((a, b) => b.hourPoints - a.hourPoints || b.lifetimePoints - a.lifetimePoints);
  return {
    hourKey: usageState.hourKey,
    hourStartedAt: usageState.hourStartedAt,
    rows: hourRows.slice(0, Math.max(1, limit))
  };
}

function getAdminWclUsageReport({ sourceLimit = 20, userLimit = 25 } = {}) {
  reloadUsageStateFromDisk();
  ensureCurrentHour();
  const users = getAdminWclUsageRows({ limit: userLimit });
  const sources = mapSourceRows(usageState.sources, usageState.lifetime.sources, { limit: sourceLimit });
  const kinds = mapKindRows(usageState.totals.byKind);
  return {
    hourKey: usageState.hourKey,
    hourStartedAt: usageState.hourStartedAt,
    estimatedHourPoints: usageState.totals.points || 0,
    estimatedHourCalls: usageState.totals.calls || 0,
    estimatedLifetimePoints: usageState.lifetime.totals.points || 0,
    estimatedLifetimeCalls: usageState.lifetime.totals.calls || 0,
    kinds,
    sources,
    users
  };
}

function formatHourKeyLabel(hourKey) {
  if (!hourKey || hourKey.length < 10) return 'Current hour (UTC)';
  const y = hourKey.slice(0, 4);
  const m = hourKey.slice(4, 6);
  const d = hourKey.slice(6, 8);
  const h = hourKey.slice(8, 10);
  return `${y}-${m}-${d} ${h}:00 UTC`;
}

// --- Player Log Panel Load Times (for Admin visibility of cold cache performance) ---
const PLAYER_PANEL_LOADS_FILE = path.join(__dirname, '../data/player-panel-load-times.json');
const MAX_PANEL_LOADS = 250;
const PANEL_LOAD_COLD_MS = 6000;
const PANEL_LOAD_WARM_MS = 2500;

function isLogPanelRunCacheWarm(run) {
  if (run?.wcl_url == null) return true;
  if (run.wcl_url === undefined) return false;
  if (run.wcl_metric_label === undefined) return false;
  return Boolean(run.wcl_insights_resolved || run.wcl_insights_ready);
}

function computeLogPanelCacheCold(runs, { forceRefresh = false } = {}) {
  if (forceRefresh) return true;
  const withLog = (runs || []).filter((run) => run?.wcl_url);
  if (!withLog.length) return false;
  const warm = withLog.filter(isLogPanelRunCacheWarm).length;
  return warm < Math.ceil(withLog.length * 0.8);
}

function resolvePanelLoadCold({ cold, clientElapsedMs, durationMs } = {}) {
  const clientMs = clientElapsedMs != null && Number.isFinite(Number(clientElapsedMs))
    ? Math.round(Number(clientElapsedMs))
    : null;
  if (clientMs != null) {
    if (clientMs >= PANEL_LOAD_COLD_MS) return true;
    if (clientMs <= PANEL_LOAD_WARM_MS) return false;
  }
  if (cold != null && cold !== undefined) return Boolean(cold);
  const fallback = clientMs != null ? clientMs : Math.round(Number(durationMs) || 0);
  return fallback >= PANEL_LOAD_COLD_MS;
}

let panelLoadsCache = null;

function loadPanelLoads() {
  if (panelLoadsCache) return panelLoadsCache;
  try {
    if (!fs.existsSync(PLAYER_PANEL_LOADS_FILE)) {
      panelLoadsCache = [];
      return panelLoadsCache;
    }
    const parsed = JSON.parse(fs.readFileSync(PLAYER_PANEL_LOADS_FILE, 'utf8'));
    panelLoadsCache = Array.isArray(parsed) ? parsed : [];
  } catch {
    panelLoadsCache = [];
  }
  return panelLoadsCache;
}

function persistPanelLoads(loads) {
  try {
    const dir = path.dirname(PLAYER_PANEL_LOADS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    // keep only the most recent
    const trimmed = loads.slice(-MAX_PANEL_LOADS);
    // 2026-10-25 security-fixes: contains userId/username of viewers -> 0600 on creation.
    fs.writeFileSync(PLAYER_PANEL_LOADS_FILE, JSON.stringify(trimmed, null, 2), { mode: 0o660 });
    panelLoadsCache = trimmed;
  } catch {
    /* ignore */
  }
}

function recordPlayerPanelLoad({
  userId,
  username,
  viewedName,
  viewedRealm,
  durationMs,
  cold = false,
  type = 'full',
  clientElapsedMs = null,
  viewedSpecName = '',
  viewedClassName = '',
  viewedSpecId = null
} = {}) {
  const loads = loadPanelLoads();
  const serverDurationMs = Math.round(Number(durationMs) || 0);
  const clientMs = clientElapsedMs != null && Number.isFinite(Number(clientElapsedMs))
    ? Math.round(Number(clientElapsedMs))
    : null;
  const effectiveDuration = clientMs != null ? clientMs : serverDurationMs;
  const resolvedCold = resolvePanelLoadCold({ cold, clientElapsedMs: clientMs, durationMs: effectiveDuration });
  const isFinal = type === 'full-client-final';
  const specId = Number(viewedSpecId) > 0 ? Number(viewedSpecId) : null;

  if (isFinal && username && viewedName && viewedRealm) {
    const viewedKey = `${username.toLowerCase()}-${viewedName.toLowerCase()}-${viewedRealm.toLowerCase()}`;
    const now = Date.now();
    for (let i = loads.length - 1; i >= 0; i--) {
      const rec = loads[i];
      const recKey = `${(rec.username || '').toLowerCase()}-${(rec.viewedName || '').toLowerCase()}-${(rec.viewedRealm || '').toLowerCase()}`;
      if (recKey === viewedKey && !String(rec.type || '').includes('final') && (now - rec.ts) < 5 * 60 * 1000) {
        rec.clientElapsedMs = effectiveDuration;
        rec.durationMs = effectiveDuration;
        rec.serverDurationMs = rec.serverDurationMs || serverDurationMs;
        rec.cold = resolvePanelLoadCold({
          cold: rec.cold,
          clientElapsedMs: effectiveDuration,
          durationMs: effectiveDuration
        });
        if (viewedSpecName) rec.viewedSpecName = viewedSpecName;
        if (viewedClassName) rec.viewedClassName = viewedClassName;
        if (specId) rec.viewedSpecId = specId;
        persistPanelLoads(loads);
        return;
      }
    }
  }

  loads.push({
    ts: Date.now(),
    userId: userId ? Number(userId) : null,
    username: username || 'anonymous',
    viewed: `${viewedName || ''}-${viewedRealm || ''}`.toLowerCase(),
    viewedName: viewedName || '',
    viewedRealm: viewedRealm || '',
    viewedSpecName: viewedSpecName || '',
    viewedClassName: viewedClassName || '',
    viewedSpecId: specId,
    durationMs: effectiveDuration,
    serverDurationMs,
    clientElapsedMs: clientMs,
    cold: resolvedCold,
    type: String(type || 'full')
  });
  persistPanelLoads(loads);
}

function getRecentPlayerPanelLoads(limit = 50) {
  const loads = loadPanelLoads();
  return loads.slice(-limit).reverse().map((entry) => ({
    ...entry,
    cold: resolvePanelLoadCold({
      cold: entry.cold,
      clientElapsedMs: entry.clientElapsedMs,
      durationMs: entry.durationMs
    })
  }));
}

module.exports = {
  SOURCE_LABELS,
  KIND_LABELS,
  runWithWclUsageSource,
  runWithWclUsageUser,
  getWclUsageSource,
  recordWclGraphqlCall,
  getAdminWclUsageRows,
  getAdminWclUsageReport,
  formatHourKeyLabel,
  estimateQueryPoints,
  classifyWclQuery,
  reloadUsageStateFromDisk,
  HOUR_MS,
  // new for panel load times
  computeLogPanelCacheCold,
  isLogPanelRunCacheWarm,
  resolvePanelLoadCold,
  recordPlayerPanelLoad,
  getRecentPlayerPanelLoads
};
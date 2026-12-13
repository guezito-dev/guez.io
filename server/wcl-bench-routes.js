const {
  fetchCharacterProfile,
  enrichBestTimedRuns,
  classIdFromProfile
} = require('../lib/player-profile');
const { resolveLogPanelClassSpec } = require('../lib/log-panel-spec');
const { findPlayerAcrossBoards } = require('../lib/leaderboard-lookup');
const {
  prepareLogPanelTimedRuns,
  prepareLogPanelTimedRunsCacheFirst,
  CACHE_FIRST_LOG_PANEL_DEFAULTS
} = require('../lib/wcl-log-panel');
const {
  runWithWclBenchTracking,
  summarizeRunsForBench
} = require('../lib/wcl-bench-usage');
const { fetchWclRateLimitData, wclQuotaUsageRatio } = require('../lib/wcl-rate-limit');
const { runWithWclUsageSource, runWithWclUsageUser } = require('../lib/wcl-api-usage');
const { runWclHealthAudit } = require('../lib/wcl-health-audit');
const { applyCachedWclUrls, reloadWclUrlCache, parseWclFightFromUrl } = require('../lib/wcl-run-url');
const { userCanAccess, featureGate } = require('../lib/site-access');
const { escapeHtml } = require('./nav');
const { inlineScript } = require('../lib/csp');

const BENCH_CHARACTERS = [
  { name: 'Guezio', realmSlug: 'voljin', boardId: 'dh-devourer' },
  { name: 'Chunlie', realmSlug: 'hyjal', boardId: 'monk-tank' },
  { name: 'Nzangellips', realmSlug: 'hyjal', boardId: 'dh-devourer' },
  { name: 'Butaneanzx', realmSlug: 'archimonde', boardId: 'dk-unholy' },
  { name: 'Zacdruid', realmSlug: 'hyjal', boardId: 'druid-tank' },
  { name: 'Nikovoker', realmSlug: 'ysondre', boardId: 'evoker-aug' },
  { name: 'Héléna', realmSlug: 'ravencrest', boardId: 'shaman-heal' },
  { name: 'Latrîxx', realmSlug: 'archimonde', boardId: 'paladin-ret' },
  { name: 'Durmécour', realmSlug: 'hyjal', boardId: 'warlock-demonology' },
  { name: 'Razhäg', realmSlug: 'draenor', boardId: 'monk-heal' }
];

function isBenchHost(req) {
  const host = String(req.get('host') || '').toLowerCase();
  return host.includes('guez.io');
}

function collectExtraTimedRuns(profile) {
  const seen = new Set();
  const pool = [];
  for (const run of [...(profile?.mythic_plus_best_runs || []), ...(profile?.mythic_plus_recent_runs || [])]) {
    if (run?.num_keystone_upgrades < 1 || run?.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push(run);
  }
  return pool;
}

function cloneRuns(runs) {
  return JSON.parse(JSON.stringify(runs || []));
}

async function loadPlayerBenchContext(name, realmSlug, rootDir) {
  const profile = await fetchCharacterProfile(name, realmSlug);
  if (!profile) throw new Error(`Profile not found: ${name}-${realmSlug}`);

  const boardMatches = findPlayerAcrossBoards(rootDir, name, realmSlug) || [];
  const classSpec = resolveLogPanelClassSpec(profile, boardMatches);
  const className = classSpec.className || profile.class || 'Unknown';
  const specName = classSpec.specName || profile.active_spec_name || profile.spec || 'Unknown';

  const timedRuns = enrichBestTimedRuns(profile.mythic_plus_best_runs);
  const extraTimedRuns = collectExtraTimedRuns(profile);

  return {
    profile,
    className,
    specName,
    timedRuns,
    extraTimedRuns,
    classId: classIdFromProfile(profile)
  };
}

async function runBenchMode({
  mode,
  name,
  realmSlug,
  rootDir,
  user,
  forceRefresh = false
}) {
  const ctx = await loadPlayerBenchContext(name, realmSlug, rootDir);
  const wclPlayer = { name: profileName(ctx.profile, name), realmSlug, className: ctx.className };
  const timedRuns = cloneRuns(ctx.timedRuns);
  const extraTimedRuns = cloneRuns(ctx.extraTimedRuns);

  const quotaBefore = await fetchWclRateLimitData({ refreshToken: false, usageSource: 'bench:wcl' }).catch(() => null);

  const { result, usage } = await runWithWclUsageSource('bench:wcl', () => runWithWclUsageUser(user, () => runWithWclBenchTracking({
    mode,
    name: wclPlayer.name,
    realmSlug
  }, async (row) => {
    row.timedRunsTotal = timedRuns.length;

    let processed;
    if (mode === 'smart' || mode === 'lean') {
      processed = await prepareLogPanelTimedRunsCacheFirst(wclPlayer, timedRuns, extraTimedRuns, ctx.specName, {
        forceRefresh: Boolean(forceRefresh),
        rankingsConcurrency: 1,
        insightsConcurrency: 2,
        insightsMaxPasses: 2,
        maxSsrWaitMs: 0,
        useGlobalQueue: true,
        wclTimeoutMs: 20000,
        insightsTimeoutMs: 20000,
        rankingsTimeoutMs: 20000
      });
    } else {
      processed = await prepareLogPanelTimedRuns(wclPlayer, timedRuns, extraTimedRuns, ctx.specName, {
        skipNegativeCache: true,
        forceRefresh: Boolean(forceRefresh),
        rankingsConcurrency: 1,
        insightsConcurrency: 2,
        insightsMaxPasses: 4,
        wclTimeoutMs: 20000,
        insightsTimeoutMs: 20000,
        rankingsTimeoutMs: 20000
      });
    }

    Object.assign(row, summarizeRunsForBench(processed));
    return processed;
  })));

  const quotaAfter = await fetchWclRateLimitData({ refreshToken: false, usageSource: 'bench:wcl' }).catch(() => null);

  return {
    mode,
    name: wclPlayer.name,
    realmSlug,
    boardId: BENCH_CHARACTERS.find((c) =>
      c.name.toLowerCase() === String(name).toLowerCase() && c.realmSlug === realmSlug)?.boardId || null,
    className: ctx.className,
    specName: ctx.specName,
    timedRunsTotal: ctx.timedRuns.length,
    extraRunsTotal: ctx.extraTimedRuns.length,
    usage,
    quotaBefore,
    quotaAfter,
    runs: (result || []).map((run) => ({
      runId: run.keystone_run_id,
      level: run.mythic_level,
      dungeon: run.short_name || run.dungeon,
      wclUrl: run.wcl_url ?? null,
      dps: run.wcl_metric_label || null,
      deaths: run.wcl_deaths ?? null,
      defPct: run.wcl_def_pct ?? null,
      insightsReady: Boolean(run.wcl_insights_ready || run.wcl_insights_resolved)
    }))
  };
}

function profileName(profile, fallback) {
  return profile?.name || fallback;
}

function renderBenchPage({ csrfToken, user, cspNonce = '' }) {
  const rows = BENCH_CHARACTERS.map((c, index) => `
    <tr data-bench-id="${index}">
      <td class="py-2 pr-3 font-medium">${escapeHtml(c.name)}</td>
      <td class="py-2 pr-3 text-zinc-400">${escapeHtml(c.realmSlug)}</td>
      <td class="py-2 pr-3 text-zinc-500 text-xs">${escapeHtml(c.boardId)}</td>
      <td class="py-2 pr-3 text-right font-mono legacy-pts">—</td>
      <td class="py-2 pr-3 text-right font-mono legacy-calls">—</td>
      <td class="py-2 pr-3 text-right font-mono smart-pts">—</td>
      <td class="py-2 pr-3 text-right font-mono smart-calls">—</td>
      <td class="py-2 pr-3 text-right font-mono savings">—</td>
      <td class="py-2 text-right">
        <button type="button" class="bench-run-one px-2 py-1 text-xs border border-zinc-700 hover:border-accent" data-bench-id="${index}" data-name="${escapeHtml(c.name)}" data-realm="${escapeHtml(c.realmSlug)}">Compare</button>
      </td>
    </tr>`).join('');

  const benchScript = `(function () {
    const csrf = ${JSON.stringify(csrfToken || '')};
    const state = { legacy: {}, smart: {} };
    let running = false;

    function log(msg) {
      const el = document.getElementById('bench-log');
      const ts = new Date().toLocaleTimeString();
      el.textContent = '[' + ts + '] ' + msg + '\\n' + el.textContent;
    }

    function setStatus(msg) {
      const el = document.getElementById('bench-status');
      if (el) el.textContent = msg;
    }

    async function readJson(res) {
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        throw new Error('HTTP ' + res.status + (text ? ': ' + text.slice(0, 180) : ''));
      }
    }

    function quotaLabel(q) {
      if (!q) return 'n/a';
      const pct = Math.round((q.pointsSpentThisHour / q.limitPerHour) * 1000) / 10;
      return q.pointsSpentThisHour + ' / ' + q.limitPerHour + ' pts (' + pct + '%) · reset ~' + Math.ceil(q.pointsResetIn / 60) + ' min';
    }

    async function refreshQuota() {
      const res = await fetch('/api/wcl-bench/quota?t=' + Date.now());
      const data = await readJson(res);
      document.getElementById('quota-line').textContent = quotaLabel(data.quota);
    }

    function updateRow(benchId, legacy, smart) {
      const row = document.querySelector('[data-bench-id="' + benchId + '"]');
      if (!row) return;
      const key = String(benchId);
      if (legacy) {
        state.legacy[key] = legacy;
        row.querySelector('.legacy-pts').textContent = String(legacy.points);
        row.querySelector('.legacy-calls').textContent = String(legacy.calls);
      }
      if (smart) {
        state.smart[key] = smart;
        row.querySelector('.smart-pts').textContent = String(smart.points);
        row.querySelector('.smart-calls').textContent = String(smart.calls);
      }
      const l = state.legacy[key];
      const n = state.smart[key];
      if (l && n && l.points > 0) {
        const save = Math.round((1 - n.points / l.points) * 1000) / 10;
        row.querySelector('.savings').textContent = save + '%';
        row.querySelector('.savings').className = 'py-2 pr-3 text-right font-mono savings ' + (save >= 0 ? 'text-emerald-400' : 'text-red-400');
      }
      updateTotals();
    }

    function updateTotals() {
      let lp = 0, lc = 0, np = 0, nc = 0;
      Object.values(state.legacy).forEach((r) => { lp += r.points; lc += r.calls; });
      Object.values(state.smart).forEach((r) => { np += r.points; nc += r.calls; });
      document.getElementById('total-legacy-pts').textContent = String(lp);
      document.getElementById('total-legacy-calls').textContent = String(lc);
      document.getElementById('total-smart-pts').textContent = String(np);
      document.getElementById('total-smart-calls').textContent = String(nc);
      const save = lp > 0 ? Math.round((1 - np / lp) * 1000) / 10 : 0;
      document.getElementById('total-savings').textContent = save + '%';
    }

    async function postBench(mode, name, realmSlug, forceRefresh) {
      const res = await fetch('/api/wcl-bench/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mode, name, realmSlug, forceRefresh, _csrf: csrf })
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || mode + ' failed (' + res.status + ')');
      return data;
    }

    async function runOne(btn) {
      if (running) {
        log('Already running — wait for the current compare to finish.');
        return;
      }
      const name = btn.dataset.name;
      const realmSlug = btn.dataset.realm;
      const benchId = btn.dataset.benchId;
      const forceRefresh = document.getElementById('bench-force-refresh').checked;
      running = true;
      btn.disabled = true;
      const prevLabel = btn.textContent;
      btn.textContent = 'Running…';
      setStatus('Running ' + name + '… (legacy can take 1–3 min with Force refresh)');
      log('Starting ' + name + '-' + realmSlug + (forceRefresh ? ' [force refresh]' : '') + '…');
      try {
        setStatus(name + ': legacy pass…');
        const legacyData = await postBench('legacy', name, realmSlug, forceRefresh);
        log(name + ' legacy: ' + legacyData.usage.points + ' pts, ' + legacyData.usage.calls + ' calls, ' + legacyData.usage.durationMs + ' ms, ' + legacyData.usage.runsProcessed + ' runs');
        updateRow(benchId, legacyData.usage, null);
        await refreshQuota();

        setStatus(name + ': smart pass…');
        const smartData = await postBench('smart', name, realmSlug, forceRefresh);
        log(name + ' smart: ' + smartData.usage.points + ' pts, ' + smartData.usage.calls + ' calls, ' + smartData.usage.durationMs + ' ms, ' + smartData.usage.runsProcessed + ' runs');
        updateRow(benchId, null, smartData.usage);
        await refreshQuota();
        setStatus('Done — ' + name);
        log('Finished ' + name + '.');
      } catch (err) {
        setStatus('Error');
        log('Error (' + name + '): ' + (err && err.message ? err.message : String(err)));
      } finally {
        running = false;
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }

    document.getElementById('bench-run-all').addEventListener('click', async () => {
      const buttons = [...document.querySelectorAll('.bench-run-one')];
      const runAllBtn = document.getElementById('bench-run-all');
      runAllBtn.disabled = true;
      try {
        for (const btn of buttons) {
          await runOne(btn);
        }
        log('Batch complete.');
        setStatus('Batch complete');
      } catch (err) {
        log('Error: ' + err.message);
        setStatus('Error');
      } finally {
        runAllBtn.disabled = false;
      }
    });

    document.querySelectorAll('.bench-run-one').forEach((btn) => {
      btn.addEventListener('click', function () { runOne(btn); });
    });

    log('Ready — click Compare on one row (start with Guezio).');
    refreshQuota().catch(function (err) {
      log('Quota load failed: ' + err.message);
      document.getElementById('quota-line').textContent = 'n/a';
    });
  })();`;

  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>WCL API bench — guez.io</title>
  <style>
    body { background: #0a0a0a; color: #e4e4e7; font-family: Inter, system-ui, sans-serif; }
    .mono { font-variant-numeric: tabular-nums; }
    .log { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.75rem; white-space: pre-wrap; }
  </style>
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="min-h-screen p-4 sm:p-8">
  <div class="max-w-6xl mx-auto">
    <div class="mb-6">
      <a href="/" class="text-sm text-zinc-500 hover:text-accent">← Leaderboard</a>
      <h1 class="text-2xl font-bold mt-2">WCL API benchmark</h1>
      <p class="text-sm text-zinc-400 mt-1">Logged-in bench tool · <strong class="text-zinc-200">${escapeHtml(user?.username || 'user')}</strong> · does not change live /player</p>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
      <div class="bg-zinc-900 border border-zinc-800 p-4">
        <div class="text-xs uppercase tracking-wide text-zinc-500 mb-1">Legacy (ancien)</div>
        <p class="text-sm text-zinc-400">8 timed keys · ignore le cache négatif · 4 passes insights · re-fetch agressif.</p>
      </div>
      <div class="bg-zinc-900 border border-zinc-800 p-4">
        <div class="text-xs uppercase tracking-wide text-emerald-400 mb-1">Smart (prod /player)</div>
        <p class="text-sm text-zinc-400">8 timed keys · cache d'abord · fetch uniquement si manquant ou TTL expiré · 2 passes insights · file globale (~${CACHE_FIRST_LOG_PANEL_DEFAULTS.queueGapMs} ms).</p>
      </div>
      <div class="bg-zinc-900 border border-zinc-800 p-4">
        <div class="text-xs uppercase tracking-wide text-zinc-500 mb-1">Quota WCL</div>
        <div id="quota-line" class="text-sm mono text-zinc-300">Loading…</div>
      </div>
    </div>

    <p id="bench-status" class="text-sm text-amber-200/90 mb-3 min-h-[1.25rem]">Idle</p>

    <div class="flex flex-wrap gap-2 mb-4">
      <button type="button" id="bench-run-all" class="px-3 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950">Comparer les 10 persos</button>
      <label class="inline-flex items-center gap-2 text-sm text-zinc-400 px-2">
        <input type="checkbox" id="bench-force-refresh" class="accent-accent">
        Force refresh (ignore cache TTL)
      </label>
    </div>

    <div class="overflow-x-auto bg-zinc-900 border border-zinc-800 mb-6">
      <table class="w-full text-sm">
        <thead class="border-b border-zinc-800 text-zinc-500 text-xs uppercase">
          <tr>
            <th class="text-left py-2 px-3">Character</th>
            <th class="text-left py-2 px-3">Realm</th>
            <th class="text-left py-2 px-3">Board</th>
            <th class="text-right py-2 px-3">Legacy pts</th>
            <th class="text-right py-2 px-3">Legacy calls</th>
            <th class="text-right py-2 px-3">Smart pts</th>
            <th class="text-right py-2 px-3">Smart calls</th>
            <th class="text-right py-2 px-3">Savings</th>
            <th class="text-right py-2 px-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-zinc-800/80">${rows}</tbody>
        <tfoot class="border-t border-zinc-700 text-zinc-300">
          <tr>
            <td colspan="3" class="py-2 px-3 font-semibold">Totals</td>
            <td class="py-2 px-3 text-right mono" id="total-legacy-pts">0</td>
            <td class="py-2 px-3 text-right mono" id="total-legacy-calls">0</td>
            <td class="py-2 px-3 text-right mono" id="total-smart-pts">0</td>
            <td class="py-2 px-3 text-right mono" id="total-smart-calls">0</td>
            <td class="py-2 px-3 text-right mono text-emerald-400" id="total-savings">0%</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="bg-zinc-950 border border-zinc-800 p-4">
      <div class="text-xs uppercase tracking-wide text-zinc-500 mb-2">Run log</div>
      <div id="bench-log" class="log text-zinc-400 max-h-80 overflow-y-auto"></div>
    </div>
  </div>
  ${inlineScript(cspNonce, benchScript)}
</body></html>`;
}

function resolveProbeReportFromRuns(player, runs) {
  reloadWclUrlCache();
  const list = Array.isArray(runs) ? [...runs] : [];
  applyCachedWclUrls(player, list, {});
  for (const run of list) {
    if (!run?.wcl_url) continue;
    const fight = (run.wcl_report_code && run.wcl_fight_id)
      ? { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) }
      : parseWclFightFromUrl(run.wcl_url);
    if (fight?.code && Number.isFinite(fight.fightId)) {
      return { reportCode: fight.code, fightId: fight.fightId };
    }
  }
  return { reportCode: null, fightId: null };
}

function registerWclBenchRoutes(app, {
  ROOT,
  requireAuth,
  getSessionUser,
  issueCsrfToken,
  assertValidCsrf
}) {
  app.get('/wcl-bench', featureGate('wcl_bench'), (req, res) => {
    if (!isBenchHost(req)) return res.status(404).send('Not found');
    const user = getSessionUser(req);
    if (!user) return res.redirect('/login');
    const csrfToken = issueCsrfToken(req, res);
    res.send(renderBenchPage({ csrfToken, user, cspNonce: res.locals.cspNonce || '' }));
  });

  app.get('/api/wcl-bench/quota', requireAuth, async (req, res) => {
    if (!isBenchHost(req)) return res.status(404).json({ error: 'Not found' });
    const quotaUser = getSessionUser(req);
    if (!userCanAccess(quotaUser, 'wcl_bench')) return res.status(404).json({ error: 'Not found' });
    const quota = await fetchWclRateLimitData({ refreshToken: false, usageSource: 'bench:wcl' }).catch(() => null);
    res.json({
      quota,
      usageRatio: quota ? wclQuotaUsageRatio(quota) : null
    });
  });

  app.post('/api/wcl-health/audit', requireAuth, async (req, res) => {
    if (!isBenchHost(req)) return res.status(404).json({ error: 'Not found' });
    try {
      assertValidCsrf(req);
    } catch (e) {
      return res.status(403).json({ error: e.message || 'Invalid CSRF token' });
    }

    const user = getSessionUser(req);
    if (!user || !userCanAccess(user, 'wcl_health_audit')) {
      return res.status(404).json({ error: 'Not found' });
    }

    const name = String(req.body?.name || '').trim();
    const realmSlug = String(req.body?.realmSlug || '').trim();
    if (!name || !realmSlug) {
      return res.status(400).json({ error: 'name and realmSlug required' });
    }

    let reportCode = String(req.body?.reportCode || '').trim() || null;
    let fightId = Number(req.body?.fightId);
    if (!reportCode || !Number.isFinite(fightId)) {
      try {
        const ctx = await loadPlayerBenchContext(name, realmSlug, ROOT);
        const probe = resolveProbeReportFromRuns(
          { name: profileName(ctx.profile, name), realmSlug, className: ctx.className },
          ctx.timedRuns
        );
        reportCode = probe.reportCode;
        fightId = probe.fightId;
      } catch {
        reportCode = null;
        fightId = null;
      }
    }

    try {
      const payload = await runWclHealthAudit({
        playerName: name,
        realmSlug,
        reportCode,
        fightId: Number.isFinite(fightId) ? fightId : null
      });
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'WCL health audit failed' });
    }
  });

  app.post('/api/wcl-bench/run', requireAuth, async (req, res) => {
    if (!isBenchHost(req)) return res.status(404).json({ error: 'Not found' });
    try {
      assertValidCsrf(req);
    } catch (e) {
      return res.status(403).json({ error: e.message || 'Invalid CSRF token' });
    }

    const user = getSessionUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (!userCanAccess(user, 'wcl_bench')) return res.status(404).json({ error: 'Not found' });

    const mode = String(req.body?.mode || '').toLowerCase();
    const name = String(req.body?.name || '').trim();
    const realmSlug = String(req.body?.realmSlug || '').trim();
    const forceRefresh = Boolean(req.body?.forceRefresh);

    if (!['legacy', 'smart', 'lean'].includes(mode)) {
      return res.status(400).json({ error: 'mode must be legacy or smart' });
    }
    if (!name || !realmSlug) {
      return res.status(400).json({ error: 'name and realmSlug required' });
    }

    try {
      const payload = await runBenchMode({
        mode,
        name,
        realmSlug,
        rootDir: ROOT,
        user,
        forceRefresh
      });
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Bench run failed' });
    }
  });
}

module.exports = {
  registerWclBenchRoutes,
  BENCH_CHARACTERS,
  isBenchHost
};
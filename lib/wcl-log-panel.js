const { sortTimedRunsByRemaining } = require('./player-profile');
const { isWclRateLimited } = require('./wcl-rate-limit');
const {
  enrichRunsWithWclUrls,
  parseWclFightFromUrl,
  fetchWclRecentReports,
  applyCachedWclUrls,
  cacheLogPanelRunMetrics
} = require('./wcl-run-url');
const {
  applyEncounterRankDpsForRunGroups,
  applyFightRankingsKeyPercentForRuns,
  isWclRankingsHiddenForPlayer
} = require('./wcl-encounter-rankings');
const { resolveWclFightMetric, applyCachedWclMetrics } = require('./wcl-fight-metrics');
const { resolveWclRealmSlug } = require('./wcl-realm-slug');
const {
  fetchFightInsights,
  applyCachedFightInsights,
  attachInsightsToRun,
  insightsClassSpecForRun
} = require('./wcl-fight-insights');

const LOG_PANEL_PREFER_DPS = { preferDps: true };

function mergeLogPanelOpts(wclOpts = {}) {
  return { ...LOG_PANEL_PREFER_DPS, ...wclOpts };
}

function stripHealerMetricLabels(runs, wclOpts) {
  if (!wclOpts?.preferDps) return;
  for (const run of runs || []) {
    if (typeof run?.wcl_metric_label !== 'string') continue;
    if (!/\sHPS$/i.test(run.wcl_metric_label.trim())) continue;
    delete run.wcl_metric_label;
    delete run.wcl_metric_color;
    delete run.wcl_metric_rank_percent;
    delete run.wcl_rank_amount;
  }
}

function runInsightsReady(run) {
  if (!run?.wcl_url && run?.wcl_url !== null) return false;
  return true;
}

function baseRowFromRun(run) {
  const wclUrl = run?.wcl_url;
  const insightsResolved = Boolean(run?.wcl_insights_resolved || run?.wcl_insights_ready);
  const dpsPending = Boolean(wclUrl && run?.wcl_metric_label === undefined);
  return {
    dps: dpsPending ? null : (run?.wcl_metric_label || null),
    dpsPending,
    dpsColor: run?.wcl_metric_color || null,
    dpsKeyPercent: run?.wcl_metric_rank_percent ?? null,
    dpsKeyPercentMetric: run?.wcl_metric_rank_percent_metric || 'key',
    dpsParseStale: Boolean(run?.wcl_metric_parse_stale),
    deaths: run?.wcl_deaths ?? null,
    defPct: run?.wcl_def_pct ?? null,
    defSummary: run?.wcl_def_summary ?? null,
    defCasts: run?.wcl_def_casts || [],
    insightsResolved,
    wclUrl: wclUrl === undefined ? undefined : (wclUrl ?? null),
    wclLogMissing: wclUrl === null,
    wclRankingsHidden: Boolean(run?.wcl_rankings_hidden),
    keyLevel: run?.mythic_level ?? null,
    remaining: run?.time_remaining_display || null
  };
}

function resetRunInsights(run) {
  run.wcl_insights_ready = false;
  run.wcl_deaths = undefined;
  run.wcl_def_pct = undefined;
  run.wcl_def_summary = undefined;
  run.wcl_def_casts = undefined;
}

function rehydrateRunMetricsFromCache(player, run, specName, wclOpts = LOG_PANEL_PREFER_DPS) {
  applyCachedWclUrls(player, [run], { preferDps: Boolean(wclOpts.preferDps) });
  applyCachedWclMetrics(player, [run], specName, wclOpts);
}

// One bounded retry for runs whose DPS fetch failed (transient or legacy null).
// Final nulls (player absent from a valid table) are not retried.
const METRIC_RETRY_MAX_RUNS = 4;
const METRIC_RETRY_CONCURRENCY = 2;

async function retryMissingRunMetrics(player, runs, specName, wclOpts = LOG_PANEL_PREFER_DPS) {
  if (isWclRateLimited()) return;
  const retry = [];
  for (const run of runs || []) {
    if (!run?.wcl_url || run.wcl_metric_label) continue;
    applyCachedWclMetrics(player, [run], specName, { ...wclOpts, positiveOnly: true });
    if (!run.wcl_metric_label) retry.push(run);
  }
  await mapWithConcurrency(retry.slice(0, METRIC_RETRY_MAX_RUNS), METRIC_RETRY_CONCURRENCY, async (run) => {
    let hit = null;
    try {
      hit = await resolveWclFightMetric({
        reportCode: run.wcl_report_code,
        fightId: run.wcl_fight_id,
        playerName: player?.name,
        specName,
        className: player?.className || '',
        realmSlug: player?.realmSlug || player?.realm || '',
        rankingAmount: run?.wcl_rank_amount ?? null,
        wclUrl: run.wcl_url,
        timeoutMs: wclOpts.metricTimeoutMs ?? wclOpts.wclTimeoutMs,
        preferDps: Boolean(wclOpts.preferDps),
        retryTransient: true
      });
    } catch (err) {
      console.warn('[wcl-log-panel] DPS retry failed:', err?.message || 'error');
    }
    if (hit?.label) run.wcl_metric_label = hit.label;
  });
}

async function ensureRunMetricLabel(run, player, specName, wclOpts = LOG_PANEL_PREFER_DPS) {
  if (run?.wcl_metric_label || !run?.wcl_url) return;
  rehydrateRunMetricsFromCache(player, run, specName, wclOpts);
  if (run.wcl_metric_label) return;

  const hit = await resolveWclFightMetric({
    reportCode: run.wcl_report_code,
    fightId: run.wcl_fight_id,
    playerName: player?.name,
    specName,
    className: player?.className || '',
    realmSlug: player?.realmSlug || player?.realm || '',
    rankingAmount: run?.wcl_rank_amount ?? null,
    wclUrl: run.wcl_url,
    timeoutMs: wclOpts.metricTimeoutMs ?? wclOpts.wclTimeoutMs,
    preferDps: Boolean(wclOpts.preferDps)
  });
  if (hit?.label) {
    run.wcl_metric_label = hit.label;
    return;
  }

  rehydrateRunMetricsFromCache(player, run, specName, wclOpts);
}

async function attachFightInsightsToRun(run, player, specName, wclOpts = {}) {
  if (run.wcl_insights_ready) return;
  const className = player?.className || '';
  const insightSpec = insightsClassSpecForRun(run, specName, className);
  const insightsTimeoutMs = wclOpts.insightsTimeoutMs;

  if (!run?.wcl_url) {
    attachInsightsToRun(run, null, insightSpec.specName, insightSpec.className);
    run.wcl_insights_ready = true;
    return;
  }

  const insights = await fetchFightInsights({
    reportCode: run.wcl_report_code,
    fightId: run.wcl_fight_id,
    playerName: player?.name,
    specName: insightSpec.specName,
    className: insightSpec.className,
    realmSlug: player?.realmSlug || player?.realm || '',
    rankingAmount: run?.wcl_rank_amount ?? null,
    wclUrl: run.wcl_url,
    timeoutMs: insightsTimeoutMs,
    skipNegativeCache: Boolean(wclOpts.skipNegativeCache)
  });

  attachInsightsToRun(run, insights, insightSpec.specName, insightSpec.className);
}

function hydrateLogPanelFromCache(player, runs, specName, wclOpts = {}) {
  for (const run of runs || []) {
    if (!run?.wcl_url || run.wcl_insights_ready) continue;
  }
  applyCachedFightInsights(player, runs, specName, player?.className || '', {
    skipNegativeCache: Boolean(wclOpts.skipNegativeCache)
  });
  for (const run of runs || []) {
    if (run?.wcl_insights_resolved || run?.wcl_insights_ready) continue;
    if (run?.wcl_deaths != null || run?.wcl_def_pct != null || run?.wcl_def_summary != null || run?.wcl_def_casts?.length) {
      run.wcl_insights_ready = true;
      run.wcl_insights_resolved = true;
    }
  }
}

function applyWclRankingsHiddenFlags(player, runs, specName) {
  if (!isWclRankingsHiddenForPlayer(player, specName)) return;
  for (const run of runs || []) {
    if (run?.wcl_url !== null) continue;
    run.wcl_rankings_hidden = true;
  }
}

function syncWclFightMetaFromUrl(run) {
  if (!run?.wcl_url) return;
  const fight = (run.wcl_report_code && run.wcl_fight_id)
    ? { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) }
    : parseWclFightFromUrl(run.wcl_url);
  if (!fight?.code || !fight?.fightId) return;
  run.wcl_report_code = fight.code;
  run.wcl_fight_id = fight.fightId;
}

async function processLogPanelRun(run, player, specName, wclOpts) {
  const runId = run?.keystone_run_id;
  if (runId == null) return null;
  const className = player?.className || '';

  if (!runInsightsReady(run)) {
    return {
      runId,
      row: baseRowFromRun(run),
      urlPending: true,
      metricPending: false
    };
  }

  try {
    const tasks = [ensureRunMetricLabel(run, player, specName, wclOpts)];
    if (!run.wcl_insights_ready) {
      tasks.push(attachFightInsightsToRun(run, player, specName, wclOpts));
    }
    await Promise.all(tasks);
  } finally {
    if (run?.wcl_url && !run.wcl_metric_label) {
      rehydrateRunMetricsFromCache(player, run, specName, wclOpts);
    }
  }

  return {
    runId,
    row: baseRowFromRun(run),
    urlPending: false,
    metricPending: false
  };
}

function hydrateLogPanelRuns(player, runs, specName, wclOpts = LOG_PANEL_PREFER_DPS) {
  const opts = mergeLogPanelOpts(wclOpts);
  applyCachedWclUrls(player, runs, {
    skipNegativeCache: Boolean(opts.skipNegativeCache),
    preferDps: Boolean(opts.preferDps)
  });
  stripHealerMetricLabels(runs, opts);
  applyCachedWclMetrics(player, runs, specName, opts);
}

function hydrateLogPanelInsights(player, runs, specName, wclOpts = {}) {
  const className = player?.className || '';
  applyCachedFightInsights(player, runs, specName, className, {
    skipNegativeCache: Boolean(wclOpts.skipNegativeCache)
  });
  for (const run of runs || []) {
    if (run?.wcl_insights_resolved || run?.wcl_insights_ready) continue;
    if (run?.wcl_deaths != null || run?.wcl_def_pct != null || run?.wcl_def_summary != null || run?.wcl_def_casts?.length) {
      run.wcl_insights_ready = true;
      run.wcl_insights_resolved = true;
    }
  }
}

function runHasLogInsights(run) {
  return run?.wcl_deaths != null
    || run?.wcl_def_pct != null
    || Boolean(run?.wcl_def_summary)
    || Boolean(run?.wcl_def_casts?.length);
}

function runLogPanelRowComplete(run) {
  if (run?.wcl_url === undefined) return false;
  if (run?.wcl_url === null) return true;
  return Boolean(run?.wcl_insights_resolved || run?.wcl_insights_ready);
}

function runLogPanelInsightsReady(run) {
  return runLogPanelRowComplete(run);
}

function logPanelRunsInsightsReady(runs) {
  return (runs || []).every(runLogPanelInsightsReady);
}

function rowsFromRuns(runs) {
  const rows = {};
  for (const run of runs || []) {
    if (run?.keystone_run_id == null) continue;
    rows[String(run.keystone_run_id)] = baseRowFromRun(run);
  }
  return rows;
}

function invalidateStaleRunInsights(run) {
  if (!run?.wcl_url) return;
  const fight = (run.wcl_report_code && run.wcl_fight_id)
    ? { code: run.wcl_report_code, fightId: Number(run.wcl_fight_id) }
    : parseWclFightFromUrl(run.wcl_url);
  if (!fight?.code || !fight?.fightId) return;
  const key = `${fight.code}|${fight.fightId}`;
  if (!run._wclInsightsFightKey) {
    run._wclInsightsFightKey = key;
    return;
  }
  if (run._wclInsightsFightKey !== key) {
    resetRunInsights(run);
    run._wclInsightsFightKey = key;
  }
}

function logPanelRunsComplete(runs) {
  return (runs || []).length > 0 && runs.every(runLogPanelRowComplete);
}

function runLogPanelDpsStyleReady(run) {
  if (!run?.wcl_url) return true;
  if (run.wcl_url === undefined) return false;
  if (!run.wcl_metric_label) return false;
  return Boolean(run.wcl_metric_color);
}

function logPanelRunsDpsStyleReady(runs) {
  return (runs || []).every(runLogPanelDpsStyleReady);
}

function clearNoLogRunMetrics(run) {
  if (run?.wcl_url !== null) return;
  run.wcl_metric_label = null;
  run.wcl_metric_color = null;
  run.wcl_metric_rank_percent = null;
  run.wcl_metric_rank_percent_metric = 'key';
  run.wcl_deaths = null;
  run.wcl_def_pct = null;
  run.wcl_def_summary = null;
  run.wcl_def_casts = [];
}

function finalizeLogPanelRuns(runs, player, specName, { abandonInsights = false, abandonMetrics = false } = {}) {
  const className = player?.className || '';
  const dropPendingMetrics = abandonMetrics || abandonInsights;
  for (const run of runs || []) {
    if (run.wcl_url && !run.wcl_metric_label) {
      // DPS filled by the insights query (same DamageDone table). Positive values only:
      // a cached null must not turn a pending row into n/a here.
      applyCachedWclMetrics(player, [run], specName, { ...LOG_PANEL_PREFER_DPS, positiveOnly: true });
    }
    if (run.wcl_url === null) {
      clearNoLogRunMetrics(run);
      if (!run.wcl_insights_resolved && !run.wcl_insights_ready) {
        attachInsightsToRun(run, null, specName, className);
      }
      continue;
    }
    if (abandonInsights && run.wcl_url === undefined) {
      attachInsightsToRun(run, null, specName, className);
      if (dropPendingMetrics && !run.wcl_url && run.wcl_metric_label === undefined) {
        run.wcl_metric_label = null;
      }
      continue;
    }
    if (abandonInsights && run.wcl_url && !run.wcl_insights_resolved && !run.wcl_insights_ready) {
      attachInsightsToRun(run, null, specName, className);
    }
    if (dropPendingMetrics && run.wcl_metric_label === undefined) {
      rehydrateRunMetricsFromCache(player, run, specName, LOG_PANEL_PREFER_DPS);
      if (run.wcl_metric_label === undefined && !run.wcl_url) {
        run.wcl_metric_label = null;
      }
    }
  }
}

function abandonLogPanelInsights(runs, player, specName) {
  finalizeLogPanelRuns(runs, player, specName, { abandonInsights: true });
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

async function attachInsightsForRuns(runs, player, specName, wclOpts = {}) {
  const pending = (runs || []).filter((run) => run?.wcl_url && !run.wcl_insights_ready);
  if (!pending.length) return;
  const concurrency = Number(wclOpts.insightsConcurrency) > 0 ? Number(wclOpts.insightsConcurrency) : 6;
  await mapWithConcurrency(pending, concurrency, (run) =>
    attachFightInsightsToRun(run, player, specName, wclOpts));

  const retryTimeoutMs = Number(wclOpts.insightsRetryTimeoutMs)
    || (Number(wclOpts.insightsTimeoutMs) > 0 ? Number(wclOpts.insightsTimeoutMs) + 2000 : 7000);
  for (const run of pending) {
    if (run.wcl_insights_ready || !run.wcl_url) continue;
    await attachFightInsightsToRun(run, player, specName, {
      ...wclOpts,
      insightsTimeoutMs: retryTimeoutMs,
      skipNegativeCache: true
    });
  }

  if (!wclOpts.abandonInsights) return;

  for (const run of pending) {
    if (!run.wcl_insights_ready && run.wcl_url) {
      attachInsightsToRun(run, null, specName, player?.className || '');
    }
  }
}

async function ensureLogPanelInsightsComplete(player, runs, specName, wclOpts = {}) {
  const maxPasses = Number(wclOpts.insightsMaxPasses) > 0 ? Number(wclOpts.insightsMaxPasses) : 4;
  const baseTimeout = Number(wclOpts.insightsTimeoutMs) || 20000;
  const concurrency = Number(wclOpts.insightsConcurrency) > 0 ? Number(wclOpts.insightsConcurrency) : 2;

  for (let pass = 0; pass < maxPasses; pass++) {
    const pending = (runs || []).filter((run) => run?.wcl_url && !run.wcl_insights_ready);
    if (!pending.length) break;
    const timeoutMs = baseTimeout + pass * 4000;
    await mapWithConcurrency(pending, concurrency, (run) =>
      attachFightInsightsToRun(run, player, specName, {
        ...wclOpts,
        insightsTimeoutMs: timeoutMs,
        skipNegativeCache: pass > 0 || Boolean(wclOpts.skipNegativeCache)
      }));
    if (isWclRateLimited()) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  }
}

function runsNeedEncounterRankMetrics(runs) {
  return (runs || []).some((run) =>
    run?.wcl_url && (
      run.wcl_metric_parse_stale
      || !run.wcl_metric_color
      || run.wcl_metric_rank_percent == null
    )
  );
}

async function ensureEncounterRankDpsColors(player, runs, extraRuns, specName, wclOpts = {}) {
  if (!runsNeedEncounterRankMetrics(runs) && !wclOpts.forceRefresh) return;
  await applyEncounterRankDpsForRunGroups(player, runs, extraRuns, specName, wclOpts);
  cacheLogPanelRunMetrics(player, runs);
}

async function prefetchWclReportsForPlayer(player, wclOpts = {}) {
  const slug = resolveWclRealmSlug(player?.realmSlug || player?.realm);
  if (!player?.name || !slug) return [];
  const timeoutMs = wclOpts.wclTimeoutMs;
  const baseOpts = {
    forceRefresh: Boolean(wclOpts.forceRefresh),
    timeoutMs
  };
  let reports = await fetchWclRecentReports(player.name, slug, undefined, baseOpts);
  if (!reports.length) {
    reports = await fetchWclRecentReports(player.name, slug, undefined, {
      forceRefresh: true,
      timeoutMs: Number(timeoutMs) > 0 ? Number(timeoutMs) + 3000 : undefined
    });
  }
  return reports;
}

async function enrichLogPanelRunUrls(player, runs, extraRuns, specName, wclOpts = {}) {
  const list = Array.isArray(runs) ? runs : [];
  const pending = list.filter((run) => run.wcl_url === undefined);
  if (!pending.length) return;

  const wclReports = await prefetchWclReportsForPlayer(player, wclOpts);
  const enrichOpts = { ...wclOpts, wclReports, specName };
  await enrichRunsWithWclUrls(player, list, enrichOpts);
}

async function buildWclLogPanelResponseInner(player, runs, extraRuns, specName, wclOpts = {}) {
  const opts = mergeLogPanelOpts(wclOpts);
  const list = Array.isArray(runs) ? runs : [];
  if (!list.length) return { rows: {}, pending: false };

  hydrateLogPanelRuns(player, list, specName, opts);
  const extra = Array.isArray(extraRuns) ? extraRuns : [];
  for (const run of list) {
    syncWclFightMetaFromUrl(run);
  }

  if (opts.colorsOnly) {
    await ensureEncounterRankDpsColors(player, list, extra, specName, {
      ...opts,
      rankingsTimeoutMs: Math.min(Number(opts.rankingsTimeoutMs) || 6000, 4000),
      forceRefresh: true
    });
    cacheLogPanelRunMetrics(player, list);
    return { rows: rowsFromRuns(list), pending: false };
  }

  if (opts.dpsOnly) {
    const className = player?.className || '';
    if (!isWclRateLimited()) {
      await enrichLogPanelRunUrls(player, list, extra, specName, opts);
    }
    for (const run of list) {
      if (run.wcl_url !== undefined) continue;
      run.wcl_url = null;
      clearNoLogRunMetrics(run);
      attachInsightsToRun(run, null, specName, className);
    }

    const rankingsTimeoutMs = Number(opts.rankingsTimeoutMs) || 12000;
    const rankingsConcurrency = Number(opts.rankingsConcurrency) || 4;
    await ensureEncounterRankDpsColors(player, list, extra, specName, {
      ...opts,
      rankingsTimeoutMs,
      rankingsConcurrency,
      forceRefresh: Boolean(opts.forceRefresh) && !isWclRateLimited()
    });

    const runOpts = {
      ...opts,
      metricTimeoutMs: Number(opts.metricTimeoutMs) || 6000
    };
    const metricBackfill = list.filter((run) => run?.wcl_url && !run?.wcl_metric_label);
    if (metricBackfill.length) {
      const metricConcurrency = Number(opts.insightsConcurrency) > 0
        ? Number(opts.insightsConcurrency)
        : 4;
      await mapWithConcurrency(metricBackfill, metricConcurrency, (run) =>
        ensureRunMetricLabel(run, player, specName, runOpts));
    }

    for (const run of list) {
      invalidateStaleRunInsights(run);
    }
    hydrateLogPanelInsights(player, list, specName, opts);

    const insightPending = list.filter((run) => run?.wcl_url && !run.wcl_insights_ready);
    if (insightPending.length) {
      await ensureLogPanelInsightsComplete(player, list, specName, {
        ...opts,
        insightsConcurrency: Math.max(Number(opts.insightsConcurrency) || 0, 6),
        insightsTimeoutMs: Number(opts.insightsTimeoutMs) || 12000,
        insightsMaxPasses: 2
      });
    }
    await retryMissingRunMetrics(player, list, specName, runOpts);
    applyWclRankingsHiddenFlags(player, list, specName);
    finalizeLogPanelRuns(list, player, specName, {
      abandonInsights: !logPanelRunsInsightsReady(list),
      abandonMetrics: false
    });

    cacheLogPanelRunMetrics(player, list);
    return { rows: rowsFromRuns(list), pending: false };
  }

  if (!isWclRateLimited()) {
    await enrichLogPanelRunUrls(player, list, extra, specName, opts);
  }

  const className = player?.className || '';
  for (const run of list) {
    if (run.wcl_url !== undefined) continue;
    run.wcl_url = null;
    clearNoLogRunMetrics(run);
    attachInsightsToRun(run, null, specName, className);
  }

  const rankingsTimeoutMs = Number(opts.rankingsTimeoutMs) || 12000;
  const rankingsConcurrency = Number(opts.rankingsConcurrency) || 4;
  const parallelInsights = Boolean(opts.parallelInsightsAndColors);

  await ensureEncounterRankDpsColors(player, list, extra, specName, {
    ...opts,
    rankingsTimeoutMs,
    rankingsConcurrency,
    skipFightKeyPercent: parallelInsights,
    forceRefresh: Boolean(opts.forceRefresh) && !isWclRateLimited()
  });

  const runOpts = {
    ...opts,
    insightsTimeoutMs: Number(opts.insightsTimeoutMs) || 8000,
    metricTimeoutMs: Number(opts.metricTimeoutMs) || 6000
  };

  const metricBackfill = list.filter((run) => run?.wcl_url && !run?.wcl_metric_label);
  if (metricBackfill.length) {
    const metricConcurrency = Number(opts.insightsConcurrency) > 0
      ? Number(opts.insightsConcurrency)
      : 4;
    await mapWithConcurrency(metricBackfill, metricConcurrency, (run) =>
      ensureRunMetricLabel(run, player, specName, runOpts));
  }

  for (const run of list) {
    invalidateStaleRunInsights(run);
  }
  hydrateLogPanelInsights(player, list, specName, opts);
  const concurrency = Number(opts.insightsConcurrency) > 0
    ? Number(opts.insightsConcurrency)
    : 4;
  const insightRuns = list.filter((run) => run?.wcl_url);
  if (parallelInsights && insightRuns.length) {
    await Promise.all([
      mapWithConcurrency(insightRuns, concurrency, (run) =>
        processLogPanelRun(run, player, specName, runOpts)),
      applyFightRankingsKeyPercentForRuns(insightRuns, player, specName, rankingsTimeoutMs, opts)
    ]);
  } else {
    await mapWithConcurrency(list, concurrency, (run) => processLogPanelRun(run, player, specName, runOpts));
  }

  if (opts.abandonInsights) {
    await ensureLogPanelInsightsComplete(player, list, specName, runOpts);
  } else {
    await retryMissingRunMetrics(player, list, specName, runOpts);
  }

  applyWclRankingsHiddenFlags(player, list, specName);
  finalizeLogPanelRuns(list, player, specName, {
    abandonInsights: Boolean(opts.abandonInsights),
    abandonMetrics: Boolean(opts.abandonInsights)
  });
  if (opts.abandonInsights) {
    abandonLogPanelInsights(list, player, specName);
  }
  cacheLogPanelRunMetrics(player, list);

  return { rows: rowsFromRuns(list), pending: false };
}



function prepareLogPanelTimedRunsFromCache(player, timedRuns, specName) {
  const list = Array.isArray(timedRuns) ? timedRuns : [];
  if (!list.length) return list;
  const className = player?.className || '';

  hydrateLogPanelRuns(player, list, specName, {});
  for (const run of list) {
    syncWclFightMetaFromUrl(run);
  }
  hydrateLogPanelInsights(player, list, specName, { skipNegativeCache: true });

  for (const run of list) {
    if (run.wcl_url && !run.wcl_metric_label) {
      rehydrateRunMetricsFromCache(player, run, specName, LOG_PANEL_PREFER_DPS);
    }
    if (run.wcl_url === null) {
      if (!run.wcl_insights_resolved && !run.wcl_insights_ready) {
        attachInsightsToRun(run, null, specName, className);
      }
      continue;
    }
    if (run.wcl_url && !run.wcl_insights_ready && runHasLogInsights(run)) {
      run.wcl_insights_ready = true;
      run.wcl_insights_resolved = true;
    }
  }

  finalizeLogPanelRuns(list, player, specName, { abandonInsights: false, abandonMetrics: false });

  for (const run of list) {
    if (!run.wcl_url) continue;
    if (run.wcl_metric_label === undefined) {
      rehydrateRunMetricsFromCache(player, run, specName, LOG_PANEL_PREFER_DPS);
    }
  }

  applyWclRankingsHiddenFlags(player, list, specName);
  return sortTimedRunsByRemaining(list);
}

async function prepareLogPanelTimedRuns(player, timedRuns, extraRuns, specName, wclOpts = {}) {
  const list = Array.isArray(timedRuns) ? timedRuns : [];
  const extra = Array.isArray(extraRuns) ? extraRuns : [];
  if (!list.length) return list;
  const className = player?.className || '';

  hydrateLogPanelRuns(player, list, specName, wclOpts);
  hydrateLogPanelRuns(player, extra, specName, wclOpts);

  const fetchOpts = {
    ...wclOpts,
    skipNegativeCache: true,
    abandonInsights: false,
    forceRefresh: Boolean(wclOpts.forceRefresh) && !isWclRateLimited(),
    wclTimeoutMs: Number(wclOpts.wclTimeoutMs) || 20000,
    insightsTimeoutMs: Number(wclOpts.insightsTimeoutMs) || 20000,
    insightsConcurrency: Number(wclOpts.insightsConcurrency) || 2,
    metricTimeoutMs: Number(wclOpts.metricTimeoutMs) || 12000,
    rankingsTimeoutMs: Number(wclOpts.rankingsTimeoutMs) || 20000,
    rankingsConcurrency: Number(wclOpts.rankingsConcurrency) || 1
  };

  await buildWclLogPanelResponseInner(player, list, extra, specName, fetchOpts);

  for (const run of list) {
    if (run?.wcl_url && !run?.wcl_metric_label) {
      await ensureRunMetricLabel(run, player, specName, fetchOpts);
    }
  }

  for (const run of list) {
    invalidateStaleRunInsights(run);
  }
  hydrateLogPanelInsights(player, list, specName, fetchOpts);
  await ensureLogPanelInsightsComplete(player, list, specName, fetchOpts);
  finalizeLogPanelRuns(list, player, specName, { abandonInsights: true });
  cacheLogPanelRunMetrics(player, list);

  for (const run of list) {
    if (run.wcl_url && !run.wcl_metric_label) {
      rehydrateRunMetricsFromCache(player, run, specName, fetchOpts);
    }
    if (run.wcl_url === undefined) {
      run.wcl_url = null;
      attachInsightsToRun(run, null, specName, className);
      clearNoLogRunMetrics(run);
    }
  }

  return sortTimedRunsByRemaining(list);
}

async function buildWclLogPanelResponse(player, runs, extraRuns, specName, wclOpts = {}) {
  const list = Array.isArray(runs) ? runs : [];
  if (!list.length) return { rows: {}, pending: false };

  const maxWaitMs = Number(wclOpts.maxWaitMs);
  if (!Number.isFinite(maxWaitMs) || maxWaitMs <= 0) {
    return buildWclLogPanelResponseInner(player, runs, extraRuns, specName, wclOpts);
  }

  let finished = false;
  const work = buildWclLogPanelResponseInner(player, runs, extraRuns, specName, wclOpts)
    .then((payload) => {
      finished = true;
      return payload;
    });

  const deadline = new Promise((resolve) => {
    setTimeout(async () => {
      if (finished) return;
      hydrateLogPanelRuns(player, list, specName, wclOpts);
      await enrichLogPanelRunUrls(player, list, extraRuns, specName, wclOpts);
      await ensureEncounterRankDpsColors(player, list, extraRuns, specName, {
        ...wclOpts,
        forceRefresh: true
      });
      for (const run of list) {
        invalidateStaleRunInsights(run);
      }
      await attachInsightsForRuns(list, player, specName, {
        ...wclOpts,
        insightsConcurrency: Math.max(Number(wclOpts.insightsConcurrency) || 0, 8)
      });
      finalizeLogPanelRuns(list, player, specName);
      cacheLogPanelRunMetrics(player, list);
      resolve({
        rows: rowsFromRuns(list),
        pending: !logPanelRunsInsightsReady(list)
      });
    }, maxWaitMs);
  });

  return Promise.race([work, deadline]);
}

const { runWithWclGlobalQueue } = require('./wcl-global-queue');

function logPanelRunsNeedLiveFetch(runs) {
  return (runs || []).some((run) => {
    if (run?.keystone_run_id == null) return false;
    if (run.wcl_url === undefined) return true;
    if (run.wcl_url === null) return false;
    if (!run.wcl_metric_label) return true;
    if (run.wcl_metric_parse_stale || !run.wcl_metric_color || run.wcl_metric_rank_percent == null) return true;
    if (!run.wcl_insights_ready && !run.wcl_insights_resolved) return true;
    return false;
  });
}

function logPanelRunsNeedFullLiveFetch(runs) {
  return (runs || []).some((run) => {
    if (run?.keystone_run_id == null) return false;
    if (run.wcl_url === undefined) return true;
    if (run.wcl_url === null) return false;
    if (!run.wcl_metric_label) return true;
    if (run.wcl_metric_parse_stale || !run.wcl_metric_color || run.wcl_metric_rank_percent == null) return true;
    return false;
  });
}

const CACHE_FIRST_LOG_PANEL_DEFAULTS = {
  rankingsConcurrency: 4,
  insightsConcurrency: 6,
  insightsMaxPasses: 3,
  wclTimeoutMs: 15000,
  insightsTimeoutMs: 12000,
  rankingsTimeoutMs: 12000,
  metricTimeoutMs: 10000,
  skipNegativeCache: false,
  maxSsrWaitMs: 14000,
  queueGapMs: 650
};

async function runInsightsOnlyFetch(player, list, specName, fetchOpts, className) {
  for (const run of list) {
    syncWclFightMetaFromUrl(run);
    invalidateStaleRunInsights(run);
  }
  hydrateLogPanelInsights(player, list, specName, fetchOpts);

  const insightOpts = {
    ...fetchOpts,
    insightsConcurrency: Math.max(Number(fetchOpts.insightsConcurrency) || 0, 6),
    insightsMaxPasses: Math.max(Number(fetchOpts.insightsMaxPasses) || 0, 3)
  };
  await ensureLogPanelInsightsComplete(player, list, specName, insightOpts);

  finalizeLogPanelRuns(list, player, specName, {
    abandonInsights: !logPanelRunsInsightsReady(list),
    abandonMetrics: false
  });
  cacheLogPanelRunMetrics(player, list);

  for (const run of list) {
    if (run.wcl_url === undefined) {
      run.wcl_url = null;
      attachInsightsToRun(run, null, specName, className);
      clearNoLogRunMetrics(run);
    }
  }
}

async function runCacheFirstLiveFetch(player, list, extra, specName, fetchOpts, className) {
  await buildWclLogPanelResponseInner(player, list, extra, specName, {
    ...fetchOpts,
    parallelInsightsAndColors: true
  });

  if (!logPanelRunsInsightsReady(list)) {
    await ensureLogPanelInsightsComplete(player, list, specName, fetchOpts);
  }

  finalizeLogPanelRuns(list, player, specName, {
    abandonInsights: !logPanelRunsInsightsReady(list),
    abandonMetrics: !logPanelRunsComplete(list)
  });
  cacheLogPanelRunMetrics(player, list);

  for (const run of list) {
    if (run.wcl_url && !run.wcl_metric_label) {
      rehydrateRunMetricsFromCache(player, run, specName, fetchOpts);
    }
    if (run.wcl_url === undefined) {
      run.wcl_url = null;
      attachInsightsToRun(run, null, specName, className);
      clearNoLogRunMetrics(run);
    }
  }
}

const LEAN_LOG_PANEL_DEFAULTS = {
  maxRuns: 5,
  rankingsConcurrency: 1,
  insightsConcurrency: 1,
  insightsMaxPasses: 1,
  wclTimeoutMs: 12000,
  insightsTimeoutMs: 10000,
  rankingsTimeoutMs: 10000,
  metricTimeoutMs: 8000,
  abandonInsights: true,
  skipNegativeCache: false
};

async function prepareLogPanelTimedRunsLean(player, timedRuns, extraRuns, specName, wclOpts = {}) {
  const opts = mergeLogPanelOpts({ ...LEAN_LOG_PANEL_DEFAULTS, ...wclOpts });
  const className = player?.className || '';
  const sorted = sortTimedRunsByRemaining(Array.isArray(timedRuns) ? timedRuns : []);
  const list = sorted.slice(0, Math.max(1, Number(opts.maxRuns) || 5));
  const extra = Array.isArray(extraRuns) ? extraRuns : [];

  if (!list.length) return [];

  return runWithWclGlobalQueue(async () => {
    hydrateLogPanelRuns(player, list, specName, opts);
    hydrateLogPanelInsights(player, list, specName, opts);

    for (const run of list) {
      syncWclFightMetaFromUrl(run);
    }

    const needsUrl = list.filter((run) => run.wcl_url === undefined);
    if (needsUrl.length && !isWclRateLimited()) {
      await enrichLogPanelRunUrls(player, list, extra, specName, opts);
    }

    if (!isWclRateLimited()) {
      await ensureEncounterRankDpsColors(player, list, extra, specName, {
        ...opts,
        forceRefresh: false
      });
    }

    const metricPending = list.filter((run) => run?.wcl_url && !run?.wcl_metric_label);
    for (const run of metricPending) {
      await ensureRunMetricLabel(run, player, specName, opts);
    }

    for (const run of list) {
      invalidateStaleRunInsights(run);
    }
    hydrateLogPanelInsights(player, list, specName, opts);

    const insightPending = list.filter((run) => run?.wcl_url && !run.wcl_insights_ready);
    for (const run of insightPending) {
      await attachFightInsightsToRun(run, player, specName, opts);
    }

    finalizeLogPanelRuns(list, player, specName, { abandonInsights: true, abandonMetrics: true });
    cacheLogPanelRunMetrics(player, list);

    for (const run of list) {
      if (run.wcl_url && !run.wcl_metric_label) {
        rehydrateRunMetricsFromCache(player, run, specName, opts);
      }
      if (run.wcl_url === undefined) {
        run.wcl_url = null;
        attachInsightsToRun(run, null, specName, className);
        clearNoLogRunMetrics(run);
      }
    }

    return sortTimedRunsByRemaining(list);
  }, { minGapMs: opts.queueGapMs || 650 });
}

async function prepareLogPanelTimedRunsCacheFirst(player, timedRuns, extraRuns, specName, wclOpts = {}) {
  const list = Array.isArray(timedRuns) ? timedRuns : [];
  const extra = Array.isArray(extraRuns) ? extraRuns : [];
  if (!list.length) return list;
  const className = player?.className || '';
  const opts = mergeLogPanelOpts({ ...CACHE_FIRST_LOG_PANEL_DEFAULTS, ...wclOpts });
  const forceRefresh = Boolean(opts.forceRefresh) && !isWclRateLimited();
  const cacheOpts = {
    skipNegativeCache: forceRefresh ? true : Boolean(opts.skipNegativeCache)
  };

  hydrateLogPanelRuns(player, list, specName, cacheOpts);
  hydrateLogPanelRuns(player, extra, specName, cacheOpts);
  for (const run of list) {
    syncWclFightMetaFromUrl(run);
    invalidateStaleRunInsights(run);
  }
  hydrateLogPanelInsights(player, list, specName, cacheOpts);

  if (!forceRefresh && !logPanelRunsNeedLiveFetch(list)) {
    finalizeLogPanelRuns(list, player, specName, { abandonInsights: false, abandonMetrics: false });
    return sortTimedRunsByRemaining(list);
  }

  const insightsOnlyRequest = Boolean(opts.insightsOnly);
  if (insightsOnlyRequest && !logPanelRunsInsightsReady(list)) {
    await runInsightsOnlyFetch(player, list, specName, mergeLogPanelOpts(opts), className);
    return sortTimedRunsByRemaining(list);
  }

  const fetchOpts = mergeLogPanelOpts({
    ...opts,
    skipNegativeCache: forceRefresh,
    abandonInsights: false,
    forceRefresh,
    wclTimeoutMs: Number(opts.wclTimeoutMs) || 20000,
    insightsTimeoutMs: Number(opts.insightsTimeoutMs) || 20000,
    insightsConcurrency: Number(opts.insightsConcurrency) || 2,
    metricTimeoutMs: Number(opts.metricTimeoutMs) || 12000,
    rankingsTimeoutMs: Number(opts.rankingsTimeoutMs) || 20000,
    rankingsConcurrency: Number(opts.rankingsConcurrency) || 1
  });

  const maxSsrWaitMs = Number(opts.maxSsrWaitMs);
  const insightsOnly = !logPanelRunsNeedFullLiveFetch(list) && !logPanelRunsInsightsReady(list);
  const runLiveFetch = insightsOnly
    ? () => runInsightsOnlyFetch(player, list, specName, fetchOpts, className)
    : () => runCacheFirstLiveFetch(player, list, extra, specName, fetchOpts, className);
  const liveFetch = opts.useGlobalQueue
    ? runWithWclGlobalQueue(runLiveFetch, { minGapMs: opts.queueGapMs || 650 })
    : runLiveFetch();

  if (Number.isFinite(maxSsrWaitMs) && maxSsrWaitMs > 0) {
    let timedOut = false;
    await Promise.race([
      liveFetch,
      new Promise((resolve) => {
        setTimeout(() => {
          timedOut = true;
          resolve();
        }, maxSsrWaitMs);
      })
    ]);
    if (timedOut) {
      finalizeLogPanelRuns(list, player, specName, { abandonInsights: true, abandonMetrics: true });
      cacheLogPanelRunMetrics(player, list);
    }
  } else {
    await liveFetch;
  }

  return sortTimedRunsByRemaining(list);
}

async function buildInsightsOnlyLogPanelResponse(player, runs, specName, wclOpts = {}) {
  const list = Array.isArray(runs) ? runs : [];
  if (!list.length) return { rows: {}, pending: false };
  const className = player?.className || '';
  const opts = mergeLogPanelOpts(wclOpts);
  hydrateLogPanelRuns(player, list, specName, opts);
  await runInsightsOnlyFetch(player, list, specName, opts, className);
  return { rows: rowsFromRuns(list), pending: false };
}

module.exports = {
  baseRowFromRun,
  hydrateLogPanelFromCache,
  hydrateLogPanelRuns,
  hydrateLogPanelInsights,
  prepareLogPanelTimedRunsFromCache,
  prepareLogPanelTimedRuns,
  prepareLogPanelTimedRunsCacheFirst,
  prepareLogPanelTimedRunsLean,
  CACHE_FIRST_LOG_PANEL_DEFAULTS,
  LEAN_LOG_PANEL_DEFAULTS,
  logPanelRunsNeedLiveFetch,
  logPanelRunsNeedFullLiveFetch,
  sortTimedRunsByRemaining,
  logPanelRunsComplete,
  logPanelRunsInsightsReady,
  finalizeLogPanelRuns,
  retryMissingRunMetrics,
  abandonLogPanelInsights,
  buildWclLogPanelResponse,
  buildInsightsOnlyLogPanelResponse
};
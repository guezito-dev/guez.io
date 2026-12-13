const { AsyncLocalStorage } = require('async_hooks');
const { estimateQueryPoints, classifyWclQuery } = require('./wcl-api-usage');

const benchStorage = new AsyncLocalStorage();

function emptyBenchRow(meta = {}) {
  return {
    mode: meta.mode || 'unknown',
    name: meta.name || '',
    realmSlug: meta.realmSlug || '',
    points: 0,
    calls: 0,
    byKind: {},
    startedAt: Date.now(),
    finishedAt: null,
    durationMs: null,
    timedRunsTotal: 0,
    runsProcessed: 0,
    runsWithUrl: 0,
    runsInsightsReady: 0,
    error: null
  };
}

function finishBenchRow(row) {
  row.finishedAt = Date.now();
  row.durationMs = row.finishedAt - row.startedAt;
  return row;
}

async function runWithWclBenchTracking(meta, fn) {
  const row = emptyBenchRow(meta);
  return benchStorage.run(row, async () => {
    try {
      const result = await fn(row);
      finishBenchRow(row);
      return { result, usage: { ...row } };
    } catch (err) {
      row.error = err?.message || String(err);
      finishBenchRow(row);
      throw err;
    }
  });
}

function recordWclBenchGraphqlCall(query) {
  const row = benchStorage.getStore();
  if (!row) return;
  const points = estimateQueryPoints(query);
  const kind = classifyWclQuery(query);
  row.points += points;
  row.calls += 1;
  row.byKind[kind] = (row.byKind[kind] || 0) + 1;
}

function summarizeRunsForBench(runs) {
  const list = Array.isArray(runs) ? runs : [];
  return {
    runsProcessed: list.length,
    runsWithUrl: list.filter((r) => r?.wcl_url).length,
    runsInsightsReady: list.filter((r) => r?.wcl_insights_ready || r?.wcl_insights_resolved).length
  };
}

module.exports = {
  runWithWclBenchTracking,
  recordWclBenchGraphqlCall,
  summarizeRunsForBench
};
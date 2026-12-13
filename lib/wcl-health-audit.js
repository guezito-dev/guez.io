const https = require('https');
const { wclGraphql } = require('./wcl-run-url');
const { wclResponseRateLimited, isWclRateLimited } = require('./wcl-rate-limit');
const { resolveWclRealmSlug } = require('./wcl-realm-slug');

const DEFAULT_PROBE_TIMEOUT_MS = 15000;
const SLOW_MS = 4000;
const VERY_SLOW_MS = 10000;

function latencyBand(ms, ok) {
  if (!ok) return 'fail';
  if (ms >= VERY_SLOW_MS) return 'very_slow';
  if (ms >= SLOW_MS) return 'slow';
  if (ms >= 1500) return 'ok';
  return 'fast';
}

function probeWebsite(timeoutMs = 8000) {
  const started = Date.now();
  return new Promise((resolve) => {
    const req = https.request({
      hostname: 'www.warcraftlogs.com',
      path: '/',
      method: 'HEAD',
      timeout: timeoutMs
    }, (res) => {
      res.resume();
      const ms = Date.now() - started;
      resolve({
        ok: res.statusCode > 0 && res.statusCode < 500,
        ms,
        detail: 'HTTP ' + res.statusCode
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, ms: Date.now() - started, detail: 'timeout' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, ms: Date.now() - started, detail: err?.message || 'error' });
    });
    req.end();
  });
}

async function probeRateLimit(timeoutMs) {
  const started = Date.now();
  const result = await wclGraphql(
    'query { rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }',
    {},
    { timeoutMs, refreshToken: false }
  );
  const ms = Date.now() - started;
  if (wclResponseRateLimited(result)) {
    return { ok: false, ms, detail: '429 rate limited', rateLimited: true };
  }
  const data = result?.data?.rateLimitData;
  if (!data) return { ok: false, ms, detail: 'no data' };
  return {
    ok: true,
    ms,
    detail: data.pointsSpentThisHour + '/' + data.limitPerHour + ' pts'
  };
}

async function probeRecentReports(playerName, realmSlug, timeoutMs) {
  const slug = resolveWclRealmSlug(realmSlug);
  const started = Date.now();
  const result = await wclGraphql(
    `query ($name: String!, $slug: String!, $limit: Int!) {
      characterData {
        character(name: $name, serverSlug: $slug, serverRegion: "EU") {
          recentReports(limit: $limit) { data { code startTime } }
        }
      }
    }`,
    { name: playerName, slug, limit: 1 },
    { timeoutMs }
  );
  const ms = Date.now() - started;
  if (wclResponseRateLimited(result)) {
    return { ok: false, ms, detail: '429 rate limited', rateLimited: true };
  }
  const reports = result?.data?.characterData?.character?.recentReports?.data || [];
  if (!reports.length) return { ok: false, ms, detail: 'no reports' };
  return { ok: true, ms, detail: reports.length + ' report(s), latest ' + reports[0].code };
}

async function probeReportRankings(reportCode, fightId, timeoutMs) {
  const started = Date.now();
  const result = await wclGraphql(
    `query ($code: String!, $fight: Int!) {
      reportData {
        report(code: $code) {
          rankings(fightIDs: [$fight])
        }
      }
    }`,
    { code: reportCode, fight: Number(fightId) },
    { timeoutMs }
  );
  const ms = Date.now() - started;
  if (wclResponseRateLimited(result)) {
    return { ok: false, ms, detail: '429 rate limited', rateLimited: true };
  }
  const rankings = result?.data?.reportData?.report?.rankings;
  if (!rankings) return { ok: false, ms, detail: 'no rankings payload' };
  return { ok: true, ms, detail: reportCode + '#fight=' + fightId };
}

async function probeReportDeaths(reportCode, fightId, timeoutMs) {
  const started = Date.now();
  const result = await wclGraphql(
    `query ($code: String!, $fight: Int!) {
      reportData {
        report(code: $code) {
          events(fightIDs: [$fight], limit: 50, dataType: Deaths) { data }
        }
      }
    }`,
    { code: reportCode, fight: Number(fightId) },
    { timeoutMs }
  );
  const ms = Date.now() - started;
  if (wclResponseRateLimited(result)) {
    return { ok: false, ms, detail: '429 rate limited', rateLimited: true };
  }
  const events = result?.data?.reportData?.report?.events;
  if (!events) return { ok: false, ms, detail: 'no events payload' };
  const count = Array.isArray(events.data) ? events.data.length : 0;
  return { ok: true, ms, detail: count + ' death event(s)' };
}

function buildVerdict(probes, { rateLimitedActive = false } = {}) {
  const anyRateLimited = rateLimitedActive || probes.some((p) => p.rateLimited);
  const failed = probes.filter((p) => !p.ok);
  const slow = probes.filter((p) => p.ok && (p.band === 'slow' || p.band === 'very_slow'));
  const verySlow = probes.filter((p) => p.ok && p.band === 'very_slow');
  const website = probes.find((p) => p.id === 'website');
  const apiProbes = probes.filter((p) => p.id !== 'website');
  const apiSlow = apiProbes.filter((p) => !p.ok || p.band === 'slow' || p.band === 'very_slow');
  const apiAvg = apiProbes.length
    ? Math.round(apiProbes.reduce((sum, p) => sum + p.ms, 0) / apiProbes.length)
    : 0;

  if (anyRateLimited) {
    return {
      level: 'rate_limited',
      title: 'Quota WCL saturé',
      summary: 'Warcraft Logs renvoie un rate limit (429). Les lenteurs viennent probablement de WCL ou du quota API, pas du cache guez.io.',
      likelyCause: 'wcl'
    };
  }

  if (failed.length >= 2 || verySlow.length >= 2) {
    const siteSlow = website && (!website.ok || website.band === 'slow' || website.band === 'very_slow');
    return {
      level: 'degraded',
      title: siteSlow ? 'WCL infrastructure dégradée' : 'API WCL très lente',
      summary: siteSlow
        ? 'Le site et l\'API Warcraft Logs répondent lentement ou échouent. Les spinners / n/a sur guez.io sont très probablement côté WCL.'
        : 'Plusieurs appels API WCL dépassent ' + (VERY_SLOW_MS / 1000) + ' s ou échouent. Probable origine WCL.',
      likelyCause: 'wcl'
    };
  }

  if (slow.length >= 2 || (website && !website.ok) || apiAvg >= SLOW_MS) {
    return {
      level: 'slow',
      title: 'WCL ralenti',
      summary: 'Latence élevée sur WCL (' + apiAvg + ' ms en moyenne API). guez.io peut afficher des chargements longs tant que WCL reste lent.',
      likelyCause: 'wcl'
    };
  }

  if (failed.length === 1 || slow.length === 1) {
    return {
      level: 'mixed',
      title: 'Léger ralentissement',
      summary: 'Un seul probe est lent ou en échec. Surveille si les lenteurs persistent sur plusieurs persos.',
      likelyCause: 'unknown'
    };
  }

  return {
    level: 'healthy',
    title: 'WCL réactif',
    summary: 'Les probes API et le site WCL répondent vite (' + apiAvg + ' ms en moyenne API). Si guez.io rame encore, cherche plutôt côté cache froid ou pipeline guez.io.',
    likelyCause: 'guez'
  };
}

async function runWclHealthAudit({
  playerName,
  realmSlug,
  reportCode = null,
  fightId = null,
  timeoutMs = DEFAULT_PROBE_TIMEOUT_MS
} = {}) {
  const startedAt = Date.now();
  const probes = [];

  async function runProbe(id, label, fn) {
    const t0 = Date.now();
    try {
      const raw = await fn();
      const ms = raw?.ms ?? (Date.now() - t0);
      const probe = {
        id,
        label,
        ms,
        ok: Boolean(raw?.ok),
        detail: String(raw?.detail || ''),
        band: latencyBand(ms, Boolean(raw?.ok)),
        rateLimited: Boolean(raw?.rateLimited)
      };
      probes.push(probe);
      return probe;
    } catch (err) {
      const ms = Date.now() - t0;
      probes.push({
        id,
        label,
        ms,
        ok: false,
        detail: err?.message || 'error',
        band: 'fail',
        rateLimited: false
      });
    }
  }

  await runProbe('website', 'Site warcraftlogs.com', () => probeWebsite(Math.min(timeoutMs, 10000)));
  await runProbe('rate_limit', 'API quota (GraphQL)', () => probeRateLimit(timeoutMs));

  if (playerName && realmSlug) {
    await runProbe('recent_reports', 'Rapports récents perso', () =>
      probeRecentReports(playerName, realmSlug, timeoutMs));
  }

  if (reportCode && fightId) {
    await runProbe('rankings', 'Rankings M+ (GraphQL)', () =>
      probeReportRankings(reportCode, fightId, timeoutMs));
    await runProbe('deaths', 'Events Deaths (GraphQL)', () =>
      probeReportDeaths(reportCode, fightId, timeoutMs));
  }

  const verdict = buildVerdict(probes, { rateLimitedActive: isWclRateLimited() });

  return {
    ranAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    playerName: playerName || null,
    realmSlug: realmSlug || null,
    reportCode: reportCode || null,
    fightId: fightId != null ? Number(fightId) : null,
    probes,
    verdict,
    thresholds: { slowMs: SLOW_MS, verySlowMs: VERY_SLOW_MS }
  };
}

module.exports = {
  runWclHealthAudit,
  DEFAULT_PROBE_TIMEOUT_MS
};
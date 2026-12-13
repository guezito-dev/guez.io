'use strict';
/**
 * 2026-10-25: at equal timed key level, the « Timed keys » line of a dungeon is the run
 * Raider.io which has the highest DPS Warcraft Logs (request from 2026-10-25, case
 * Guez-Vol'jin KR +21: 297K displayed while another +21 timed was 305K).
 * 
 * - Only changes the CHOICE of the run (the whole line comes from this run: time, date,
 *   Rio score, link, DPS, Parse %, deaths, Def %). We never mix two fights
 *   (PLAYER_LOG_PANEL_REQUIREMENTS.md rule 2 unchanged).
 * - The highest level remains priority (a +21 remains ahead of a +20 at more DPS).
 * - DPS = `amount` of the WCL encounterRankings cache already present (cacheOnly, 0 WCL requests),
 *   matched to each Rio run by level + duration ±2.5 s (matchRunToEncounterRank).
 * - The line is only replaced if its own DPS AND that of the candidate are known and that
 *   the candidate is strictly superior. Without cache / without log: we keep the selection
 *   existing (most recent run, or WCL rule 1b run).
 * - 2026-10-29 (case Guez BV +22, 408K displayed instead of 437K):
 *   a) the line is almost always the MOST RECENT run, whose fight is not yet
 *      in rankings cache → DPS unknown → no replacement. If `canFetchLive()` the
 *      allows (user metrics, quota not paused), A normal reading rankings
 *      (fresh cache < 30 min otherwise WCL, same request as the logs panel then makes).
 *   b) Raider.io only gives the last 10 runs + 1 best per dungeon: the run to the best
 *      DPS can come out of the pool. A timed WCL fight (medal + duration <= timer), same level,
 *      of the season, absent from the Rio pool, with strictly higher DPS becomes the line
 *      (constructed like a rule 1b line: everything comes from THIS fight, Rio score null).
 */
const { fetchEncounterRankings, encounterIdForRun, matchRunToEncounterRank } = require('./wcl-encounter-rankings');
const { buildPendingRun, rioPoolHasRun, MEDAL_UPGRADES } = require('./wcl-pending-runs');
const { cacheLogPanelRunMetrics } = require('./wcl-run-url');
const { activeSeasonStartMs } = require('./player-profile');

const LIVE_RANKINGS_TIMEOUT_MS = 5000;
const LIVE_RANKINGS_BUDGET_MS = 8000; // total cap per page (sequential queries)

function dungeonNameKey(run) {
  return String(run?.dungeon || run?.dungeonName || run?.short_name || '').trim().toLowerCase();
}

function rowDps(row, rankings) {
  if (row?.wcl_pending_rio) {
    const amount = Number(row.wcl_rank_amount);
    return Number.isFinite(amount) && amount > 0 ? amount : null;
  }
  const rank = matchRunToEncounterRank(row, rankings);
  const amount = Number(rank?.amount);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

// Fight WCL timed, same level, absent from the Rio pool, at the highest DPS (> minDps).
function bestWclOnlyFight(row, rankings, rioPool, minDps, seasonStartMs) {
  const parMs = Number(row?.par_time_ms);
  if (!Number.isFinite(parMs) || parMs <= 0) return null;
  const level = Number(row?.mythic_level);
  const key = dungeonNameKey(row);
  let best = null;
  for (const rank of rankings?.ranks || []) {
    const medal = String(rank?.medal || '').toLowerCase();
    const durationMs = Number(rank?.duration);
    const startMs = Number(rank?.startTime);
    const dps = Number(rank?.amount);
    if (!MEDAL_UPGRADES[medal] || Number(rank?.bracketData) !== level) continue;
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > parMs) continue;
    if (!Number.isFinite(startMs) || startMs <= 0 || startMs < seasonStartMs) continue;
    if (!rank?.report?.code || !Number.isFinite(Number(rank.report.fightID))) continue;
    if (!Number.isFinite(dps) || dps <= minDps || (best && dps <= best.dps)) continue;
    const endMs = startMs + durationMs;
    if (rioPoolHasRun(rioPool, key, level, durationMs, endMs)) continue;
    best = { dps, cand: { rank, level, durationMs, endMs, medal } };
  }
  return best;
}

/**
 * @param {{name:string, realmSlug:string}} player
 * @param {object[]} timedRuns lines displayed (one per dungeon)
 * @param {object[]} timedPool runs Rio enriched times (best + recent) to choose from
 * @param {string} specName same cache key as logs panel
 * @returns {Promise<{runs: object[], swapped: object[]}>}
 */
async function applyBestDpsTimedRunSelection(player, timedRuns, timedPool, specName, { canFetchLive = null } = {}) {
  const list = Array.isArray(timedRuns) ? timedRuns : [];
  if (!list.length || !player?.name || !player?.realmSlug) return { runs: list, swapped: [] };
  const rioPool = (Array.isArray(timedPool) ? timedPool : []).filter(Boolean);
  const pool = rioPool.filter((run) => Number(run.num_keystone_upgrades) >= 1);
  const seasonStartMs = activeSeasonStartMs();
  let liveAllowed = null;
  const liveDeadline = Date.now() + LIVE_RANKINGS_BUDGET_MS;
  const wclOnly = [];
  const out = [];
  const swapped = [];
  for (const row of list) {
    let next = row;
    try {
      const encounterId = encounterIdForRun(row);
      const level = Number(row?.mythic_level);
      const key = dungeonNameKey(row);
      if (encounterId && Number.isFinite(level) && key) {
        let rankings = await fetchEncounterRankings(player.name, player.realmSlug, encounterId, {
          specName,
          metric: 'dps',
          cacheOnly: true
        });
        let currentDps = rankings ? rowDps(row, rankings) : null;
        // Live request only if there is a possible competitor (other Rio run timed the same
        // level, or fight WCL timed at the same level already in cache): otherwise nothing to compare.
        const hasRival = pool.some((run) => run !== row && dungeonNameKey(run) === key
          && Number(run.mythic_level) === level && String(run.keystone_run_id) !== String(row.keystone_run_id))
          || (rankings?.ranks || []).some((rank) => Number(rank?.bracketData) === level
            && MEDAL_UPGRADES[String(rank?.medal || '').toLowerCase()]);
        if (currentDps == null && hasRival && typeof canFetchLive === 'function') {
          if (liveAllowed == null) liveAllowed = await canFetchLive().catch(() => false) === true;
          if (liveAllowed && Date.now() < liveDeadline) {
            rankings = await fetchEncounterRankings(player.name, player.realmSlug, encounterId, {
              specName,
              metric: 'dps',
              timeoutMs: LIVE_RANKINGS_TIMEOUT_MS
            });
            currentDps = rankings ? rowDps(row, rankings) : null;
          }
        }
        if (currentDps != null) {
          let best = null;
          const seen = new Set();
          for (const run of pool) {
            if (run === row) continue;
            if (dungeonNameKey(run) !== key || Number(run.mythic_level) !== level) continue;
            const id = run.keystone_run_id != null ? String(run.keystone_run_id) : '';
            if (id && (seen.has(id) || id === String(row.keystone_run_id))) continue;
            if (id) seen.add(id);
            const rank = matchRunToEncounterRank(run, rankings);
            const dps = Number(rank?.amount);
            if (!Number.isFinite(dps) || dps <= currentDps) continue;
            if (!best || dps > best.dps) best = { run, dps };
          }
          const wcl = bestWclOnlyFight(row, rankings, rioPool, best ? best.dps : currentDps, seasonStartMs);
          if (wcl) {
            next = buildPendingRun(row, wcl.cand);
            swapped.push(next);
            wclOnly.push(next);
          } else if (best) {
            // Copy: the run can be shared with « Recent timed keys »; the mutations
            // of the line (WCL link, metrics) should not change this table.
            next = { ...best.run };
            swapped.push(next);
          }
        }
      }
    } catch {
      next = row;
    }
    out.push(next);
  }
  if (wclOnly.length) {
    // Like rule 1b: POST /wcl-log-panel does not return DPS/Parse of these lines.
    try { cacheLogPanelRunMetrics(player, wclOnly.filter((r) => r.wcl_metric_label)); } catch { /* ignore */ }
  }
  return { runs: out, swapped };
}

module.exports = { applyBestDpsTimedRunSelection };

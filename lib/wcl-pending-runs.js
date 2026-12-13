'use strict';
/**
 * 2026-10-09 (option A) : run timée vue sur Warcraft Logs mais pas encore sur Raider.io.
 *
 * Pour chaque ligne de « Timed keys » (une par donjon, choisie par pickDisplayedTimedRuns
 * dans les runs Raider.io), on regarde le cache WCL encounterRankings DÉJÀ présent
 * (lecture cache-only, allowStale, jamais de requête réseau WCL ici) :
 *   - candidat = fight WCL timé de façon certaine : médaille bronze/silver/gold
 *     (none = dépassé) ET durée <= timer Raider.io du donjon (par_time_ms de la ligne) ;
 *     sans timer connu → pas de candidat ;
 *   - absent de Raider.io : aucune run Rio du même donjon au même niveau avec une durée
 *     à ±2,5 s (même tolérance que matchRunToEncounterRank) ou une date de fin à ±15 min ;
 *   - de la saison active (startTime >= début de saison) ;
 *   - niveau plus haut que la ligne, ou même niveau et plus récent.
 * Le meilleur candidat (niveau, puis plus récent) remplace la ligne. Tout vient de CE fight :
 * durée/temps restant, date, lien, DPS (amount), Parse % (rankPercent/todayPercent) et
 * couleur ; morts / Def % sont calculés ensuite par le pipeline normal sur ce même fight.
 * Score Raider.io : null (WCL ne donne pas le score Rio ; on n'invente rien).
 * Upgrades : seuils 0,8 / 0,6 du timer, recoupés avec la médaille WCL ; en cas de
 * désaccord on garde la plus petite valeur (jamais d'étoile surévaluée).
 * Quand Raider.io ingère la run (même durée), le candidat est exclu → la ligne
 * redevient naturellement la run Rio (même fight), sans doublon.
 */
const { fetchEncounterRankings, encounterIdForRun } = require('./wcl-encounter-rankings');
const { buildWclReportFightUrl, cacheLogPanelRunMetrics } = require('./wcl-run-url');
const { wclParseColorForPercent, wclRankPercentFromEntry } = require('./wcl-parse-color');
const { formatWclMetric } = require('./wcl-fight-metrics');
const { enrichTimedRun, activeSeasonStartMs } = require('./player-profile');

const DURATION_MATCH_TOLERANCE_MS = 2500;
const END_TIME_MATCH_TOLERANCE_MS = 15 * 60 * 1000;
const RECENT_TOLERANCE_MS = 60 * 1000;
const MEDAL_UPGRADES = { bronze: 1, silver: 2, gold: 3 };

function dungeonNameKey(run) {
  return String(run?.dungeon || run?.dungeonName || run?.short_name || '').trim().toLowerCase();
}

function runEndMs(run) {
  const t = new Date(run?.completed_at || run?.completedAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function upgradesFromTimer(durationMs, parMs) {
  const ratio = durationMs / parMs;
  if (ratio <= 0.6) return 3;
  if (ratio <= 0.8) return 2;
  return 1;
}

function rankFightKey(rank) {
  const code = rank?.report?.code;
  const fight = Number(rank?.report?.fightID);
  return code && Number.isFinite(fight) ? `${code}#${fight}` : null;
}

function rowFightKey(run) {
  if (run?.wcl_report_code && run?.wcl_fight_id) return `${run.wcl_report_code}#${Number(run.wcl_fight_id)}`;
  const m = /reports\/([A-Za-z0-9]+)#fight=(\d+)/.exec(String(run?.wcl_url || ''));
  return m ? `${m[1]}#${Number(m[2])}` : null;
}

function rioPoolHasRun(rioPool, dungeonKey, level, durationMs, endMs) {
  for (const rio of rioPool) {
    if (dungeonNameKey(rio) !== dungeonKey) continue;
    if (Number(rio?.mythic_level) !== level) continue;
    const clear = Number(rio?.clear_time_ms);
    if (Number.isFinite(clear) && Math.abs(clear - durationMs) <= DURATION_MATCH_TOLERANCE_MS) return true;
    const end = runEndMs(rio);
    if (end && Math.abs(end - endMs) <= END_TIME_MATCH_TOLERANCE_MS) return true;
  }
  return false;
}

function pendingCandidateForRow(row, rankings, rioPool, seasonStartMs) {
  const parMs = Number(row?.par_time_ms);
  if (!Number.isFinite(parMs) || parMs <= 0) return null;
  const rowLevel = Number(row?.mythic_level) || 0;
  const rowEnd = runEndMs(row);
  const dungeonKey = dungeonNameKey(row);
  const ownFight = rowFightKey(row);
  let best = null;
  for (const rank of rankings?.ranks || []) {
    const medal = String(rank?.medal || '').toLowerCase();
    if (!MEDAL_UPGRADES[medal]) continue;
    const level = Number(rank?.bracketData);
    const durationMs = Number(rank?.duration);
    const startMs = Number(rank?.startTime);
    if (!Number.isFinite(level) || level <= 0) continue;
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > parMs) continue;
    if (!Number.isFinite(startMs) || startMs <= 0 || startMs < seasonStartMs) continue;
    if (!rankFightKey(rank) || rankFightKey(rank) === ownFight) continue;
    const endMs = startMs + durationMs;
    if (level < rowLevel) continue;
    if (level === rowLevel && !(endMs > rowEnd + RECENT_TOLERANCE_MS)) continue;
    if (rioPoolHasRun(rioPool, dungeonKey, level, durationMs, endMs)) continue;
    if (!best || level > best.level || (level === best.level && endMs > best.endMs)) {
      best = { rank, level, durationMs, endMs, medal };
    }
  }
  return best;
}

function buildPendingRun(row, cand) {
  const { rank, level, durationMs, endMs, medal } = cand;
  const parMs = Number(row.par_time_ms);
  const byTimer = upgradesFromTimer(durationMs, parMs);
  const byMedal = MEDAL_UPGRADES[medal];
  const code = rank.report.code;
  const fightId = Number(rank.report.fightID);
  const run = {
    dungeon: row.dungeon,
    short_name: row.short_name,
    map_challenge_mode_id: row.map_challenge_mode_id,
    zone_id: row.zone_id,
    zone_expansion_id: row.zone_expansion_id,
    icon_url: row.icon_url,
    background_image_url: row.background_image_url,
    mythic_level: level,
    completed_at: new Date(endMs).toISOString(),
    clear_time_ms: durationMs,
    par_time_ms: parMs,
    num_keystone_upgrades: Math.min(byTimer, byMedal),
    score: null,
    affixes: [],
    url: null,
    keystone_run_id: `wcl-${code}-${fightId}`,
    wcl_pending_rio: true,
    wcl_url: buildWclReportFightUrl(code, fightId),
    wcl_report_code: code,
    wcl_fight_id: fightId
  };
  const amount = Math.round(Number(rank.amount));
  if (Number.isFinite(amount) && amount > 0) {
    run.wcl_rank_amount = Number(rank.amount);
    run.wcl_metric_label = formatWclMetric(amount, 'DPS');
  }
  const percent = wclRankPercentFromEntry(rank);
  if (percent != null) {
    run.wcl_metric_rank_percent = percent;
    run.wcl_metric_rank_percent_metric = 'parse';
    run.wcl_metric_color = wclParseColorForPercent(percent);
    run.wcl_metric_parse_stale = false;
  }
  return enrichTimedRun(run);
}

/**
 * @param {{name:string, realmSlug:string, className?:string}} player
 * @param {object[]} timedRuns lignes affichées (Raider.io)
 * @param {object[]} rioPool toutes les runs Raider.io connues (best + recent, timées ou non)
 * @param {string} specName spé utilisée pour le cache rankings (même clé que le panneau logs)
 * @returns {Promise<object[]>} nouvelle liste (mêmes objets sauf lignes remplacées)
 */
async function applyWclPendingTimedRuns(player, timedRuns, rioPool, specName, { persistMetrics = true } = {}) {
  const list = Array.isArray(timedRuns) ? timedRuns : [];
  if (!list.length || !player?.name || !player?.realmSlug) return list;
  const pool = Array.isArray(rioPool) ? rioPool.filter(Boolean) : [];
  const seasonStartMs = activeSeasonStartMs();
  const out = [];
  const swapped = [];
  for (const row of list) {
    let next = row;
    try {
      const encounterId = encounterIdForRun(row);
      if (encounterId) {
        const rankings = await fetchEncounterRankings(player.name, player.realmSlug, encounterId, {
          specName,
          metric: 'dps',
          cacheOnly: true
        });
        const cand = rankings ? pendingCandidateForRow(row, rankings, pool, seasonStartMs) : null;
        if (cand) {
          next = buildPendingRun(row, cand);
          swapped.push(next);
        }
      }
    } catch {
      next = row;
    }
    out.push(next);
  }
  if (persistMetrics && swapped.length) {
    // Le POST /wcl-log-panel ne renvoie pas DPS/Parse : on les met dans le cache
    // run-url (clé keystone_run_id) pour éviter un refetch rankings côté API.
    try { cacheLogPanelRunMetrics(player, swapped.filter((r) => r.wcl_metric_label)); } catch { /* ignore */ }
  }
  return out;
}

module.exports = { applyWclPendingTimedRuns, pendingCandidateForRow, buildPendingRun, rioPoolHasRun, MEDAL_UPGRADES };

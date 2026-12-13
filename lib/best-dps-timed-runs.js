'use strict';
/**
 * 2026-10-25 : à niveau de clé timé égal, la ligne « Timed keys » d'un donjon est la run
 * Raider.io qui a le DPS Warcraft Logs le plus élevé (demande du 2026-10-25, cas
 * Guez-Vol'jin KR +21 : 297K affiché alors qu'une autre +21 timée faisait 305K).
 *
 * - Ne change que le CHOIX de la run (toute la ligne vient de cette run : temps, date,
 *   score Rio, lien, DPS, Parse %, morts, Def %). On ne mélange jamais deux fights
 *   (PLAYER_LOG_PANEL_REQUIREMENTS.md règle 2 inchangée).
 * - Le niveau le plus haut reste prioritaire (une +21 reste devant une +20 à plus de DPS).
 * - DPS = `amount` du cache WCL encounterRankings déjà présent (cacheOnly, 0 requête WCL),
 *   apparié à chaque run Rio par niveau + durée ±2,5 s (matchRunToEncounterRank).
 * - On ne remplace la ligne que si son propre DPS ET celui du candidat sont connus et que
 *   le candidat est strictement supérieur. Sans cache / sans log : on garde la sélection
 *   existante (run la plus récente, ou run WCL règle 1b).
 * - 2026-10-29 (cas Guez BV +22, 408K affiché au lieu de 437K) :
 *   a) la ligne est presque toujours la run la PLUS RÉCENTE, dont le fight n'est pas encore
 *      dans le cache rankings → DPS inconnu → aucun remplacement. Si `canFetchLive()` le
 *      permet (utilisateur métriques, quota non en pause), UNE lecture rankings normale
 *      (cache frais < 30 min sinon WCL, même requête que le panneau logs fait ensuite).
 *   b) Raider.io ne donne que les 10 dernières runs + 1 best par donjon : la run au meilleur
 *      DPS peut sortir du pool. Un fight WCL timé (médaille + durée <= timer), même niveau,
 *      de la saison, absent du pool Rio, au DPS strictement supérieur devient la ligne
 *      (construite comme une ligne règle 1b : tout vient de CE fight, score Rio null).
 */
const { fetchEncounterRankings, encounterIdForRun, matchRunToEncounterRank } = require('./wcl-encounter-rankings');
const { buildPendingRun, rioPoolHasRun, MEDAL_UPGRADES } = require('./wcl-pending-runs');
const { cacheLogPanelRunMetrics } = require('./wcl-run-url');
const { activeSeasonStartMs } = require('./player-profile');

const LIVE_RANKINGS_TIMEOUT_MS = 5000;
const LIVE_RANKINGS_BUDGET_MS = 8000; // plafond total par page (requêtes séquentielles)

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

// Fight WCL timé, même niveau, absent du pool Rio, au DPS le plus élevé (> minDps).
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
 * @param {object[]} timedRuns lignes affichées (une par donjon)
 * @param {object[]} timedPool runs Rio timées enrichies (best + recent) parmi lesquelles choisir
 * @param {string} specName même clé de cache que le panneau logs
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
        // Requête live seulement s'il existe un concurrent possible (autre run Rio timée de même
        // niveau, ou fight WCL timé de même niveau déjà en cache) : sinon rien à comparer.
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
            // Copie : la run peut être partagée avec « Recent timed keys » ; les mutations
            // de la ligne (lien WCL, métriques) ne doivent pas changer ce tableau.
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
    // Comme la règle 1b : le POST /wcl-log-panel ne renvoie pas DPS/Parse de ces lignes.
    try { cacheLogPanelRunMetrics(player, wclOnly.filter((r) => r.wcl_metric_label)); } catch { /* ignore */ }
  }
  return { runs: out, swapped };
}

module.exports = { applyBestDpsTimedRunSelection };

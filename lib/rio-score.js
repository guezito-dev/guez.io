const { fetchJson } = require('./fetch-json');

const { SEASON } = require('../config/seasons');

let cachedTiers = null;
let cachedAt = 0;
let cachedCutoffs = null;
let cachedCutoffsAt = 0;
const CACHE_MS = 60 * 60 * 1000;
const RIO_TIERS_FALLBACK = [{ score: 0, rgbHex: '#ffffff' }];

function isValidRioTiers(tiers) {
  return Array.isArray(tiers) && tiers.length > 1;
}

// 2026-10-30 (lot player-swr) : stale-while-revalidate. Cache expiré → anciennes valeurs servies tout de suite,
// Raider.io relu en arrière-plan (une seule requête en vol) ; un échec est loggé et ne remplace jamais le cache.
// Pas de plafond d'âge : comportement identique à avant en cas d'échec (on gardait déjà l'ancien cache sans limite).
let tiersRefresh = null;
let cutoffsRefresh = null;

function refreshRioScoreTiers() {
  if (tiersRefresh) return tiersRefresh;
  tiersRefresh = fetchJson('https://raider.io/api/v1/mythic-plus/score-tiers')
    .then(({ status, data, timedOut }) => {
      if (status === 200 && isValidRioTiers(data)) {
        cachedTiers = data;
        cachedAt = Date.now();
      } else {
        console.warn(`[rio-score] score-tiers : Raider.io en échec (HTTP ${status || 0}${timedOut ? ', timeout' : ''}) — ${cachedTiers ? 'anciens paliers gardés' : 'paliers par défaut'}`);
      }
      return cachedTiers || RIO_TIERS_FALLBACK;
    })
    .finally(() => { tiersRefresh = null; });
  return tiersRefresh;
}

async function fetchRioScoreTiers() {
  if (cachedTiers && Date.now() - cachedAt < CACHE_MS) return cachedTiers;
  if (cachedTiers) {
    refreshRioScoreTiers().catch((err) => console.warn('[rio-score] score-tiers : rafraîchissement en erreur —', err && err.message ? err.message : err));
    return cachedTiers;
  }
  return refreshRioScoreTiers();
}

function rioScoreColor(score, tiers) {
  const s = Number(score) || 0;
  const list = tiers?.length ? tiers : [{ score: 0, rgbHex: '#ffffff' }];
  for (const tier of list) {
    if (s >= tier.score) return tier.rgbHex;
  }
  return list[list.length - 1]?.rgbHex || '#ffffff';
}

function refreshSeasonCutoffs(region, season) {
  if (cutoffsRefresh) return cutoffsRefresh;
  cutoffsRefresh = fetchJson(`https://raider.io/api/v1/mythic-plus/season-cutoffs?region=${region}&season=${season}`)
    .then(({ status, data, timedOut }) => {
      if (status === 200 && data?.cutoffs) {
        cachedCutoffs = data.cutoffs;
        cachedCutoffsAt = Date.now();
      } else {
        console.warn(`[rio-score] season-cutoffs : Raider.io en échec (HTTP ${status || 0}${timedOut ? ', timeout' : ''}) — ${cachedCutoffs ? 'anciens cutoffs gardés' : 'pas de cutoffs'}`);
      }
      return cachedCutoffs;
    })
    .finally(() => { cutoffsRefresh = null; });
  return cutoffsRefresh;
}

async function fetchSeasonCutoffs(region = 'eu', season = SEASON) {
  if (cachedCutoffs && Date.now() - cachedCutoffsAt < CACHE_MS) return cachedCutoffs;
  if (cachedCutoffs) {
    refreshSeasonCutoffs(region, season).catch((err) => console.warn('[rio-score] season-cutoffs : rafraîchissement en erreur —', err && err.message ? err.message : err));
    return cachedCutoffs;
  }
  return refreshSeasonCutoffs(region, season);
}

function getTop01CutoffScore(cutoffs) {
  const p999 = cutoffs?.p999?.all;
  return p999?.quantileMinValue || null;
}

function getTop1CutoffScore(cutoffs) {
  const p990 = cutoffs?.p990?.all;
  return p990?.quantileMinValue || null;
}

function formatCutoffGap(playerScore, cutoffScore) {
  const score = Number(playerScore) || 0;
  const cutoff = Number(cutoffScore);
  if (!cutoff || Number.isNaN(cutoff)) return null;
  if (score >= cutoff) {
    return { reached: true, gap: 0, cutoff };
  }
  return { reached: false, gap: Math.round((cutoff - score) * 10) / 10, cutoff };
}

module.exports = {
  isValidRioTiers,
  fetchRioScoreTiers,
  fetchSeasonCutoffs,
  getTop01CutoffScore,
  getTop1CutoffScore,
  formatCutoffGap,
  rioScoreColor
};
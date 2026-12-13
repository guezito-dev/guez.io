/**
 * Local monitoring for LLM API consumption (xAI / OpenAI).
 * Persists to data/llm-usage.json — used by News FR translation cron.
 */

const fs = require('fs');
const path = require('path');

const USAGE_FILE = path.join(__dirname, '../data/llm-usage.json');
const MAX_RECENT = 80;
const MAX_DAYS = 90;

const PURPOSE_LABELS = {
  'news-title': 'News · titre',
  'news-heading': 'News · sous-titre',
  'news-html': 'News · corps HTML',
  'news-html-batch': 'News · lot HTML',
  'news-plain': 'News · texte',
  'news-polish-en': 'News · reliquats EN',
  other: 'Autre'
};

/**
 * USD per 1M tokens for local estimates (not a bill).
 * Defaults match public xAI list prices (mid-2026):
 *   grok-4-1-fast / grok-4-fast: $0.20 in / $0.50 out
 *   grok-4.5: $2 in / $6 out
 *   grok-4.20-0309-(non-)reasoning: $1.25 in / $2.50 out (2026-10, GI key)
 * Override: XAI_PRICE_INPUT_PER_MTOK / XAI_PRICE_OUTPUT_PER_MTOK or LLM_PRICE_*.
 * Calls on the GI key are included in the plan (review Bob 2026-10-29): estimatedUsd = 0,
 * list-price equivalent kept in estimatedUsdEquiv; their byModel rows are keyed `gi/<model>`
 * (price 0) so recomputeDayUsd (lib/llm-usage-alert.js) also counts them at $0.
 */
const GI_MODEL_PREFIX = 'gi/';

function pricePerMTok(engine, model, kind) {
  const e = String(engine || '').toLowerCase();
  const m = String(model || '').toLowerCase();
  if (m.startsWith(GI_MODEL_PREFIX)) return 0;
  if (kind === 'prompt') {
    const env = process.env.LLM_PRICE_INPUT_PER_MTOK;
    if (env && Number(env) > 0) return Number(env);
    if (process.env.XAI_PRICE_INPUT_PER_MTOK && Number(process.env.XAI_PRICE_INPUT_PER_MTOK) > 0) {
      return Number(process.env.XAI_PRICE_INPUT_PER_MTOK);
    }
    if (e === 'xai' || m.includes('grok')) {
      if (m.includes('4-1-fast') || m.includes('4.1-fast') || m.includes('4-fast') || m.includes('4.1 fast')) {
        return 0.20;
      }
      if (m.includes('grok-4.20')) return 1.25; // xAI list price 2026-10 (docs.x.ai/developers/pricing)
      if (m.includes('4.5') || m.includes('4-5')) return 2.0;
      if (m.includes('code-fast') || m.includes('build')) return 0.20;
      // Safe mid default for unknown grok slugs (closer to fast than flagship)
      return 0.20;
    }
    if (e === 'openai') return Number(process.env.OPENAI_PRICE_INPUT_PER_MTOK) || 0.15;
  } else {
    const env = process.env.LLM_PRICE_OUTPUT_PER_MTOK;
    if (env && Number(env) > 0) return Number(env);
    if (process.env.XAI_PRICE_OUTPUT_PER_MTOK && Number(process.env.XAI_PRICE_OUTPUT_PER_MTOK) > 0) {
      return Number(process.env.XAI_PRICE_OUTPUT_PER_MTOK);
    }
    if (e === 'xai' || m.includes('grok')) {
      if (m.includes('4-1-fast') || m.includes('4.1-fast') || m.includes('4-fast') || m.includes('4.1 fast')) {
        return 0.50;
      }
      if (m.includes('grok-4.20')) return 2.50; // xAI list price 2026-10 (docs.x.ai/developers/pricing)
      if (m.includes('4.5') || m.includes('4-5')) return 6.0;
      if (m.includes('code-fast')) return 1.50;
      if (m.includes('build')) return 2.0;
      return 0.50;
    }
    if (e === 'openai') return Number(process.env.OPENAI_PRICE_OUTPUT_PER_MTOK) || 0.6;
  }
  return 0;
}

function dayKeyUtc(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function emptyBucket() {
  return {
    calls: 0,
    ok: 0,
    errors: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    durationMs: 0,
    estimatedUsd: 0,
    estimatedUsdEquiv: 0,
    byModel: {},
    byPurpose: {},
    byEngine: {},
    byKey: {}
  };
}

function emptyState() {
  return {
    updatedAt: null,
    lifetime: emptyBucket(),
    days: {},
    recent: []
  };
}

let state = emptyState();
let loaded = false;
let saveTimer = null;

function loadState() {
  if (loaded) return state;
  loaded = true;
  try {
    if (fs.existsSync(USAGE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
      state = {
        updatedAt: raw.updatedAt || null,
        lifetime: { ...emptyBucket(), ...(raw.lifetime || {}) },
        days: raw.days && typeof raw.days === 'object' ? raw.days : {},
        recent: Array.isArray(raw.recent) ? raw.recent : []
      };
      // normalize nested maps
      state.lifetime.byModel = state.lifetime.byModel || {};
      state.lifetime.byPurpose = state.lifetime.byPurpose || {};
      state.lifetime.byEngine = state.lifetime.byEngine || {};
    }
  } catch (err) {
    console.warn('[llm-usage] load failed:', err.message);
    state = emptyState();
  }
  return state;
}

function persistSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      loadState();
      const dir = path.dirname(USAGE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${USAGE_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, USAGE_FILE);
    } catch (err) {
      console.warn('[llm-usage] save failed:', err.message);
    }
  }, 400);
}

function estimateUsd({ engine, model, promptTokens, completionTokens }) {
  const pin = pricePerMTok(engine, model, 'prompt');
  const pout = pricePerMTok(engine, model, 'completion');
  const usd =
    (Number(promptTokens) || 0) * (pin / 1e6)
    + (Number(completionTokens) || 0) * (pout / 1e6);
  return Math.round(usd * 1e6) / 1e6;
}

function bumpNested(map, key, field, amount) {
  if (!map[key]) {
    map[key] = {
      calls: 0,
      ok: 0,
      errors: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      durationMs: 0,
      estimatedUsd: 0
    };
  }
  const row = map[key];
  row.calls += 1;
  if (field === 'ok') row.ok += 1;
  if (field === 'errors') row.errors += 1;
  row.promptTokens += amount.promptTokens || 0;
  row.completionTokens += amount.completionTokens || 0;
  row.totalTokens += amount.totalTokens || 0;
  row.durationMs += amount.durationMs || 0;
  row.estimatedUsd = Math.round(((row.estimatedUsd || 0) + (amount.estimatedUsd || 0)) * 1e6) / 1e6;
}

function bumpBucket(bucket, entry) {
  bucket.calls += 1;
  if (entry.ok) bucket.ok += 1;
  else bucket.errors += 1;
  bucket.promptTokens += entry.promptTokens || 0;
  bucket.completionTokens += entry.completionTokens || 0;
  bucket.totalTokens += entry.totalTokens || 0;
  bucket.durationMs += entry.durationMs || 0;
  bucket.estimatedUsd = Math.round(((bucket.estimatedUsd || 0) + (entry.estimatedUsd || 0)) * 1e6) / 1e6;
  bucket.estimatedUsdEquiv = Math.round(((bucket.estimatedUsdEquiv || 0) + (entry.estimatedUsdEquiv || 0)) * 1e6) / 1e6;

  const amt = {
    promptTokens: entry.promptTokens || 0,
    completionTokens: entry.completionTokens || 0,
    totalTokens: entry.totalTokens || 0,
    durationMs: entry.durationMs || 0,
    estimatedUsd: entry.estimatedUsd || 0
  };
  const field = entry.ok ? 'ok' : 'errors';
  const modelKey = entry.model || 'unknown';
  bumpNested(bucket.byModel, entry.keySource === 'gi' ? GI_MODEL_PREFIX + modelKey : modelKey, field, amt);
  bumpNested(bucket.byPurpose, entry.purpose || 'other', field, amt);
  bumpNested(bucket.byEngine, entry.engine || 'unknown', field, amt);
  if (entry.keySource) {
    bucket.byKey = bucket.byKey || {}; // buckets saved before 2026-10-29 have no byKey
    bumpNested(bucket.byKey, entry.keySource, field, amt);
  }
}

/**
 * Record one LLM API call.
 * @param {object} opts
 * @param {boolean} opts.ok
 * @param {string} [opts.engine] xai | openai
 * @param {string} [opts.keySource] gi | xai (which key was used; absent for OpenAI)
 * @param {string} [opts.model]
 * @param {string} [opts.purpose] news-title | news-html | …
 * @param {number} [opts.promptTokens]
 * @param {number} [opts.completionTokens]
 * @param {number} [opts.totalTokens]
 * @param {number} [opts.durationMs]
 * @param {number} [opts.charsIn]
 * @param {string} [opts.error]
 * @param {string} [opts.articleId]
 */
function recordLlmUsage(opts = {}) {
  loadState();
  const promptTokens = Math.max(0, Number(opts.promptTokens) || 0);
  const completionTokens = Math.max(0, Number(opts.completionTokens) || 0);
  let totalTokens = Math.max(0, Number(opts.totalTokens) || 0);
  if (!totalTokens) totalTokens = promptTokens + completionTokens;

  const entry = {
    at: new Date().toISOString(),
    ok: Boolean(opts.ok),
    engine: String(opts.engine || 'unknown'),
    model: String(opts.model || 'unknown'),
    keySource: opts.keySource ? String(opts.keySource) : null,
    purpose: String(opts.purpose || 'other'),
    promptTokens,
    completionTokens,
    totalTokens,
    durationMs: Math.max(0, Number(opts.durationMs) || 0),
    charsIn: Math.max(0, Number(opts.charsIn) || 0),
    error: opts.error ? String(opts.error).slice(0, 200) : null,
    articleId: opts.articleId ? String(opts.articleId) : null,
    estimatedUsd: 0,
    estimatedUsdEquiv: 0
  };
  entry.estimatedUsdEquiv = estimateUsd(entry);
  entry.estimatedUsd = entry.keySource === 'gi' ? 0 : entry.estimatedUsdEquiv;

  bumpBucket(state.lifetime, entry);

  const day = dayKeyUtc();
  if (!state.days[day]) state.days[day] = emptyBucket();
  bumpBucket(state.days[day], entry);

  // prune old days
  const dayKeys = Object.keys(state.days).sort();
  while (dayKeys.length > MAX_DAYS) {
    const old = dayKeys.shift();
    delete state.days[old];
  }

  state.recent.unshift(entry);
  if (state.recent.length > MAX_RECENT) state.recent.length = MAX_RECENT;
  state.updatedAt = entry.at;
  persistSoon();
  return entry;
}

function purposeLabel(id) {
  return PURPOSE_LABELS[id] || id || 'Autre';
}

function formatTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return String(v);
}

function formatUsd(n) {
  const v = Number(n) || 0;
  if (v <= 0) return '—';
  if (v < 0.01) return `~$${v.toFixed(4)}`;
  return `~$${v.toFixed(2)}`;
}

function sortMapRows(map, limit = 20) {
  return Object.entries(map || {})
    .map(([key, row]) => ({ key, ...row }))
    .sort((a, b) => (b.totalTokens || 0) - (a.totalTokens || 0) || (b.calls || 0) - (a.calls || 0))
    .slice(0, limit);
}

/**
 * Admin report: today + lifetime + recent calls.
 */
function getLlmUsageReport({ dayLimit = 14, recentLimit = 30 } = {}) {
  loadState();
  const todayKey = dayKeyUtc();
  const today = state.days[todayKey] || emptyBucket();
  const dayRows = Object.keys(state.days)
    .sort()
    .reverse()
    .slice(0, dayLimit)
    .map((key) => ({
      dayKey: key,
      label: `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}`,
      ...(state.days[key] || emptyBucket())
    }));

  return {
    updatedAt: state.updatedAt,
    todayKey,
    today,
    lifetime: state.lifetime,
    days: dayRows,
    byPurposeToday: sortMapRows(today.byPurpose).map((r) => ({
      ...r,
      label: purposeLabel(r.key)
    })),
    byModelToday: sortMapRows(today.byModel),
    byPurposeLifetime: sortMapRows(state.lifetime.byPurpose).map((r) => ({
      ...r,
      label: purposeLabel(r.key)
    })),
    byModelLifetime: sortMapRows(state.lifetime.byModel),
    recent: (state.recent || []).slice(0, recentLimit)
  };
}

/** Flush pending write (tests / process exit). */
function flushLlmUsageSync() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  loadState();
  try {
    const dir = path.dirname(USAGE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(USAGE_FILE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.warn('[llm-usage] flush failed:', err.message);
  }
}

module.exports = {
  USAGE_FILE,
  PURPOSE_LABELS,
  recordLlmUsage,
  getLlmUsageReport,
  purposeLabel,
  formatTokens,
  formatUsd,
  dayKeyUtc,
  flushLlmUsageSync,
  estimateUsd
};

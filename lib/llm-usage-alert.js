/**
 * Daily LLM budget alert (news pipeline / xAI).
 * When estimated spend crosses the threshold (default $1), record an in-app
 * notification for user guezio only (activity bell). No Discord.
 */

const fs = require('fs');
const path = require('path');
const {
  getLlmUsageReport,
  formatTokens,
  formatUsd,
  estimateUsd,
  dayKeyUtc,
  flushLlmUsageSync
} = require('./llm-usage');

const ALERT_STATE_PATH = path.join(__dirname, '../data/llm-usage-alerts.json');
const DEFAULT_DAILY_USD = 1;
/** Only this account sees the bell / popup (not every admin). */
const LLM_ALERT_USERNAME = 'guezio';
const NOTIF_PREFIX = 'llm-budget:';

function getDailyAlertThresholdUsd() {
  const env = Number(process.env.LLM_DAILY_ALERT_USD);
  if (Number.isFinite(env) && env > 0) return env;
  return DEFAULT_DAILY_USD;
}

function loadAlertState() {
  try {
    if (!fs.existsSync(ALERT_STATE_PATH)) return { days: {} };
    const raw = JSON.parse(fs.readFileSync(ALERT_STATE_PATH, 'utf8'));
    return { days: raw?.days && typeof raw.days === 'object' ? raw.days : {} };
  } catch {
    return { days: {} };
  }
}

function saveAlertState(state) {
  const dir = path.dirname(ALERT_STATE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${ALERT_STATE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({
    updatedAt: new Date().toISOString(),
    days: state.days || {}
  }, null, 2));
  fs.renameSync(tmp, ALERT_STATE_PATH);
}

/**
 * Recompute day's $ from token counters + current model prices.
 * Avoids false alerts from historical inflated estimatedUsd fields.
 */
function recomputeDayUsd(dayBucket) {
  if (!dayBucket) return 0;
  let usd = 0;
  const models = dayBucket.byModel || {};
  const modelKeys = Object.keys(models);
  if (modelKeys.length) {
    for (const [model, row] of Object.entries(models)) {
      usd += estimateUsd({
        engine: 'xai',
        model,
        promptTokens: row.promptTokens || 0,
        completionTokens: row.completionTokens || 0
      }) || 0;
    }
    return Math.round(usd * 1e6) / 1e6;
  }
  return Number(dayBucket.estimatedUsd) || 0;
}

function dayLabelFromKey(dayKey) {
  if (!dayKey || String(dayKey).length !== 8) return String(dayKey || '');
  const k = String(dayKey);
  return `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`;
}

function tierForUsd(usd, threshold) {
  const t = Math.max(0.01, Number(threshold) || DEFAULT_DAILY_USD);
  return Math.max(1, Math.floor(Number(usd) / t));
}

function notificationIdForAlert(dayKey, tier) {
  return `${NOTIF_PREFIX}${dayKey}:${tier}`;
}

/**
 * Check today's spend and record a site alert when above threshold.
 * Does not send Discord / email. guezio sees it via the activity bell.
 */
async function maybeAlertLlmDailyBudget(opts = {}) {
  const threshold = Number.isFinite(opts.threshold)
    ? opts.threshold
    : getDailyAlertThresholdUsd();
  const force = Boolean(opts.force);

  try {
    flushLlmUsageSync();
  } catch { /* ignore */ }

  const report = getLlmUsageReport();
  const dayKey = report.todayKey || dayKeyUtc();
  const usd = recomputeDayUsd(report.today);

  if (usd < threshold) {
    return { checked: true, usd, threshold, alerted: false, skipped: 'under_threshold' };
  }

  const tier = tierForUsd(usd, threshold);
  const state = loadAlertState();
  const prev = state.days[dayKey];

  // One site notif per tier (each full $1 band). Re-record if higher tier or force.
  if (!force && prev?.alertedAt && Number(prev.tier || 0) >= tier) {
    // Keep usd / tokens fresh for the bell message without new notif id.
    if (Math.abs((Number(prev.usd) || 0) - usd) > 0.0005) {
      state.days[dayKey] = {
        ...prev,
        usd,
        calls: report.today?.calls || prev.calls || 0,
        totalTokens: report.today?.totalTokens || prev.totalTokens || 0,
        updatedAt: new Date().toISOString()
      };
      saveAlertState(state);
    }
    return {
      checked: true,
      usd,
      threshold,
      alerted: false,
      skipped: 'already_alerted',
      previousUsd: Number(prev.usd) || 0,
      tier: prev.tier || tier,
      notificationId: notificationIdForAlert(dayKey, prev.tier || tier)
    };
  }

  const entry = {
    alertedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    usd,
    threshold,
    tier,
    channel: 'site_bell',
    targetUsername: LLM_ALERT_USERNAME,
    notificationId: notificationIdForAlert(dayKey, tier),
    calls: report.today?.calls || 0,
    totalTokens: report.today?.totalTokens || 0,
    byPurpose: (report.byPurposeToday || []).slice(0, 6).map((r) => {
      // Prefer recompute from tokens (stored estimatedUsd may use old inflated prices).
      const recomputed = estimateUsd({
        engine: 'xai',
        model: (report.byModelToday && report.byModelToday[0]?.key) || 'grok-4-1-fast',
        promptTokens: r.promptTokens || 0,
        completionTokens: r.completionTokens || 0
      });
      return {
        key: r.key,
        label: r.label || r.key,
        estimatedUsd: recomputed || 0,
        totalTokens: r.totalTokens || 0,
        calls: r.calls || 0
      };
    })
  };

  state.days[dayKey] = entry;
  const keys = Object.keys(state.days).sort();
  while (keys.length > 60) {
    const old = keys.shift();
    delete state.days[old];
  }
  saveAlertState(state);

  console.warn(
    `[llm-usage-alert] day=${dayKey} usd=${usd.toFixed(4)} threshold=${threshold}`
    + ` tier=${tier} calls=${entry.calls} tokens=${entry.totalTokens}`
    + ` channel=site_bell user=${LLM_ALERT_USERNAME} id=${entry.notificationId}`
  );

  return {
    checked: true,
    usd,
    threshold,
    tier,
    alerted: true,
    notificationId: entry.notificationId,
    channel: 'site_bell'
  };
}

function isLlmAlertUser(user) {
  if (!user?.username) return false;
  return String(user.username).toLowerCase() === LLM_ALERT_USERNAME;
}

/**
 * Activity-bell entries for guezio only (undismissed budget breaches).
 * @returns {object[]}
 */
function buildLlmBudgetNotifications(user) {
  if (!isLlmAlertUser(user)) return [];

  const state = loadAlertState();
  const dayKeys = Object.keys(state.days || {}).sort().reverse().slice(0, 7);
  const out = [];

  for (const dayKey of dayKeys) {
    const entry = state.days[dayKey];
    if (!entry?.alertedAt) continue;
    const threshold = Number(entry.threshold) || getDailyAlertThresholdUsd();
    const usd = Number(entry.usd) || 0;
    if (usd < threshold) continue;
    const tier = Number(entry.tier) || tierForUsd(usd, threshold);
    const id = entry.notificationId || notificationIdForAlert(dayKey, tier);
    const usdLabel = usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2);
    const thrLabel = threshold.toFixed(2);
    const dayLabel = dayLabelFromKey(dayKey);
    const tokens = formatTokens(entry.totalTokens || 0);
    const calls = entry.calls || 0;
    const purposeBits = (entry.byPurpose || [])
      .slice(0, 3)
      .map((p) => `${p.label || p.key}: ${formatUsd(p.estimatedUsd || 0)}`)
      .join(' · ');

    out.push({
      id,
      type: 'admin_llm_budget',
      category: 'llm',
      titleKey: 'notif.llmBudget.title',
      messageKey: 'notif.llmBudget.message',
      i18nVars: {
        usd: usdLabel,
        threshold: thrLabel,
        day: dayLabel,
        calls: String(calls),
        tokens
      },
      title: 'LLM budget alert',
      message: purposeBits
        ? `xAI today ~$${usdLabel} (limit $${thrLabel}). ${calls} calls · ${tokens}. ${purposeBits}`
        : `xAI today ~$${usdLabel} (limit $${thrLabel}). ${calls} calls · ${tokens}. Check the news translate pipeline.`,
      url: '/changelog',
      autoOpen: true,
      dayKey,
      usd,
      threshold,
      tier
    });
  }

  return out;
}

module.exports = {
  DEFAULT_DAILY_USD,
  ALERT_STATE_PATH,
  LLM_ALERT_USERNAME,
  NOTIF_PREFIX,
  getDailyAlertThresholdUsd,
  recomputeDayUsd,
  maybeAlertLlmDailyBudget,
  buildLlmBudgetNotifications,
  isLlmAlertUser,
  notificationIdForAlert,
  loadAlertState
};

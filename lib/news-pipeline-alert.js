/**
 * Site-bell alert (guezio only) when Wowhead LIVE/PTR news are stuck
 * unpublished on guez.io (QA fail, translate error, missing, stale pending).
 * Details live on /admin/news#news-pipeline. No Discord.
 */

const fs = require('fs');
const path = require('path');
const {
  buildNewsPublishMonitorReport,
  fingerprintIssues,
  savePipelineSnapshot,
  channelLabel
} = require('./news-pipeline-monitor');

const ALERT_STATE_PATH = path.join(__dirname, '../data/news-pipeline-alerts.json');
/** Only this account sees the bell entry. */
const PIPELINE_ALERT_USERNAME = 'guezio';
const NOTIF_PREFIX = 'news-pipeline:';
const ADMIN_URL = '/admin/news#news-pipeline';

function loadAlertState() {
  try {
    if (!fs.existsSync(ALERT_STATE_PATH)) return { fingerprint: null, alert: null };
    const raw = JSON.parse(fs.readFileSync(ALERT_STATE_PATH, 'utf8'));
    return {
      fingerprint: raw?.fingerprint || null,
      alert: raw?.alert && typeof raw.alert === 'object' ? raw.alert : null,
      updatedAt: raw?.updatedAt || null
    };
  } catch {
    return { fingerprint: null, alert: null };
  }
}

function saveAlertState(state) {
  const dir = path.dirname(ALERT_STATE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${ALERT_STATE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({
    updatedAt: new Date().toISOString(),
    fingerprint: state.fingerprint || null,
    alert: state.alert || null
  }, null, 2));
  fs.renameSync(tmp, ALERT_STATE_PATH);
}

function notificationIdForFingerprint(fp) {
  // Keep id stable + short enough for dismiss storage.
  const crypto = require('crypto');
  const hash = crypto.createHash('sha1').update(String(fp || '')).digest('hex').slice(0, 12);
  return `${NOTIF_PREFIX}${hash}`;
}

function summarizeIssues(issues) {
  const list = issues || [];
  const byStatus = {};
  for (const i of list) {
    byStatus[i.status] = (byStatus[i.status] || 0) + 1;
  }
  const parts = [];
  if (byStatus.qa_fail) parts.push(`${byStatus.qa_fail} QA fail`);
  if (byStatus.error) parts.push(`${byStatus.error} erreur trad`);
  if (byStatus.missing) parts.push(`${byStatus.missing} absente(s) du store`);
  if (byStatus.pending_enrich) parts.push(`${byStatus.pending_enrich} enrich en retard`);
  if (byStatus.pending_translate) parts.push(`${byStatus.pending_translate} trad en retard`);
  if (byStatus.incomplete) parts.push(`${byStatus.incomplete} incomplète(s)`);
  const head = parts.length ? parts.join(' · ') : `${list.length} problème(s)`;
  const sample = list.slice(0, 3).map((i) => {
    const ch = channelLabel(i.channel);
    const why = String(i.reason || i.status).slice(0, 48);
    return `#${i.id} (${ch}: ${why})`;
  }).join(' · ');
  return { head, sample, byStatus, count: list.length };
}

/**
 * After cron update: refresh monitor snapshot and alert guezio when issues exist.
 * @param {object[]} articles store articles
 * @param {{ rssItems?: object[], fetchedAt?: string, force?: boolean }} opts
 */
async function maybeAlertNewsPipelineIssues(articles, opts = {}) {
  const report = buildNewsPublishMonitorReport({
    articles,
    rssItems: opts.rssItems || null,
    fetchedAt: opts.fetchedAt || null
  });
  try {
    // Only rewrite snapshot when we have a fresh RSS pass (cron) or force.
    // Avoid wiping rssItemCount when callers pass store-only.
    if (opts.rssItems || opts.forceSnapshot) {
      savePipelineSnapshot(report, { rssItems: opts.rssItems || null });
    }
  } catch { /* ignore */ }

  const issues = report.issues || [];
  const fp = fingerprintIssues(issues);
  const state = loadAlertState();

  if (!issues.length) {
    if (state.alert || state.fingerprint) {
      saveAlertState({ fingerprint: null, alert: null });
    }
    return {
      checked: true,
      alerted: false,
      cleared: Boolean(state.alert),
      issueCount: 0,
      ok: report.ok
    };
  }

  if (!opts.force && state.fingerprint === fp && state.alert?.notificationId) {
    // Same stuck set — keep existing bell id (dismissal sticks until fingerprint changes).
    state.alert = {
      ...state.alert,
      updatedAt: new Date().toISOString(),
      count: issues.length,
      summary: summarizeIssues(issues),
      issues: issues.slice(0, 12).map((i) => ({
        id: i.id,
        channel: i.channel,
        status: i.status,
        reason: i.reason,
        title: i.title
      }))
    };
    saveAlertState({ fingerprint: fp, alert: state.alert });
    return {
      checked: true,
      alerted: false,
      skipped: 'same_fingerprint',
      issueCount: issues.length,
      notificationId: state.alert.notificationId,
      ok: false
    };
  }

  const summary = summarizeIssues(issues);
  const notificationId = notificationIdForFingerprint(fp);
  const alert = {
    alertedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    notificationId,
    fingerprint: fp,
    count: issues.length,
    summary,
    issues: issues.slice(0, 12).map((i) => ({
      id: i.id,
      channel: i.channel,
      status: i.status,
      reason: i.reason,
      title: i.title,
      qaErrors: (i.qaErrors || []).slice(0, 3)
    })),
    targetUsername: PIPELINE_ALERT_USERNAME,
    url: ADMIN_URL
  };
  saveAlertState({ fingerprint: fp, alert });

  console.warn(
    `[news-pipeline-alert] issues=${issues.length} id=${notificationId}`
    + ` → site bell (${PIPELINE_ALERT_USERNAME}) · ${summary.head}`
  );

  return {
    checked: true,
    alerted: true,
    issueCount: issues.length,
    notificationId,
    summary: summary.head,
    ok: false
  };
}

function isPipelineAlertUser(user) {
  if (!user?.username) return false;
  return String(user.username).toLowerCase() === PIPELINE_ALERT_USERNAME;
}

/**
 * Activity-bell entries for guezio only.
 */
function buildNewsPipelineNotifications(user) {
  if (!isPipelineAlertUser(user)) return [];
  const state = loadAlertState();
  const alert = state.alert;
  if (!alert?.notificationId || !alert.count) return [];

  const summary = alert.summary || summarizeIssues(alert.issues || []);
  const countLabel = String(alert.count);
  const detail = summary.sample
    ? `${summary.head}. ${summary.sample}. Détails → /admin/news`
    : `${summary.head}. Détails → /admin/news`;

  return [{
    id: alert.notificationId,
    type: 'admin_news_pipeline',
    category: 'admin',
    titleKey: 'notif.newsPipeline.title',
    messageKey: 'notif.newsPipeline.message',
    i18nVars: {
      count: countLabel,
      summary: summary.head || `${countLabel} problème(s)`,
      sample: summary.sample || ''
    },
    title: 'News Wowhead non publiées',
    message: detail.slice(0, 280),
    url: alert.url || ADMIN_URL,
    autoOpen: false,
    count: alert.count
  }];
}

module.exports = {
  ALERT_STATE_PATH,
  PIPELINE_ALERT_USERNAME,
  NOTIF_PREFIX,
  ADMIN_URL,
  maybeAlertNewsPipelineIssues,
  buildNewsPipelineNotifications,
  isPipelineAlertUser,
  loadAlertState
};

/**
 * Site-bell alert (guezio only) + email when guez.io accessibility probes fail.
 * Set SITE_UPTIME_ALERT_EMAIL in the environment. Optional Healthchecks.io ping
 * for full-machine outages (cron must be able to reach the ping URL while healthy).
 */

const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const { smtpFromAddress } = require('./smtp-from');
const {
  runSiteUptimeChecks,
  fingerprintFailures
} = require('./site-uptime-monitor');

const ALERT_STATE_PATH = path.join(__dirname, '../data/site-uptime-alerts.json');
const UPTIME_ALERT_USERNAME = 'guezio';
const NOTIF_PREFIX = 'site-uptime:';
const ADMIN_URL = '/admin';

function alertEmail() {
  return String(process.env.SITE_UPTIME_ALERT_EMAIL || '').trim();
}

function failStreakRequired() {
  const n = Number(process.env.SITE_UPTIME_FAIL_STREAK);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 2;
}

function emailRemindHours() {
  const n = Number(process.env.SITE_UPTIME_EMAIL_REMIND_HOURS);
  return Number.isFinite(n) && n > 0 ? n : 6;
}

function loadAlertState() {
  try {
    if (!fs.existsSync(ALERT_STATE_PATH)) {
      return { status: 'ok', failStreak: 0, alert: null };
    }
    const raw = JSON.parse(fs.readFileSync(ALERT_STATE_PATH, 'utf8'));
    return {
      status: raw?.status === 'down' ? 'down' : 'ok',
      failStreak: Number(raw?.failStreak) || 0,
      fingerprint: raw?.fingerprint || null,
      alert: raw?.alert && typeof raw.alert === 'object' ? raw.alert : null,
      lastOkAt: raw?.lastOkAt || null,
      lastDownAt: raw?.lastDownAt || null,
      lastEmailAt: raw?.lastEmailAt || null,
      lastCheckAt: raw?.lastCheckAt || null,
      lastSummary: raw?.lastSummary || null,
      updatedAt: raw?.updatedAt || null
    };
  } catch {
    return { status: 'ok', failStreak: 0, alert: null };
  }
}

function saveAlertState(state) {
  const dir = path.dirname(ALERT_STATE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${ALERT_STATE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({
    updatedAt: new Date().toISOString(),
    status: state.status || 'ok',
    failStreak: Number(state.failStreak) || 0,
    fingerprint: state.fingerprint || null,
    alert: state.alert || null,
    lastOkAt: state.lastOkAt || null,
    lastDownAt: state.lastDownAt || null,
    lastEmailAt: state.lastEmailAt || null,
    lastCheckAt: state.lastCheckAt || null,
    lastSummary: state.lastSummary || null
  }, null, 2));
  fs.renameSync(tmp, ALERT_STATE_PATH);
}

function notificationIdForFingerprint(fp) {
  const crypto = require('crypto');
  const hash = crypto.createHash('sha1').update(String(fp || 'down')).digest('hex').slice(0, 12);
  return `${NOTIF_PREFIX}${hash}`;
}

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function createTransport() {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

function isSmtpSpamBlock(err) {
  const msg = String(err?.message || err || '');
  return /550/.test(msg) && /spamassassin|blocked by spam/i.test(msg);
}

async function sendMailSafe(mail) {
  if (!mail) {
    console.warn('[site-uptime-alert] SITE_UPTIME_ALERT_EMAIL not set, skip email');
    return { sent: false, skipped: 'no_email' };
  }
  if (!smtpConfigured()) {
    console.warn('[site-uptime-alert] SMTP not configured, skip email');
    return { sent: false, skipped: 'smtp' };
  }
  const transport = createTransport();
  try {
    const info = await transport.sendMail(mail);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    if (isSmtpSpamBlock(err) && mail.html) {
      const { html, ...textOnly } = mail;
      console.warn('[site-uptime-alert] HTML rejected by SpamAssassin, retrying text-only');
      const info = await transport.sendMail(textOnly);
      return { sent: true, messageId: info.messageId, textOnly: true };
    }
    throw err;
  }
}

function buildDownMail({ summary, failures, host }) {
  const to = alertEmail();
  if (!to) return null;
  const from = smtpFromAddress();
  const when = new Date().toISOString();
  const lines = (failures || []).map((f) => `- ${f.label}: ${f.detail}`);
  const subject = `[guez.io] Site accessibility alert: ${host}`;
  const text = [
    `guez.io accessibility check failed.`,
    '',
    `Host: ${host}`,
    `When (UTC): ${when}`,
    `Summary: ${summary || 'checks failed'}`,
    '',
    'Failures:',
    ...(lines.length ? lines : ['(none listed)']),
    '',
    'Cloche (guezio) also updated if guez-auth can serve the site.',
    'If you received only this email, the site bell may be unreachable.',
    '',
    'guez.io uptime monitor'
  ].join('\n');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#030303;color:#fafafa;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:0 auto;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#fbbf24;">Uptime alert</p>
    <p style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;">${escapeHtml(host)} accessibility failed</p>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.7;color:#d4d4d8;">${escapeHtml(summary || 'checks failed')}</p>
    <p style="margin:0 0 8px;font-size:13px;color:#a1a1aa;">UTC ${escapeHtml(when)}</p>
    <ul style="margin:16px 0;padding-left:18px;color:#e4e4e7;font-size:14px;line-height:1.6;">
      ${(failures || []).map((f) => `<li><strong>${escapeHtml(f.label)}</strong>: ${escapeHtml(f.detail)}</li>`).join('') || '<li>(none)</li>'}
    </ul>
    <p style="margin:0;font-size:13px;color:#71717a;">Site bell for guezio is also updated when the app can serve it.</p>
  </div>
</body></html>`;

  return { from, to, subject, text, html };
}

function buildRecoveryMail({ host, downtimeNote }) {
  const to = alertEmail();
  if (!to) return null;
  const from = smtpFromAddress();
  const when = new Date().toISOString();
  const subject = `[guez.io] Site accessibility recovered: ${host}`;
  const text = [
    `guez.io accessibility checks are OK again.`,
    '',
    `Host: ${host}`,
    `When (UTC): ${when}`,
    downtimeNote ? `Note: ${downtimeNote}` : '',
    '',
    'guez.io uptime monitor'
  ].filter(Boolean).join('\n');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#030303;color:#fafafa;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:0 auto;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#34d399;">Uptime recovered</p>
    <p style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;">${escapeHtml(host)} is reachable again</p>
    <p style="margin:0;font-size:13px;color:#a1a1aa;">UTC ${escapeHtml(when)}${downtimeNote ? ` · ${escapeHtml(downtimeNote)}` : ''}</p>
  </div>
</body></html>`;

  return { from, to, subject, text, html };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function pingHealthchecks(kind, report) {
  const okUrl = String(process.env.SITE_UPTIME_HEALTHCHECKS_URL || '').trim();
  if (!okUrl) return { skipped: 'no_url' };
  let url = okUrl;
  if (kind === 'fail') {
    url = okUrl.replace(/\/$/, '') + '/fail';
  } else if (kind === 'start') {
    url = okUrl.replace(/\/$/, '') + '/start';
  }
  try {
    const body = kind === 'fail' && report?.summary
      ? String(report.summary).slice(0, 500)
      : '';
    const args = [
      '-fsS', '-m', '10',
      '-H', 'Content-Type: text/plain; charset=utf-8',
      '-d', body,
      url
    ];
    await new Promise((resolve) => {
      const { spawn } = require('child_process');
      const child = spawn('curl', args, { stdio: 'ignore' });
      const t = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        resolve();
      }, 12000);
      child.on('close', () => {
        clearTimeout(t);
        resolve();
      });
      child.on('error', () => {
        clearTimeout(t);
        resolve();
      });
    });
    return { ok: true, kind, url };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

function shouldSendEmail(state, { forceEmail = false } = {}) {
  if (forceEmail) return true;
  if (!state.lastEmailAt) return true;
  const last = Date.parse(state.lastEmailAt);
  if (!Number.isFinite(last)) return true;
  const ms = emailRemindHours() * 3600 * 1000;
  return Date.now() - last >= ms;
}

/**
 * Run probes, update bell state, email on down/recovery, ping Healthchecks.
 */
async function maybeAlertSiteUptime(opts = {}) {
  const force = Boolean(opts.force);
  const forceEmail = Boolean(opts.forceEmail);
  const report = opts.report || await runSiteUptimeChecks(opts);
  const state = loadAlertState();
  const now = new Date().toISOString();
  const streakNeed = failStreakRequired();

  state.lastCheckAt = now;
  state.lastSummary = report.summary || null;

  if (report.ok) {
    await pingHealthchecks('ok', report);
    const wasDown = state.status === 'down' || Boolean(state.alert);
    state.status = 'ok';
    state.failStreak = 0;
    state.fingerprint = null;
    state.lastOkAt = now;
    let emailResult = null;
    if (wasDown) {
      const downtimeNote = state.lastDownAt
        ? `Previously down since ${state.lastDownAt}`
        : null;
      try {
        emailResult = await sendMailSafe(buildRecoveryMail({
          host: report.host,
          downtimeNote
        }));
        if (emailResult.sent) state.lastEmailAt = now;
      } catch (err) {
        console.warn('[site-uptime-alert] recovery email failed:', err.message || err);
        emailResult = { sent: false, error: err.message || String(err) };
      }
      state.alert = null;
      console.warn(`[site-uptime-alert] recovered · ${report.host}`);
    } else {
      state.alert = null;
    }
    saveAlertState(state);
    return {
      checked: true,
      ok: true,
      alerted: false,
      cleared: wasDown,
      email: emailResult,
      report,
      failStreak: 0
    };
  }

  // Failing
  const fp = fingerprintFailures(report.failures);
  state.failStreak = (state.fingerprint === fp ? state.failStreak : 0) + 1;
  // If fingerprint changed while already down, still count as continuing failure.
  if (state.status === 'down') {
    state.failStreak = Math.max(state.failStreak, streakNeed);
  }
  state.fingerprint = fp;

  const readyToAlert = force || state.failStreak >= streakNeed;
  if (!readyToAlert) {
    saveAlertState(state);
    await pingHealthchecks('fail', report);
    return {
      checked: true,
      ok: false,
      alerted: false,
      skipped: 'fail_streak',
      failStreak: state.failStreak,
      failStreakRequired: streakNeed,
      report
    };
  }

  const notificationId = notificationIdForFingerprint(fp);
  const summaryHead = (report.failures || []).slice(0, 3)
    .map((f) => `${f.label}: ${f.detail}`)
    .join(' · ')
    .slice(0, 220);

  const wasAlreadyDown = state.status === 'down' && Boolean(state.alert?.notificationId);
  const prevEmailAt = state.lastEmailAt;

  state.status = 'down';
  state.lastDownAt = state.lastDownAt || now;
  state.alert = {
    alertedAt: state.alert?.alertedAt || now,
    updatedAt: now,
    notificationId,
    fingerprint: fp,
    count: (report.failures || []).length,
    summary: summaryHead || report.summary,
    failures: (report.failures || []).slice(0, 12).map((f) => ({
      id: f.id,
      label: f.label,
      detail: f.detail,
      severity: f.severity
    })),
    targetUsername: UPTIME_ALERT_USERNAME,
    url: ADMIN_URL,
    host: report.host
  };

  let emailResult = null;
  const sendNow = force || forceEmail
    || !wasAlreadyDown
    || !prevEmailAt
    || shouldSendEmail({ lastEmailAt: prevEmailAt }, { forceEmail });

  if (sendNow) {
    try {
      emailResult = await sendMailSafe(buildDownMail({
        summary: report.summary,
        failures: report.failures,
        host: report.host
      }));
      if (emailResult.sent) state.lastEmailAt = now;
    } catch (err) {
      console.warn('[site-uptime-alert] down email failed:', err.message || err);
      emailResult = { sent: false, error: err.message || String(err) };
    }
  } else {
    emailResult = { sent: false, skipped: 'remind_window' };
  }

  saveAlertState(state);
  await pingHealthchecks('fail', report);

  console.warn(
    `[site-uptime-alert] DOWN id=${notificationId} streak=${state.failStreak}`
    + ` → site bell (${UPTIME_ALERT_USERNAME}) + email=${emailResult?.sent ? 'sent' : (emailResult?.skipped || emailResult?.error || 'no')}`
    + ` · ${summaryHead}`
  );

  return {
    checked: true,
    ok: false,
    alerted: true,
    notificationId,
    email: emailResult,
    failStreak: state.failStreak,
    report
  };
}

function isUptimeAlertUser(user) {
  if (!user?.username) return false;
  return String(user.username).toLowerCase() === UPTIME_ALERT_USERNAME;
}

function buildSiteUptimeNotifications(user) {
  if (!isUptimeAlertUser(user)) return [];
  const state = loadAlertState();
  const alert = state.alert;
  if (!alert?.notificationId || state.status !== 'down') return [];

  const count = alert.count || (alert.failures || []).length || 1;
  const summary = alert.summary || 'Accessibility checks failed';

  return [{
    id: alert.notificationId,
    type: 'admin_site_uptime',
    category: 'admin',
    titleKey: 'notif.siteUptime.title',
    messageKey: 'notif.siteUptime.message',
    i18nVars: {
      count: String(count),
      summary: String(summary).slice(0, 180),
      host: alert.host || 'guez.io'
    },
    title: 'Site accessibility alert',
    message: String(summary).slice(0, 280),
    url: alert.url || ADMIN_URL,
    autoOpen: true,
    count
  }];
}

module.exports = {
  ALERT_STATE_PATH,
  UPTIME_ALERT_USERNAME,
  NOTIF_PREFIX,
  ADMIN_URL,
  maybeAlertSiteUptime,
  buildSiteUptimeNotifications,
  isUptimeAlertUser,
  loadAlertState,
  alertEmail
};

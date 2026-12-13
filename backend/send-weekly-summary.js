#!/usr/bin/env node
/**
 * Weekly summary email for guez.io (previous 7 Dubai calendar days).
 * Cron: 30 20 * * 0  (Sunday 20:30 UTC ≈ Monday 00:30 Asia/Dubai)
 */
require('../server/load-env');

// Disabled 2026-08-09: Proton SMTP returned 550 SpamAssassin; owner no longer wants recap mails.
// Cron entries removed. Re-enable only if SMTP is fixed AND cron is restored.
const RECAP_EMAILS_DISABLED = true;
if (RECAP_EMAILS_DISABLED) {
  console.log('[disabled] weekly summary email sending is turned off (see RECAP_EMAILS_DISABLED).');
  process.exit(0);
}


const nodemailer = require('nodemailer');
const { smtpFromAddress } = require('../lib/smtp-from');
const {
  collectWeeklyReport,
  reportToPlainText,
  reportToHtml
} = require('../lib/recap-report');

const RECIPIENT = process.env.WEEKLY_SUMMARY_EMAIL
  || process.env.DAILY_RECAP_EMAIL
  || process.env.SMTP_USER
  || 'contact@guez.io';

async function sendMail({ subject, text, html }) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.log('SMTP not configured, printing weekly summary instead:\n' + text);
    return { sent: false };
  }

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  await transport.sendMail({
    from: smtpFromAddress(),
    to: RECIPIENT,
    subject,
    text,
    html
  });
  return { sent: true, to: RECIPIENT };
}

async function main() {
  console.log(`SMTP_HOST=${process.env.SMTP_HOST || '(missing)'} · to=${RECIPIENT}`);
  const report = await collectWeeklyReport();
  const text = reportToPlainText(report);
  const html = reportToHtml(report);

  const result = await sendMail({
    subject: `guez.io · Résumé hebdo ${report.periodLabel}`,
    text,
    html
  });

  if (result.sent) console.log('Weekly summary email sent to ' + result.to);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Weekly summary error:', err);
    process.exit(1);
  });
}

module.exports = { main, RECIPIENT };

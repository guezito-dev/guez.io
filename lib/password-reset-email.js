const nodemailer = require('nodemailer');
const { smtpFromAddress } = require('./smtp-from');

const SITE_URL = process.env.CONTACT_ACK_SITE_URL || 'https://guez.io';
const RESET_TTL_MINUTES = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 60);

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function smtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST
    && process.env.SMTP_USER
    && process.env.SMTP_PASS
  );
}

function createTransport() {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

function buildPasswordResetMail(user, resetUrl) {
  const safeName = escapeHtml(user.username);
  const from = smtpFromAddress();
  const subject = 'Reset your guez.io password';

  const text = `Hi ${user.username},

We received a request to reset your guez.io password.

Open this link to choose a new password (valid for ${RESET_TTL_MINUTES} minutes):
${resetUrl}

If you did not request this, you can ignore this email. Your password will not change.

guez.io`;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#030303;color:#fafafa;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:0 auto;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#6ee7b7;">Password reset</p>
    <p style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;">Hi ${safeName},</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#d4d4d8;">We received a request to reset your <a href="${SITE_URL}" style="color:#34d399;text-decoration:none;font-weight:600;">guez.io</a> password.</p>
    <p style="margin:0 0 24px;"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:12px 20px;background:#059669;color:#fff;text-decoration:none;font-weight:600;font-size:15px;">Choose a new password</a></p>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#a1a1aa;">This link expires in ${RESET_TTL_MINUTES} minutes and can only be used once.</p>
    <p style="margin:0;font-size:14px;line-height:1.65;color:#71717a;">If you did not request this, ignore this email.</p>
  </div>
</body></html>`;

  return {
    from,
    to: user.email,
    replyTo: from,
    subject,
    text,
    html
  };
}

async function sendPasswordResetEmail(user, resetUrl) {
  if (!user?.email) return { sent: false, skipped: 'no_email' };
  if (!smtpConfigured()) {
    console.warn(`[password-reset] SMTP not configured · token URL for ${user.username}: ${resetUrl}`);
    return { sent: false, skipped: 'smtp', resetUrl };
  }
  try {
    const transport = createTransport();
    const info = await transport.sendMail(buildPasswordResetMail(user, resetUrl));
    console.log(`[password-reset] sent to ${user.email} (${info.messageId || 'ok'})`);
    return { sent: true };
  } catch (err) {
    console.error(`[password-reset] failed for ${user.email}:`, err.message);
    return { sent: false, error: err.message };
  }
}

module.exports = {
  RESET_TTL_MINUTES,
  sendPasswordResetEmail
};
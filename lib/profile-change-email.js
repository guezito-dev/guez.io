const nodemailer = require('nodemailer');
const { smtpFromAddress } = require('./smtp-from');

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SITE_URL = process.env.CONTACT_ACK_SITE_URL || 'https://guez.io';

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

function wantsProfileChangeEmail(user) {
  return Boolean(user?.email && user.notify_profile_changes);
}

function buildProfileChangeMail(user, { title, lines }) {
  const safeName = escapeHtml(user.username);
  const detailHtml = lines.map((line) => `<li style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#d4d4d8;">${escapeHtml(line)}</li>`).join('');
  const detailText = lines.map((line) => `- ${line}`).join('\n');
  const from = smtpFromAddress();

  const text = `Hi ${user.username},

A change was made to your guez.io account:

${detailText}

If you did not make this change, log in and update your password right away: ${SITE_URL}/profile

guez.io`;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:32px 16px;background:#030303;color:#fafafa;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:0 auto;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#6ee7b7;">Account update</p>
    <p style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;">Hi ${safeName},</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#d4d4d8;">A change was made to your <a href="${SITE_URL}/profile" style="color:#34d399;text-decoration:none;font-weight:600;">guez.io</a> profile:</p>
    <ul style="margin:0 0 24px;padding-left:1.1rem;">${detailHtml}</ul>
    <p style="margin:0;font-size:14px;line-height:1.65;color:#71717a;">If you did not make this change, update your password from your profile page.</p>
  </div>
</body></html>`;

  return {
    from,
    to: user.email,
    replyTo: from,
    subject: title,
    text,
    html
  };
}

async function notifyProfileChange(user, { title, lines }) {
  if (!wantsProfileChangeEmail(user)) return { sent: false, skipped: 'disabled' };
  if (!smtpConfigured()) {
    console.log('[profile-notify] SMTP not configured · skipped');
    return { sent: false, skipped: 'smtp' };
  }
  try {
    const transport = createTransport();
    const info = await transport.sendMail(buildProfileChangeMail(user, { title, lines }));
    console.log(`[profile-notify] sent to ${user.email} (${info.messageId || 'ok'})`);
    return { sent: true };
  } catch (err) {
    console.error(`[profile-notify] failed for ${user.email}:`, err.message);
    return { sent: false, error: err.message };
  }
}

module.exports = {
  wantsProfileChangeEmail,
  notifyProfileChange
};
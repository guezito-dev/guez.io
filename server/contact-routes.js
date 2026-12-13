const crypto = require('crypto');
const nodemailer = require('nodemailer');
const {
  escapeHtml,
  renderSiteHeader,
  renderSiteFooterWrapped,
  SITE_PAGE_SHELL,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  SITE_CONTENT_PAGE,
  renderClientAuthScript,
  renderSitePageHead
} = require('./nav');
const { issueCsrfToken, csrfField } = require('./security');
const { smtpFromAddress } = require('../lib/smtp-from');
const { clientIp } = require('../lib/rate-limit');
const { scoreContactMessage, CONTACT_SPAM_THRESHOLD } = require('../lib/contact-spam-score');
const { notifyAdminsOfContactMessage, notifyAdminsOfContactCap } = require('../lib/push-notifications');

const CONTACT_NAME_MAX = 120;
const CONTACT_MESSAGE_MIN = 10;
const CONTACT_MESSAGE_MAX = 2000;

// 2026-10-27 contact-protect: signed display-time token, off-screen honeypot, persisted rate limits, known error codes only.
// Dedicated contact key derived from COOKIE_SECRET. In production a missing COOKIE_SECRET disables /contact only (fail closed).
const CONTACT_COOKIE_SECRET = process.env.COOKIE_SECRET
  || (process.env.NODE_ENV === 'production' ? '' : 'dev-secret-for-test-only-change-me');
const CONTACT_KEY = CONTACT_COOKIE_SECRET
  ? crypto.createHmac('sha256', CONTACT_COOKIE_SECRET).update('guez.io/contact/v1').digest()
  : null;
if (!CONTACT_KEY) console.error('[contact] COOKIE_SECRET missing in production: /contact disabled');
const CONTACT_TOKEN_FIELD = 'form_token';
const CONTACT_HONEYPOT_FIELD = 'url';
const CONTACT_TOKEN_MIN_MS = 6 * 1000;
const CONTACT_TOKEN_MAX_MS = 2 * 60 * 60 * 1000;
// Per IP (IPv6 grouped by /64) and storage ceiling = hard rejects; past mailDayMax messages are stored without mail.
const CONTACT_LIMITS = { hourMax: 3, dayMax: 10, storeDayMax: 300, mailDayMax: 30 };
const CONTACT_ERRORS = {
  name: `Please enter your name (max ${CONTACT_NAME_MAX} characters).`,
  email: 'Please enter a valid email.',
  'message-short': `Message must be at least ${CONTACT_MESSAGE_MIN} characters.`,
  'message-long': `Message must be ${CONTACT_MESSAGE_MAX} characters or fewer.`,
  rate: 'Too many messages. Please try again later.',
  failed: 'Could not send message.'
};
const CONTACT_RETRY_TEXT = 'Please check your message and press Send again.';

function contactHmac(data) {
  if (!CONTACT_KEY) throw new Error('contact disabled: COOKIE_SECRET missing');
  return crypto.createHmac('sha256', CONTACT_KEY).update(data).digest('hex');
}

function issueContactFormToken() {
  const ts = String(Date.now());
  return `${ts}.${contactHmac(`contact-form:${ts}`)}`;
}

// null when the token is valid, else 'invalid' | 'expired' | 'too-fast'
function contactFormTokenProblem(token) {
  const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(String(token || ''));
  if (!m || !crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(contactHmac(`contact-form:${m[1]}`)))) return 'invalid';
  const age = Date.now() - Number(m[1]);
  if (age < 0) return 'invalid';
  if (age > CONTACT_TOKEN_MAX_MS) return 'expired';
  if (age < CONTACT_TOKEN_MIN_MS) return 'too-fast';
  return null;
}

// IPv4 as is; IPv6 reduced to its /64 (one host usually controls a whole /64).
function contactClientKey(req) {
  const ip = String(clientIp(req)).replace(/^::ffff:/, '');
  if (!ip.includes(':')) return ip;
  const [h, t = ''] = ip.split('::');
  const head = h ? h.split(':') : [];
  const tail = t ? t.split(':') : [];
  const full = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return `${full.slice(0, 4).map((x) => x.toLowerCase().padStart(4, '0')).join(':')}::/64`;
}

function contactIpHash(req) {
  return contactHmac(`contact-ip:${contactClientKey(req)}`).slice(0, 32);
}

function contactError(code) {
  const err = new Error(CONTACT_ERRORS[code]);
  err.contactCode = code;
  return err;
}

function contactConfigured() {
  return Boolean(
    process.env.CONTACT_TO_EMAIL
    && process.env.SMTP_HOST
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
    requireTLS: port === 587,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

function validateContactPayload({ name, email, message }) {
  const trimmedName = String(name || '').trim();
  const trimmedEmail = String(email || '').trim().toLowerCase();
  const trimmedMessage = String(message || '').trim();
  if (!trimmedName || trimmedName.length > CONTACT_NAME_MAX) throw contactError('name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) throw contactError('email');
  if (!trimmedMessage || trimmedMessage.length < CONTACT_MESSAGE_MIN) throw contactError('message-short');
  if (trimmedMessage.length > CONTACT_MESSAGE_MAX) throw contactError('message-long');
  return { name: trimmedName, email: trimmedEmail, message: trimmedMessage };
}

const CONTACT_ACK_SITE_URL = process.env.CONTACT_ACK_SITE_URL || 'https://guez.io';
const CONTACT_EMAIL_DARK_BG = '#030303';

function contactEmailDarkBgStyle() {
  return `background-color:${CONTACT_EMAIL_DARK_BG};background-image:linear-gradient(${CONTACT_EMAIL_DARK_BG},${CONTACT_EMAIL_DARK_BG});`;
}

const CONTACT_LANG_LABELS = {
  fr: 'Français',
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
  nl: 'Nederlands',
  pt: 'Português',
  pl: 'Polski',
  ru: 'Русский',
  ja: '日本語',
  zh: '中文'
};

function formatContactTimestamp(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}/${get('year')}`;
}

function parseBrowserName(userAgent) {
  const ua = String(userAgent || '').trim();
  if (!ua) return 'Unknown';
  if (/Edg\//.test(ua)) return 'Microsoft Edge';
  if (/OPR\//.test(ua) || /Opera/.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/SamsungBrowser\//.test(ua)) return 'Samsung Internet';
  if (/Chrome\//.test(ua)) return 'Google Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  if (/Brave/.test(ua)) return 'Brave';
  return 'Unknown browser';
}

function parseLanguageLabel(acceptLanguage) {
  const header = String(acceptLanguage || '').trim();
  if (!header) return null;
  const primary = header.split(',')[0]?.trim().split(';')[0]?.trim();
  if (!primary) return null;
  const code = primary.split('-')[0]?.toLowerCase();
  if (!code) return primary;
  return CONTACT_LANG_LABELS[code] || primary.toUpperCase();
}

function buildContactSubmissionMeta(req, user = null) {
  const now = new Date();
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const forwardedFor = req.get('x-forwarded-for') || '';
  const userAgent = req.get('user-agent') || '';
  const referer = req.get('referer') || '';
  const host = req.get('host') || '';
  const acceptLanguage = req.get('accept-language') || '';

  return {
    submittedAtUtc: formatContactTimestamp(now, 'UTC'),
    submittedAtParis: formatContactTimestamp(now, 'Europe/Paris'),
    ip,
    forwardedFor: forwardedFor || null,
    browser: parseBrowserName(userAgent),
    referer: referer || null,
    host: host || null,
    pageUrl: referer || (host ? `${req.protocol || 'https'}://${host}/contact` : `${CONTACT_ACK_SITE_URL}/contact`),
    language: parseLanguageLabel(acceptLanguage),
    loggedInUser: user
      ? {
          id: user.id,
          username: user.username,
          email: user.email || null
        }
      : null
  };
}

function renderContactEmailShell({ pageTitle, bodyHtml, footerHtml = '' }) {
  const logoUrl = `${CONTACT_ACK_SITE_URL}/icons/pwa-192.png`;
  const darkBgStyle = contactEmailDarkBgStyle();

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" bgcolor="${CONTACT_EMAIL_DARK_BG}" style="margin:0;padding:0;${darkBgStyle}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <title>${escapeHtml(pageTitle)}</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td { background-color: ${CONTACT_EMAIL_DARK_BG} !important; }
  </style>
  <![endif]-->
  <style type="text/css">
    html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; ${darkBgStyle} }
    table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { border: 0; outline: none; text-decoration: none; display: block; }
    a { color: #34d399; }
    .email-shell { width: 100% !important; ${darkBgStyle} }
    .email-canvas { width: 560px !important; max-width: 560px !important; ${darkBgStyle} }
  </style>
</head>
<body bgcolor="${CONTACT_EMAIL_DARK_BG}" style="margin:0;padding:0;width:100%;${darkBgStyle}color:#fafafa;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <center class="email-shell" style="width:100%;${darkBgStyle}">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${CONTACT_EMAIL_DARK_BG}" class="email-shell" style="width:100%;${darkBgStyle}">
      <tr>
        <td align="center" bgcolor="${CONTACT_EMAIL_DARK_BG}" style="${darkBgStyle}padding:32px 0 40px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" bgcolor="${CONTACT_EMAIL_DARK_BG}" class="email-canvas" style="width:560px;max-width:560px;${darkBgStyle}">
            <tr>
              <td bgcolor="${CONTACT_EMAIL_DARK_BG}" style="padding:0 0 20px;border-bottom:1px solid #27272a;${darkBgStyle}">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" bgcolor="${CONTACT_EMAIL_DARK_BG}" style="${darkBgStyle}">
                  <tr>
                    <td bgcolor="${CONTACT_EMAIL_DARK_BG}" style="padding-right:12px;vertical-align:middle;${darkBgStyle}">
                      <a href="${CONTACT_ACK_SITE_URL}/" style="text-decoration:none;">
                        <img src="${logoUrl}" width="40" height="40" alt="guez.io" style="display:block;background:#000000;">
                      </a>
                    </td>
                    <td bgcolor="${CONTACT_EMAIL_DARK_BG}" style="vertical-align:middle;${darkBgStyle}">
                      <a href="${CONTACT_ACK_SITE_URL}/" style="text-decoration:none;color:#fafafa;font-size:24px;font-weight:700;letter-spacing:-0.05em;line-height:1;">guez.io</a>
                      <div style="margin-top:4px;font-size:11px;line-height:1.4;color:#71717a;letter-spacing:0.04em;text-transform:uppercase;">French Mythic+ leaderboards</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            ${bodyHtml}
            ${footerHtml}
          </table>
        </td>
      </tr>
    </table>
  </center>
</body>
</html>`;
}

function renderContactEmailCard(innerHtml) {
  return `<tr>
    <td bgcolor="${CONTACT_EMAIL_DARK_BG}" style="padding:24px 0 0;${contactEmailDarkBgStyle()}">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#0a0a0a" style="width:100%;background-color:#0a0a0a;border:1px solid #27272a;">
        <tr>
          <td bgcolor="#10b981" style="height:3px;background-color:#10b981;font-size:0;line-height:0;">&nbsp;</td>
        </tr>
        <tr>
          <td bgcolor="#0a0a0a" style="padding:28px 24px 24px;background-color:#0a0a0a;">
            ${innerHtml}
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

function renderContactMessageQuote(message, label = 'Message') {
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');
  return `<p style="margin:0 0 10px;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#52525b;">${escapeHtml(label)}</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#18181b" style="width:100%;background-color:#18181b;border:1px solid #27272a;border-left:3px solid #10b981;">
      <tr>
        <td bgcolor="#18181b" style="padding:16px 18px;font-size:14px;line-height:1.7;color:#e4e4e7;background-color:#18181b;">${safeMessage}</td>
      </tr>
    </table>`;
}

function renderContactMetaTable(meta) {
  const rows = [
    ['Submitted (UTC)', meta.submittedAtUtc],
    ['Submitted (Paris)', meta.submittedAtParis],
    ['IP address', meta.ip],
    ['X-Forwarded-For', meta.forwardedFor],
    ['Browser', meta.browser],
    ['Referer', meta.referer],
    ['Page URL', meta.pageUrl],
    ['Host', meta.host],
    ['Language', meta.language],
    ['Logged-in user', meta.loggedInUser
      ? `${meta.loggedInUser.username} (id ${meta.loggedInUser.id}${meta.loggedInUser.email ? `, ${meta.loggedInUser.email}` : ''})`
      : 'Guest (not logged in)']
  ].filter(([, value]) => value != null && String(value).trim() !== '');

  const rowHtml = rows.map(([label, value]) => `
    <tr>
      <td bgcolor="#18181b" style="padding:10px 12px;font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#71717a;border-top:1px solid #27272a;vertical-align:top;width:38%;background-color:#18181b;">${escapeHtml(label)}</td>
      <td bgcolor="#18181b" style="padding:10px 12px;font-size:13px;line-height:1.55;color:#e4e4e7;border-top:1px solid #27272a;word-break:break-word;background-color:#18181b;">${escapeHtml(String(value))}</td>
    </tr>`).join('');

  return `<p style="margin:0 0 10px;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#52525b;">Submission details</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#18181b" style="width:100%;background-color:#18181b;border:1px solid #27272a;">
      ${rowHtml}
    </table>`;
}

function buildOwnerNotificationHtml(payload, meta) {
  const safeName = escapeHtml(payload.name);
  const safeEmail = escapeHtml(payload.email);
  const bodyHtml = renderContactEmailCard(`
    <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#6ee7b7;">New contact form message</p>
    <p style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;color:#fafafa;letter-spacing:-0.03em;">${safeName}</p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:#d4d4d8;">Reply directly to this email to answer <a href="mailto:${safeEmail}" style="color:#34d399;text-decoration:none;font-weight:600;">${safeEmail}</a>.</p>
    ${renderContactMetaTable(meta)}
    <div style="height:20px;line-height:20px;font-size:0;">&nbsp;</div>
    ${renderContactMessageQuote(payload.message, 'Message')}
  `);

  return renderContactEmailShell({
    pageTitle: `New contact message from ${payload.name}`,
    bodyHtml
  });
}

function buildOwnerNotificationText(payload, meta) {
  const lines = [
    `New contact form message from ${payload.name} <${payload.email}>`,
    '',
    'Submission details',
    `Submitted (UTC): ${meta.submittedAtUtc}`,
    `Submitted (Paris): ${meta.submittedAtParis}`,
    `IP address: ${meta.ip}`
  ];
  if (meta.forwardedFor) lines.push(`X-Forwarded-For: ${meta.forwardedFor}`);
  lines.push(`Browser: ${meta.browser}`);
  if (meta.referer) lines.push(`Referer: ${meta.referer}`);
  lines.push(`Page URL: ${meta.pageUrl}`);
  if (meta.host) lines.push(`Host: ${meta.host}`);
  if (meta.language) lines.push(`Language: ${meta.language}`);
  if (meta.loggedInUser) {
    lines.push(`Logged-in user: ${meta.loggedInUser.username} (id ${meta.loggedInUser.id}${meta.loggedInUser.email ? `, ${meta.loggedInUser.email}` : ''})`);
  } else {
    lines.push('Logged-in user: Guest (not logged in)');
  }
  lines.push('', 'Message', payload.message);
  return lines.join('\n');
}

function buildOwnerNotificationMail(payload, meta) {
  return {
    from: smtpFromAddress(),
    to: process.env.CONTACT_TO_EMAIL,
    replyTo: payload.email,
    subject: `[guez.io contact] ${payload.name}`,
    text: buildOwnerNotificationText(payload, meta),
    html: buildOwnerNotificationHtml(payload, meta)
  };
}

async function sendOwnerNotification(transport, payload, meta, messageId) {
  const info = await transport.sendMail(buildOwnerNotificationMail(payload, meta));
  console.log(`[contact] owner mail sent for #${messageId} (${info.messageId || 'ok'})`);
}

// 2026-10-27 contact-push: Proton rejects the form mail (550 SpamAssassin), so the owner is told by an admin push.
// CONTACT_NOTIFY=mail (data/api-secrets.env + restart) restores the mail path below; any other value means push.
function contactNotifyMode() {
  return String(process.env.CONTACT_NOTIFY || '').trim().toLowerCase() === 'mail' ? 'mail' : 'push';
}

// Never throws and never blocks the visitor: on failure the message stays in /admin and only its id is logged.
function notifyContactPush(db, messageId, name) {
  db.setContactMessagePush(messageId, 'pending');
  return notifyAdminsOfContactMessage(db, { id: messageId, name })
    .then((r) => {
      const status = r.sent > 0 ? 'sent' : r.failed > 0 ? 'failed' : r.skipped === 'admin_pref' ? 'off' : 'none';
      if (status === 'failed') console.error(`[contact] #${messageId} push failed on ${r.failed} device(s)`);
      else console.log(`[contact] #${messageId} push ${status}${r.skipped ? ` (${r.skipped})` : ''}`);
      return status;
    })
    .catch((err) => {
      console.error(`[contact] #${messageId} push failed:`, err && err.message);
      return 'failed';
    })
    .then((status) => {
      try {
        db.setContactMessagePush(messageId, status);
      } catch (dbErr) {
        console.error(`[contact] #${messageId} push status not saved:`, dbErr.message);
      }
    });
}

// contact-push R1: over the global cap a human message is held (suspect, global-cap) without its own push. The admin gets
// at most one count-only summary every 6 h (persisted marker). Same never-throw rule: the visitor is never blocked.
const CONTACT_CAP_PUSH_EVERY_MS = 6 * 60 * 60 * 1000;
function notifyContactCapPush(db) {
  if (!db.claimContactCapPush(CONTACT_CAP_PUSH_EVERY_MS)) return Promise.resolve('throttled');
  const count = db.countContactCapHeld();
  return notifyAdminsOfContactCap(db, { count })
    .then((r) => {
      const status = r.sent > 0 ? 'sent' : r.failed > 0 ? 'failed' : r.skipped === 'admin_pref' ? 'off' : 'none';
      if (status === 'failed') console.error(`[contact] cap summary push failed on ${r.failed} device(s) (${count} held)`);
      else console.log(`[contact] cap summary push ${status} (${count} held)${r.skipped ? ` (${r.skipped})` : ''}`);
      return status;
    })
    .catch((err) => {
      console.error('[contact] cap summary push failed:', err && err.message);
      return 'failed';
    });
}

// 2026-10-27 contact-quarantine: /admin « Libérer ». Send the owner mail now; on failure the message remains suspicious.
// Claimed atomically (suspect -> releasing): two clicks or two tabs send at most one mail.
// contact-push: in push mode no mail and no push; one atomic UPDATE suspect -> released moves it to the normal inbox.
async function releaseSuspectContactMessage(db, id) {
  if (contactNotifyMode() === 'push') {
    if (!db.setContactMessageStatusFrom(id, 'suspect', 'released')) throw new Error('Message introuvable ou déjà traité.');
    return 'push';
  }
  if (!contactConfigured()) throw new Error('SMTP non configuré : message laissé dans Suspects.');
  const row = db.claimSuspectContactMessage(id);
  if (!row) throw new Error('Message introuvable ou déjà traité.');
  const received = new Date(`${String(row.created_at).replace(' ', 'T')}Z`);
  const meta = {
    submittedAtUtc: formatContactTimestamp(received, 'UTC'),
    submittedAtParis: formatContactTimestamp(received, 'Europe/Paris'),
    ip: 'not stored (held as suspect, released from /admin)',
    browser: 'not stored',
    pageUrl: `${CONTACT_ACK_SITE_URL}/contact`,
    loggedInUser: null
  };
  try {
    await sendOwnerNotification(createTransport(), row, meta, row.id);
  } catch (mailErr) {
    console.error(`[contact] release #${row.id} mail failed:`, mailErr.message);
    db.setContactMessageStatusFrom(row.id, 'releasing', 'suspect');
    db.updateContactMessageMail(row.id, { ownerSent: false, ackSent: false, mailError: mailErr.message });
    throw new Error(`Envoi refusé : ${mailErr.message}`);
  }
  db.setContactMessageStatusFrom(row.id, 'releasing', 'released');
  db.updateContactMessageMail(row.id, { ownerSent: true, ackSent: false, mailError: null });
  return 'mail';
}

function renderContactPage({ user, csrf, csrfToken, cspNonce, flash, values = {} }) {
  const flashHtml = flash
    ? `<div class="mb-6 p-3 border text-sm ${flash.type === 'ok' ? 'bg-emerald-900/30 border-emerald-700 text-emerald-400' : 'bg-red-900/30 border-red-800 text-red-300'}">${escapeHtml(flash.text)}</div>`
    : '';

  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Contact guez.io</title>
  <style>body { background: #0a0a0a; }.contact-extra { position: absolute; left: -10000px; top: auto; width: 1px; height: 1px; overflow: hidden; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}</style>
  ${renderSitePageHead(user)}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PAGE_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, SITE_CONTENT_PAGE, { csrfInput: csrf })}
    <h1 class="text-2xl font-bold mb-2">Contact</h1>
    <p class="text-zinc-400 text-sm mb-6">Questions, feedback, or bug reports about guez.io.</p>
    ${flashHtml}
    <form method="post" action="/contact" class="space-y-4 bg-zinc-900 border border-zinc-800 p-6">
      ${csrf}
      <input type="hidden" name="${CONTACT_TOKEN_FIELD}" value="${escapeHtml(issueContactFormToken())}">
      <div>
        <label class="block mb-1 text-sm text-zinc-400">Name</label>
        <input name="name" required maxlength="${CONTACT_NAME_MAX}" value="${escapeHtml(values.name || '')}" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">
      </div>
      <div>
        <label class="block mb-1 text-sm text-zinc-400">Email</label>
        <input type="email" name="email" required value="${escapeHtml(values.email || '')}" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">
      </div>
      <div>
        <div class="flex items-center justify-between gap-3 mb-1">
          <label class="text-sm text-zinc-400">Message</label>
          <span id="contact-message-count" class="text-xs text-zinc-500 tabular-nums">0 / ${CONTACT_MESSAGE_MAX}</span>
        </div>
        <textarea id="contact-message" name="message" required minlength="${CONTACT_MESSAGE_MIN}" maxlength="${CONTACT_MESSAGE_MAX}" rows="7" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">${escapeHtml(values.message || '')}</textarea>
      </div>
      <div class="contact-extra" aria-hidden="true">
        <label for="contact-url">Website</label>
        <input type="text" id="contact-url" name="${CONTACT_HONEYPOT_FIELD}" tabindex="-1" autocomplete="off" aria-hidden="true">
      </div>
      <button type="submit" id="contact-submit-btn" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950">Send message</button>
    </form>
  </div>
  ${renderSiteFooterWrapped(user)}
  <script>
    (function () {
      var form = document.querySelector('form[action="/contact"]');
      var btn = document.getElementById('contact-submit-btn');
      var message = document.getElementById('contact-message');
      var counter = document.getElementById('contact-message-count');
      var maxLen = ${CONTACT_MESSAGE_MAX};
      function refreshCount() {
        if (!message || !counter) return;
        var len = message.value.length;
        counter.textContent = len + ' / ' + maxLen;
        counter.classList.toggle('text-amber-400', len >= maxLen - 40);
        counter.classList.toggle('text-zinc-500', len < maxLen - 40);
      }
      if (message) {
        message.addEventListener('input', refreshCount);
        refreshCount();
      }
      if (!form || !btn) return;
      form.addEventListener('submit', function () {
        if (form.dataset.submitting === '1') return;
        form.dataset.submitting = '1';
        btn.disabled = true;
        btn.textContent = 'Sending…';
      });
    })();
  </script>
</body></html>`;
}

function registerContactRoutes(app, { db, getSessionUser }) {
  function sendContactPage(req, res, flash, values) {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const sessionUser = getSessionUser(req);
    const user = sessionUser ? db.getUserById(sessionUser.id) : null;
    res.send(renderContactPage({ user, csrf, csrfToken, cspNonce: res.locals.cspNonce, flash, values }));
  }

  app.get('/contact', (req, res) => {
    const errorCode = String(req.query.error || '');
    const flash = req.query.sent === '1'
      ? { type: 'ok', text: 'Thanks, your message was sent.' }
      : Object.hasOwn(CONTACT_ERRORS, errorCode)
        ? { type: 'err', text: CONTACT_ERRORS[errorCode] }
        : null;
    sendContactPage(req, res, flash);
  });

  app.post('/contact', async (req, res) => {
    try {
      const body = req.body || {};
      if (body[CONTACT_HONEYPOT_FIELD] || body.website) {
        console.warn(`[contact] honeypot filled, dropped (ip ${contactIpHash(req).slice(0, 8)})`);
        return res.redirect('/contact?sent=1');
      }
      const tokenProblem = contactFormTokenProblem(body[CONTACT_TOKEN_FIELD]);
      if (tokenProblem) {
        console.warn(`[contact] form token ${tokenProblem}, asked to resend (ip ${contactIpHash(req).slice(0, 8)})`);
        res.status(400);
        return sendContactPage(req, res, { type: 'err', text: CONTACT_RETRY_TEXT }, {
          name: String(body.name || '').slice(0, CONTACT_NAME_MAX),
          email: String(body.email || '').slice(0, 254),
          message: String(body.message || '').slice(0, CONTACT_MESSAGE_MAX)
        });
      }
      const payload = validateContactPayload(body);
      const ipHash = contactIpHash(req);
      let spam = { score: 0, reasons: [] };
      try {
        spam = scoreContactMessage(payload, db.listRecentContactMessages());
      } catch (scoreErr) {
        // The score must never block a visitor: on a bug, log it and deliver the message normally.
        console.error('[contact] spam score failed, message delivered unscored:', scoreErr.message);
      }
      const isSpam = spam.score >= CONTACT_SPAM_THRESHOLD;
      // Scored first so held spam keeps the per-IP limits but does not use the global mail cap.
      const limit = db.consumeContactRate(ipHash, CONTACT_LIMITS, { mail: !isSpam });
      if (limit && limit !== 'global-cap') {
        console.warn(`[contact] rate limit ${limit} (ip ${ipHash.slice(0, 8)})`);
        throw contactError('rate');
      }
      if (isSpam || limit === 'global-cap') {
        // Held in /admin Suspects without mail; the visitor still sees "sent".
        const reasons = limit === 'global-cap' ? [...spam.reasons, 'global-cap'] : spam.reasons;
        const heldId = db.saveContactMessage({ ...payload, status: 'suspect', spamScore: spam.score, spamReasons: reasons.join(' · '), ipHash });
        console.warn(`[contact] #${heldId} held as suspect, score ${spam.score} (${reasons.join(', ')})`);
        if (limit === 'global-cap' && !isSpam && contactNotifyMode() === 'push') {
          try {
            notifyContactCapPush(db);
          } catch (capErr) {
            console.error('[contact] cap summary push not started:', capErr.message);
          }
        }
        return res.redirect('/contact?sent=1');
      }
      const messageId = db.saveContactMessage({ ...payload, status: 'ok', spamScore: spam.score, spamReasons: spam.reasons.join(' · ') || null, ipHash });

      if (contactNotifyMode() === 'push') {
        try {
          notifyContactPush(db, messageId, payload.name);
        } catch (pushErr) {
          console.error(`[contact] #${messageId} push not started:`, pushErr.message);
        }
      } else if (contactConfigured()) {
        const sessionUser = getSessionUser(req);
        const user = sessionUser ? db.getUserById(sessionUser.id) : null;
        const meta = buildContactSubmissionMeta(req, user);
        try {
          await sendOwnerNotification(createTransport(), payload, meta, messageId);
          db.updateContactMessageMail(messageId, { ownerSent: true, ackSent: false, mailError: null });
        } catch (mailErr) {
          console.error(`[contact] owner mail failed for #${messageId}:`, mailErr.message);
          db.updateContactMessageMail(messageId, {
            ownerSent: false,
            ackSent: false,
            mailError: mailErr.message
          });
        }
      } else {
        db.updateContactMessageMail(messageId, {
          ownerSent: false,
          ackSent: false,
          mailError: 'smtp-not-configured'
        });
      }

      res.redirect('/contact?sent=1');
    } catch (err) {
      if (!err.contactCode) console.error('[contact] submit failed:', err.message);
      res.redirect(`/contact?error=${err.contactCode || 'failed'}`);
    }
  });
}

module.exports = { registerContactRoutes, contactConfigured, contactNotifyMode, releaseSuspectContactMessage };
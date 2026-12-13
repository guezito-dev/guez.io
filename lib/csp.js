const crypto = require('crypto');

const FORM_CONFIRM_ASSET = '/assets/form-confirm.js?v=20260716';

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function newCspNonce() {
  return crypto.randomBytes(16).toString('base64');
}

function buildContentSecurityPolicy(nonce) {
  const scriptNonce = `'nonce-${nonce}'`;
  return [
    "default-src 'self'",
    `script-src 'self' ${scriptNonce} https://cdnjs.cloudflare.com https://wow.zamimg.com`,
    "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://wow.zamimg.com",
    // blob: needed for PM attach previews + voice/ephemeral object URLs
    "img-src 'self' data: blob: https:",
    // nether.wowhead.com = self-hosted news videos ([video=embed] → /video-stream/…)
    "media-src 'self' blob: https://nether.wowhead.com",
    "font-src 'self' https://cdnjs.cloudflare.com data:",
    // nether.wowhead.com = spell tooltip API ; wowhead + zamimg = official FR hover tooltips (power.js)
    "connect-src 'self' https://raider.io https://nether.wowhead.com https://www.wowhead.com https://fr.wowhead.com https://wow.zamimg.com https://fcm.googleapis.com https://*.googleapis.com https://push.services.mozilla.com https://updates.push.services.mozilla.com https://fcmregistrations.googleapis.com https://web.push.apple.com https://*.push.apple.com",
    // YouTube, Twitch VODs, Raider.io raid-roster widgets in /news
    "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://player.twitch.tv https://clips.twitch.tv https://raider.io",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // 2026-10-25 security-fixes: every <form> posts to same-origin routes; none redirects off-site after POST.
    "form-action 'self'",
    "frame-ancestors 'self'"
  ].join('; ') + ';';
}

function inlineScript(nonce, js) {
  return `<script nonce="${escapeAttr(nonce)}">${js}</script>`;
}

function renderFormConfirmAssets() {
  return `<script src="${FORM_CONFIRM_ASSET}" defer></script>`;
}

function tagInlineScriptsWithNonce(html, nonce) {
  if (!nonce || !html) return html;
  return html.replace(/<script(?![^>]*\ssrc=)(?![^>]*\snonce=)/gi, `<script nonce="${escapeAttr(nonce)}"`);
}

function cspMiddleware(req, res, next) {
  const nonce = newCspNonce();
  res.locals.cspNonce = nonce;
  res.setHeader('Content-Security-Policy', buildContentSecurityPolicy(nonce));
  next();
}

module.exports = {
  newCspNonce,
  buildContentSecurityPolicy,
  inlineScript,
  renderFormConfirmAssets,
  tagInlineScriptsWithNonce,
  cspMiddleware
};
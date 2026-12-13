const crypto = require('crypto');
const QRCode = require('qrcode');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse
} = require('@simplewebauthn/server');
const db = require('./db');
const auth = require('./auth');
const { assertValidCsrf } = require('./security');
const { signedCookieOptions } = require('./security');
const { setSessionCookie, readSessionId } = require('./session-cookie');

const { encryptMfaSecret, decryptMfaSecret } = require('../lib/mfa-crypto');
const {
  generateTotpSecret,
  totpKeyUri,
  verifyTotpCode,
  generateBackupCodes,
  hashBackupCodes,
  BACKUP_CODE_COUNT
} = require('../lib/totp');
const { resolveWebAuthnConfig } = require('../lib/webauthn-config');
const {
  verifyUserTotpOrBackup
} = require('../lib/mfa-verify');
const { auditAuth } = require('../lib/security-audit');
const { inlineScript } = require('../lib/csp');
const { localTimeTag } = require('../lib/datetime-markup');

const MFA_PENDING_COOKIE = 'guezMfaPending';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const WEBAUTHN_CHALLENGE_TTL_MS = 2 * 60 * 1000;

function challengeExpiry(ms = CHALLENGE_TTL_MS) {
  return new Date(Date.now() + ms).toISOString();
}

function newChallengeId() {
  return crypto.randomBytes(32).toString('hex');
}

function mfaPendingCookieOptions(req) {
  return signedCookieOptions(5 * 60 * 1000, req);
}

function readMfaPendingId(req) {
  return req.signedCookies?.[MFA_PENDING_COOKIE] || null;
}

function setMfaPendingCookie(res, challengeId, req) {
  res.cookie(MFA_PENDING_COOKIE, challengeId, mfaPendingCookieOptions(req));
}

function clearMfaPendingCookie(res, req) {
  res.clearCookie(MFA_PENDING_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
  res.clearCookie(MFA_PENDING_COOKIE, signedCookieOptions(undefined, req));
}

function parsePasskeyTransports(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function renderMfaAssets() {
  return `<link rel="stylesheet" href="/assets/mfa.css?v=20261007accent">
  <script src="/assets/mfa-client.js?v=20260709d" defer></script>`;
}

function renderLoginMfaHead(csrfToken, cspNonce = '') {
  return `${renderMfaAssets()}${inlineScript(cspNonce, `window.__GUEZ_MFA__=${JSON.stringify({ csrfToken })};`)}`;
}

function renderBackupCodesPanel(id) {
  return `<div id="${id}" class="mfa-backup-codes hidden">
    <p class="mfa-backup-codes__title">Save these backup codes in a safe place (shown once):</p>
    <pre class="mfa-backup-codes__list"></pre>
    <div class="mfa-backup-codes__actions">
      <button type="button" class="mfa-backup-codes__copy" data-i18n="mfa.backup.copy">Copy codes</button>
      <button type="button" class="mfa-backup-codes__done" data-i18n="mfa.backup.done">I've saved my codes</button>
    </div>
  </div>`;
}

function renderLoginPasskeySection() {
  return `<div class="mt-3" id="login-passkey-section">
    <button type="button" id="login-passkey-btn" class="w-full border border-zinc-700 hover:border-accent text-zinc-200 py-3 text-sm transition-colors" data-i18n="auth.login.passkeyBtn">Sign in with passkey</button>
  </div>`;
}

function renderMfaSecuritySections(user, csrf, csrfToken, cspNonce = '') {
  const totp = db.getUserTotp(user.id);
  const passkeys = db.listUserPasskeys(user.id);
  const totpEnabled = Boolean(totp?.enabled_at);

  const totpBody = totpEnabled
    ? `<div class="mb-3">
        <p class="text-sm text-emerald-400/90" data-i18n="mfa.totp.enabled">Enabled</p>
        <p class="text-xs text-zinc-500 mt-0.5">${localTimeTag(totp.enabled_at)}</p>
      </div>
      <div class="space-y-3" id="mfa-totp-manage">
        <input type="text" id="mfa-totp-disable-code" inputmode="numeric" autocomplete="one-time-code" data-i18n-placeholder="mfa.totp.codePh" placeholder="6-digit code or backup code" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">
        <div class="flex flex-wrap gap-2">
          <button type="button" class="px-4 py-2 text-sm border border-red-900/50 text-red-400 hover:bg-red-950/30" id="mfa-totp-disable-btn" data-i18n="mfa.totp.disable">Disable 2FA</button>
          <button type="button" class="px-4 py-2 text-sm border border-zinc-700 text-zinc-300 hover:bg-zinc-800/80" id="mfa-totp-regen-btn" data-i18n="mfa.totp.regenBackup">Regenerate backup codes</button>
        </div>
        ${renderBackupCodesPanel('mfa-totp-regen-backup')}
      </div>`
    : `<p class="text-sm text-zinc-500 mb-3" data-i18n="profile.2fa.desc">Add an authenticator app (TOTP) for an extra layer of protection when signing in.</p>
      <div class="space-y-3" id="mfa-totp-setup">
        <button type="button" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" id="mfa-totp-setup-start" data-i18n="mfa.totp.enable">Enable 2FA</button>
        <div id="mfa-totp-setup-panel" class="hidden space-y-3 pt-2 border-t border-zinc-800">
          <img id="mfa-totp-qr" alt="TOTP QR code" class="bg-white p-2 w-40 h-40">
          <p class="text-xs text-zinc-500 break-all" id="mfa-totp-secret"></p>
          <input type="text" id="mfa-totp-setup-code" inputmode="numeric" autocomplete="one-time-code" data-i18n-placeholder="mfa.totp.codePh" placeholder="6-digit code" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">
          <button type="button" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" id="mfa-totp-setup-confirm" data-i18n="mfa.totp.confirm">Confirm and show backup codes</button>
          ${renderBackupCodesPanel('mfa-totp-setup-backup')}
        </div>
      </div>`;

  const passkeyRows = passkeys.length
    ? `<ul class="space-y-2 mb-3" id="mfa-passkey-list">${passkeys.map((pk) => `
        <li class="flex items-center justify-between gap-3 text-sm border border-zinc-800 px-3 py-2">
          <div class="min-w-0">
            <div class="text-zinc-300 font-medium">${escapeHtml(pk.device_name || 'Passkey')}</div>
            <div class="text-xs text-zinc-500 mt-0.5">${localTimeTag(pk.created_at)}</div>
          </div>
          <button type="button" class="shrink-0 text-xs text-red-400 hover:text-red-300 mfa-passkey-delete" data-passkey-id="${pk.id}">Remove</button>
        </li>`).join('')}</ul>`
    : '<p class="text-sm text-zinc-500 mb-3" data-i18n="mfa.passkey.none">No passkeys registered yet.</p>';

  const passkeyBody = `${passkeyRows}
    <div class="space-y-3" id="mfa-passkey-add">
      <input type="text" id="mfa-passkey-name" data-i18n-placeholder="mfa.passkey.namePh" placeholder="Device name (e.g. MacBook)" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">
      <button type="button" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" id="mfa-passkey-add-btn" data-i18n="mfa.passkey.add">Add passkey</button>
    </div>`;

  const { renderProfileCard } = require('../lib/profile-cards');
  return `${renderProfileCard({
    id: 'profile-2fa',
    title: 'Two-factor authentication',
    titleKey: 'profile.2fa.title',
    body: totpBody
  })}${renderProfileCard({
    id: 'profile-passkeys',
    title: 'Passkeys',
    titleKey: 'profile.passkey.title',
    body: passkeyBody
  })}${inlineScript(cspNonce, `window.__GUEZ_MFA__=${JSON.stringify({ csrfToken, totpEnabled })};`)}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function registerMfaRoutes(app, { requireAuth, checkRateLimit, pageShell, issueCsrfToken, csrfField }) {
  app.get('/login/2fa', (req, res) => {
    const pendingId = readMfaPendingId(req);
    const challenge = pendingId ? db.getAuthChallenge(pendingId) : null;
    if (!challenge || challenge.type !== 'totp_login') {
      clearMfaPendingCookie(res, req);
      return res.redirect('/login?error=Two-factor+session+expired.+Please+log+in+again.');
    }
    const csrf = csrfField(issueCsrfToken(req, res));
    const error = req.query.error ? String(req.query.error) : '';
    res.send(pageShell({
      title: 'Two-factor authentication · guez.io',
      backHref: '/login',
      body: `
        <div class="max-w-md mx-auto mt-10 p-8 bg-zinc-900 border border-zinc-800">
          ${error ? `<div class="mb-4 p-3 bg-red-900/30 border border-red-800 text-red-300 text-sm">${escapeHtml(error)}</div>` : ''}
          <h1 class="text-2xl font-bold mb-2">Two-factor authentication</h1>
          <p class="text-sm text-zinc-400 mb-6">Enter the 6-digit code from your authenticator app, or a backup code.</p>
          <form method="post" action="/login/2fa">
            ${csrf}
            <input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" class="w-full bg-black border border-zinc-700 p-3 mb-4 focus:outline-none focus:border-accent" required autofocus>
            <button type="submit" class="w-full bg-accent-strong hover:bg-accent py-3 font-medium transition-colors text-zinc-950">Continue</button>
          </form>
        </div>`
    }));
  });

  app.post('/login/2fa', async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-totp-login', 10, 15 * 60 * 1000);
      assertValidCsrf(req);
      const pendingId = readMfaPendingId(req);
      const challenge = pendingId ? db.getAuthChallenge(pendingId) : null;
      if (!challenge || challenge.type !== 'totp_login') {
        throw new Error('Two-factor session expired. Please log in again.');
      }
      const user = db.getUserById(challenge.user_id);
      if (!user) throw new Error('Not found');
      await verifyUserTotpOrBackup(user.id, req.body.code);
      db.deleteAuthChallenge(pendingId);
      clearMfaPendingCookie(res, req);
      const { sessionId, maxAge } = auth.createSessionForUser(user, true);
      setSessionCookie(res, sessionId, maxAge, req);
      auditAuth('login.success', req, { userId: user.id, username: user.username, method: 'totp' });
      return res.redirect(303, '/watchlist');
    } catch (e) {
      auditAuth('login.totp_failure', req, { reason: e.message });
      return res.redirect(303, `/login/2fa?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/api/mfa/status', requireAuth, (req, res) => {
    const totp = db.getUserTotp(req.user.id);
    res.json({
      totpEnabled: Boolean(totp?.enabled_at),
      backupCodesRemaining: totp?.backup_codes_json ? JSON.parse(totp.backup_codes_json).length : 0,
      passkeys: db.listUserPasskeys(req.user.id).map((pk) => ({
        id: pk.id,
        deviceName: pk.device_name,
        createdAt: pk.created_at,
        lastUsedAt: pk.last_used_at
      }))
    });
  });

  app.post('/api/mfa/totp/setup', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-totp-setup', 10, 15 * 60 * 1000);
      assertValidCsrf(req);
      const secret = generateTotpSecret();
      db.upsertPendingTotpSecret(req.user.id, encryptMfaSecret(secret));
      const uri = totpKeyUri(req.user.username, secret);
      const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 200 });
      res.json({ ok: true, qrDataUrl, secret, uri });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/totp/enable', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-totp-setup', 10, 15 * 60 * 1000);
      assertValidCsrf(req);
      const row = db.getUserTotp(req.user.id);
      if (!row?.secret_encrypted) throw new Error('Start 2FA setup first.');
      const secret = decryptMfaSecret(row.secret_encrypted);
      if (!verifyTotpCode(secret, req.body.code)) throw new Error('Invalid authentication code.');
      const backupCodes = generateBackupCodes(BACKUP_CODE_COUNT);
      const backupHashes = await hashBackupCodes(backupCodes);
      db.enableUserTotp(req.user.id, backupHashes);
      res.json({ ok: true, backupCodes });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/totp/disable', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-totp-setup', 10, 15 * 60 * 1000);
      assertValidCsrf(req);
      await verifyUserTotpOrBackup(req.user.id, req.body.code);
      db.disableUserTotp(req.user.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/totp/regenerate-backup', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-totp-setup', 5, 15 * 60 * 1000);
      assertValidCsrf(req);
      await verifyUserTotpOrBackup(req.user.id, req.body.code);
      const backupCodes = generateBackupCodes(BACKUP_CODE_COUNT);
      const backupHashes = await hashBackupCodes(backupCodes);
      db.updateTotpBackupCodes(req.user.id, backupHashes);
      res.json({ ok: true, backupCodes });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/passkey/register/options', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-passkey', 15, 15 * 60 * 1000);
      assertValidCsrf(req);
      const { rpName, rpID, origin } = resolveWebAuthnConfig(req);
      const existing = db.listUserPasskeys(req.user.id);
      const options = await generateRegistrationOptions({
        rpName,
        rpID,
        userName: req.user.username,
        userID: new Uint8Array(Buffer.from(String(req.user.id))),
        userDisplayName: req.user.username,
        attestationType: 'none',
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'preferred'
        },
        excludeCredentials: existing.map((pk) => ({
          id: pk.credential_id,
          transports: parsePasskeyTransports(pk.transports)
        }))
      });
      const challengeId = newChallengeId();
      db.createAuthChallenge(challengeId, req.user.id, 'passkey_register', {
        challenge: options.challenge,
        origin,
        rpID,
        deviceName: String(req.body.deviceName || '').trim().slice(0, 64) || 'Passkey'
      }, challengeExpiry(WEBAUTHN_CHALLENGE_TTL_MS));
      res.json({ options, challengeId });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/passkey/register/verify', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-passkey', 15, 15 * 60 * 1000);
      assertValidCsrf(req);
      const challengeId = String(req.body.challengeId || '');
      const stored = db.getAuthChallenge(challengeId);
      if (!stored || stored.type !== 'passkey_register' || stored.user_id !== req.user.id) {
        throw new Error('Passkey registration expired. Try again.');
      }
      const { origin, rpID, deviceName } = stored.payload;
      const verification = await verifyRegistrationResponse({
        response: req.body.credential,
        expectedChallenge: stored.payload.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true
      });
      if (!verification.verified || !verification.registrationInfo) {
        throw new Error('Passkey verification failed.');
      }
      const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
      db.insertUserPasskey(req.user.id, {
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        deviceName: deviceName || credentialDeviceType || 'Passkey',
        transports: credential.transports || []
      });
      db.deleteAuthChallenge(challengeId);
      res.json({ ok: true, backedUp: credentialBackedUp });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/passkey/:id/delete', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-passkey', 15, 15 * 60 * 1000);
      assertValidCsrf(req);
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) throw new Error('Passkey not found.');
      if (!db.deleteUserPasskey(id, req.user.id)) throw new Error('Passkey not found.');
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/passkey/login/options', async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-passkey-login', 15, 15 * 60 * 1000);
      const { rpID, origin } = resolveWebAuthnConfig(req);
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: 'preferred',
        allowCredentials: []
      });
      const challengeId = newChallengeId();
      db.createAuthChallenge(challengeId, null, 'passkey_login', {
        challenge: options.challenge,
        origin,
        rpID
      }, challengeExpiry(WEBAUTHN_CHALLENGE_TTL_MS));
      res.json({ options, challengeId });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/mfa/passkey/login/verify', async (req, res) => {
    try {
      checkRateLimit(req, 'mfa-passkey-login', 15, 15 * 60 * 1000);
      const challengeId = String(req.body.challengeId || '');
      const stored = db.getAuthChallenge(challengeId);
      if (!stored || stored.type !== 'passkey_login') {
        throw new Error('Passkey sign-in expired. Try again.');
      }
      const credentialId = req.body?.credential?.id;
      const passkey = db.getPasskeyByCredentialId(credentialId);
      if (!passkey) throw new Error('Unknown passkey.');
      const user = db.getUserById(passkey.user_id);
      if (!user) throw new Error('Not found');
      const verification = await verifyAuthenticationResponse({
        response: req.body.credential,
        expectedChallenge: stored.payload.challenge,
        expectedOrigin: stored.payload.origin,
        expectedRPID: stored.payload.rpID,
        credential: {
          id: passkey.credential_id,
          publicKey: Buffer.from(passkey.public_key, 'base64url'),
          counter: passkey.counter,
          transports: parsePasskeyTransports(passkey.transports)
        },
        requireUserVerification: true
      });
      if (!verification.verified) throw new Error('Passkey verification failed.');
      db.updatePasskeyCounter(passkey.id, verification.authenticationInfo.newCounter);
      db.deleteAuthChallenge(challengeId);
      const { sessionId, maxAge } = auth.createSessionForUser(user, true);
      setSessionCookie(res, sessionId, maxAge, req);
      res.json({ ok: true, redirect: '/watchlist' });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}

module.exports = {
  registerMfaRoutes,
  renderMfaAssets,
  renderLoginMfaHead,
  renderMfaSecuritySections,
  renderLoginPasskeySection,
  MFA_PENDING_COOKIE,
  setMfaPendingCookie,
  clearMfaPendingCookie,
  readMfaPendingId,
  newChallengeId,
  challengeExpiry
};
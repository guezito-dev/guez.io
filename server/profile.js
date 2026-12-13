const fs = require('fs');
const path = require('path');
const multer = require('multer');
const auth = require('./auth');
const db = require('./db');
const {
  avatarUrl,
  escapeHtml,
  userAvatarHtml,
  renderSiteHeader,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderActivityNotificationsAssets,
  isAdmin,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  SITE_NARROW_SHELL,
  SITE_PROFILE_BETA_SHELL,
  renderSiteFooterWrapped,
  renderFooterScrollAssets,
  renderClientAuthScript,
  FAVICON_LINK,
  renderFaviconLinkFromRequest
} = require('./nav');
const { notifyProfileChange } = require('../lib/profile-change-email');
const { issueCsrfToken, csrfField, assertValidCsrf } = require('./security');
const { readSessionId, clearSessionCookie, readOnboardingCookie, clearOnboardingCookie, setOnboardingCookie } = require('./session-cookie');
const {
  PROFILE_TABS_CSS,
  renderProfileTabNav,
  renderProfileTabPanels,
  renderProfileTabsScript,
  resolveProfileTab
} = require('../lib/profile-tabs');
const { isProfileBetaUser } = require('../lib/profile-beta');
const { PROFILE_CARD_CSS, renderProfileCard } = require('../lib/profile-cards');
const { PROFILE_DIRTY_SAVE_CSS, renderProfileDirtySaveScript } = require('../lib/profile-dirty-save');
const { renderPasswordGaugeMount, renderPasswordGaugeAssets } = require('../lib/password-strength-ui');
const { validateAvatarFile, extForAvatarMime, detectImageMime } = require('./avatar-validate');
const { cacheKey, CACHE_TTL_MS, cachePlayerAvatarFromProfile } = require('../lib/player-avatar-cache');
const { fetchCharacterProfile } = require('../lib/player-profile');
const {
  setBattlenetLeaderboardShare,
  parseShareBnetLeaderboardFlag
} = require('../lib/battlenet-leaderboard-share');
const { logBattlenetEvent } = require('../lib/battlenet-events');
const {
  profileSetupPending,
  isProfileOnboarding,
  renderProfileOnboardingWelcome,
  renderProfileSetupBannerStyles
} = require('../lib/profile-setup');
const { localTimeTag, LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { renderBattlenetProfileSection, BATTlenET_ROSTER_CSS } = require('./battlenet-routes');

const { getRosterForUser } = require('../lib/battlenet-account');
const { renderAvailabilityProfileSection, AVAILABILITY_GRID_CSS } = require('./availability-routes');
const { isBattlenetSsoEnabledForUser } = require('../lib/battlenet-feature');
const { renderProfileBlockedUsersSection, renderProfileBlocksScript } = require('./user-block-routes');


const { isTotpEnabledForUser, assertReauth, verifyUserPassword } = require('../lib/mfa-verify');
const { auditAuth } = require('../lib/security-audit');
const { inlineScript, renderFormConfirmAssets } = require('../lib/csp');
const { renderMfaAssets, renderMfaSecuritySections } = require('./mfa-routes');
const {
  PWA_ICON_THEMES,
  themeIconPaths
} = require('../lib/pwa-icon-themes');

const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

const PWA_ICON_PICKER_CSS = `
/* Home-screen icon picker · mobile only */
#pwa-icon-picker {
  display: none !important;
}
@media (max-width: 767px) {
  #pwa-icon-picker {
    display: block !important;
  }
  [data-profile-panel="account"].is-active #pwa-icon-picker {
    display: block !important;
  }
}
.pwa-icon-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
}
@media (max-width: 380px) {
  .pwa-icon-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.pwa-icon-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.3rem 0.5rem;
  border: 1px solid #3f3f46;
  background: #0a0a0a;
  color: #a1a1aa;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}
.pwa-icon-option:hover {
  border-color: #71717a;
  color: #e4e4e7;
}
.pwa-icon-option.is-selected {
  border-color: #10b981;
  color: #a7f3d0;
  background: rgba(16, 185, 129, 0.08);
  box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.25);
}
.pwa-icon-option img {
  width: 3rem;
  height: 3rem;
  border-radius: 0.55rem;
  display: block;
  background: #000;
  object-fit: cover;
}
.pwa-icon-option__label {
  font-size: 0.6rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-align: center;
  line-height: 1.2;
}
#pwa-icon-readd-note {
  margin-top: 0.75rem;
  font-size: 0.75rem;
  line-height: 1.45;
  color: #a1a1aa;
}
#pwa-icon-readd-note.hidden { display: none; }
`;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const USERNAME_CHANGE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function flashMessage(query) {
  if (query.registered === '1') {
    return {
      type: 'ok',
      i18nKey: 'profile.flash.registered',
      fallback: 'Account created. Add your recovery email below, then link Battle.net (optional) before your watchlist.'
    };
  }
  if (query.setup === 'required') {
    return {
      type: 'info',
      i18nKey: 'profile.flash.setupRequired',
      fallback: 'Add your recovery email to unlock your watchlist.'
    };
  }
  if (query.setup === 'password') {
    return {
      type: 'ok',
      i18nKey: 'profile.flash.setupPassword',
      fallback: 'Recovery email saved. Set your password below.'
    };
  }
  if (query.updated === 'avatar') {
    return { type: 'ok', i18nKey: 'profile.flash.avatarUpdated', fallback: 'Profile picture updated.' };
  }
  if (query.updated === 'username') {
    return { type: 'ok', i18nKey: 'profile.flash.usernameUpdated', fallback: 'Username updated.' };
  }
  if (query.updated === 'email') {
    return { type: 'ok', i18nKey: 'profile.flash.emailSaved', fallback: 'Recovery email saved.' };
  }
  if (query.updated === 'password') {
    return { type: 'ok', i18nKey: 'profile.flash.passwordUpdated', fallback: 'Password updated.' };
  }
  if (query.updated === 'bnet-share') {
    return { type: 'ok', i18nKey: 'profile.flash.bnetShareSaved', fallback: 'Battle.net sharing updated.' };
  }
  if (query.updated === 'notify') {
    return { type: 'ok', i18nKey: 'profile.flash.notifyUpdated', fallback: 'Profile change notifications updated.' };
  }

  if (query.updated === 'availability') {
    return { type: 'ok', i18nKey: 'profile.flash.availabilitySaved', fallback: 'Looking for Group schedule saved.' };
  }
  if (query.updated === 'availability-cleared') {
    return { type: 'ok', i18nKey: 'profile.flash.availabilityCleared', fallback: 'Looking for Group listing removed for this character.' };
  }
  if (query.updated === 'main') {
    return { type: 'ok', i18nKey: 'profile.flash.mainCharacterSaved', fallback: 'Main character updated.' };
  }
  if (query.updated === 'sessions') {
    return { type: 'ok', i18nKey: 'profile.flash.sessionsUpdated', fallback: 'Sessions updated.' };
  }
  if (query.linked === 'bnet') {
    return { type: 'ok', i18nKey: 'profile.flash.bnetLinked', fallback: 'Battle.net account linked.' };
  }
  if (query.error) return { type: 'err', text: String(query.error) };
  return null;
}

function renderFlash(msg) {
  if (!msg) return '';
  const cls = msg.type === 'ok'
    ? 'bg-emerald-900/30 border-emerald-700 text-emerald-400'
    : msg.type === 'info'
      ? 'bg-sky-950/40 border-sky-800/60 text-sky-200'
      : 'bg-red-900/30 border-red-800 text-red-300';
  if (msg.i18nKey) {
    return `<div class="mb-6 p-3 border text-sm ${cls}" data-i18n="${escapeHtml(msg.i18nKey)}" role="status">${escapeHtml(msg.fallback || '')}</div>`;
  }
  return `<div class="mb-6 p-3 border text-sm ${cls}" role="status">${escapeHtml(msg.text || '')}</div>`;
}

function defaultAvatarHtml(username) {
  const letter = escapeHtml((username || '?').charAt(0).toUpperCase());
  return `<div class="w-24 h-24 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-3xl font-bold text-emerald-400">${letter}</div>`;
}

function renderProfileNotifyOption(user) {
  if (!user.email) {
    return `<p class="text-xs text-zinc-500 mt-3" data-i18n="profile.email.notifyHint">Save a recovery email above to enable email alerts when your profile changes.</p>`;
  }
  const checked = user.notify_profile_changes ? 'checked' : '';
  return `<label class="mt-4 flex items-start gap-3 cursor-pointer group">
    <input type="checkbox" name="notify_profile_changes" value="1" class="mt-0.5 accent-accent" ${checked}>
    <span class="text-sm text-zinc-400 group-hover:text-zinc-300" data-i18n="profile.email.notifyLabel">Email me when my profile changes (username, password, picture, or social links).</span>
  </label>`;
}

function renderProfileSessionsSection(user, csrf, currentSessionId) {
  const sessions = db.getSessionsForUser(user.id);
  const now = Date.now();
  const activeSessions = sessions.filter((s) => new Date(s.expires_at).getTime() > now);
  const otherActive = activeSessions.filter((s) => s.id !== currentSessionId);

  const rows = sessions.length
    ? sessions.map((s) => {
        const active = new Date(s.expires_at).getTime() > now;
        const isCurrent = s.id === currentSessionId;
        const rowClass = isCurrent ? 'session-row-current' : '';
        const status = isCurrent
          ? '<span class="text-emerald-400 text-xs" data-i18n="profile.sessions.current">This device</span>'
          : (active
            ? `<form method="post" action="/profile/sessions/revoke" class="inline">
                ${csrf}
                <input type="hidden" name="sessionId" value="${escapeHtml(s.id)}">
                <button type="submit" class="text-xs text-red-400 hover:text-red-300" data-i18n="profile.sessions.revoke">Revoke</button>
              </form>`
            : '<span class="text-zinc-600 text-xs" data-i18n="profile.sessions.expired">Expired</span>');
        return `<tr class="border-b border-zinc-800 ${rowClass}">
          <td class="py-2.5 pr-3 text-xs text-zinc-500 font-mono">${escapeHtml(s.id.slice(0, 10))}…</td>
          <td class="py-2.5 pr-3 text-sm text-zinc-400">${localTimeTag(s.created_at)}</td>
          <td class="py-2.5 pr-3 text-sm text-zinc-400">${localTimeTag(s.expires_at)}</td>
          <td class="py-2.5 pr-3 text-center text-xs text-zinc-500">${s.remember ? 'Yes' : 'No'}</td>
          <td class="py-2.5 text-right">${status}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="5" class="py-4 text-center text-sm text-zinc-500" data-i18n="profile.sessions.none">No sessions.</td></tr>';

  const revokeOthers = otherActive.length
    ? `<form method="post" action="/profile/sessions/revoke-others" class="mt-4" data-i18n-confirm="profile.sessions.revokeOthersConfirm" data-confirm-fallback="Revoke all other sessions?">
        ${csrf}
        <button type="submit" class="text-sm text-red-400 hover:text-red-300 border border-red-900/50 px-3 py-1.5 hover:bg-red-950/30" data-i18n="profile.sessions.revokeOthers">Revoke all other sessions (${otherActive.length})</button>
      </form>`
    : '';

  const summaryMeta = activeSessions.length
    ? `${activeSessions.length} active${otherActive.length ? ` · ${otherActive.length} other device${otherActive.length === 1 ? '' : 's'}` : ''}`
    : 'No active sessions';

  return `
    <section id="profile-sessions" class="profile-card scroll-mt-6">
      <details class="sessions-disclosure">
        <summary>
          <div>
            <h2 class="text-sm font-semibold text-zinc-200" data-i18n="profile.sessions.title">Active sessions</h2>
            <p class="sessions-summary-meta">${summaryMeta}</p>
          </div>
          <i class="fa-solid fa-chevron-down sessions-chevron" aria-hidden="true"></i>
        </summary>
        <p class="text-sm text-zinc-500 mt-4 mb-3" data-i18n="profile.sessions.desc">Devices where you are logged in. Revoke any session you do not recognize.</p>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="text-xs text-zinc-500 uppercase border-b border-zinc-800">
              <tr>
                <th class="py-2 pr-3 font-medium" data-i18n="profile.sessions.colId">Session</th>
                <th class="py-2 pr-3 font-medium" data-i18n="profile.sessions.colCreated">Created</th>
                <th class="py-2 pr-3 font-medium" data-i18n="profile.sessions.colExpires">Expires</th>
                <th class="py-2 pr-3 font-medium text-center" data-i18n="profile.sessions.colRemember">Remember</th>
                <th class="py-2 text-right font-medium"></th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${revokeOthers}
      </details>
    </section>`;
}

function renderProfileSecurityExtras(user, csrf, csrfToken, useCards = false, cspNonce = '') {
  if (user && useCards) {
    return renderMfaSecuritySections(user, csrf, csrfToken, cspNonce);
  }
  const soonBadge = '<span class="security-soon-badge" data-i18n="profile.security.soon">Coming soon</span>';
  if (useCards) {
    return `${renderProfileCard({
      id: 'profile-2fa',
      title: 'Two-factor authentication',
      titleKey: 'profile.2fa.title',
      body: `<div class="flex justify-between items-start gap-2 mb-2">${soonBadge}</div><p class="text-sm text-zinc-500" data-i18n="profile.2fa.desc">Add an authenticator app (TOTP) for an extra layer of protection when signing in.</p>`
    })}${renderProfileCard({
      id: 'profile-passkeys',
      title: 'Passkeys',
      titleKey: 'profile.passkey.title',
      body: `<div class="flex justify-between items-start gap-2 mb-2">${soonBadge}</div><p class="text-sm text-zinc-500" data-i18n="profile.passkey.desc">Sign in with Face ID, Touch ID, or a security key. No password needed on trusted devices.</p>`
    })}`;
  }
  return `
    <section class="security-card security-card--soon mb-6">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 class="text-lg font-semibold">Two-factor authentication</h2>
        ${soonBadge}
      </div>
      <p class="text-sm text-zinc-500">Add an authenticator app (TOTP) for an extra layer of protection when signing in.</p>
    </section>
    <section class="security-card security-card--soon mb-6">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 class="text-lg font-semibold">Passkeys</h2>
        ${soonBadge}
      </div>
      <p class="text-sm text-zinc-500">Sign in with Face ID, Touch ID, or a security key. No password needed on trusted devices.</p>
    </section>`;
}

function renderProfileDeleteSection(user, csrf, useCards = false) {
  const totpField = isTotpEnabledForUser(user)
    ? `<input type="text" name="totpCode" inputmode="numeric" autocomplete="one-time-code" data-i18n-placeholder="mfa.totp.codePh" placeholder="6-digit code or backup code" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-red-500">`
    : '';
  const body = `<p class="text-sm text-zinc-500 mb-4" data-i18n="profile.delete.desc">Permanently delete your account, watchlist, and profile picture. This cannot be undone.</p>
      <form method="post" action="/profile/delete" class="space-y-3" data-i18n-confirm="profile.delete.confirm" data-confirm-fallback="Delete your account permanently? This cannot be undone.">
        ${csrf}
        <input type="password" name="password" data-i18n-placeholder="profile.password.currentPh" placeholder="Current password" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-red-500" required>
        ${totpField}
        <button type="submit" class="px-4 py-2 text-sm border border-red-800 text-red-400 hover:bg-red-950/50" data-i18n="profile.delete.submit">Delete account</button>
      </form>`;
  if (useCards) {
    return renderProfileCard({
      id: 'profile-delete',
      title: 'Delete account',
      titleKey: 'profile.delete.title',
      accent: 'danger',
      body
    });
  }
  return `
    <section id="profile-delete" class="bg-zinc-900 border border-red-900/40 p-6">
      <h2 class="text-lg font-semibold mb-2 text-red-400" data-i18n="profile.delete.title">Delete account</h2>
      ${body}
    </section>`;
}

function renderProfileSsoUsernameBanner(user) {
  return `<p class="text-sm text-zinc-500 mb-6">
    <span data-i18n="profile.sso.usernameLabel">Your login username</span>:
    <span class="text-zinc-200 font-medium">${escapeHtml(user.username)}</span>.
    <span data-i18n="profile.sso.usernameHint">Use it with your email on the login or forgot-password page.</span>
  </p>`;
}

function renderProfilePasswordSection(csrf, useCards = false, opts = {}) {
  const initial = Boolean(opts.initialPassword);
  const lead = initial
    ? `${opts.hasEmail ? '<p class="text-sm text-emerald-400/90 mb-2" data-i18n="profile.password.initialNext">Set your guez.io password to finish setup.</p>' : ''}<p class="text-sm text-zinc-500 mb-3" data-i18n="profile.password.initialLeadShort">Choose a password for guez.io.</p>`
    : '';
  const action = initial ? '/profile/password/initial' : '/profile/password';
  const currentField = initial
    ? ''
    : '<input type="password" name="currentPassword" data-i18n-placeholder="profile.password.currentPh" placeholder="Current password" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent">';
  const saveKey = initial ? 'profile.password.initialSave' : 'profile.password.save';
  const passwordId = initial ? 'profile-initial-password' : 'profile-new-password';
  const borderTone = initial ? 'border-emerald-800/60' : 'border-zinc-700';
  const body = `${lead}<form method="post" action="${action}" class="space-y-3" data-profile-form>
        ${csrf}
        ${currentField}
        <div>
          <input type="password" name="newPassword" id="${passwordId}" data-i18n-placeholder="profile.password.newPh" placeholder="New password (min. 8)" class="w-full bg-black border ${borderTone} p-3 text-sm focus:outline-none focus:border-accent" required>
          ${renderPasswordGaugeMount(passwordId)}
        </div>
        <input type="password" name="confirmPassword" data-i18n-placeholder="profile.password.confirmPh" placeholder="Confirm new password" class="w-full bg-black border ${borderTone} p-3 text-sm focus:outline-none focus:border-accent" required>
        <button type="submit" class="profile-form-save px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" data-i18n="${saveKey}">${initial ? 'Set password' : 'Change password'}</button>
      </form>`;
  if (useCards) {
    return renderProfileCard({
      id: 'profile-password',
      title: 'Password',
      titleKey: 'profile.password',
      accent: initial ? 'emerald' : '',
      body
    });
  }
  return `
    <section id="profile-password" class="security-card mb-6 scroll-mt-6">
      <h2 class="text-lg font-semibold mb-4" data-i18n="profile.password">Password</h2>
      ${body}
    </section>`;
}

function renderProfileUsernameSection(user, usernameState, csrf) {
  return `
    <section class="bg-zinc-900 border border-zinc-800 p-6 mb-6">
      <h2 class="text-lg font-semibold mb-4" data-i18n="profile.username">Username</h2>
      <p class="text-sm text-zinc-500 mb-3 flex items-center gap-2"><span data-i18n="profile.username.current">Current:</span> ${userAvatarHtml(user, 'w-6 h-6')}<span class="text-emerald-400">${escapeHtml(user.username)}</span></p>
      <p class="text-xs text-zinc-500 mb-3">${usernameState.hintHtml || escapeHtml(usernameState.hint)}</p>
      <form method="post" action="/profile/username" class="space-y-3" autocomplete="off">
        ${csrf}
        <input
          type="text"
          name="username"
          id="profile-new-username"
          data-i18n-placeholder="profile.username.newPh"
          placeholder="New username"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="none"
          spellcheck="false"
          enterkeyhint="done"
          inputmode="text"
          data-no-autofocus="1"
          class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent disabled:opacity-50 disabled:cursor-not-allowed"
          ${usernameState.canChange ? 'readonly' : 'disabled'}
        >
        <button type="submit" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed text-zinc-950" ${usernameState.canChange ? '' : 'disabled'} data-i18n="profile.username.save">Save username</button>
      </form>
    </section>`;
}

function usernameChangeState(user) {
  if (!user.username_changed_at) {
    return { canChange: true, hint: 'You can change your username once every 7 days.' };
  }
  const last = new Date(user.username_changed_at).getTime();
  const remaining = USERNAME_CHANGE_COOLDOWN_MS - (Date.now() - last);
  if (remaining <= 0) {
    return { canChange: true, hint: 'You can change your username once every 7 days.' };
  }
  const next = new Date(last + USERNAME_CHANGE_COOLDOWN_MS);
  return {
    canChange: false,
    hintHtml: `You can change your username again after ${localTimeTag(next.toISOString())}.`
  };
}

function registerProfileRoutes(app, { DATA_DIR, requireAuth, checkRateLimit, errorPage, pageShell }) {
  const avatarsDir = path.join(DATA_DIR, 'avatars');
  if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true, mode: 0o770 });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, avatarsDir),
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[file.mimetype] || '.img';
      cb(null, `user_${req.user.id}${ext}`);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      const mime = file.mimetype || '';
      if (!mime || mime === 'application/octet-stream' || ALLOWED_MIME.has(mime) || mime.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('Only JPG, PNG, WebP or GIF images are allowed'));
      }
    }
  });

  /** First bytes are PNG / JPEG / WebP / GIF (missing, empty or junk file -> false). */
  function avatarFileIsImage(filePath) {
    let fd;
    try {
      fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(12);
      const n = fs.readSync(fd, buf, 0, 12, 0);
      return Boolean(detectImageMime(buf.subarray(0, n)));
    } catch {
      return false;
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  }

  /** Same look as the letter fallback of userAvatarHtml (zinc-800 disc, emerald-400 initial). */
  function sendDefaultAvatar(res, user) {
    // first code point (Array.from), not charAt(0): an emoji-first name must not give a lone surrogate (U+FFFD)
    const first = Array.from(String(user.username || '').trim())[0] || '?';
    const letter = escapeHtml(first.toUpperCase());
    // no-cache (revalidate via ETag): after an upload or a main change the header must not keep the old image
    res.set('Cache-Control', 'public, no-cache');
    res.type('image/svg+xml').send(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">`
      + `<circle cx="48" cy="48" r="47.5" fill="#27272a" stroke="#3f3f46"/>`
      + `<text x="48" y="48" dy=".35em" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="700" fill="#34d399">${letter}</text>`
      + `</svg>`
    );
  }

  // Main character portraits come from the shared /player-avatar cache (data/player-avatars).
  // Never fetched inside the request: a miss or a stale entry queues one background refresh,
  // one at a time, at most once per character every 6 h (keys bounded by verified_characters).
  const MAIN_AVATAR_RETRY_MS = 6 * 60 * 60 * 1000;
  const mainAvatarAttempts = new Map();
  let mainAvatarRefreshBusy = false;

  function queueMainAvatarRefresh(name, realmSlug) {
    const key = cacheKey(name, realmSlug);
    const last = mainAvatarAttempts.get(key);
    if (mainAvatarRefreshBusy || (last && Date.now() - last < MAIN_AVATAR_RETRY_MS)) return;
    mainAvatarRefreshBusy = true;
    mainAvatarAttempts.set(key, Date.now());
    setImmediate(async () => {
      try {
        const profile = await fetchCharacterProfile(name, realmSlug);
        const entry = await cachePlayerAvatarFromProfile(name, realmSlug, profile, DATA_DIR);
        if (!entry) console.warn(`[avatar] no portrait for main character ${key}`);
      } catch (err) {
        console.warn(`[avatar] main character portrait refresh failed for ${key}: ${err?.message || err}`);
      } finally {
        mainAvatarRefreshBusy = false;
      }
    });
  }

  // player-avatars/index.json (~1.3 MB) is parsed again only when its mtime or size changes (304 revalidations stay cheap)
  let mainAvatarIndex = { key: '', data: {} };
  function cachedAvatarEntry(name, realmSlug) {
    const idxPath = path.join(DATA_DIR, 'player-avatars', 'index.json');
    let st;
    try { st = fs.statSync(idxPath); } catch { return null; }
    const k = st.mtimeMs + ':' + st.size;
    if (mainAvatarIndex.key !== k) {
      try { mainAvatarIndex = { key: k, data: JSON.parse(fs.readFileSync(idxPath, 'utf8')) }; }
      catch { return null; } // write in progress: letter disc this time
    }
    const e = mainAvatarIndex.data[cacheKey(name, realmSlug)];
    if (!e?.file) return null;
    const filePath = path.join(DATA_DIR, 'player-avatars', e.file);
    if (!fs.existsSync(filePath)) return null;
    const stale = e.cachedAt && Date.now() - e.cachedAt > CACHE_TTL_MS;
    return { ...e, stale: Boolean(stale), filePath };
  }

  /** Sends the cached main character portrait; false when there is none (caller sends the letter disc). */
  function sendMainCharacterAvatar(res, user) {
    const main = db.getVerifiedCharacterByUserId(user.id);
    if (!main?.name || !main.realm_slug) return false;
    const entry = cachedAvatarEntry(main.name, main.realm_slug);
    if (!entry || entry.stale) queueMainAvatarRefresh(main.name, main.realm_slug);
    if (!entry?.filePath || !avatarFileIsImage(entry.filePath)) return false;
    res.set('Cache-Control', 'public, no-cache');
    res.sendFile(entry.filePath);
    return true;
  }

  app.get('/avatar/:userId', (req, res) => {
    if (!/^[1-9]\d{0,8}$/.test(req.params.userId)) return res.status(404).end();
    const userId = parseInt(req.params.userId, 10);
    const user = Number.isFinite(userId) ? db.getUserById(userId) : null;
    if (!user) return res.status(404).end();
    if (user.profile_image) {
      const filePath = path.join(avatarsDir, user.profile_image);
      if (avatarFileIsImage(filePath)) return res.sendFile(filePath);
    }
    if (sendMainCharacterAvatar(res, user)) return;
    sendDefaultAvatar(res, user);
  });

  /** Prevent iOS from opening “Fill username” on /profile load (readonly until user taps). */
  function renderProfileNoAutofocusScript(cspNonce = '') {
    return inlineScript(cspNonce, `(function () {
  function unlock(el) {
    if (!el || el.disabled) return;
    if (el.hasAttribute('readonly')) el.removeAttribute('readonly');
  }
  function arm(el) {
    if (!el || el.disabled) return;
    if (!el.hasAttribute('readonly')) el.setAttribute('readonly', 'readonly');
    el.addEventListener('pointerdown', function () { unlock(el); }, { once: true, passive: true });
    el.addEventListener('touchstart', function () { unlock(el); }, { once: true, passive: true });
    el.addEventListener('focus', function () { unlock(el); });
  }
  function blurIfAutofocused() {
    var active = document.activeElement;
    if (!active || !active.matches || !active.matches('input[data-no-autofocus="1"]')) return;
    active.blur();
  }
  document.querySelectorAll('input[data-no-autofocus="1"]').forEach(arm);
  blurIfAutofocused();
  requestAnimationFrame(blurIfAutofocused);
  setTimeout(blurIfAutofocused, 0);
  setTimeout(blurIfAutofocused, 120);
})();`);
  }

  function renderProfileAvatarScript(cspNonce = '') {
    return inlineScript(cspNonce, `(function () {
  var form = document.getElementById('avatar-form');
  if (!form) return;
  var input = form.querySelector('input[name="avatar"]');
  var btn = form.querySelector('[data-avatar-upload]');
  function syncBtn() {
    if (btn) btn.disabled = !(input && input.files && input.files.length);
  }
  if (input) {
    input.addEventListener('change', syncBtn);
    syncBtn();
  }
  form.addEventListener('submit', function (e) {
    if (!input || !input.files || !input.files.length) {
      e.preventDefault();
      return;
    }
    if (form.dataset.avatarSubmitting === '1') {
      e.preventDefault();
      return;
    }
    form.dataset.avatarSubmitting = '1';
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = (window.guezI18n && window.guezI18n.t && window.guezI18n.t('profile.avatar.uploading')) || 'Uploading…';
    }
  });
})();`);
  }

  function renderProfileAvatarSection(user, profileSetup, csrf, useCards = false) {
    const img = avatarUrl(user);
    const avatarBlock = img
      ? `<img id="profile-avatar-img" src="${img}?t=${Date.now()}" alt="Avatar" class="w-24 h-24 rounded-full object-cover border border-zinc-700">`
      : defaultAvatarHtml(user.username);
    const body = `<div class="profile-avatar-layout">
      <div class="profile-avatar-visual flex justify-center mb-4 lg:mb-0">${avatarBlock}</div>
      <div class="profile-avatar-upload">
        ${profileSetup.needsAvatar ? '<p class="text-sm text-emerald-400/90 mb-3" data-i18n="profile.avatar.lead">Optional. Add a picture and it appears next to your username in the site header.</p>' : ''}
        <form id="avatar-form" method="post" action="/profile/avatar" enctype="multipart/form-data">
          ${csrf}
          <input type="file" name="avatar" accept="image/jpeg,image/png,image/webp,image/gif" class="text-sm text-zinc-400 w-full">
          <button type="submit" data-avatar-upload class="mt-3 px-4 py-2 text-sm bg-accent-strong hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed text-zinc-950" disabled data-i18n="profile.avatar.upload">Upload picture</button>
        </form>
        <p class="text-xs text-zinc-500 mt-2" data-i18n="profile.avatar.hint">Max 2 MB. JPG, PNG, WebP or GIF. Pick a file, then click Upload.</p>
      </div>
    </div>`;
    if (useCards) {
      return renderProfileCard({
        id: 'profile-avatar',
        title: 'Profile picture',
        titleKey: 'profile.avatar.title',
        accent: profileSetup.needsAvatar ? 'emerald' : '',
        body
      });
    }
    return `
    <section id="profile-avatar" class="bg-zinc-900 border ${profileSetup.needsAvatar ? 'border-emerald-800/60' : 'border-zinc-800'} p-6 mb-6">
      <h2 class="text-lg font-semibold ${profileSetup.needsAvatar ? 'mb-1' : 'mb-4'}">Profile picture</h2>
      ${body}
    </section>`;
  }

  function renderPwaIconPickerSection(useCards = false) {
    const options = PWA_ICON_THEMES.map((t) => {
      const paths = themeIconPaths(t.id);
      return `<button type="button" class="pwa-icon-option" data-pwa-icon-option="${escapeHtml(t.id)}" aria-pressed="false" data-i18n-title="${escapeHtml(t.labelKey)}" title="${escapeHtml(t.labelFallback)}">
        <img src="${escapeHtml(paths.preview)}" width="48" height="48" alt="" loading="lazy">
        <span class="pwa-icon-option__label" data-i18n="${escapeHtml(t.labelKey)}">${escapeHtml(t.labelFallback)}</span>
      </button>`;
    }).join('');
    const body = `
      <p class="text-sm text-zinc-500 mb-3" data-i18n="profile.pwaIcon.desc">Choose a home-screen icon (class colors on black). Safari only uses the icon after this page reloads. Then: Share → Add to Home Screen. Delete any old shortcut first.</p>
      <div class="pwa-icon-grid" role="group" data-i18n-aria-label="profile.pwaIcon.groupAria" aria-label="Home screen icon styles">
        ${options}
      </div>
      <p id="pwa-icon-readd-note" class="hidden" role="status" data-i18n="profile.pwaIcon.readd">Icon saved. Stay on guez.io, then Share → Add to Home Screen. If an old shortcut remains, delete it first.</p>
      <p class="text-xs text-zinc-600 mt-2" data-i18n="profile.pwaIcon.defaultHint">Default: Classic (white G on black). Other options use official class colors. Safari only picks up the icon from a full page load after you choose it.</p>`;
    if (useCards) {
      return renderProfileCard({
        id: 'pwa-icon-picker',
        title: 'Home screen icon',
        titleKey: 'profile.pwaIcon.title',
        body
      });
    }
    return `
    <section id="pwa-icon-picker" class="pwa-icon-picker bg-zinc-900 border border-zinc-800 p-6 mb-6">
      <h2 class="text-lg font-semibold mb-2" data-i18n="profile.pwaIcon.title">Home screen icon</h2>
      ${body}
    </section>`;
  }

  function renderProfileIdentitySection(user, usernameState, csrf, useCards = false) {
    const body = `
      <p class="text-sm text-zinc-500 mb-3 flex items-center gap-2"><span data-i18n="profile.username.current">Current:</span> ${userAvatarHtml(user, 'w-6 h-6')}<span class="text-emerald-400">${escapeHtml(user.username)}</span></p>
      <p class="text-xs text-zinc-500 mb-3">${usernameState.hintHtml || escapeHtml(usernameState.hint)}</p>
      <form method="post" action="/profile/username" class="space-y-3" data-profile-form autocomplete="off">
        ${csrf}
        <input
          type="text"
          name="username"
          id="profile-new-username"
          data-i18n-placeholder="profile.username.newPh"
          placeholder="New username"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="none"
          spellcheck="false"
          enterkeyhint="done"
          inputmode="text"
          data-no-autofocus="1"
          class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent disabled:opacity-50 disabled:cursor-not-allowed"
          ${usernameState.canChange ? 'readonly' : 'disabled'}
        >
        <button type="submit" class="profile-form-save px-4 py-2 text-sm bg-accent-strong hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed text-zinc-950" ${usernameState.canChange ? '' : 'disabled'} data-i18n="profile.username.save">Save username</button>
      </form>`;
    if (useCards) {
      return renderProfileCard({
        id: 'profile-identity',
        title: 'Identity',
        titleKey: 'profile.identity.title',
        body
      });
    }
    return renderProfileUsernameSection(user, usernameState, csrf);
  }

  function renderEmailReauthFields(user) {
    if (!user.email) return '';
    return `<input type="password" name="currentPassword" autocomplete="current-password" data-i18n-placeholder="profile.password.currentPh" placeholder="Current password" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent" required>`;
  }

  function renderProfileEmailSection(user, profileSetup, csrf, onboarding, opts = {}) {
    const leadKey = profileSetup.needsEmail
      ? (opts.ssoOnboarding ? 'profile.email.lead.ssoShort' : (onboarding ? 'profile.email.lead.onboarding' : 'profile.email.lead.required'))
      : 'profile.email.lead.optional';
    const saveKey = onboarding && profileSetup.needsEmail ? 'profile.email.saveContinue' : 'profile.email.save';
    const emailTone = profileSetup.needsEmail ? 'text-emerald-400/90' : 'text-zinc-500';
    const startHereNote = onboarding && profileSetup.needsEmail
      ? '<p class="text-sm text-emerald-400/90 mb-2">Start here to finish setup.</p>'
      : '';
    const body = `${startHereNote}<p class="text-sm ${emailTone} mb-3" data-i18n="${leadKey}">If you forget your password, request a reset link on the forgot-password page using your username or this email address.</p>
      <form method="post" action="/profile/email" class="space-y-3" data-profile-form>
        ${csrf}
        <input type="email" name="email" value="${escapeHtml(user.email || '')}" data-i18n-placeholder="profile.email.placeholder" placeholder="you@example.com" class="w-full bg-black border ${profileSetup.needsEmail ? 'border-emerald-800/60' : 'border-zinc-700'} p-3 text-sm focus:outline-none focus:border-accent" ${onboarding && profileSetup.needsEmail ? 'autofocus' : ''}>
        ${renderEmailReauthFields(user)}
        ${renderProfileNotifyOption(user)}
        <button type="submit" class="profile-form-save px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" data-i18n="${saveKey}">Save email</button>
      </form>`;
    if (opts.useProfileCards) {
      return renderProfileCard({
        id: 'profile-email',
        title: 'Recovery email',
        titleKey: 'profile.email.title',
        accent: profileSetup.needsEmail ? 'emerald' : '',
        body
      });
    }
    return `
    <section id="profile-email" class="${opts.useSecurityCard ? 'security-card' : 'bg-zinc-900 border'} ${profileSetup.needsEmail ? 'border-emerald-800/60 ring-1 ring-emerald-900/30' : (opts.useSecurityCard ? '' : 'border-zinc-800')} p-6 mb-6 scroll-mt-6">
      <h2 class="text-lg font-semibold mb-1"><span data-i18n="profile.email.title">Recovery email</span>${onboarding && profileSetup.needsEmail ? ' <span class="text-emerald-400 text-sm font-normal" data-i18n="profile.email.startHere">(start here)</span>' : ''}</h2>
      ${body}
    </section>`;
  }

  function renderProfilePageHtml(user, csrf, csrfToken, opts) {
    const {
      msg,
      profileSetup,
      onboarding,
      bodyContent,
      extraStyles = '',
      extraHead = '',
      extraScripts = '',
      shellClass = SITE_NARROW_SHELL,
      faviconHtml = FAVICON_LINK
    } = opts;

    return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${faviconHtml}
  <title>Profile guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${ACTIVITY_NOTIFICATIONS_CSS}${AVAILABILITY_GRID_CSS}${extraStyles}${onboarding ? renderProfileSetupBannerStyles() : ''}</style>
  ${renderActivityNotificationsAssets()}
  ${renderFooterScrollAssets()}
  ${renderPasswordGaugeAssets()}
  ${extraHead}
  ${renderClientAuthScript(user, csrfToken, opts.cspNonce || '')}
  ${renderFormConfirmAssets()}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${shellClass} pt-6 pb-12">
    ${renderSiteHeader(user, 'profile', { csrfInput: csrf })}

    <h1 class="text-2xl font-bold mb-2" data-i18n="profile.title">Profile</h1>
    <p class="text-zinc-400 text-sm mb-6" data-i18n="${opts.ssoOnboarding ? 'profile.onboarding.sso' : (onboarding ? 'profile.onboarding' : 'profile.desc')}">${opts.ssoOnboarding ? 'Secure your guez.io account with a recovery email and password.' : (onboarding ? 'Complete your account before building your watchlist.' : 'Manage your account settings.')}</p>
    ${opts.ssoOnboarding ? renderProfileSsoUsernameBanner(user) : ''}
    ${renderFlash(msg)}
    ${onboarding && !opts.ssoOnboarding ? renderProfileOnboardingWelcome(true) : ''}
    ${bodyContent}
  </div>
  ${renderSiteFooterWrapped(user, shellClass)}
  ${LOCAL_DATETIME_SCRIPT}
  ${extraScripts}
</body></html>`;
  }

  app.get('/profile', requireAuth, async (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const user = db.getUserById(req.user.id);
    const msg = flashMessage(req.query);
    const profileSetup = profileSetupPending(user);
    const hasBnetLink = Boolean(db.getBattlenetLinkByUserId(user.id));
    const ssoSetup = db.userNeedsBnetSsoSetup(user.id);
    const onboarding = isProfileOnboarding(req.query)
      || (readOnboardingCookie(req) && profileSetup.needsEmail && !hasBnetLink)
      || ssoSetup;
    const ssoOnboarding = ssoSetup;
    const usernameState = usernameChangeState(user);
    const beta = isProfileBetaUser(user);

    let bnetRoster = [];
    if (db.getBattlenetLinkByUserId(user.id)) {
      try {
        const session = await Promise.race([
          getRosterForUser(user.id),
          new Promise((resolve) => setTimeout(() => resolve({ roster: [] }), 2000))
        ]);
        bnetRoster = session.roster || [];
      } catch {
        bnetRoster = [];
      }
    }

    if (beta) {
      const cspNonce = res.locals.cspNonce;
      const currentSessionId = readSessionId(req);
      const activeTab = onboarding ? 'security' : resolveProfileTab(req.query);
      const cardOpts = { cards: true, cspNonce, availCharId: req.query.avail_char, roster: bnetRoster };
      const avatarSection = renderProfileAvatarSection(user, profileSetup, csrf, true);
      const emailSection = renderProfileEmailSection(user, profileSetup, csrf, onboarding || ssoOnboarding, { useProfileCards: true, ssoOnboarding });
      const pwaIconSection = onboarding ? '' : renderPwaIconPickerSection(true);
      const accountPanel = `${avatarSection}${onboarding ? '' : renderProfileIdentitySection(user, usernameState, csrf, true)}${pwaIconSection}`;
      const connectionsPanel = `${renderBattlenetProfileSection(user, csrf, cardOpts)}${renderAvailabilityProfileSection(user, csrf, cardOpts)}`;
      const needsInitialPassword = ssoSetup;
      const securityPanel = `${emailSection}${renderProfilePasswordSection(csrf, true, { initialPassword: needsInitialPassword, hasEmail: Boolean(user.email) })}${renderProfileSecurityExtras(user, csrf, csrfToken, true, cspNonce)}${renderProfileBlockedUsersSection(user, csrf, true)}${renderProfileSessionsSection(user, csrf, currentSessionId)}${renderProfileDeleteSection(user, csrf, true)}`;
      const tabPanels = renderProfileTabPanels({
        account: accountPanel,
        connections: connectionsPanel,
        security: securityPanel
      }, activeTab);

      return res.send(renderProfilePageHtml(user, csrf, csrfToken, {
        msg,
        profileSetup,
        onboarding,
        ssoOnboarding,
        cspNonce,
        shellClass: SITE_PROFILE_BETA_SHELL,
        faviconHtml: renderFaviconLinkFromRequest(req),
        extraStyles: `${PROFILE_TABS_CSS}${PROFILE_CARD_CSS}${PROFILE_DIRTY_SAVE_CSS}${BATTlenET_ROSTER_CSS}${PWA_ICON_PICKER_CSS}`,
        bodyContent: `${renderProfileTabNav(activeTab)}${tabPanels}`,
        extraHead: renderMfaAssets(),
        extraScripts: `${renderProfileTabsScript(activeTab, cspNonce)}${renderProfileDirtySaveScript(cspNonce)}${renderProfileBlocksScript(cspNonce)}${renderProfileAvatarScript(cspNonce)}${renderProfileNoAutofocusScript(cspNonce)}${onboarding ? inlineScript(cspNonce, `
    (function () {
      if (location.hash && location.hash !== '#security') return;
      window.guezProfileTabs?.setTab('security', { silent: true });
      if (location.search && /[?&](registered|setup|sso)=/.test(location.search)) {
        var params = new URLSearchParams(location.search);
        params.delete('registered');
        params.delete('setup');
        params.delete('sso');
        params.delete('onboarding');
        var qs = params.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + '#security');
      }
      requestAnimationFrame(function () {
        var emailCard = document.getElementById('profile-email');
        var passwordCard = document.getElementById('profile-password');
        var emailInput = emailCard && emailCard.querySelector('input[name="email"]');
        var target = (emailInput && !emailInput.value) ? emailCard : (passwordCard || emailCard);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    })();
`) : ''}`
      }));
    }

    const avatarSection = renderProfileAvatarSection(user, profileSetup, csrf);
    const emailSection = renderProfileEmailSection(user, profileSetup, csrf, onboarding);
    const setupSections = onboarding
      ? `${emailSection}${avatarSection}`
      : `${avatarSection}${emailSection}`;

    const legacyBody = `${setupSections}
    ${renderBattlenetProfileSection(user, csrf, { roster: bnetRoster })}
    ${renderAvailabilityProfileSection(user, csrf)}
    ${renderProfileUsernameSection(user, usernameState, csrf)}
    <section class="bg-zinc-900 border border-zinc-800 p-6 mb-6">
      <h2 class="text-lg font-semibold mb-4" data-i18n="profile.password">Password</h2>
      <form method="post" action="/profile/password" class="space-y-3">
        ${csrf}
        <input type="password" name="currentPassword" data-i18n-placeholder="profile.password.currentPh" placeholder="Current password" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent" required>
        <input type="password" name="newPassword" data-i18n-placeholder="profile.password.newPh" placeholder="New password (min. 8)" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent" required>
        <input type="password" name="confirmPassword" data-i18n-placeholder="profile.password.confirmPh" placeholder="Confirm new password" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-accent" required>
        <button type="submit" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" data-i18n="profile.password.save">Change password</button>
      </form>
    </section>
    <section class="bg-zinc-900 border border-red-900/40 p-6">
      <h2 class="text-lg font-semibold mb-2 text-red-400" data-i18n="profile.delete.title">Delete account</h2>
      <p class="text-sm text-zinc-500 mb-4" data-i18n="profile.delete.desc">Permanently delete your account, watchlist, and profile picture. This cannot be undone.</p>
      <form method="post" action="/profile/delete" class="space-y-3" data-i18n-confirm="profile.delete.confirm" data-confirm-fallback="Delete your account permanently? This cannot be undone.">
        ${csrf}
        <input type="password" name="password" data-i18n-placeholder="profile.password.currentPh" placeholder="Current password" class="w-full bg-black border border-zinc-700 p-3 text-sm focus:outline-none focus:border-red-500" required>
        <button type="submit" class="px-4 py-2 text-sm border border-red-800 text-red-400 hover:bg-red-950/50" data-i18n="profile.delete.submit">Delete account</button>
      </form>
    </section>`;

    const cspNonce = res.locals.cspNonce;
    return res.send(renderProfilePageHtml(user, csrf, csrfToken, {
      msg,
      profileSetup,
      onboarding,
      cspNonce,
      faviconHtml: renderFaviconLinkFromRequest(req),
      bodyContent: legacyBody,
      extraScripts: `${renderProfileAvatarScript(cspNonce)}${renderProfileNoAutofocusScript(cspNonce)}${onboarding ? inlineScript(cspNonce, `
    (function () {
      if (location.hash) return;
      var email = document.getElementById('profile-email');
      if (email) email.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (location.search && /[?&](registered|setup)=/.test(location.search)) {
        history.replaceState(null, '', location.pathname + '#profile-email');
      }
    })();
`) : ''}`
    }));
  });

  app.post('/profile/avatar', requireAuth, (req, res) => {
    upload.single('avatar')(req, res, (err) => {
      if (res.headersSent) return;

      const cleanupUpload = () => {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      };

      if (err) {
        cleanupUpload();
        return res.redirect(`/profile?error=${encodeURIComponent(err.message || 'Upload failed')}`);
      }

      (async () => {
        try {
          assertValidCsrf(req);
          checkRateLimit(req, 'profile-avatar', 10, 15 * 60 * 1000);
          if (!req.file) throw new Error('No image selected');

          const detectedMime = validateAvatarFile(req.file.path);
          const ext = extForAvatarMime(detectedMime);
          const finalName = `user_${req.user.id}${ext}`;
          const finalPath = path.join(avatarsDir, finalName);
          if (req.file.filename !== finalName) {
            if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
            fs.renameSync(req.file.path, finalPath);
            req.file.filename = finalName;
            req.file.path = finalPath;
          }
          // 2026-10-25 security-fixes: multer creates uploads with the process umask (0644/0664); avatars are served by Node only.
          // 2b: an avatar already present (created by the old uid) is rewritten in place by multer; chmod impossible -> ACL is enough
          try { fs.chmodSync(req.file.path, 0o660); } catch { /* file from another uid */ }

          const user = db.getUserById(req.user.id);
          if (user?.profile_image && user.profile_image !== req.file.filename) {
            const oldPath = path.join(avatarsDir, user.profile_image);
            if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          }
          db.updateProfileImage(req.user.id, req.file.filename);
          const userAfter = db.getUserById(req.user.id);
          notifyProfileChange(userAfter, {
            title: 'Your guez.io profile picture was updated',
            lines: ['Your profile picture was changed.']
          }).catch(() => {});
          res.redirect('/profile?updated=avatar');
        } catch (e) {
          cleanupUpload();
          if (!res.headersSent) {
            res.redirect(`/profile?error=${encodeURIComponent(e.message)}`);
          }
        }
      })();
    });
  });

  app.post('/profile/username', requireAuth, async (req, res) => {
    try {
      const before = db.getUserById(req.user.id);
      const nextUsername = await auth.changeUsername(req.user.id, req.body.username);
      const userAfter = db.getUserById(req.user.id);
      notifyProfileChange(userAfter, {
        title: 'Your guez.io username was updated',
        lines: [`Username changed from "${before.username}" to "${nextUsername}".`]
      }).catch(() => {});
      res.redirect('/profile?updated=username');
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/profile/battlenet-share', requireAuth, async (req, res) => {
    try {
      assertValidCsrf(req);
      const link = db.getBattlenetLinkByUserId(req.user.id);
      if (!link) throw new Error('Link Battle.net first.');
      const enabled = parseShareBnetLeaderboardFlag(req.body);
      const count = await setBattlenetLeaderboardShare(req.user.id, enabled);
      const userRow = db.getUserById(req.user.id);
      logBattlenetEvent(db, {
        userId: req.user.id,
        username: userRow?.username,
        eventType: enabled ? 'leaderboard_share_on' : 'leaderboard_share_off',
        detail: enabled ? `${count} character(s)` : null
      });
      res.redirect('/profile?updated=bnet-share#connections');
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}#connections`);
    }
  });

  app.post('/profile/email', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'profile-email', 10, 15 * 60 * 1000, { account: req.user.id });
      const before = db.getUserById(req.user.id);
      const user = db.getUserById(req.user.id);
      if (before.email) {
        await verifyUserPassword(req.user.id, req.body.currentPassword);
      }
      const nextEmail = await auth.setEmail(req.user.id, req.body.email);
      const notifyEnabled = Boolean(req.body.notify_profile_changes) && Boolean(nextEmail);
      db.updateNotifyProfileChanges(req.user.id, notifyEnabled);
      const userAfter = db.getUserById(req.user.id);
      const emailLines = [];
      if ((before.email || null) !== (nextEmail || null)) {
        emailLines.push(nextEmail
          ? `Recovery email set to ${nextEmail}.`
          : 'Recovery email removed.');
      }
      if (Boolean(before.notify_profile_changes) !== notifyEnabled) {
        emailLines.push(notifyEnabled
          ? 'Profile change email alerts enabled.'
          : 'Profile change email alerts disabled.');
      }
      if (emailLines.length) {
        notifyProfileChange(before.email && before.notify_profile_changes ? before : userAfter, {
          title: 'Your guez.io recovery email settings were updated',
          lines: emailLines
        }).catch(() => {});
        auditAuth('email.change', req, {
          userId: req.user.id,
          username: userAfter.username,
          previousEmail: before.email || null,
          nextEmail: nextEmail || null
        });
      }
      if (nextEmail && db.userNeedsBnetSsoSetup(req.user.id)) {
        setOnboardingCookie(res, req);
        return res.redirect('/profile?onboarding=1&sso=1&setup=password#security');
      }
      const onboarding = readOnboardingCookie(req);
      if (onboarding && nextEmail) {
        if (isBattlenetSsoEnabledForUser(userAfter) && !db.getBattlenetLinkByUserId(req.user.id)) {
          return res.redirect('/profile/battlenet?onboarding=1');
        }
        clearOnboardingCookie(res, req);
        return res.redirect('/watchlist?ready=1');
      }
      const redirectQuery = (before.email || null) !== (nextEmail || null)
        ? 'updated=email'
        : 'updated=notify';
      res.redirect(`/profile?${redirectQuery}${profileSecurityHash(req.user.id)}`);
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}${profileSecurityHash(req.user.id)}`);
    }
  });

  function profileSecurityHash(userId) {
    const user = db.getUserById(userId);
    return isProfileBetaUser(user) ? '#security' : '';
  }

  app.post('/profile/password', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'profile-password', 10, 15 * 60 * 1000, { account: req.user.id });
      const { currentPassword, newPassword, confirmPassword } = req.body;
      if (newPassword !== confirmPassword) throw new Error('New passwords do not match');
      await verifyUserPassword(req.user.id, currentPassword);
      const keepSessionId = readSessionId(req);
      await auth.changePassword(req.user.id, currentPassword, newPassword, { keepSessionId });
      const userAfter = db.getUserById(req.user.id);
      notifyProfileChange(userAfter, {
        title: 'Your guez.io password was updated',
        lines: ['Your account password was changed.']
      }).catch(() => {});
      auditAuth('password.change', req, { userId: req.user.id, username: userAfter.username });
      res.redirect(`/profile?updated=password${profileSecurityHash(req.user.id)}`);
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}${profileSecurityHash(req.user.id)}`);
    }
  });

  app.post('/profile/password/initial', requireAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'profile-password-initial', 10, 15 * 60 * 1000, { account: req.user.id });
      if (!db.userNeedsBnetSsoSetup(req.user.id)) {
        throw new Error('Use the normal password change form.');
      }
      const user = db.getUserById(req.user.id);
      if (!user?.email) {
        throw new Error('Add your recovery email first.');
      }
      const { newPassword, confirmPassword } = req.body;
      if (newPassword !== confirmPassword) throw new Error('New passwords do not match');
      const keepSessionId = readSessionId(req);
      await auth.setInitialPassword(req.user.id, newPassword, { keepSessionId });
      db.clearBnetSsoPendingSetup(req.user.id);
      const userAfter = db.getUserById(req.user.id);
      notifyProfileChange(userAfter, {
        title: 'Your guez.io password was set',
        lines: ['Your account password is now configured.']
      }).catch(() => {});
      auditAuth('password.initial_set', req, { userId: req.user.id, username: userAfter.username });
      clearOnboardingCookie(res, req);
      res.redirect('/watchlist?ready=1');
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}&onboarding=1&sso=1#security`);
    }
  });

  app.post('/profile/sessions/revoke', requireAuth, (req, res) => {
    try {
      const user = db.getUserById(req.user.id);
      if (!isProfileBetaUser(user)) throw new Error('Not available.');
      assertValidCsrf(req);
      checkRateLimit(req, 'profile-sessions', 20, 15 * 60 * 1000);
      const sessionId = String(req.body.sessionId || '').trim();
      const currentSessionId = readSessionId(req);
      if (!sessionId) throw new Error('Session not found.');
      if (sessionId === currentSessionId) throw new Error('Cannot revoke your current session. Use Logout instead.');
      const sess = db.getSession(sessionId);
      if (!sess || sess.user_id !== req.user.id) throw new Error('Session not found.');
      db.deleteSession(sessionId);
      auditAuth('session.revoke', req, { userId: req.user.id, sessionId });
      res.redirect('/profile?updated=sessions#security');
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}#security`);
    }
  });

  app.post('/profile/sessions/revoke-others', requireAuth, (req, res) => {
    try {
      const user = db.getUserById(req.user.id);
      if (!isProfileBetaUser(user)) throw new Error('Not available.');
      assertValidCsrf(req);
      checkRateLimit(req, 'profile-sessions', 10, 15 * 60 * 1000);
      const currentSessionId = readSessionId(req);
      const sessions = db.getSessionsForUser(req.user.id);
      const now = Date.now();
      let revoked = 0;
      for (const sess of sessions) {
        if (sess.id === currentSessionId) continue;
        if (new Date(sess.expires_at).getTime() <= now) continue;
        db.deleteSession(sess.id);
        revoked += 1;
      }
      auditAuth('session.revoke_others', req, { userId: req.user.id, count: revoked });
      res.redirect('/profile?updated=sessions#security');
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}#security`);
    }
  });

  app.post('/profile/delete', requireAuth, async (req, res) => {
    const sessionId = readSessionId(req);
    const userId = req.user.id;
    try {
      const user = db.getUserById(userId);
      checkRateLimit(req, 'profile-delete', 3, 15 * 60 * 1000, { account: userId });
      await assertReauth(user, { password: req.body.password, totpCode: req.body.totpCode });
      auditAuth('account.delete', req, { userId, username: user?.username });
      await auth.deleteAccount(userId, req.body.password);
      if (user?.profile_image) {
        const avatarPath = path.join(avatarsDir, user.profile_image);
        if (fs.existsSync(avatarPath)) fs.unlinkSync(avatarPath);
      }
      const keysFile = path.join(DATA_DIR, `user_${userId}_recent_keys.json`);
      if (fs.existsSync(keysFile)) fs.unlinkSync(keysFile);
      auth.destroySession(sessionId);
      clearSessionCookie(res, req);
      res.redirect('/');
    } catch (e) {
      res.redirect(`/profile?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/forgot-password', (req, res) => {
    const sent = req.query.sent === '1';
    const csrf = csrfField(issueCsrfToken(req, res));
    res.send(pageShell({
      title: 'Forgot password guez.io',
      cspNonce: res.locals.cspNonce,
      body: `
        <div class="max-w-md mx-auto mt-10 p-8 bg-zinc-900 border border-zinc-800">
          ${sent ? `<div class="mb-4 p-3 bg-emerald-900/30 border border-emerald-700 text-emerald-400 text-sm">If an account matches that username or email and has a recovery address saved, we sent a reset link. Check your inbox and spam folder.</div>` : ''}
          <h1 class="text-3xl font-bold mb-2">Forgot password</h1>
          <p class="text-sm text-zinc-500 mb-6">Enter your username or the recovery email saved in your Profile. We will email you a one-time link to choose a new password.</p>
          <form method="post" action="/forgot-password" class="space-y-4">
            ${csrf}
            <div>
              <label class="block mb-1 text-sm text-zinc-400">Username or recovery email</label>
              <input name="identifier" autocomplete="username" class="w-full bg-black border border-zinc-700 p-3 focus:outline-none focus:border-accent" required>
            </div>
            <button type="submit" class="w-full bg-accent-strong hover:bg-accent py-3 font-medium text-zinc-950">Send reset link</button>
          </form>
          <p class="mt-4 text-xs text-zinc-500">No recovery email yet? Log in and add one under Profile → Security. <a href="/contact" class="text-emerald-400 hover:underline">Contact us</a> if you need help.</p>
          <p class="mt-6 text-sm text-zinc-400"><a href="/login" class="text-emerald-400 hover:underline">Back to login</a></p>
        </div>`
    }));
  });

  app.post('/forgot-password', async (req, res) => {
    try {
      const identifier = String(req.body?.identifier || '').trim();
      checkRateLimit(req, 'forgot-password', 5, 15 * 60 * 1000, { account: identifier });
      const result = await auth.requestPasswordReset(identifier);
      auditAuth('password.reset.requested', req, {
        identifier,
        emailed: result.emailed,
        userId: result.userId || null
      });
      res.redirect('/forgot-password?sent=1');
    } catch (e) {
      res.status(400).send(errorPage(e.message, '/forgot-password', 'Try again', res.locals.cspNonce));
    }
  });

  app.get('/reset-password', (req, res) => {
    const token = String(req.query.token || '').trim();
    const match = auth.lookupValidPasswordResetToken(token);
    if (!match) {
      return res.status(400).send(errorPage(
        'This reset link is invalid or has expired. Request a new one from the forgot-password page.',
        '/forgot-password',
        'Request new link',
        res.locals.cspNonce
      ));
    }
    const csrf = csrfField(issueCsrfToken(req, res));
    res.send(pageShell({
      title: 'Reset password guez.io',
      cspNonce: res.locals.cspNonce,
      extraHead: renderPasswordGaugeAssets(),
      body: `
        <div class="max-w-md mx-auto mt-10 p-8 bg-zinc-900 border border-zinc-800">
          <h1 class="text-3xl font-bold mb-2">Choose a new password</h1>
          <p class="text-sm text-zinc-500 mb-6">Signed in as <span class="text-emerald-400">${escapeHtml(match.user.username)}</span>. This link works once and expires soon.</p>
          <form method="post" action="/reset-password" class="space-y-4">
            ${csrf}
            <input type="hidden" name="token" value="${escapeHtml(token)}">
            <div>
              <label class="block mb-1 text-sm text-zinc-400">New password</label>
              <input type="password" name="newPassword" id="reset-new-password" autocomplete="new-password" class="w-full bg-black border border-zinc-700 p-3 focus:outline-none focus:border-accent" required>
              ${renderPasswordGaugeMount('reset-new-password')}
            </div>
            <div>
              <label class="block mb-1 text-sm text-zinc-400">Confirm new password</label>
              <input type="password" name="confirmPassword" autocomplete="new-password" class="w-full bg-black border border-zinc-700 p-3 focus:outline-none focus:border-accent" required>
            </div>
            <button type="submit" class="w-full bg-accent-strong hover:bg-accent py-3 font-medium text-zinc-950">Update password</button>
          </form>
        </div>`
    }));
  });

  app.post('/reset-password', async (req, res) => {
    try {
      const token = String(req.body?.token || '').trim();
      checkRateLimit(req, 'reset-password', 10, 15 * 60 * 1000);
      const { newPassword, confirmPassword } = req.body;
      if (newPassword !== confirmPassword) throw new Error('Passwords do not match');
      const user = await auth.completePasswordResetWithToken(token, newPassword);
      auditAuth('password.reset.completed', req, { userId: user.id, username: user.username });
      res.redirect('/login?reset=1');
    } catch (e) {
      const token = String(req.body?.token || '').trim();
      const back = token ? `/reset-password?token=${encodeURIComponent(token)}` : '/forgot-password';
      res.status(400).send(errorPage(e.message, back, 'Try again', res.locals.cspNonce));
    }
  });

}

module.exports = { registerProfileRoutes };
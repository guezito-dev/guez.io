const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const db = require('./db');
const auth = require('./auth');
const {
  PENDING_COOKIE,
  PENDING_TTL_MS,
  createPkcePair,
  sealPendingOAuth,
  openPendingOAuth,
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  fetchUserInfo,
  tokenExpiresAt,
  getRedirectUri
} = require('../lib/battlenet-oauth');
const { deriveUsernameFromBattletag } = require('../lib/battlenet-login');
const { isBnetMultiLinkBattleTag, isBnetSsoFreshSignupBattleTag } = require('../lib/battlenet-multi-link');
const { encryptSecret } = require('../lib/battlenet-token-crypto');
const { isBattlenetSsoEnabledForUser, isBattlenetSsoPublic, isBattlenetLoginEnabled } = require('../lib/battlenet-feature');
const { renderBattlenetPlayerPageShareBlock } = require('../lib/battlenet-leaderboard-share');
const {
  isBattlenetOnboarding,
  renderBattlenetOnboardingWelcome,
  renderBattlenetVerifyStepCallout,
  renderBattlenetOnboardingActions,
  renderBattlenetOnboardingContinueStyles
} = require('../lib/battlenet-onboarding');
const { logBattlenetEvent } = require('../lib/battlenet-events');
const {
  readOnboardingCookie,
  clearOnboardingCookie,
  setSessionCookie,
  setOnboardingCookie,
  setWatchlistHintCookie
} = require('./session-cookie');
const { auditAuth } = require('../lib/security-audit');
const { isAdminUser } = require('../lib/admin-auth');
const {
  setMfaPendingCookie,
  newChallengeId,
  challengeExpiry
} = require('./mfa-routes');
const { getRosterForUser } = require('../lib/battlenet-account');
const { findCharacterInRoster } = require('../lib/battlenet-wow-profile');
const { BOARDS, playerKey } = require('../lib/leaderboard-lookup');
const { getLeaderboardDataDir, resolveLeaderboardRegionsForRealm } = require('../lib/leaderboard-region');
const { resolveApiRealmSlug, canonicalRealmSlug, resolvePlayerRealmSlug } = require('../lib/realm-slug');
const { signedCookieOptions, issueCsrfToken, csrfField, assertValidCsrf } = require('./security');
const {
  escapeHtml,
  renderSiteHeader,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  SITE_NARROW_SHELL,
  SITE_PROFILE_BETA_SHELL,
  renderSiteFooterWrapped,
  renderFooterScrollAssets,
  FAVICON_LINK,
  avatarUrl
} = require('./nav');
const { LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { inlineScript, renderFormConfirmAssets } = require('../lib/csp');
const { buildPublicBattletagsMap } = require('../lib/battlenet-leaderboard-share');
const { CLASS_COLORS, CLASS_NAMES } = require('../lib/spec-meta');
const { playerAvatarPublicPath } = require('../lib/player-avatar-cache');
const { playerPagePath } = require('../lib/player-profile');


const CLASS_NAME_TO_ID = Object.fromEntries(
  Object.entries(CLASS_NAMES).map(([id, name]) => [name.toLowerCase(), Number(id)])
);

function friendlyBattlenetRosterError(err, code) {
  if (code === 'BNET_THIRD_PARTY_DISABLED') {
    return { key: 'bnet.error.privacy', text: 'Enable “Share my game data with community developers” in your Blizzard privacy settings, then link again.' };
  }
  const msg = String(err || '');
  if (/COOKIE_SECRET|token encryption/i.test(msg)) {
    return { key: 'bnet.error.server', text: 'Unable to load your character list right now. Please try again in a few minutes.' };
  }
  if (/expired|refresh|invalid.*token|decrypt/i.test(msg)) {
    return { key: 'bnet.error.relink', text: 'Your Battle.net session expired. Unlink below and link again.' };
  }
  return { key: '', text: msg || 'Something went wrong.' };
}

function sanitizeBattlenetBannerError(raw) {
  const msg = String(raw || '');
  if (/COOKIE_SECRET|token encryption/i.test(msg)) {
    return { key: 'bnet.error.server', text: 'Unable to load your Battle.net data right now. Please try again in a few minutes.' };
  }
  return { key: '', text: msg };
}

function encodeBattlenetRedirectError(err) {
  const friendly = friendlyBattlenetRosterError(err?.message || String(err), err?.code);
  return encodeURIComponent(friendly.text);
}

const BATTlenET_ROSTER_CSS = `
.bnet-roster-list { display: flex; flex-direction: column; gap: 0.35rem; max-height: 18rem; overflow-y: auto; padding: 0.15rem; }
.bnet-roster-option {
  display: flex; align-items: baseline; gap: 0.35rem; width: 100%; text-align: left;
  padding: 0.65rem 0.75rem; border: 1px solid #3f3f46; border-radius: 0.375rem;
  background: #09090b; color: #a1a1aa; cursor: pointer; transition: border-color 0.15s, background 0.15s;
}
.bnet-roster-option:hover { border-color: #52525b; background: #18181b; }
.bnet-roster-option.is-selected { border-color: #10b981; background: rgba(16,185,129,0.08); box-shadow: 0 0 0 1px rgba(16,185,129,0.25); }
.bnet-char-name { font-weight: 600; text-shadow: 0 1px 2px rgba(0,0,0,0.85); }
.bnet-char-meta { font-size: 0.8125rem; color: #71717a; }
.bnet-roster-chars {
  display: flex; flex-direction: column; gap: 0.35rem; margin: 0; padding: 0; list-style: none;
}
.bnet-roster-char {
  display: flex; align-items: center; gap: 0.55rem; min-width: 0;
}
.bnet-roster-char__link {
  text-decoration: none; color: inherit; border-radius: 0.25rem;
}
.bnet-roster-char > .bnet-roster-char__link {
  display: inline-flex; align-items: center; gap: 0.55rem; min-width: 0; flex: 1;
}
.bnet-roster-char__link:hover .bnet-char-name { text-decoration: underline; }
.bnet-roster-char__link:hover .bnet-roster-char__avatar-wrap { border-color: #71717a; }
.bnet-roster-char__link:focus-visible {
  outline: 2px solid var(--guez-accent); outline-offset: 2px;
}
.bnet-roster-char__avatar-wrap {
  position: relative; flex-shrink: 0; width: 2rem; height: 2rem;
  border-radius: 0.25rem; overflow: hidden; background: #18181b; border: 1px solid #3f3f46;
}
.bnet-roster-char__avatar-wrap.is-fallback {
  background: linear-gradient(135deg, #27272a 0%, #18181b 100%);
}
.bnet-roster-char__avatar {
  width: 100%; height: 100%; object-fit: cover; display: block;
}
.bnet-roster-char__verified {
  flex-shrink: 0; color: #fbbf24; font-size: 0.75rem; line-height: 1;
}
.bnet-roster-char__main-slot {
  margin-left: auto; flex-shrink: 0;
}
.bnet-roster-char__main {
  display: inline-flex; align-items: center; gap: 0.3rem;
  font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase;
  padding: 0.2rem 0.5rem; border-radius: 0.25rem; line-height: 1.2;
  color: #6ee7b7; background: rgba(16,185,129,0.14); border: 1px solid rgba(16,185,129,0.4);
}
.bnet-roster-char__main::before {
  content: ''; width: 0.45rem; height: 0.45rem; border-radius: 9999px;
  background: #6ee7b7; flex-shrink: 0;
}
.bnet-roster-char__set-main {
  display: inline-flex; align-items: center; gap: 0.25rem;
  font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase;
  padding: 0.2rem 0.5rem; border-radius: 0.25rem; line-height: 1.2;
  cursor: pointer; color: #d4d4d8; background: #27272a; border: 1px solid #52525b;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.bnet-roster-char__set-main:hover {
  color: var(--guez-accent); border-color: rgb(var(--guez-accent-rgb) / 0.5); background: rgb(var(--guez-accent-rgb) / 0.1);
}
.bnet-roster-char__set-main::before {
  content: ''; width: 0.45rem; height: 0.45rem; border-radius: 9999px;
  border: 1.5px solid #71717a; background: transparent; flex-shrink: 0;
  transition: border-color 0.15s, background 0.15s;
}
.bnet-roster-char__set-main:hover::before {
  border-color: var(--guez-accent);
}

`;

function classColorForCharacter(char) {
  const classId = char?.playableClassId
    || CLASS_NAME_TO_ID[String(char?.playableClass || '').toLowerCase()];
  return CLASS_COLORS[classId] || '#e4e4e7';
}

function renderColoredCharacterName(char, { large = false } = {}) {
  const color = classColorForCharacter(char);
  const size = large ? 'text-lg' : '';
  return `<span class="bnet-char-name ${size}" style="color:${color}">${escapeHtml(char.name)}</span>`;
}

function verifiedCharacterPlayerHref(verified) {
  return playerPagePath(verified.name, verified.realm_slug);
}

function renderVerifiedCharacterPlayerLink(verified, innerHtml, extraClass = '') {
  const href = escapeHtml(verifiedCharacterPlayerHref(verified));
  const cls = extraClass ? ` class="${extraClass}"` : '';
  return `<a href="${href}"${cls} data-i18n-title="bnet.verified.openPlayer" title="Open player page">${innerHtml}</a>`;
}

function rosterCharForVerified(roster, verified) {
  return roster.find((c) => c.name === verified.name && c.realmSlugCanonical === canonicalRealmSlug(verified.realm_slug))
    || { name: verified.name, playableClassId: null, playableClass: null };
}

function isRosterCharAlreadyVerified(verifiedList, char) {
  const realm = canonicalRealmSlug(char.realmSlugCanonical || char.realmSlug || char.realm_slug);
  const key = `${char.name}|${realm}`;
  return verifiedList.some((v) => `${v.name}|${canonicalRealmSlug(v.realm_slug)}` === key);
}

function sortVerifiedCharactersMainFirst(verifiedList, mainCharacterId) {
  if (!verifiedList?.length || verifiedList.length < 2 || !mainCharacterId) return verifiedList;
  const idx = verifiedList.findIndex((v) => v.id === mainCharacterId);
  if (idx <= 0) return verifiedList;
  const sorted = [...verifiedList];
  sorted.unshift(sorted.splice(idx, 1)[0]);
  return sorted;
}

function renderMainCharacterControl(verified, mainCharacterId, csrf, opts = {}) {
  if (!opts.allowMainPick || !csrf) return '';
  if (verified.id === mainCharacterId) {
    return `<span class="bnet-roster-char__main-slot"><span class="bnet-roster-char__main" data-i18n="bnet.main.badge">Main</span></span>`;
  }
  const returnTo = opts.returnTo ? `<input type="hidden" name="returnTo" value="${escapeHtml(opts.returnTo)}">` : '';
  return `<form method="post" action="/profile/main-character" class="bnet-roster-char__main-slot">${csrf}${returnTo}<input type="hidden" name="verifiedId" value="${verified.id}"><button type="submit" class="bnet-roster-char__set-main" data-i18n="bnet.main.set">Set as main</button></form>`;
}

function renderBattlenetRosterCharAvatar(name, realmSlug) {
  const src = playerAvatarPublicPath(name, realmSlug);
  return `<div class="bnet-roster-char__avatar-wrap">
    <img src="${escapeHtml(src)}" alt="" class="bnet-roster-char__avatar" loading="lazy" decoding="async" onerror="this.remove();this.parentElement.classList.add('is-fallback')">
  </div>`;
}

function rosterCharForVerifiedDisplay(verified, roster) {
  const ch = rosterCharForVerified(roster, verified);
  if (!ch.playableClassId && verified.class_id) {
    return { ...ch, playableClassId: verified.class_id };
  }
  return ch;
}

function renderVerifiedCharactersSummary(verifiedList, roster = [], opts = {}) {
  if (!verifiedList?.length) return '';
  const mainCharacterId = opts.mainCharacterId ?? verifiedList[0]?.id;
  const orderedList = sortVerifiedCharactersMainFirst(verifiedList, mainCharacterId);
  const showMainPicker = orderedList.length > 1 && opts.allowMainPick;
  const items = orderedList.map((verified) => {
    const ch = rosterCharForVerifiedDisplay(verified, roster);
    const mainControl = showMainPicker ? renderMainCharacterControl(verified, mainCharacterId, opts.csrf, opts) : '';
    return `<li class="bnet-roster-char">
      ${renderVerifiedCharacterPlayerLink(verified, `${renderBattlenetRosterCharAvatar(verified.name, verified.realm_slug)}
      ${renderColoredCharacterName(ch)}
      <span class="bnet-roster-char__verified" data-i18n-title="bnet.verified.badge" title="Verified"><i class="fa-solid fa-circle-check" aria-hidden="true"></i></span>`, 'bnet-roster-char__link')}
      ${mainControl}
    </li>`;
  }).join('');
  const mainHint = showMainPicker
    ? `<p class="text-xs text-zinc-500 mb-2" data-i18n="bnet.main.hint">Choose your main character for messaging, availability, and player page defaults.</p>`
    : '';
  return `${mainHint}<ul class="bnet-roster-chars">${items}</ul>`;
}

function requireBattlenetBeta(req, res, next) {
  if (!req.user || !isBattlenetSsoEnabledForUser(req.user)) {
    return res.status(404).send('Not found');
  }
  next();
}

function pickBestLeaderboardMatch(matches) {
  if (!matches?.length) return null;
  return [...matches].sort((a, b) => (Number(b.player?.score) || 0) - (Number(a.player?.score) || 0))[0];
}

// 2026-11-02 battlenet-ui : page /profile/battlenet refaite (thème site, i18n, multi-sélection).
// Les helpers ci-dessous ne servent qu'à cette page ; la carte du profil garde BATTlenET_ROSTER_CSS.
const BNET_VERIFY_BATCH_MAX = db.VERIFIED_CHARACTERS_PER_USER_MAX;
const BNET_VERIFY_VALUE_MAX_LEN = 160;
const BNET_VERIFY_RESULT_COOKIE = 'bnetVerifyResult';
const BNET_VERIFY_RESULT_PATH = '/profile/battlenet';
const BNET_VERIFY_RESULT_TTL_MS = 2 * 60 * 1000;
const BNET_MAX_LEVEL = 90;
const BNET_VERIFY_ERROR_CODES = new Set(['none', 'too_many', 'invalid', 'rate', 'busy']);
const BNET_VERIFY_RESULT_MAX_BYTES = 3072;
// C1 (revue SEC) : limite mémoire par userId sur POST /profile/verify-character.
// 5 envois / minute, 30 / heure (fenêtre glissante), un seul envoi en cours par utilisateur.
// Mémoire bornée : horodatages <= 30 par utilisateur, purge des inactifs (> 1 h) au plus une fois
// par minute, et au-delà de BNET_VERIFY_RATE_MAX_KEYS utilisateurs on retire le plus ancien.
// Un restart remet les compteurs à zéro (accepté).
const BNET_VERIFY_RATE_PER_MINUTE = 5;
const BNET_VERIFY_RATE_PER_HOUR = 30;
const BNET_VERIFY_RATE_MAX_KEYS = 5000;
const BNET_MINUTE_MS = 60 * 1000;
const BNET_HOUR_MS = 60 * 60 * 1000;
const bnetVerifyHits = new Map(); // String(userId) -> horodatages (ms) des envois acceptés dans l'heure
const bnetVerifyInFlight = new Map(); // String(userId) -> début (ms) de l'envoi en cours
// Un envoi bloqué (appel Blizzard ou refresh token sans fin) ne verrouille pas l'utilisateur plus de 2 min.
const BNET_VERIFY_INFLIGHT_STALE_MS = 2 * 60 * 1000;
let bnetVerifyLastSweep = 0;

function sweepBnetVerifyHits(now) {
  for (const [key, hits] of bnetVerifyHits) {
    if (!hits.length || now - hits[hits.length - 1] >= BNET_HOUR_MS) bnetVerifyHits.delete(key);
  }
  for (const [key, started] of bnetVerifyInFlight) {
    if (now - started >= BNET_VERIFY_INFLIGHT_STALE_MS) bnetVerifyInFlight.delete(key);
  }
  bnetVerifyLastSweep = now;
}

/** Réserve un envoi pour cet utilisateur. Retourne null si accepté (à libérer), sinon 'busy' ou 'rate'. */
function acquireBnetVerifySlot(userId, now = Date.now()) {
  const key = String(userId);
  const started = bnetVerifyInFlight.get(key);
  if (started != null && now - started < BNET_VERIFY_INFLIGHT_STALE_MS) return 'busy';
  if (now - bnetVerifyLastSweep >= BNET_MINUTE_MS || bnetVerifyHits.size >= BNET_VERIFY_RATE_MAX_KEYS) {
    sweepBnetVerifyHits(now);
  }
  const hits = (bnetVerifyHits.get(key) || []).filter((t) => now - t < BNET_HOUR_MS);
  const lastMinute = hits.filter((t) => now - t < BNET_MINUTE_MS).length;
  if (hits.length >= BNET_VERIFY_RATE_PER_HOUR || lastMinute >= BNET_VERIFY_RATE_PER_MINUTE) {
    if (hits.length) bnetVerifyHits.set(key, hits);
    else bnetVerifyHits.delete(key);
    return 'rate';
  }
  hits.push(now);
  bnetVerifyHits.delete(key); // réinsertion en fin : l'ordre de la Map = du moins au plus récent
  if (bnetVerifyHits.size >= BNET_VERIFY_RATE_MAX_KEYS) bnetVerifyHits.delete(bnetVerifyHits.keys().next().value);
  bnetVerifyHits.set(key, hits);
  bnetVerifyInFlight.set(key, now);
  return null;
}

function releaseBnetVerifySlot(userId) {
  bnetVerifyInFlight.delete(String(userId));
}

/**
 * C1 : recherche dans les classements avec cache par requête. Même résultat que
 * findPlayerAcrossBoards (lib/leaderboard-lookup), mais chaque fichier full-leaderboard-*.json
 * n'est lu et parsé qu'une fois par envoi, même pour 12 personnages.
 */
function createBoardLookup(rootDir) {
  const indexes = new Map(); // chemin -> Map(playerKey -> joueur) | null
  function boardIndex(file) {
    if (indexes.has(file)) return indexes.get(file);
    let index = null;
    try {
      if (fs.existsSync(file)) {
        const players = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (Array.isArray(players)) {
          index = new Map();
          for (const p of players) {
            if (!p || typeof p !== 'object') continue;
            const k = playerKey(p.name, resolvePlayerRealmSlug(p));
            if (!index.has(k)) index.set(k, p);
          }
        }
      }
    } catch {
      index = null;
    }
    indexes.set(file, index);
    return index;
  }
  return function findAcrossBoards(name, realmSlug) {
    const key = playerKey(name, realmSlug);
    const matches = [];
    const seen = new Set();
    for (const regionId of resolveLeaderboardRegionsForRealm(realmSlug, name)) {
      const dataDir = getLeaderboardDataDir(rootDir, regionId);
      for (const board of BOARDS) {
        const player = boardIndex(path.join(dataDir, `full-leaderboard-${board.id}.json`))?.get(key);
        if (!player) continue;
        const dedupeKey = `${regionId}|${board.id}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        matches.push({ boardId: board.id, board, player, regionId });
      }
    }
    return matches;
  };
}

/**
 * N3 + N4 : cookie de résultats lié à l'utilisateur ({ u, t, r }) et plafonné à
 * BNET_VERIFY_RESULT_MAX_BYTES une fois encodé (signature comprise, estimation haute).
 * Les résultats qui ne tiennent pas sont comptés dans t (totaux) mais pas listés.
 */
function buildBnetVerifyResultCookie(userId, results) {
  const total = { n: results.length, ok: results.filter((r) => r.s !== 'err').length };
  const payload = { u: String(userId), t: total, r: [] };
  const size = () => encodeURIComponent(`s:j:${JSON.stringify(payload)}`).length + 140;
  for (const r of results) {
    payload.r.push(r);
    if (size() > BNET_VERIFY_RESULT_MAX_BYTES) {
      payload.r.pop();
      break;
    }
  }
  return payload;
}
const BNET_RESULT_ERROR_CODES = new Set(['not_in_roster', 'taken', 'max', 'failed']);

const BNET_ICONS = {
  link: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.6 6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>',
  dash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M6 12h12"/></svg>',
  cross: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>',
  unlink: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M9.5 14.5l-1.9 1.9a3.2 3.2 0 0 1-4.5-4.5l1.9-1.9M14.5 9.5l1.9-1.9a3.2 3.2 0 0 1 4.5 4.5l-1.9 1.9M4 4l16 16"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>'
};

const BNET_PAGE_CSS = `
.bnp { font-family: Rubik, system-ui, sans-serif; font-size: 0.9375rem; line-height: 1.5; color: #e4e4e7; }
.bnp *, .bnp *::before, .bnp *::after { border-radius: 0; }
.bnp-head { margin: 0 0 1.25rem; }
.bnp-title { display: flex; align-items: center; gap: 0.6rem; margin: 0 0 0.35rem; font-size: 1.625rem; font-weight: 650; color: #f4f4f5; }
.bnp-title svg { color: #ff8000; flex-shrink: 0; }
.bnp-lead { margin: 0; color: #a1a1aa; }
.bnp-link { color: #ff8000; text-decoration: none; }
.bnp-link:hover { text-decoration: underline; }
.bnp-card { background: #0e0e10; border: 1px solid #1a1a1e; padding: 1.15rem 1.25rem; margin: 0 0 1rem; min-width: 0; }
.bnp-card__head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; margin: 0 0 0.85rem; }
.bnp-h2 { margin: 0; font-size: 1.0625rem; font-weight: 600; color: #f4f4f5; }
.bnp-count { font-size: 0.8125rem; color: #71717a; font-variant-numeric: tabular-nums; }
.bnp-hint { margin: 0 0 1rem; font-size: 0.875rem; color: #a1a1aa; max-width: 46rem; }
.bnp-dim { color: #71717a; }
.bnp-account { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem 1.5rem; border-top: 2px solid #ff8000; }
.bnp-account.is-unlinked { border-top-color: #3f3f46; }
.bnp-account__id { display: flex; align-items: center; gap: 0.75rem; min-width: 0; flex: 1 1 14rem; }
.bnp-account__icon { color: #ff8000; display: inline-flex; }
.bnp-account.is-unlinked .bnp-account__icon { color: #71717a; }
.bnp-account__label { margin: 0; font-size: 0.8125rem; color: #71717a; }
.bnp-account__tag { margin: 0; font-size: 1.0625rem; font-weight: 600; color: #f4f4f5; overflow-wrap: anywhere; }
.bnp-stats { display: flex; gap: 1.5rem; margin: 0; }
.bnp-stats div { min-width: 0; }
.bnp-stats dt { font-size: 0.8125rem; color: #71717a; }
.bnp-stats dd { margin: 0; font-size: 0.9375rem; color: #f4f4f5; display: flex; align-items: center; gap: 0.35rem; font-variant-numeric: tabular-nums; }
.bnp-stats dd.is-ok svg { color: #ff8000; }
.bnp-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem;
  min-height: 2.5rem; padding: 0.5rem 1rem; font: inherit; font-size: 0.9375rem; font-weight: 550;
  color: #e4e4e7; background: transparent; border: 1px solid #3f3f46; cursor: pointer; text-decoration: none;
  transition: border-color .15s, color .15s, background .15s;
}
.bnp-btn:hover { border-color: #71717a; color: #fff; }
.bnp-btn:focus-visible, .bnp-link:focus-visible, .bnp-vrow__id:focus-visible { outline: 2px solid #ff8000; outline-offset: 2px; }
.bnp-btn--primary { background: #ff8000; border-color: #ff8000; color: #0e0e10; }
.bnp-btn--primary:hover { background: #ff9426; border-color: #ff9426; color: #0e0e10; }
.bnp-btn[disabled] { opacity: .45; cursor: not-allowed; }
.bnp-btn--primary[disabled]:hover { background: #ff8000; border-color: #ff8000; }
.bnp-btn--quiet { border-color: transparent; color: #a1a1aa; padding-left: 0.6rem; padding-right: 0.6rem; }
.bnp-btn--quiet:hover { border-color: #3f3f46; color: #f4f4f5; }
.bnp-btn--danger:hover { border-color: #ef4444; color: #fca5a5; }
.bnp-btn.is-busy .bnp-spin { display: inline-block; }
.bnp-spin { display: none; width: 0.95rem; height: 0.95rem; border: 2px solid currentColor; border-right-color: transparent; animation: bnp-spin .8s linear infinite; }
@keyframes bnp-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .bnp-spin { animation: none; } }
.bnp-msg { display: flex; gap: 0.6rem; align-items: flex-start; margin: 0 0 1rem; padding: 0.75rem 1rem; background: #0e0e10; border: 1px solid #1a1a1e; border-left: 3px solid #ff8000; color: #f4f4f5; }
.bnp-msg svg { color: #ff8000; flex-shrink: 0; margin-top: 0.2rem; }
.bnp-msg--error { border-left-color: #ef4444; }
.bnp-msg--error svg { color: #f87171; }
.bnp-msg--neutral { border-left-color: #52525b; }
.bnp-msg--neutral svg { color: #a1a1aa; }
.bnp-msg p { margin: 0; }
.bnp-msg .bnp-msg__sub { margin-top: 0.2rem; font-size: 0.8125rem; color: #a1a1aa; }
.bnp-name { font-weight: 600; text-shadow: 0 1px 2px rgba(0,0,0,.85); }
.bnp-realm { font-size: 0.8125rem; color: #a1a1aa; }
.bnp-avatar { position: relative; flex-shrink: 0; width: 2.25rem; height: 2.25rem; overflow: hidden; background: #141417; border: 1px solid #26262b; border-left: 2px solid var(--cls, #3f3f46); }
.bnp-avatar img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.bnp-avatar__ini { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 0.9375rem; color: var(--cls, #a1a1aa); }
.bnp-vlist, .bnp-results ul, .bnp-grid { list-style: none; margin: 0; padding: 0; }
.bnp-vrow { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0.35rem 1rem; padding: 0.75rem 0; border-top: 1px solid #1a1a1e; }
.bnp-vrow:first-child { border-top: 0; padding-top: 0.15rem; }
.bnp-vrow__id { display: flex; align-items: center; gap: 0.7rem; min-width: 0; color: inherit; text-decoration: none; }
.bnp-vrow__id:hover .bnp-name { text-decoration: underline; }
.bnp-vrow__text { min-width: 0; display: flex; flex-direction: column; }
.bnp-vrow__line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 0.6rem; min-width: 0; }
.bnp-vrow__meta { display: flex; flex-wrap: wrap; gap: 0.15rem 0.9rem; font-size: 0.8125rem; color: #a1a1aa; }
.bnp-vrow__meta b { color: #f4f4f5; font-weight: 600; font-variant-numeric: tabular-nums; }
.bnp-vrow__actions { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; justify-content: flex-end; }
.bnp-vrow__actions form { margin: 0; }
.bnp-main { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.8125rem; font-weight: 600; color: #ff8000; padding: 0 0.6rem; }
.bnp-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; padding: 0.6rem 0; border-top: 1px solid #1a1a1e; border-bottom: 1px solid #1a1a1e; margin: 0 0 0.85rem; }
.bnp-selcount { font-size: 0.8125rem; color: #a1a1aa; font-variant-numeric: tabular-nums; }
.bnp-check { display: inline-flex; align-items: center; gap: 0.6rem; cursor: pointer; font-size: 0.9375rem; color: #e4e4e7; user-select: none; }
.bnp-check input, .bnp-tile input { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none; }
.bnp-box { flex-shrink: 0; width: 1.125rem; height: 1.125rem; border: 1.5px solid #52525b; background: #0a0a0b; display: inline-flex; align-items: center; justify-content: center; color: transparent; transition: border-color .12s, background .12s; }
.bnp-box svg { width: 0.8rem; height: 0.8rem; }
.bnp-check:hover .bnp-box, .bnp-tile:hover .bnp-box { border-color: #a1a1aa; }
input:checked + .bnp-box { background: #ff8000; border-color: #ff8000; color: #0e0e10; }
input:indeterminate + .bnp-box { border-color: #ff8000; color: #ff8000; }
input:indeterminate + .bnp-box .bnp-box__check { display: none; }
.bnp-box__dash { display: none; }
input:indeterminate + .bnp-box .bnp-box__dash { display: block; }
input:focus-visible + .bnp-box { outline: 2px solid #ff8000; outline-offset: 2px; }
.bnp-slots { margin: 0 0 0.85rem; font-size: 0.8125rem; color: #a1a1aa; }
.bnp-slots.is-hit { color: #ff8000; }
.bnp-scroll { max-height: 30rem; overflow-y: auto; padding-right: 0.35rem; scrollbar-width: thin; scrollbar-color: #3f3f46 #0e0e10; }
.bnp-scroll::-webkit-scrollbar { width: 8px; }
.bnp-scroll::-webkit-scrollbar-track { background: #0e0e10; }
.bnp-scroll::-webkit-scrollbar-thumb { background: #3f3f46; border: 2px solid #0e0e10; }
.bnp-scroll::-webkit-scrollbar-thumb:hover { background: #ff8000; }
.bnp-group + .bnp-group { margin-top: 1rem; }
.bnp-group__title { margin: 0 0 0.5rem; font-size: 0.8125rem; font-weight: 500; color: #71717a; }
.bnp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 0.5rem; }
.bnp-tile {
  position: relative; display: flex; align-items: center; gap: 0.75rem; min-height: 3.75rem; padding: 0.6rem 0.8rem;
  background: #111114; border: 1px solid #1f1f24; border-left: 3px solid var(--cls, #3f3f46); cursor: pointer;
  transition: border-color .12s, background .12s;
}
.bnp-tile:hover { background: #151519; border-color: #2e2e35; border-left-color: var(--cls, #3f3f46); }
.bnp-tile:has(input:checked) { background: #18120b; border-color: rgba(255,128,0,.55); border-left-color: var(--cls, #3f3f46); }
.bnp-tile.is-locked { cursor: not-allowed; opacity: .5; }
.bnp-tile.is-done { cursor: default; background: #0e0e10; border-style: dashed; border-left-style: solid; }
.bnp-tile.is-done .bnp-name { opacity: .7; }
.bnp-tile__body { display: flex; flex-direction: column; min-width: 0; }
.bnp-tile__body .bnp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bnp-tile__meta { font-size: 0.8125rem; color: #a1a1aa; display: flex; flex-wrap: wrap; gap: 0 0.6rem; }
.bnp-done { margin-left: auto; display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.8125rem; color: #ff8000; white-space: nowrap; }
.bnp-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-top: 1rem; }
.bnp-empty { padding: 1.25rem 0 0.25rem; color: #a1a1aa; }
.bnp-empty p { margin: 0 0 0.85rem; }
.bnp-results { border-left: 3px solid #ff8000; }
.bnp-results.is-failed { border-left-color: #ef4444; }
.bnp-res { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.1rem 0.65rem; align-items: start; padding: 0.55rem 0; border-top: 1px solid #1a1a1e; }
.bnp-res:first-child { border-top: 0; padding-top: 0; }
.bnp-res__icon { margin-top: 0.2rem; display: inline-flex; }
.bnp-res--ok .bnp-res__icon { color: #ff8000; }
.bnp-res--off .bnp-res__icon { color: #a1a1aa; }
.bnp-res--err .bnp-res__icon { color: #f87171; }
.bnp-res__who { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 0.6rem; }
.bnp-res__status { font-size: 0.8125rem; color: #a1a1aa; display: flex; flex-wrap: wrap; gap: 0 0.6rem; }
.bnp-res__more { margin: 0; padding: 0.55rem 0 0; font-size: 0.8125rem; color: #a1a1aa; border-top: 1px solid #1a1a1e; }
.bnp-res--ok .bnp-res__label { color: #ff8000; }
.bnp-res--err .bnp-res__label { color: #fca5a5; }
.bnp-res__status b { color: #f4f4f5; font-weight: 600; font-variant-numeric: tabular-nums; }
.bnp-modal[hidden] { display: none; }
.bnp-modal { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0,0,0,.72); }
.bnp-modal__box { width: 100%; max-width: 28rem; background: #0e0e10; border: 1px solid #1a1a1e; border-top: 2px solid #ff8000; padding: 1.25rem 1.25rem 1.1rem; font-family: Rubik, system-ui, sans-serif; }
.bnp-modal__title { margin: 0 0 0.5rem; font-size: 1.0625rem; font-weight: 650; color: #f4f4f5; overflow-wrap: anywhere; }
.bnp-modal__text { margin: 0 0 1.1rem; font-size: 0.9375rem; color: #a1a1aa; line-height: 1.55; }
.bnp-modal__actions { display: flex; justify-content: flex-end; gap: 0.5rem; flex-wrap: wrap; }
@media (max-width: 640px) {
  .bnp-card { padding: 1rem; }
  .bnp-title { font-size: 1.375rem; }
  .bnp-stats { width: 100%; }
  .bnp-account form { width: 100%; }
  .bnp-account form .bnp-btn { width: 100%; }
  .bnp-vrow { grid-template-columns: minmax(0, 1fr); }
  .bnp-vrow__actions { justify-content: flex-start; margin-left: 2.95rem; }
  .bnp-grid { grid-template-columns: minmax(0, 1fr); }
  .bnp-scroll { max-height: none; overflow: visible; padding-right: 0; }
  .bnp-actions .bnp-btn--primary { width: 100%; }
  .bnp-modal__actions .bnp-btn { flex: 1 1 0; }
}
`;

function bnetClassSlug(classId) {
  const name = CLASS_NAMES[classId];
  return name ? name.toLowerCase().replace(/\s+/g, '-') : '';
}

function bnetClassIdForCharacter(char) {
  return Number(char?.playableClassId) || CLASS_NAME_TO_ID[String(char?.playableClass || '').toLowerCase()] || null;
}

/** Nom de classe traduit par le site (wow.class.*), jamais le libellé Blizzard fr_FR. */
function renderBnetClassLabel(classId) {
  const slug = bnetClassSlug(classId);
  if (!slug) return '';
  return `<span data-i18n="wow.class.${slug}">${escapeHtml(CLASS_NAMES[classId])}</span>`;
}

function prettifyRealmSlug(slug) {
  return String(slug || '')
    .split(/[-\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Nom affiché du royaume : celui du roster Blizzard (« Vol'jin »), sinon le slug mis en forme. */
function bnetRealmDisplayName(realmSlug, roster) {
  const canon = canonicalRealmSlug(realmSlug);
  const hit = (roster || []).find((c) => c.realmSlugCanonical === canon && c.realmName);
  return hit ? hit.realmName : prettifyRealmSlug(realmSlug);
}

function renderBnetBoardLabel(boardId) {
  const id = String(boardId || '');
  if (!/^[a-z0-9-]{1,64}$/.test(id)) return '';
  const board = BOARDS.find((b) => b.id === id);
  const fallback = board?.title || board?.label || id;
  return `<span data-i18n="board.${id}.title">${escapeHtml(fallback)}</span>`;
}

function formatBnetScore(score) {
  const n = Number(score);
  if (!Number.isFinite(n) || n <= 0) return '';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function renderBnetAvatar(name, realmSlug, color) {
  const src = playerAvatarPublicPath(name, realmSlug);
  const initial = escapeHtml(String(name || '?').charAt(0).toUpperCase());
  return `<span class="bnp-avatar" style="--cls:${color}"><span class="bnp-avatar__ini" aria-hidden="true">${initial}</span><img src="${escapeHtml(src)}" alt="" loading="lazy" decoding="async" data-bnet-avatar></span>`;
}

function renderBnetMessage(kind, bodyHtml, subHtml = '') {
  const icon = kind === 'error' ? BNET_ICONS.cross : (kind === 'neutral' ? BNET_ICONS.dash : BNET_ICONS.check);
  const cls = kind === 'error' ? ' bnp-msg--error' : (kind === 'neutral' ? ' bnp-msg--neutral' : '');
  const role = kind === 'error' ? 'alert' : 'status';
  return `<div class="bnp-msg${cls}" role="${role}">${icon}<div><p>${bodyHtml}</p>${subHtml ? `<p class="bnp-msg__sub">${subHtml}</p>` : ''}</div></div>`;
}

function renderBnetMainControl(verified, mainCharacterId, csrf) {
  if (verified.id === mainCharacterId) {
    return `<span class="bnp-main">${BNET_ICONS.star}<span data-i18n="bnet.main.badge">Main</span></span>`;
  }
  return `<form method="post" action="/profile/main-character">${csrf}<input type="hidden" name="verifiedId" value="${Number(verified.id)}"><button type="submit" class="bnp-btn bnp-btn--quiet" data-i18n="bnet.main.set">Set as main</button></form>`;
}

function renderBnetVerifiedPanel(verifiedList, roster, csrf, opts = {}) {
  if (!verifiedList.length) return '';
  const mainCharacterId = opts.mainCharacterId ?? verifiedList[0]?.id;
  const orderedList = sortVerifiedCharactersMainFirst(verifiedList, mainCharacterId);
  const showMainPicker = orderedList.length > 1 && opts.allowMainPick;
  const items = orderedList.map((v) => {
    const ch = rosterCharForVerifiedDisplay(v, roster);
    const classId = bnetClassIdForCharacter(ch) || Number(v.class_id) || null;
    const color = CLASS_COLORS[classId] || '#e4e4e7';
    const realm = bnetRealmDisplayName(v.realm_slug, roster);
    const score = formatBnetScore(v.score_at_verify);
    const boardLabel = v.board_id ? renderBnetBoardLabel(v.board_id) : '';
    const meta = [
      classId ? renderBnetClassLabel(classId) : '',
      boardLabel || '<span data-i18n="bnet.page.offBoard">Not on a leaderboard</span>',
      score ? `<span><span data-i18n="bnet.page.score">Score</span> <b>${escapeHtml(score)}</b></span>` : ''
    ].filter(Boolean).join('');
    const mainControl = showMainPicker ? renderBnetMainControl(v, mainCharacterId, csrf) : '';
    const removeBtn = opts.removable
      ? `<form method="post" action="/profile/verify-character/remove" data-bnet-confirm="remove" data-bnet-name="${escapeHtml(v.name)}">${csrf}<input type="hidden" name="verifiedId" value="${Number(v.id)}"><button type="submit" class="bnp-btn bnp-btn--quiet bnp-btn--danger">${BNET_ICONS.trash}<span data-i18n="bnet.verified.remove">Remove</span></button></form>`
      : '';
    return `<li class="bnp-vrow">
      <a class="bnp-vrow__id" href="${escapeHtml(verifiedCharacterPlayerHref(v))}" data-i18n-title="bnet.verified.openPlayer" title="Open player page">
        ${renderBnetAvatar(v.name, v.realm_slug, color)}
        <span class="bnp-vrow__text">
          <span class="bnp-vrow__line"><span class="bnp-name" style="color:${color}">${escapeHtml(v.name)}</span><span class="bnp-realm">${escapeHtml(realm)}</span></span>
          <span class="bnp-vrow__meta">${meta}</span>
        </span>
      </a>
      ${mainControl || removeBtn ? `<div class="bnp-vrow__actions">${mainControl}${removeBtn}</div>` : ''}
    </li>`;
  }).join('');
  const mainHint = showMainPicker
    ? '<p class="bnp-hint" data-i18n="bnet.main.hint">Choose your main character for messaging, availability, and player page defaults.</p>'
    : '';
  return `<section class="bnp-card" aria-labelledby="bnp-verified-title">
    <div class="bnp-card__head"><h2 class="bnp-h2" id="bnp-verified-title" data-i18n="bnet.verified.listTitle">Verified characters</h2><span class="bnp-count">${verifiedList.length} / ${db.VERIFIED_CHARACTERS_PER_USER_MAX}</span></div>
    ${mainHint}
    <ul class="bnp-vlist">${items}</ul>
  </section>`;
}

function sortRosterForGrid(roster, verifiedList) {
  return [...(roster || [])].map((c) => ({ c, done: isRosterCharAlreadyVerified(verifiedList, c) })).sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const la = Number(a.c.level) || 0;
    const lb = Number(b.c.level) || 0;
    if (lb !== la) return lb - la;
    return a.c.name.localeCompare(b.c.name, 'fr', { sensitivity: 'base' });
  });
}

function renderBnetRosterTile({ c, done }) {
  const classId = bnetClassIdForCharacter(c);
  const color = CLASS_COLORS[classId] || '#e4e4e7';
  const level = Number(c.level) || 0;
  const meta = [
    classId ? renderBnetClassLabel(classId) : '',
    level ? `<span data-i18n="bnet.page.level" data-i18n-vars='{"n":${level}}'>Level ${level}</span>` : '',
    `<span>${escapeHtml(c.realmName || prettifyRealmSlug(c.realmSlug))}</span>`
  ].filter(Boolean).join('');
  const body = `<span class="bnp-tile__body"><span class="bnp-name" style="color:${color}">${escapeHtml(c.name)}</span><span class="bnp-tile__meta">${meta}</span></span>`;
  if (done) {
    return `<li><div class="bnp-tile is-done" style="--cls:${color}" aria-disabled="true">${body}<span class="bnp-done">${BNET_ICONS.check}<span data-i18n="bnet.verified.badge">Verified</span></span></div></li>`;
  }
  const value = `${c.name}|${c.realmSlug}|${c.id}`;
  return `<li><label class="bnp-tile" style="--cls:${color}"><input type="checkbox" name="character" value="${escapeHtml(value)}" data-bnet-pick><span class="bnp-box" aria-hidden="true"><span class="bnp-box__check">${BNET_ICONS.check}</span><span class="bnp-box__dash">${BNET_ICONS.dash}</span></span>${body}</label></li>`;
}

function renderBnetRosterGrid(roster, verifiedList) {
  const entries = sortRosterForGrid(roster, verifiedList);
  const maxLevel = entries.filter((e) => (Number(e.c.level) || 0) >= BNET_MAX_LEVEL);
  const others = entries.filter((e) => (Number(e.c.level) || 0) < BNET_MAX_LEVEL);
  if (!maxLevel.length || !others.length) {
    return `<ul class="bnp-grid">${entries.map(renderBnetRosterTile).join('')}</ul>`;
  }
  return `<div class="bnp-group"><h3 class="bnp-group__title" data-i18n="bnet.page.groupMax" data-i18n-vars='{"n":${BNET_MAX_LEVEL}}'>Level ${BNET_MAX_LEVEL}</h3><ul class="bnp-grid">${maxLevel.map(renderBnetRosterTile).join('')}</ul></div>
    <div class="bnp-group"><h3 class="bnp-group__title" data-i18n="bnet.page.groupOther">Other characters</h3><ul class="bnp-grid">${others.map(renderBnetRosterTile).join('')}</ul></div>`;
}

function renderBnetRosterPanel(roster, verifiedList, csrf) {
  const eligible = roster.filter((c) => !isRosterCharAlreadyVerified(verifiedList, c)).length;
  const slots = Math.max(0, BNET_VERIFY_BATCH_MAX - verifiedList.length);
  const varsMax = JSON.stringify({ n: slots, max: BNET_VERIFY_BATCH_MAX });
  let slotsHtml = '';
  if (slots === 0) {
    slotsHtml = `<p class="bnp-slots is-hit" data-i18n="bnet.multi.slotsNone" data-i18n-vars='${varsMax}'>Verified character limit reached (${BNET_VERIFY_BATCH_MAX}). Remove one to add another.</p>`;
  } else if (eligible > slots) {
    slotsHtml = `<p class="bnp-slots" id="bnet-slots" data-i18n="${slots === 1 ? 'bnet.multi.slotsOne' : 'bnet.multi.slotsMany'}" data-i18n-vars='${varsMax}'>You can verify ${slots} more character${slots === 1 ? '' : 's'} (limit ${BNET_VERIFY_BATCH_MAX} per account).</p>`;
  }
  const toolbar = eligible && slots
    ? `<div class="bnp-toolbar">
        <label class="bnp-check"><input type="checkbox" id="bnet-select-all"><span class="bnp-box" aria-hidden="true"><span class="bnp-box__check">${BNET_ICONS.check}</span><span class="bnp-box__dash">${BNET_ICONS.dash}</span></span><span data-i18n="bnet.multi.selectAll" data-i18n-vars='{"n":${Math.min(eligible, slots)}}'>Select all eligible (${Math.min(eligible, slots)})</span></label>
        <span class="bnp-selcount" id="bnet-selcount" aria-live="polite" data-i18n="bnet.multi.selectedMany" data-i18n-vars='{"n":0}'>0 selected</span>
      </div>`
    : '';
  const allDone = !eligible
    ? '<p class="bnp-slots" data-i18n="bnet.verify.allDone">All roster characters are already verified on this account.</p>'
    : '';
  const submit = eligible && slots
    ? `<div class="bnp-actions"><button type="submit" class="bnp-btn bnp-btn--primary" id="bnet-verify-submit" data-max="${slots}"><span class="bnp-spin" aria-hidden="true"></span><span id="bnet-verify-label" data-i18n="bnet.multi.submitNone">Select characters to verify</span></button></div>`
    : '';
  return `<form method="post" action="/profile/verify-character" id="bnet-verify-form" novalidate>
      ${csrf}
      ${toolbar}
      ${slotsHtml}${allDone}
      <div class="bnp-scroll">${renderBnetRosterGrid(roster, verifiedList)}</div>
      ${submit}
    </form>`;
}

/** Lit le cookie signé de résultats (écrit par POST /profile/verify-character), valide sa forme. */
function readBnetVerifyResults(req, userId) {
  const raw = req.signedCookies?.[BNET_VERIFY_RESULT_COOKIE];
  // N3 : ignoré s'il appartient à un autre utilisateur (ou ancien format sans u).
  if (!raw || typeof raw !== 'object' || raw.u !== String(userId) || !Array.isArray(raw.r)) return null;
  const out = [];
  for (const r of raw.r.slice(0, BNET_VERIFY_BATCH_MAX)) {
    if (!r || typeof r !== 'object') continue;
    const status = ['ok', 'off', 'err'].includes(r.s) ? r.s : null;
    if (!status || typeof r.n !== 'string' || typeof r.r !== 'string') continue;
    out.push({
      name: r.n.slice(0, 40),
      realmSlug: r.r.slice(0, 60),
      status,
      boardId: typeof r.b === 'string' ? r.b : null,
      score: typeof r.sc === 'number' && Number.isFinite(r.sc) ? r.sc : null,
      code: BNET_RESULT_ERROR_CODES.has(r.e) ? r.e : 'failed'
    });
  }
  if (!out.length) return null;
  const t = raw.t && typeof raw.t === 'object' ? raw.t : {};
  const totalN = Number.isInteger(t.n) && t.n >= out.length && t.n <= BNET_VERIFY_BATCH_MAX ? t.n : out.length;
  const listedOk = out.filter((r) => r.status !== 'err').length;
  const totalOk = Number.isInteger(t.ok) && t.ok >= listedOk && t.ok <= totalN - (out.length - listedOk) ? t.ok : listedOk;
  out.total = totalN;
  out.okTotal = totalOk;
  return out;
}

function renderBnetResultsPanel(results, roster) {
  const okCount = results.okTotal ?? results.filter((r) => r.status !== 'err').length;
  const totalCount = results.total ?? results.length;
  const hidden = totalCount - results.length;
  const items = results.map((r) => {
    const rosterChar = findCharacterInRoster(roster, r.name, r.realmSlug);
    const classId = bnetClassIdForCharacter(rosterChar);
    const color = CLASS_COLORS[classId] || '#e4e4e7';
    const realm = bnetRealmDisplayName(r.realmSlug, roster);
    let icon;
    let status;
    if (r.status === 'ok') {
      const score = formatBnetScore(r.score);
      icon = BNET_ICONS.check;
      status = `<span class="bnp-res__label" data-i18n="bnet.result.ok">Verified</span>${renderBnetBoardLabel(r.boardId)}${score ? `<span><span data-i18n="bnet.page.score">Score</span> <b>${escapeHtml(score)}</b></span>` : ''}`;
    } else if (r.status === 'off') {
      icon = BNET_ICONS.check;
      status = '<span class="bnp-res__label" data-i18n="bnet.result.off">Verified, not on a guez.io leaderboard yet</span>';
    } else {
      icon = BNET_ICONS.cross;
      const vars = r.code === 'max' ? ` data-i18n-vars='${JSON.stringify({ max: BNET_VERIFY_BATCH_MAX })}'` : '';
      status = `<span class="bnp-res__label" data-i18n="bnet.result.err.${r.code}"${vars}>${escapeHtml(BNET_RESULT_ERROR_FALLBACK[r.code] || BNET_RESULT_ERROR_FALLBACK.failed)}</span>`;
    }
    const kind = r.status === 'ok' ? 'ok' : (r.status === 'off' ? 'off' : 'err');
    return `<li class="bnp-res bnp-res--${kind}"><span class="bnp-res__icon">${icon}</span><div><div class="bnp-res__who"><span class="bnp-name" style="color:${color}">${escapeHtml(r.name)}</span><span class="bnp-realm">${escapeHtml(realm)}</span></div><div class="bnp-res__status">${status}</div></div></li>`;
  }).join('');
  return `<section class="bnp-card bnp-results${okCount ? '' : ' is-failed'}" role="status" aria-labelledby="bnp-results-title">
    <div class="bnp-card__head"><h2 class="bnp-h2" id="bnp-results-title" data-i18n="bnet.result.title">Verification results</h2><span class="bnp-count" data-i18n="bnet.result.summary" data-i18n-vars='${JSON.stringify({ ok: okCount, n: totalCount })}'>${okCount} of ${totalCount} verified</span></div>
    <ul>${items}</ul>${hidden > 0 ? `<p class="bnp-res__more" data-i18n="bnet.result.more" data-i18n-vars='${JSON.stringify({ n: hidden })}'>${hidden} more not shown</p>` : ''}
  </section>`;
}

const BNET_RESULT_ERROR_FALLBACK = {
  not_in_roster: 'Not on your Battle.net account',
  taken: 'Already verified by another guez.io account',
  max: `Limit of ${BNET_VERIFY_BATCH_MAX} verified characters reached`,
  failed: 'Verification failed, try again'
};

const BNET_VERIFY_ERROR_FALLBACK = {
  none: 'Select at least one character.',
  too_many: `Too many characters selected (maximum ${BNET_VERIFY_BATCH_MAX}).`,
  invalid: 'The selection is invalid. Reload the page and try again.',
  rate: 'Too many verification attempts. Wait a minute and try again.',
  busy: 'A verification is already in progress. Wait for it to finish.'
};

function renderBnetConfirmModal() {
  return `<div class="bnp-modal" id="bnet-confirm" hidden role="dialog" aria-modal="true" aria-labelledby="bnet-confirm-title" aria-describedby="bnet-confirm-text">
    <div class="bnp-modal__box">
      <h2 class="bnp-modal__title" id="bnet-confirm-title"></h2>
      <p class="bnp-modal__text" id="bnet-confirm-text"></p>
      <div class="bnp-modal__actions">
        <button type="button" class="bnp-btn" data-bnet-modal="cancel" data-i18n="bnet.confirm.cancel">Cancel</button>
        <button type="button" class="bnp-btn bnp-btn--primary" data-bnet-modal="ok"></button>
      </div>
    </div>
  </div>`;
}

/**
 * Sélection envoyée par le formulaire : une chaîne (ancien formulaire, un seul personnage)
 * ou un tableau de chaînes `nom|royaume|id`. Tout le reste (objet qs, élément non-chaîne,
 * valeur trop longue) est refusé en bloc. Doublons fusionnés, plafond = limite par compte.
 */
function parseVerifySelection(rawValue) {
  let values;
  if (typeof rawValue === 'string') values = [rawValue];
  else if (Array.isArray(rawValue)) values = rawValue;
  else if (rawValue == null) values = [];
  else return { error: 'invalid' };
  if (values.length > BNET_VERIFY_BATCH_MAX) return { error: 'too_many' };
  const items = [];
  const seen = new Set();
  for (const value of values) {
    if (typeof value !== 'string' || value.length > BNET_VERIFY_VALUE_MAX_LEN) return { error: 'invalid' };
    if (!value) continue;
    const [name, realmSlug] = value.split('|');
    if (!name || !realmSlug) return { error: 'invalid' };
    const key = `${name.toLowerCase()}-${canonicalRealmSlug(resolveApiRealmSlug(realmSlug))}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ name, realmSlug });
  }
  if (!items.length) return { error: 'none' };
  return { items };
}

function bnetVerifyError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/**
 * Vérifie un personnage (logique de l'ancienne route, inchangée) contre un roster déjà chargé.
 * Synchrone : une boucle de plusieurs personnages ne laisse pas d'autre requête s'intercaler
 * entre le contrôle du plafond et l'écriture. Nom, royaume et id viennent du roster Blizzard,
 * la valeur du formulaire ne sert qu'à choisir le personnage.
 */
function verifyRosterCharacter(findAcrossBoards, user, roster, item) {
  logBattlenetEvent(db, {
    userId: user.id,
    username: user.username,
    eventType: 'verify_attempt',
    detail: `${item.name}@${item.realmSlug}`
  });
  try {
    const rosterChar = findCharacterInRoster(roster, item.name, resolveApiRealmSlug(item.realmSlug));
    if (!rosterChar) {
      throw bnetVerifyError('not_in_roster', 'This character is not on your Battle.net roster.');
    }
    const name = rosterChar.name;
    const apiRealmSlug = resolveApiRealmSlug(rosterChar.realmSlug);

    const matches = findAcrossBoards(name, apiRealmSlug);
    const best = pickBestLeaderboardMatch(matches);

    const taken = db.getVerifiedCharacterByKey(name, apiRealmSlug);
    if (taken && taken.user_id !== user.id) {
      throw bnetVerifyError('taken', 'This character is already verified by another guez.io account.');
    }

    const alreadyMine = taken && taken.user_id === user.id;
    if (!alreadyMine && db.countVerifiedCharactersByUserId(user.id) >= db.VERIFIED_CHARACTERS_PER_USER_MAX) {
      throw bnetVerifyError('max', `You can verify at most ${db.VERIFIED_CHARACTERS_PER_USER_MAX} characters per account.`);
    }

    const scoreAtVerify = best ? (Number(best.player?.score) || null) : null;
    const verifiedId = db.upsertVerifiedCharacter({
      userId: user.id,
      name,
      realmSlug: apiRealmSlug,
      bnetCharacterId: rosterChar.id || null,
      boardId: best?.boardId || null,
      scoreAtVerify,
      classId: rosterChar.playableClassId || null
    });
    if (!alreadyMine && db.countVerifiedCharactersByUserId(user.id) === 1) {
      db.setMainVerifiedCharacterId(user.id, verifiedId);
    }

    logBattlenetEvent(db, {
      userId: user.id,
      username: user.username,
      eventType: 'verify_success',
      detail: `${name}@${apiRealmSlug}${best?.boardId ? ` · board ${best.boardId}` : ' · off leaderboard'}`
    });
    return { n: name, r: apiRealmSlug, s: best?.boardId ? 'ok' : 'off', b: best?.boardId || null, sc: scoreAtVerify };
  } catch (e) {
    const code = BNET_RESULT_ERROR_CODES.has(e.code) ? e.code : 'failed';
    logBattlenetEvent(db, {
      userId: user.id,
      username: user.username,
      eventType: 'verify_failed',
      detail: `${item.name}@${item.realmSlug} · ${e.message}`
    });
    if (code === 'failed') console.error('[battlenet] verify character failed:', e);
    return { n: item.name.slice(0, 40), r: item.realmSlug.slice(0, 60), s: 'err', e: code };
  }
}

/** Script de la page /profile/battlenet : multi-sélection, compteur, anti double envoi, modale de confirmation. */
const BNET_PAGE_SCRIPT = `(function () {
  document.documentElement.classList.remove('pwa-refreshing');
  var refreshBtn = document.getElementById('pwa-refresh-btn');
  if (refreshBtn) {
    refreshBtn.classList.remove('pwa-refresh-btn--loading');
    refreshBtn.disabled = false;
    refreshBtn.removeAttribute('aria-busy');
  }
  (function cleanUrl() {
    if (!location.search) return;
    var params = new URLSearchParams(location.search);
    var hadVerified = params.has('verified');
    ['linked', 'unlinked', 'verified', 'verify', 'verify_error', 'removed', 'main'].forEach(function (k) { params.delete(k); });
    var qs = params.toString();
    requestAnimationFrame(function () {
      if (hadVerified) {
        var target = document.getElementById('bnet-onboarding-continue') || document.getElementById('bnet-onboarding-continue-wrap');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    });
  })();

  // Avatar absent : on retire l'image (pas de onerror inline, bloqué par la CSP) pour laisser l'initiale.
  document.querySelectorAll('img[data-bnet-avatar]').forEach(function (img) {
    function drop() { img.remove(); }
    if (img.complete && img.naturalWidth === 0) drop(); else img.addEventListener('error', drop);
  });

  var FALLBACK = {
    'bnet.multi.submitNone': 'Select characters to verify',
    'bnet.multi.submitOne': 'Verify 1 character',
    'bnet.multi.submitMany': 'Verify {n} characters',
    'bnet.multi.submitting': 'Verifying…',
    'bnet.multi.selectedOne': '1 selected',
    'bnet.multi.selectedMany': '{n} selected',
    'bnet.confirm.removeTitle': 'Remove {name}?',
    'bnet.confirm.removeText': '{name} will no longer be verified on your account. You can verify it again from your roster.',
    'bnet.confirm.removeOk': 'Remove',
    'bnet.confirm.unlinkTitle': 'Unlink Battle.net?',
    'bnet.confirm.unlinkText': 'Your verified characters and LFG availability will be removed. You can link again later.',
    'bnet.confirm.unlinkOk': 'Unlink'
  };
  function setText(el, key, vars) {
    if (!el) return;
    el.setAttribute('data-i18n', key);
    if (vars) el.setAttribute('data-i18n-vars', JSON.stringify(vars)); else el.removeAttribute('data-i18n-vars');
    var i18n = window.guezI18n;
    var s = i18n && i18n.t ? i18n.t(key, vars) : null;
    if (!s || s === key) {
      s = FALLBACK[key] || key;
      if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(String(vars[k])); });
    }
    el.textContent = s;
  }

  var form = document.getElementById('bnet-verify-form');
  var submit = document.getElementById('bnet-verify-submit');
  var label = document.getElementById('bnet-verify-label');
  var counter = document.getElementById('bnet-selcount');
  var all = document.getElementById('bnet-select-all');
  var slotsNote = document.getElementById('bnet-slots');
  var picks = form ? Array.prototype.slice.call(form.querySelectorAll('input[data-bnet-pick]')) : [];
  var max = submit ? (parseInt(submit.getAttribute('data-max'), 10) || 0) : 0;
  var sending = false;

  function refresh() {
    var checked = picks.filter(function (p) { return p.checked; }).length;
    var full = max > 0 && checked >= max;
    picks.forEach(function (p) {
      var tile = p.closest('.bnp-tile');
      p.disabled = sending || (!p.checked && full);
      if (tile) {
        tile.classList.toggle('is-checked', p.checked);
        tile.classList.toggle('is-locked', p.disabled && !p.checked);
      }
    });
    if (slotsNote) slotsNote.classList.toggle('is-hit', full);
    if (all) {
      var eligible = Math.min(picks.length, max || picks.length);
      all.checked = checked > 0 && checked >= eligible;
      all.indeterminate = checked > 0 && checked < eligible;
      all.disabled = sending;
    }
    if (counter) setText(counter, checked === 1 ? 'bnet.multi.selectedOne' : 'bnet.multi.selectedMany', { n: checked });
    if (submit && !sending) {
      submit.disabled = checked === 0;
      if (checked === 0) setText(label, 'bnet.multi.submitNone');
      else if (checked === 1) setText(label, 'bnet.multi.submitOne', { n: 1 });
      else setText(label, 'bnet.multi.submitMany', { n: checked });
    }
  }
  picks.forEach(function (p) { p.addEventListener('change', refresh); });
  if (all) {
    all.addEventListener('change', function () {
      var on = all.checked;
      var count = 0;
      picks.forEach(function (p) {
        if (on && (max === 0 || count < max)) { p.checked = true; count += 1; }
        else if (!on) p.checked = false;
        else p.checked = false;
      });
      refresh();
    });
  }
  if (form) {
    form.addEventListener('submit', function (e) {
      var checked = picks.filter(function (p) { return p.checked; }).length;
      if (sending || checked === 0) { e.preventDefault(); return; }
      sending = true;
      // Les cases restent soumises : on ne les désactive pas avant l'envoi (une case disabled n'est pas postée).
      submit.disabled = true;
      submit.classList.add('is-busy');
      submit.setAttribute('aria-busy', 'true');
      setText(label, 'bnet.multi.submitting');
      setTimeout(refresh, 0);
    });
  }
  window.addEventListener('pageshow', function (ev) {
    if (!ev.persisted) return;
    sending = false;
    if (submit) { submit.classList.remove('is-busy'); submit.removeAttribute('aria-busy'); }
    refresh();
  });
  window.addEventListener('guez:langchange', function () { refresh(); });
  if (form) refresh();

  var modal = document.getElementById('bnet-confirm');
  if (!modal) return;
  var mTitle = document.getElementById('bnet-confirm-title');
  var mText = document.getElementById('bnet-confirm-text');
  var mOk = modal.querySelector('[data-bnet-modal="ok"]');
  var mCancel = modal.querySelector('[data-bnet-modal="cancel"]');
  var pending = null;
  var lastFocus = null;
  function focusables() {
    return Array.prototype.filter.call(modal.querySelectorAll('button'), function (b) { return !b.disabled; });
  }
  function close() {
    modal.hidden = true;
    pending = null;
    document.removeEventListener('keydown', onKey, true);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    var f = focusables();
    if (!f.length) return;
    var first = f[0];
    var last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.querySelectorAll('form[data-bnet-confirm]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (f.getAttribute('data-bnet-confirmed') === '1') return;
      e.preventDefault();
      var kind = f.getAttribute('data-bnet-confirm');
      var vars = { name: f.getAttribute('data-bnet-name') || '' };
      if (kind === 'remove') {
        setText(mTitle, 'bnet.confirm.removeTitle', vars);
        setText(mText, 'bnet.confirm.removeText', vars);
        setText(mOk, 'bnet.confirm.removeOk');
      } else {
        setText(mTitle, 'bnet.confirm.unlinkTitle');
        setText(mText, 'bnet.confirm.unlinkText');
        setText(mOk, 'bnet.confirm.unlinkOk');
      }
      pending = f;
      lastFocus = document.activeElement;
      mOk.disabled = false;
      modal.hidden = false;
      document.addEventListener('keydown', onKey, true);
      mCancel.focus();
    });
  });
  mCancel.addEventListener('click', close);
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  mOk.addEventListener('click', function () {
    if (!pending) return;
    var f = pending;
    mOk.disabled = true;
    f.setAttribute('data-bnet-confirmed', '1');
    var btn = f.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    HTMLFormElement.prototype.submit.call(f);
  });
})();`;

function appendBattlenetPlayerPageShare(body, user, csrf, opts) {
  return `${body}${renderBattlenetPlayerPageShareBlock(user, csrf, {
    embedded: true,
    useProfileForm: Boolean(opts.cards)
  })}`;
}

function renderBattlenetProfileSection(user, csrf, opts = {}) {
  const link = db.getBattlenetLinkByUserId(user.id);
  const verifiedList = db.getVerifiedCharactersByUserId(user.id);
  const useCards = Boolean(opts.cards);
  const shareOnly = !isBattlenetSsoEnabledForUser(user);

  if (shareOnly) {
    const body = renderBattlenetPlayerPageShareBlock(user, csrf, { useProfileForm: useCards });
    if (useCards) {
      const { renderProfileCard } = require('../lib/profile-cards');
      return renderProfileCard({
        id: 'profile-battlenet',
        title: 'Battle.net on player page',
        titleKey: 'profile.socials.bnetLeaderboard',
        titleIcon: 'fa-brands fa-battle-net',
        titleIconClass: 'text-sky-400',
        accent: 'sky',
        body
      });
    }
    return `
    <section class="bg-zinc-900 border border-zinc-800 p-6 mb-6">
      ${body}
    </section>`;
  }

  if (verifiedList.length) {
    const mainCharacterId = db.resolveMainVerifiedCharacterId(user.id);
    const summaryOpts = {
      mainCharacterId,
      allowMainPick: true,
      csrf,
      returnTo: 'profile'
    };
    const charsBlock = renderVerifiedCharactersSummary(verifiedList, opts.roster || [], summaryOpts);
    const linkedAsHtml = link?.battle_tag
      ? `<p class="text-xs text-zinc-500"><span data-i18n="bnet.linkedAs">Linked as</span> ${escapeHtml(link.battle_tag)}</p>`
      : '';
    const body = appendBattlenetPlayerPageShare(`<div class="space-y-2">
      ${charsBlock}
      ${linkedAsHtml}
      <span class="inline-flex text-xs font-medium px-2 py-0.5 rounded bg-amber-950/40 text-amber-300 border border-amber-600/50" data-i18n="bnet.verified.badge">Verified</span>
    </div>`, user, csrf, opts);
    if (useCards) {
      const { renderProfileCard } = require('../lib/profile-cards');
      return renderProfileCard({
        id: 'profile-battlenet',
        title: 'Battle.net',
        titleKey: 'bnet.title',
        titleIcon: 'fa-brands fa-battle-net',
        titleIconClass: 'text-sky-400',
        accent: 'sky',
        headLink: { href: '/profile/battlenet', label: 'Manage', labelKey: 'bnet.manage' },
        body
      });
    }
    const legacyRoster = renderVerifiedCharactersSummary(verifiedList, opts.roster || [], summaryOpts);
    const legacyBody = appendBattlenetPlayerPageShare(`<div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="text-lg font-semibold mb-1 flex items-center gap-2">
            <i class="fa-brands fa-battle-net text-sky-400"></i>
            Battle.net
            <span class="text-xs font-medium px-2 py-0.5 rounded bg-amber-950/40 text-amber-300 border border-amber-600/50">Verified</span>
          </h2>
          <div class="text-sm text-zinc-400 mb-2">${legacyRoster}</div>
          ${link?.battle_tag ? `<p class="text-xs text-zinc-500">Linked as ${escapeHtml(link.battle_tag)}</p>` : ''}
        </div>
        <a href="/profile/battlenet" class="text-sm text-emerald-400 hover:underline">Manage</a>
      </div>`, user, csrf, opts);
    return `
    <section class="bg-zinc-900 border border-emerald-800/50 p-6 mb-6">
      ${legacyBody}
    </section>`;
  }

  if (link) {
    const linkIntro = `<p class="text-sm text-zinc-400"><span data-i18n="bnet.linkedAs">Linked as</span> <span class="text-zinc-200">${escapeHtml(link.battle_tag || 'Battle.net')}</span>. <span data-i18n="bnet.profile.linkedSuffix">Choose a character from your roster to verify.</span></p>`;
    const shareBlock = renderBattlenetPlayerPageShareBlock(user, csrf, { embedded: true, useProfileForm: useCards });
    const body = `${linkIntro}${shareBlock}`;
    const foot = '<a href="/profile/battlenet" class="inline-flex px-4 py-2 text-sm bg-sky-700 hover:bg-sky-600" data-i18n="bnet.verify.submit">Verify a character</a>';
    if (useCards) {
      const { renderProfileCard } = require('../lib/profile-cards');
      return renderProfileCard({
        id: 'profile-battlenet',
        title: 'Battle.net',
        titleKey: 'bnet.title',
        titleIcon: 'fa-brands fa-battle-net',
        titleIconClass: 'text-sky-400',
        accent: 'sky',
        body,
        foot
      });
    }
    return `
    <section class="bg-zinc-900 border border-zinc-800 p-6 mb-6">
      <h2 class="text-lg font-semibold mb-1 flex items-center gap-2">
        <i class="fa-brands fa-battle-net text-sky-400"></i>
        Battle.net
      </h2>
      ${body}
      <a href="/profile/battlenet" class="inline-flex px-4 py-2 text-sm bg-sky-700 hover:bg-sky-600 mt-4">Verify a character</a>
    </section>`;
  }

  const betaTag = isBattlenetSsoPublic() ? '' : ' <span class="text-xs font-normal text-amber-400/90">(beta)</span>';
  const body = appendBattlenetPlayerPageShare(`<p class="text-sm text-zinc-400" data-i18n="bnet.profile.linkDesc">Link your Battle.net account and verify your WoW characters.</p>${betaTag}
    <p class="text-xs text-zinc-500 mt-3" data-i18n-html="bnet.profile.privacy">Requires <a href="https://account.blizzard.com/privacy#friend-privacy" class="text-sky-400 hover:underline" target="_blank" rel="noopener">Share my game data with community developers</a> on your Blizzard privacy settings.</p>`, user, csrf, opts);
  const foot = `<a href="/auth/battlenet" class="inline-flex items-center gap-2 px-4 py-2 text-sm bg-sky-700 hover:bg-sky-600"><i class="fa-brands fa-battle-net"></i><span data-i18n="bnet.linkBtn">Link Battle.net</span></a>`;
  if (useCards) {
    const { renderProfileCard } = require('../lib/profile-cards');
    return renderProfileCard({
      id: 'profile-battlenet',
      title: 'Battle.net',
      titleKey: 'bnet.title',
      titleIcon: 'fa-brands fa-battle-net',
      titleIconClass: 'text-sky-400',
      accent: 'sky',
      body,
      foot
    });
  }
  const legacyUnlinkedBody = `${body}
    <a href="/auth/battlenet" class="inline-flex items-center gap-2 px-4 py-2 text-sm bg-sky-700 hover:bg-sky-600 mt-4">
      <i class="fa-brands fa-battle-net"></i> Link Battle.net
    </a>`;
  return `
  <section class="bg-zinc-900 border border-zinc-800 p-6 mb-6">
    <h2 class="text-lg font-semibold mb-1 flex items-center gap-2">
      <i class="fa-brands fa-battle-net text-sky-400"></i>
      Battle.net${betaTag}
    </h2>
    ${legacyUnlinkedBody}
  </section>`;
}

function registerVerifiedCharactersApi(app) {
  const { buildVerifiedPlayersMap } = require('../lib/verified-characters');
  app.get('/api/verified-characters', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({ byKey: buildVerifiedPlayersMap() });
  });
  app.get('/api/public-battletags', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({ byKey: buildPublicBattletagsMap() });
  });
}

function renderBattlenetLoginButton({ signup = false } = {}) {
  if (!isBattlenetLoginEnabled()) return '';
  const labelKey = signup ? 'auth.bnet.signup' : 'auth.bnet.continue';
  const labelFallback = signup ? 'Sign up with Battle.net' : 'Continue with Battle.net';
  return `
    <div class="mt-6 pt-6 border-t border-zinc-800">
      <a href="/auth/battlenet/login" class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium bg-sky-700 hover:bg-sky-600 transition-colors">
        <i class="fa-brands fa-battle-net" aria-hidden="true"></i>
        <span data-i18n="${labelKey}">${labelFallback}</span>
      </a>
    </div>`;
}

function registerBattlenetRoutes(app, { ROOT, requireAuth, errorPage }) {
  registerVerifiedCharactersApi(app);

  app.get('/auth/battlenet/login', (req, res) => {
    if (!isBattlenetLoginEnabled()) return res.status(404).send('Not found');
    const state = crypto.randomBytes(24).toString('hex');
    const { verifier, challenge } = createPkcePair();
    const sealed = sealPendingOAuth({ state, verifier, flow: 'login' });
    res.cookie(PENDING_COOKIE, sealed, signedCookieOptions(PENDING_TTL_MS, req));
    res.redirect(buildAuthorizeUrl({ state, challenge, redirectUri: getRedirectUri() }));
  });

  app.get('/auth/battlenet/login/callback', (req, res) => {
    const qs = new URLSearchParams(req.query).toString();
    res.redirect(307, qs ? `/auth/battlenet/callback?${qs}` : '/auth/battlenet/callback');
  });

  app.get('/auth/battlenet', requireAuth, requireBattlenetBeta, (req, res) => {
    const state = crypto.randomBytes(24).toString('hex');
    const { verifier, challenge } = createPkcePair();
    const sealed = sealPendingOAuth({ state, verifier, userId: req.user.id });
    res.cookie(PENDING_COOKIE, sealed, signedCookieOptions(PENDING_TTL_MS, req));
    res.redirect(buildAuthorizeUrl({ state, challenge }));
  });

  app.get('/auth/battlenet/callback', async (req, res) => {
    const { code, state, error, error_description: errorDescription } = req.query;
    const pendingRaw = req.signedCookies?.[PENDING_COOKIE] || req.cookies?.[PENDING_COOKIE];
    const pending = openPendingOAuth(pendingRaw);
    const flow = pending?.flow === 'login' ? 'login' : 'link';
    const linkUserId = pending?.userId || null;
    const linkUser = linkUserId ? db.getUserById(linkUserId) : null;

    if (error) {
      const msg = errorDescription || error;
      if (flow === 'login') {
        logBattlenetEvent(db, { eventType: 'sso_oauth_error', detail: msg });
        return res.redirect(`/login?error=${encodeURIComponent(`Battle.net: ${msg}`)}`);
      }
      logBattlenetEvent(db, {
        userId: linkUserId,
        username: linkUser?.username,
        eventType: 'link_oauth_error',
        detail: msg
      });
      return res.redirect(`/profile?error=${encodeURIComponent(`Battle.net: ${msg}`)}`);
    }

    res.clearCookie(PENDING_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
    res.clearCookie(PENDING_COOKIE, signedCookieOptions(undefined, req));

    if (flow === 'login') {
      if (!isBattlenetLoginEnabled()) return res.status(404).send('Not found');
      if (!pending || pending.flow !== 'login' || pending.state !== state) {
        logBattlenetEvent(db, { eventType: 'sso_oauth_expired', detail: 'OAuth session expired or state mismatch' });
        return res.redirect('/login?error=Battle.net+OAuth+session+expired.+Try+again.');
      }
      if (!code) {
        logBattlenetEvent(db, { eventType: 'sso_oauth_cancelled' });
        return res.redirect('/login?error=Battle.net+authorization+was+cancelled.');
      }

      try {
        const tokenData = await exchangeAuthorizationCode(String(code), pending.verifier, getRedirectUri());
        const userInfo = await fetchUserInfo(tokenData.access_token);
        const battleTag = userInfo.battletag || userInfo.battle_tag || null;
        const freshSignup = isBnetSsoFreshSignupBattleTag(battleTag);
        const existing = freshSignup ? null : db.getBattlenetLinkBySub(userInfo.sub);

        if (existing) {
          const linkedUser = db.getUserById(existing.user_id);
          if (!linkedUser) throw new Error('Linked account is missing.');

          // Any account with guez.io TOTP enabled: same pending-MFA step as password login
          // (2026-10-25 security-fixes: was admin-only, so Battle.net SSO bypassed TOTP for non-admins).
          // Accounts without TOTP keep the previous SSO session behavior (admin without TOTP is still audited below).
          if (auth.userNeedsTotpStep(linkedUser)) {
            const challengeId = newChallengeId();
            db.createAuthChallenge(
              challengeId,
              linkedUser.id,
              'totp_login',
              { rememberMe: true, via: 'battlenet' },
              challengeExpiry()
            );
            setMfaPendingCookie(res, challengeId, req);
            auditAuth('login.bnet_totp_required', req, {
              userId: linkedUser.id,
              username: linkedUser.username
            });
            logBattlenetEvent(db, {
              userId: linkedUser.id,
              username: linkedUser.username,
              eventType: 'sso_login_totp_required',
              detail: battleTag || userInfo.sub
            });
            return res.redirect('/login/2fa');
          }
          if (isAdminUser(linkedUser) && !auth.userNeedsTotpStep(linkedUser)) {
            console.warn(
              '[bnet-login] admin account has no guez.io TOTP enabled; SSO session issued without MFA step',
              { userId: linkedUser.id, username: linkedUser.username }
            );
            auditAuth('login.bnet_admin_no_totp', req, {
              userId: linkedUser.id,
              username: linkedUser.username
            });
            logBattlenetEvent(db, {
              userId: linkedUser.id,
              username: linkedUser.username,
              eventType: 'sso_login_admin_no_totp',
              detail: battleTag || userInfo.sub
            });
          }

          const session = auth.createSessionForUser(linkedUser);
          setSessionCookie(res, session.sessionId, session.maxAge, req);
          auditAuth('login.bnet_success', req, { userId: linkedUser.id, username: linkedUser.username });
          logBattlenetEvent(db, {
            userId: linkedUser.id,
            username: linkedUser.username,
            eventType: 'sso_login',
            detail: battleTag || userInfo.sub
          });
          return res.redirect('/watchlist');
        }

        const username = deriveUsernameFromBattletag(battleTag, db.isUsernameTaken);
        const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
        const newUser = db.createUser(username, passwordHash, { bnetSsoPendingSetup: false });
        db.upsertBattlenetLink({
          userId: newUser.id,
          bnetSub: userInfo.sub,
          battleTag,
          region: 'eu',
          accessTokenEnc: encryptSecret(tokenData.access_token),
          refreshTokenEnc: encryptSecret(tokenData.refresh_token || ''),
          expiresAt: tokenExpiresAt(tokenData.expires_in)
        });

        const session = auth.createSessionForUser(newUser);
        setSessionCookie(res, session.sessionId, session.maxAge, req);
        setOnboardingCookie(res, req);
        auditAuth('register.bnet_success', req, { userId: newUser.id, username: newUser.username });
        logBattlenetEvent(db, {
          userId: newUser.id,
          username: newUser.username,
          eventType: 'sso_signup',
          detail: battleTag || userInfo.sub
        });
        try {
          const { notifyAdminsOfNewUser } = require('../lib/push-notifications');
          notifyAdminsOfNewUser(db, newUser).catch((err) => {
            console.warn('[push-new-user]', err.message);
          });
        } catch (err) {
          console.warn('[push-new-user]', err.message);
        }
        return res.redirect('/profile/battlenet?linked=1&onboarding=1');
      } catch (e) {
        logBattlenetEvent(db, { eventType: 'sso_failed', detail: e.message });
        return res.redirect(`/login?error=${encodeURIComponent(e.message)}`);
      }
    }

    if (!linkUser || !isBattlenetSsoEnabledForUser(linkUser)) {
      return res.status(404).send('Not found');
    }
    if (!pending || pending.flow !== 'link' || pending.userId !== linkUserId || pending.state !== state) {
      logBattlenetEvent(db, {
        userId: linkUserId,
        username: linkUser?.username,
        eventType: 'link_oauth_expired',
        detail: 'OAuth session expired or state mismatch'
      });
      return res.redirect('/profile?error=Battle.net+OAuth+session+expired.+Try+again.');
    }
    if (!code) {
      logBattlenetEvent(db, {
        userId: linkUserId,
        username: linkUser?.username,
        eventType: 'link_oauth_cancelled'
      });
      return res.redirect('/profile?error=Battle.net+authorization+was+cancelled.');
    }

    try {
      const tokenData = await exchangeAuthorizationCode(String(code), pending.verifier, getRedirectUri());
      const userInfo = await fetchUserInfo(tokenData.access_token);
      const battleTag = userInfo.battletag || userInfo.battle_tag || null;
      const existing = db.getBattlenetLinkBySub(userInfo.sub);
      if (existing && existing.user_id !== linkUserId && !isBnetMultiLinkBattleTag(battleTag)) {
        logBattlenetEvent(db, {
          userId: linkUserId,
          username: linkUser?.username,
          eventType: 'link_conflict',
          detail: battleTag || userInfo.sub
        });
        return res.redirect('/profile?error=This+Battle.net+account+is+already+linked+to+another+guez.io+user.');
      }
      db.upsertBattlenetLink({
        userId: linkUserId,
        bnetSub: userInfo.sub,
        battleTag,
        region: 'eu',
        accessTokenEnc: encryptSecret(tokenData.access_token),
        refreshTokenEnc: encryptSecret(tokenData.refresh_token || ''),
        expiresAt: tokenExpiresAt(tokenData.expires_in)
      });

      logBattlenetEvent(db, {
        userId: linkUserId,
        username: linkUser?.username,
        eventType: 'link_success',
        detail: battleTag || userInfo.sub
      });

      const onboarding = readOnboardingCookie(req);
      res.redirect(onboarding ? '/profile/battlenet?linked=1&onboarding=1' : '/profile/battlenet?linked=1');
    } catch (e) {
      logBattlenetEvent(db, {
        userId: linkUserId,
        username: linkUser?.username,
        eventType: 'link_failed',
        detail: e.message
      });
      return res.redirect(`/profile?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/profile/battlenet', requireAuth, requireBattlenetBeta, async (req, res) => {
    const user = db.getUserById(req.user.id);
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);
    const onboarding = isBattlenetOnboarding(req.query, req);
    const link = db.getBattlenetLinkByUserId(user.id);
    const verifiedList = db.getVerifiedCharactersByUserId(user.id);
    const hasVerified = verifiedList.length > 0;

    let roster = [];
    let rosterError = null;
    if (link) {
      try {
        const result = await getRosterForUser(user.id);
        roster = result.roster;
        if (req.query.linked === '1') {
          logBattlenetEvent(db, {
            userId: user.id,
            username: user.username,
            eventType: 'roster_loaded',
            detail: `${roster.length} character(s)`
          });
        }
      } catch (e) {
        rosterError = friendlyBattlenetRosterError(e.message, e.code);
        logBattlenetEvent(db, {
          userId: user.id,
          username: user.username,
          eventType: 'roster_error',
          detail: rosterError.text
        });
      }
    }

    const verifyResults = readBnetVerifyResults(req, user.id);
    if (req.signedCookies?.[BNET_VERIFY_RESULT_COOKIE] !== undefined) {
      const { maxAge, ...clearOpts } = signedCookieOptions(null, req);
      res.clearCookie(BNET_VERIFY_RESULT_COOKIE, { ...clearOpts, path: BNET_VERIFY_RESULT_PATH });
    }

    const messages = [];
    if (!onboarding && req.query.linked === '1') {
      messages.push(renderBnetMessage('ok', '<span data-i18n="bnet.banner.linked">Battle.net account linked successfully.</span>'));
    }
    if (!onboarding && req.query.verified === '1' && !verifyResults) {
      messages.push(renderBnetMessage('ok', '<span data-i18n="bnet.banner.verified">Character verified.</span>'));
    }
    if (req.query.removed === '1') {
      messages.push(renderBnetMessage('ok', '<span data-i18n="bnet.banner.removed">Character removed.</span>'));
    }
    if (req.query.main === '1') {
      messages.push(renderBnetMessage('ok', '<span data-i18n="bnet.banner.main">Main character updated.</span>'));
    }
    if (req.query.unlinked === '1') {
      messages.push(renderBnetMessage('neutral', '<span data-i18n="bnet.banner.unlinked">Battle.net account unlinked.</span>'));
    }
    const verifyErrorCode = BNET_VERIFY_ERROR_CODES.has(req.query.verify_error) ? req.query.verify_error : null;
    if (verifyErrorCode) {
      messages.push(renderBnetMessage('error', `<span data-i18n="bnet.verifyError.${verifyErrorCode}" data-i18n-vars='${JSON.stringify({ max: BNET_VERIFY_BATCH_MAX })}'>${escapeHtml(BNET_VERIFY_ERROR_FALLBACK[verifyErrorCode])}</span>`));
    }
    const queryErr = req.query.error ? sanitizeBattlenetBannerError(req.query.error) : null;
    if (queryErr) {
      messages.push(renderBnetMessage('error', `<span${queryErr.key ? ` data-i18n="${queryErr.key}"` : ''}>${escapeHtml(queryErr.text)}</span>`));
    }

    let rosterBody;
    if (!link) {
      rosterBody = `<div class="bnp-empty"><p data-i18n="bnet.linkFirst">Link Battle.net first to load your character roster.</p><a href="/auth/battlenet" class="bnp-btn bnp-btn--primary">${BNET_ICONS.link}<span data-i18n="bnet.linkBtn">Link Battle.net</span></a></div>`;
    } else if (rosterError) {
      rosterBody = renderBnetMessage('error',
        `<span${rosterError.key ? ` data-i18n="${rosterError.key}"` : ''}>${escapeHtml(rosterError.text)}</span>`,
        '<span data-i18n="bnet.error.hint">You can unlink below and link again after checking your Blizzard settings.</span>');
    } else if (roster.length === 0) {
      rosterBody = '<div class="bnp-empty"><p data-i18n="bnet.noChars">No WoW characters returned for this Battle.net account.</p></div>';
    } else {
      rosterBody = renderBnetRosterPanel(roster, verifiedList, csrf);
    }
    const rosterTitleKey = hasVerified ? 'bnet.multi.title' : 'bnet.multi.titleFirst';
    const rosterCount = link && !rosterError && roster.length
      ? `<span class="bnp-count" data-i18n="bnet.page.rosterCount" data-i18n-vars='${JSON.stringify({ n: roster.length })}'>${roster.length} characters</span>`
      : '';
    const rosterHint = link && !rosterError && roster.length
      ? `<p class="bnp-hint" data-i18n="${onboarding ? 'bnet.onboarding.pickChar' : 'bnet.multi.hint'}">Tick the characters to verify. Each one is checked against your Battle.net account, then looked up on the guez.io leaderboards.</p>`
      : '';
    const rosterHtml = `<section class="bnp-card" aria-labelledby="bnp-roster-title">
      <div class="bnp-card__head"><h2 class="bnp-h2" id="bnp-roster-title" data-i18n="${rosterTitleKey}">${hasVerified ? 'Add characters' : 'Verify your characters'}</h2>${rosterCount}</div>
      ${rosterHint}
      ${rosterBody}
    </section>`;

    const verifiedHtml = hasVerified
      ? renderBnetVerifiedPanel(verifiedList, roster, csrf, {
        removable: !onboarding,
        mainCharacterId: db.resolveMainVerifiedCharacterId(req.user.id),
        allowMainPick: !onboarding
      })
      : '';

    const battleTag = String(link?.battle_tag || '');
    const hashAt = battleTag.lastIndexOf('#');
    const tagHtml = link
      ? (hashAt > 0
        ? `${escapeHtml(battleTag.slice(0, hashAt))}<span class="bnp-dim">${escapeHtml(battleTag.slice(hashAt))}</span>`
        : escapeHtml(battleTag || 'Battle.net'))
      : '<span data-i18n="bnet.page.notLinked">Not linked</span>';
    const unlinkForm = link && !onboarding
      ? `<form method="post" action="/profile/battlenet/unlink" data-bnet-confirm="unlink">
          ${csrf}
          <button type="submit" class="bnp-btn bnp-btn--danger">${BNET_ICONS.unlink}<span data-i18n="bnet.unlink">Unlink Battle.net</span></button>
        </form>`
      : '';
    const accountHtml = `<section class="bnp-card bnp-account${link ? '' : ' is-unlinked'}" aria-label="Battle.net">
      <div class="bnp-account__id">
        <span class="bnp-account__icon">${BNET_ICONS.link}</span>
        <div><p class="bnp-account__label" data-i18n="bnet.page.account">Battle.net account</p><p class="bnp-account__tag">${tagHtml}</p></div>
      </div>
      ${link ? `<dl class="bnp-stats">
        <div><dt data-i18n="bnet.page.status">Status</dt><dd class="is-ok">${BNET_ICONS.check}<span data-i18n="bnet.page.linked">Linked</span></dd></div>
        <div><dt data-i18n="bnet.page.verifiedCount">Verified</dt><dd>${verifiedList.length} / ${BNET_VERIFY_BATCH_MAX}</dd></div>
      </dl>` : ''}
      ${unlinkForm}
    </section>`;

    const descKey = onboarding ? 'bnet.desc.onboardingShort' : (isBattlenetSsoPublic() ? 'bnet.desc' : 'bnet.desc.beta');
    const cspNonce = res.locals.cspNonce || '';
    const pageScript = inlineScript(cspNonce, BNET_PAGE_SCRIPT);

    res.send(`<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Battle.net · guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${BNET_PAGE_CSS}${onboarding && hasVerified ? renderBattlenetOnboardingContinueStyles() : ''}</style>
  ${renderFooterScrollAssets()}
  ${renderFormConfirmAssets()}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PROFILE_BETA_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'profile', { csrfInput: csrf })}
    <main class="bnp">
      <header class="bnp-head">
        <h1 class="bnp-title">${BNET_ICONS.link}<span data-i18n="bnet.title">Battle.net</span></h1>
        ${onboarding
          ? renderBattlenetOnboardingWelcome({ hasLink: Boolean(link), verified: hasVerified })
          : `<p class="bnp-lead"><span data-i18n="${descKey}">Link Blizzard and verify a character from your roster.</span> <a href="/profile" class="bnp-link" data-i18n="bnet.backProfile">Back to profile</a></p>`}
      </header>
      ${messages.join('')}
      ${verifyResults ? renderBnetResultsPanel(verifyResults, roster) : ''}
      ${accountHtml}
      ${verifiedHtml}
      ${rosterHtml}
      ${onboarding ? renderBattlenetOnboardingActions(csrf, { hasLink: Boolean(link), verified: hasVerified }) : ''}
    </main>
  </div>
  ${renderBnetConfirmModal()}
  ${renderSiteFooterWrapped(user, SITE_PROFILE_BETA_SHELL)}
  ${LOCAL_DATETIME_SCRIPT}
  ${inlineScript(cspNonce, 'if (window.guezI18n) window.guezI18n.apply(document);')}
  ${pageScript}
</body></html>`);
  });

  app.post('/profile/verify-character', requireAuth, requireBattlenetBeta, async (req, res) => {
    const user = db.getUserById(req.user.id);
    let slotTaken = false;
    try {
      assertValidCsrf(req);
      // C1 : limite par utilisateur (pas par IP) avant tout travail ; refus = aucun appel Blizzard.
      const limited = acquireBnetVerifySlot(req.user.id);
      if (limited) return res.redirect(`/profile/battlenet?verify_error=${limited}`);
      slotTaken = true;
      const link = db.getBattlenetLinkByUserId(req.user.id);
      if (!link) throw new Error('Link your Battle.net account first.');

      const selection = parseVerifySelection(req.body.character);
      if (selection.error) {
        logBattlenetEvent(db, {
          userId: req.user.id,
          username: user?.username,
          eventType: 'verify_failed',
          detail: `selection ${selection.error}`
        });
        return res.redirect(`/profile/battlenet?verify_error=${selection.error}`);
      }

      // Un seul appel Blizzard (sans cache) pour toute la sélection, puis boucle synchrone.
      const { roster } = await getRosterForUser(req.user.id, { bypassCache: true });
      const actor = { id: req.user.id, username: user?.username };
      const findAcrossBoards = createBoardLookup(ROOT);
      const results = selection.items.map((item) => verifyRosterCharacter(findAcrossBoards, actor, roster, item));

      res.cookie(BNET_VERIFY_RESULT_COOKIE, buildBnetVerifyResultCookie(req.user.id, results), {
        ...signedCookieOptions(BNET_VERIFY_RESULT_TTL_MS, req),
        path: BNET_VERIFY_RESULT_PATH
      });
      const anyVerified = results.some((r) => r.s !== 'err');
      const onboarding = readOnboardingCookie(req);
      const qs = `${anyVerified ? 'verified=1' : 'verify=failed'}${onboarding ? '&onboarding=1' : ''}`;
      res.redirect(`/profile/battlenet?${qs}`);
    } catch (e) {
      logBattlenetEvent(db, {
        userId: req.user.id,
        username: user?.username,
        eventType: 'verify_failed',
        detail: e.message
      });
      res.redirect(`/profile/battlenet?error=${encodeBattlenetRedirectError(e)}`);
    } finally {
      if (slotTaken) releaseBnetVerifySlot(req.user.id);
    }
  });

  app.post('/profile/main-character', requireAuth, requireBattlenetBeta, (req, res) => {
    try {
      assertValidCsrf(req);
      const id = Number(req.body.verifiedId);
      if (!Number.isFinite(id)) throw new Error('Invalid character.');
      if (!db.setMainVerifiedCharacterId(req.user.id, id)) {
        throw new Error('Character not found.');
      }
      const returnTo = String(req.body.returnTo || '').trim();
      if (returnTo === 'profile') {
        return res.redirect('/profile?updated=main&tab=connections#connections');
      }
      res.redirect('/profile/battlenet?main=1');
    } catch (e) {
      const returnTo = String(req.body.returnTo || '').trim();
      if (returnTo === 'profile') {
        return res.redirect(`/profile?error=${encodeURIComponent(e.message || 'Something went wrong.')}&tab=connections#connections`);
      }
      res.redirect(`/profile/battlenet?error=${encodeURIComponent(e.message || 'Something went wrong.')}`);
    }
  });

  app.post('/profile/verify-character/remove', requireAuth, requireBattlenetBeta, (req, res) => {
    const user = db.getUserById(req.user.id);
    try {
      assertValidCsrf(req);
      const id = Number(req.body.verifiedId);
      if (!Number.isFinite(id)) throw new Error('Invalid character.');
      const row = db.getVerifiedCharacterForUser(id, req.user.id);
      if (!row) throw new Error('Character not found.');
      db.deleteVerifiedCharacterById(id, req.user.id);
      logBattlenetEvent(db, {
        userId: req.user.id,
        username: user?.username,
        eventType: 'verify_remove',
        detail: `${row.name}@${row.realm_slug}`
      });
      res.redirect('/profile/battlenet?removed=1');
    } catch (e) {
      res.redirect(`/profile/battlenet?error=${encodeBattlenetRedirectError(e)}`);
    }
  });

  app.post('/profile/battlenet/skip-onboarding', requireAuth, requireBattlenetBeta, (req, res) => {
    const user = db.getUserById(req.user.id);
    try {
      assertValidCsrf(req);
      if (!readOnboardingCookie(req)) {
        return res.redirect('/profile/battlenet');
      }
      const verified = db.getVerifiedCharacterByUserId(req.user.id);
      logBattlenetEvent(db, {
        userId: req.user.id,
        username: user?.username,
        eventType: 'onboarding_skip',
        detail: verified ? 'verified' : 'not verified'
      });
      clearOnboardingCookie(res, req);
      res.redirect('/lfg');
    } catch (e) {
      res.redirect(`/profile/battlenet?error=${encodeBattlenetRedirectError(e)}`);
    }
  });

  app.post('/profile/battlenet/finish-onboarding', requireAuth, requireBattlenetBeta, (req, res) => {
    const user = db.getUserById(req.user.id);
    try {
      assertValidCsrf(req);
      if (!readOnboardingCookie(req)) {
        return res.redirect('/profile/battlenet');
      }
      const verified = db.getVerifiedCharacterByUserId(req.user.id);
      logBattlenetEvent(db, {
        userId: req.user.id,
        username: user?.username,
        eventType: 'onboarding_finish',
        detail: verified ? 'verified' : 'not verified'
      });
      clearOnboardingCookie(res, req);
      setWatchlistHintCookie(res, req);
      res.redirect('/lfg?ready=1');
    } catch (e) {
      res.redirect(`/profile/battlenet?error=${encodeBattlenetRedirectError(e)}`);
    }
  });

  app.post('/profile/battlenet/unlink', requireAuth, requireBattlenetBeta, (req, res) => {
    const user = db.getUserById(req.user.id);
    try {
      assertValidCsrf(req);
      const link = db.getBattlenetLinkByUserId(req.user.id);
      db.deleteVerifiedCharacterByUserId(req.user.id);
      db.deleteAvailabilityByUserId(req.user.id);
      db.deleteBattlenetLink(req.user.id);
      logBattlenetEvent(db, {
        userId: req.user.id,
        username: user?.username,
        eventType: 'unlink',
        detail: link?.battle_tag || null
      });
      res.redirect('/profile/battlenet?unlinked=1');
    } catch (e) {
      res.redirect(`/profile/battlenet?error=${encodeBattlenetRedirectError(e)}`);
    }
  });
}

module.exports = {
  registerBattlenetRoutes,
  registerVerifiedCharactersApi,
  renderBattlenetProfileSection,
  renderBattlenetLoginButton,
  BATTlenET_ROSTER_CSS
};
const fs = require('fs');
const path = require('path');
const db = require('./db');
const auth = require('./auth');
const { readSessionId } = require('./session-cookie');
const {
  escapeHtml,
  renderSiteHeader,
  AUTH_LINK_CSS,
  SITE_LOGO_CSS,
  SITE_FOOTER_CSS,
  SITE_PROFILE_BETA_SHELL,
  renderSiteFooterWrapped,
  renderFooterScrollAssets,
  FAVICON_LINK,
  ACTIVITY_NOTIFICATIONS_CSS,
  renderActivityNotificationsAssets,
  renderClientAuthScript,
  renderPwaRefreshAssets,
  renderUserOnlyDemoBanner,
  renderWclMaintenanceBanner
} = require('./nav');
const { renderBoardSpecIcon, renderSpecIcon, specFilterLabel } = require('../lib/board-icons');
const { formatRealmSlugDisplay } = require('../lib/realm-slug');
const { issueCsrfToken, csrfField, assertValidCsrf } = require('./security');
const { LOCAL_DATETIME_SCRIPT } = require('../lib/datetime-markup');
const { RESI_FICHE_CSS, renderResiFiche } = require('../lib/resi-fiche');
// 2026-10-22 : style RESI / activité « Fiche technique » par défaut (cartes /lfg, démo invité).
// Ancien rendu (badges I AM RESI / TO BE RESI / activité) gardé : opts.resiStyle = 'legacy' ou LFG_DEMO_RESI_FICHE = false.
const LFG_DEMO_RESI_FICHE = true;
const { inlineScript } = require('../lib/csp');
const { playerPagePath, SEASON, fetchCharacterProfile, extractSeasonScore } = require('../lib/player-profile');
const { resolveApiRealmSlug } = require('../lib/realm-slug');
const { buildWclUrl } = require('../lib/wcl-url');
const {
  renderPlayerProfileLinks,
  renderBattlenetCopyButton,
  PLAYER_EXTERNAL_LINKS_CSS,
  PLAYER_BNET_COPY_CSS,
  renderBattlenetCopyScript,
  RIO_ICON,
  WCL_ICON
} = require('../lib/player-external-links');
const { dungeonIconUrl } = require('../lib/dungeon-display');
const { buildPublicBattletagsMap } = require('../lib/public-battletags');
const { verifiedPlayerKey } = require('../lib/verified-characters');
const {
  DEFAULT_TIMEZONE,
  WEEKDAYS,
  WEEKDAY_BY_ID,
  rowsToSlotMap,
  parseAvailabilityBrowseSchedule,
  availabilityPayload,
  parseAvailabilitySlots,
  parseAvailabilityFormBody,
  parseAvailabilityNote,
  parseActivityTypes,
  parseActivityTypeIds,
  ACTIVITY_TYPE_MIN_COUNT,
  activityTypeLabel,
  activityTypeLabelKey,
  ACTIVITY_TYPES,
  NOTE_MAX_LENGTH,
  normalizeTimezone,
  parseTimeHHMM
} = require('../lib/availability');
const { isProfileBetaUser } = require('../lib/profile-beta');
const { LISTING_ACTIVITY_TYPES } = require('../lib/lfg-listings');
const { MESSAGE_MAX_LENGTH } = require('../lib/private-messages');
const { renderPrivateMessageAssets, renderPrivateMessageModal } = require('../lib/private-message-ui');
const { computeResilienceLevel, computeMissingResilienceDungeons } = require('../lib/resilience');
const { fetchRioScoreTiers, rioScoreColor } = require('../lib/rio-score');
const {
  playerAvatarPublicPath,
  cachePlayerAvatarFromProfile,
  getCachedAvatarEntry
} = require('../lib/player-avatar-cache');
const BOARDS = require('../backend/config/boards');
const {
  CLASS_COLORS,
  CLASS_NAMES,
  SPEC_FILTER_ROLES,
  resolvePrimarySpecId,
  formatSpec,
  resolveSpecFilterRole,
  listSpecsForFilter
} = require('../lib/spec-meta');

const BROWSE_DATA_DIR = process.env.GUEZ_DATA_DIR || path.join(__dirname, '..', 'data');

const CLASS_NAME_TO_ID = Object.fromEntries(
  Object.entries(CLASS_NAMES).map(([id, name]) => [name, Number(id)])
);

const WOW_CLASS_ICON_SLUG = {
  1: 'warrior', 2: 'paladin', 3: 'hunter', 4: 'rogue', 5: 'priest',
  6: 'deathknight', 7: 'shaman', 8: 'mage', 9: 'warlock', 10: 'monk',
  11: 'druid', 12: 'demonhunter', 13: 'evoker'
};

function boardClassColor(boardId) {
  const board = BOARDS.find((b) => b.id === boardId);
  if (!board?.className) return '#f4f4f5';
  const classId = CLASS_NAME_TO_ID[board.className];
  return CLASS_COLORS[classId] || '#f4f4f5';
}

function verifiedCharClassColor(char) {
  const classId = Number(char?.class_id);
  if (classId) return CLASS_COLORS[classId] || '#f4f4f5';
  if (char?.board_id) return boardClassColor(char.board_id);
  return '#f4f4f5';
}

function classIdFromProfile(profile) {
  if (!profile?.class) return null;
  return CLASS_NAME_TO_ID[String(profile.class).toLowerCase()] || null;
}

const CLASS_SPEC_ABBREV = {
  'Death Knight': 'DK',
  'Demon Hunter': 'DH',
  'Monk': 'Monk',
  'Druid': 'Druid',
  'Evoker': 'Evoker',
  'Warlock': 'Warlock',
  'Shaman': 'Shaman',
  'Warrior': 'Warrior',
  'Hunter': 'Hunter',
  'Mage': 'Mage',
  'Priest': 'Priest',
  'Paladin': 'Paladin',
  'Rogue': 'Rogue'
};

function formatProfileSpecLabel(profile) {
  const spec = String(profile?.active_spec_name || '').trim();
  if (!spec) return '';
  const className = String(profile?.class || '').trim();
  const abbrev = CLASS_SPEC_ABBREV[className] || className;
  return `${abbrev} ${spec}`;
}

function formatPrimarySpecLabel(profile) {
  const specId = resolvePrimarySpecId(profile);
  if (!specId) return formatProfileSpecLabel(profile);
  const spec = formatSpec(specId);
  const abbrev = CLASS_SPEC_ABBREV[spec.className] || spec.className;
  return `${abbrev} ${spec.specName}`;
}

function boardIdFromProfile(profile) {
  const spec = String(profile?.active_spec_name || '').trim().toLowerCase();
  const className = String(profile?.class || '').trim();
  if (!spec) return null;
  const board = BOARDS.find((b) => {
    if (b.className && className && b.className !== className) return false;
    const label = String(b.label || '').toLowerCase();
    return label.includes(spec) || String(b.id || '').includes(spec.replace(/\s+/g, '-'));
  });
  return board?.id || null;
}

function playerSpecLabel(player) {
  if (player.spec_label) return player.spec_label;
  if (player.spec_id) {
    const label = specFilterLabel(player.spec_id);
    if (label) return label;
  }
  if (player.board_id) {
    const board = BOARDS.find((b) => b.id === player.board_id);
    return board?.label || player.board_id;
  }
  return '';
}

function availabilityProfileEditUrl(verifiedCharacterId) {
  const charParam = verifiedCharacterId
    ? `avail_char=${encodeURIComponent(verifiedCharacterId)}&`
    : '';
  return `/profile?${charParam}tab=connections#connections`;
}

function availabilityProfileRedirect(userId, charId, updated) {
  const hash = isProfileBetaUser(db.getUserById(userId)) ? '#connections' : '#profile-availability';
  const tab = isProfileBetaUser(db.getUserById(userId)) ? '&tab=connections' : '';
  const charParam = charId ? `&avail_char=${encodeURIComponent(charId)}` : '';
  return `/profile?updated=${updated}${charParam}${tab}${hash}`;
}

function renderAvailabilityRemoveForm(csrf, charId) {
  if (!charId) return '';
  return `<form method="post" action="/api/availability/clear" class="avail-profile-remove" data-i18n-confirm="avail.profile.removeConfirm" data-confirm-fallback="Remove this character from Looking for Group?">
    ${csrf}
    <input type="hidden" name="verified_character_id" value="${escapeHtml(String(charId))}">
    <button type="submit" class="avail-profile-remove__btn" data-i18n="avail.profile.remove">Remove LFG</button>
  </form>`;
}

function resolveAvailabilityCharacterId(verifiedList, queryCharId, defaultCharId) {
  const requested = Number(queryCharId);
  if (Number.isFinite(requested) && verifiedList.some((v) => v.id === requested)) {
    return requested;
  }
  const fallback = defaultCharId ?? verifiedList[0]?.id;
  if (fallback && verifiedList.some((v) => v.id === fallback)) return fallback;
  return verifiedList[0]?.id || null;
}

function renderAvailCardSpecIcon({ spec_id, board_id, class_id }) {
  const iconOpts = { sizeClass: 'w-[1.125rem] h-[1.125rem]' };
  const specId = spec_id ? String(spec_id) : '';
  return (specId && renderSpecIcon(specId, escapeHtml, iconOpts))
    || renderBoardSpecIcon(board_id, escapeHtml, iconOpts)
    || renderClassIcon(class_id, escapeHtml, iconOpts);
}

function renderClassIcon(classId, escapeHtmlFn, opts = {}) {
  const id = Number(classId);
  const slug = WOW_CLASS_ICON_SLUG[id];
  if (!slug) return '';
  const sizeClass = opts.sizeClass || 'w-5 h-5';
  const label = CLASS_NAMES[id] || 'Class';
  const src = `https://wow.zamimg.com/images/wow/icons/large/class_${slug}.jpg`;
  return `<img src="${escapeHtmlFn(src)}" class="${sizeClass} rounded-sm shrink-0" title="${escapeHtmlFn(label)}" alt="">`;
}

function renderAvailabilityCharacterSelect(verifiedList, selectedId) {
  const effectiveId = selectedId || verifiedList[0]?.id;
  const options = verifiedList.map((v) => {
    const color = verifiedCharClassColor(v);
    const selected = v.id === effectiveId ? ' selected' : '';
    return `<option value="${v.id}" data-class-color="${escapeHtml(color)}"${selected} style="color:${escapeHtml(color)}">${escapeHtml(v.name)}</option>`;
  }).join('');
  return `<div class="avail-profile-form__section">
          <label class="avail-profile-form__section-label" for="avail-character-select" data-i18n="avail.profile.characterLabel">Character</label>
          <select id="avail-character-select" name="verified_character_id" class="avail-char-select" data-avail-char-select required data-last-value="${effectiveId || ''}">${options}</select>
          <p class="avail-profile-form__hint m-0" data-i18n="avail.profile.characterHint">Each character has its own schedule.</p>
        </div>`;
}

const AVAILABILITY_GRID_CSS = `
.avail-grid { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; width: 100%; }
.avail-row {
  display: grid;
  grid-template-columns: 1.25rem minmax(3.5rem, 5rem) minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.4rem 0.5rem;
  align-items: center;
  min-width: 0;
  width: 100%;
}
@media (max-width: 640px) {
  .avail-row { grid-template-columns: 1.25rem minmax(3rem, 4.25rem) minmax(0, 1fr); }
  .avail-row .avail-end { grid-column: 3; }
}
input.avail-time-input,
.avail-time-input {
  display: block;
  width: 100%;
  min-width: 0 !important;
  max-width: 100%;
  box-sizing: border-box;
  background-color: #09090b;
  border: 1px solid #3f3f46;
  padding: 0.45rem 0.3rem;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  color: #e4e4e7;
  border-radius: 0;
  color-scheme: dark;
  -webkit-appearance: none;
  appearance: none;
}
/* Chrome/Safari time inputs: kill intrinsic min-width that overflows the right edge */
input[type="time"].avail-time-input {
  min-width: 0 !important;
  max-width: 100%;
  width: 100%;
}
input[type="time"].avail-time-input::-webkit-datetime-edit {
  padding: 0;
  min-width: 0;
  width: 100%;
}
input[type="time"].avail-time-input::-webkit-datetime-edit-fields-wrapper {
  min-width: 0;
  padding: 0;
}
input[type="time"].avail-time-input::-webkit-datetime-edit-text,
input[type="time"].avail-time-input::-webkit-datetime-edit-hour-field,
input[type="time"].avail-time-input::-webkit-datetime-edit-minute-field,
input[type="time"].avail-time-input::-webkit-datetime-edit-ampm-field {
  padding: 0 0.05rem;
}
input[type="time"].avail-time-input::-webkit-calendar-picker-indicator {
  margin-left: 0;
  margin-right: 0;
  padding: 0;
  width: 0.9rem;
  height: 0.9rem;
  opacity: 0.7;
  flex-shrink: 0;
}
input.avail-time-input:focus,
.avail-time-input:focus {
  outline: none;
  border-color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.25);
}
.avail-row input.avail-time-input:disabled { opacity: 0.45; cursor: not-allowed; }
.avail-row.is-active input.avail-time-input { border-color: #065f46; }
.avail-player-card {
  border: 1px solid #1a1a1e;
  background: #0e0e10;
  padding: 1rem 1.15rem;
  overflow: visible;
  container-type: inline-size;
}
#avail-player-grid {
  align-items: stretch;
}
#avail-player-grid > .avail-player-card {
  display: flex;
  flex-direction: column;
  height: auto;
  box-sizing: border-box;
}
#avail-player-grid > .avail-player-card.hidden {
  display: none;
}
#avail-player-grid > .avail-player-card > .avail-player-card__layout {
  flex: 1 1 auto;
}
.avail-player-card__layout {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto;
  column-gap: 0.85rem;
  row-gap: 0;
  align-items: center;
}
.avail-player-card__layout > .avail-player-avatar-wrap {
  grid-column: 1;
  grid-row: 1;
  align-self: center;
}
.avail-player-card__name-row {
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.avail-player-card__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  font-size: 1rem;
  color: #f4f4f5;
  line-height: 1.25;
  text-decoration: none;
  flex: 0 1 auto;
}
.avail-player-card__name:hover { opacity: 0.86; }
.avail-player-card__name-row .avail-player-card__edit {
  flex-shrink: 0;
}
.avail-player-card__name-row img {
  flex-shrink: 0;
}
.avail-player-card__aside {
  grid-column: 3;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.55rem;
  flex-shrink: 0;
  overflow: visible;
}
.avail-player-card__tools {
  display: flex;
  align-items: center;
  gap: 0.875rem;
}
.avail-player-card__score {
  font-size: 1.2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  text-decoration: none;
  flex-shrink: 0;
  transition: opacity 0.15s ease;
}
.avail-player-card__score:hover { opacity: 0.82; }
.avail-player-card__rule {
  grid-column: 2 / -1;
  grid-row: 2;
  height: 1px;
  margin: 0.42rem 0 0.36rem;
  background: #1a1a1e;
}
.avail-player-card__meta {
  grid-column: 2;
  grid-row: 3;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  font-size: 0.6875rem;
  color: #71717a;
}
.avail-player-card__schedule-wrap {
  grid-column: 2;
  grid-row: 3;
  margin-top: 0.42rem;
  min-width: 0;
  align-self: center;
}
.avail-player-card__badges {
  grid-column: 3;
  grid-row: 3;
  align-self: center;
  justify-self: end;
  margin-top: 0.42rem;
  margin-left: auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.25rem;
  flex-shrink: 0;
  min-width: 0;
  width: max-content;
  max-width: 100%;
}
.avail-player-card__badges-row {
  display: flex;
  flex-wrap: nowrap;
  justify-content: flex-end;
  align-items: center;
  gap: 0.25rem;
  width: max-content;
  max-width: 100%;
}
.avail-player-card__badges-row .avail-type-badge,
.avail-player-card__badges-row .avail-resi-badge {
  flex: 0 0 auto;
  white-space: nowrap;
  text-align: right;
  line-height: 1.25;
}
.avail-player-card__schedule {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: nowrap;
  font-size: 0.8125rem;
  color: #a1a1aa;
  max-width: 100%;
}
.avail-player-card__schedule-icon {
  color: #52525b;
  font-size: 0.75rem;
  flex-shrink: 0;
}
.avail-player-card__schedule-days {
  font-weight: 500;
  color: #d4d4d8;
  white-space: nowrap;
}
.avail-player-card__schedule-sep {
  color: #52525b;
  flex-shrink: 0;
}
.avail-player-card__schedule-time {
  color: #e4e4e7;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.avail-player-card__schedule-list {
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
  margin: 0;
  list-style: none;
}
.avail-player-card__schedule-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: nowrap;
  font-size: 0.75rem;
  color: #a1a1aa;
}
.avail-player-card__note-wrap {
  grid-column: 2 / -1;
  margin-top: 0.3rem;
}
.avail-player-card__note {
  margin: 0;
  font-size: 0.8125rem;
  color: #a1a1aa;
  font-style: italic;
  line-height: 1.45;
}
.avail-player-card__edit {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #34d399;
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.15s ease;
}
.avail-player-card__edit:hover { color: var(--guez-accent); }
.avail-profile-remove { margin-top: 0.9rem; }
.avail-profile-remove__btn {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #a1a1aa;
  background: transparent;
  border: 1px solid #3f3f46;
  padding: 0.4rem 0.75rem;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}
.avail-profile-remove__btn:hover {
  color: #fca5a5;
  border-color: rgba(239, 68, 68, 0.45);
  background: rgba(239, 68, 68, 0.08);
}
.avail-player-card__empty-schedule {
  grid-column: 2 / -1;
  grid-row: 3;
  margin-top: 0.42rem;
  font-size: 0.75rem;
  color: #71717a;
  line-height: 1.4;
}
.avail-player-card--own-empty {
  border-color: rgba(16, 185, 129, 0.28);
}
.avail-player-card__dismiss {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: #71717a;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  transition: color 0.15s ease;
}
.avail-player-card__dismiss:hover { color: #f4f4f5; }
@media (max-width: 639px) {
  .avail-player-card__edit {
    font-size: 0.6875rem;
  }
}
@container (max-width: 30rem) {
  .avail-player-card__layout {
    grid-template-columns: 2.75rem minmax(0, 1fr);
    row-gap: 0.45rem;
    align-items: start;
  }
  .avail-player-card__name-row {
    flex-wrap: wrap;
    row-gap: 0.2rem;
  }
  .avail-player-card__aside,
  .avail-player-card__rule,
  .avail-player-card__schedule-wrap,
  .avail-player-card__badges,
  .avail-player-card__empty-schedule,
  .avail-player-card__note-wrap,
  .avail-player-card__resi-next {
    grid-column: 1 / -1;
    grid-row: auto;
  }
  .avail-player-card__aside {
    justify-content: flex-start;
  }
  .avail-player-card__tools {
    flex-wrap: wrap;
    row-gap: 0.35rem;
  }
  .avail-player-card__schedule-wrap,
  .avail-player-card__badges,
  .avail-player-card__empty-schedule {
    margin-top: 0;
  }
  .avail-player-card__badges {
    align-items: flex-end;
    justify-self: end;
    margin-left: auto;
    max-width: 100%;
  }
  .avail-player-card__badges-row {
    justify-content: flex-end;
  }
  .avail-player-card__badges-row .avail-type-badge,
  .avail-player-card__badges-row .avail-resi-badge {
    text-align: right;
  }
  .avail-player-card__schedule,
  .avail-player-card__schedule-item {
    flex-wrap: wrap;
    row-gap: 0.15rem;
  }
  .avail-player-card__schedule-days,
  .avail-player-card__schedule-time {
    white-space: normal;
  }
}
@media (max-width: 639px) {
  .avail-player-card__layout {
    grid-template-columns: 2.75rem minmax(0, 1fr);
    row-gap: 0.45rem;
    align-items: start;
  }
  .avail-player-card__name-row {
    flex-wrap: wrap;
    row-gap: 0.2rem;
  }
  .avail-player-card__aside,
  .avail-player-card__rule,
  .avail-player-card__schedule-wrap,
  .avail-player-card__badges,
  .avail-player-card__empty-schedule,
  .avail-player-card__note-wrap,
  .avail-player-card__resi-next {
    grid-column: 1 / -1;
    grid-row: auto;
  }
  .avail-player-card__aside {
    justify-content: flex-start;
  }
  .avail-player-card__tools {
    flex-wrap: wrap;
    row-gap: 0.35rem;
  }
  .avail-player-card__schedule-wrap,
  .avail-player-card__badges,
  .avail-player-card__empty-schedule {
    margin-top: 0;
  }
  .avail-player-card__badges {
    align-items: flex-end;
    justify-self: end;
    margin-left: auto;
    max-width: 100%;
  }
  .avail-player-card__badges-row {
    justify-content: flex-end;
  }
  .avail-player-card__badges-row .avail-type-badge,
  .avail-player-card__badges-row .avail-resi-badge {
    text-align: right;
  }
  .avail-player-card__schedule,
  .avail-player-card__schedule-item {
    flex-wrap: wrap;
    row-gap: 0.15rem;
  }
  .avail-player-card__schedule-days,
  .avail-player-card__schedule-time {
    white-space: normal;
  }
}
@keyframes avail-player-avatar-shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}
.avail-player-avatar-wrap {
  width: 2.75rem;
  height: 2.75rem;
  flex-shrink: 0;
  position: relative;
  overflow: hidden;
  border: 1px solid #3f3f46;
  background: #0a0a0c;
}
.avail-player-avatar-shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, #0e0e10 8%, #1a1a1e 18%, #0e0e10 33%);
  background-size: 200% 100%;
  animation: avail-player-avatar-shimmer 1.6s ease-in-out infinite;
}
.avail-player-avatar-img {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.avail-activity-pills { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.avail-activity-pill {
  display: inline-flex; align-items: center; gap: 0.35rem;
  padding: 0.45rem 0.85rem; border: 1px solid #3f3f46; background: #09090b;
  border-radius: 0;
  font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase;
  color: #a1a1aa; cursor: pointer; transition: border-color 0.15s, background 0.15s, color 0.15s;
}
.avail-activity-pill:hover { border-color: #52525b; color: #d4d4d8; }
.avail-activity-pill.is-selected { border-color: #10b981; background: rgba(16,185,129,0.08); color: #6ee7b7; box-shadow: 0 0 0 1px rgba(16,185,129,0.2); }
.avail-activity-pill input { position: absolute; opacity: 0; pointer-events: none; }
.avail-activity-hint.is-error { color: #f87171; }
.avail-note-counter { font-variant-numeric: tabular-nums; }
.avail-note {
  resize: none !important;
  height: 5rem;
  min-height: 5rem;
  max-height: 5rem;
  overflow-y: auto;
  field-sizing: fixed;
  font-size: 0.875rem;
  line-height: 1.45;
}
.avail-type-badge {
  display: inline-flex; align-items: center; gap: 0.25rem;
  padding: 0.2rem 0.5rem; border-radius: 0; font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.02em; text-transform: uppercase;
  background: #09090b; color: #a1a1aa; border: 1px solid #3f3f46;
}
.avail-presets { display: flex; flex-wrap: wrap; gap: 0.45rem; margin-bottom: 0.85rem; }
.avail-preset-btn {
  padding: 0.4rem 0.75rem; border: 1px solid #3f3f46; background: #09090b;
  font-size: 0.75rem; font-weight: 500; color: #a1a1aa; cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}
.avail-preset-btn:hover { border-color: #52525b; color: #e4e4e7; }
.avail-day-chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 1rem; }
.avail-day-chip {
  min-width: 2.6rem; padding: 0.55rem 0.7rem; border: 1px solid #3f3f46; background: #09090b;
  font-size: 0.8125rem; font-weight: 600; color: #71717a; cursor: pointer; text-align: center;
  transition: border-color 0.15s, background 0.15s, color 0.15s, box-shadow 0.15s;
}
.avail-day-chip:hover { border-color: #52525b; color: #d4d4d8; }
.avail-day-chip.is-on {
  border-color: var(--guez-accent); background: rgb(var(--guez-accent-rgb) / 0.12); color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.2);
}
.avail-global-times {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.45rem;
  align-items: end;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.avail-time-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
  max-width: 100%;
  overflow: hidden; /* keep TO input border inside the grid cell */
}
.avail-time-field__label { font-size: 0.75rem; color: #71717a; font-weight: 500; }
.avail-profile-form { display: flex; flex-direction: column; gap: 1.15rem; min-width: 0; width: 100%; box-sizing: border-box; }
.avail-profile-form__section { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; max-width: 100%; box-sizing: border-box; }
#profile-availability {
  min-width: 0;
  max-width: 100%;
}
#profile-availability .profile-card__body {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  overflow-x: hidden;
}
.avail-profile-form__section-label {
  font-size: 0.75rem; color: #71717a; font-weight: 500; margin: 0;
}
.avail-profile-form__days .avail-presets { margin-bottom: 0.55rem; }
.avail-profile-form__days .avail-day-chips { margin-bottom: 0; justify-content: flex-start; }
.avail-profile-form__hint { margin: 0; font-size: 0.75rem; color: #52525b; line-height: 1.45; }
#profile-availability .avail-activity-pills { gap: 0.4rem; }
#profile-availability .avail-day-chip { min-width: 2.35rem; padding: 0.5rem 0.55rem; }
.avail-char-select {
  width: 100%;
  background-color: #09090b;
  border: 1px solid #3f3f46;
  padding: 0.55rem 0.75rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: #f4f4f5;
  border-radius: 0;
}
.avail-char-select:focus {
  outline: none;
  border-color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.25);
}
.avail-browse-filters {
  border: 1px solid #27272a;
  background: rgba(24, 24, 27, 0.65);
  margin-bottom: 0.85rem;
  min-width: 0;
  max-width: 100%;
}
.avail-browse-filters__toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: 100%;
  padding: 0.65rem 0.75rem;
  border: 0;
  background: transparent;
  color: #d4d4d8;
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  transition: color 0.15s ease;
}
.avail-browse-filters__toggle:hover { color: #f4f4f5; }
.avail-browse-filters__toggle-icon {
  color: #71717a;
  font-size: 0.75rem;
  transition: transform 0.2s ease, color 0.15s ease;
}
.avail-browse-filters.is-collapsed .avail-browse-filters__toggle-icon {
  transform: rotate(180deg);
}
.avail-browse-filters__body {
  padding: 0 0.75rem 0.7rem;
}
.avail-browse-filters.is-collapsed .avail-browse-filters__body {
  display: none;
}
.avail-browse-filters__bar {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  min-width: 0;
  overflow: visible;
}
.avail-browse-filters__section {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.avail-browse-filters__bar > * + * {
  border-top: 1px solid #3f3f46;
  padding-top: 0.7rem;
  margin-top: 0.7rem;
}
.avail-browse-filters__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  min-width: 0;
}
.avail-browse-filters__row--roles {
  gap: 0.65rem;
}
.avail-browse-filters__row--activity,
.avail-browse-filters__row--resi {
  flex-direction: column;
  align-items: flex-start;
  gap: 0.55rem;
}
.avail-browse-filters__group {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}
.avail-browse-filters__clear {
  font-size: 0.6875rem;
  color: #71717a;
  cursor: pointer;
  background: none;
  border: none;
  padding: 0.15rem 0;
  white-space: nowrap;
  flex-shrink: 0;
  margin-left: auto;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.avail-browse-filters__clear:hover { color: #d4d4d8; }
.avail-browse-filters__label {
  font-size: 0.75rem;
  color: #a1a1aa;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.avail-browse-filter-chips {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
}
.avail-browse-filter-roles {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.avail-browse-filter-specs {
  display: none;
}
.avail-browse-filter-specs.is-visible {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.avail-role-chip {
  min-width: 0;
  padding: 0.42rem 0.75rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: #a1a1aa;
  cursor: pointer;
  text-align: center;
  text-transform: uppercase;
  line-height: 1.25;
  transition: border-color 0.15s, background 0.15s, color 0.15s, box-shadow 0.15s;
}
.avail-role-chip:hover { border-color: #52525b; color: #d4d4d8; }
.avail-role-chip.is-on {
  border-color: var(--guez-accent);
  background: rgb(var(--guez-accent-rgb) / 0.12);
  color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.2);
}
@media (max-width: 639px) {
  .avail-browse-filters__row--roles {
    gap: 0.45rem 0.5rem;
  }
}
.avail-spec-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.34rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}
.avail-spec-chip img { width: 1.25rem; height: 1.25rem; }
.avail-spec-chip:hover { border-color: #52525b; }
.avail-spec-chip.is-on,
.avail-browse-day-chip.is-on {
  border-color: var(--guez-accent);
  background: rgb(var(--guez-accent-rgb) / 0.12);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.2);
}
.avail-browse-day-chip {
  min-width: 2rem;
  padding: 0.28rem 0.4rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  font-size: 0.6875rem;
  font-weight: 600;
  color: #71717a;
  cursor: pointer;
  text-align: center;
  transition: border-color 0.15s, background 0.15s, color 0.15s, box-shadow 0.15s;
}
.avail-browse-day-chip:hover { border-color: #52525b; color: #d4d4d8; }
.avail-browse-day-chip.is-on { color: var(--guez-accent); }
.avail-browse-activity-chip {
  min-width: 0;
  padding: 0.42rem 0.75rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #a1a1aa;
  cursor: pointer;
  line-height: 1.25;
  white-space: nowrap;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}
.avail-browse-activity-chip:hover { border-color: #52525b; color: #d4d4d8; }
.avail-browse-activity-chip.is-on {
  border-color: var(--guez-accent);
  background: rgb(var(--guez-accent-rgb) / 0.12);
  color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.2);
}
.avail-resi-select {
  width: auto;
  min-width: 6.25rem;
  max-width: 8rem;
  background-color: #09090b;
  border: 1px solid #3f3f46;
  padding: 0.42rem 0.65rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #d4d4d8;
  border-radius: 0;
}
.avail-resi-select:focus {
  outline: none;
  border-color: var(--guez-accent);
  box-shadow: 0 0 0 1px rgb(var(--guez-accent-rgb) / 0.25);
}
.avail-resi-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.5rem;
  border: 1px solid #3f3f46;
  background: #09090b;
  font-size: 0.6875rem;
  font-weight: 600;
  color: #a1a1aa;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}
.avail-resi-badge--current {
  background: rgba(6, 78, 59, 0.22);
  border-color: rgba(52, 211, 153, 0.55);
  color: #6ee7b7;
}
.avail-player-card__links {
  display: inline-flex;
  align-items: center;
}
.avail-browse-empty-filters {
  display: none;
  font-size: 0.875rem;
  color: #71717a;
  margin-bottom: 1.5rem;
}
.avail-browse-empty-filters.is-visible { display: block; }
.avail-player-card__resi-next {
  grid-column: 1 / -1;
  margin-top: 0.65rem;
  min-width: 0;
  align-self: start;
}
.avail-player-card__resi-next-rule {
  height: 1px;
  background: #1a1a1e;
  margin-bottom: 0.65rem;
}
.avail-player-card__resi-next-inner {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}
.avail-resi-next__dungeons {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.avail-dungeon-icon {
  position: relative;
  width: 1.75rem;
  height: 1.75rem;
  flex-shrink: 0;
}
.avail-dungeon-icon img {
  width: 100%;
  height: 100%;
  border-radius: 0.2rem;
  display: block;
}
.avail-dungeon-icon__shade {
  position: absolute;
  inset: 0;
  border-radius: 0.2rem;
  background: rgba(0, 0, 0, 0.38);
  pointer-events: none;
}
.avail-dungeon-icon__level {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.6875rem;
  font-weight: 700;
  color: #f4f4f5;
  text-shadow: 0 0 4px rgba(0, 0, 0, 0.95), 0 1px 2px rgba(0, 0, 0, 0.95);
  pointer-events: none;
}
${PLAYER_EXTERNAL_LINKS_CSS}
${PLAYER_BNET_COPY_CSS}
.avail-player-card__bnet {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
`;

function isUserVerified(userId) {
  return db.userHasVerifiedCharacter(userId);
}

function requireVerifiedUser(req, res, next) {
  if (!req.user || !isUserVerified(req.user.id)) {
    return res.status(403).json({ error: 'Verified character required.' });
  }
  next();
}

function renderWeekdayShortI18n(day) {
  return `<span data-i18n="avail.dayShort.${day.key}">${escapeHtml(day.short)}</span>`;
}

function renderWeekdayRangeI18n(startId, endId) {
  const dStart = WEEKDAY_BY_ID[startId];
  const dEnd = WEEKDAY_BY_ID[endId];
  if (!dStart) return '';
  if (startId === endId) return renderWeekdayShortI18n(dStart);
  return `${renderWeekdayShortI18n(dStart)}–${renderWeekdayShortI18n(dEnd)}`;
}

function renderDaySpanI18nHtml(days) {
  if (!days?.length) return '';
  if (days.length === 1) return renderWeekdayShortI18n(days[0]);

  const ids = days.map((d) => d.id);
  const ranges = [];
  let rangeStart = ids[0];
  let rangeEnd = ids[0];

  for (let i = 1; i < ids.length; i += 1) {
    if (ids[i] === rangeEnd + 1) {
      rangeEnd = ids[i];
    } else {
      ranges.push([rangeStart, rangeEnd]);
      rangeStart = rangeEnd = ids[i];
    }
  }
  ranges.push([rangeStart, rangeEnd]);

  return ranges.map(([start, end]) => renderWeekdayRangeI18n(start, end)).join(', ');
}

function renderAvailabilitySummaryHtml(rows) {
  const map = rowsToSlotMap(rows);
  const parts = WEEKDAYS
    .filter((d) => map[d.id])
    .map((d) => {
      const slot = map[d.id];
      return `<span data-i18n="avail.day.${d.key}">${escapeHtml(d.label)}</span> ${escapeHtml(slot.start_time)}–${escapeHtml(slot.end_time)}`;
    });
  return parts.join(' · ');
}

function renderTimeInput(name, value, attrs = '') {
  const val = parseTimeHHMM(value) || '20:00';
  return `<input type="time" name="${escapeHtml(name)}" value="${escapeHtml(val)}" class="avail-time-input" step="60" ${attrs}>`;
}

function renderActivityTypePills(selected) {
  const selectedIds = parseActivityTypeIds(selected);
  const effective = new Set(selectedIds.length ? selectedIds : ['push']);
  const pills = ACTIVITY_TYPES.map((type) => {
    const on = effective.has(type.id);
    const selectedClass = on ? ' is-selected' : '';
    const labelAttr = type.labelKey ? ` data-i18n="${type.labelKey}"` : '';
    return `<label class="avail-activity-pill${selectedClass}">
      <input type="checkbox" name="activity_type" value="${escapeHtml(type.id)}" ${on ? 'checked' : ''}>
      <span${labelAttr}>${escapeHtml(type.label)}</span>
    </label>`;
  }).join('');
  return `<div class="avail-activity-pills">${pills}</div>
    <p class="avail-activity-hint text-xs text-zinc-500 m-0 mt-2" data-avail-activity-hint data-i18n="avail.profile.activityHint">Select one or more activity types.</p>`;
}

function renderActivityTypeBadge(typeIdOrList) {
  const ids = parseActivityTypeIds(typeIdOrList);
  if (!ids.length) return '';
  return ids.map((id) => {
    const labelKey = activityTypeLabelKey(id);
    const label = activityTypeLabel(id) || id;
    const i18nAttr = labelKey ? ` data-i18n="${labelKey}"` : '';
    return `<span class="avail-type-badge avail-type-badge--${escapeHtml(id)}"><span${i18nAttr}>${escapeHtml(label)}</span></span>`;
  }).join('');
}

function renderAvailabilitySectionHeader(rows, timezone) {
  const summaryHtml = renderAvailabilitySummaryHtml(rows);
  return `
      <div class="mb-4">
        <h2 class="text-lg font-semibold mb-1" data-i18n="avail.profile.title">Looking for Group</h2>
        <p class="text-sm text-zinc-400"><span data-i18n="avail.profile.desc">Let other verified players know when you can run keys. Times use</span> <span class="text-zinc-300">${escapeHtml(timezone)}</span>.</p>
      </div>
      ${rows.length ? `<p class="text-xs text-zinc-500 mb-4"><span data-i18n="avail.profile.currentLabel">Current:</span> ${summaryHtml}</p>` : '<p class="text-xs text-zinc-500 mb-4" data-i18n="avail.profile.none">No slots published yet.</p>'}`;
}

function renderAvailabilityLegacyForm(user, csrf, rows, timezone, selectedCharacterId = null) {
  const slotMap = rowsToSlotMap(rows);
  const dayRows = WEEKDAYS.map((day) => {
    const slot = slotMap[day.id];
    const enabled = Boolean(slot);
    const activeClass = enabled ? ' is-active' : '';
    return `<div class="avail-row${activeClass}" data-avail-row>
      <input type="checkbox" name="slot_${day.key}_enabled" value="1" class="accent-accent" data-avail-toggle ${enabled ? 'checked' : ''} aria-label="${day.label}">
      <span class="text-sm text-zinc-300" data-i18n="avail.day.${day.key}">${day.label}</span>
      ${renderTimeInput(`slot_${day.key}_start`, slot?.start_time || '20:00', `data-avail-start ${enabled ? '' : 'disabled'}`)}
      ${renderTimeInput(`slot_${day.key}_end`, slot?.end_time || '23:00', `class="avail-end" data-avail-end ${enabled ? '' : 'disabled'}`)}
    </div>`;
  }).join('');

  return `
    <section id="profile-availability" class="bg-zinc-900 border border-emerald-800/40 p-6 mb-6 scroll-mt-6">
      ${renderAvailabilitySectionHeader(rows, timezone)}
      <form method="post" action="/api/availability" class="space-y-4" id="availability-form">
        ${csrf}
        <input type="hidden" name="timezone" value="${escapeHtml(timezone)}">
        <div class="avail-grid">${dayRows}</div>
        <p class="text-xs text-zinc-500" data-i18n="avail.profile.hint">Check a day and set start/end times. Unchecked days are not shown to others.</p>
        <button type="submit" class="px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" data-i18n="avail.profile.save">Save availability</button>
      </form>
      ${rows.length ? renderAvailabilityRemoveForm(csrf, selectedCharacterId) : ''}
    </section>
    <script>
    (function () {
      var form = document.getElementById('availability-form');
      if (!form) return;
      form.querySelectorAll('[data-avail-row]').forEach(function (row) {
        var toggle = row.querySelector('[data-avail-toggle]');
        var start = row.querySelector('[data-avail-start]');
        var end = row.querySelector('[data-avail-end]');
        function sync() {
          var on = toggle.checked;
          start.disabled = !on;
          end.disabled = !on;
          row.classList.toggle('is-active', on);
        }
        toggle.addEventListener('change', sync);
        sync();
      });
    })();
    </script>`;
}

function renderAvailabilityBetaForm(user, csrf, rows, timezone, prefs, verifiedList, opts = {}) {
  const slotMap = rowsToSlotMap(rows);
  const defaultStart = rows[0]?.start_time || '20:00';
  const defaultEnd = rows[0]?.end_time || '23:00';
  const useCards = Boolean(opts.cards);
  const selectedCharId = opts.selectedCharacterId || verifiedList[0]?.id || null;
  const dayChips = WEEKDAYS.map((day) => {
    const on = Boolean(slotMap[day.id]);
    return `<button type="button" class="avail-day-chip${on ? ' is-on' : ''}" data-avail-chip="${day.key}" aria-pressed="${on ? 'true' : 'false'}" data-i18n="avail.dayShort.${day.key}">${escapeHtml(day.short)}</button>`;
  }).join('');

  const characterSelect = verifiedList.length
    ? (verifiedList.length > 1
      ? renderAvailabilityCharacterSelect(verifiedList, selectedCharId)
      : `<input type="hidden" name="verified_character_id" value="${verifiedList[0].id}">`)
    : '';

  const formInner = `
        <div class="avail-profile-form">
        ${csrf}
        <input type="hidden" name="timezone" value="${escapeHtml(timezone)}">
        ${characterSelect}
        <div class="avail-profile-form__section">
          <p class="avail-profile-form__section-label" data-i18n="avail.profile.activityLabel">Activity type</p>
          ${renderActivityTypePills(prefs.activity_type)}
        </div>
        <div class="avail-profile-form__section">
          <label class="avail-profile-form__section-label" for="avail-note" data-i18n="avail.profile.noteLabel">What are you looking for</label>
          <textarea name="note" rows="3" maxlength="${NOTE_MAX_LENGTH}" data-i18n-placeholder="avail.profile.notePh" placeholder="e.g. LF heal for +12 Maisara Caverns" class="avail-note w-full bg-black border border-zinc-700 p-3 text-zinc-200 focus:outline-none focus:border-accent min-h-[5rem]">${escapeHtml(prefs.note || '')}</textarea>
          <p class="text-xs text-zinc-500 m-0"><span data-i18n="avail.profile.noteHint">Short message for other players.</span> <span class="avail-note-counter"><span class="avail-note-len">${(prefs.note || '').length}</span>/${NOTE_MAX_LENGTH}</span></p>
        </div>
        <div class="avail-profile-form__section avail-profile-form__days">
          <p class="avail-profile-form__section-label" data-i18n="avail.profile.daysLabel">Play days</p>
          <div class="avail-presets">
            <button type="button" class="avail-preset-btn" data-avail-preset="weekdays" data-i18n="avail.profile.presetWeekdays">Mon–Fri</button>
            <button type="button" class="avail-preset-btn" data-avail-preset="weekend" data-i18n="avail.profile.presetWeekend">Sat–Sun</button>
            <button type="button" class="avail-preset-btn" data-avail-preset="all" data-i18n="avail.profile.presetAll">7/7</button>
            <button type="button" class="avail-preset-btn" data-avail-preset="clear" data-i18n="avail.profile.presetClear">Clear</button>
          </div>
          <div class="avail-day-chips">${dayChips}</div>
        </div>
        <div class="avail-global-times">
          <div class="avail-time-field">
            <label class="avail-time-field__label" for="avail-global-start" data-i18n="avail.profile.timeFrom">From</label>
            <input type="time" class="avail-global-start avail-time-input" step="60" value="${escapeHtml(parseTimeHHMM(defaultStart) || '20:00')}">
          </div>
          <div class="avail-time-field">
            <label class="avail-time-field__label" for="avail-global-end" data-i18n="avail.profile.timeTo">To</label>
            <input type="time" class="avail-global-end avail-time-input" step="60" value="${escapeHtml(parseTimeHHMM(defaultEnd) || '23:00')}">
          </div>
        </div>
        <div class="avail-hidden-slots"></div>
        <p class="avail-profile-form__hint" data-i18n="avail.profile.hint">Check a day and set start/end times. Unchecked days are not shown to others.</p>
        </div>`;

  const formSaveBtn = '<button type="submit" class="profile-form-save px-4 py-2 text-sm bg-accent-strong hover:bg-accent text-zinc-950" data-i18n="avail.profile.save">Save availability</button>';
  const formFootInline = formSaveBtn;
  const removeForm = rows.length && selectedCharId
    ? renderAvailabilityRemoveForm(csrf, selectedCharId)
    : '';

  const availChipsScript = inlineScript(opts.cspNonce || '', `(function () {
      document.querySelectorAll('form[data-avail-ui="chips"]').forEach(function (form) {
      var chips = form.querySelectorAll('[data-avail-chip]');
      var hidden = form.querySelector('.avail-hidden-slots');
      var startSel = form.querySelector('.avail-global-start');
      var endSel = form.querySelector('.avail-global-end');
      var selected = new Set();
      chips.forEach(function (chip) {
        if (chip.classList.contains('is-on')) selected.add(chip.dataset.availChip);
      });
      var presets = {
        weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
        weekend: ['sat', 'sun'],
        all: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
      };
      function syncHidden() {
        if (!hidden || !startSel || !endSel) return;
        hidden.innerHTML = '';
        selected.forEach(function (key) {
          hidden.insertAdjacentHTML('beforeend',
            '<input type="hidden" name="slot_' + key + '_enabled" value="1">' +
            '<input type="hidden" name="slot_' + key + '_start" value="' + startSel.value + '">' +
            '<input type="hidden" name="slot_' + key + '_end" value="' + endSel.value + '">');
        });
        form.dispatchEvent(new Event('avail-slots-synced', { bubbles: true }));
        if (window.guezProfileDirty) window.guezProfileDirty.notify(form);
      }
      chips.forEach(function (chip) {
        chip.addEventListener('click', function () {
          var key = chip.dataset.availChip;
          if (selected.has(key)) {
            selected.delete(key);
            chip.classList.remove('is-on');
            chip.setAttribute('aria-pressed', 'false');
          } else {
            selected.add(key);
            chip.classList.add('is-on');
            chip.setAttribute('aria-pressed', 'true');
          }
          syncHidden();
        });
      });
      form.querySelectorAll('[data-avail-preset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var preset = btn.dataset.availPreset;
          selected.clear();
          chips.forEach(function (chip) {
            var on = preset !== 'clear' && presets[preset] && presets[preset].indexOf(chip.dataset.availChip) >= 0;
            chip.classList.toggle('is-on', on);
            chip.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (on) selected.add(chip.dataset.availChip);
          });
          syncHidden();
        });
      });
      if (startSel) startSel.addEventListener('change', syncHidden);
      if (endSel) endSel.addEventListener('change', syncHidden);
      function syncActivityPills() {
        var checked = form.querySelectorAll('input[name="activity_type"]:checked');
        form.querySelectorAll('.avail-activity-pill').forEach(function (pill) {
          var input = pill.querySelector('input[type="checkbox"]');
          pill.classList.toggle('is-selected', Boolean(input && input.checked));
        });
        var hint = form.querySelector('[data-avail-activity-hint]');
        if (hint) hint.classList.toggle('is-error', checked.length < ${ACTIVITY_TYPE_MIN_COUNT});
      }
      form.querySelectorAll('input[name="activity_type"]').forEach(function (input) {
        input.addEventListener('change', syncActivityPills);
      });
      form.addEventListener('submit', function (e) {
        if (selected.size === 0) return;
        var checked = form.querySelectorAll('input[name="activity_type"]:checked');
        if (checked.length < ${ACTIVITY_TYPE_MIN_COUNT}) {
          e.preventDefault();
          syncActivityPills();
          var hint = form.querySelector('[data-avail-activity-hint]');
          if (hint) hint.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
      syncActivityPills();
      var note = form.querySelector('.avail-note');
      var noteLen = form.querySelector('.avail-note-len');
      if (note && noteLen) {
        note.addEventListener('input', function () { noteLen.textContent = String(note.value.length); });
      }
      form.addEventListener('submit', syncHidden);
      syncHidden();
      if (window.guezProfileDirty) window.guezProfileDirty.captureAvailabilityBaselines();
      });
      document.querySelectorAll('[data-avail-char-select]').forEach(function (sel) {
        function syncColor() {
          var opt = sel.options[sel.selectedIndex];
          sel.style.color = opt ? (opt.getAttribute('data-class-color') || '#f4f4f5') : '#f4f4f5';
        }
        syncColor();
        sel.addEventListener('change', function () {
          var form = sel.closest('form[data-profile-form]');
          if (form && window.guezProfileDirty) {
            window.guezProfileDirty.captureBaseline(form);
            window.guezProfileDirty.setFormDirty(form, false);
          }
          window.location.href = '/profile?avail_char=' + encodeURIComponent(sel.value) + '&tab=connections#connections';
        });
      });
      window.__guezAvailReady = true;
      if (window.guezProfileDirty) window.guezProfileDirty.captureAvailabilityBaselines();
    })();`);

  if (useCards) {
    const { renderProfileCard } = require('../lib/profile-cards');
    return `${renderProfileCard({
      id: 'profile-availability',
      title: 'Looking for Group',
      titleKey: 'avail.profile.title',
      accent: 'emerald',
      body: `<p class="text-xs text-zinc-500 mb-3"><span data-i18n="avail.profile.desc">Let other verified players know when you can run keys. Times use</span> <span class="text-zinc-300">${escapeHtml(timezone)}</span>.</p><form method="post" action="/api/availability" id="availability-form" class="space-y-4" data-avail-ui="chips" data-profile-form>${formInner}${formSaveBtn}</form>${removeForm}`
    })}${availChipsScript}`;
  }

  return `
    <section id="profile-availability" class="bg-zinc-900 border border-emerald-800/40 p-6 mb-6 scroll-mt-6">
      ${renderAvailabilitySectionHeader(rows, timezone)}
      <form method="post" action="/api/availability" class="space-y-4" id="availability-form" data-avail-ui="chips">
        ${formInner}
        ${formFootInline}
      </form>
      ${removeForm}
    </section>
    ${availChipsScript}`;
}

function renderAvailabilityProfileSection(user, csrf, opts = {}) {
  if (!isUserVerified(user.id)) return '';

  const verifiedList = db.getVerifiedCharactersByUserId(user.id);
  const mainCharacterId = db.resolveMainVerifiedCharacterId(user.id);
  const selectedCharacterId = resolveAvailabilityCharacterId(verifiedList, opts.availCharId, mainCharacterId);
  const rows = selectedCharacterId
    ? db.getAvailabilityByVerifiedCharacterId(selectedCharacterId)
    : [];
  const timezone = (selectedCharacterId && db.getAvailabilityTimezoneForCharacter(selectedCharacterId))
    || DEFAULT_TIMEZONE;

  if (isProfileBetaUser(user)) {
    const prefs = selectedCharacterId
      ? db.getAvailabilityPrefsByVerifiedCharacterId(selectedCharacterId)
      : { note: null, activity_type: null };
    return renderAvailabilityBetaForm(user, csrf, rows, timezone, prefs, verifiedList, {
      ...opts,
      selectedCharacterId
    });
  }
  return renderAvailabilityLegacyForm(user, csrf, rows, timezone, selectedCharacterId);
}

function renderAvailabilityScheduleHtml(rows) {
  const schedule = parseAvailabilityBrowseSchedule(rows);
  if (!schedule.dayIds.length) return '';

  const activeDays = WEEKDAYS.filter((d) => schedule.dayIds.includes(d.id));
  const { timeGroups } = schedule;
  const clockIcon = '<i class="fa-regular fa-clock avail-player-card__schedule-icon" aria-hidden="true"></i>';

  if (timeGroups.length === 1) {
    const group = timeGroups[0];
    const dayHtml = activeDays.length === 7
      ? `<span class="avail-player-card__schedule-days" data-i18n="avail.browse.everyDay">Every day</span>`
      : `<span class="avail-player-card__schedule-days">${renderDaySpanI18nHtml(activeDays)}</span>`;
    return `<div class="avail-player-card__schedule">
        ${clockIcon}
        ${dayHtml}
        <span class="avail-player-card__schedule-sep">·</span>
        <span class="avail-player-card__schedule-time">${escapeHtml(group.start_time)} – ${escapeHtml(group.end_time)}</span>
      </div>`;
  }

  const items = timeGroups.map((group) =>
    `<li class="avail-player-card__schedule-item">
        ${clockIcon}
        <span class="avail-player-card__schedule-days">${renderWeekdayRangeI18n(group.startId, group.endId)}</span>
        <span class="avail-player-card__schedule-sep">·</span>
        <span class="avail-player-card__schedule-time">${escapeHtml(group.start_time)} – ${escapeHtml(group.end_time)}</span>
      </li>`
  ).join('');

  return `<ul class="avail-player-card__schedule-list">${items}</ul>`;
}

function buildAvailabilityPlayerRioUrl(name, realmSlug) {
  const apiRealm = resolveApiRealmSlug(realmSlug);
  return `https://raider.io/characters/eu/${encodeURIComponent(apiRealm)}/${encodeURIComponent(name)}?season=${SEASON}`;
}

function renderAvailabilityPlayerLinks(name, realmSlug, boardId, { showRio = true } = {}) {
  const rioUrl = showRio ? buildAvailabilityPlayerRioUrl(name, realmSlug) : null;
  const wclUrl = buildWclUrl({ name, realmSlug, boardId, seasonId: SEASON });
  const links = renderPlayerProfileLinks(rioUrl, wclUrl, { iconClass: 'w-6 h-6', inline: true });
  if (!links) return '';
  return `<span class="avail-player-card__links">${links}</span>`;
}

function renderAvailabilityPlayerScoreHtml(name, realmSlug, score, rioTiers) {
  const value = Number(score);
  if (!Number.isFinite(value) || value <= 0) return '';
  const rioUrl = buildAvailabilityPlayerRioUrl(name, realmSlug);
  const color = rioScoreColor(value, rioTiers);
  return `<a href="${escapeHtml(rioUrl)}" target="_blank" rel="noopener" class="avail-player-card__score" style="color:${escapeHtml(color)}" title="Raider.io">${value.toFixed(1)}</a>`;
}

function renderAvailPlayerAvatarHtml(name, realmSlug) {
  const src = playerAvatarPublicPath(name, realmSlug);
  return `<div class="avail-player-avatar-wrap">
      <div class="avail-player-avatar-shimmer" aria-hidden="true"></div>
      <img src="${escapeHtml(src)}" alt="" class="avail-player-avatar-img" loading="lazy" decoding="async">
    </div>`;
}

async function ensureBrowsePlayerAvatarCached(name, realmSlug, profile) {
  if (!profile?.thumbnail_url) return;
  if (getCachedAvatarEntry(name, realmSlug, BROWSE_DATA_DIR)?.filePath) return;
  await cachePlayerAvatarFromProfile(name, realmSlug, profile, BROWSE_DATA_DIR);
}

function sortAvailabilityPlayersByRioScore(players) {
  return [...players].sort((a, b) => {
    const diff = (Number(b.rioScore) || 0) - (Number(a.rioScore) || 0);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' });
  });
}

function positiveRioScore(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function seasonScoreFromProfile(profile) {
  const direct = positiveRioScore(extractSeasonScore(profile));
  if (direct) return direct;
  const seasons = profile?.mythic_plus_scores_by_season || [];
  const current = seasons.find((s) => s.season === SEASON);
  const scores = current?.scores || {};
  return positiveRioScore(scores.all || scores.dps || scores.healer || scores.tank || current?.score);
}

function loadBoardScoreMap(boardId) {
  const map = new Map();
  if (!/^[a-z0-9-]+$/.test(boardId)) return map;
  const file = path.join(__dirname, '..', `leaderboard-${boardId}.json`);
  try {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const row of rows) {
      const name = String(row?.name || '').toLowerCase();
      const realm = String(row?.realmSlug || '').toLowerCase();
      const score = positiveRioScore(row?.score);
      if (name && realm && score) map.set(`${name}|${realm}`, score);
    }
  } catch (err) {
    console.warn('[lfg-board-score]', boardId, err.message);
  }
  return map;
}

/*
 * 2026-10-07 — perf /lfg (connecté) : le rendu attendait un profil Raider.io par joueur (timeout 7 s,
 * cache 10 min) et le téléchargement des avatars. Désormais : cache « stale-while-revalidate » (frais 10 min,
 * servi jusqu'à 24 h pendant le rafraîchissement en arrière-plan), attente max 2,5 s sur un profil jamais vu
 * (repli sur le score du leaderboard), préchauffage périodique des joueurs ayant des créneaux.
 */
const LFG_PROFILE_FRESH_MS = 10 * 60 * 1000;
const LFG_PROFILE_STALE_MS = 24 * 60 * 60 * 1000;
const LFG_PROFILE_WAIT_MS = 2500;
const lfgProfileCache = new Map();
const lfgProfileInflight = new Map();

function lfgProfileKey(name, realmSlug) {
  return `${String(name || '').toLowerCase()}|${String(realmSlug || '').toLowerCase()}`;
}

function refreshLfgProfile(name, realmSlug) {
  const key = lfgProfileKey(name, realmSlug);
  if (lfgProfileInflight.has(key)) return lfgProfileInflight.get(key);
  const p = fetchCharacterProfile(name, realmSlug)
    .then((data) => {
      if (data) lfgProfileCache.set(key, { data, at: Date.now() });
      return data || (lfgProfileCache.get(key)?.data ?? null);
    })
    .catch(() => lfgProfileCache.get(key)?.data ?? null)
    .finally(() => lfgProfileInflight.delete(key));
  lfgProfileInflight.set(key, p);
  return p;
}

async function getLfgProfile(name, realmSlug) {
  const cached = lfgProfileCache.get(lfgProfileKey(name, realmSlug));
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < LFG_PROFILE_FRESH_MS) return cached.data;
  if (cached && age < LFG_PROFILE_STALE_MS) {
    refreshLfgProfile(name, realmSlug);
    return cached.data;
  }
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), LFG_PROFILE_WAIT_MS);
    if (timer.unref) timer.unref();
  });
  try {
    return await Promise.race([refreshLfgProfile(name, realmSlug), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function warmLfgProfiles() {
  try {
    const players = db.getVerifiedPlayersWithAvailability().filter((p) => p.availability.length > 0);
    for (const p of players) {
      refreshLfgProfile(p.name, p.realm_slug).then((profile) => {
        if (profile) ensureBrowsePlayerAvatarCached(p.name, p.realm_slug, profile).catch(() => {});
      });
    }
  } catch (err) {
    console.warn('[lfg-warm]', err.message);
  }
}

async function enrichPlayersForBrowse(players, { withResilience = false } = {}) {
  const boardScores = new Map();
  const scoreFromBoard = (player) => {
    const boardId = String(player.board_id || '');
    if (!boardScores.has(boardId)) boardScores.set(boardId, loadBoardScoreMap(boardId));
    const key = `${String(player.name || '').toLowerCase()}|${String(player.realm_slug || '').toLowerCase()}`;
    return boardScores.get(boardId).get(key) || 0;
  };

  return Promise.all(players.map(async (player) => {
    let profile = null;
    let liveScore = 0;
    try {
      profile = await getLfgProfile(player.name, player.realm_slug);
      liveScore = seasonScoreFromProfile(profile);
    } catch (err) {
      console.warn('[lfg-enrich]', player.name, player.realm_slug, err.message);
    }
    const rioScore = liveScore || scoreFromBoard(player) || positiveRioScore(player.score_at_verify);

    let classId = player.class_id || null;
    let inferredBoardId = player.board_id || null;
    let specId = null;
    let specLabel = '';
    let resilienceLevel = 0;
    let missingResilienceDungeons = [];
    try {
      if (profile) {
        // 2026-10-07 : avatar mis en cache en arrière-plan (ne bloque plus le rendu de /lfg)
        ensureBrowsePlayerAvatarCached(player.name, player.realm_slug, profile).catch(() => {});
        classId = classIdFromProfile(profile) || classId;
        inferredBoardId = player.board_id || boardIdFromProfile(profile) || inferredBoardId;
        specId = resolvePrimarySpecId(profile);
        specLabel = formatPrimarySpecLabel(profile);
        if (withResilience) {
          const bestRuns = profile.mythic_plus_best_runs;
          resilienceLevel = computeResilienceLevel(bestRuns) || 0;
          missingResilienceDungeons = resilienceLevel > 0
            ? computeMissingResilienceDungeons(bestRuns, resilienceLevel + 1)
            : [];
        }
      }
    } catch (err) {
      console.warn('[lfg-enrich-meta]', player.name, player.realm_slug, err.message);
    }

    return {
      ...player,
      board_id: inferredBoardId || player.board_id || null,
      class_id: classId || player.class_id || null,
      spec_id: specId || null,
      spec_filter_role: specId ? resolveSpecFilterRole(specId) : null,
      spec_label: specLabel,
      rioScore,
      ...(withResilience ? { resilienceLevel, missingResilienceDungeons } : {})
    };
  }));
}

function renderAvailabilityBrowseFilters(withSlots, cspNonce) {
  const roleChips = SPEC_FILTER_ROLES.map((role) =>
    `<button type="button" class="avail-role-chip" data-avail-filter-role="${escapeHtml(role.id)}" aria-pressed="false" data-i18n="avail.browse.filterRole.${role.id}">${escapeHtml(role.label)}</button>`
  ).join('');

  const specChips = listSpecsForFilter().map((spec) => {
    const specId = String(spec.specId);
    const label = specFilterLabel(spec.specId);
    const icon = renderSpecIcon(spec.specId, escapeHtml, { sizeClass: 'w-[1.125rem] h-[1.125rem]' });
    return `<button type="button" class="avail-spec-chip" hidden data-avail-filter-spec="${escapeHtml(specId)}" data-spec-filter-role="${escapeHtml(spec.filterRole || '')}" aria-pressed="false" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon}</button>`;
  }).join('');

  const activityChips = LISTING_ACTIVITY_TYPES.map((type) =>
    `<button type="button" class="avail-browse-activity-chip" data-avail-filter-activity="${escapeHtml(type.id)}" aria-pressed="false" data-i18n="${type.labelKey}">${escapeHtml(type.label)}</button>`
  ).join('');

  const playerMaxResi = withSlots.reduce((max, p) => Math.max(max, Number(p.resilienceLevel) || 0), 0);
  const maxResi = Math.max(23, playerMaxResi);
  const resiOptions = ['<option value="" data-i18n="avail.browse.filterResiAll">Any</option>'];
  for (let level = maxResi; level >= 2; level -= 1) {
    resiOptions.push(`<option value="${level}" data-i18n="avail.browse.filterResiMin" data-i18n-vars='{"level":${level}}'>Resi ${level}</option>`);
  }

  const filtersHtml = `
    <section class="avail-browse-filters is-collapsed" id="avail-browse-filters" data-i18n-aria-label="avail.browse.filters" aria-label="Filters">
      <button type="button" class="avail-browse-filters__toggle" data-avail-filters-toggle aria-expanded="false" aria-controls="avail-browse-filters-body">
        <span data-i18n="avail.browse.filters">Filters</span>
        <span class="avail-browse-filters__toggle-icon" aria-hidden="true">▾</span>
      </button>
      <div class="avail-browse-filters__body" id="avail-browse-filters-body">
        <div class="avail-browse-filters__bar">
          <div class="avail-browse-filters__section">
            <div class="avail-browse-filters__row avail-browse-filters__row--roles">
              <div class="avail-browse-filter-roles">${roleChips}</div>
              <button type="button" class="avail-browse-filters__clear" data-avail-filter-clear data-i18n="avail.browse.filterClear">Clear</button>
            </div>
            <div id="avail-spec-chips" class="avail-browse-filters__row avail-browse-filter-specs">${specChips}</div>
          </div>
          <div class="avail-browse-filters__row avail-browse-filters__row--activity">
            <span class="avail-browse-filters__label" data-i18n="avail.browse.filterActivity">Activity</span>
            <div class="avail-browse-filter-chips">${activityChips}</div>
          </div>
          <div class="avail-browse-filters__row avail-browse-filters__row--resi">
            <label class="avail-browse-filters__label" for="avail-filter-resi" data-i18n="avail.browse.filterResi">Resilience level</label>
            <select id="avail-filter-resi" class="avail-resi-select" data-avail-filter-resi>${resiOptions.join('')}</select>
          </div>
        </div>
      </div>
    </section>`;

  const filterScript = inlineScript(cspNonce, `document.addEventListener('DOMContentLoaded', function () {
    var grid = document.getElementById('avail-player-grid');
    var emptyMsg = document.getElementById('avail-filter-empty');
    if (!grid) return;

    var filtersSection = document.getElementById('avail-browse-filters');
    var filtersToggle = document.querySelector('[data-avail-filters-toggle]');
    if (filtersSection && filtersToggle) {
      var filtersStorageKey = 'guez.avail.filtersCollapsed';
      function setFiltersCollapsed(collapsed) {
        filtersSection.classList.toggle('is-collapsed', collapsed);
        filtersToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      }
      try {
        var storedCollapsed = localStorage.getItem(filtersStorageKey);
        if (storedCollapsed !== null) setFiltersCollapsed(storedCollapsed === '1');
      } catch (e) {}
      filtersToggle.addEventListener('click', function () {
        var collapsed = !filtersSection.classList.contains('is-collapsed');
        setFiltersCollapsed(collapsed);
        try { localStorage.setItem(filtersStorageKey, collapsed ? '1' : '0'); } catch (e) {}
      });
    }

    var selectedRole = null;
    var selectedSpecs = new Set();
    var selectedActivities = new Set();
    var specPanel = document.getElementById('avail-spec-chips');

    function clearSpecSelections() {
      selectedSpecs.clear();
      document.querySelectorAll('[data-avail-filter-spec]').forEach(function (chip) {
        chip.classList.remove('is-on');
        chip.setAttribute('aria-pressed', 'false');
      });
    }

    function showSpecsForRole(role) {
      if (!specPanel) return;
      var hasVisible = false;
      document.querySelectorAll('[data-avail-filter-spec]').forEach(function (chip) {
        var match = chip.getAttribute('data-spec-filter-role') === role;
        chip.hidden = !match;
        if (match) hasVisible = true;
      });
      specPanel.classList.toggle('is-visible', Boolean(role && hasVisible));
    }

    function applyFilters() {
      var minResi = Number(document.getElementById('avail-filter-resi')?.value || 0) || 0;
      var cards = grid.querySelectorAll('[data-avail-card]');
      var visible = 0;
      cards.forEach(function (card) {
        var specId = card.getAttribute('data-spec-id') || '';
        var specRole = card.getAttribute('data-spec-filter-role') || '';
        var cardActivities = (card.getAttribute('data-activity-type') || '').split(',').filter(Boolean);
        var resi = Number(card.getAttribute('data-resi') || 0) || 0;
        var specOk = true;
        if (selectedSpecs.size) {
          specOk = selectedSpecs.has(specId);
        } else if (selectedRole) {
          specOk = specRole === selectedRole;
        }
        var activityOk = !selectedActivities.size || cardActivities.some(function (activity) {
          return selectedActivities.has(activity)
            || (selectedActivities.has('boost_seek') && activity === 'boost');
        });
        var resiOk = !minResi || resi >= minResi;
        var show = specOk && activityOk && resiOk;
        card.classList.toggle('hidden', !show);
        if (show) visible += 1;
      });
      if (emptyMsg) emptyMsg.classList.toggle('is-visible', cards.length > 0 && visible === 0);
      equalizeCards();
    }

    function equalizeCards() {
      var cards = Array.prototype.filter.call(grid.querySelectorAll('.avail-player-card'), function (card) {
        return !card.classList.contains('hidden');
      });
      cards.forEach(function (card) { card.style.minHeight = ''; });
      var max = 0;
      cards.forEach(function (card) {
        var h = card.getBoundingClientRect().height;
        if (h > max) max = h;
      });
      if (!max) return;
      var px = Math.ceil(max) + 'px';
      cards.forEach(function (card) { card.style.minHeight = px; });
    }

    document.querySelectorAll('[data-avail-filter-role]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var role = chip.getAttribute('data-avail-filter-role');
        if (selectedRole === role) {
          selectedRole = null;
          chip.classList.remove('is-on');
          chip.setAttribute('aria-pressed', 'false');
          clearSpecSelections();
          showSpecsForRole(null);
        } else {
          document.querySelectorAll('[data-avail-filter-role]').forEach(function (other) {
            other.classList.remove('is-on');
            other.setAttribute('aria-pressed', 'false');
          });
          selectedRole = role;
          chip.classList.add('is-on');
          chip.setAttribute('aria-pressed', 'true');
          clearSpecSelections();
          showSpecsForRole(role);
        }
        applyFilters();
      });
    });

    document.querySelectorAll('[data-avail-filter-spec]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var specId = chip.getAttribute('data-avail-filter-spec');
        if (selectedSpecs.has(specId)) {
          selectedSpecs.delete(specId);
          chip.classList.remove('is-on');
          chip.setAttribute('aria-pressed', 'false');
        } else {
          selectedSpecs.add(specId);
          chip.classList.add('is-on');
          chip.setAttribute('aria-pressed', 'true');
        }
        applyFilters();
      });
    });

    document.querySelectorAll('[data-avail-filter-activity]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var activity = chip.getAttribute('data-avail-filter-activity');
        if (selectedActivities.has(activity)) {
          selectedActivities.delete(activity);
          chip.classList.remove('is-on');
          chip.setAttribute('aria-pressed', 'false');
        } else {
          selectedActivities.add(activity);
          chip.classList.add('is-on');
          chip.setAttribute('aria-pressed', 'true');
        }
        applyFilters();
      });
    });

    var resiSel = document.getElementById('avail-filter-resi');
    if (resiSel) resiSel.addEventListener('change', applyFilters);

    var clearBtn = document.querySelector('[data-avail-filter-clear]');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        selectedRole = null;
        selectedSpecs.clear();
        selectedActivities.clear();
        document.querySelectorAll('[data-avail-filter-role], [data-avail-filter-spec], [data-avail-filter-activity]').forEach(function (chip) {
          chip.classList.remove('is-on');
          chip.setAttribute('aria-pressed', 'false');
        });
        clearSpecSelections();
        showSpecsForRole(null);
        if (resiSel) resiSel.value = '';
        applyFilters();
      });
    }

    equalizeCards();
    window.addEventListener('load', equalizeCards);
    window.addEventListener('resize', function () {
      window.clearTimeout(equalizeCards._timer);
      equalizeCards._timer = window.setTimeout(equalizeCards, 120);
    });
  });`);

  return { filtersHtml, filterScript };
}

function renderLfgPageShell(user, csrf, csrfToken, cspNonce, opts) {
  const {
    panelHtml,
    showMessaging = false,
    extraScripts = ''
  } = opts;

  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>LFG · guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${user ? ACTIVITY_NOTIFICATIONS_CSS : ''}${AVAILABILITY_GRID_CSS}${RESI_FICHE_CSS}
  .lfg-demo-card .avail-player-card__name { cursor: default; }
  </style>
  ${user ? renderActivityNotificationsAssets() : renderPwaRefreshAssets()}
  ${renderFooterScrollAssets()}
  ${showMessaging ? renderPrivateMessageAssets() : ''}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PROFILE_BETA_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'lfg', { csrfInput: csrf })}
    ${renderWclMaintenanceBanner()}
    <h1 class="text-2xl font-bold mb-2" data-i18n="avail.browse.title">Group Search</h1>
    ${panelHtml}
  </div>
  ${showMessaging ? renderPrivateMessageModal() : ''}
  ${renderSiteFooterWrapped(user, SITE_PROFILE_BETA_SHELL)}
  ${LOCAL_DATETIME_SCRIPT}
  ${renderBattlenetCopyScript(cspNonce)}
  ${extraScripts}
</body></html>`;
}

function renderAvailabilityLockedPage(user, csrf, csrfToken, cspNonce) {
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>LFG · guez.io</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">
  <style>body { background: #0a0a0a; }${AUTH_LINK_CSS}${SITE_LOGO_CSS}${SITE_FOOTER_CSS}${ACTIVITY_NOTIFICATIONS_CSS}</style>
  ${renderActivityNotificationsAssets()}
  ${renderFooterScrollAssets()}
  ${renderClientAuthScript(user, csrfToken, cspNonce)}
  <link rel="stylesheet" href="/assets/tailwind.css?v=20261007accent">
</head>
<body class="text-white">
  <div class="${SITE_PROFILE_BETA_SHELL} pt-6 pb-12">
    ${renderSiteHeader(user, 'lfg', { csrfInput: csrf })}
    <h1 class="text-2xl font-bold mb-2" data-i18n="avail.locked.title">Player availability</h1>
    <div class="px-4 py-4 bg-zinc-900 border border-zinc-800 text-sm text-zinc-300">
      <p class="mb-3" data-i18n-html="avail.locked.body1">This page is for <strong class="text-zinc-100">verified players</strong> only.</p>
      <p class="text-zinc-400" data-i18n-html="avail.locked.body2">Link Battle.net and verify a leaderboard character in your <a href="/profile/battlenet" class="text-emerald-400 hover:underline">profile</a>, then you can publish and browse play schedules.</p>
    </div>
  </div>
  ${renderSiteFooterWrapped(user, SITE_PROFILE_BETA_SHELL)}
</body></html>`;
}

function renderLfgCardResiNextHtml(player) {
  const missing = Array.isArray(player?.missingResilienceDungeons) ? player.missingResilienceDungeons : [];
  if (!missing.length) return '';

  const resilienceLevel = Number(player.resilienceLevel) || 0;
  const targetLevel = missing[0]?.targetLevel || (resilienceLevel + 1);
  const iconsHtml = missing.map((dungeon) => {
    const title = `${dungeon.dungeonName} +${dungeon.targetLevel}`;
    return `<div class="avail-dungeon-icon" title="${escapeHtml(title)}">
      <img src="${escapeHtml(dungeon.iconUrl)}" alt="${escapeHtml(dungeon.abbr)}" loading="lazy">
      <span class="avail-dungeon-icon__shade" aria-hidden="true"></span>
      <span class="avail-dungeon-icon__level">${dungeon.targetLevel}</span>
    </div>`;
  }).join('');

  return `<div class="avail-player-card__resi-next" aria-label="Missing resilience dungeons">
    <div class="avail-player-card__resi-next-rule" aria-hidden="true"></div>
    <div class="avail-player-card__resi-next-inner">
      <span class="avail-resi-badge" data-i18n="avail.browse.resiNext.badge" data-i18n-vars='{"level":${targetLevel}}'>TO BE RESI ${targetLevel}</span>
      <div class="avail-resi-next__dungeons">${iconsHtml}</div>
    </div>
  </div>`;
}

function renderAvailabilityBrowsePage(user, csrf, csrfToken, cspNonce, players, opts = {}) {
  // 2026-10-22 : fiche technique par défaut ; 'legacy' = anciens badges. 'fiche' explicite = preview admin (cas limites en plus).
  const ficheStyle = opts.resiStyle !== 'legacy';
  const previewMode = opts.resiStyle === 'fiche';
  const showFilters = Boolean(opts.showFilters);
  const showResilience = opts.showResilience !== false && Boolean(opts.showFilters);
  const showMessaging = Boolean(opts.showMessaging);
  const rioTiers = opts.rioTiers;
  const viewerUserId = user.id;
  const withSlots = players.filter((p) => p.availability.length > 0);
  const displayPlayers = Array.isArray(opts.displayPlayers) ? opts.displayPlayers : withSlots;
  const publicBattletagsByKey = buildPublicBattletagsMap();

  const renderCard = (player) => {
    const isOwnCard = player.user_id === viewerUserId;
    const hasAvailability = (player.availability || []).length > 0;
    const playerUrl = playerPagePath(player.name, player.realm_slug);
    const effectiveBoardId = player.board_id || '';
    const effectiveSpecId = player.spec_id ? String(player.spec_id) : '';
    const effectiveSpecFilterRole = player.spec_filter_role || '';
    const nameColor = verifiedCharClassColor(player);
    const scheduleHtml = renderAvailabilityScheduleHtml(player.availability);
    const typeBadge = ficheStyle ? '' : renderActivityTypeBadge(player.activity_type);
    const specIconHtml = renderAvailCardSpecIcon({
      spec_id: effectiveSpecId,
      board_id: effectiveBoardId,
      class_id: player.class_id
    });
    const dayIds = [...new Set((player.availability || []).map((s) => String(s.day_of_week)))].join(',');
    const resilienceLevel = Number(player.resilienceLevel) || 0;
    const resiBadge = !ficheStyle && showResilience && resilienceLevel > 0
      ? `<span class="avail-resi-badge avail-resi-badge--current" data-i18n="avail.browse.resiCurrent.badge" data-i18n-vars='{"level":${resilienceLevel}}'>I AM RESI ${resilienceLevel}</span>`
      : '';
    const resiNextHtml = ficheStyle
      ? `<div class="avail-player-card__fiche">${renderResiFiche({ resilienceLevel, missing: player.missingResilienceDungeons, activityType: player.activity_type })}</div>`
      : (showResilience ? renderLfgCardResiNextHtml(player) : '');
    const scoreHtml = renderAvailabilityPlayerScoreHtml(player.name, player.realm_slug, player.rioScore, rioTiers);
    const profileLinksHtml = renderAvailabilityPlayerLinks(player.name, player.realm_slug, player.board_id, {
      showRio: !scoreHtml
    });
    const bnetHtml = renderBattlenetCopyButton(
      publicBattletagsByKey[verifiedPlayerKey(player.name, player.realm_slug)]?.battle_tag
    );
    const bnetBlockHtml = bnetHtml ? `<span class="avail-player-card__bnet">${bnetHtml}</span>` : '';
    const activityTypesAttr = parseActivityTypeIds(player.activity_type).join(',');
    const cardAttrs = showFilters && hasAvailability
      ? ` data-avail-card data-spec-id="${escapeHtml(effectiveSpecId)}" data-spec-filter-role="${escapeHtml(effectiveSpecFilterRole)}" data-board-id="${escapeHtml(effectiveBoardId)}" data-days="${escapeHtml(dayIds)}" data-activity-type="${escapeHtml(activityTypesAttr)}" data-resi="${resilienceLevel}"`
      : '';
    const ownEmptyClass = isOwnCard && !hasAvailability ? ' avail-player-card--own-empty' : '';

    const scheduleBlock = scheduleHtml
      ? `<div class="avail-player-card__schedule-wrap">${scheduleHtml}</div>`
      : '';
    const emptyScheduleBlock = isOwnCard && !hasAvailability
      ? `<p class="avail-player-card__empty-schedule" data-i18n="avail.browse.noSchedule">No schedule published yet.</p>`
      : '';
    const noteBlock = player.availability_note
      ? `<div class="avail-player-card__note-wrap"><p class="avail-player-card__note">"${escapeHtml(player.availability_note)}"</p></div>`
      : '';
    const canMessage = showMessaging && !isOwnCard;
    const messageBtn = canMessage
      ? `<button type="button" class="avail-pm-btn" data-pm-open data-pm-user-id="${player.user_id}" data-pm-username="${escapeHtml(player.username)}" data-pm-label="${escapeHtml(player.name)}" data-pm-label-color="${escapeHtml(nameColor)}" aria-label="Message" data-i18n-aria-label="pm.messageBtn" data-i18n-title="pm.messageBtn" title="Message">
          <i class="fa-regular fa-envelope" aria-hidden="true"></i>
        </button>`
      : '';
    const editUrl = availabilityProfileEditUrl(player.verified_character_id);
    const editLink = isOwnCard
      ? `<a href="${escapeHtml(editUrl)}" class="avail-player-card__edit" data-i18n="avail.browse.editCard">Edit schedule</a>`
      : '';
    const dismissBtn = isOwnCard && !hasAvailability
      ? `<button type="button" class="avail-player-card__dismiss" data-avail-dismiss-char="${player.verified_character_id}" aria-label="Hide" data-i18n-aria-label="avail.browse.dismissAria" title="Hide" data-i18n-title="avail.browse.dismiss">×</button>`
      : '';
    const nameRowHtml = `<div class="avail-player-card__name-row">
        <a href="${escapeHtml(playerUrl)}" class="avail-player-card__name" style="color:${escapeHtml(nameColor)}">${escapeHtml(player.name)}</a>${specIconHtml}${editLink}${dismissBtn}
      </div>`;
    const toolsHtml = (scoreHtml || profileLinksHtml || bnetBlockHtml || messageBtn)
      ? `<div class="avail-player-card__tools">${scoreHtml}${profileLinksHtml}${messageBtn}${bnetBlockHtml}</div>`
      : '';
    const asideHtml = toolsHtml
      ? `<div class="avail-player-card__aside">${toolsHtml}</div>`
      : '';
    const badgesRows = [
      resiBadge ? `<div class="avail-player-card__badges-row avail-player-card__badges-row--resi">${resiBadge}</div>` : '',
      typeBadge ? `<div class="avail-player-card__badges-row avail-player-card__badges-row--activity">${typeBadge}</div>` : ''
    ].filter(Boolean).join('');
    const badgesHtml = badgesRows
      ? `<div class="avail-player-card__badges">${badgesRows}</div>`
      : '';
    return `<article class="avail-player-card rounded${ownEmptyClass}"${cardAttrs}>
      <div class="avail-player-card__layout">
        ${renderAvailPlayerAvatarHtml(player.name, player.realm_slug)}
        ${nameRowHtml}
        ${asideHtml}
        <div class="avail-player-card__rule" aria-hidden="true"></div>
        ${scheduleBlock}
        ${emptyScheduleBlock}
        ${badgesHtml}
        ${noteBlock}
        ${resiNextHtml}
      </div>
    </article>`;
  };

  const browseFilters = showFilters && withSlots.length
    ? renderAvailabilityBrowseFilters(withSlots, cspNonce)
    : null;
  const filtersHtml = browseFilters?.filtersHtml || '';
  const filterScript = browseFilters?.filterScript || '';
  const filterEmptyHtml = showFilters && withSlots.length
    ? `<p id="avail-filter-empty" class="avail-browse-empty-filters" data-i18n="avail.browse.filterNone" data-piix="moss" data-piix-at=".72" data-piix-pad="40">No players match these filters.</p><script src="/assets/anim/guez-anim.js?v=20261024a" defer></script>`
    : '';

  const extraPlayers = previewMode && Array.isArray(opts.previewExtraPlayers) ? opts.previewExtraPlayers : [];
  const extraCardsHtml = extraPlayers.length
    ? `${opts.previewExtraTitleHtml || ''}<div class="grid sm:grid-cols-2 gap-5 mb-8 w-full avail-preview-extra-grid">${extraPlayers.map(renderCard).join('')}</div>`
    : '';
  const cardsHtml = displayPlayers.length
    ? `${filtersHtml}${filterEmptyHtml}<div id="avail-player-grid" class="grid sm:grid-cols-2 gap-5 mb-8 w-full">${displayPlayers.map(renderCard).join('')}</div>${filterScript}${extraCardsHtml}`
    : `<p class="text-sm text-zinc-500 mb-8"><span data-i18n="avail.browse.empty">No verified players have published availability yet. Add yours in</span> <a href="/profile#connections" class="text-emerald-400 hover:underline" data-i18n="avail.browse.emptyProfile">Profile</a>.</p>`;

  const browseScripts = inlineScript(cspNonce, `document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.avail-player-avatar-img').forEach(function (img) {
      img.addEventListener('error', function () { img.remove(); });
    });
    document.querySelectorAll('[data-avail-dismiss-char]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var charId = btn.getAttribute('data-avail-dismiss-char');
        if (!charId) return;
        btn.disabled = true;
        try {
          var csrf = (window.__GUEZ_AUTH__ && window.__GUEZ_AUTH__.csrfToken) || '';
          var res = await fetch('/api/lfg/dismiss-character', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Accept': 'application/json',
              'Content-Type': 'application/json',
              'X-CSRF-Token': csrf
            },
            body: JSON.stringify({ _csrf: csrf, verified_character_id: Number(charId) })
          });
          var data = await res.json().catch(function () { return {}; });
          if (!res.ok) throw new Error(data.error || 'Could not hide character.');
          var card = btn.closest('.avail-player-card');
          if (card) card.remove();
        } catch (err) {
          alert(err.message || 'Could not hide character.');
          btn.disabled = false;
        }
      });
    });
  });`);

  const viewerVerified = isUserVerified(viewerUserId);
  const verifyHint = !viewerVerified
    ? `<div class="mb-4 px-3 py-2.5 rounded border border-zinc-800 bg-zinc-900/80 text-sm text-zinc-400">
        <span data-i18n-html="avail.browse.noBnetHint">You can browse schedules and message players. To publish your own availability, <a href="/profile/battlenet" class="text-emerald-400 hover:underline">link Battle.net</a> and verify a character.</span>
      </div>`
    : '';

  const panelHtml = `${previewMode ? (opts.previewPrefixHtml || '') : ''}
    <p class="text-zinc-400 text-sm mb-6" data-i18n="avail.browse.desc">Verified players who published when they can play.</p>
    ${verifyHint}
    ${cardsHtml}`;

  return renderLfgPageShell(user, csrf, csrfToken, cspNonce, {
    panelHtml,
    showMessaging,
    extraScripts: browseScripts
  });
}


function lfgDemoSlots(dayIds, start, end) {
  return dayIds.map((day) => ({ day_of_week: day, start_time: start, end_time: end }));
}

function renderLfgDemoIcon(src, title) {
  return `<span class="inline-flex items-center justify-center shrink-0" title="${escapeHtml(title)}"><img src="${escapeHtml(src)}" class="w-6 h-6" alt=""></span>`;
}

function renderLfgGuestDemoCard(row) {
  const scheduleHtml = renderAvailabilityScheduleHtml(row.slots);
  const typeBadge = LFG_DEMO_RESI_FICHE ? '' : renderActivityTypeBadge(row.activity);
  const specIcon = renderAvailCardSpecIcon({ spec_id: String(row.specId), class_id: row.classId });
  const nameColor = CLASS_COLORS[row.classId] || '#f4f4f5';
  const scoreColor = rioScoreColor(row.score, row.rioTiers);
  const avatar = `https://wow.zamimg.com/images/wow/icons/large/class_${WOW_CLASS_ICON_SLUG[row.classId]}.jpg`;
  const dayIds = [...new Set(row.slots.map((slot) => String(slot.day_of_week)))].join(',');
  const resiBadge = `<span class="avail-resi-badge avail-resi-badge--current" data-i18n="avail.browse.resiCurrent.badge" data-i18n-vars='{"level":${row.resi}}'>I AM RESI ${row.resi}</span>`;
  const noteBlock = row.noteKey
    ? `<div class="avail-player-card__note-wrap"><p class="avail-player-card__note" data-i18n="${escapeHtml(row.noteKey)}">"${escapeHtml(row.noteFallback)}"</p></div>`
    : '';
  const resiNextHtml = LFG_DEMO_RESI_FICHE
    ? `<div class="avail-player-card__fiche">${renderResiFiche({ resilienceLevel: row.resi, missing: row.missing || [], activityType: row.activity, showNext: Boolean(row.missing) })}</div>`
    : row.missing ? renderLfgCardResiNextHtml({
    resilienceLevel: row.resi,
    missingResilienceDungeons: row.missing
  }) : '';
  return `<article class="avail-player-card lfg-demo-card rounded" data-avail-card data-spec-id="${row.specId}" data-spec-filter-role="${escapeHtml(row.role)}" data-days="${escapeHtml(dayIds)}" data-activity-type="${escapeHtml(row.activity)}" data-resi="${row.resi}">
    <div class="avail-player-card__layout">
      <div class="avail-player-avatar-wrap">
        <img src="${escapeHtml(avatar)}" alt="" class="avail-player-avatar-img" loading="lazy" decoding="async">
      </div>
      <div class="avail-player-card__name-row">
        <span class="avail-player-card__name" style="color:${escapeHtml(nameColor)}">${escapeHtml(row.name)}</span>${specIcon}
      </div>
      <div class="avail-player-card__aside">
        <div class="avail-player-card__tools">
          <span class="avail-player-card__score" style="color:${escapeHtml(scoreColor)}">${row.score.toFixed(1)}</span>
          <span class="avail-player-card__links">
            <span class="inline-flex items-center justify-center w-6 h-6 text-xl font-bold leading-none text-zinc-400" title="guez.io">G</span>
            ${renderLfgDemoIcon(RIO_ICON, 'Raider.io')}
            ${renderLfgDemoIcon(WCL_ICON, 'Warcraft Logs')}
          </span>
        </div>
      </div>
      <div class="avail-player-card__rule" aria-hidden="true"></div>
      <div class="avail-player-card__schedule-wrap">${scheduleHtml}</div>
      ${LFG_DEMO_RESI_FICHE ? '' : `<div class="avail-player-card__badges">
        <div class="avail-player-card__badges-row avail-player-card__badges-row--resi">${resiBadge}</div>
        <div class="avail-player-card__badges-row avail-player-card__badges-row--activity">${typeBadge}</div>
      </div>`}
      ${noteBlock}
      ${resiNextHtml}
    </div>
  </article>`;
}

function lfgDemoMissing(dungeons, targetLevel) {
  return dungeons.map((dungeon) => ({
    dungeonName: dungeon.name,
    abbr: dungeon.abbr,
    targetLevel,
    iconUrl: dungeonIconUrl({ dungeon: dungeon.name, short_name: dungeon.abbr })
  }));
}

function renderLfgGuestDemoPage(csrf, csrfToken, cspNonce, rioTiers) {
  const rows = [
    {
      name: 'Aelthas',
      classId: 10,
      specId: 268,
      role: 'tank',
      activity: 'push',
      score: 3412.4,
      resi: 18,
      slots: lfgDemoSlots([1, 2, 3, 4], '20:00', '23:00'),
      noteKey: 'demo.lfg.notePush',
      noteFallback: 'Looking for players for the 0.1% cutoff. Need a healer and one DPS.',
      missing: lfgDemoMissing([
        { name: 'Altar of Fangs', abbr: 'AOF' },
        { name: 'Murder Row', abbr: 'MR' }
      ], 19),
      rioTiers
    },
    {
      name: 'Mirelle',
      classId: 5,
      specId: 257,
      role: 'healer',
      activity: 'boost_seek',
      score: 3188.0,
      resi: 16,
      slots: lfgDemoSlots([1, 2, 3, 4, 5, 6, 7], '19:00', '01:00'),
      noteKey: 'demo.lfg.noteTop1',
      noteFallback: 'Looking for a group aiming at the top 1%.',
      rioTiers
    },
    {
      name: 'Khorvyn',
      classId: 1,
      specId: 71,
      role: 'mdps',
      activity: 'boost_offer',
      score: 3290.6,
      resi: 20,
      slots: lfgDemoSlots([5, 6, 7], '21:00', '00:00'),
      rioTiers
    }
  ];
  const browseFilters = renderAvailabilityBrowseFilters(rows.map((row) => ({ resilienceLevel: row.resi })), cspNonce);
  const cards = rows.map(renderLfgGuestDemoCard).join('');
  const panelHtml = `
    ${renderUserOnlyDemoBanner()}
    <p class="text-zinc-400 text-sm mb-6" data-i18n="avail.browse.desc">Verified players who published when they can play.</p>
    ${browseFilters.filtersHtml || ''}
    <p id="avail-filter-empty" class="avail-browse-empty-filters" data-i18n="avail.browse.filterNone" data-piix="moss" data-piix-at=".72" data-piix-pad="40">No players match these filters.</p><script src="/assets/anim/guez-anim.js?v=20261024a" defer></script>
    <div id="avail-player-grid" class="grid sm:grid-cols-2 gap-5 mb-8 w-full">${cards}</div>
    ${browseFilters.filterScript || ''}`;
  return renderLfgPageShell(null, csrf, csrfToken, cspNonce, {
    panelHtml,
    showMessaging: false
  });
}

function registerAvailabilityRoutes(app, { requireAuth, checkRateLimit }) {
  // 2026-10-07 : préchauffage du cache profils /lfg (au démarrage puis toutes les 9 min)
  const lfgWarmStart = setTimeout(warmLfgProfiles, 15 * 1000);
  if (lfgWarmStart.unref) lfgWarmStart.unref();
  const lfgWarmTimer = setInterval(warmLfgProfiles, 9 * 60 * 1000);
  if (lfgWarmTimer.unref) lfgWarmTimer.unref();
  app.get('/api/availability', requireAuth, (req, res) => {
    const characterId = Number(req.query.characterId);
    if (Number.isFinite(characterId) && characterId > 0) {
      const verified = db.getVerifiedCharacterForUser(characterId, req.user.id);
      if (!verified) return res.status(404).json({ error: 'Character not found.' });
      const rows = db.getAvailabilityByVerifiedCharacterId(characterId);
      const timezone = db.getAvailabilityTimezoneForCharacter(characterId) || DEFAULT_TIMEZONE;
      const prefs = db.getAvailabilityPrefsByVerifiedCharacterId(characterId);
      return res.json({
        verifiedCharacterId: characterId,
        verified: {
          name: verified.name,
          realm_slug: verified.realm_slug,
          board_id: verified.board_id
        },
        ...availabilityPayload(rows, timezone, prefs)
      });
    }

    const targetId = req.query.userId != null ? Number(req.query.userId) : req.user.id;
    if (!Number.isFinite(targetId)) {
      return res.status(400).json({ error: 'Invalid userId.' });
    }

    // Any logged-in user may browse another player's published schedule (messaging works without Battle.net).
    if (targetId !== req.user.id && !isUserVerified(targetId)) {
      return res.status(404).json({ error: 'User is not verified.' });
    }

    const verified = db.getVerifiedCharacterByUserId(targetId);
    const rows = verified
      ? db.getAvailabilityByVerifiedCharacterId(verified.id)
      : [];
    const timezone = verified
      ? (db.getAvailabilityTimezoneForCharacter(verified.id) || DEFAULT_TIMEZONE)
      : DEFAULT_TIMEZONE;
    const prefs = verified
      ? db.getAvailabilityPrefsByVerifiedCharacterId(verified.id)
      : { note: null, activity_type: null };

    res.json({
      userId: targetId,
      verifiedCharacterId: verified?.id || null,
      verified: verified
        ? {
          name: verified.name,
          realm_slug: verified.realm_slug,
          board_id: verified.board_id
        }
        : null,
      ...availabilityPayload(rows, timezone, prefs)
    });
  });

  app.post('/api/availability', requireAuth, (req, res) => {
    try {
      if (!isUserVerified(req.user.id)) {
        if (req.accepts('json') && !req.get('content-type')?.includes('application/x-www-form-urlencoded')) {
          return res.status(403).json({ error: 'Verified character required.' });
        }
        return res.redirect('/profile?error=Verified+character+required+for+availability.');
      }

      assertValidCsrf(req);
      checkRateLimit(req, 'availability-save', 20, 15 * 60 * 1000);

      let slots;
      let timezone = DEFAULT_TIMEZONE;
      let note = null;
      let activityType = null;
      const betaUser = isProfileBetaUser(db.getUserById(req.user.id));

      if (req.is('application/json')) {
        slots = parseAvailabilitySlots(req.body?.slots || []);
        timezone = normalizeTimezone(req.body?.timezone);
        if (betaUser && slots.length > 0) {
          note = parseAvailabilityNote(req.body?.note);
          const rawTypes = req.body?.activityTypes ?? req.body?.activity_types
            ?? req.body?.activityType ?? req.body?.activity_type;
          activityType = parseActivityTypes(rawTypes);
        }
      } else {
        slots = parseAvailabilityFormBody(req.body);
        timezone = normalizeTimezone(req.body?.timezone);
        if (betaUser && slots.length > 0) {
          note = parseAvailabilityNote(req.body?.note);
          activityType = parseActivityTypes(req.body?.activity_type);
        }
      }

      const charId = Number(req.body.verified_character_id);
      if (!Number.isFinite(charId) || charId <= 0) {
        throw new Error('Select a character.');
      }
      const verifiedChar = db.getVerifiedCharacterForUser(charId, req.user.id);
      if (!verifiedChar) throw new Error('Invalid character.');

      const prefs = betaUser && slots.length > 0 ? { note, activityType } : null;
      const previousSlots = db.getAvailabilityByVerifiedCharacterId(charId) || [];
      const hadSlotsBefore = previousSlots.length > 0;
      db.replaceAvailabilityForCharacter(charId, slots, timezone, prefs);

      // LFG bell + push when a schedule is published / re-published.
      if (slots.length > 0) {
        try {
          const { recordLfgListingEvent } = require('../lib/lfg-listing-notification');
          const { notifyUsersOfLfgListing } = require('../lib/push-notifications');
          const event = recordLfgListingEvent(BROWSE_DATA_DIR, {
            userId: req.user.id,
            verifiedCharacterId: charId,
            playerName: verifiedChar.name,
            realmSlug: verifiedChar.realm_slug,
            activityType: prefs?.activityType || db.getAvailabilityPrefsByVerifiedCharacterId(charId)?.activity_type || null,
            hadSlotsBefore,
            hasSlotsNow: true
          });
          if (event) {
            notifyUsersOfLfgListing(db, event, { excludeUserId: req.user.id }).catch((err) => {
              console.warn('[lfg-notify] push failed:', err.message);
            });
          }
        } catch (err) {
          console.warn('[lfg-notify]', err.message);
        }
      }

      if (req.is('application/json') || req.xhr) {
        const rows = db.getAvailabilityByVerifiedCharacterId(charId);
        const savedPrefs = db.getAvailabilityPrefsByVerifiedCharacterId(charId);
        return res.json({
          ok: true,
          cleared: slots.length === 0,
          verifiedCharacterId: charId,
          ...availabilityPayload(rows, timezone, savedPrefs)
        });
      }
      const updated = slots.length === 0 ? 'availability-cleared' : 'availability';
      return res.redirect(availabilityProfileRedirect(req.user.id, charId, updated));
    } catch (e) {
      if (req.is('application/json')) {
        return res.status(400).json({ error: e.message });
      }
      return res.redirect(`/profile?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.get('/availability', (req, res) => {
    const params = new URLSearchParams(req.originalUrl.includes('?') ? req.originalUrl.split('?')[1] : '');
    params.delete('tab');
    const qs = params.toString();
    return res.redirect(301, qs ? `/lfg?${qs}` : '/lfg');
  });

  app.post('/api/availability/clear', requireAuth, (req, res) => {
    try {
      if (!isUserVerified(req.user.id)) {
        if (req.accepts('json') && !req.get('content-type')?.includes('application/x-www-form-urlencoded')) {
          return res.status(403).json({ error: 'Verified character required.' });
        }
        return res.redirect('/profile?error=Verified+character+required+for+availability.');
      }

      assertValidCsrf(req);
      checkRateLimit(req, 'availability-clear', 20, 15 * 60 * 1000);

      const charId = Number(req.body?.verified_character_id ?? req.body?.verifiedCharacterId);
      if (!Number.isFinite(charId) || charId <= 0) {
        throw new Error('Select a character.');
      }
      const verifiedChar = db.getVerifiedCharacterForUser(charId, req.user.id);
      if (!verifiedChar) throw new Error('Invalid character.');

      db.clearAvailabilityForCharacter(charId);

      if (req.is('application/json') || req.xhr) {
        return res.json({ ok: true, cleared: true, verifiedCharacterId: charId });
      }
      if (String(req.body?.returnTo || '') === 'lfg') {
        return res.redirect('/lfg');
      }
      return res.redirect(availabilityProfileRedirect(req.user.id, charId, 'availability-cleared'));
    } catch (e) {
      if (req.is('application/json')) {
        return res.status(400).json({ error: e.message });
      }
      const dest = String(req.body?.returnTo || '') === 'lfg' ? '/lfg' : '/profile';
      return res.redirect(`${dest}?error=${encodeURIComponent(e.message)}`);
    }
  });

  app.post('/api/lfg/dismiss-character', requireAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      const charId = Number(req.body?.verified_character_id ?? req.body?.verifiedCharacterId);
      if (!Number.isInteger(charId) || charId < 1) {
        return res.status(400).json({ error: 'Invalid character.' });
      }
      const verifiedChar = db.getVerifiedCharacterForUser(charId, req.user.id);
      if (!verifiedChar) return res.status(400).json({ error: 'Invalid character.' });
      const slots = db.getAvailabilityByVerifiedCharacterId(charId);
      if (slots.length) {
        return res.status(400).json({ error: 'Character already has a schedule.' });
      }
      db.dismissLfgBrowseCharacter(req.user.id, charId);
      return res.json({ ok: true });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  });

  app.get('/lfg', async (req, res) => {
    const sessionUser = auth.getUserFromSession(readSessionId(req));
    if (!sessionUser) {
      const csrfToken = issueCsrfToken(req, res);
      let rioTiers = null;
      try {
        rioTiers = await fetchRioScoreTiers();
      } catch (err) {
        console.warn('[lfg-demo-tiers]', err.message);
      }
      return res.send(renderLfgGuestDemoPage(csrfField(csrfToken), csrfToken, res.locals.cspNonce, rioTiers));
    }
    const user = db.getUserById(sessionUser.id);
    if (!user) return res.redirect('/login?error=Please+log+in+to+continue');
    const csrfToken = issueCsrfToken(req, res);
    const csrf = csrfField(csrfToken);

    // Browse + message is open to all logged-in users. Publishing a schedule still needs a verified character (profile).

    if (String(req.query.tab || '').trim().toLowerCase() === 'listings') {
      const params = new URLSearchParams(req.query);
      params.delete('tab');
      params.delete('posted');
      const qs = params.toString();
      return res.redirect(301, qs ? `/lfg?${qs}` : '/lfg');
    }

    let players = db.getVerifiedPlayersWithAvailability();
    const hiddenIds = db.getBlockedUserIdsForViewer(user.id);
    players = players.filter((p) => !hiddenIds.has(p.user_id));
    const showFilters = true;
    const showMessaging = true;
    const withSlots = players.filter((p) => p.availability.length > 0);
    const dismissedCharIds = new Set(db.getDismissedLfgBrowseCharacterIds(user.id));
    const viewerOwnWithoutSlots = players.filter((p) =>
      p.user_id === user.id
      && !p.availability.length
      && !dismissedCharIds.has(p.verified_character_id)
    );
    const toEnrich = [...viewerOwnWithoutSlots, ...withSlots];
    const [rioTiers, enrichedPlayers] = await Promise.all([
      fetchRioScoreTiers(),
      enrichPlayersForBrowse(toEnrich, { withResilience: true })
    ]);
    const enrichedByKey = new Map(enrichedPlayers.map((p) => [verifiedPlayerKey(p.name, p.realm_slug), p]));
    const enrichedWithSlots = sortAvailabilityPlayersByRioScore(
      withSlots.map((p) => enrichedByKey.get(verifiedPlayerKey(p.name, p.realm_slug)) || p)
    );
    const enrichedOwnEmpty = viewerOwnWithoutSlots.map(
      (p) => enrichedByKey.get(verifiedPlayerKey(p.name, p.realm_slug)) || p
    );
    const displayPlayers = [...enrichedOwnEmpty, ...enrichedWithSlots];

    res.send(renderAvailabilityBrowsePage(user, csrf, csrfToken, res.locals.cspNonce, players, {
      showFilters,
      showResilience: true,
      showMessaging,
      rioTiers,
      displayPlayers
    }));
  });
}

module.exports = {
  registerAvailabilityRoutes,
  // 2026-10-22 : pour la preview admin RESI / Push (server/admin-previews.js, cas limites)
  renderAvailabilityBrowsePage,
  enrichPlayersForBrowse,
  sortAvailabilityPlayersByRioScore,
  renderAvailabilityProfileSection,
  isUserVerified,
  AVAILABILITY_GRID_CSS
};
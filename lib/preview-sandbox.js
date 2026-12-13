/**
 * guezio-only site preview: browse as guest or as a resettable fictional user
 * with a fake Battle.net roster, to retest onboarding without a real Blizzard account.
 */

const bcrypt = require('bcrypt');
const db = require('../server/db');
const { encryptSecret } = require('./battlenet-token-crypto');
const { isGuezioUser } = require('./site-access');

const PREVIEW_USERNAME = 'onboard-demo';
const PREVIEW_BNET_SUB = 'preview-sandbox-bnet-sub';
const PREVIEW_BATTLE_TAG = 'OnboardDemo#0000';
const PERSONAS = ['guest', 'fresh', 'bnet', 'verified', 'member'];

const PREVIEW_ROSTER = [
  {
    id: 9100001,
    name: 'Previewbrew',
    realmSlug: 'hyjal',
    realmName: 'Hyjal',
    realmSlugCanonical: 'hyjal',
    level: 90,
    playableClass: 'Monk',
    playableClassId: 10,
    playableRace: 'Pandaren',
    faction: 'ALLIANCE'
  },
  {
    id: 9100002,
    name: 'Previewmw',
    realmSlug: 'hyjal',
    realmName: 'Hyjal',
    realmSlugCanonical: 'hyjal',
    level: 90,
    playableClass: 'Monk',
    playableClassId: 10,
    playableRace: 'Pandaren',
    faction: 'ALLIANCE'
  },
  {
    id: 9100003,
    name: 'Previewdh',
    realmSlug: 'hyjal',
    realmName: 'Hyjal',
    realmSlugCanonical: 'hyjal',
    level: 90,
    playableClass: 'Demon Hunter',
    playableClassId: 12,
    playableRace: 'Night Elf',
    faction: 'ALLIANCE'
  }
];

function isPreviewUsername(username) {
  return String(username || '').toLowerCase() === PREVIEW_USERNAME;
}

function isPreviewSandboxUser(user) {
  return Boolean(user && isPreviewUsername(user.username));
}

function isPreviewSandboxUserId(userId) {
  const id = Number(userId);
  if (!Number.isFinite(id)) return false;
  const row = db.getUserById(id);
  return isPreviewSandboxUser(row);
}

function normalizePersona(raw) {
  const p = String(raw || '').toLowerCase().trim();
  return PERSONAS.includes(p) ? p : null;
}

function previewRoster() {
  return PREVIEW_ROSTER.map((c) => ({ ...c }));
}

async function ensurePreviewUser() {
  let user = db.getUserByUsername(PREVIEW_USERNAME);
  if (user) return user;
  const passwordHash = await bcrypt.hash(`preview-${Date.now()}-${Math.random()}`, 10);
  db.createUser(PREVIEW_USERNAME, passwordHash, { bnetSsoPendingSetup: true });
  user = db.getUserByUsername(PREVIEW_USERNAME);
  return user;
}

function wipePreviewUserState(userId) {
  try { db.deleteVerifiedCharacterByUserId(userId); } catch { /* ignore */ }
  try { db.deleteBattlenetLink(userId); } catch { /* ignore */ }
  try {
    db.db.prepare('DELETE FROM user_favorite_players WHERE user_id = ?').run(userId);
  } catch { /* ignore */ }
  try {
    db.db.prepare('DELETE FROM user_tracked_characters WHERE user_id = ?').run(userId);
  } catch { /* ignore */ }
  try {
    db.db.prepare('DELETE FROM user_activity_snapshots WHERE user_id = ?').run(userId);
  } catch { /* ignore */ }
  try {
    db.db.prepare('DELETE FROM user_dismissed_notifications WHERE user_id = ?').run(userId);
  } catch { /* ignore */ }
  try {
    db.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  } catch { /* ignore */ }
  try {
    db.db.prepare('UPDATE users SET email = NULL, bnet_sso_pending_setup = 1, main_verified_character_id = NULL WHERE id = ?').run(userId);
  } catch { /* ignore */ }
}

function attachFakeBattlenet(userId) {
  const far = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.upsertBattlenetLink({
    userId,
    bnetSub: PREVIEW_BNET_SUB,
    battleTag: PREVIEW_BATTLE_TAG,
    region: 'eu',
    accessTokenEnc: encryptSecret('preview-sandbox-access'),
    refreshTokenEnc: encryptSecret('preview-sandbox-refresh'),
    expiresAt: far
  });
}

function verifyFirstRosterChar(userId) {
  const char = PREVIEW_ROSTER[0];
  const verifiedId = db.upsertVerifiedCharacter({
    userId,
    name: char.name,
    realmSlug: char.realmSlug,
    bnetCharacterId: char.id,
    boardId: null,
    scoreAtVerify: null,
    classId: char.playableClassId
  });
  db.setMainVerifiedCharacterId(userId, verifiedId);
}

async function applyPreviewPersona(persona) {
  const p = normalizePersona(persona) || 'fresh';
  const user = await ensurePreviewUser();
  wipePreviewUserState(user.id);
  if (p === 'bnet' || p === 'verified' || p === 'member') {
    attachFakeBattlenet(user.id);
  }
  if (p === 'verified' || p === 'member') {
    verifyFirstRosterChar(user.id);
    db.clearBnetSsoPendingSetup(user.id);
  }
  if (p === 'member') {
    db.db.prepare(`UPDATE users SET email = ?, bnet_sso_pending_setup = 0 WHERE id = ?`)
      .run('onboard-demo@preview.guez.io', user.id);
  }
  if (p === 'fresh' || p === 'bnet' || p === 'verified') {
    db.markBnetSsoPendingSetup(user.id);
  }
  return { persona: p, user: db.getUserById(user.id) };
}

function landingPathForPersona(persona) {
  switch (persona) {
    case 'guest':
      return '/?welcome=1';
    case 'fresh':
      return '/profile?registered=1';
    case 'bnet':
      return '/profile/battlenet?linked=1&onboarding=1';
    case 'verified':
      return '/profile/battlenet?verified=1&onboarding=1';
    case 'member':
      return '/';
    default:
      return '/';
  }
}

function personaNeedsOnboardingCookie(persona) {
  return persona === 'fresh' || persona === 'bnet' || persona === 'verified';
}

function canStartPreview(realUser) {
  return isGuezioUser(realUser);
}

function publicPreviewUser(user, persona) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email || null,
    profile_image: user.profile_image || null,
    previewSandbox: true,
    previewPersona: persona
  };
}

module.exports = {
  PREVIEW_USERNAME,
  PREVIEW_BATTLE_TAG,
  PERSONAS,
  isPreviewUsername,
  isPreviewSandboxUser,
  isPreviewSandboxUserId,
  normalizePersona,
  previewRoster,
  ensurePreviewUser,
  applyPreviewPersona,
  landingPathForPersona,
  personaNeedsOnboardingCookie,
  canStartPreview,
  publicPreviewUser
};

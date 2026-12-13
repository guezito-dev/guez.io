const regionConfig = require('../config/regions');

/** WCL / client URLs use native Cyrillic slugs; Raider.io API expects Latin slugs. */
const CYRILLIC_REALM_API_SLUG = new Map([
  ['ревущийфьорд', 'howling-fjord'],
  ['черныйшрам', 'blackscar'],
  // Soulflayer: Blizzard RU client uses поджигательдуш; WCL/WowProgress URLs use свежевательдуш.
  ['поджигательдуш', 'soulflayer'],
  ['свежевательдуш', 'soulflayer'],
  ['разувий', 'razuvious'],
  ['гордунни', 'gordunni'],
  ['громовойгребень', 'stormscale'],
  ['ясеневыйлес', 'ashenvale'],
  ['борейскаятундра', 'borean-tundra'],
  ['драконийпогост', 'dragonblight'],
  ['песньвечности', 'eversong'],
  ['голдринн', 'goldrinn'],
  ['гром', 'grom']
]);

function normalizeCyrillicRealmKey(realm) {
  return String(realm || '')
    .toLowerCase()
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, '')
    .replace(/-/g, '');
}

function hasCyrillicLetters(value) {
  return /[\u0400-\u04FF]/.test(String(value || ''));
}

function canonicalRealmSlug(realm) {
  return String(realm || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function legacyRealmSlug(realm) {
  return String(realm || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
}

const REGION_REALM_API_SLUG = new Map();
const LEGACY_REALM_API_SLUG = new Map();
for (const config of Object.values(regionConfig)) {
  for (const slug of config.realms || []) {
    REGION_REALM_API_SLUG.set(canonicalRealmSlug(slug), slug);
    LEGACY_REALM_API_SLUG.set(legacyRealmSlug(slug), slug);
  }
}

function resolveApiRealmSlug(realmSlugOrName) {
  const raw = String(realmSlugOrName || '').trim();
  if (!raw) return '';

  const cyrillicKey = normalizeCyrillicRealmKey(raw);
  if (cyrillicKey) {
    const fromCyrillic = CYRILLIC_REALM_API_SLUG.get(cyrillicKey);
    if (fromCyrillic) return fromCyrillic;
  }

  const canonical = canonicalRealmSlug(raw);
  const fromCanonical = REGION_REALM_API_SLUG.get(canonical);
  if (fromCanonical) return fromCanonical;

  const fromLegacy = LEGACY_REALM_API_SLUG.get(legacyRealmSlug(raw));
  if (fromLegacy) return fromLegacy;

  return raw.toLowerCase();
}

function isUnresolvedCyrillicRealm(realmSlugOrName) {
  const raw = String(realmSlugOrName || '').trim();
  if (!hasCyrillicLetters(raw)) return false;
  return hasCyrillicLetters(resolveApiRealmSlug(raw));
}

const RUSSIAN_EU_REALM_SLUGS = [...new Set(CYRILLIC_REALM_API_SLUG.values())];

function realmSlugFromProfileUrl(profileUrl) {
  if (!profileUrl) return '';
  const match = String(profileUrl).match(/\/characters\/[^/]+\/([^/]+)\//);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function resolvePlayerRealmSlug(player) {
  if (!player) return '';
  if (player.realmSlug) return resolveApiRealmSlug(player.realmSlug);
  const fromUrl = realmSlugFromProfileUrl(player.profile_url);
  if (fromUrl) return resolveApiRealmSlug(fromUrl);
  return resolveApiRealmSlug(player.realm);
}

function formatRealmSlugDisplay(realmSlug) {
  const raw = String(realmSlug || '').trim();
  if (!raw) return '';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

module.exports = {
  canonicalRealmSlug,
  CYRILLIC_REALM_API_SLUG,
  normalizeCyrillicRealmKey,
  hasCyrillicLetters,
  isUnresolvedCyrillicRealm,
  RUSSIAN_EU_REALM_SLUGS,
  resolveApiRealmSlug,
  realmSlugFromProfileUrl,
  resolvePlayerRealmSlug,
  formatRealmSlugDisplay
};
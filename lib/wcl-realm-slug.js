const { canonicalRealmSlug, CYRILLIC_REALM_API_SLUG } = require('./realm-slug');

/** Raider.io / guez.io slug (canonical) → Warcraft Logs serverSlug. */
const WCL_REALM_BY_CANONICAL = new Map([
  ['pozzodelleternita', 'pozzo-delleternità'],
  ['chantseternels', 'chants-éternels'],
  ['marcagedezangar', 'marécage-de-zangar'],
  ['confrerieduthorium', 'confrérie-du-thorium'],
  ['conseildesombres', 'conseil-des-ombres'],
  ['cultedelarivenoire', 'culte-de-la-rive-noire'],
  ['lacroisadeecarlate', 'la-croisade-écarlate'],
  ['lesclairvoyants', 'les-clairvoyants'],
  ['lessentinelles', 'les-sentinelles']
]);

for (const [cyrillicKey, apiSlug] of CYRILLIC_REALM_API_SLUG.entries()) {
  WCL_REALM_BY_CANONICAL.set(canonicalRealmSlug(apiSlug), cyrillicKey);
}

function normalizeWclRealmInput(realm) {
  return String(realm || '').toLowerCase().trim().replace(/'/g, '');
}

function resolveWclRealmSlug(realmSlugOrName) {
  const raw = normalizeWclRealmInput(realmSlugOrName);
  if (!raw) return '';

  const mapped = WCL_REALM_BY_CANONICAL.get(canonicalRealmSlug(raw));
  if (mapped) return mapped;

  return raw.replace(/[^a-z0-9\u00c0-\u024f-]/g, '');
}

module.exports = {
  WCL_REALM_BY_CANONICAL,
  resolveWclRealmSlug
};
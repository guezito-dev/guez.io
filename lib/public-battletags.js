const db = require('../server/db');
const { verifiedPlayerKey } = require('./verified-characters');

function buildPublicBattletagsMap() {
  const rows = db.getPublicBattletagRows();
  const byKey = {};
  for (const row of rows) {
    const key = verifiedPlayerKey(row.name, row.realm_slug);
    byKey[key] = {
      battle_tag: row.battle_tag,
      name: row.name,
      realm_slug: row.realm_slug
    };
  }
  return byKey;
}

function getPublicBattletag(name, realmSlug) {
  const entry = buildPublicBattletagsMap()[verifiedPlayerKey(name, realmSlug)];
  return entry?.battle_tag || null;
}

module.exports = {
  buildPublicBattletagsMap,
  getPublicBattletag
};
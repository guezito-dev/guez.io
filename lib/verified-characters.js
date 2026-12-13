const db = require('../server/db');
const { canonicalRealmSlug } = require('./realm-slug');

function verifiedPlayerKey(name, realmSlug) {
  return `${String(name || '').toLowerCase().trim()}-${canonicalRealmSlug(realmSlug)}`;
}

function buildVerifiedPlayersMap() {
  const rows = db.getAllVerifiedCharacters();
  const byKey = {};
  for (const row of rows) {
    const key = verifiedPlayerKey(row.name, row.realm_slug);
    byKey[key] = {
      name: row.name,
      realm_slug: row.realm_slug,
      board_id: row.board_id || null,
      verified_at: row.verified_at || null,
      username: row.username || null
    };
  }
  return byKey;
}

function getVerifiedEntry(name, realmSlug, boardId = null) {
  const entry = buildVerifiedPlayersMap()[verifiedPlayerKey(name, realmSlug)];
  if (!entry) return null;
  if (boardId && entry.board_id && entry.board_id !== boardId) return null;
  return entry;
}

function isPlayerVerified(name, realmSlug, boardId = null) {
  return Boolean(getVerifiedEntry(name, realmSlug, boardId));
}

function findVerifiedCharacterRecord(name, realmSlug) {
  const targetKey = verifiedPlayerKey(name, realmSlug);
  for (const row of db.getAllVerifiedCharacters()) {
    if (verifiedPlayerKey(row.name, row.realm_slug) === targetKey) {
      return row;
    }
  }
  return null;
}

module.exports = {
  verifiedPlayerKey,
  buildVerifiedPlayersMap,
  getVerifiedEntry,
  isPlayerVerified,
  findVerifiedCharacterRecord
};
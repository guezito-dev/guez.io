const https = require('https');
const { canonicalRealmSlug } = require('./realm-slug');

const WOW_PROFILE_URL = 'https://eu.api.blizzard.com/profile/user/wow';
const ROSTER_CACHE_MS = 20 * 60 * 1000;
const rosterCache = new Map();

function getJson(url, accessToken) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 12000
    }, (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { /* ignore */ }
        resolve({ status: res.statusCode || 0, data: parsed, raw: data });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Battle.net profile request timed out'));
    });
  });
}

function flattenCharacters(profile) {
  const out = [];
  for (const account of profile?.wow_accounts || []) {
    for (const char of account?.characters || []) {
      const realmSlug = char?.realm?.slug || '';
      const name = char?.name || '';
      if (!name || !realmSlug) continue;
      out.push({
        id: char.id,
        name,
        realmSlug,
        realmName: char?.realm?.name || realmSlug,
        realmSlugCanonical: canonicalRealmSlug(realmSlug),
        level: char.level || null,
        playableClass: char?.playable_class?.name || null,
        playableClassId: char?.playable_class?.id || null,
        playableRace: char?.playable_race?.name || null,
        faction: char?.faction?.type || null
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
}

async function fetchWowProfile(accessToken) {
  const params = new URLSearchParams({
    namespace: process.env.BNET_WOW_NAMESPACE || 'profile-eu',
    locale: process.env.BNET_WOW_LOCALE || 'fr_FR'
  });
  const res = await getJson(`${WOW_PROFILE_URL}?${params.toString()}`, accessToken);
  if (res.status === 403) {
    const err = new Error('Battle.net third-party access is disabled on your Blizzard account.');
    err.code = 'BNET_THIRD_PARTY_DISABLED';
    throw err;
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error('Unable to load WoW profile from Battle.net');
  }
  return res.data;
}

async function fetchCharacterRoster(accessToken, { bypassCache = false, cacheKey = 'default' } = {}) {
  const cached = rosterCache.get(cacheKey);
  if (!bypassCache && cached && Date.now() - cached.at < ROSTER_CACHE_MS) {
    return cached.roster;
  }
  const profile = await fetchWowProfile(accessToken);
  const roster = flattenCharacters(profile);
  rosterCache.set(cacheKey, { at: Date.now(), roster });
  return roster;
}

function findCharacterInRoster(roster, name, realmSlug) {
  const key = `${String(name || '').toLowerCase()}-${canonicalRealmSlug(realmSlug)}`;
  return (roster || []).find((c) => `${c.name.toLowerCase()}-${c.realmSlugCanonical}` === key) || null;
}

module.exports = {
  ROSTER_CACHE_MS,
  fetchWowProfile,
  fetchCharacterRoster,
  findCharacterInRoster,
  flattenCharacters
};
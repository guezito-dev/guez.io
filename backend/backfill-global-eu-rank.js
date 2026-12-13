#!/usr/bin/env node
/**
 * Backfill mythic_plus_ranks.overall.region as euRank in leaderboard JSON files.
 *
 * Usage (from repo root):
 *   node backend/backfill-global-eu-rank.js
 *   node backend/backfill-global-eu-rank.js --only-missing
 *
 * --only-missing: only fetch players whose euRank is missing, 0, or 9999.
 */
const fs = require('fs');
const path = require('path');
const { withFrWriterLock, syncPublicLeaderboards, createFrRioClient } = require('../lib/rio-fr-streaming');
const { getRioAccessKeys } = require('../lib/load-api-secrets');
const { canonicalRealmSlug, resolveApiRealmSlug } = require('../lib/realm-slug');

const ROOT = path.join(__dirname, '..');
const ONLY_MISSING = process.argv.includes('--only-missing');
const RIO_ACCESS_KEYS = getRioAccessKeys();
let rioKeyIndex = 0;

function nextRioAccessKey() {
  const key = RIO_ACCESS_KEYS[rioKeyIndex % RIO_ACCESS_KEYS.length];
  rioKeyIndex += 1;
  return key;
}

function playerKey(name, realm) {
  return `${String(name || '').toLowerCase().trim()}-${canonicalRealmSlug(realm)}`;
}

function isMissingEuRank(value) {
  const rank = Number(value);
  return !Number.isFinite(rank) || rank <= 0 || rank === 9999;
}

function listLeaderboardFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter(
      (name) =>
        (name.startsWith('full-leaderboard-') || name.startsWith('leaderboard-')) &&
        name.endsWith('.json')
    )
    .map((name) => path.join(dir, name));
}

let backfillRioClient;
async function fetchGlobalEuRank(name, realmSlug) {
  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${encodeURIComponent(realmSlug)}&name=${encodeURIComponent(name)}&fields=mythic_plus_ranks&access_key=${nextRioAccessKey()}`;
  const res = await (backfillRioClient ||= createFrRioClient(ROOT, 'backfill')).request(url, 20000, { 'User-Agent': 'guez.io-leaderboard/1.0 (+https://guez.io)', Accept: 'application/json', 'Accept-Encoding': 'gzip' });
  if (res.status !== 200) return 9999;
  const profile = res.data;
  if (profile?.status === 'nok') return 9999;
  return profile?.mythic_plus_ranks?.overall?.region || 9999;
}

async function main() {
  const files = [
    ...listLeaderboardFiles(ROOT),
    ...listLeaderboardFiles(path.join(ROOT, 'regions/fr'))
  ].filter((file, index, all) => all.indexOf(file) === index);

  const uniquePlayers = new Map();
  const fileData = new Map();

  for (const file of files) {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(rows)) continue;
    fileData.set(file, rows);
    for (const row of rows) {
      if (ONLY_MISSING && !isMissingEuRank(row.euRank)) continue;
      const key = playerKey(row.name, row.realm);
      if (!uniquePlayers.has(key)) {
        uniquePlayers.set(key, {
          name: row.name,
          realmSlug: resolveApiRealmSlug(row.realm || '')
        });
      }
    }
  }

  console.log(
    `Backfilling euRank for ${uniquePlayers.size} unique players across ${files.length} files` +
      (ONLY_MISSING ? ' (only missing/0/9999)' : '') +
      '...'
  );

  if (uniquePlayers.size === 0) {
    console.log('Nothing to backfill.');
    return;
  }

  const rankByKey = new Map();
  let done = 0;
  for (const [key, player] of uniquePlayers) {
    if (!player.realmSlug) {
      rankByKey.set(key, 9999);
      continue;
    }
    const euRank = await fetchGlobalEuRank(player.name, player.realmSlug);
    rankByKey.set(key, euRank);
    done += 1;
    if (done % 25 === 0 || done === uniquePlayers.size) {
      console.log(`   ${done}/${uniquePlayers.size}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 70));
  }

  for (const [file, rows] of fileData) {
    let updated = 0;
    for (const row of rows) {
      const key = playerKey(row.name, row.realm);
      if (!rankByKey.has(key)) continue;
      const euRank = rankByKey.get(key);
      if (row.euRank !== euRank) {
        row.euRank = euRank;
        updated += 1;
      }
    }
    if (updated > 0 || !ONLY_MISSING) {
      fs.writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`);
    }
    console.log(`✅ ${path.relative(ROOT, file)} (${updated} rows updated)`);
  }
}

Promise.resolve().then(() => withFrWriterLock(ROOT, async () => {
  await main();
  syncPublicLeaderboards(ROOT, '/var/www/guez.io', { classificationsOnly: true });
})).catch((err) => {
  console.error(err);
  process.exit(1);
});

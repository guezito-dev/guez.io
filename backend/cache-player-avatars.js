#!/usr/bin/env node
/**
 * Warm the local Raider.io thumbnail cache for all players found in full-leaderboard JSONs.
 * Safe to re-run — skips fresh entries (7-day TTL).
 */
const fs = require('fs');
const path = require('path');
const { resolvePlayerRealmSlug } = require('../lib/realm-slug');
const { fetchJson } = require('../lib/fetch-json');
const {
  cachePlayerAvatarFromProfile,
  getCachedAvatarEntry,
  CACHE_TTL_MS
} = require('../lib/player-avatar-cache');

const { getRioAccessKey } = require('../lib/load-api-secrets');
const API_KEY = getRioAccessKey();
const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const RATE_LIMIT_PER_MIN = 120;
let calls = 0;
let windowStart = Date.now();

async function rateLimit() {
  const now = Date.now();
  if (now - windowStart > 60000) {
    calls = 0;
    windowStart = now;
  }
  if (calls >= RATE_LIMIT_PER_MIN) {
    const wait = 60000 - (now - windowStart) + 50;
    await new Promise((r) => setTimeout(r, wait));
    calls = 0;
    windowStart = Date.now();
  }
  calls += 1;
}

function collectPlayers() {
  const players = new Map();
  const files = fs.readdirSync(ROOT).filter((f) => f.startsWith('full-leaderboard-') && f.endsWith('.json'));
  for (const file of files) {
    const list = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    for (const p of list || []) {
      if (!p?.name) continue;
      const realm = resolvePlayerRealmSlug(p);
      if (!realm) continue;
      const key = `${realm}|${String(p.name).trim().toLowerCase()}`;
      if (!players.has(key)) {
        players.set(key, { name: p.name, realmSlug: realm });
      }
    }
  }
  return [...players.values()];
}

async function fetchThumbnailProfile(name, realmSlug) {
  await rateLimit();
  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${encodeURIComponent(realmSlug)}&name=${encodeURIComponent(name)}&access_key=${API_KEY}`;
  const { status, data } = await fetchJson(url, 10000);
  if (status !== 200 || !data?.name) return null;
  return data;
}

async function main() {
  const players = collectPlayers();
  console.log(`Found ${players.length} unique players in full leaderboards.`);

  let cached = 0;
  let skipped = 0;
  let failed = 0;

  for (const player of players) {
    const existing = getCachedAvatarEntry(player.name, player.realmSlug, DATA_DIR);
    if (existing && !existing.stale && existing.filePath) {
      skipped += 1;
      continue;
    }

    const profile = await fetchThumbnailProfile(player.name, player.realmSlug);
    if (!profile?.thumbnail_url) {
      failed += 1;
      continue;
    }

    const entry = await cachePlayerAvatarFromProfile(player.name, player.realmSlug, profile, DATA_DIR);
    if (entry) {
      cached += 1;
      process.stdout.write('.');
    } else {
      failed += 1;
    }
  }

  console.log(`\nDone. cached=${cached} skipped=${skipped} failed=${failed} ttlDays=${Math.round(CACHE_TTL_MS / 86400000)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
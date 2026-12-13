#!/usr/bin/env node
/**
 * Benchmark ALL SPECS discovery proposals vs current baseline.
 * Usage: node backend/experiment-all-specs-discovery.js [--methods=all|extended,internal]
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { getRioAccessKeys } = require('../lib/load-api-secrets');
const { mergeAllSpecsPlayers, playerKey } = require('../lib/leaderboard-lookup');
const { canonicalRealmSlug, resolveApiRealmSlug } = require('../lib/realm-slug');

const ROOT = path.join(__dirname, '..');
const { SEASON } = require('../config/seasons');
const MIN_SCORE = 3000;
const RIO_ACCESS_KEYS = getRioAccessKeys();
let rioKeyIndex = 0;

const REGIONS = require('../config/regions');
const regionConfig = REGIONS.fr;
const REGION_EXCEPTIONS = new Set(regionConfig.exceptions || []);
const REGION_REALM_API_SLUG = new Map();
for (const slug of regionConfig.realms) {
  REGION_REALM_API_SLUG.set(canonicalRealmSlug(slug), slug);
}
const REGION_REALMS_CANONICAL = new Set(REGION_REALM_API_SLUG.keys());

const RATE_LIMIT_PER_MIN = 850 * RIO_ACCESS_KEYS.length;
let apiCallsThisWindow = 0;
let windowStartTime = Date.now();
const apiStats = { runs: 0, profiles: 0, total: 0 };

function nextRioAccessKey() {
  const key = RIO_ACCESS_KEYS[rioKeyIndex % RIO_ACCESS_KEYS.length];
  rioKeyIndex += 1;
  return key;
}

async function rateLimitedDelayIfNeeded() {
  const now = Date.now();
  if (now - windowStartTime > 60000) {
    apiCallsThisWindow = 0;
    windowStartTime = now;
  }
  if (apiCallsThisWindow >= RATE_LIMIT_PER_MIN) {
    const waitMs = 60000 - (now - windowStartTime) + 50;
    await new Promise((r) => setTimeout(r, waitMs));
    apiCallsThisWindow = 0;
    windowStartTime = Date.now();
  }
  apiCallsThisWindow += 1;
}

function fetchJson(url, kind = 'other') {
  return new Promise(async (resolve) => {
    await rateLimitedDelayIfNeeded();
    apiStats.total += 1;
    if (kind === 'runs') apiStats.runs += 1;
    if (kind === 'profiles') apiStats.profiles += 1;
    https.get(url, (res) => {
      let data = '';
      res.setEncoding('utf8'); // utf8 decoder: multi-byte char split across chunks must not become U+FFFD (2026-10-24)
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { resolve(null); }
      });
    }).on('error', () => resolve(null));
  });
}

function normalizeName(name) {
  return String(name || '').replace(/-\d+$/, '').toLowerCase().trim();
}

function isFrPlayer(name, realmSlug) {
  const slug = canonicalRealmSlug(realmSlug);
  const key = `${normalizeName(name)}-${slug}`;
  return REGION_REALMS_CANONICAL.has(slug) || REGION_EXCEPTIONS.has(key);
}

function getOverallScore(profile) {
  const season = profile?.mythic_plus_scores_by_season?.[0];
  const scores = season?.scores || {};
  return Number(scores.all) || Number(season?.score) || 0;
}

function getEuRank(profile) {
  return profile?.mythic_plus_ranks?.overall?.region || null;
}

const profileCache = new Map();

async function fetchProfile(name, realmSlug) {
  const apiSlug = resolveApiRealmSlug(realmSlug);
  const key = `${normalizeName(name)}-${canonicalRealmSlug(apiSlug)}`;
  if (profileCache.has(key)) return profileCache.get(key);

  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${encodeURIComponent(apiSlug)}&name=${encodeURIComponent(name)}&fields=mythic_plus_scores_by_season:current,mythic_plus_ranks&access_key=${nextRioAccessKey()}`;
  const profile = await fetchJson(url, 'profiles');
  profileCache.set(key, profile || null);
  return profile;
}

function buildBaseline() {
  const merged = mergeAllSpecsPlayers(ROOT);
  const keys = new Set(merged.map((p) => playerKey(p.name, p.realm)));
  return { merged, keys, count: merged.length };
}

function recordIfNew(results, baselineKeys, profile, name, realmSlug, source) {
  if (!profile || profile.status === 'nok') return false;
  const score = getOverallScore(profile);
  if (score < MIN_SCORE) return false;
  if (!isFrPlayer(name, realmSlug)) return false;

  const key = playerKey(name, profile.realm || realmSlug);
  if (baselineKeys.has(key)) return false;
  if (results.seen.has(key)) return false;

  results.seen.add(key);
  results.players.push({
    name: profile.name || name,
    realm: profile.realm || realmSlug,
    score: Math.round(score * 10) / 10,
    euRank: getEuRank(profile),
    spec: profile.active_spec_name,
    class: profile.class,
    source
  });
  return true;
}

async function scanRunsPages(pageStart, pageEnd, label) {
  const results = { label, pages: [pageStart, pageEnd], players: [], seen: new Set() };
  const rosterKeys = new Set();

  for (let page = pageStart; page <= pageEnd; page++) {
    const url = `https://raider.io/api/v1/mythic-plus/runs?region=eu&season=${SEASON}&page=${page}&access_key=${nextRioAccessKey()}`;
    const data = await fetchJson(url, 'runs');
    if (!data?.rankings?.length) {
      console.log(`   [${label}] page ${page}: fin`);
      break;
    }

    for (const ranked of data.rankings) {
      for (const member of ranked.run?.roster || []) {
        const char = member.character;
        if (!char?.name || !char?.realm?.slug) continue;
        const realmSlug = char.realm.slug;
        if (!isFrPlayer(char.name, realmSlug)) continue;
        const rKey = `${normalizeName(char.name)}-${canonicalRealmSlug(realmSlug)}`;
        if (rosterKeys.has(rKey)) continue;
        rosterKeys.add(rKey);

        const profile = await fetchProfile(char.name, realmSlug);
        recordIfNew(results, globalBaselineKeys, profile, char.name, realmSlug, label);
      }
    }

    if (page % 50 === 0) {
      console.log(`   [${label}] page ${page}/${pageEnd} · roster uniq ${rosterKeys.size} · new qual ${results.players.length}`);
    }
    await new Promise((r) => setTimeout(r, 8));
  }

  results.rosterUnique = rosterKeys.size;
  return results;
}

function loadInternalCandidates() {
  const candidates = [];
  const seen = new Set();
  const add = (name, realm, source) => {
    if (!name || !realm) return;
    const key = `${normalizeName(name)}-${canonicalRealmSlug(realm)}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ name, realm, source });
  };

  const seeds = [
    { name: 'Epiroul', realm: 'hyjal' },
    { name: 'Oupsïtv', realm: 'confrérie-du-thorium' },
    { name: 'Héléna', realm: 'ravencrest' },
    { name: 'Razhäg', realm: 'draenor' },
    { name: 'Dkavc', realm: 'hyjal' },
    { name: 'Nirï', realm: 'suramar' }
  ];
  seeds.forEach((s) => add(s.name, s.realm, 'seed'));

  const friends = [
    { name: 'Séquøiâ', realm: 'hyjal' },
    { name: 'Guezio', realm: 'voljin' },
    { name: 'Akyria', realm: 'hyjal' },
    { name: 'Epiroul', realm: 'hyjal' },
    { name: 'Biløute', realm: 'hyjal' },
    { name: 'Epipotato', realm: 'hyjal' }
  ];
  friends.forEach((s) => add(s.name, s.realm, 'recent-keys'));

  try {
    const Database = require('better-sqlite3');
    const sqlite = new Database(path.join(ROOT, 'data/users.db'), { readonly: true });
    for (const row of sqlite.prepare('SELECT name, realm_slug FROM user_tracked_characters').all()) {
      add(row.name, row.realm_slug, 'watchlist');
    }
    for (const row of sqlite.prepare('SELECT name, realm_slug FROM user_favorite_players').all()) {
      add(row.name, row.realm_slug, 'favorite');
    }
    sqlite.close();
    const siteDb = require('../server/db');
    for (const row of siteDb.getAllVerifiedCharacters()) {
      add(row.name, row.realm_slug, 'verified');
    }
  } catch (err) {
    console.warn('   [internal] DB skipped:', err.message);
  }

  const twitchCache = path.join(ROOT, 'data/twitch-profiles-cache.json');
  if (fs.existsSync(twitchCache)) {
    const cache = JSON.parse(fs.readFileSync(twitchCache, 'utf8'));
    for (const key of Object.keys(cache)) {
      const idx = key.lastIndexOf('-');
      if (idx <= 0) continue;
      const name = key.slice(0, idx).replace(/^\w/, (c) => c.toUpperCase());
      const realm = key.slice(idx + 1);
      add(name, realm, 'twitch-cache');
    }
  }

  return candidates;
}

async function scanInternalProfiles(baselineKeys) {
  const candidates = loadInternalCandidates();
  const results = { label: 'internal_profiles', candidates: candidates.length, players: [], seen: new Set() };

  console.log(`   [internal] ${candidates.length} candidats uniques`);
  let done = 0;
  for (const cand of candidates) {
    const profile = await fetchProfile(cand.name, cand.realm);
    recordIfNew(results, baselineKeys, profile, cand.name, cand.realm, cand.source);
    done += 1;
    if (done % 25 === 0) console.log(`   [internal] ${done}/${candidates.length} · new qual ${results.players.length}`);
    await new Promise((r) => setTimeout(r, 5));
  }

  return results;
}

let globalBaselineKeys = new Set();

function summarize(methodResult) {
  return {
    method: methodResult.label,
    pages: methodResult.pages || null,
    rosterUnique: methodResult.rosterUnique || null,
    candidates: methodResult.candidates || null,
    newQualified: methodResult.players.length,
    samples: methodResult.players
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .map((p) => `${p.name}-${p.realm} ${p.score} (${p.spec || p.class})`)
  };
}

async function main() {
  const started = Date.now();
  const methodsArg = process.argv.find((a) => a.startsWith('--methods='));
  const methods = methodsArg ? methodsArg.split('=')[1].split(',') : ['extended', 'internal', 'full_gap'];

  console.log(`🔑 Clés API: ${RIO_ACCESS_KEYS.length} · budget ~${RATE_LIMIT_PER_MIN}/min`);
  const baseline = buildBaseline();
  globalBaselineKeys = baseline.keys;
  console.log(`📊 Baseline ALL SPECS: ${baseline.count} joueurs (score ≥ ${MIN_SCORE})`);

  const allResults = {
    generatedAt: new Date().toISOString(),
    baselineCount: baseline.count,
    minScore: MIN_SCORE,
    apiKeys: RIO_ACCESS_KEYS.length,
    methods: []
  };

  if (methods.includes('extended')) {
    console.log('\n🧪 Proposition A — Pages 801-1000 (extension au-delà du scan actuel 1-800)');
    const r = await scanRunsPages(801, 1000, 'pages_801_1000');
    allResults.methods.push({ ...summarize(r), players: r.players });
  }

  if (methods.includes('full_gap')) {
    console.log('\n🧪 Proposition A2 — Pages 501-1000 (gap si main pass s\'arrête tôt)');
    const r = await scanRunsPages(501, 1000, 'pages_501_1000');
    allResults.methods.push({ ...summarize(r), players: r.players });
  }

  if (methods.includes('internal')) {
    console.log('\n🧪 Proposition B — Pass profils internes (seeds, watchlist, favoris, verified, twitch)');
    const r = await scanInternalProfiles(baseline.keys);
    allResults.methods.push({ ...summarize(r), players: r.players });
  }

  const union = new Map();
  for (const method of allResults.methods) {
    for (const p of method.players || []) {
      const key = playerKey(p.name, p.realm);
      if (!union.has(key)) union.set(key, p);
    }
  }

  allResults.apiStats = apiStats;
  allResults.durationSec = Math.round((Date.now() - started) / 1000);
  allResults.totalNewUnique = union.size;
  allResults.projectedTotal = baseline.count + union.size;
  allResults.unionSamples = [...union.values()].sort((a, b) => b.score - a.score).slice(0, 25);

  const outPath = path.join(ROOT, 'backend/state/all-specs-discovery-experiment.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(allResults, null, 2));

  console.log('\n═══════════════════════════════════════');
  console.log(`✅ Terminé en ${allResults.durationSec}s · API calls: ${apiStats.total} (runs ${apiStats.runs}, profiles ${apiStats.profiles})`);
  for (const m of allResults.methods) {
    console.log(`   ${m.method}: +${m.newQualified} nouveaux qualifiés`);
  }
  console.log(`   TOTAL nouveaux uniques: ${allResults.totalNewUnique}`);
  console.log(`   Projection ALL SPECS: ${baseline.count} → ${allResults.projectedTotal}`);
  console.log(`   Rapport: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
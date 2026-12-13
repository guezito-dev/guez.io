const fs = require('fs');
const path = require('path');
const { fetchJson } = require('../lib/fetch-json');
const { getRioAccessKeys } = require('../lib/load-api-secrets');
const { fetchSeasonCutoffs, getTop01CutoffScore, getTop1CutoffScore } = require('../lib/rio-score');
const { resolveMainSpec } = require('../lib/spec-meta');

const { SEASON } = require('../config/seasons');
const REGION = 'eu';
const RIO_ACCESS_KEYS = getRioAccessKeys();
let rioKeyIndex = 0;

function nextRioAccessKey() {
  const key = RIO_ACCESS_KEYS[rioKeyIndex % RIO_ACCESS_KEYS.length];
  rioKeyIndex += 1;
  return key;
}

function parseCliFlag(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx === -1 || !process.argv[idx + 1]) return fallback;
  const raw = process.argv[idx + 1];
  const num = Number(raw);
  return Number.isFinite(num) ? num : raw;
}

const MAX_PAGES = parseCliFlag('--max-pages', 400);
const OUTPUT = parseCliFlag('--output', path.join(__dirname, '../data/title-spec-distribution.json'));

const RATE_LIMIT_PER_KEY = 850;
const RATE_LIMIT_PER_MIN = RATE_LIMIT_PER_KEY * RIO_ACCESS_KEYS.length;
let apiCallsThisWindow = 0;
let windowStartTime = Date.now();

async function rateLimit() {
  apiCallsThisWindow += 1;
  const elapsed = Date.now() - windowStartTime;
  if (elapsed >= 60000) {
    apiCallsThisWindow = 1;
    windowStartTime = Date.now();
    return;
  }
  if (apiCallsThisWindow >= RATE_LIMIT_PER_MIN) {
    const waitMs = 60000 - elapsed + 50;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    apiCallsThisWindow = 1;
    windowStartTime = Date.now();
  }
}

function normalizeName(name) {
  return String(name || '').toLowerCase();
}

function playerKey(name, realmSlug) {
  return `${normalizeName(name)}-${String(realmSlug || '').toLowerCase()}`;
}

function emptyBucket() {
  return { count: 0, specs: {}, roles: {}, classes: {} };
}

function bumpBucket(bucket, spec) {
  bucket.count += 1;
  const specKey = String(spec.specId || spec.specName);
  bucket.specs[specKey] = bucket.specs[specKey] || {
    specId: spec.specId,
    specName: spec.specName,
    classId: spec.classId,
    className: spec.className,
    role: spec.role,
    icon: spec.icon,
    color: spec.color,
    count: 0
  };
  bucket.specs[specKey].count += 1;

  const role = spec.role || 'dps';
  bucket.roles[role] = (bucket.roles[role] || 0) + 1;
  const className = spec.className || 'Unknown';
  bucket.classes[className] = (bucket.classes[className] || 0) + 1;
}

function finalizeBucket(bucket) {
  const specs = Object.values(bucket.specs)
    .sort((a, b) => b.count - a.count || a.specName.localeCompare(b.specName))
    .map((entry) => ({
      ...entry,
      percent: bucket.count ? Math.round((entry.count / bucket.count) * 1000) / 10 : 0
    }));

  const roles = Object.entries(bucket.roles)
    .map(([role, count]) => ({
      role,
      count,
      percent: bucket.count ? Math.round((count / bucket.count) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.count - a.count);

  const classes = Object.entries(bucket.classes)
    .map(([className, count]) => ({
      className,
      count,
      percent: bucket.count ? Math.round((count / bucket.count) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.count - a.count);

  return {
    count: bucket.count,
    specs,
    roles,
    classes
  };
}

async function fetchRunsPage(page) {
  await rateLimit();
  const url = `https://raider.io/api/v1/mythic-plus/runs?region=${REGION}&season=${SEASON}&page=${page}&access_key=${nextRioAccessKey()}`;
  const { status, data } = await fetchJson(url);
  if (status !== 200) return [];
  return data?.rankings || [];
}

async function fetchProfile(name, realmSlug) {
  await rateLimit();
  const url = `https://raider.io/api/v1/characters/profile?region=${REGION}&realm=${encodeURIComponent(realmSlug)}&name=${encodeURIComponent(name)}&fields=mythic_plus_scores_by_season:current,mythic_plus_ranks&access_key=${nextRioAccessKey()}`;
  const { status, data } = await fetchJson(url);
  if (status !== 200) return null;
  return data;
}

async function main() {
  console.log(`[title-spec] EU title spec distribution — season ${SEASON}`);
  console.log(`[title-spec] Scanning up to ${MAX_PAGES} run pages, output → ${OUTPUT}`);

  const cutoffs = await fetchSeasonCutoffs(REGION, SEASON);
  const top01Score = getTop01CutoffScore(cutoffs);
  const top1Score = getTop1CutoffScore(cutoffs);
  const top01Population = cutoffs?.p999?.all?.quantilePopulationCount || null;
  const top1Population = cutoffs?.p990?.all?.quantilePopulationCount || null;

  if (!top01Score || !top1Score) {
    throw new Error('Missing EU season cutoffs');
  }

  console.log(`[title-spec] Cutoffs — Top 0.1%: ${top01Score} (~${top01Population}), Top 1%: ${top1Score} (~${top1Population})`);

  const discovered = new Map();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const rankings = await fetchRunsPage(page);
    if (!rankings.length) {
      console.log(`[title-spec] Page ${page}: end of run data`);
      break;
    }

    for (const ranked of rankings) {
      const roster = ranked.run?.roster || [];
      for (const member of roster) {
        const char = member.character;
        if (!char?.name || !char?.realm?.slug) continue;
        const key = playerKey(char.name, char.realm.slug);
        if (discovered.has(key)) continue;
        discovered.set(key, {
          name: char.name,
          realmSlug: char.realm.slug.toLowerCase(),
          realmName: char.realm.name || char.realm.slug
        });
      }
    }

    if (page % 50 === 0) {
      console.log(`[title-spec] Page ${page}: ${discovered.size} unique players discovered`);
    }
  }

  console.log(`[title-spec] Fetching ${discovered.size} profiles…`);

  const top01 = emptyBucket();
  const top1 = emptyBucket();
  let processed = 0;
  let aboveTop1 = 0;

  for (const entry of discovered.values()) {
    const profile = await fetchProfile(entry.name, entry.realmSlug);
    processed += 1;
    if (!profile) continue;

    const score = Number(profile?.mythic_plus_scores_by_season?.[0]?.scores?.all) || 0;
    if (score < top1Score) continue;

    aboveTop1 += 1;
    const spec = resolveMainSpec(profile);
    bumpBucket(top1, spec);
    if (score >= top01Score) {
      bumpBucket(top01, spec);
    }

    if (processed % 250 === 0) {
      console.log(`[title-spec] Profiles ${processed}/${discovered.size} — top1=${top1.count}, top01=${top01.count}`);
    }
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    season: SEASON,
    region: 'EU',
    source: 'raider.io runs discovery + character profiles (highest-scoring spec)',
    discovery: {
      runPagesScanned: MAX_PAGES,
      uniquePlayersDiscovered: discovered.size,
      profilesFetched: processed,
      playersAboveTop1Cutoff: aboveTop1
    },
    cutoffs: {
      top01: {
        label: 'Top 0.1% EU',
        score: top01Score,
        expectedPopulation: top01Population
      },
      top1: {
        label: 'Top 1% EU',
        score: top1Score,
        expectedPopulation: top1Population
      },
      updatedAt: cutoffs?.updatedAt || null
    },
    top01: finalizeBucket(top01),
    top1: finalizeBucket(top1)
  };

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`[title-spec] Done — top 0.1%: ${payload.top01.count} specs, top 1%: ${payload.top1.count} specs`);
  console.log(`[title-spec] Wrote ${OUTPUT}`);
}

main().catch((err) => {
  console.error('[title-spec] Failed:', err);
  process.exit(1);
});
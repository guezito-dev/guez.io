const fs = require('fs');
const path = require('path');
const {
  OUTPUT_LIMIT,
  formatRealmDisplay,
  collectRunsForFriends,
  buildUserRecentKeysPayload,
  writeUserRecentKeysFile,
  refreshUserRecentKeys
} = require('../lib/recent-keys');

const TRACKED_FRIENDS = [
  { name: 'Séquøiâ', realm: 'hyjal' },
  { name: 'Guezio', realm: 'voljin' },
  { name: 'Akyria', realm: 'hyjal' },
  { name: 'Epiroul', realm: 'hyjal' },
  { name: 'Biløute', realm: 'hyjal' },
  { name: 'Epipotato', realm: 'hyjal' }
];

// Usernames refreshed on every 5-minute tick. Everyone else only on :00/:15/:30/:45.
const FAST_WATCHLIST_USERNAMES = ['guezio'];

const DB_PATH = path.join(__dirname, '../data/users.db');
const DATA_DIR = path.join(__dirname, '../data');
const { SEASON } = require('../config/seasons');

function parseArgs(argv) {
  const opts = {
    /** auto | full | fast */
    mode: 'auto',
    skipPublic: false,
    onlyPublic: false,
    /** explicit username allowlist (lowercase); null = use mode */
    users: null
  };

  for (const arg of argv) {
    if (arg === '--all' || arg === '--full' || arg === '--all-users') {
      opts.mode = 'full';
    } else if (arg === '--fast' || arg === '--fast-only') {
      opts.mode = 'fast';
    } else if (arg === '--auto') {
      opts.mode = 'auto';
    } else if (arg === '--skip-public') {
      opts.skipPublic = true;
    } else if (arg === '--only-public') {
      opts.onlyPublic = true;
    } else if (arg.startsWith('--users=')) {
      const list = arg
        .slice('--users='.length)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      opts.users = list.length ? list : null;
      opts.mode = 'users';
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    }
  }

  return opts;
}

/** Paris clock minute (0–59). */
function parisMinute(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    minute: 'numeric',
    hourCycle: 'h23'
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === 'minute')?.value || 0);
}

/**
 * Full user pass on :00 / :15 / :30 / :45 (Paris).
 * Between those ticks, only FAST_WATCHLIST_USERNAMES.
 */
function isFullUserTick(date = new Date()) {
  return parisMinute(date) % 15 === 0;
}

function printHelp() {
  console.log(`Usage: node update-recent-keys.js [options]

  (default / --auto)  Public /cles every run.
                      User guezio every run (5 min cron).
                      Other users only on :00/:15/:30/:45 Paris (15 min).
  --full / --all      All watchlist users
  --fast / --fast-only
                      Only FAST users (${FAST_WATCHLIST_USERNAMES.join(', ')})
  --users=a,b         Only these usernames
  --skip-public       Do not update recent-keys.json
  --only-public       Only update recent-keys.json
`);
}

async function updatePublicRecentKeys() {
  console.log('📋 Mise à jour recent-keys.json (public /cles)...');
  const allRuns = await collectRunsForFriends(TRACKED_FRIENDS);
  const limited = allRuns.slice(0, OUTPUT_LIMIT);

  const payload = {
    generatedAt: new Date().toISOString(),
    lastUpdated: new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }),
    season: SEASON,
    tracked: TRACKED_FRIENDS.length,
    trackedFriends: TRACKED_FRIENDS.map((f) => ({
      name: f.name,
      realm: formatRealmDisplay(f.realm)
    })),
    count: limited.length,
    runs: limited
  };

  const outFile = path.join(__dirname, '../recent-keys.json');
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2));
  console.log(`✅ recent-keys.json : ${limited.length} runs`);
}

/**
 * @param {{ mode: string, users: string[]|null }} opts
 */
async function updateUserRecentKeys(opts) {
  if (!fs.existsSync(DB_PATH)) {
    console.log('  ⚠️  DB absente, skip clés perso');
    return;
  }

  let Database;
  try {
    Database = require('better-sqlite3');
  } catch {
    console.log('  ⚠️  better-sqlite3 indisponible, skip clés perso');
    return;
  }

  const db = new Database(DB_PATH, { readonly: true });
  let users = db.prepare('SELECT id, username FROM users ORDER BY id').all();

  let filterLabel = 'all';
  if (opts.mode === 'users' && opts.users?.length) {
    const allow = new Set(opts.users);
    users = users.filter((u) => allow.has(String(u.username || '').toLowerCase()));
    filterLabel = `users=${[...allow].join(',')}`;
  } else if (opts.mode === 'fast') {
    const allow = new Set(FAST_WATCHLIST_USERNAMES.map((n) => n.toLowerCase()));
    users = users.filter((u) => allow.has(String(u.username || '').toLowerCase()));
    filterLabel = `fast (${FAST_WATCHLIST_USERNAMES.join(', ')})`;
  } else if (opts.mode === 'auto') {
    if (!isFullUserTick()) {
      const allow = new Set(FAST_WATCHLIST_USERNAMES.map((n) => n.toLowerCase()));
      users = users.filter((u) => allow.has(String(u.username || '').toLowerCase()));
      filterLabel = `auto-fast (${FAST_WATCHLIST_USERNAMES.join(', ')})`;
    } else {
      filterLabel = 'auto-full (all users, 15 min tick)';
    }
  } else {
    filterLabel = 'full (all users)';
  }

  console.log(`👤 Mise à jour clés perso (${users.length} utilisateur(s), mode=${filterLabel})...`);

  for (const user of users) {
    const chars = db.prepare(`
      SELECT name, realm_slug FROM user_tracked_characters
      WHERE user_id = ?
      GROUP BY lower(name), realm_slug
      ORDER BY MAX(created_at) DESC
    `).all(user.id);

    const payload = await refreshUserRecentKeys(DATA_DIR, user.id, user.username, chars);
    console.log(`  ✅ ${user.username}: ${payload.count} run(s) → user_${user.id}_recent_keys.json`);
  }

  if (!users.length) {
    console.log('  (aucun utilisateur à rafraîchir pour ce tick)');
  }

  db.close();
}

const { runWithWclUsageSource } = require('../lib/wcl-api-usage');

async function updateRecentKeys(opts) {
  if (opts.help) {
    printHelp();
    return;
  }

  const now = new Date();
  console.log(`[${now.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}] 🔄 Mise à jour des clés récentes...`);

  if (!opts.onlyPublic && !opts.skipPublic) {
    await updatePublicRecentKeys();
  } else if (opts.onlyPublic) {
    await updatePublicRecentKeys();
    return;
  } else if (opts.skipPublic) {
    console.log('📋 Skip public recent-keys.json (--skip-public)');
  }

  if (!opts.onlyPublic) {
    await updateUserRecentKeys(opts);
  }
}

const opts = parseArgs(process.argv.slice(2));

runWithWclUsageSource('cron:recent-keys', () => updateRecentKeys(opts)).catch((err) => {
  console.error('Erreur update-recent-keys:', err);
  process.exit(1);
});

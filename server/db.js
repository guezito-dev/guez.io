const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const {
  statsExcludedUserSql,
  statsExcludedUserParams
} = require('../lib/stats-excluded-users');

const dbPath = path.join(__dirname, '../data/users.db');
const dataDir = path.join(__dirname, '../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(dbPath);
const { normalizeUsernameKey } = require('../lib/username-policy');

db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_tracked_characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    realm_slug TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, name, realm_slug)
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    remember INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_favorite_players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    realm_slug TEXT NOT NULL,
    board_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, name, realm_slug, board_id)
  );

  CREATE TABLE IF NOT EXISTS user_activity_snapshots (
    user_id INTEGER PRIMARY KEY,
    snapshot_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_page_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    path TEXT NOT NULL,
    page_label TEXT NOT NULL,
    visited_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_user_page_visits_user_time
    ON user_page_visits(user_id, visited_at DESC);

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    endpoint TEXT NOT NULL,
    subscription_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, endpoint)
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS battlenet_links (
    user_id INTEGER PRIMARY KEY,
    bnet_sub TEXT NOT NULL UNIQUE,
    battle_tag TEXT,
    region TEXT NOT NULL DEFAULT 'eu',
    access_token_enc TEXT NOT NULL,
    refresh_token_enc TEXT,
    expires_at TEXT,
    linked_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_sync_at TEXT,
    share_on_leaderboard INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS battlenet_leaderboard_chars (
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    realm_slug TEXT NOT NULL,
    PRIMARY KEY (user_id, name, realm_slug),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS battlenet_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    username TEXT,
    event_type TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_battlenet_events_time
    ON battlenet_events(created_at DESC);

  CREATE TABLE IF NOT EXISTS verified_characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    realm_slug TEXT NOT NULL,
    bnet_character_id INTEGER,
    board_id TEXT,
    score_at_verify REAL,
    verified_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(name, realm_slug),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS player_availability (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, day_of_week)
  );

  CREATE TABLE IF NOT EXISTS user_availability_prefs (
    user_id INTEGER PRIMARY KEY,
    note TEXT,
    activity_type TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_totp (
    user_id INTEGER PRIMARY KEY,
    secret_encrypted TEXT NOT NULL,
    enabled_at TEXT,
    backup_codes_json TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_passkeys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    credential_id TEXT NOT NULL UNIQUE,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    device_name TEXT,
    transports TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS auth_challenges (
    id TEXT PRIMARY KEY,
    user_id INTEGER,
    type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_auth_challenges_expires ON auth_challenges(expires_at);

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
  CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);

  CREATE TABLE IF NOT EXISTS private_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL,
    recipient_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    read_at TEXT,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (sender_id != recipient_id)
  );

  CREATE INDEX IF NOT EXISTS idx_private_messages_recipient_unread
    ON private_messages(recipient_id, read_at);
  CREATE INDEX IF NOT EXISTS idx_private_messages_thread
    ON private_messages(sender_id, recipient_id, created_at);

  CREATE TABLE IF NOT EXISTS user_blocks (
    blocker_id INTEGER NOT NULL,
    blocked_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (blocker_id, blocked_id),
    FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (blocker_id != blocked_id)
  );

  CREATE TABLE IF NOT EXISTS lfg_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    filters_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_lfg_listings_created
    ON lfg_listings(created_at DESC);

  CREATE TABLE IF NOT EXISTS lfg_browse_dismissed (
    user_id INTEGER NOT NULL,
    verified_character_id INTEGER NOT NULL,
    dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, verified_character_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (verified_character_id) REFERENCES verified_characters(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_dismissed_notifications (
    user_id INTEGER NOT NULL,
    notification_id TEXT NOT NULL,
    dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, notification_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS private_message_conversation_prefs (
    user_id INTEGER NOT NULL,
    other_user_id INTEGER NOT NULL,
    cleared_before_id INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, other_user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (other_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (user_id != other_user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_pm_conv_prefs_user_archived
    ON private_message_conversation_prefs(user_id, is_archived);

  CREATE TABLE IF NOT EXISTS private_message_hidden (
    user_id INTEGER NOT NULL,
    message_id INTEGER NOT NULL,
    hidden_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, message_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (message_id) REFERENCES private_messages(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_pm_hidden_user
    ON private_message_hidden(user_id, message_id);
`);

function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(ddl);
}

ensureColumn('contact_messages', 'owner_sent', 'ALTER TABLE contact_messages ADD COLUMN owner_sent INTEGER');
ensureColumn('contact_messages', 'ack_sent', 'ALTER TABLE contact_messages ADD COLUMN ack_sent INTEGER');
ensureColumn('contact_messages', 'mail_error', 'ALTER TABLE contact_messages ADD COLUMN mail_error TEXT');
ensureColumn('contact_messages', 'mailed_at', 'ALTER TABLE contact_messages ADD COLUMN mailed_at TEXT');
// 2026-10-27 contact-quarantine: status NULL/'ok' = normal, 'suspect' = held (no mail), 'releasing' = release mail in flight,
// 'released' = mailed from /admin. spam_reasons = reasons stored at submit time (' · ' separated).
ensureColumn('contact_messages', 'status', 'ALTER TABLE contact_messages ADD COLUMN status TEXT');
ensureColumn('contact_messages', 'spam_score', 'ALTER TABLE contact_messages ADD COLUMN spam_score INTEGER');
ensureColumn('contact_messages', 'ip_hash', 'ALTER TABLE contact_messages ADD COLUMN ip_hash TEXT');
ensureColumn('contact_messages', 'spam_reasons', 'ALTER TABLE contact_messages ADD COLUMN spam_reasons TEXT');
// 2026-10-27 contact-push: admin push instead of the owner mail (CONTACT_NOTIFY=push, default). NULL = no push (mail era,
// suspect, or released from /admin); 'pending' | 'sent' | 'failed' | 'off' (admin pref) | 'none' (no device / VAPID).
ensureColumn('contact_messages', 'push_status', 'ALTER TABLE contact_messages ADD COLUMN push_status TEXT');
// contact-push R1: a single row, time (ms) of the last « plafond 24 h » summary push. Never deleted (6 h throttle).
db.exec('CREATE TABLE IF NOT EXISTS contact_cap_push (id INTEGER PRIMARY KEY CHECK (id = 1), last_at INTEGER NOT NULL)');
// 2026-10-27 contact-protect: persisted /contact rate counters (IP kept as an HMAC, never in clear; rows older than 24 h pruned)
db.exec(`
  CREATE TABLE IF NOT EXISTS contact_rate_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    mailed INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS idx_contact_rate_ip ON contact_rate_events(ip_hash, created_at);
  CREATE INDEX IF NOT EXISTS idx_contact_rate_created ON contact_rate_events(created_at);
`);
// mailed = 1 when the attempt may send the owner mail (counts toward the global mail cap), 0 = stored without mail
ensureColumn('contact_rate_events', 'mailed', 'ALTER TABLE contact_rate_events ADD COLUMN mailed INTEGER NOT NULL DEFAULT 1');

ensureColumn('users', 'email', 'ALTER TABLE users ADD COLUMN email TEXT');
ensureColumn('users', 'profile_image', 'ALTER TABLE users ADD COLUMN profile_image TEXT');
ensureColumn('users', 'pm_archive_code_hash', 'ALTER TABLE users ADD COLUMN pm_archive_code_hash TEXT');
ensureColumn('private_messages', 'media_filename', 'ALTER TABLE private_messages ADD COLUMN media_filename TEXT');
ensureColumn('private_messages', 'media_mime', 'ALTER TABLE private_messages ADD COLUMN media_mime TEXT');
ensureColumn('private_messages', 'media_kind', 'ALTER TABLE private_messages ADD COLUMN media_kind TEXT');
ensureColumn('private_messages', 'media_size', 'ALTER TABLE private_messages ADD COLUMN media_size INTEGER');
ensureColumn('private_messages', 'media_ephemeral', 'ALTER TABLE private_messages ADD COLUMN media_ephemeral INTEGER NOT NULL DEFAULT 0');

db.exec(`
  CREATE TABLE IF NOT EXISTS private_message_media_views (
    message_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    first_viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (message_id, user_id),
    FOREIGN KEY (message_id) REFERENCES private_messages(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_pm_media_views_user
    ON private_message_media_views(user_id, message_id);
`);
ensureColumn('users', 'username_changed_at', 'ALTER TABLE users ADD COLUMN username_changed_at TEXT');
ensureColumn('users', 'social_x', 'ALTER TABLE users ADD COLUMN social_x TEXT');
ensureColumn('users', 'social_discord', 'ALTER TABLE users ADD COLUMN social_discord TEXT');
ensureColumn('users', 'social_twitch', 'ALTER TABLE users ADD COLUMN social_twitch TEXT');
ensureColumn('users', 'watchlist_max', 'ALTER TABLE users ADD COLUMN watchlist_max INTEGER');
ensureColumn('users', 'notify_profile_changes', 'ALTER TABLE users ADD COLUMN notify_profile_changes INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'notify_news', 'ALTER TABLE users ADD COLUMN notify_news INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'notify_watchlist', 'ALTER TABLE users ADD COLUMN notify_watchlist INTEGER NOT NULL DEFAULT 1');
ensureColumn('sessions', 'remember', 'ALTER TABLE sessions ADD COLUMN remember INTEGER NOT NULL DEFAULT 0');
ensureColumn('battlenet_links', 'share_on_leaderboard', 'ALTER TABLE battlenet_links ADD COLUMN share_on_leaderboard INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'bnet_sso_pending_setup', 'ALTER TABLE users ADD COLUMN bnet_sso_pending_setup INTEGER NOT NULL DEFAULT 0');
ensureColumn('lfg_listings', 'verified_character_id', 'ALTER TABLE lfg_listings ADD COLUMN verified_character_id INTEGER REFERENCES verified_characters(id) ON DELETE SET NULL');
ensureColumn('users', 'main_verified_character_id', 'ALTER TABLE users ADD COLUMN main_verified_character_id INTEGER REFERENCES verified_characters(id) ON DELETE SET NULL');

const VERIFIED_CHARACTERS_PER_USER_MAX = 12;

function migrateMultiVerifiedCharacters() {
  const verifiedSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='verified_characters'").get()?.sql || '';
  if (/user_id INTEGER NOT NULL UNIQUE/i.test(verifiedSql)) {
    db.exec(`
      CREATE TABLE verified_characters_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        realm_slug TEXT NOT NULL,
        bnet_character_id INTEGER,
        board_id TEXT,
        score_at_verify REAL,
        verified_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(name, realm_slug),
        UNIQUE(user_id, name, realm_slug),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO verified_characters_new (id, user_id, name, realm_slug, bnet_character_id, board_id, score_at_verify, verified_at)
        SELECT id, user_id, name, realm_slug, bnet_character_id, board_id, score_at_verify, verified_at FROM verified_characters;
      DROP TABLE verified_characters;
      ALTER TABLE verified_characters_new RENAME TO verified_characters;
    `);
    console.log('[db] Migrated verified_characters to multi-character per user');
  }

  const availCols = db.prepare('PRAGMA table_info(player_availability)').all().map((c) => c.name);
  if (!availCols.includes('verified_character_id')) {
    db.exec(`
      CREATE TABLE player_availability_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        verified_character_id INTEGER NOT NULL,
        day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(verified_character_id, day_of_week),
        FOREIGN KEY (verified_character_id) REFERENCES verified_characters(id) ON DELETE CASCADE
      );
      INSERT INTO player_availability_new (verified_character_id, day_of_week, start_time, end_time, timezone, updated_at)
        SELECT v.id, pa.day_of_week, pa.start_time, pa.end_time, pa.timezone, pa.updated_at
        FROM player_availability pa
        INNER JOIN verified_characters v ON v.user_id = pa.user_id;
      DROP TABLE player_availability;
      ALTER TABLE player_availability_new RENAME TO player_availability;
    `);
    console.log('[db] Migrated player_availability to per-character');
  }

  const prefsCols = db.prepare('PRAGMA table_info(user_availability_prefs)').all().map((c) => c.name);
  if (prefsCols.includes('user_id') && !prefsCols.includes('verified_character_id')) {
    db.exec(`
      CREATE TABLE user_availability_prefs_new (
        verified_character_id INTEGER PRIMARY KEY,
        note TEXT,
        activity_type TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (verified_character_id) REFERENCES verified_characters(id) ON DELETE CASCADE
      );
      INSERT INTO user_availability_prefs_new (verified_character_id, note, activity_type, updated_at)
        SELECT v.id, p.note, p.activity_type, p.updated_at
        FROM user_availability_prefs p
        INNER JOIN verified_characters v ON v.user_id = p.user_id;
      DROP TABLE user_availability_prefs;
      ALTER TABLE user_availability_prefs_new RENAME TO user_availability_prefs;
    `);
    console.log('[db] Migrated user_availability_prefs to per-character');
  }
}

/** Availability is per account (user), not per verified character. */
function migrateAvailabilityToAccountLevel() {
  const availCols = db.prepare('PRAGMA table_info(player_availability)').all().map((c) => c.name);
  if (!availCols.includes('verified_character_id')) return;

  db.exec(`
    CREATE TABLE player_availability_account (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, day_of_week),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    INSERT INTO player_availability_account (user_id, day_of_week, start_time, end_time, timezone, updated_at)
      SELECT v.user_id, pa.day_of_week, pa.start_time, pa.end_time, pa.timezone, pa.updated_at
      FROM player_availability pa
      JOIN verified_characters v ON v.id = pa.verified_character_id
      WHERE pa.verified_character_id IN (
        SELECT MIN(vc.id) FROM verified_characters vc GROUP BY vc.user_id
      );
    DROP TABLE player_availability;
    ALTER TABLE player_availability_account RENAME TO player_availability;
  `);

  const prefsCols = db.prepare('PRAGMA table_info(user_availability_prefs)').all().map((c) => c.name);
  if (prefsCols.includes('verified_character_id')) {
    db.exec(`
      CREATE TABLE user_availability_prefs_account (
        user_id INTEGER PRIMARY KEY,
        note TEXT,
        activity_type TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO user_availability_prefs_account (user_id, note, activity_type, updated_at)
        SELECT v.user_id, p.note, p.activity_type, p.updated_at
        FROM user_availability_prefs p
        JOIN verified_characters v ON v.id = p.verified_character_id
        WHERE p.verified_character_id IN (
          SELECT MIN(vc.id) FROM verified_characters vc GROUP BY vc.user_id
        );
      DROP TABLE user_availability_prefs;
      ALTER TABLE user_availability_prefs_account RENAME TO user_availability_prefs;
    `);
  }
  console.log('[db] Migrated availability to per-account storage');
}

function migrateVerifiedCharacterClassId() {
  const cols = db.prepare('PRAGMA table_info(verified_characters)').all().map((c) => c.name);
  if (!cols.includes('class_id')) {
    db.exec('ALTER TABLE verified_characters ADD COLUMN class_id INTEGER');
    console.log('[db] Added class_id to verified_characters');
  }
}

function migrateAvailabilityPrefsCharacterId() {
  const cols = db.prepare('PRAGMA table_info(user_availability_prefs)').all().map((c) => c.name);
  if (!cols.includes('availability_character_id')) {
    db.exec('ALTER TABLE user_availability_prefs ADD COLUMN availability_character_id INTEGER');
    db.exec(`
      UPDATE user_availability_prefs
      SET availability_character_id = (
        SELECT MIN(id) FROM verified_characters vc WHERE vc.user_id = user_availability_prefs.user_id
      )
      WHERE availability_character_id IS NULL
    `);
    console.log('[db] Added availability_character_id to user_availability_prefs');
  }
}

/** Availability slots + prefs are per verified character (independent schedules). */
function migrateAvailabilityToPerCharacter() {
  const availCols = db.prepare('PRAGMA table_info(player_availability)').all().map((c) => c.name);
  if (!availCols.includes('user_id')) return;

  db.exec(`
    CREATE TABLE player_availability_per_char (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      verified_character_id INTEGER NOT NULL,
      day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 7),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(verified_character_id, day_of_week),
      FOREIGN KEY (verified_character_id) REFERENCES verified_characters(id) ON DELETE CASCADE
    );
  `);

  const accountSlots = db.prepare('SELECT user_id, day_of_week, start_time, end_time, timezone, updated_at FROM player_availability').all();
  const insertSlot = db.prepare(`
    INSERT INTO player_availability_per_char (verified_character_id, day_of_week, start_time, end_time, timezone, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const charsByUser = new Map();
  for (const row of db.prepare('SELECT id, user_id FROM verified_characters ORDER BY id ASC').all()) {
    if (!charsByUser.has(row.user_id)) charsByUser.set(row.user_id, []);
    charsByUser.get(row.user_id).push(row.id);
  }
  for (const slot of accountSlots) {
    const charIds = charsByUser.get(slot.user_id) || [];
    for (const charId of charIds) {
      insertSlot.run(charId, slot.day_of_week, slot.start_time, slot.end_time, slot.timezone, slot.updated_at);
    }
  }

  db.exec('DROP TABLE player_availability');
  db.exec('ALTER TABLE player_availability_per_char RENAME TO player_availability');

  const prefsCols = db.prepare('PRAGMA table_info(user_availability_prefs)').all().map((c) => c.name);
  if (prefsCols.includes('user_id')) {
    db.exec(`
      CREATE TABLE user_availability_prefs_per_char (
        verified_character_id INTEGER PRIMARY KEY,
        note TEXT,
        activity_type TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (verified_character_id) REFERENCES verified_characters(id) ON DELETE CASCADE
      );
    `);
    const accountPrefs = db.prepare('SELECT user_id, note, activity_type, updated_at FROM user_availability_prefs').all();
    const insertPref = db.prepare(`
      INSERT INTO user_availability_prefs_per_char (verified_character_id, note, activity_type, updated_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const pref of accountPrefs) {
      const charIds = charsByUser.get(pref.user_id) || [];
      for (const charId of charIds) {
        insertPref.run(charId, pref.note, pref.activity_type, pref.updated_at);
      }
    }
    db.exec('DROP TABLE user_availability_prefs');
    db.exec('ALTER TABLE user_availability_prefs_per_char RENAME TO user_availability_prefs');
  }

  console.log('[db] Migrated availability to per-character storage');
}

/** Same Battle.net account may link to multiple guez.io users (allowlisted tags in app code). */
function migrateBattlenetMultiLink() {
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='battlenet_links'").get()?.sql || '';
  if (!/bnet_sub TEXT NOT NULL UNIQUE/i.test(sql)) return;

  db.exec(`
    CREATE TABLE battlenet_links_multi (
      user_id INTEGER PRIMARY KEY,
      bnet_sub TEXT NOT NULL,
      battle_tag TEXT,
      region TEXT NOT NULL DEFAULT 'eu',
      access_token_enc TEXT NOT NULL,
      refresh_token_enc TEXT,
      expires_at TEXT,
      linked_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_sync_at TEXT,
      share_on_leaderboard INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    INSERT INTO battlenet_links_multi (
      user_id, bnet_sub, battle_tag, region, access_token_enc, refresh_token_enc,
      expires_at, linked_at, last_sync_at, share_on_leaderboard
    )
    SELECT
      user_id, bnet_sub, battle_tag, region, access_token_enc, refresh_token_enc,
      expires_at, linked_at, last_sync_at, share_on_leaderboard
    FROM battlenet_links;
    DROP TABLE battlenet_links;
    ALTER TABLE battlenet_links_multi RENAME TO battlenet_links;
    CREATE INDEX IF NOT EXISTS idx_battlenet_links_sub ON battlenet_links(bnet_sub);
  `);
  console.log('[db] Migrated battlenet_links: removed UNIQUE on bnet_sub');
}

function migrateWatchlistGroups() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS watchlist_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_watchlist_groups_user
      ON watchlist_groups(user_id, sort_order, id);
  `);

  const cols = db.prepare('PRAGMA table_info(user_tracked_characters)').all().map((c) => c.name);
  if (!cols.includes('group_id')) {
    db.exec(`
      CREATE TABLE user_tracked_characters_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        realm_slug TEXT NOT NULL,
        group_id INTEGER REFERENCES watchlist_groups(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO user_tracked_characters_new (id, user_id, name, realm_slug, group_id, created_at)
        SELECT id, user_id, name, realm_slug, NULL, created_at FROM user_tracked_characters;
      DROP TABLE user_tracked_characters;
      ALTER TABLE user_tracked_characters_new RENAME TO user_tracked_characters;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tracked_legacy
        ON user_tracked_characters(user_id, name, realm_slug) WHERE group_id IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tracked_grouped
        ON user_tracked_characters(user_id, group_id, name, realm_slug) WHERE group_id IS NOT NULL;
    `);
    console.log('[db] Migrated user_tracked_characters for watchlist groups');
  }
}


function ensureUsernameNocaseUniqueIndex() {
  const dups = db.prepare(
    "SELECT lower(username) AS l, COUNT(*) AS n FROM users GROUP BY lower(username) HAVING n > 1"
  ).all();
  if (dups.length) {
    console.warn('[db] skip idx_users_username_nocase: case-duplicate usernames present', dups);
    return false;
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(lower(username))');
  return true;
}

function ensureGuezioWatchlistGroups() {
  const user = db.prepare("SELECT id FROM users WHERE lower(username) = 'guezio'").get();
  if (!user) return;

  let groupCount = db.prepare('SELECT COUNT(*) AS c FROM watchlist_groups WHERE user_id = ?').get(user.id).c;
  if (groupCount === 0) {
    db.prepare('INSERT INTO watchlist_groups (user_id, name, sort_order) VALUES (?, ?, 0)').run(user.id, 'Principal');
    groupCount = 1;
    console.log('[db] Created default watchlist group for guezio');
  }

  const firstGroup = db.prepare(`
    SELECT id FROM watchlist_groups WHERE user_id = ? ORDER BY sort_order, id LIMIT 1
  `).get(user.id);
  if (!firstGroup) return;

  const moved = db.prepare(`
    UPDATE user_tracked_characters SET group_id = ?
    WHERE user_id = ? AND group_id IS NULL
  `).run(firstGroup.id, user.id).changes;
  if (moved > 0) {
    console.log(`[db] Assigned ${moved} legacy watchlist character(s) to guezio group ${firstGroup.id}`);
  }
}

migrateMultiVerifiedCharacters();
migrateBattlenetMultiLink();
migrateVerifiedCharacterClassId();
migrateWatchlistGroups();
ensureGuezioWatchlistGroups();
ensureUsernameNocaseUniqueIndex();
// Per-character storage is the target schema. Do NOT run migrateAvailabilityToAccountLevel()
// on startup — it re-runs whenever verified_character_id exists and wipes independent schedules.
migrateAvailabilityToPerCharacter();

console.log('[db] SQLite ready at', dbPath);

module.exports = {
  db,

  createUser(username, passwordHash, { bnetSsoPendingSetup = false } = {}) {
    const stmt = db.prepare(`
      INSERT INTO users (username, password_hash, bnet_sso_pending_setup)
      VALUES (?, ?, ?)
    `);
    const info = stmt.run(username, passwordHash, bnetSsoPendingSetup ? 1 : 0);
    return { id: info.lastInsertRowid, username };
  },

  userNeedsBnetSsoSetup(userId) {
    const row = db.prepare('SELECT bnet_sso_pending_setup FROM users WHERE id = ?').get(userId);
    return Boolean(row?.bnet_sso_pending_setup);
  },

  markBnetSsoPendingSetup(userId) {
    db.prepare('UPDATE users SET bnet_sso_pending_setup = 1 WHERE id = ?').run(userId);
  },

  clearBnetSsoPendingSetup(userId) {
    db.prepare('UPDATE users SET bnet_sso_pending_setup = 0 WHERE id = ?').run(userId);
  },

  getUserByUsername(username) {
    const key = normalizeUsernameKey(username);
    if (!key) return null;
    return db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(key);
  },

  getUserById(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  },

  isUsernameTaken(username, excludeUserId = null) {
    const key = normalizeUsernameKey(username);
    if (!key) return true;
    const row = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(key);
    if (!row) return false;
    return excludeUserId == null || row.id !== excludeUserId;
  },

  updateUsername(userId, username) {
    db.prepare(`UPDATE users SET username = ?, username_changed_at = datetime('now') WHERE id = ?`).run(username, userId);
  },

  updateEmail(userId, email) {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email || null, userId);
  },

  updateNotifyProfileChanges(userId, enabled) {
    db.prepare('UPDATE users SET notify_profile_changes = ? WHERE id = ?').run(enabled ? 1 : 0, userId);
  },

  updateNotifyNews(userId, enabled) {
    db.prepare('UPDATE users SET notify_news = ? WHERE id = ?').run(enabled ? 1 : 0, userId);
  },

  /** Users who opted in to new translated /news alerts (bell + push). */
  listUserIdsWithNotifyNews() {
    return db.prepare(
      'SELECT id FROM users WHERE COALESCE(notify_news, 0) = 1'
    ).all().map((row) => row.id);
  },

  userWantsNewsNotifications(userId) {
    const row = db.prepare(
      'SELECT COALESCE(notify_news, 0) AS notify_news FROM users WHERE id = ?'
    ).get(userId);
    return Boolean(row?.notify_news);
  },

  updateNotifyWatchlist(userId, enabled) {
    db.prepare('UPDATE users SET notify_watchlist = ? WHERE id = ?').run(enabled ? 1 : 0, userId);
  },

  /** Bell + browser push for new timed keys. Default on (existing behaviour). */
  userWantsWatchlistNotifications(userId) {
    const row = db.prepare(
      'SELECT COALESCE(notify_watchlist, 1) AS notify_watchlist FROM users WHERE id = ?'
    ).get(userId);
    return Boolean(row?.notify_watchlist);
  },

  updatePasswordHash(userId, passwordHash) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
  },

  updateProfileImage(userId, filename) {
    db.prepare('UPDATE users SET profile_image = ? WHERE id = ?').run(filename || null, userId);
  },

  updateSocialLinks(userId, { social_x, social_discord, social_twitch }) {
    db.prepare(`
      UPDATE users SET social_x = ?, social_discord = ?, social_twitch = ?
      WHERE id = ?
    `).run(social_x || null, social_discord || null, social_twitch || null, userId);
  },

  updateWatchlistMax(userId, watchlistMax) {
    db.prepare('UPDATE users SET watchlist_max = ? WHERE id = ?').run(watchlistMax, userId);
  },

  getUserForPasswordReset(username, email) {
    const normalized = (email || '').trim().toLowerCase();
    return db.prepare(`
      SELECT * FROM users
      WHERE username = ? AND email IS NOT NULL AND lower(trim(email)) = ?
    `).get(username, normalized);
  },

  getUserByLoginIdentifier(identifier) {
    const raw = String(identifier || '').trim();
    if (!raw) return null;
    if (raw.includes('@')) {
      const email = raw.toLowerCase();
      return db.prepare(`
        SELECT * FROM users
        WHERE email IS NOT NULL AND lower(trim(email)) = ?
      `).get(email);
    }
    return module.exports.getUserByUsername(raw);
  },

  invalidatePasswordResetTokensForUser(userId) {
    db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL').run(userId);
  },

  createPasswordResetToken(userId, tokenHash, expiresAt) {
    const row = db.prepare(`
      INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
      VALUES (?, ?, ?)
    `).run(userId, tokenHash, expiresAt);
    return row.lastInsertRowid;
  },

  getPasswordResetTokenByHash(tokenHash) {
    return db.prepare(`
      SELECT id, user_id, token_hash, expires_at, used_at, created_at
      FROM password_reset_tokens
      WHERE token_hash = ?
    `).get(tokenHash);
  },

  markPasswordResetTokenUsed(tokenId) {
    db.prepare(`
      UPDATE password_reset_tokens
      SET used_at = datetime('now')
      WHERE id = ?
    `).run(tokenId);
  },

  purgeExpiredPasswordResetTokens() {
    db.prepare(`
      DELETE FROM password_reset_tokens
      WHERE datetime(expires_at) <= datetime('now')
         OR used_at IS NOT NULL
    `).run();
  },

  addTrackedCharacter(userId, name, realmSlug, groupId = null) {
    if (groupId != null) {
      db.prepare(`
        INSERT INTO user_tracked_characters (user_id, name, realm_slug, group_id)
        VALUES (?, ?, ?, ?)
      `).run(userId, name, realmSlug, groupId);
      return;
    }
    db.prepare(`
      INSERT INTO user_tracked_characters (user_id, name, realm_slug, group_id)
      VALUES (?, ?, ?, NULL)
    `).run(userId, name, realmSlug);
  },

  getTrackedCharacterInGroup(userId, groupId, name, realmSlug) {
    return db.prepare(`
      SELECT id, name, realm_slug, group_id, created_at
      FROM user_tracked_characters
      WHERE user_id = ? AND group_id = ?
        AND lower(name) = lower(?) AND realm_slug = ?
    `).get(userId, groupId, name, realmSlug);
  },

  getLegacyTrackedCharacter(userId, name, realmSlug) {
    return db.prepare(`
      SELECT id, name, realm_slug, group_id, created_at
      FROM user_tracked_characters
      WHERE user_id = ? AND group_id IS NULL
        AND lower(name) = lower(?) AND realm_slug = ?
    `).get(userId, name, realmSlug);
  },

  getTrackedCharacters(userId, { groupId } = {}) {
    if (groupId != null) {
      return db.prepare(`
        SELECT id, name, realm_slug, group_id, created_at
        FROM user_tracked_characters
        WHERE user_id = ? AND group_id = ?
        ORDER BY created_at DESC
      `).all(userId, groupId);
    }
    return db.prepare(`
      SELECT id, name, realm_slug, group_id, created_at
      FROM user_tracked_characters
      WHERE user_id = ? AND group_id IS NULL
      ORDER BY created_at DESC
    `).all(userId);
  },

  getAllTrackedCharacters(userId) {
    return db.prepare(`
      SELECT id, name, realm_slug, group_id, created_at
      FROM user_tracked_characters
      WHERE user_id = ?
      ORDER BY created_at DESC
    `).all(userId);
  },

  listAllWatchlistEntries() {
    return db.prepare(`
      SELECT
        t.id,
        t.user_id AS userId,
        u.username,
        t.name,
        t.realm_slug AS realmSlug,
        t.group_id AS groupId,
        g.name AS groupName,
        t.created_at AS createdAt
      FROM user_tracked_characters t
      JOIN users u ON u.id = t.user_id
      LEFT JOIN watchlist_groups g ON g.id = t.group_id
      ORDER BY lower(u.username), g.sort_order, t.created_at DESC
    `).all();
  },

  getWatchlistGroups(userId) {
    return db.prepare(`
      SELECT g.id, g.name, g.sort_order, g.created_at,
        (SELECT COUNT(*) FROM user_tracked_characters t WHERE t.group_id = g.id) AS character_count
      FROM watchlist_groups g
      WHERE g.user_id = ?
      ORDER BY g.sort_order, g.id
    `).all(userId);
  },

  getWatchlistGroup(userId, groupId) {
    return db.prepare(`
      SELECT id, name, sort_order, created_at
      FROM watchlist_groups
      WHERE user_id = ? AND id = ?
    `).get(userId, groupId);
  },

  createWatchlistGroup(userId, name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('Group name is required.');
    if (trimmed.length > 48) throw new Error('Group name is too long (48 characters max).');
    const maxSort = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM watchlist_groups WHERE user_id = ?').get(userId).m;
    const info = db.prepare(`
      INSERT INTO watchlist_groups (user_id, name, sort_order)
      VALUES (?, ?, ?)
    `).run(userId, trimmed, maxSort + 1);
    return Number(info.lastInsertRowid);
  },

  renameWatchlistGroup(userId, groupId, name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('Group name is required.');
    if (trimmed.length > 48) throw new Error('Group name is too long (48 characters max).');
    const result = db.prepare(`
      UPDATE watchlist_groups SET name = ? WHERE id = ? AND user_id = ?
    `).run(trimmed, groupId, userId);
    if (result.changes === 0) throw new Error('Watchlist group not found.');
  },

  deleteWatchlistGroup(userId, groupId) {
    const group = db.prepare('SELECT id FROM watchlist_groups WHERE id = ? AND user_id = ?').get(groupId, userId);
    if (!group) throw new Error('Watchlist group not found.');
    const groupCount = db.prepare('SELECT COUNT(*) AS c FROM watchlist_groups WHERE user_id = ?').get(userId).c;
    if (groupCount <= 1) throw new Error('You must keep at least one watchlist group.');
    db.prepare('DELETE FROM watchlist_groups WHERE id = ? AND user_id = ?').run(groupId, userId);
  },

  removeTrackedCharacter(userId, trackedId) {
    db.prepare('DELETE FROM user_tracked_characters WHERE id = ? AND user_id = ?').run(trackedId, userId);
  },

  getAllUsers() {
    return db.prepare('SELECT id, username FROM users ORDER BY id').all();
  },

  /**
   * Platform users with at least one verified character (label helpers, legacy lists).
   * Messaging itself is open to all accounts; this list is for verified-only UI/admin filters.
   * Includes a primary character label when available.
   */
  listUsersWithVerifiedCharacter({ excludeUserId = null } = {}) {
    const sql = `
      SELECT
        u.id,
        u.username,
        (
          SELECT v.name FROM verified_characters v
          WHERE v.user_id = u.id
          ORDER BY CASE WHEN u.main_verified_character_id IS NOT NULL AND v.id = u.main_verified_character_id THEN 0 ELSE 1 END, v.id ASC
          LIMIT 1
        ) AS character_name,
        (
          SELECT v.class_id FROM verified_characters v
          WHERE v.user_id = u.id
          ORDER BY CASE WHEN u.main_verified_character_id IS NOT NULL AND v.id = u.main_verified_character_id THEN 0 ELSE 1 END, v.id ASC
          LIMIT 1
        ) AS class_id
      FROM users u
      WHERE EXISTS (SELECT 1 FROM verified_characters v WHERE v.user_id = u.id)
        ${excludeUserId != null ? 'AND u.id != ?' : ''}
      ORDER BY LOWER(u.username) ASC, u.id ASC
    `;
    return excludeUserId != null ? db.prepare(sql).all(excludeUserId) : db.prepare(sql).all();
  },

  /**
   * All platform accounts for admin targeted PMs (Battle.net link not required).
   * Optional primary character label when the user has verified one.
   */
  listUsersForAdminMessaging({ excludeUserId = null } = {}) {
    const sql = `
      SELECT
        u.id,
        u.username,
        (
          SELECT v.name FROM verified_characters v
          WHERE v.user_id = u.id
          ORDER BY CASE WHEN u.main_verified_character_id IS NOT NULL AND v.id = u.main_verified_character_id THEN 0 ELSE 1 END, v.id ASC
          LIMIT 1
        ) AS character_name,
        (
          SELECT v.class_id FROM verified_characters v
          WHERE v.user_id = u.id
          ORDER BY CASE WHEN u.main_verified_character_id IS NOT NULL AND v.id = u.main_verified_character_id THEN 0 ELSE 1 END, v.id ASC
          LIMIT 1
        ) AS class_id,
        EXISTS (SELECT 1 FROM verified_characters v WHERE v.user_id = u.id) AS has_verified
      FROM users u
      WHERE 1 = 1
        ${excludeUserId != null ? 'AND u.id != ?' : ''}
      ORDER BY LOWER(u.username) ASC, u.id ASC
    `;
    return excludeUserId != null ? db.prepare(sql).all(excludeUserId) : db.prepare(sql).all();
  },

  /** Recent signups for admin bell notifications (excludes test/stats accounts). */
  listUsersForNewAccountNotifications({ excludeUserId = null, limit = 50 } = {}) {
    const cap = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const excluded = statsExcludedUserParams();
    const userFilter = statsExcludedUserSql('username');
    if (excludeUserId != null) {
      return db.prepare(`
        SELECT id, username, created_at
        FROM users
        WHERE id != ?
          AND ${userFilter}
        ORDER BY datetime(created_at) DESC, id DESC
        LIMIT ?
      `).all(excludeUserId, ...excluded, cap);
    }
    return db.prepare(`
      SELECT id, username, created_at
      FROM users
      WHERE ${userFilter}
      ORDER BY datetime(created_at) DESC, id DESC
      LIMIT ?
    `).all(...excluded, cap);
  },

  getAdminStats() {
    const excluded = statsExcludedUserParams();
    const userFilter = statsExcludedUserSql('username');
    const users = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE ${userFilter}`).get(...excluded).c;
    const sessions = db.prepare(`
      SELECT COUNT(*) AS c
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE datetime(s.expires_at) > datetime('now')
        AND ${statsExcludedUserSql('u.username')}
    `).get(...excluded).c;
    const tracked = db.prepare(`
      SELECT COUNT(*) AS c
      FROM user_tracked_characters t
      JOIN users u ON u.id = t.user_id
      WHERE ${statsExcludedUserSql('u.username')}
    `).get(...excluded).c;
    const recentUsers = db.prepare(`
      SELECT COUNT(*) AS c
      FROM users
      WHERE datetime(created_at) > datetime('now', '-7 days')
        AND ${userFilter}
    `).get(...excluded).c;
    const battlenetLinked = db.prepare(`
      SELECT COUNT(*) AS c
      FROM battlenet_links b
      JOIN users u ON u.id = b.user_id
      WHERE ${statsExcludedUserSql('u.username')}
    `).get(...excluded).c;
    const battlenetVerified = db.prepare(`
      SELECT COUNT(*) AS c
      FROM verified_characters v
      JOIN users u ON u.id = v.user_id
      WHERE ${statsExcludedUserSql('u.username')}
    `).get(...excluded).c;
    return { users, sessions, tracked, recentUsers, battlenetLinked, battlenetVerified };
  },

  getAdminVerificationRows() {
    return db.prepare(`
      SELECT
        u.id AS user_id,
        u.username,
        u.profile_image,
        b.battle_tag,
        b.linked_at,
        v.name,
        v.realm_slug,
        v.board_id,
        v.score_at_verify,
        v.verified_at
      FROM verified_characters v
      JOIN users u ON u.id = v.user_id
      LEFT JOIN battlenet_links b ON b.user_id = u.id
      ORDER BY v.verified_at DESC
    `).all();
  },

  getAdminBattlenetLinkOnlyRows() {
    return db.prepare(`
      SELECT u.id AS user_id, u.username, u.profile_image, b.battle_tag, b.linked_at
      FROM battlenet_links b
      JOIN users u ON u.id = b.user_id
      LEFT JOIN verified_characters v ON v.user_id = u.id
      WHERE v.user_id IS NULL
      ORDER BY b.linked_at DESC
    `).all();
  },

  recordBattlenetEvent({ userId, username, eventType, detail }) {
    db.prepare(`
      INSERT INTO battlenet_events (user_id, username, event_type, detail)
      VALUES (?, ?, ?, ?)
    `).run(userId ?? null, username || null, eventType, detail || null);
  },

  getAdminBattlenetEventRows(limit = 40) {
    const cap = Math.min(Math.max(Number(limit) || 40, 1), 200);
    return db.prepare(`
      SELECT id, user_id, username, event_type, detail, created_at
      FROM battlenet_events
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `).all(cap);
  },

  /**
   * How the account was created. Based on battlenet_events.sso_signup
   * (written at BNet SSO auto-register). No event → classic username/password.
   */
  getUserSignupInfo(userId) {
    const sso = db.prepare(`
      SELECT detail, created_at
      FROM battlenet_events
      WHERE user_id = ? AND event_type = 'sso_signup'
      ORDER BY id ASC
      LIMIT 1
    `).get(userId);
    if (sso) {
      return {
        method: 'bnet_sso',
        label: 'Battle.net SSO',
        battleTag: sso.detail || null,
        at: sso.created_at || null
      };
    }
    return {
      method: 'password',
      label: 'Username / password',
      battleTag: null,
      at: null
    };
  },

  getAdminUserRows({ recentLimit = 6 } = {}) {
    const users = db.prepare(`
      SELECT u.id, u.username, u.email, u.created_at, u.profile_image, u.username_changed_at, u.watchlist_max,
        (SELECT COUNT(*) FROM user_tracked_characters t WHERE t.user_id = u.id) AS tracked_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND datetime(s.expires_at) > datetime('now')) AS session_count,
        lv.visited_at AS last_seen_at,
        lv.page_label AS last_page_label,
        lv.path AS last_seen_path
      FROM users u
      LEFT JOIN user_page_visits lv ON lv.id = (
        SELECT id FROM user_page_visits WHERE user_id = u.id ORDER BY visited_at DESC LIMIT 1
      )
      ORDER BY lv.visited_at IS NULL, lv.visited_at DESC, u.created_at DESC
    `).all();

    const cap = Math.min(Math.max(Number(recentLimit) || 6, 1), 20);
    const recentStmt = db.prepare(`
      SELECT path, page_label, visited_at
      FROM user_page_visits
      WHERE user_id = ?
      ORDER BY visited_at DESC
      LIMIT ?
    `);
    return users.map((user) => ({
      ...user,
      recentVisits: recentStmt.all(user.id, cap)
    }));
  },

  recordUserPageVisit(userId, path, pageLabel) {
    const recent = db.prepare(`
      SELECT path, visited_at FROM user_page_visits
      WHERE user_id = ?
      ORDER BY visited_at DESC
      LIMIT 1
    `).get(userId);

    if (recent?.path === path) {
      const ago = Date.now() - new Date(recent.visited_at).getTime();
      if (ago < 2 * 60 * 1000) return;
    }

    db.prepare(`
      INSERT INTO user_page_visits (user_id, path, page_label)
      VALUES (?, ?, ?)
    `).run(userId, path, pageLabel);

    const keep = 100;
    db.prepare(`
      DELETE FROM user_page_visits
      WHERE user_id = ? AND id NOT IN (
        SELECT id FROM user_page_visits
        WHERE user_id = ?
        ORDER BY visited_at DESC
        LIMIT ?
      )
    `).run(userId, userId, keep);
  },

  getNewsPageVisits(limit = 80) {
    return db.prepare(`
      SELECT v.user_id, u.username, v.path, v.page_label, v.visited_at
      FROM user_page_visits v
      JOIN users u ON u.id = v.user_id
      WHERE v.path = '/news' OR v.path LIKE '/news/%'
      ORDER BY v.visited_at DESC
      LIMIT ?
    `).all(limit);
  },

  countNewsAlertOptIns() {
    try {
      return Number(db.prepare(`
        SELECT COUNT(*) AS n FROM users WHERE notify_news = 1
      `).get()?.n) || 0;
    } catch {
      return 0;
    }
  },

  getUserRecentVisits(userId, limit = 20) {
    return db.prepare(`
      SELECT path, page_label, visited_at
      FROM user_page_visits
      WHERE user_id = ?
      ORDER BY visited_at DESC
      LIMIT ?
    `).all(userId, limit);
  },

  getUsersActivitySummary({ recentLimit = 8 } = {}) {
    const excluded = statsExcludedUserParams();
    const users = db.prepare(`
      SELECT u.id, u.username, u.profile_image,
        lv.visited_at AS last_seen_at,
        lv.page_label AS last_page_label,
        lv.path AS last_seen_path
      FROM users u
      LEFT JOIN user_page_visits lv ON lv.id = (
        SELECT id FROM user_page_visits WHERE user_id = u.id ORDER BY visited_at DESC LIMIT 1
      )
      WHERE ${statsExcludedUserSql('u.username')}
      ORDER BY lv.visited_at IS NULL, lv.visited_at DESC, u.username COLLATE NOCASE
    `).all(...excluded);

    const recentStmt = db.prepare(`
      SELECT path, page_label, visited_at
      FROM user_page_visits
      WHERE user_id = ?
      ORDER BY visited_at DESC
      LIMIT ?
    `);

    return users.map((user) => ({
      ...user,
      recentVisits: recentStmt.all(user.id, recentLimit)
    }));
  },

  getSessionsForUser(userId) {
    return db.prepare(`
      SELECT id, created_at, expires_at, remember
      FROM sessions
      WHERE user_id = ?
      ORDER BY created_at DESC
    `).all(userId);
  },

  deleteAllSessionsForUser(userId) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  },

  resetUsernameChangedAt(userId) {
    db.prepare('UPDATE users SET username_changed_at = NULL WHERE id = ?').run(userId);
  },

  adminDeleteTrackedCharacter(trackedId, userId) {
    const result = db.prepare('DELETE FROM user_tracked_characters WHERE id = ? AND user_id = ?').run(trackedId, userId);
    if (result.changes === 0) throw new Error('Tracked character not found for this user');
  },

  clearProfileImage(userId) {
    db.prepare('UPDATE users SET profile_image = NULL WHERE id = ?').run(userId);
  },

  createSession(sessionId, userId, expiresAt, remember = false) {
    db.prepare('INSERT INTO sessions (id, user_id, expires_at, remember) VALUES (?, ?, ?, ?)').run(
      sessionId,
      userId,
      expiresAt.toISOString(),
      remember ? 1 : 0
    );
  },

  getSession(sessionId) {
    return db.prepare('SELECT id, user_id, created_at, expires_at, remember FROM sessions WHERE id = ?').get(sessionId);
  },

  deleteSession(sessionId) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  },

  purgeExpiredSessions() {
    const now = Date.now();
    const del = db.prepare('DELETE FROM sessions WHERE id = ?');
    for (const row of db.prepare('SELECT id, expires_at FROM sessions').all()) {
      if (new Date(row.expires_at).getTime() <= now) del.run(row.id);
    }
  },

  deleteUser(userId) {
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  },

  getFavoritePlayers(userId) {
    return db.prepare(`
      SELECT id, name, realm_slug, board_id, created_at
      FROM user_favorite_players
      WHERE user_id = ?
      ORDER BY created_at DESC
    `).all(userId);
  },

  getFavoritePlayer(userId, name, realmSlug, boardId) {
    return db.prepare(`
      SELECT id, name, realm_slug, board_id, created_at
      FROM user_favorite_players
      WHERE user_id = ? AND name = ? AND realm_slug = ? AND board_id = ?
    `).get(userId, name, realmSlug, boardId);
  },

  addFavoritePlayer(userId, name, realmSlug, boardId) {
    db.prepare(`
      INSERT INTO user_favorite_players (user_id, name, realm_slug, board_id)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, name, realm_slug, board_id) DO NOTHING
    `).run(userId, name, realmSlug, boardId);
  },

  removeFavoritePlayer(userId, favoriteId) {
    db.prepare('DELETE FROM user_favorite_players WHERE id = ? AND user_id = ?').run(favoriteId, userId);
  },

  removeFavoriteByKey(userId, name, realmSlug, boardId) {
    db.prepare(`
      DELETE FROM user_favorite_players
      WHERE user_id = ? AND name = ? AND realm_slug = ? AND board_id = ?
    `).run(userId, name, realmSlug, boardId);
  },

  countFavoritePlayers(userId) {
    return db.prepare('SELECT COUNT(*) AS c FROM user_favorite_players WHERE user_id = ?').get(userId).c;
  },

  /** Favorites for users who have at least one web-push subscription (Twitch live alerts). */
  getFavoritePlayersWithPushSubscriptions() {
    return db.prepare(`
      SELECT DISTINCT f.user_id, f.name, f.realm_slug, f.board_id
      FROM user_favorite_players f
      INNER JOIN push_subscriptions p ON p.user_id = f.user_id
      ORDER BY f.user_id ASC
    `).all();
  },

  getActivitySnapshot(userId) {
    const row = db.prepare('SELECT snapshot_json, updated_at FROM user_activity_snapshots WHERE user_id = ?').get(userId);
    if (!row) return null;
    try {
      return { ...JSON.parse(row.snapshot_json), savedAt: row.updated_at };
    } catch {
      return null;
    }
  },

  saveActivitySnapshot(userId, snapshot) {
    const json = JSON.stringify(snapshot);
    db.prepare(`
      INSERT INTO user_activity_snapshots (user_id, snapshot_json, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET snapshot_json = excluded.snapshot_json, updated_at = datetime('now')
    `).run(userId, json);
  },

  savePushSubscription(userId, subscription) {
    const endpoint = String(subscription?.endpoint || '');
    if (!endpoint) return;
    // Keep one row per endpoint so desktop + mobile (and multiple browsers) can
    // receive push at the same time. Only replace the matching endpoint.
    db.prepare(`
      INSERT INTO push_subscriptions (user_id, endpoint, subscription_json)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, endpoint) DO UPDATE SET subscription_json = excluded.subscription_json
    `).run(userId, endpoint, JSON.stringify(subscription));
  },

  getPushSubscriptions(userId) {
    return db.prepare('SELECT id, subscription_json FROM push_subscriptions WHERE user_id = ?').all(userId);
  },

  getUserIdsWithPushSubscriptions() {
    return db.prepare('SELECT DISTINCT user_id FROM push_subscriptions').all().map((row) => row.user_id);
  },

  removePushSubscription(id) {
    db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(id);
  },

  removePushSubscriptionByEndpoint(userId, endpoint) {
    db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint);
  },

  saveContactMessage({ name, email, message, status = null, spamScore = null, spamReasons = null, ipHash = null }) {
    const info = db.prepare('INSERT INTO contact_messages (name, email, message, status, spam_score, spam_reasons, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(name, email, message, status, spamScore, spamReasons, ipHash);
    return info.lastInsertRowid;
  },

  listRecentContactMessages() {
    return db.prepare("SELECT email, message FROM contact_messages WHERE created_at >= datetime('now', '-1 day')").all();
  },

  // Atomic claim for « Libérer »: only one caller can move a message from suspect to releasing.
  claimSuspectContactMessage(id) {
    const info = db.prepare("UPDATE contact_messages SET status = 'releasing' WHERE id = ? AND status = 'suspect'").run(Number(id));
    return info.changes === 1 ? db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(Number(id)) : null;
  },

  setContactMessageStatusFrom(id, from, to) {
    return db.prepare('UPDATE contact_messages SET status = ? WHERE id = ? AND status = ?').run(to, Number(id), from).changes;
  },

  // Only held messages can be deleted from /admin.
  deleteSuspectContactMessage(id) {
    return db.prepare("DELETE FROM contact_messages WHERE id = ? AND status = 'suspect'").run(Number(id)).changes;
  },

  // 2026-10-27 contact-push: no mail in push mode, so owner_sent/ack_sent = 0 and mail_error = NULL.
  setContactMessagePush(id, status) {
    db.prepare('UPDATE contact_messages SET push_status = ?, owner_sent = 0, ack_sent = 0, mail_error = NULL WHERE id = ?').run(String(status), Number(id));
  },

  // contact-push R1: atomic throttle of the global-cap summary push; true = this call may send (row updated, never deleted).
  claimContactCapPush(everyMs) {
    const now = Date.now();
    return db.prepare(`
      INSERT INTO contact_cap_push (id, last_at) VALUES (1, ?)
      ON CONFLICT(id) DO UPDATE SET last_at = excluded.last_at WHERE contact_cap_push.last_at <= ?
    `).run(now, now - everyMs).changes === 1;
  },

  // contact-push R1: human messages held by the global cap over the last 24 h and still in Suspects.
  countContactCapHeld() {
    return db.prepare("SELECT COUNT(*) AS n FROM contact_messages WHERE status = 'suspect' AND spam_reasons LIKE '%global-cap%' AND created_at >= datetime('now', '-1 day')").get().n;
  },

  updateContactMessageMail(id, { ownerSent = null, ackSent = null, mailError = null } = {}) {
    const rowId = Number(id);
    if (!Number.isFinite(rowId) || rowId <= 0) return;
    db.prepare(`
      UPDATE contact_messages
      SET owner_sent = ?, ack_sent = ?, mail_error = ?, mailed_at = datetime('now')
      WHERE id = ?
    `).run(
      ownerSent == null ? null : (ownerSent ? 1 : 0),
      ackSent == null ? null : (ackSent ? 1 : 0),
      mailError ? String(mailError).slice(0, 400) : null,
      rowId
    );
  },

  listContactMessages(limit = 80, { suspect = false } = {}) {
    const n = Math.max(1, Math.min(500, Number(limit) || 80));
    return db.prepare(`
      SELECT id, name, email, message, created_at, owner_sent, ack_sent, mail_error, mailed_at, status, spam_score, spam_reasons, push_status
      FROM contact_messages
      WHERE ${suspect ? "status IN ('suspect', 'releasing')" : "status IS NULL OR status NOT IN ('suspect', 'releasing')"}
      ORDER BY id DESC
      LIMIT ?
    `).all(n);
  },

  countContactMessages({ suspect = false } = {}) {
    return db.prepare(`SELECT COUNT(*) AS n FROM contact_messages WHERE ${suspect ? "status IN ('suspect', 'releasing')" : "status IS NULL OR status NOT IN ('suspect', 'releasing')"}`).get()?.n || 0;
  },

  // Per-IP limits and the storage ceiling are hard rejects: returns 'ip-hour' | 'ip-day' | 'global-store', attempt not recorded.
  // Otherwise the attempt is recorded and the result is null (owner mail allowed) or 'global-cap' (mail cap reached:
  // store the message without mail). { mail: false } (held as spam) records the attempt without using the mail cap.
  consumeContactRate(ipHash, { hourMax, dayMax, storeDayMax, mailDayMax }, { mail = true } = {}) {
    const tx = db.transaction((key, now) => {
      const dayAgo = now - 24 * 60 * 60 * 1000;
      db.prepare('DELETE FROM contact_rate_events WHERE created_at < ?').run(dayAgo);
      const count = (sql, ...args) => db.prepare(sql).get(...args).n;
      if (count('SELECT COUNT(*) AS n FROM contact_rate_events WHERE ip_hash = ? AND created_at >= ?', key, now - 60 * 60 * 1000) >= hourMax) return 'ip-hour';
      if (count('SELECT COUNT(*) AS n FROM contact_rate_events WHERE ip_hash = ? AND created_at >= ?', key, dayAgo) >= dayMax) return 'ip-day';
      if (count('SELECT COUNT(*) AS n FROM contact_rate_events WHERE created_at >= ?', dayAgo) >= storeDayMax) return 'global-store';
      const capped = mail && count('SELECT COUNT(*) AS n FROM contact_rate_events WHERE mailed = 1 AND created_at >= ?', dayAgo) >= mailDayMax;
      db.prepare('INSERT INTO contact_rate_events (ip_hash, created_at, mailed) VALUES (?, ?, ?)').run(key, now, mail && !capped ? 1 : 0);
      return capped ? 'global-cap' : null;
    });
    return tx.immediate(String(ipHash), Date.now());
  },

  getBattlenetLinkByUserId(userId) {
    return db.prepare('SELECT * FROM battlenet_links WHERE user_id = ?').get(userId);
  },

  getBattlenetLinkBySub(bnetSub) {
    return db.prepare('SELECT * FROM battlenet_links WHERE bnet_sub = ?').get(bnetSub);
  },

  upsertBattlenetLink({
    userId,
    bnetSub,
    battleTag,
    region = 'eu',
    accessTokenEnc,
    refreshTokenEnc,
    expiresAt
  }) {
    db.prepare(`
      INSERT INTO battlenet_links (
        user_id, bnet_sub, battle_tag, region, access_token_enc, refresh_token_enc, expires_at, linked_at, last_sync_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        bnet_sub = excluded.bnet_sub,
        battle_tag = excluded.battle_tag,
        region = excluded.region,
        access_token_enc = excluded.access_token_enc,
        refresh_token_enc = excluded.refresh_token_enc,
        expires_at = excluded.expires_at,
        last_sync_at = datetime('now')
    `).run(userId, bnetSub, battleTag || null, region, accessTokenEnc, refreshTokenEnc || null, expiresAt || null);
  },

  touchBattlenetSync(userId) {
    db.prepare(`UPDATE battlenet_links SET last_sync_at = datetime('now') WHERE user_id = ?`).run(userId);
  },

  deleteBattlenetLink(userId) {
    db.prepare('DELETE FROM battlenet_leaderboard_chars WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM battlenet_links WHERE user_id = ?').run(userId);
  },

  setBattlenetLeaderboardShare(userId, enabled) {
    db.prepare('UPDATE battlenet_links SET share_on_leaderboard = ? WHERE user_id = ?')
      .run(enabled ? 1 : 0, userId);
  },

  isBattlenetLeaderboardShareEnabled(userId) {
    const row = db.prepare('SELECT share_on_leaderboard FROM battlenet_links WHERE user_id = ?').get(userId);
    return Boolean(row?.share_on_leaderboard);
  },

  clearBattlenetLeaderboardChars(userId) {
    db.prepare('DELETE FROM battlenet_leaderboard_chars WHERE user_id = ?').run(userId);
  },

  replaceBattlenetLeaderboardChars(userId, chars) {
    const del = db.prepare('DELETE FROM battlenet_leaderboard_chars WHERE user_id = ?');
    const ins = db.prepare('INSERT INTO battlenet_leaderboard_chars (user_id, name, realm_slug) VALUES (?, ?, ?)');
    const tx = db.transaction((uid, list) => {
      del.run(uid);
      for (const char of list || []) {
        const name = String(char?.name || '').trim();
        const realm = String(char?.realm_slug || char?.realmSlug || '').trim();
        if (!name || !realm) continue;
        ins.run(uid, name, realm);
      }
    });
    tx(userId, chars);
  },

  getPublicBattletagRows() {
    return db.prepare(`
      SELECT c.name, c.realm_slug, b.battle_tag
      FROM battlenet_leaderboard_chars c
      JOIN battlenet_links b ON b.user_id = c.user_id
      WHERE b.share_on_leaderboard = 1
        AND b.battle_tag IS NOT NULL
        AND TRIM(b.battle_tag) != ''
    `).all();
  },

  VERIFIED_CHARACTERS_PER_USER_MAX,

  getVerifiedCharactersByUserId(userId) {
    return db.prepare(`
      SELECT * FROM verified_characters WHERE user_id = ? ORDER BY verified_at ASC, id ASC
    `).all(userId);
  },

  resolveMainVerifiedCharacterId(userId) {
    const row = db.prepare('SELECT main_verified_character_id FROM users WHERE id = ?').get(userId);
    const mainId = row?.main_verified_character_id;
    if (mainId && db.prepare('SELECT 1 FROM verified_characters WHERE id = ? AND user_id = ?').get(mainId, userId)) {
      return mainId;
    }
    const best = db.prepare(`
      SELECT id FROM verified_characters WHERE user_id = ?
      ORDER BY COALESCE(score_at_verify, -1) DESC, verified_at ASC, id ASC
      LIMIT 1
    `).get(userId);
    return best?.id || null;
  },

  /** Subquery: one display character per user (main, else best Rio score, else oldest). */
  displayVerifiedCharacterIdSql(userIdExpr) {
    return `(
      SELECT vc.id FROM verified_characters vc
      WHERE vc.user_id = ${userIdExpr}
      ORDER BY
        CASE WHEN vc.id = (SELECT u.main_verified_character_id FROM users u WHERE u.id = ${userIdExpr}) THEN 0 ELSE 1 END,
        COALESCE(vc.score_at_verify, -1) DESC,
        vc.verified_at ASC,
        vc.id ASC
      LIMIT 1
    )`;
  },

  setMainVerifiedCharacterId(userId, charId) {
    if (!db.prepare('SELECT 1 FROM verified_characters WHERE id = ? AND user_id = ?').get(charId, userId)) {
      return false;
    }
    db.prepare('UPDATE users SET main_verified_character_id = ? WHERE id = ?').run(charId, userId);
    return true;
  },

  /** Primary verified character (user-selected main, else oldest) — messaging labels and legacy callers. */
  getVerifiedCharacterByUserId(userId) {
    const mainId = module.exports.resolveMainVerifiedCharacterId(userId);
    if (mainId) {
      return db.prepare('SELECT * FROM verified_characters WHERE id = ? AND user_id = ?').get(mainId, userId);
    }
    return null;
  },

  userHasVerifiedCharacter(userId) {
    return Boolean(db.prepare('SELECT 1 FROM verified_characters WHERE user_id = ? LIMIT 1').get(userId));
  },

  countVerifiedCharactersByUserId(userId) {
    return db.prepare('SELECT COUNT(*) AS c FROM verified_characters WHERE user_id = ?').get(userId).c;
  },

  getVerifiedCharacterById(id) {
    return db.prepare('SELECT * FROM verified_characters WHERE id = ?').get(id);
  },

  getVerifiedCharacterForUser(id, userId) {
    return db.prepare('SELECT * FROM verified_characters WHERE id = ? AND user_id = ?').get(id, userId);
  },

  getVerifiedCharacterByKey(name, realmSlug) {
    return db.prepare('SELECT * FROM verified_characters WHERE name = ? AND realm_slug = ?').get(name, realmSlug);
  },

  upsertVerifiedCharacter({
    userId,
    name,
    realmSlug,
    bnetCharacterId,
    boardId,
    scoreAtVerify,
    classId
  }) {
    const existing = db.prepare(`
      SELECT id FROM verified_characters WHERE user_id = ? AND name = ? AND realm_slug = ?
    `).get(userId, name, realmSlug);
    if (existing) {
      db.prepare(`
        UPDATE verified_characters
        SET bnet_character_id = ?, board_id = ?, score_at_verify = ?, class_id = COALESCE(?, class_id), verified_at = datetime('now')
        WHERE id = ?
      `).run(bnetCharacterId || null, boardId || null, scoreAtVerify ?? null, classId ?? null, existing.id);
      return existing.id;
    }
    const result = db.prepare(`
      INSERT INTO verified_characters (user_id, name, realm_slug, bnet_character_id, board_id, score_at_verify, class_id, verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(userId, name, realmSlug, bnetCharacterId || null, boardId || null, scoreAtVerify ?? null, classId ?? null);
    return Number(result.lastInsertRowid);
  },

  deleteVerifiedCharacterById(id, userId) {
    return db.prepare('DELETE FROM verified_characters WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;
  },

  deleteVerifiedCharacterByUserId(userId) {
    db.prepare('DELETE FROM verified_characters WHERE user_id = ?').run(userId);
  },

  getAllVerifiedCharacters() {
    return db.prepare(`
      SELECT v.*, u.username
      FROM verified_characters v
      JOIN users u ON u.id = v.user_id
      ORDER BY v.verified_at DESC
    `).all();
  },

  getAvailabilityByVerifiedCharacterId(verifiedCharacterId) {
    return db.prepare(`
      SELECT day_of_week, start_time, end_time, timezone, updated_at
      FROM player_availability
      WHERE verified_character_id = ?
      ORDER BY day_of_week ASC
    `).all(verifiedCharacterId);
  },

  getAvailabilityTimezoneForCharacter(verifiedCharacterId) {
    const row = db.prepare(`
      SELECT timezone FROM player_availability WHERE verified_character_id = ? LIMIT 1
    `).get(verifiedCharacterId);
    return row?.timezone || null;
  },

  deleteAvailabilityByUserId(userId) {
    const charIds = db.prepare('SELECT id FROM verified_characters WHERE user_id = ?').all(userId).map((r) => r.id);
    if (!charIds.length) return;
    const placeholders = charIds.map(() => '?').join(',');
    db.prepare(`DELETE FROM player_availability WHERE verified_character_id IN (${placeholders})`).run(...charIds);
    db.prepare(`DELETE FROM user_availability_prefs WHERE verified_character_id IN (${placeholders})`).run(...charIds);
  },

  getAvailabilityPrefsByVerifiedCharacterId(verifiedCharacterId) {
    const row = db.prepare(`
      SELECT note, activity_type FROM user_availability_prefs WHERE verified_character_id = ?
    `).get(verifiedCharacterId);
    return row || { note: null, activity_type: null };
  },

  clearAvailabilityForCharacter(verifiedCharacterId) {
    const clear = db.transaction((charId) => {
      db.prepare('DELETE FROM player_availability WHERE verified_character_id = ?').run(charId);
      db.prepare('DELETE FROM user_availability_prefs WHERE verified_character_id = ?').run(charId);
      const owner = db.prepare('SELECT user_id FROM verified_characters WHERE id = ?').get(charId);
      if (owner) {
        db.prepare(`
          INSERT INTO lfg_browse_dismissed (user_id, verified_character_id)
          VALUES (?, ?)
          ON CONFLICT(user_id, verified_character_id) DO NOTHING
        `).run(owner.user_id, charId);
      }
    });
    clear(verifiedCharacterId);
  },

  replaceAvailabilityForCharacter(verifiedCharacterId, slots, timezone = 'Europe/Paris', prefs = null) {
    if (!slots?.length) {
      this.clearAvailabilityForCharacter(verifiedCharacterId);
      return;
    }
    const replace = db.transaction((charId, list, tz, meta) => {
      db.prepare('DELETE FROM player_availability WHERE verified_character_id = ?').run(charId);
      const insert = db.prepare(`
        INSERT INTO player_availability (verified_character_id, day_of_week, start_time, end_time, timezone, updated_at)
        VALUES (?, ?, ?, ?, ?, datetime('now'))
      `);
      for (const slot of list) {
        insert.run(charId, slot.day_of_week, slot.start_time, slot.end_time, tz);
      }
      if (meta) {
        db.prepare(`
          INSERT INTO user_availability_prefs (verified_character_id, note, activity_type, updated_at)
          VALUES (?, ?, ?, datetime('now'))
          ON CONFLICT(verified_character_id) DO UPDATE SET
            note = excluded.note,
            activity_type = excluded.activity_type,
            updated_at = datetime('now')
        `).run(charId, meta.note || null, meta.activityType || null);
      }
      if (list.length > 0) {
        const owner = db.prepare('SELECT user_id FROM verified_characters WHERE id = ?').get(charId);
        if (owner) {
          db.prepare('DELETE FROM lfg_browse_dismissed WHERE user_id = ? AND verified_character_id = ?')
            .run(owner.user_id, charId);
        }
      }
    });
    replace(verifiedCharacterId, slots, timezone, prefs);
  },

  getVerifiedPlayersWithAvailability() {
    const verified = db.prepare(`
      SELECT v.id AS verified_character_id, v.user_id, v.name, v.realm_slug, v.board_id, v.class_id,
        v.score_at_verify, v.verified_at, u.username, u.profile_image
      FROM verified_characters v
      JOIN users u ON u.id = v.user_id
      ORDER BY v.name COLLATE NOCASE ASC, v.id ASC
    `).all();

    const slots = db.prepare(`
      SELECT verified_character_id, day_of_week, start_time, end_time, timezone, updated_at
      FROM player_availability
      ORDER BY verified_character_id ASC, day_of_week ASC
    `).all();

    const prefsRows = db.prepare(`
      SELECT verified_character_id, note, activity_type FROM user_availability_prefs
    `).all();

    const slotsByChar = new Map();
    for (const slot of slots) {
      if (!slotsByChar.has(slot.verified_character_id)) slotsByChar.set(slot.verified_character_id, []);
      slotsByChar.get(slot.verified_character_id).push(slot);
    }

    const prefsByChar = new Map(prefsRows.map((p) => [p.verified_character_id, p]));

    return verified.map((row) => {
      const charSlots = slotsByChar.get(row.verified_character_id) || [];
      const charPrefs = prefsByChar.get(row.verified_character_id);
      return {
        ...row,
        availability: charSlots,
        timezone: charSlots[0]?.timezone || null,
        availability_note: charPrefs?.note || null,
        activity_type: charPrefs?.activity_type || null
      };
    });
  },

  purgeExpiredAuthChallenges() {
    db.prepare(`DELETE FROM auth_challenges WHERE datetime(expires_at) <= datetime('now')`).run();
  },

  createAuthChallenge(id, userId, type, payload, expiresAt) {
    this.purgeExpiredAuthChallenges();
    db.prepare(`
      INSERT INTO auth_challenges (id, user_id, type, payload_json, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, userId || null, type, JSON.stringify(payload || {}), expiresAt);
    return id;
  },

  getAuthChallenge(id) {
    this.purgeExpiredAuthChallenges();
    const row = db.prepare(`
      SELECT id, user_id, type, payload_json, expires_at
      FROM auth_challenges WHERE id = ?
    `).get(id);
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      this.deleteAuthChallenge(id);
      return null;
    }
    return {
      ...row,
      payload: JSON.parse(row.payload_json || '{}')
    };
  },

  deleteAuthChallenge(id) {
    db.prepare('DELETE FROM auth_challenges WHERE id = ?').run(id);
  },

  getUserTotp(userId) {
    return db.prepare(`
      SELECT user_id, secret_encrypted, enabled_at, backup_codes_json
      FROM user_totp WHERE user_id = ?
    `).get(userId);
  },

  upsertPendingTotpSecret(userId, secretEncrypted) {
    db.prepare(`
      INSERT INTO user_totp (user_id, secret_encrypted, enabled_at, backup_codes_json)
      VALUES (?, ?, NULL, NULL)
      ON CONFLICT(user_id) DO UPDATE SET
        secret_encrypted = excluded.secret_encrypted,
        enabled_at = NULL,
        backup_codes_json = NULL
    `).run(userId, secretEncrypted);
  },

  enableUserTotp(userId, backupHashes) {
    db.prepare(`
      UPDATE user_totp
      SET enabled_at = datetime('now'),
          backup_codes_json = ?
      WHERE user_id = ?
    `).run(JSON.stringify(backupHashes || []), userId);
  },

  updateTotpBackupCodes(userId, backupHashes) {
    db.prepare(`
      UPDATE user_totp SET backup_codes_json = ? WHERE user_id = ?
    `).run(JSON.stringify(backupHashes || []), userId);
  },

  disableUserTotp(userId) {
    db.prepare('DELETE FROM user_totp WHERE user_id = ?').run(userId);
  },

  countUserPasskeys(userId) {
    return db.prepare('SELECT COUNT(*) AS c FROM user_passkeys WHERE user_id = ?').get(userId).c;
  },

  listUserPasskeys(userId) {
    return db.prepare(`
      SELECT id, user_id, credential_id, device_name, transports, created_at, last_used_at, counter
      FROM user_passkeys WHERE user_id = ?
      ORDER BY datetime(created_at) DESC
    `).all(userId);
  },

  getPasskeyByCredentialId(credentialId) {
    return db.prepare(`
      SELECT id, user_id, credential_id, public_key, counter, device_name, transports, created_at, last_used_at
      FROM user_passkeys WHERE credential_id = ?
    `).get(credentialId);
  },

  insertUserPasskey(userId, data) {
    const info = db.prepare(`
      INSERT INTO user_passkeys (user_id, credential_id, public_key, counter, device_name, transports)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      data.credentialId,
      data.publicKey,
      data.counter || 0,
      data.deviceName || null,
      data.transports ? JSON.stringify(data.transports) : null
    );
    return info.lastInsertRowid;
  },

  updatePasskeyCounter(id, counter) {
    db.prepare(`
      UPDATE user_passkeys
      SET counter = ?, last_used_at = datetime('now')
      WHERE id = ?
    `).run(counter, id);
  },

  deleteUserPasskey(id, userId) {
    return db.prepare('DELETE FROM user_passkeys WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;
  },

  insertPrivateMessage(senderId, recipientId, body, media = null) {
    const mediaFilename = media?.filename || null;
    const mediaMime = media?.mime || null;
    const mediaKind = media?.kind || null;
    const mediaSize = Number.isFinite(Number(media?.size)) ? Number(media.size) : null;
    const mediaEphemeral = media?.ephemeral ? 1 : 0;
    const info = db.prepare(`
      INSERT INTO private_messages (
        sender_id, recipient_id, body,
        media_filename, media_mime, media_kind, media_size, media_ephemeral
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      senderId,
      recipientId,
      body ?? '',
      mediaFilename,
      mediaMime,
      mediaKind,
      mediaSize,
      mediaEphemeral
    );
    return db.prepare('SELECT * FROM private_messages WHERE id = ?').get(info.lastInsertRowid);
  },

  getPmMediaView(messageId, userId) {
    return db.prepare(`
      SELECT message_id, user_id, first_viewed_at
      FROM private_message_media_views
      WHERE message_id = ? AND user_id = ?
    `).get(messageId, userId) || null;
  },

  recordPmMediaView(messageId, userId) {
    db.prepare(`
      INSERT OR IGNORE INTO private_message_media_views (message_id, user_id, first_viewed_at)
      VALUES (?, ?, datetime('now'))
    `).run(messageId, userId);
    return module.exports.getPmMediaView(messageId, userId);
  },

  getPrivateMessageById(messageId) {
    return db.prepare('SELECT * FROM private_messages WHERE id = ?').get(messageId) || null;
  },

  getPrivateMessageConversationPref(userId, otherUserId) {
    return db.prepare(`
      SELECT user_id, other_user_id, cleared_before_id, is_archived, updated_at
      FROM private_message_conversation_prefs
      WHERE user_id = ? AND other_user_id = ?
    `).get(userId, otherUserId) || null;
  },

  getPrivateMessageClearedBeforeId(userId, otherUserId) {
    const row = module.exports.getPrivateMessageConversationPref(userId, otherUserId);
    return Number(row?.cleared_before_id) || 0;
  },

  isPrivateMessageConversationArchived(userId, otherUserId) {
    const row = module.exports.getPrivateMessageConversationPref(userId, otherUserId);
    return Boolean(row?.is_archived);
  },

  clearPrivateConversationForUser(userId, otherUserId) {
    const maxRow = db.prepare(`
      SELECT MAX(id) AS max_id
      FROM private_messages
      WHERE (sender_id = ? AND recipient_id = ?)
         OR (sender_id = ? AND recipient_id = ?)
    `).get(userId, otherUserId, otherUserId, userId);
    const maxId = Number(maxRow?.max_id) || 0;
    const existing = module.exports.getPrivateMessageConversationPref(userId, otherUserId);
    const clearedBefore = Math.max(Number(existing?.cleared_before_id) || 0, maxId);
    const archived = existing?.is_archived ? 1 : 0;

    if (maxId >= 1) {
      db.prepare(`
        UPDATE private_messages
        SET read_at = datetime('now')
        WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL AND id <= ?
      `).run(userId, otherUserId, maxId);
    }

    db.prepare(`
      INSERT INTO private_message_conversation_prefs (user_id, other_user_id, cleared_before_id, is_archived, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id, other_user_id) DO UPDATE SET
        cleared_before_id = excluded.cleared_before_id,
        updated_at = datetime('now')
    `).run(userId, otherUserId, clearedBefore, archived);

    return { clearedBeforeId: clearedBefore, cleared: true };
  },

  setPrivateMessageConversationArchived(userId, otherUserId, archived) {
    const flag = archived ? 1 : 0;
    db.prepare(`
      INSERT INTO private_message_conversation_prefs (user_id, other_user_id, cleared_before_id, is_archived, updated_at)
      VALUES (?, ?, 0, ?, datetime('now'))
      ON CONFLICT(user_id, other_user_id) DO UPDATE SET
        is_archived = excluded.is_archived,
        updated_at = datetime('now')
    `).run(userId, otherUserId, flag);
    return Boolean(flag);
  },



  userHasPmArchiveCode(userId) {
    const row = db.prepare('SELECT pm_archive_code_hash FROM users WHERE id = ?').get(userId);
    return Boolean(row && row.pm_archive_code_hash);
  },

  getPmArchiveCodeHash(userId) {
    const row = db.prepare('SELECT pm_archive_code_hash FROM users WHERE id = ?').get(userId);
    return row?.pm_archive_code_hash || null;
  },

  setPmArchiveCodeHash(userId, hash) {
    return db.prepare('UPDATE users SET pm_archive_code_hash = ? WHERE id = ?').run(hash, userId).changes > 0;
  },

  clearPmArchiveCodeHash(userId) {
    return db.prepare('UPDATE users SET pm_archive_code_hash = NULL WHERE id = ?').run(userId).changes > 0;
  },

  isPrivateMessageHiddenForUser(userId, messageId) {
    return Boolean(db.prepare(`
      SELECT 1 FROM private_message_hidden
      WHERE user_id = ? AND message_id = ?
      LIMIT 1
    `).get(userId, messageId));
  },

  hidePrivateMessageForUser(userId, messageId) {
    const row = module.exports.getPrivateMessageById(messageId);
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.sender_id !== userId && row.recipient_id !== userId) {
      return { ok: false, reason: 'forbidden' };
    }
    // Mark as read for recipient so badge does not keep a ghost unread.
    if (row.recipient_id === userId && !row.read_at) {
      db.prepare(`
        UPDATE private_messages
        SET read_at = datetime('now')
        WHERE id = ? AND recipient_id = ? AND read_at IS NULL
      `).run(messageId, userId);
    }
    db.prepare(`
      INSERT INTO private_message_hidden (user_id, message_id)
      VALUES (?, ?)
      ON CONFLICT(user_id, message_id) DO NOTHING
    `).run(userId, messageId);
    return { ok: true, messageId };
  },

  /**
   * Full private thread for the viewer (no message cap).
   * Chronological order (oldest → newest). Respects local clear + soft-hide.
   */
  getPrivateThread(userId, otherUserId) {
    const clearedBefore = module.exports.getPrivateMessageClearedBeforeId(userId, otherUserId);
    return db.prepare(`
      SELECT m.id, m.sender_id, m.recipient_id, m.body, m.created_at, m.read_at,
        m.media_filename, m.media_mime, m.media_kind, m.media_size, m.media_ephemeral,
        s.username AS sender_username,
        r.username AS recipient_username
      FROM private_messages m
      JOIN users s ON s.id = m.sender_id
      JOIN users r ON r.id = m.recipient_id
      LEFT JOIN private_message_hidden h
        ON h.user_id = ? AND h.message_id = m.id
      WHERE ((m.sender_id = ? AND m.recipient_id = ?)
         OR (m.sender_id = ? AND m.recipient_id = ?))
        AND m.id > ?
        AND h.message_id IS NULL
      ORDER BY m.created_at ASC, m.id ASC
    `).all(userId, userId, otherUserId, otherUserId, userId, clearedBefore);
  },

  /**
   * Full conversation history for admin moderation (ignores per-user clear / archive prefs).
   * No practical cap — long threads (e.g. 700+) were truncated at LIMIT 500 (oldest first),
   * which hid everything after ~1 Aug on busy chats.
   */
  getAdminPrivateThread(userA, userB) {
    return db.prepare(`
      SELECT m.id, m.sender_id, m.recipient_id, m.body, m.created_at, m.read_at,
        m.media_filename, m.media_mime, m.media_kind, m.media_size, m.media_ephemeral,
        s.username AS sender_username,
        r.username AS recipient_username
      FROM private_messages m
      JOIN users s ON s.id = m.sender_id
      JOIN users r ON r.id = m.recipient_id
      WHERE (m.sender_id = ? AND m.recipient_id = ?)
         OR (m.sender_id = ? AND m.recipient_id = ?)
      ORDER BY m.created_at ASC, m.id ASC
    `).all(userA, userB, userB, userA);
  },

  getAdminConversationPrefs(userA, userB) {
    const rows = db.prepare(`
      SELECT user_id, other_user_id, cleared_before_id, is_archived, updated_at
      FROM private_message_conversation_prefs
      WHERE (user_id = ? AND other_user_id = ?)
         OR (user_id = ? AND other_user_id = ?)
    `).all(userA, userB, userB, userA);
    const byUser = {};
    for (const row of rows) {
      byUser[row.user_id] = row;
    }
    return byUser;
  },

  markPrivateThreadRead(readerId, otherUserId) {
    const clearedBefore = module.exports.getPrivateMessageClearedBeforeId(readerId, otherUserId);
    return db.prepare(`
      UPDATE private_messages
      SET read_at = datetime('now')
      WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL AND id > ?
    `).run(readerId, otherUserId, clearedBefore).changes;
  },

  /** Mark every unread private message for this recipient as read (main + archived). */
  markAllPrivateMessagesRead(userId) {
    return db.prepare(`
      UPDATE private_messages
      SET read_at = datetime('now')
      WHERE recipient_id = ? AND read_at IS NULL
    `).run(userId).changes;
  },

  markPrivateMessageUnread(recipientId, messageId) {
    const row = db.prepare('SELECT id, recipient_id, sender_id FROM private_messages WHERE id = ?').get(messageId);
    if (!row || row.recipient_id !== recipientId) return false;
    const clearedBefore = module.exports.getPrivateMessageClearedBeforeId(recipientId, row.sender_id);
    if (Number(row.id) <= clearedBefore) return false;
    if (module.exports.isPrivateMessageHiddenForUser(recipientId, messageId)) return false;
    return db.prepare(`
      UPDATE private_messages
      SET read_at = NULL
      WHERE id = ? AND recipient_id = ?
    `).run(messageId, recipientId).changes > 0;
  },

  countUnreadPrivateMessages(userId, { includeArchived = false, archivedOnly = false } = {}) {
    // archivedOnly: only conversations the user archived (secret inbox).
    // includeArchived (without archivedOnly): count all unread including archived.
    // default: only non-archived (main inbox badge).
    let archiveClause = 'AND COALESCE(p.is_archived, 0) = 0';
    if (archivedOnly) archiveClause = 'AND COALESCE(p.is_archived, 0) = 1';
    else if (includeArchived) archiveClause = '';

    return db.prepare(`
      SELECT COUNT(*) AS c
      FROM private_messages m
      LEFT JOIN private_message_conversation_prefs p
        ON p.user_id = m.recipient_id AND p.other_user_id = m.sender_id
      LEFT JOIN private_message_hidden h
        ON h.user_id = m.recipient_id AND h.message_id = m.id
      WHERE m.recipient_id = ?
        AND m.read_at IS NULL
        AND m.id > COALESCE(p.cleared_before_id, 0)
        ${archiveClause}
        AND h.message_id IS NULL
    `).get(userId)?.c || 0;
  },

  getUnreadPrivateMessagePreviews(userId, limit = 12, { archivedOnly = false } = {}) {
    const cap = Math.min(Math.max(Number(limit) || 12, 1), 30);
    const displayChar = module.exports.displayVerifiedCharacterIdSql('m.sender_id');
    const archiveClause = archivedOnly
      ? 'AND COALESCE(p.is_archived, 0) = 1'
      : 'AND COALESCE(p.is_archived, 0) = 0';
    const archiveClausePm = archivedOnly
      ? 'AND COALESCE(pp.is_archived, 0) = 1'
      : 'AND COALESCE(pp.is_archived, 0) = 0';
    return db.prepare(`
      SELECT m.id, m.sender_id, m.body, m.created_at,
        m.media_kind, m.media_filename,
        s.username AS sender_username,
        v.name AS character_name,
        v.class_id AS character_class_id,
        COALESCE(p.is_archived, 0) AS is_archived
      FROM private_messages m
      JOIN users s ON s.id = m.sender_id
      LEFT JOIN verified_characters v ON v.id = ${displayChar}
      LEFT JOIN private_message_conversation_prefs p
        ON p.user_id = m.recipient_id AND p.other_user_id = m.sender_id
      LEFT JOIN private_message_hidden h
        ON h.user_id = m.recipient_id AND h.message_id = m.id
      WHERE m.recipient_id = ? AND m.read_at IS NULL
        AND m.id > COALESCE(p.cleared_before_id, 0)
        ${archiveClause}
        AND h.message_id IS NULL
        AND m.id IN (
          SELECT MAX(pm.id) FROM private_messages pm
          LEFT JOIN private_message_conversation_prefs pp
            ON pp.user_id = pm.recipient_id AND pp.other_user_id = pm.sender_id
          LEFT JOIN private_message_hidden hh
            ON hh.user_id = pm.recipient_id AND hh.message_id = pm.id
          WHERE pm.recipient_id = ? AND pm.read_at IS NULL
            AND pm.id > COALESCE(pp.cleared_before_id, 0)
            ${archiveClausePm}
            AND hh.message_id IS NULL
          GROUP BY pm.sender_id
        )
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ?
    `).all(userId, userId, cap);
  },

  getPrivateMessageConversationPreviews(userId, limit = 20, { archived = false } = {}) {
    const cap = Math.min(Math.max(Number(limit) || 20, 1), 40);
    const blocked = module.exports.getBlockedUserIdsForViewer(userId);
    const displayChar = module.exports.displayVerifiedCharacterIdSql('t.other_user_id');
    const archivedFlag = archived ? 1 : 0;
    const rows = db.prepare(`
      SELECT
        m.id,
        m.sender_id,
        m.recipient_id,
        m.body,
        m.created_at,
        m.media_kind,
        m.media_filename,
        t.other_user_id,
        u.username AS other_username,
        v.name AS character_name,
        v.class_id AS character_class_id,
        COALESCE(unread.unread_count, 0) AS unread_count,
        COALESCE(pref.is_archived, 0) AS is_archived
      FROM (
        SELECT
          CASE WHEN m.sender_id = ? THEN m.recipient_id ELSE m.sender_id END AS other_user_id,
          MAX(m.id) AS last_id
        FROM private_messages m
        LEFT JOIN private_message_conversation_prefs p
          ON p.user_id = ?
         AND p.other_user_id = CASE WHEN m.sender_id = ? THEN m.recipient_id ELSE m.sender_id END
        LEFT JOIN private_message_hidden h
          ON h.user_id = ? AND h.message_id = m.id
        WHERE (m.sender_id = ? OR m.recipient_id = ?)
          AND m.id > COALESCE(p.cleared_before_id, 0)
          AND h.message_id IS NULL
        GROUP BY CASE WHEN m.sender_id = ? THEN m.recipient_id ELSE m.sender_id END
      ) t
      JOIN private_messages m ON m.id = t.last_id
      JOIN users u ON u.id = t.other_user_id
      LEFT JOIN verified_characters v ON v.id = ${displayChar}
      LEFT JOIN private_message_conversation_prefs pref
        ON pref.user_id = ? AND pref.other_user_id = t.other_user_id
      LEFT JOIN (
        SELECT pm.sender_id AS sender_id, COUNT(*) AS unread_count
        FROM private_messages pm
        LEFT JOIN private_message_conversation_prefs pp
          ON pp.user_id = pm.recipient_id AND pp.other_user_id = pm.sender_id
        LEFT JOIN private_message_hidden hh
          ON hh.user_id = pm.recipient_id AND hh.message_id = pm.id
        WHERE pm.recipient_id = ? AND pm.read_at IS NULL
          AND pm.id > COALESCE(pp.cleared_before_id, 0)
          AND hh.message_id IS NULL
        GROUP BY pm.sender_id
      ) unread ON unread.sender_id = t.other_user_id
      WHERE COALESCE(pref.is_archived, 0) = ?
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ?
    `).all(
      userId, // CASE other_user_id
      userId, // prefs p.user_id
      userId, // CASE in prefs join
      userId, // hidden h.user_id
      userId, // sender/recipient where
      userId, // sender/recipient where
      userId, // GROUP BY CASE
      userId, // pref.user_id
      userId, // unread recipient
      archivedFlag,
      cap
    );
    return rows.filter((row) => !blocked.has(row.other_user_id));
  },

  userHasPublishedAvailability(userId) {
    return Boolean(db.prepare(`
      SELECT 1
      FROM player_availability pa
      INNER JOIN verified_characters v ON v.id = pa.verified_character_id
      WHERE v.user_id = ?
      LIMIT 1
    `).get(userId));
  },

  getAdminPrivateMessageStats() {
    const total = db.prepare('SELECT COUNT(*) AS c FROM private_messages').get()?.c || 0;
    const unread = db.prepare('SELECT COUNT(*) AS c FROM private_messages WHERE read_at IS NULL').get()?.c || 0;
    const threads = db.prepare(`
      SELECT COUNT(*) AS c FROM (
        SELECT 1 FROM private_messages
        GROUP BY
          CASE WHEN sender_id < recipient_id THEN sender_id ELSE recipient_id END,
          CASE WHEN sender_id < recipient_id THEN recipient_id ELSE sender_id END
      )
    `).get()?.c || 0;
    return { total, unread, threads };
  },

  getAdminPrivateMessageRows(limit = 200) {
    const cap = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const senderChar = module.exports.displayVerifiedCharacterIdSql('m.sender_id');
    const recipientChar = module.exports.displayVerifiedCharacterIdSql('m.recipient_id');
    return db.prepare(`
      SELECT m.id, m.sender_id, m.recipient_id, m.body, m.created_at, m.read_at,
        m.media_filename, m.media_mime, m.media_kind, m.media_size,
        s.username AS sender_username,
        r.username AS recipient_username,
        vs.name AS sender_character,
        vs.class_id AS sender_class_id,
        vr.name AS recipient_character,
        vr.class_id AS recipient_class_id
      FROM private_messages m
      JOIN users s ON s.id = m.sender_id
      JOIN users r ON r.id = m.recipient_id
      LEFT JOIN verified_characters vs ON vs.id = ${senderChar}
      LEFT JOIN verified_characters vr ON vr.id = ${recipientChar}
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ?
    `).all(cap);
  },

  getAdminPrivateMessageThreads(limit = 80) {
    const cap = Math.min(Math.max(Number(limit) || 80, 1), 200);
    const senderChar = module.exports.displayVerifiedCharacterIdSql('m.sender_id');
    const recipientChar = module.exports.displayVerifiedCharacterIdSql('m.recipient_id');
    return db.prepare(`
      SELECT m.id, m.sender_id, m.recipient_id, m.body, m.created_at, m.read_at,
        m.media_filename, m.media_mime, m.media_kind, m.media_size,
        s.username AS sender_username,
        r.username AS recipient_username,
        vs.name AS sender_character,
        vs.class_id AS sender_class_id,
        vr.name AS recipient_character,
        vr.class_id AS recipient_class_id,
        t.message_count,
        t.unread_count,
        t.media_count,
        COALESCE(pref_a.is_archived, 0) AS archived_by_a,
        COALESCE(pref_b.is_archived, 0) AS archived_by_b
      FROM private_messages m
      JOIN users s ON s.id = m.sender_id
      JOIN users r ON r.id = m.recipient_id
      LEFT JOIN verified_characters vs ON vs.id = ${senderChar}
      LEFT JOIN verified_characters vr ON vr.id = ${recipientChar}
      JOIN (
        SELECT
          CASE WHEN sender_id < recipient_id THEN sender_id ELSE recipient_id END AS user_a,
          CASE WHEN sender_id < recipient_id THEN recipient_id ELSE sender_id END AS user_b,
          MAX(id) AS last_id,
          COUNT(*) AS message_count,
          SUM(CASE WHEN read_at IS NULL THEN 1 ELSE 0 END) AS unread_count,
          SUM(CASE WHEN media_filename IS NOT NULL AND media_filename != '' THEN 1 ELSE 0 END) AS media_count
        FROM private_messages
        GROUP BY user_a, user_b
      ) t ON m.id = t.last_id
      LEFT JOIN private_message_conversation_prefs pref_a
        ON pref_a.user_id = t.user_a AND pref_a.other_user_id = t.user_b
      LEFT JOIN private_message_conversation_prefs pref_b
        ON pref_b.user_id = t.user_b AND pref_b.other_user_id = t.user_a
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ?
    `).all(cap);
  },

  blockUser(blockerId, blockedId) {
    if (blockerId === blockedId) throw new Error('You cannot block yourself.');
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(blockedId);
    if (!target) throw new Error('User not found.');
    db.prepare(`
      INSERT INTO user_blocks (blocker_id, blocked_id)
      VALUES (?, ?)
      ON CONFLICT(blocker_id, blocked_id) DO NOTHING
    `).run(blockerId, blockedId);
    return true;
  },

  unblockUser(blockerId, blockedId) {
    return db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?')
      .run(blockerId, blockedId).changes > 0;
  },

  isUserBlocked(blockerId, blockedId) {
    return Boolean(db.prepare(`
      SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ? LIMIT 1
    `).get(blockerId, blockedId));
  },

  areUsersBlocked(userA, userB) {
    if (!userA || !userB || userA === userB) return false;
    return Boolean(db.prepare(`
      SELECT 1 FROM user_blocks
      WHERE (blocker_id = ? AND blocked_id = ?)
         OR (blocker_id = ? AND blocked_id = ?)
      LIMIT 1
    `).get(userA, userB, userB, userA));
  },

  getBlockedUserIdsForViewer(viewerId) {
    const rows = db.prepare(`
      SELECT blocked_id AS id FROM user_blocks WHERE blocker_id = ?
      UNION
      SELECT blocker_id AS id FROM user_blocks WHERE blocked_id = ?
    `).all(viewerId, viewerId);
    return new Set(rows.map((r) => r.id));
  },

  listBlockedUsers(blockerId) {
    return db.prepare(`
      SELECT b.blocked_id AS user_id, b.created_at,
        u.username,
        v.name AS character_name,
        v.realm_slug
      FROM user_blocks b
      JOIN users u ON u.id = b.blocked_id
      LEFT JOIN verified_characters v ON v.user_id = b.blocked_id
      WHERE b.blocker_id = ?
      ORDER BY b.created_at DESC, b.blocked_id DESC
    `).all(blockerId);
  },

  getAdminPrivateMessagesForUser(userId, limit = 120) {
    const cap = Math.min(Math.max(Number(limit) || 120, 1), 300);
    const senderChar = module.exports.displayVerifiedCharacterIdSql('m.sender_id');
    const recipientChar = module.exports.displayVerifiedCharacterIdSql('m.recipient_id');
    return db.prepare(`
      SELECT m.id, m.sender_id, m.recipient_id, m.body, m.created_at, m.read_at,
        m.media_filename, m.media_mime, m.media_kind, m.media_size,
        s.username AS sender_username,
        r.username AS recipient_username,
        vs.name AS sender_character,
        vs.class_id AS sender_class_id,
        vr.name AS recipient_character,
        vr.class_id AS recipient_class_id
      FROM private_messages m
      JOIN users s ON s.id = m.sender_id
      JOIN users r ON r.id = m.recipient_id
      LEFT JOIN verified_characters vs ON vs.id = ${senderChar}
      LEFT JOIN verified_characters vr ON vr.id = ${recipientChar}
      WHERE m.sender_id = ? OR m.recipient_id = ?
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ?
    `).all(userId, userId, cap);
  },

  createLfgListing(userId, verifiedCharacterId, message, filtersJson) {
    const info = db.prepare(`
      INSERT INTO lfg_listings (user_id, verified_character_id, message, filters_json)
      VALUES (?, ?, ?, ?)
    `).run(userId, verifiedCharacterId, message, filtersJson);
    return Number(info.lastInsertRowid);
  },

  listLfgListings(limit = 60) {
    const cap = Math.min(Math.max(Number(limit) || 60, 1), 120);
    return db.prepare(`
      SELECT l.id, l.user_id, l.verified_character_id, l.message, l.filters_json, l.created_at,
        u.username,
        v.name AS character_name,
        v.realm_slug AS character_realm_slug,
        v.board_id AS character_board_id,
        v.class_id AS character_class_id
      FROM lfg_listings l
      JOIN users u ON u.id = l.user_id
      LEFT JOIN verified_characters v ON v.id = l.verified_character_id
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ?
    `).all(cap);
  },

  getLfgListingById(id) {
    return db.prepare(`
      SELECT l.id, l.user_id, l.verified_character_id, l.message, l.filters_json, l.created_at,
        u.username,
        v.name AS character_name,
        v.realm_slug AS character_realm_slug,
        v.board_id AS character_board_id,
        v.class_id AS character_class_id
      FROM lfg_listings l
      JOIN users u ON u.id = l.user_id
      LEFT JOIN verified_characters v ON v.id = l.verified_character_id
      WHERE l.id = ?
    `).get(id);
  },

  deleteLfgListing(id, userId) {
    return db.prepare('DELETE FROM lfg_listings WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;
  },

  dismissLfgBrowseCharacter(userId, verifiedCharacterId) {
    db.prepare(`
      INSERT INTO lfg_browse_dismissed (user_id, verified_character_id)
      VALUES (?, ?)
      ON CONFLICT(user_id, verified_character_id) DO NOTHING
    `).run(userId, verifiedCharacterId);
  },

  getDismissedLfgBrowseCharacterIds(userId) {
    return db.prepare(`
      SELECT verified_character_id FROM lfg_browse_dismissed WHERE user_id = ?
    `).all(userId).map((row) => row.verified_character_id);
  },

  dismissNotifications(userId, notificationIds) {
    const ids = [...new Set((notificationIds || []).map(String).filter(Boolean))];
    if (!ids.length) return;
    const stmt = db.prepare(`
      INSERT INTO user_dismissed_notifications (user_id, notification_id)
      VALUES (?, ?)
      ON CONFLICT(user_id, notification_id) DO NOTHING
    `);
    const tx = db.transaction((list) => {
      for (const id of list) stmt.run(userId, id);
    });
    tx(ids);
  },

  getDismissedNotificationIds(userId) {
    return db.prepare(`
      SELECT notification_id FROM user_dismissed_notifications WHERE user_id = ?
    `).all(userId).map((row) => row.notification_id);
  }
};
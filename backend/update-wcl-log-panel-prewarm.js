const fs = require('fs');
const path = require('path');
const { isWclRateLimited, fetchWclRateLimitData } = require('../lib/wcl-rate-limit');
const { runWithWclUsageSource } = require('../lib/wcl-api-usage');

/**
 * Lean WCL Log Panel Pre-warm script (controlled)
 *
 * - Uses prepareLogPanelTimedRunsLean (cheap, limited to ~8 runs per player)
 * - Processes ONE player per execution (cycles via state file)
 * - Hard stop at 40% quota usage (preserves reserve for users)
 * - Tracked via usage source 'cron:prewarm-logpanel'
 *
 * Recommended cron (every 5 min):
 *   0,5,10,15,20,25,30,35,40,45,50,55 * * * * cd "$GUEZ_APP_ROOT/backend" && /usr/bin/node update-wcl-log-panel-prewarm.js >> "$GUEZ_LOG_DIR/wcl-prewarm.log" 2>&1
 *
 * This gradually pre-warms tracked friends + top leaderboard players
 * without consuming too many WCL points.
 */
const {
  fetchCharacterProfile,
  enrichBestTimedRuns
} = require('../lib/player-profile');
const { prepareLogPanelTimedRunsLean } = require('../lib/wcl-log-panel');
const { findPlayerAcrossBoards } = require('../lib/leaderboard-lookup');
const {
  resolveLogPanelClassSpec,
  logPanelClassSpecFromBoardId
} = require('../lib/log-panel-spec');

const ROOT = path.join(__dirname, '..');
const STATE_FILE = path.join(ROOT, 'data/wcl_prewarm_state.json');
const LEADERBOARD_FILES = [
  'leaderboard-monk-tank.json',
  'leaderboard-monk-heal.json',
  'leaderboard-druid-tank.json',
  'leaderboard-dh-devourer.json',
  'leaderboard-dk-unholy.json',
  'leaderboard-evoker-aug.json',
  'leaderboard-warlock-demonology.json',
  'leaderboard-shaman-heal.json'
];
const TRACKED_FRIENDS = [
  { name: 'Séquøiâ', realmSlug: 'hyjal' },
  { name: 'Guezio', realmSlug: 'voljin' },
  { name: 'Akyria', realmSlug: 'hyjal' },
  { name: 'Epiroul', realmSlug: 'hyjal' },
  { name: 'Biløute', realmSlug: 'hyjal' },
  { name: 'Epipotato', realmSlug: 'hyjal' }
];
const TOP_PER_BOARD = 6;
const LEADERBOARD_FILE_TO_BOARD_ID = {
  'leaderboard-monk-tank.json': 'monk-tank',
  'leaderboard-monk-heal.json': 'monk-heal',
  'leaderboard-druid-tank.json': 'druid-tank',
  'leaderboard-dh-devourer.json': 'dh-devourer',
  'leaderboard-dk-unholy.json': 'dk-unholy',
  'leaderboard-evoker-aug.json': 'evoker-aug',
  'leaderboard-warlock-demonology.json': 'warlock-demonology',
  'leaderboard-shaman-heal.json': 'shaman-heal'
};

function collectExtraTimedRuns(profile) {
  const seen = new Set();
  const pool = [];
  for (const run of [...(profile?.mythic_plus_best_runs || []), ...(profile?.mythic_plus_recent_runs || [])]) {
    if (run?.num_keystone_upgrades < 1 || run?.keystone_run_id == null) continue;
    const id = String(run.keystone_run_id);
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push(run);
  }
  return pool;
}

function normalizePlayerKey(name, realmSlug) {
  return `${String(name || '').toLowerCase()}|${String(realmSlug || '').toLowerCase()}`;
}

function loadQueue() {
  const queue = [];
  const seen = new Set();

  function add(name, realmSlug, source) {
    const key = normalizePlayerKey(name, realmSlug);
    if (!name || !realmSlug || seen.has(key)) return;
    seen.add(key);
    queue.push({ name, realmSlug, source });
  }

  for (const friend of TRACKED_FRIENDS) {
    add(friend.name, friend.realmSlug, 'recent-keys');
  }

  for (const file of LEADERBOARD_FILES) {
    const filePath = path.join(ROOT, file);
    if (!fs.existsSync(filePath)) continue;
    try {
      const rows = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const row of (rows || []).slice(0, TOP_PER_BOARD)) {
        add(row?.name, row?.realmSlug || row?.realm, file);
      }
    } catch {
      /* ignore corrupt leaderboard */
    }
  }

  return queue;
}

function loadState() {
  try {
    if (!fs.existsSync(STATE_FILE)) return { index: 0 };
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return {
      index: Number(parsed?.index) >= 0 ? Number(parsed.index) : 0,
      lastPlayer: parsed?.lastPlayer || null,
      lastRunAt: parsed?.lastRunAt || null
    };
  } catch {
    return { index: 0 };
  }
}

function saveState(state) {
  const dir = path.dirname(STATE_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({
    index: state.index,
    lastPlayer: state.lastPlayer,
    lastRunAt: state.lastRunAt
  }));
}

async function prewarmPlayer(entry) {
  const profile = await fetchCharacterProfile(entry.name, entry.realmSlug, { region: 'eu' });
  if (!profile?.name) {
    console.log(`⚠️  Profil introuvable: ${entry.name}-${entry.realmSlug}`);
    return false;
  }

  // Double check rapide au cas où le quota aurait bougé
  try {
    const q = await fetchWclRateLimitData({ usageSource: 'cron:prewarm-logpanel', timeoutMs: 4000 });
    if (q && q.limitPerHour > 0) {
      const r = q.pointsSpentThisHour / q.limitPerHour;
      if (r >= 0.40) {
        console.log(`⏸️  Arrêt pré-warm avant ${entry.name}: quota à ${(r*100).toFixed(1)}% (>=40%)`);
        return false;
      }
    }
  } catch {}

  const boardId = LEADERBOARD_FILE_TO_BOARD_ID[entry.source];
  const boardSpec = boardId ? logPanelClassSpecFromBoardId(boardId) : null;
  const boardMatches = findPlayerAcrossBoards(ROOT, entry.name, entry.realmSlug) || [];
  const logPanelSpec = boardSpec?.specName
    ? boardSpec
    : resolveLogPanelClassSpec(profile, boardMatches);
  const specName = logPanelSpec.specName;
  const className = logPanelSpec.className || profile.class || '';
  let timedRuns = enrichBestTimedRuns(profile.mythic_plus_best_runs || []);
  const extraTimedRuns = collectExtraTimedRuns(profile) || [];
  const player = {
    name: profile.name,
    realmSlug: entry.realmSlug,
    className
  };

  await prepareLogPanelTimedRunsLean(player, timedRuns, extraTimedRuns, specName, {
    maxRuns: 8,
    rankingsConcurrency: 1,
    insightsConcurrency: 2,
    insightsMaxPasses: 2,
    wclTimeoutMs: 15000,
    insightsTimeoutMs: 12000,
    rankingsTimeoutMs: 12000,
    metricTimeoutMs: 10000,
    abandonInsights: true,
    queueGapMs: 900
  });

  console.log(`✅ Cache WCL Lean préparé: ${profile.name} (${entry.realmSlug}) · ${specName || 'spec ?'} · source ${entry.source}`);

  // Record for daily recap
  try {
    const today = new Date().toISOString().slice(0,10);
    const prewarmFile = path.join(ROOT, 'data', `prewarm-${today}.json`);
    const fs = require('fs');
    let list = [];
    if (fs.existsSync(prewarmFile)) list = JSON.parse(fs.readFileSync(prewarmFile, 'utf8'));
    list.push({ ts: Date.now(), name: profile.name, realm: entry.realmSlug, spec: specName });
    fs.writeFileSync(prewarmFile, JSON.stringify(list, null, 2));
  } catch {}

  return true;
}

async function main() {
  // Toujours vérifier le quota avant tout pré-warm Lean
  let quota = null;
  try {
    quota = await fetchWclRateLimitData({
      usageSource: 'cron:prewarm-logpanel',
      timeoutMs: 6000
    });
  } catch (e) {
    // On continue prudemment si la vérification quota échoue
  }

  if (quota && quota.limitPerHour > 0) {
    const ratio = quota.pointsSpentThisHour / quota.limitPerHour;
    const pct = (ratio * 100).toFixed(1);
    console.log(`📊 WCL quota avant pré-warm: ${quota.pointsSpentThisHour}/${quota.limitPerHour} pts (${pct}%)`);

    if (ratio >= 0.40) {
      console.log('⏸️  40%+ du quota WCL utilisé (seuil Platinum) — préchauffe Lean STOPPÉE pour préserver la réserve utilisateurs');
      return;
    }
  }

  if (isWclRateLimited()) {
    console.log('⏸️  WCL rate limit actif — préchauffe reporté');
    return;
  }

  const queue = loadQueue();
  if (!queue.length) {
    console.log('⚠️  Aucun joueur à préchauffer');
    return;
  }

  const state = loadState();
  const index = state.index % queue.length;
  const entry = queue[index];
  state.index = (index + 1) % queue.length;
  state.lastPlayer = `${entry.name}|${entry.realmSlug}`;
  state.lastRunAt = new Date().toISOString();

  try {
    // Exécuter le pré-warm sous la source 'cron:prewarm-logpanel' pour tracking précis des pts
    await runWithWclUsageSource('cron:prewarm-logpanel', async () => {
      await prewarmPlayer(entry);
    });
  } catch (err) {
    console.error(`❌ Échec préchauffe ${entry.name}-${entry.realmSlug}:`, err?.message || err);
  } finally {
    saveState(state);
  }
}

if (require.main === module) {
  // Script activé avec protection quota (arrêt à 40% utilisé)
  main().catch((err) => {
    console.error('Erreur fatale dans le pré-warm WCL:', err);
    process.exit(1);
  });
}
#!/usr/bin/env node
/**
 * Captures a frozen /demo page payload (Rio profile + WCL metrics + LFG).
 * Run manually after meaningful profile changes; /demo serves this file only.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const DATA_DIR = path.join(ROOT, 'data');
const db = require(path.join(ROOT, 'server/db'));
const {
  fetchCharacterProfile,
  enrichBestTimedRuns,
  enrichRecentRuns,
  pickDisplayedTimedRuns,
  sortTimedRunsByRemaining
} = require(path.join(ROOT, 'lib/player-profile'));
const { applyCachedWclUrls } = require(path.join(ROOT, 'lib/wcl-run-url'));
const { applyWclPendingTimedRuns } = require(path.join(ROOT, 'lib/wcl-pending-runs'));
const { prepareLogPanelTimedRuns, baseRowFromRun } = require(path.join(ROOT, 'lib/wcl-log-panel'));
const { findPlayerAcrossBoards } = require(path.join(ROOT, 'lib/leaderboard-lookup'));
const { fetchRioScoreTiers, fetchSeasonCutoffs } = require(path.join(ROOT, 'lib/rio-score'));
const { findVerifiedCharacterRecord } = require(path.join(ROOT, 'lib/verified-characters'));
const { DEFAULT_TIMEZONE } = require(path.join(ROOT, 'lib/availability'));
const { playerDemoSnapshotPath } = require(path.join(ROOT, 'lib/player-demo-snapshot'));

// 2026-10-09: demo = Xursh (Sylvanas). Keep in step with PLAYER_WCL_DEMO (server/player-routes.js).
const DEMO = { name: 'Xursh', realmSlug: 'sylvanas' };
// --out <file>: writes somewhere other than the snapshot served by /demo (to validate before replacing it).
const OUT_ARG = (() => { const i = process.argv.indexOf('--out'); return i > -1 ? process.argv[i + 1] : null; })();

async function main() {
  const profile = await fetchCharacterProfile(DEMO.name, DEMO.realmSlug);
  if (!profile?.name) {
    console.error('Could not load Raider.io profile for demo character.');
    process.exit(1);
  }

  const [rioTiers, cutoffs, boardMatches] = await Promise.all([
    fetchRioScoreTiers(),
    fetchSeasonCutoffs('eu'),
    Promise.resolve(findPlayerAcrossBoards(ROOT, DEMO.name, DEMO.realmSlug))
  ]);

  const specName = profile.active_spec_name || profile.spec || 'Unknown';
  const className = profile.class || 'Unknown';
  const recentRuns = enrichRecentRuns(profile.mythic_plus_recent_runs);
  // 2026-10-09: same selection as /player (highest key per dungeon, then most recent; sort by level then remaining time).
  let timedRuns = sortTimedRunsByRemaining(pickDisplayedTimedRuns(enrichBestTimedRuns(profile.mythic_plus_best_runs), recentRuns));
  const wclPlayer = { name: profile.name, realmSlug: DEMO.realmSlug, className };
  // 2026-10-09 (option A): same rule as /player — WCL run timed not yet on Raider.io
  // (rankings cache only, 0 additional WCL queries).
  timedRuns = sortTimedRunsByRemaining(await applyWclPendingTimedRuns(
    wclPlayer,
    timedRuns,
    [...(profile.mythic_plus_best_runs || []), ...(profile.mythic_plus_recent_runs || [])],
    specName
  ));

  applyCachedWclUrls(wclPlayer, timedRuns, { skipNegativeCache: true });
  applyCachedWclUrls(wclPlayer, recentRuns, { skipNegativeCache: true });

  timedRuns = await prepareLogPanelTimedRuns(wclPlayer, timedRuns, [], specName, {
    skipNegativeCache: true,
    rankingsConcurrency: 1,
    insightsConcurrency: 2,
    insightsMaxPasses: 4,
    wclTimeoutMs: 20000,
    insightsTimeoutMs: 20000,
    rankingsTimeoutMs: 20000
  });

  const logPanelInitialRows = {};
  let pending = 0;
  for (const run of timedRuns) {
    if (run?.keystone_run_id == null) continue;
    const row = baseRowFromRun(run);
    logPanelInitialRows[String(run.keystone_run_id)] = row;
    if (row.wclUrl === undefined) pending += 1;
    if (row.wclUrl && !row.insightsResolved) pending += 1;
    if (row.wclUrl && !row.dps) pending += 1;
  }

  const verifiedChar = findVerifiedCharacterRecord(profile.name, DEMO.realmSlug);
  let lfg = null;
  if (verifiedChar) {
    const rows = db.getAvailabilityByVerifiedCharacterId(verifiedChar.id);
    if (rows.length) {
      lfg = {
        rows,
        timezone: db.getAvailabilityTimezoneForCharacter(verifiedChar.id) || DEFAULT_TIMEZONE,
        prefs: db.getAvailabilityPrefsByVerifiedCharacterId(verifiedChar.id)
      };
    }
  }

  const snapshot = {
    version: 1,
    capturedAt: new Date().toISOString(),
    player: DEMO,
    profile,
    rioTiers,
    cutoffs,
    boardMatches,
    specName,
    className,
    timedRuns,
    recentRuns,
    logPanelInitialRows,
    lfg
  };

  const out = OUT_ARG || playerDemoSnapshotPath();
  fs.writeFileSync(out, JSON.stringify(snapshot, null, 2));
  console.log(`Wrote ${out} (${fs.statSync(out).size} bytes, ${timedRuns.length} timed keys, ${pending} pending metrics)`);
  if (pending > 0) {
    console.warn('Warning: snapshot still has pending WCL metrics. Re-run after caches warm up.');
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
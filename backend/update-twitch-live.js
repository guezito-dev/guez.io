const fs = require('fs');
const path = require('path');
const {
  refreshAndSaveTwitchLiveSummary,
  twitchLiveSummaryPath,
  readTwitchLiveSummaryFile
} = require('../lib/twitch-handles');
const { notifyFavoriteTwitchLive } = require('../lib/favorite-twitch-live-notify');
const { getTwitchFetchStats, resetTwitchFetchStats } = require('../lib/twitch-live');

const ROOT = path.join(__dirname, '..');
const CACHE_PATH = path.join(ROOT, 'data', 'twitch-profiles-cache.json');
const DATA_DIR = path.join(ROOT, 'data');
const LOCK_PATH = path.join(DATA_DIR, 'update-twitch-live.lock');
const REGIONS = ['fr'];
const FORCE = process.argv.includes('--force');

function pidIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireTwitchLiveLock() {
  try {
    const fd = fs.openSync(LOCK_PATH, 'wx');
    fs.writeFileSync(fd, String(process.pid));
    fs.closeSync(fd);
    return true;
  } catch {
    try {
      const pid = Number(String(fs.readFileSync(LOCK_PATH, 'utf8') || '').trim());
      if (Number.isInteger(pid) && pid > 0 && pidIsAlive(pid)) {
        if (!FORCE) return false;
        fs.unlinkSync(LOCK_PATH);
        return acquireTwitchLiveLock();
      }
      fs.unlinkSync(LOCK_PATH);
      return acquireTwitchLiveLock();
    } catch {
      return false;
    }
  }
}

function releaseTwitchLiveLock() {
  try {
    const pid = Number(String(fs.readFileSync(LOCK_PATH, 'utf8') || '').trim());
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && pidIsAlive(pid)) {
      return;
    }
    fs.unlinkSync(LOCK_PATH);
  } catch {
    /* ignore */
  }
}

(async () => {
  if (!acquireTwitchLiveLock()) {
    console.log('[twitch-live] skipped (lock held by another run)');
    return;
  }

  const started = Date.now();
  let db = null;
  try {
    db = require('../server/db');
  } catch (err) {
    console.warn('[twitch-live] db unavailable for favorite push:', err.message);
  }

  try {
    for (const regionId of REGIONS) {
      const summaryPath = twitchLiveSummaryPath(DATA_DIR, regionId);
      const previous = readTwitchLiveSummaryFile(summaryPath);
      resetTwitchFetchStats();
      const summary = await refreshAndSaveTwitchLiveSummary(ROOT, CACHE_PATH, summaryPath, { regionId });
      const st = getTwitchFetchStats();
      console.log(
        `[twitch-live:${regionId}] ${summary.liveCount} live ` +
        `(gql batches=${st.batches} handles=${st.handles} failed=${st.failedBatches} partial=${st.partialBatches})`
      );

      if (db && regionId === 'fr') {
        try {
          const result = await notifyFavoriteTwitchLive(db, DATA_DIR, previous, summary);
          if (result.skipped && result.skipped !== 'no_new_live') {
            console.log(
              `[twitch-live:fav-push] newly=${result.newlyLive} skipped=${result.skipped}`
            );
          } else {
            console.log(
              `[twitch-live:fav-push] newly=${result.newlyLive} users=${result.usersNotified} ` +
              `sent=${result.sent} failed=${result.failed}`
            );
          }
        } catch (err) {
          console.warn('[twitch-live:fav-push]', err.message || err);
        }
      }
    }
    console.log(`[twitch-live] done (${Date.now() - started}ms)`);
  } finally {
    releaseTwitchLiveLock();
  }
})().catch((err) => {
  releaseTwitchLiveLock();
  console.error('[twitch-live]', err);
  process.exit(1);
});

const fs = require('fs');
const path = require('path');

const SNAPSHOT_PATH = path.join(__dirname, '../data/player-demo-snapshot.json');

let cachedSnapshot = null;
let cachedMtimeMs = 0;

function loadPlayerDemoSnapshot({ forceReload = false } = {}) {
  try {
    const stat = fs.statSync(SNAPSHOT_PATH);
    if (!forceReload && cachedSnapshot && stat.mtimeMs === cachedMtimeMs) {
      return cachedSnapshot;
    }
    const raw = fs.readFileSync(SNAPSHOT_PATH, 'utf8');
    const snapshot = JSON.parse(raw);
    if (!snapshot?.profile || !Array.isArray(snapshot.timedRuns)) {
      return null;
    }
    cachedSnapshot = snapshot;
    cachedMtimeMs = stat.mtimeMs;
    return snapshot;
  } catch {
    return null;
  }
}

function playerDemoSnapshotPath() {
  return SNAPSHOT_PATH;
}

module.exports = {
  loadPlayerDemoSnapshot,
  playerDemoSnapshotPath
};
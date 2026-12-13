#!/usr/bin/env node
/**
 * Copy live root leaderboard artifacts into seasons/season-mn-1/ (test prep / cutover).
 * Does NOT delete root files. Safe to re-run.
 *
 * Usage: node backend/archive-season-mn-1.js
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ARCHIVE = path.join(ROOT, 'seasons', 'season-mn-1');

function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

function copyGlob(pattern, dest) {
  try {
    execSync(`cp -a ${pattern} ${dest}/ 2>/dev/null || true`, { shell: '/bin/bash', cwd: ROOT });
  } catch {
    /* ignore empty globs */
  }
}

ensureDir(path.join(ARCHIVE, 'regions', 'fr'));
ensureDir(path.join(ARCHIVE, 'backend', 'state'));

copyGlob('leaderboard-*.json', ARCHIVE);
copyGlob('full-leaderboard-*.json', ARCHIVE);
copyGlob('leaderboard-world-*.json', ARCHIVE);
copyGlob('recent-keys.json', ARCHIVE);
copyGlob('*-daily-gain.json', ARCHIVE);
copyGlob('*-initial-ranks-8am.json', ARCHIVE);
copyGlob('*-last-known-scores.json', ARCHIVE);
copyGlob('*-last-ranks.json', ARCHIVE);
copyGlob('regions/fr/leaderboard-*.json', path.join(ARCHIVE, 'regions', 'fr'));
copyGlob('regions/fr/full-leaderboard-*.json', path.join(ARCHIVE, 'regions', 'fr'));
try {
  execSync(`rsync -a "${path.join(ROOT, 'backend/state')}/" "${path.join(ARCHIVE, 'backend/state')}/"`, {
    stdio: 'inherit'
  });
} catch {
  /* optional */
}

const meta = {
  seasonId: 'season-mn-1',
  label: 'Midnight Season 1',
  archivedAt: new Date().toISOString(),
  note: 'S1 RIO leaderboard snapshot for /s1 archive URLs on test.guez.io'
};
fs.writeFileSync(path.join(ARCHIVE, 'ARCHIVE.json'), JSON.stringify(meta, null, 2) + '\n');
console.log('Archived S1 →', ARCHIVE);
console.log(meta);

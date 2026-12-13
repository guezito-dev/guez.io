#!/usr/bin/env node
/**
 * Copy live season artifacts into seasons/{id}/ for /s1 (or later archive).
 *
 * Usage:
 *   node snapshot-season.js
 *   node snapshot-season.js --season=season-mn-1
 *
 * Does not flip ACTIVE_SEASON_ID and does not freeze the season.
 */
const fs = require('fs');
const path = require('path');

const seasonArg = process.argv.find((a) => a.startsWith('--season='));
const seasonId = seasonArg ? seasonArg.slice('--season='.length) : 'season-mn-1';
const ROOT = path.join(__dirname, '..');
const dest = path.join(ROOT, 'seasons', seasonId);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyMatching(srcDir, destDir, predicate) {
  if (!fs.existsSync(srcDir)) return 0;
  ensureDir(destDir);
  let n = 0;
  for (const name of fs.readdirSync(srcDir)) {
    const from = path.join(srcDir, name);
    if (!fs.statSync(from).isFile()) continue;
    if (!predicate(name)) continue;
    fs.copyFileSync(from, path.join(destDir, name));
    n += 1;
  }
  return n;
}

function copyTree(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  ensureDir(destDir);
  fs.cpSync(srcDir, destDir, { recursive: true });
}

ensureDir(dest);
const rootJson = copyMatching(ROOT, dest, (name) =>
  /^(leaderboard-|full-leaderboard-).+\.json$/.test(name) || name === 'recent-keys.json'
);
const regionJson = copyMatching(
  path.join(ROOT, 'regions', 'fr'),
  path.join(dest, 'regions', 'fr'),
  (name) => /^(leaderboard-|full-leaderboard-).+\.json$/.test(name)
);
copyTree(path.join(ROOT, 'backend', 'state'), path.join(dest, 'backend', 'state'));

const archive = {
  seasonId,
  label: seasonId === 'season-mn-1' ? 'Midnight Season 1' : seasonId,
  archivedAt: new Date().toISOString(),
  note: 'S1 RIO leaderboard snapshot for /s1. Live root stays active S1 until Wednesday cutover.'
};
fs.writeFileSync(path.join(dest, 'ARCHIVE.json'), JSON.stringify(archive, null, 2) + '\n');

console.log(`Snapshot ${seasonId} → ${dest}`);
console.log(`  root JSON: ${rootJson}`);
console.log(`  regions/fr JSON: ${regionJson}`);
console.log(`  archivedAt ${archive.archivedAt}`);

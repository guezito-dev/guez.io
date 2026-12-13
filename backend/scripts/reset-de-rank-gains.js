#!/usr/bin/env node
/**
 * Reset DE rank-gain baselines (change / Progress tab) to current positions.
 * Keeps point gains (delta) and scores-at-8am snapshots unchanged.
 */
const fs = require('fs');
const path = require('path');
const BOARDS = require('../config/boards');
const { canonicalRealmSlug } = require('../../lib/realm-slug');

const ROOT = path.join(__dirname, '../..');
const DATA_DIR = path.join(ROOT, 'regions/de');
const STATE_DIR = path.join(__dirname, '../state/de');

function normalizeName(name) {
  return String(name || '').replace(/-\d+$/, '').toLowerCase().trim();
}

function getRankKey(name, realm) {
  return `${normalizeName(name)}-${canonicalRealmSlug(realm)}`;
}

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

let boardsReset = 0;
let rankGainsCleared = 0;
let deltasKept = 0;

for (const board of BOARDS) {
  const lbPath = path.join(DATA_DIR, `leaderboard-${board.id}.json`);
  if (!fs.existsSync(lbPath)) {
    console.log(`[skip] ${board.id}: no leaderboard file`);
    continue;
  }

  const leaderboard = loadJson(lbPath, []);
  const full = loadJson(path.join(DATA_DIR, `full-leaderboard-${board.id}.json`), []);

  const nextInitial = {};
  const nextInitialFull = {};
  const nextLastRanks = {};

  for (const entry of leaderboard) {
    if ((entry.change || 0) !== 0) rankGainsCleared++;
    if ((entry.delta || 0) !== 0) deltasKept++;
    entry.change = 0;

    const key = getRankKey(entry.name, entry.realmSlug || entry.realm);
    nextInitial[key] = { region: entry.rank };
    nextLastRanks[key] = { region: entry.rank };
  }

  for (const entry of full) {
    const key = getRankKey(entry.name, entry.realmSlug || entry.realm);
    nextInitialFull[key] = entry.rank;
  }

  fs.writeFileSync(lbPath, JSON.stringify(leaderboard, null, 2));
  fs.writeFileSync(path.join(STATE_DIR, `${board.id}-initial-ranks-8am.json`), JSON.stringify(nextInitial, null, 2));
  fs.writeFileSync(path.join(STATE_DIR, `${board.id}-initial-full-ranks-8am.json`), JSON.stringify(nextInitialFull, null, 2));
  fs.writeFileSync(path.join(STATE_DIR, `${board.id}-last-ranks.json`), JSON.stringify(nextLastRanks, null, 2));

  boardsReset++;
  console.log(`[ok] ${board.id}: ${leaderboard.length} top ranks reset, ${full.length} full ranks baseline, deltas preserved`);
}

console.log(`Done: ${boardsReset} boards, ${rankGainsCleared} rank gains cleared, ${deltasKept} non-zero deltas kept`);
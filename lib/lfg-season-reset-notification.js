const fs = require('fs');
const path = require('path');

const LFG_S2_RESET_ID = 'announcement:lfg-s2-reset';
const RESET_USERS_FILE = path.join(__dirname, '..', 'data', 'lfg-s2-reset-user-ids.json');

function loadLfgS2ResetUserIds() {
  try {
    const raw = JSON.parse(fs.readFileSync(RESET_USERS_FILE, 'utf8'));
    const ids = Array.isArray(raw?.userIds) ? raw.userIds : [];
    return new Set(ids.map(Number).filter((n) => Number.isFinite(n) && n > 0));
  } catch {
    return new Set();
  }
}

function buildLfgSeasonResetNotification(userId) {
  const ids = loadLfgS2ResetUserIds();
  if (!ids.has(Number(userId))) return null;
  return {
    id: LFG_S2_RESET_ID,
    type: 'feature_announcement',
    category: 'lfg',
    titleKey: 'notif.lfgS2Reset.title',
    messageKey: 'notif.lfgS2Reset.message',
    title: 'LFG reset for Season 2',
    message: 'Season 1 LFG availability was cleared. Set your character and hours again on LFG.',
    url: '/lfg'
  };
}

module.exports = {
  LFG_S2_RESET_ID,
  RESET_USERS_FILE,
  loadLfgS2ResetUserIds,
  buildLfgSeasonResetNotification
};

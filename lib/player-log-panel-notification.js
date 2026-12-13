const { playerPagePath } = require('./player-profile');

const PLAYER_LOG_PANEL_NOTIFICATION_ID = 'announcement:player-log-panel';
const PLAYER_LOG_PANEL_DEMO_URL = playerPagePath('guezio', 'voljin');

function buildPlayerLogPanelNotification() {
  return {
    id: PLAYER_LOG_PANEL_NOTIFICATION_ID,
    type: 'feature_announcement',
    category: 'feature',
    titleKey: 'notif.playerLogPanel.title',
    messageKey: 'notif.playerLogPanel.message',
    title: '/player: Raider.io + Warcraft Logs in one view',
    message: 'Signed-in users get a 2-in-1 profile on /player: Raider.io timed keys and Warcraft Logs fight details together (DPS, deaths, defensives). Coming soon: a CurseForge addon to copy-paste LFG group members from in-game chat. Pending review: https://www.curseforge.com/wow/addons/guez-io-profile',
    url: PLAYER_LOG_PANEL_DEMO_URL
  };
}

module.exports = {
  PLAYER_LOG_PANEL_NOTIFICATION_ID,
  buildPlayerLogPanelNotification
};
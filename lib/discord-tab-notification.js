const DISCORD_TAB_NOTIFICATION_ID = 'announcement:discord-tab';

function buildDiscordTabNotification() {
  return {
    id: DISCORD_TAB_NOTIFICATION_ID,
    type: 'feature_announcement',
    category: 'feature',
    titleKey: 'notif.discordTab.title',
    messageKey: 'notif.discordTab.message',
    title: 'New Discord tab',
    message: 'A Discord tab sits under Twitch. It opens the public guide to connect guez.io on Discord.',
    url: '/discord'
  };
}

module.exports = {
  DISCORD_TAB_NOTIFICATION_ID,
  buildDiscordTabNotification
};

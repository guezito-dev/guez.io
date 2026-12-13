const SITE_REDESIGN_NOTIFICATION_ID = 'announcement:site-redesign-twitch';

function buildSiteRedesignNotification() {
  return {
    id: SITE_REDESIGN_NOTIFICATION_ID,
    type: 'feature_announcement',
    category: 'feature',
    titleKey: 'notif.siteRedesign.title',
    messageKey: 'notif.siteRedesign.message',
    title: 'New design and a Twitch tab',
    message: 'The menu is now on the left. A Twitch tab lists streams as a grid or a compact list.',
    url: '/twitch'
  };
}

module.exports = {
  SITE_REDESIGN_NOTIFICATION_ID,
  buildSiteRedesignNotification
};

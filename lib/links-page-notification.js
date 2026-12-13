const LINKS_PAGE_NOTIFICATION_ID = 'announcement:useful-links-page';

function buildLinksPageNotification() {
  return {
    id: LINKS_PAGE_NOTIFICATION_ID,
    type: 'feature_announcement',
    category: 'feature',
    titleKey: 'notif.linksPage.title',
    messageKey: 'notif.linksPage.message',
    title: 'New: useful WoW links',
    message: 'Rankings, guides, sims and log tools in one Links tab, next to News in the header.',
    url: '/links'
  };
}

module.exports = {
  LINKS_PAGE_NOTIFICATION_ID,
  buildLinksPageNotification
};

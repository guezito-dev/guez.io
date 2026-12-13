const NEWS_PAGE_NOTIFICATION_ID = 'announcement:wow-news-page';

function buildNewsPageNotification() {
  return {
    id: NEWS_PAGE_NOTIFICATION_ID,
    type: 'feature_announcement',
    category: 'feature',
    titleKey: 'notif.newsPage.title',
    messageKey: 'notif.newsPage.message',
    title: 'New: WoW News in French',
    message: 'Live & PTR news from Wowhead, translated to French with in-game terms. Open the News tab anytime, free for everyone.',
    url: '/news'
  };
}

module.exports = {
  NEWS_PAGE_NOTIFICATION_ID,
  buildNewsPageNotification
};

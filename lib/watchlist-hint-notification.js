const WATCHLIST_HINT_NOTIFICATION_ID = 'onboarding:watchlist-hint';

function buildWatchlistHintNotification() {
  return {
    id: WATCHLIST_HINT_NOTIFICATION_ID,
    type: 'onboarding_watchlist_hint',
    category: 'watchlist',
    titleKey: 'notif.watchlistHint.title',
    messageKey: 'notif.watchlistHint.message',
    title: 'Optional: add a watchlist',
    message: 'Star FR players on the leaderboard to track their keys and rank changes.',
    url: '/watchlist'
  };
}

module.exports = {
  WATCHLIST_HINT_NOTIFICATION_ID,
  buildWatchlistHintNotification
};
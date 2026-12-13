/**
 * Admin bell while a public /discord webhook request is still pending.
 * Push is sent at submit time (notifyAdminsOfDiscordWebhookRequest).
 * Resolved rows stay in the /admin/discord history, not in the bell.
 */

const { isAdminUser } = require('./new-user-registration-notification');
const { listPendingNewsWebhookRequests } = require('./discord-news-webhook-requests');
const { listPendingWatchlistWebhookRequests } = require('./discord-watchlist-webhook-requests');

function itemFor(row, kind) {
  const label = String(row.label || 'Discord').trim() || 'Discord';
  return {
    id: `discord-wh-req:${row.id}`,
    type: 'admin_discord_webhook',
    category: 'admin',
    titleKey: 'notif.discordWebhook.title',
    messageKey: 'notif.discordWebhook.message',
    i18nVars: { kind, label },
    title: 'Discord webhook request',
    message: `${kind}: ${label}`,
    url: '/admin/discord',
    created_at: row.createdAt || null
  };
}

function buildDiscordWebhookRequestNotifications(user) {
  if (!user?.id || !isAdminUser(user)) return [];
  const news = listPendingNewsWebhookRequests().map((row) => itemFor(row, 'News'));
  const watch = listPendingWatchlistWebhookRequests().map((row) => itemFor(row, 'Watchlist'));
  return [...news, ...watch];
}

module.exports = {
  buildDiscordWebhookRequestNotifications
};

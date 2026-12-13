const NEW_USER_NOTIF_PREFIX = 'new-user:';
const NEW_USER_NOTIF_INIT_MARKER = 'meta:admin-new-user-notifs-v1';

const {
  adminUsernames,
  isAdminUser,
  listAdminUsers
} = require('./admin-auth');

function notificationIdForUser(userId) {
  return `${NEW_USER_NOTIF_PREFIX}${userId}`;
}

/**
 * Bell notifications for admins when someone creates a guez.io account.
 * First load seeds dismissals for existing accounts so only future signups ring the bell.
 */
function buildNewUserRegistrationNotifications(db, user) {
  if (!user?.id || !isAdminUser(user)) return [];

  const dismissed = new Set(db.getDismissedNotificationIds(user.id));
  const users = db.listUsersForNewAccountNotifications({
    excludeUserId: user.id,
    limit: 50
  });

  if (!dismissed.has(NEW_USER_NOTIF_INIT_MARKER)) {
    const seedIds = users.map((u) => notificationIdForUser(u.id));
    seedIds.push(NEW_USER_NOTIF_INIT_MARKER);
    db.dismissNotifications(user.id, seedIds);
    return [];
  }

  return users
    .filter((u) => !dismissed.has(notificationIdForUser(u.id)))
    .map((u) => ({
      id: notificationIdForUser(u.id),
      type: 'admin_new_user',
      category: 'admin',
      titleKey: 'notif.newUser.title',
      messageKey: 'notif.newUser.message',
      i18nVars: { username: u.username },
      title: 'New account',
      message: `${u.username} just signed up`,
      url: `/admin/users/${u.id}`,
      username: u.username,
      userId: u.id,
      created_at: u.created_at || null
    }));
}

module.exports = {
  NEW_USER_NOTIF_PREFIX,
  NEW_USER_NOTIF_INIT_MARKER,
  notificationIdForUser,
  adminUsernames,
  isAdminUser,
  buildNewUserRegistrationNotifications
};

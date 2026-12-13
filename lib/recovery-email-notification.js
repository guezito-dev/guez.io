const RECOVERY_EMAIL_NOTIFICATION_ID = 'system:recovery-email';

function buildRecoveryEmailNotification(db, userId) {
  const user = db.getUserById(userId);
  if (!user || user.email) return null;

  return {
    id: RECOVERY_EMAIL_NOTIFICATION_ID,
    type: 'system_recovery_email',
    category: 'system',
    titleKey: 'notif.recoveryEmail.title',
    messageKey: 'notif.recoveryEmail.message',
    title: 'Add a recovery email',
    message: 'Optional. Save an email in your profile to reset your password if you forget it. Mark all as read to hide this.',
    url: '/profile#security'
  };
}

module.exports = {
  RECOVERY_EMAIL_NOTIFICATION_ID,
  buildRecoveryEmailNotification
};
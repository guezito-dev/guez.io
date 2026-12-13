const { CLASS_COLORS } = require('./spec-meta');

function truncateBody(body, max = 72) {
  const text = String(body || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function classColorForClassId(classId) {
  return CLASS_COLORS[classId] || '#f4f4f5';
}

function previewForMessage(row) {
  const body = truncateBody(row.body);
  if (body) return body;
  if (row.media_kind === 'audio') {
    return '🎤 Voice message';
  }
  if (row.media_kind === 'video' || (row.media_filename && /\.(mp4|webm)$/i.test(row.media_filename || '') && row.media_kind !== 'audio')) {
    return row.media_ephemeral ? '🎬 Video · once' : '🎬 Video';
  }
  if (row.media_kind === 'image' || row.media_filename) {
    return row.media_ephemeral ? '📷 Photo · once' : '📷 Photo';
  }
  return '';
}

/** Site-themed, bland copy for secret (archived) alerts in the activity bell. */
const SECRET_BELL_TEMPLATES = [
  { title: 'guez.io', message: 'Leaderboard scores refreshed.' },
  { title: 'guez.io', message: 'Watchlist sync complete.' },
  { title: 'guez.io', message: 'Hourly data update finished.' },
  { title: 'guez.io', message: 'Rankings cache updated.' },
  { title: 'guez.io', message: 'Recent keys snapshot ready.' },
  { title: 'guez.io', message: 'Mythic+ stats updated.' },
  { title: 'guez.io', message: 'Site data is up to date.' },
  { title: 'guez.io', message: 'Background score check done.' }
];

function pickSecretBellTemplate(seed) {
  const i = Math.abs(Number(seed) || 0) % SECRET_BELL_TEMPLATES.length;
  return SECRET_BELL_TEMPLATES[i] || SECRET_BELL_TEMPLATES[0];
}

function buildPrivateMessageNotifications(db, userId) {
  if (!userId) return [];

  const rows = db.getUnreadPrivateMessagePreviews(userId);
  const seen = new Set();

  return rows.reduce((items, row) => {
    if (seen.has(row.sender_id)) return items;
    seen.add(row.sender_id);

    const label = row.character_name || row.sender_username || 'Player';
    items.push({
      id: `pm:${row.sender_id}`,
      type: 'private_message',
      category: 'pm',
      title: 'New message',
      label,
      labelColor: classColorForClassId(row.character_class_id),
      message: previewForMessage(row) || 'New message',
      url: null,
      senderId: row.sender_id,
      createdAt: row.created_at
    });
    return items;
  }, []);
}

/**
 * Unread messages in archived (secret) conversations — for the activity bell fallback.
 * Wording matches stealth push (site-themed, no chat content / no openPm deep link).
 */
function buildSecretPrivateMessageNotifications(db, userId) {
  if (!userId) return [];

  const rows = db.getUnreadPrivateMessagePreviews(userId, 12, { archivedOnly: true });
  const seen = new Set();

  return rows.reduce((items, row) => {
    if (seen.has(row.sender_id)) return items;
    seen.add(row.sender_id);

    const decoy = pickSecretBellTemplate(row.sender_id + (row.id || 0));
    items.push({
      id: `pm-secret:${row.sender_id}:${row.id || 0}`,
      type: 'private_message_secret',
      category: 'pm',
      title: decoy.title,
      message: decoy.message,
      // No deep-link into the conversation (same as stealth push).
      url: null,
      noNavigate: true,
      senderId: row.sender_id,
      createdAt: row.created_at,
      titleKey: 'activity.secret.title',
      messageKey: 'activity.secret.message'
    });
    return items;
  }, []);
}

function buildPrivateMessageInbox(db, userId, { archived = false } = {}) {
  if (!userId) {
    return { count: 0, conversations: [] };
  }

  const rows = db.getPrivateMessageConversationPreviews(userId, 40, { archived: Boolean(archived) });
  const conversations = rows.map((row) => {
    const label = row.character_name || row.other_username || 'Player';
    const mine = row.sender_id === userId;
    return {
      otherUserId: row.other_user_id,
      label,
      labelColor: classColorForClassId(row.character_class_id),
      username: row.other_username || null,
      message: previewForMessage(row),
      mine,
      unreadCount: Number(row.unread_count) || 0,
      createdAt: row.created_at,
      archived: Boolean(row.is_archived),
      mediaKind: row.media_kind || null
    };
  });

  return {
    // Badge always reflects the main (non-archived) inbox.
    count: db.countUnreadPrivateMessages(userId, { includeArchived: false }),
    conversations
  };
}

module.exports = {
  buildPrivateMessageNotifications,
  buildSecretPrivateMessageNotifications,
  buildPrivateMessageInbox,
  truncateBody,
  classColorForClassId,
  previewForMessage
};

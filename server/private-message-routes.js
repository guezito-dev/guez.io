const path = require('path');
const fs = require('fs');
const https = require('https');
const http = require('http');
const bcrypt = require('bcrypt');
const multer = require('multer');
const db = require('./db');
const { assertValidCsrf } = require('./security');
const { parseMessageBody, parseRecipientId, MESSAGE_MAX_LENGTH } = require('../lib/private-messages');
const { buildPrivateMessageInbox } = require('../lib/private-message-notifications');
const { classColorForClassId } = require('../lib/private-message-notifications');
const { notifyUserOfPrivateMessage } = require('../lib/push-notifications');
const { sqliteUtcToIso } = require('../lib/sqlite-datetime');
const { getGiphyApiKey } = require('../lib/load-api-secrets');
const { searchGifCatalog } = require('../lib/pm-gif-catalog');

const ARCHIVE_PIN_MIN = 4;
const ARCHIVE_PIN_MAX = 64;
const ARCHIVE_PIN_SALT_ROUNDS = 10;

/** In-memory presence / typing (single Node process — fine for guez-auth). */
const PRESENCE_ONLINE_MS = 90 * 1000;
const TYPING_TTL_MS = 4500;
const presenceByUser = new Map(); // userId -> lastSeenMs
const typingByPair = new Map(); // `${fromId}:${toId}` -> expiresMs

function touchPresence(userId) {
  const id = Number(userId);
  if (!Number.isFinite(id) || id < 1) return;
  presenceByUser.set(id, Date.now());
}

function isUserOnline(userId) {
  const t = presenceByUser.get(Number(userId));
  return Boolean(t && (Date.now() - t) < PRESENCE_ONLINE_MS);
}

function setTyping(fromId, toId) {
  const from = Number(fromId);
  const to = Number(toId);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return;
  typingByPair.set(`${from}:${to}`, Date.now() + TYPING_TTL_MS);
}

function clearTyping(fromId, toId) {
  typingByPair.delete(`${Number(fromId)}:${Number(toId)}`);
}

function isTyping(fromId, toId) {
  const exp = typingByPair.get(`${Number(fromId)}:${Number(toId)}`);
  return Boolean(exp && exp > Date.now());
}

function serializeInboxPayload(userId, { archived = false } = {}) {
  const inbox = buildPrivateMessageInbox(db, userId, { archived: Boolean(archived) });
  const secretUnread = db.countUnreadPrivateMessages(userId, { archivedOnly: true });
  return {
    count: inbox.count,
    secretUnread: Number(secretUnread) || 0,
    badgeCount: (Number(inbox.count) || 0) + (Number(secretUnread) || 0),
    archived: Boolean(archived),
    conversations: (inbox.conversations || []).map((item) => ({
      otherUserId: item.otherUserId,
      label: item.label || 'Player',
      labelColor: item.labelColor || null,
      username: item.username || null,
      message: item.message || '',
      mine: Boolean(item.mine),
      unreadCount: Number(item.unreadCount) || 0,
      createdAt: item.createdAt || null,
      archived: Boolean(item.archived),
      mediaKind: item.mediaKind || null
    }))
  };
}

function parseArchivePin(value) {
  const pin = String(value ?? '').trim();
  if (pin.length < ARCHIVE_PIN_MIN) {
    throw new Error(`Code must be at least ${ARCHIVE_PIN_MIN} characters.`);
  }
  if (pin.length > ARCHIVE_PIN_MAX) {
    throw new Error(`Code must be ${ARCHIVE_PIN_MAX} characters or fewer.`);
  }
  // Avoid accidental whitespace-only / control-heavy secrets
  if (!/^[\x20-\x7E]+$/.test(pin)) {
    throw new Error('Code may only use standard printable characters.');
  }
  return pin;
}
const {
  PM_IMAGE_MAX_BYTES,
  PM_VIDEO_MAX_BYTES,
  PM_AUDIO_MAX_BYTES,
  PM_EPHEMERAL_VIEW_SECONDS,
  processAndStorePmMedia,
  resolvePmMediaPath,
  deletePmMediaFile,
  pmMediaDir,
  ephemeralMediaState
} = require('../lib/pm-media');

const DATA_DIR = path.join(__dirname, '../data');
const PM_UPLOAD_TMP = path.join(DATA_DIR, 'pm-media-tmp');
if (!fs.existsSync(PM_UPLOAD_TMP)) fs.mkdirSync(PM_UPLOAD_TMP, { recursive: true });
pmMediaDir(DATA_DIR);

const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, PM_UPLOAD_TMP),
    filename: (_req, file, cb) => {
      const safe = String(file.originalname || 'media').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
      cb(null, `${Date.now()}_${Math.random().toString(16).slice(2)}_${safe}`);
    }
  }),
  limits: {
    fileSize: PM_VIDEO_MAX_BYTES,
    files: 1,
    fields: 8
  },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '');
    if (
      !mime
      || mime === 'application/octet-stream'
      || mime.startsWith('image/')
      || mime.startsWith('video/')
      || mime.startsWith('audio/')
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only images, videos or audio are allowed.'));
    }
  }
});

/** Messaging is open to every logged-in account (Battle.net character not required). */
function requireMessagingAuth(req, res, next) {
  if (!req.user?.id) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
}

function serializeMessage(row, viewerId, { db: dbRef } = {}) {
  const hasMedia = Boolean(row.media_filename);
  const ephemeral = Boolean(row.media_ephemeral);
  let media = null;
  if (hasMedia) {
    let viewState = null;
    if (ephemeral && dbRef) {
      const view = dbRef.getPmMediaView(row.id, viewerId);
      viewState = ephemeralMediaState(view?.first_viewed_at);
    }
    const expired = Boolean(viewState && viewState.expired);
    media = {
      kind: row.media_kind || null,
      mime: row.media_mime || null,
      size: row.media_size || null,
      // Hide URL once the per-user 10s window has elapsed.
      url: expired ? null : `/api/messages/media/${row.id}`,
      ephemeral,
      viewOnce: ephemeral,
      expired,
      viewed: Boolean(viewState && viewState.viewed),
      remainingSeconds: viewState ? viewState.remainingSeconds : (ephemeral ? PM_EPHEMERAL_VIEW_SECONDS : null),
      viewedAt: viewState?.viewedAt || null
    };
  }
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    senderUsername: row.sender_username,
    body: row.body || '',
    createdAt: sqliteUtcToIso(row.created_at) || row.created_at,
    readAt: row.read_at ? (sqliteUtcToIso(row.read_at) || row.read_at) : null,
    mine: row.sender_id === viewerId,
    media
  };
}

function parseOtherUserId(value) {
  return parseRecipientId(value);
}

function assertOtherUser(req, res, otherUserId) {
  if (otherUserId === req.user.id) {
    res.status(400).json({ error: 'Invalid conversation.' });
    return false;
  }
  const other = db.getUserById(otherUserId);
  if (!other) {
    res.status(404).json({ error: 'User not found.' });
    return false;
  }
  return other;
}

function dispatchPrivateMessagePush(recipientId, senderId, senderLabel, body, hasMedia) {
  const stealth = db.isPrivateMessageConversationArchived(recipientId, senderId);
  return notifyUserOfPrivateMessage(db, recipientId, {
    senderId,
    senderLabel,
    body,
    stealth,
    hasMedia
  }).catch(() => {});
}

const GIF_ALLOWED_HOST_RE = /(^|\.)(giphy\.com|giphy\.net|tenor\.com)$/i;

function isAllowedGifUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol !== 'https:') return false;
    return GIF_ALLOWED_HOST_RE.test(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function mapGiphyResults(payload) {
  const results = Array.isArray(payload?.data) ? payload.data : [];
  return results.map((item) => {
    const images = item.images || {};
    const preview = images.fixed_width_small || images.preview_gif || images.fixed_height_small || images.downsized_small;
    const full = images.downsized || images.fixed_height || images.original || images.downsized_medium || preview;
    const url = full?.url || full?.webp;
    if (!url) return null;
    return {
      id: String(item.id || ''),
      title: String(item.title || item.slug || 'GIF'),
      previewUrl: (preview && (preview.url || preview.webp)) || url,
      url,
      width: Number(full.width) || null,
      height: Number(full.height) || null
    };
  }).filter(Boolean);
}

async function giphyApiGet(pathname, params = {}) {
  const key = getGiphyApiKey();
  const qs = new URLSearchParams({
    api_key: key,
    rating: 'pg-13',
    limit: String(params.limit || 24),
    ...params
  });
  for (const [k, v] of [...qs.entries()]) {
    if (v == null || v === '') qs.delete(k);
  }
  const url = `https://api.giphy.com/v1/${pathname}?${qs.toString()}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Giphy error (${res.status})${text ? `: ${text.slice(0, 120)}` : ''}`);
  }
  return res.json();
}

function downloadToTempFile(fileUrl, destPath, { maxBytes = PM_IMAGE_MAX_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    if (!isAllowedGifUrl(fileUrl)) {
      reject(new Error('Invalid GIF source.'));
      return;
    }
    const parsed = new URL(fileUrl);
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.get(fileUrl, {
      headers: {
        'User-Agent': 'guez.io-pm/1.0',
        Accept: 'image/*,*/*'
      },
      timeout: 15000
    }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (!isAllowedGifUrl(res.headers.location)) {
          reject(new Error('Invalid GIF redirect.'));
          return;
        }
        downloadToTempFile(res.headers.location, destPath, { maxBytes }).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Could not download GIF (${res.statusCode}).`));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          res.destroy();
          reject(new Error('GIF is too large.'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        try {
          fs.writeFileSync(destPath, Buffer.concat(chunks));
          resolve({ size, mime: res.headers['content-type'] || 'image/gif' });
        } catch (e) {
          reject(e);
        }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('GIF download timed out.'));
    });
    req.on('error', reject);
  });
}

function registerPrivateMessageRoutes(app, { requireAuth, checkRateLimit }) {
  app.get('/api/messages/unread-count', requireAuth, requireMessagingAuth, (req, res) => {
    res.json({ count: db.countUnreadPrivateMessages(req.user.id) });
  });

  app.get('/api/messages/inbox', requireAuth, requireMessagingAuth, (req, res) => {
    touchPresence(req.user.id);
    const archived = req.query.archived === '1' || req.query.archived === 'true';
    res.json(serializeInboxPayload(req.user.id, { archived }));
  });

  app.post('/api/messages/presence', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      touchPresence(req.user.id);
      const otherUserId = Number(req.body?.otherUserId ?? req.body?.other_user_id);
      const payload = { ok: true, online: true };
      if (Number.isFinite(otherUserId) && otherUserId > 0 && otherUserId !== req.user.id) {
        payload.otherOnline = isUserOnline(otherUserId);
        payload.otherTyping = isTyping(otherUserId, req.user.id);
      }
      res.json(payload);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/messages/typing', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-typing', 120, 60 * 1000);
      touchPresence(req.user.id);
      let otherUserId;
      try {
        otherUserId = parseOtherUserId(req.body?.otherUserId ?? req.body?.other_user_id ?? req.body?.recipientId);
      } catch (e) {
        return res.status(400).json({ error: e.message });
      }
      if (db.areUsersBlocked(req.user.id, otherUserId)) {
        return res.status(403).json({ error: 'Not available.' });
      }
      const typing = !(req.body?.typing === false || req.body?.typing === 0 || req.body?.typing === '0' || req.body?.typing === 'false');
      if (typing) setTyping(req.user.id, otherUserId);
      else clearTyping(req.user.id, otherUserId);
      res.json({ ok: true, typing });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/messages/thread/:otherUserId', requireAuth, requireMessagingAuth, (req, res) => {
    let otherUserId;
    try {
      otherUserId = parseOtherUserId(req.params.otherUserId);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }

    const other = assertOtherUser(req, res, otherUserId);
    if (!other) return;

    if (db.areUsersBlocked(req.user.id, otherUserId)) {
      return res.status(403).json({
        error: db.isUserBlocked(req.user.id, otherUserId)
          ? 'You blocked this player.'
          : 'This player is not available.',
        blocked: true,
        blockedByMe: db.isUserBlocked(req.user.id, otherUserId)
      });
    }

    touchPresence(req.user.id);
    // Quiet poll (?poll=1) only peeks for new messages — does not mark read again
    // and does not reset unread badges while the user is already viewing the thread.
    const quietPoll = req.query.poll === '1' || req.query.poll === 'true';
    if (!quietPoll) {
      db.markPrivateThreadRead(req.user.id, otherUserId);
    }
    const rows = db.getPrivateThread(req.user.id, otherUserId);
    const verified = db.getVerifiedCharacterByUserId(otherUserId);
    const archived = db.isPrivateMessageConversationArchived(req.user.id, otherUserId);

    res.json({
      otherUser: {
        id: other.id,
        username: other.username,
        characterName: verified?.name || null,
        realmSlug: verified?.realm_slug || null,
        characterClassId: verified?.class_id || null,
        characterColor: classColorForClassId(verified?.class_id),
        online: isUserOnline(otherUserId),
        typing: isTyping(otherUserId, req.user.id)
      },
      messages: rows.map((row) => serializeMessage(row, req.user.id, { db })),
      archived,
      blocked: false,
      blockedByMe: false,
      online: isUserOnline(otherUserId),
      typing: isTyping(otherUserId, req.user.id),
      mediaLimits: {
        imageMaxBytes: PM_IMAGE_MAX_BYTES,
        videoMaxBytes: PM_VIDEO_MAX_BYTES,
        audioMaxBytes: PM_AUDIO_MAX_BYTES,
        ephemeralViewSeconds: PM_EPHEMERAL_VIEW_SECONDS
      }
    });
  });

  app.get('/api/messages/media/:messageId', requireAuth, requireMessagingAuth, (req, res) => {
    const messageId = Number(req.params.messageId);
    if (!Number.isInteger(messageId) || messageId < 1) {
      return res.status(400).json({ error: 'Invalid media.' });
    }

    const row = db.getPrivateMessageById(messageId);
    if (!row || !row.media_filename) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    if (row.sender_id !== req.user.id && row.recipient_id !== req.user.id) {
      return res.status(403).json({ error: 'Not allowed.' });
    }

    // Respect per-user clear / single-message hide (soft delete for this viewer only)
    const otherId = row.sender_id === req.user.id ? row.recipient_id : row.sender_id;
    const clearedBefore = db.getPrivateMessageClearedBeforeId(req.user.id, otherId);
    if (messageId <= clearedBefore || db.isPrivateMessageHiddenForUser(req.user.id, messageId)) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    if (db.areUsersBlocked(req.user.id, otherId)) {
      return res.status(403).json({ error: 'Not available.' });
    }

    // View-once media: start/continue a 10s per-user window, then refuse further access.
    if (row.media_ephemeral) {
      let view = db.getPmMediaView(messageId, req.user.id);
      if (!view) {
        view = db.recordPmMediaView(messageId, req.user.id);
      }
      const state = ephemeralMediaState(view?.first_viewed_at);
      if (state.expired) {
        return res.status(410).json({
          error: 'This media is no longer available.',
          expired: true,
          ephemeral: true
        });
      }
      res.setHeader('X-Ephemeral-Remaining', String(state.remainingSeconds));
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      res.setHeader('Cache-Control', 'private, max-age=3600');
    }

    const filePath = resolvePmMediaPath(DATA_DIR, row.media_filename);
    if (!filePath) return res.status(404).json({ error: 'Media not found.' });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', row.media_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(filePath);
  });

  app.post('/api/messages/thread/:otherUserId/clear', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-clear', 30, 15 * 60 * 1000);

      let otherUserId;
      try {
        otherUserId = parseOtherUserId(req.params.otherUserId);
      } catch (e) {
        return res.status(400).json({ error: e.message });
      }

      if (!assertOtherUser(req, res, otherUserId)) return;

      const result = db.clearPrivateConversationForUser(req.user.id, otherUserId);
      res.json({
        ok: true,
        clearedBeforeId: result.clearedBeforeId,
        count: db.countUnreadPrivateMessages(req.user.id)
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/messages/archive-pin', requireAuth, requireMessagingAuth, (req, res) => {
    res.json({
      hasPin: db.userHasPmArchiveCode(req.user.id),
      minLength: ARCHIVE_PIN_MIN,
      maxLength: ARCHIVE_PIN_MAX
    });
  });

  app.post('/api/messages/archive-pin', requireAuth, requireMessagingAuth, async (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-archive-pin-set', 10, 15 * 60 * 1000);
      const pin = parseArchivePin(req.body?.pin ?? req.body?.code);
      const confirm = String(req.body?.confirm ?? req.body?.pinConfirm ?? '').trim();
      if (confirm && confirm !== pin) {
        return res.status(400).json({ error: 'Code confirmation does not match.' });
      }
      // Optional: require current pin when changing an existing one
      if (db.userHasPmArchiveCode(req.user.id)) {
        const current = String(req.body?.currentPin ?? req.body?.current ?? '').trim();
        if (!current) {
          return res.status(400).json({ error: 'Current code required to change it.', needsCurrent: true });
        }
        const hash = db.getPmArchiveCodeHash(req.user.id);
        const ok = hash ? await bcrypt.compare(current, hash) : false;
        if (!ok) return res.status(403).json({ error: 'Current code is incorrect.' });
      }
      const hash = await bcrypt.hash(pin, ARCHIVE_PIN_SALT_ROUNDS);
      db.setPmArchiveCodeHash(req.user.id, hash);
      res.json({ ok: true, hasPin: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/messages/archive-pin/verify', requireAuth, requireMessagingAuth, async (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-archive-pin-verify', 80, 15 * 60 * 1000);
      if (!db.userHasPmArchiveCode(req.user.id)) {
        return res.status(400).json({ error: 'No archive code set yet.', hasPin: false });
      }
      const pin = String(req.body?.pin ?? req.body?.code ?? '').trim();
      if (!pin) return res.status(400).json({ error: 'Code required.' });
      const hash = db.getPmArchiveCodeHash(req.user.id);
      const ok = hash ? await bcrypt.compare(pin, hash) : false;
      if (!ok) return res.status(403).json({ error: 'Incorrect code.', ok: false });
      touchPresence(req.user.id);
      // Return vault inbox in the same response so the secret list appears without a second round-trip.
      const inbox = serializeInboxPayload(req.user.id, { archived: true });
      res.json({ ok: true, hasPin: true, inbox });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/messages/thread/:otherUserId/archive', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-archive', 40, 15 * 60 * 1000);

      let otherUserId;
      try {
        otherUserId = parseOtherUserId(req.params.otherUserId);
      } catch (e) {
        return res.status(400).json({ error: e.message });
      }

      if (!assertOtherUser(req, res, otherUserId)) return;

      const archived = !(req.body?.archived === false || req.body?.archived === 0 || req.body?.archived === '0' || req.body?.archived === 'false');
      // First archive requires a personal unlock code (setup once per account).
      if (archived && !db.userHasPmArchiveCode(req.user.id)) {
        return res.status(400).json({
          error: 'Set a personal unlock code before archiving.',
          needsPinSetup: true,
          hasPin: false
        });
      }
      db.setPrivateMessageConversationArchived(req.user.id, otherUserId, archived);

      res.json({
        ok: true,
        archived,
        hasPin: db.userHasPmArchiveCode(req.user.id),
        count: db.countUnreadPrivateMessages(req.user.id)
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  /** Mark every unread private message as read (main inbox + archived). Clears badge source. */
  app.post('/api/messages/mark-all-read', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-mark-all-read', 30, 15 * 60 * 1000);
      const marked = db.markAllPrivateMessagesRead(req.user.id);
      const count = db.countUnreadPrivateMessages(req.user.id);
      const secretUnread = db.countUnreadPrivateMessages(req.user.id, { archivedOnly: true });
      res.json({
        ok: true,
        marked: Number(marked) || 0,
        count: Number(count) || 0,
        secretUnread: Number(secretUnread) || 0,
        badgeCount: (Number(count) || 0) + (Number(secretUnread) || 0)
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/messages/:messageId/mark-unread', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      const messageId = Number(req.params.messageId);
      if (!Number.isInteger(messageId) || messageId < 1) {
        return res.status(400).json({ error: 'Invalid message.' });
      }
      const ok = db.markPrivateMessageUnread(req.user.id, messageId);
      if (!ok) return res.status(404).json({ error: 'Message not found.' });
      res.json({ ok: true, count: db.countUnreadPrivateMessages(req.user.id) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  /** Soft-delete one message for the current user only (other party keeps it). */
  app.post('/api/messages/:messageId/delete', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      checkRateLimit(req, 'private-message-delete-one', 60, 15 * 60 * 1000);
      const messageId = Number(req.params.messageId);
      if (!Number.isInteger(messageId) || messageId < 1) {
        return res.status(400).json({ error: 'Invalid message.' });
      }
      const result = db.hidePrivateMessageForUser(req.user.id, messageId);
      if (!result.ok) {
        if (result.reason === 'forbidden') {
          return res.status(403).json({ error: 'Not allowed.' });
        }
        return res.status(404).json({ error: 'Message not found.' });
      }
      res.json({
        ok: true,
        messageId,
        forMeOnly: true,
        count: db.countUnreadPrivateMessages(req.user.id)
      });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  function completeSend(req, res, { recipientId, body, media }) {
    if (recipientId === req.user.id) {
      return res.status(400).json({ error: 'You cannot message yourself.' });
    }

    const recipient = db.getUserById(recipientId);
    if (!recipient) {
      if (media?.filename) deletePmMediaFile(DATA_DIR, media.filename);
      return res.status(404).json({ error: 'User not found.' });
    }

    if (db.areUsersBlocked(req.user.id, recipientId)) {
      if (media?.filename) deletePmMediaFile(DATA_DIR, media.filename);
      return res.status(403).json({
        error: db.isUserBlocked(req.user.id, recipientId)
          ? 'You blocked this player.'
          : 'This player is not available.'
      });
    }

    if (!body && !media) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const row = db.insertPrivateMessage(req.user.id, recipientId, body || '', media);
    const sender = db.getUserById(req.user.id);
    const senderVerified = db.getVerifiedCharacterByUserId(req.user.id);
    const senderLabel = senderVerified?.name || sender?.username || 'Player';

    dispatchPrivateMessagePush(
      recipientId,
      req.user.id,
      senderLabel,
      body || '',
      Boolean(media)
    );

    const payload = serializeMessage({
      ...row,
      sender_username: sender?.username,
      recipient_username: recipient.username
    }, req.user.id, { db });

    res.json({ ok: true, message: payload, maxLength: MESSAGE_MAX_LENGTH });
  }

  app.post('/api/messages/send', requireAuth, requireMessagingAuth, (req, res) => {
    try {
      assertValidCsrf(req);
      // No per-user send rate limit — chat should feel unlimited for friends.

      const recipientId = parseRecipientId(req.body?.recipientId ?? req.body?.recipient_id);
      const body = parseMessageBody(req.body?.body ?? req.body?.message);
      completeSend(req, res, { recipientId, body, media: null });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/messages/send-media', requireAuth, requireMessagingAuth, (req, res) => {
    mediaUpload.single('media')(req, res, async (err) => {
      const cleanupTemp = () => {
        if (req.file?.path && fs.existsSync(req.file.path)) {
          try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        }
      };

      if (err) {
        cleanupTemp();
        const msg = err.code === 'LIMIT_FILE_SIZE'
          ? `File too large (max ${Math.round(PM_VIDEO_MAX_BYTES / (1024 * 1024))} MB).`
          : (err.message || 'Upload failed.');
        return res.status(400).json({ error: msg });
      }

      let stored = null;
      try {
        assertValidCsrf(req);
        // No media send rate limit (file size still enforced by multer).

        if (!req.file) throw new Error('No media selected.');

        const recipientId = parseRecipientId(req.body?.recipientId ?? req.body?.recipient_id);
        const body = parseMessageBody(req.body?.body ?? req.body?.message ?? '', { allowEmpty: true });
        const ephemeralRaw = req.body?.ephemeral ?? req.body?.viewOnce ?? req.body?.view_once;
        const ephemeral = ephemeralRaw === true || ephemeralRaw === 1 || ephemeralRaw === '1' || ephemeralRaw === 'true';
        const forceKindRaw = String(req.body?.mediaKind || req.body?.kind || '').toLowerCase();
        const forceKind = forceKindRaw === 'audio' ? 'audio' : null;

        stored = await processAndStorePmMedia(req.file.path, DATA_DIR, {
          claimedMime: req.file.mimetype || '',
          forceKind
        });
        // View-once only applies to image/video (not voice notes).
        if (ephemeral && (stored.kind === 'image' || stored.kind === 'video')) {
          stored.ephemeral = true;
        }
        // temp file removed inside processAndStorePmMedia on success
        req.file = null;

        completeSend(req, res, { recipientId, body, media: stored });
      } catch (e) {
        cleanupTemp();
        if (stored?.filename) deletePmMediaFile(DATA_DIR, stored.filename);
        if (!res.headersSent) res.status(400).json({ error: e.message || 'Upload failed.' });
      }
    });
  });

  /**
   * GIF search for PM.
   * Default: built-in reaction catalog (no API key).
   * Optional: live Giphy search when GIPHY_API_KEY is set.
   */
  app.get('/api/messages/gifs', requireAuth, requireMessagingAuth, async (req, res) => {
    try {
      checkRateLimit(req, 'private-message-gif-search', 60, 15 * 60 * 1000);
      const q = String(req.query.q || req.query.query || '').trim().slice(0, 80);
      const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 40);
      const giphyKey = getGiphyApiKey();

      // Prefer live Giphy when a real key is configured.
      if (giphyKey) {
        try {
          const offset = Math.max(0, Number(req.query.offset) || 0);
          const params = { limit: String(limit), offset: String(offset) };
          let payload;
          if (q) {
            params.q = q;
            payload = await giphyApiGet('gifs/search', params);
          } else {
            payload = await giphyApiGet('gifs/trending', params);
          }
          const results = mapGiphyResults(payload);
          if (results.length) {
            return res.json({
              configured: true,
              provider: 'giphy',
              query: q,
              next: payload.pagination
                ? (payload.pagination.offset + payload.pagination.count < payload.pagination.total_count
                  ? String(payload.pagination.offset + payload.pagination.count)
                  : null)
                : null,
              results
            });
          }
        } catch {
          // Fall through to catalog.
        }
      }

      const results = searchGifCatalog(q, { limit });
      res.json({
        configured: true,
        provider: 'catalog',
        query: q,
        next: null,
        results
      });
    } catch (e) {
      res.status(400).json({ error: e.message || 'GIF search failed.', results: [] });
    }
  });

  /** Download a Giphy GIF server-side and send it as PM media. */
  app.post('/api/messages/send-gif', requireAuth, requireMessagingAuth, async (req, res) => {
    let tempPath = null;
    let stored = null;
    try {
      assertValidCsrf(req);
      // No GIF send rate limit.

      const recipientId = parseRecipientId(req.body?.recipientId ?? req.body?.recipient_id);
      const body = parseMessageBody(req.body?.body ?? req.body?.message ?? '', { allowEmpty: true });
      const gifUrl = String(req.body?.url || req.body?.gifUrl || '').trim();
      if (!gifUrl || !isAllowedGifUrl(gifUrl)) {
        return res.status(400).json({ error: 'Invalid GIF URL.' });
      }

      tempPath = path.join(PM_UPLOAD_TMP, `giphy_${Date.now()}_${Math.random().toString(16).slice(2)}.gif`);
      await downloadToTempFile(gifUrl, tempPath, { maxBytes: PM_IMAGE_MAX_BYTES });

      stored = await processAndStorePmMedia(tempPath, DATA_DIR, {
        claimedMime: 'image/gif'
      });
      tempPath = null; // removed or renamed by processAndStorePmMedia

      completeSend(req, res, { recipientId, body, media: stored });
    } catch (e) {
      if (tempPath && fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
      }
      if (stored?.filename) deletePmMediaFile(DATA_DIR, stored.filename);
      if (!res.headersSent) res.status(400).json({ error: e.message || 'Could not send GIF.' });
    }
  });
}

module.exports = { registerPrivateMessageRoutes };

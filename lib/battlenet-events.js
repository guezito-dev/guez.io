function truncateDetail(text, max = 500) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

function logBattlenetEvent(db, { userId, username, eventType, detail = null } = {}) {
  if (!db || !eventType) return;
  const safeDetail = truncateDetail(detail);
  try {
    db.recordBattlenetEvent({
      userId: userId ?? null,
      username: username || null,
      eventType,
      detail: safeDetail
    });
  } catch (err) {
    console.warn('[bnet-event] db write failed:', err.message);
  }
  const who = username ? `${username}#${userId}` : `user#${userId ?? '?'}`;
  const extra = safeDetail ? ` · ${safeDetail}` : '';
  console.log(`[bnet-event] ${eventType} · ${who}${extra}`);
}

module.exports = {
  logBattlenetEvent,
  truncateDetail
};
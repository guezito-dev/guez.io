const {
  normalizeEvent,
  appendEvents,
  ALLOWED_TYPES
} = require('../lib/site-events');
const { checkRateLimit } = require('../lib/rate-limit');
const auth = require('./auth');
const { readSessionId } = require('./session-cookie');

function attachUser(req) {
  if (req.user) return;
  try {
    const sessionId = readSessionId(req);
    const user = auth.getUserFromSession(sessionId);
    if (user) req.user = user;
  } catch {
    /* ignore */
  }
}

function registerSiteEventsRoutes(app) {
  app.post('/api/site-events', (req, res) => {
    try {
      checkRateLimit(req, 'site-events', 120, 60 * 1000);
    } catch (e) {
      return res.status(429).json({ ok: false, error: 'rate_limited' });
    }

    attachUser(req);

    const rawList = Array.isArray(req.body?.events)
      ? req.body.events
      : (req.body?.type ? [req.body] : []);

    if (!rawList.length) {
      return res.status(400).json({ ok: false, error: 'no_events' });
    }

    const normalized = [];
    for (const raw of rawList.slice(0, 25)) {
      const ev = normalizeEvent(raw, req);
      if (ev) normalized.push(ev);
    }

    if (!normalized.length) {
      return res.status(400).json({
        ok: false,
        error: 'invalid_events',
        allowed: [...ALLOWED_TYPES]
      });
    }

    try {
      const written = appendEvents(normalized);
      return res.json({ ok: true, written });
    } catch (err) {
      console.warn('[site-events]', err.message);
      return res.status(500).json({ ok: false, error: 'write_failed' });
    }
  });
}

module.exports = { registerSiteEventsRoutes };

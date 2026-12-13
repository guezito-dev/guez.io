const crypto = require('crypto');

const GUEST_CSRF_COOKIE = 'csrfGuest';
const COOKIE_SECRET = process.env.COOKIE_SECRET || 'dev-secret-for-test-only-change-me';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function useSecureCookies(req) {
  if (process.env.COOKIE_SECURE === '0' || process.env.COOKIE_SECURE === 'false') return false;
  if (!isProduction()) return false;
  return Boolean(req?.secure);
}

function signedCookieOptions(maxAge, req) {
  const opts = { httpOnly: true, signed: true, sameSite: 'lax' };
  if (useSecureCookies(req)) opts.secure = true;
  if (maxAge != null) opts.maxAge = maxAge;
  return opts;
}

function sessionCsrfToken(sessionId) {
  return crypto.createHmac('sha256', COOKIE_SECRET).update(sessionId).digest('hex');
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function readSessionIdForCsrf(req) {
  if (process.env.SESSION_COOKIE_UNSIGNED === '1'
    || process.env.COOKIE_SECURE === '0'
    || process.env.COOKIE_SECURE === 'false') {
    return req.cookies?.sessionId || null;
  }
  return req.signedCookies?.sessionId || null;
}

function expectedCsrfToken(req) {
  const sessionId = readSessionIdForCsrf(req);
  if (sessionId) return sessionCsrfToken(sessionId);
  return req.signedCookies?.[GUEST_CSRF_COOKIE] || null;
}

function issueCsrfToken(req, res) {
  const sessionId = readSessionIdForCsrf(req);
  if (sessionId) return sessionCsrfToken(sessionId);

  let token = req.signedCookies?.[GUEST_CSRF_COOKIE];
  if (!token) {
    token = crypto.randomBytes(32).toString('hex');
    res.cookie(GUEST_CSRF_COOKIE, token, signedCookieOptions(60 * 60 * 1000, req));
  }
  return token;
}

function csrfField(token) {
  return `<input type="hidden" name="_csrf" value="${escapeHtml(token)}">`;
}

function assertValidCsrf(req) {
  const submitted = req.body?._csrf;
  const expected = expectedCsrfToken(req);
  if (!submitted || !expected || !timingSafeEqual(submitted, expected)) {
    throw new Error('Invalid or missing CSRF token. Please refresh the page and try again.');
  }
}

function safeBackHref(req) {
  const referer = req.get('Referer');
  if (!referer) return '/';
  try {
    const ref = new URL(referer);
    const host = req.get('host');
    if (!host || ref.host !== host) return '/';
    if (ref.protocol !== 'http:' && ref.protocol !== 'https:') return '/';
    const path = ref.pathname || '/';
    if (!path.startsWith('/') || path.startsWith('//')) return '/';
    return `${path}${ref.search || ''}`;
  } catch {
    return '/';
  }
}

function csrfMiddleware(errorPage) {
  return (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (req.path === '/profile/avatar') return next();
    if (req.path === '/api/messages/send-media') return next();
    if (/^\/api\/player\/[^/]+\/[^/]+\/wcl-runs$/.test(req.path)) return next();
    if (/^\/api\/player\/[^/]+\/[^/]+\/wcl-metrics$/.test(req.path)) return next();
    if (/^\/api\/player\/[^/]+\/[^/]+\/wcl-log-panel$/.test(req.path)) return next();
    if (/^\/api\/wcl-bench\//.test(req.path)) return next();
    if (req.path === '/api/wcl-health/audit') return next();
    // First-party analytics beacons (sendBeacon cannot set CSRF headers reliably)
    if (req.path === '/api/site-events') return next();
    // 2026-10-27 perf-monitor : beacon de temps de chargement (text/plain, validé + même origine dans perf-routes)
    if (req.path === '/api/perf') return next();
    // Discord Interactions (signed with Ed25519, no browser CSRF)
    if (req.path === '/api/discord/interactions') return next();
    try {
      assertValidCsrf(req);
      next();
    } catch (e) {
      res.status(403).send(errorPage(e.message, safeBackHref(req), 'Go back', res.locals?.cspNonce));
    }
  };
}

module.exports = {
  GUEST_CSRF_COOKIE,
  useSecureCookies,
  signedCookieOptions,
  issueCsrfToken,
  csrfField,
  assertValidCsrf,
  csrfMiddleware
};
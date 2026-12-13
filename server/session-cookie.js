const { signedCookieOptions, useSecureCookies } = require('./security');

const SESSION_COOKIE = 'sessionId';
const ONBOARDING_COOKIE = 'guezOnboarding';
const WATCHLIST_HINT_COOKIE = 'guezWatchlistHint';
const ONBOARDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const WATCHLIST_HINT_TTL_MS = 10 * 60 * 1000;

function usePlainSessionCookies() {
  return process.env.SESSION_COOKIE_UNSIGNED === '1'
    || process.env.COOKIE_SECURE === '0'
    || process.env.COOKIE_SECURE === 'false';
}

function sessionCookieOptions(maxAge, req) {
  if (usePlainSessionCookies()) {
    const opts = { httpOnly: true, sameSite: 'lax', path: '/' };
    if (useSecureCookies(req)) opts.secure = true;
    if (maxAge != null) opts.maxAge = maxAge;
    return opts;
  }
  return signedCookieOptions(maxAge, req);
}

function readSessionId(req) {
  if (usePlainSessionCookies()) {
    const plain = req.cookies?.[SESSION_COOKIE];
    if (plain && !plain.startsWith('s:')) return plain;
    return req.signedCookies?.[SESSION_COOKIE] || null;
  }
  return req.signedCookies?.[SESSION_COOKIE] || null;
}

function setSessionCookie(res, sessionId, maxAge, req) {
  clearSessionCookie(res, req);
  res.cookie(SESSION_COOKIE, sessionId, sessionCookieOptions(maxAge, req));
}

function clearSessionCookie(res, req) {
  res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
  res.clearCookie(SESSION_COOKIE, signedCookieOptions(undefined, req));
}

function readOnboardingCookie(req) {
  return req.cookies?.[ONBOARDING_COOKIE] === '1'
    || req.signedCookies?.[ONBOARDING_COOKIE] === '1';
}

function setOnboardingCookie(res, req) {
  res.cookie(ONBOARDING_COOKIE, '1', sessionCookieOptions(ONBOARDING_TTL_MS, req));
}

function clearOnboardingCookie(res, req) {
  res.clearCookie(ONBOARDING_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
  res.clearCookie(ONBOARDING_COOKIE, signedCookieOptions(undefined, req));
}

function readWatchlistHintCookie(req) {
  return req.cookies?.[WATCHLIST_HINT_COOKIE] === '1'
    || req.signedCookies?.[WATCHLIST_HINT_COOKIE] === '1';
}

function setWatchlistHintCookie(res, req) {
  res.cookie(WATCHLIST_HINT_COOKIE, '1', sessionCookieOptions(WATCHLIST_HINT_TTL_MS, req));
}

function clearWatchlistHintCookie(res, req) {
  res.clearCookie(WATCHLIST_HINT_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
  res.clearCookie(WATCHLIST_HINT_COOKIE, signedCookieOptions(undefined, req));
}

module.exports = {
  SESSION_COOKIE,
  ONBOARDING_COOKIE,
  WATCHLIST_HINT_COOKIE,
  usePlainSessionCookies,
  sessionCookieOptions,
  readSessionId,
  setSessionCookie,
  clearSessionCookie,
  readOnboardingCookie,
  setOnboardingCookie,
  clearOnboardingCookie,
  readWatchlistHintCookie,
  setWatchlistHintCookie,
  clearWatchlistHintCookie
};
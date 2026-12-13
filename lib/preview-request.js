/**
 * Request-scoped preview (guezio only). AsyncLocalStorage so getUserFromSession
 * and every route sees the fictional user or a guest, without logging guezio out.
 */

const { AsyncLocalStorage } = require('async_hooks');
const {
  normalizePersona,
  publicPreviewUser,
  canStartPreview,
  isPreviewSandboxUser
} = require('./preview-sandbox');

const als = new AsyncLocalStorage();
const COOKIE = 'guezPreviewPersona';

function readPreviewPersona(req) {
  const raw = req.cookies?.[COOKIE] || req.signedCookies?.[COOKIE] || '';
  return normalizePersona(raw);
}

function setPreviewPersonaCookie(res, req, persona, cookieOpts) {
  const p = normalizePersona(persona);
  if (!p) {
    clearPreviewPersonaCookie(res, req, cookieOpts);
    return;
  }
  res.cookie(COOKIE, p, { ...cookieOpts, maxAge: 8 * 60 * 60 * 1000 });
}

function clearPreviewPersonaCookie(res, req, cookieOpts) {
  res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
  if (cookieOpts) res.clearCookie(COOKIE, cookieOpts);
}

function previewAppliesToPath(req) {
  const p = String(req.path || req.url || '');
  if (p.startsWith('/admin')) return false;
  if (p.startsWith('/audit')) return false;
  if (p.startsWith('/logout')) return false;
  if (p.startsWith('/api/discord')) return false;
  return true;
}

function runPreviewContext(req, previewUser, persona, next) {
  als.run({ req, previewUser, persona }, next);
}

function activePreview() {
  return als.getStore() || null;
}

function wrapGetUserFromSession(orig) {
  return function getUserFromSessionWrapped(sessionId) {
    const real = orig(sessionId);
    const ctx = als.getStore();
    if (!ctx || !previewAppliesToPath(ctx.req)) return real;
    if (!canStartPreview(real) && !isPreviewSandboxUser(real)) return real;
    if (ctx.persona === 'guest') return null;
    if (ctx.previewUser) return publicPreviewUser(ctx.previewUser, ctx.persona);
    return real;
  };
}

module.exports = {
  COOKIE,
  readPreviewPersona,
  setPreviewPersonaCookie,
  clearPreviewPersonaCookie,
  previewAppliesToPath,
  runPreviewContext,
  activePreview,
  wrapGetUserFromSession
};

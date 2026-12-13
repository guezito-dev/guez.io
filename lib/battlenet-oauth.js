const crypto = require('crypto');
const https = require('https');
const { getBnetCredentials } = require('./load-api-secrets');

const AUTHORIZE_URL = 'https://oauth.battle.net/authorize';
const TOKEN_URL = 'https://oauth.battle.net/token';
const USERINFO_URL = 'https://oauth.battle.net/userinfo';
const DEFAULT_SCOPE = 'openid wow.profile';
const PENDING_COOKIE = 'bnetOauthPending';
const PENDING_TTL_MS = 10 * 60 * 1000;

function base64Url(buf) {
  return buf.toString('base64url');
}

function pendingSealSecret() {
  const secret = process.env.COOKIE_SECRET;
  if (!secret) throw new Error('COOKIE_SECRET required for Battle.net OAuth');
  return secret;
}

function sealPendingOAuth({ state, verifier, userId, flow = 'link' }) {
  const payload = JSON.stringify({
    state,
    verifier,
    flow,
    userId: flow === 'link' ? userId : null,
    exp: Date.now() + PENDING_TTL_MS
  });
  const body = base64Url(Buffer.from(payload, 'utf8'));
  const sig = crypto.createHmac('sha256', pendingSealSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function openPendingOAuth(token) {
  if (!token) return null;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', pendingSealSecret()).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed?.state || !parsed?.verifier || !parsed?.flow) return null;
    if (parsed.flow === 'link' && !parsed?.userId) return null;
    if (Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function postForm(url, fields) {
  const body = new URLSearchParams(fields).toString();
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { /* ignore */ }
        resolve({ status: res.statusCode || 0, data: parsed, raw: data });
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function getJson(url, accessToken) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { Authorization: `Bearer ${accessToken}` }
    }, (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch { /* ignore */ }
        resolve({ status: res.statusCode || 0, data: parsed, raw: data });
      });
    });
    req.on('error', reject);
  });
}

function getRedirectUri() {
  return process.env.BNET_REDIRECT_URI || 'https://guez.io/auth/battlenet/callback';
}

function getLoginRedirectUri() {
  return process.env.BNET_LOGIN_REDIRECT_URI || getRedirectUri();
}

function buildAuthorizeUrl({ state, challenge, redirectUri }) {
  const { clientId } = getBnetCredentials();
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri || getRedirectUri(),
    scope: process.env.BNET_OAUTH_SCOPE || DEFAULT_SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function exchangeAuthorizationCode(code, verifier, redirectUri) {
  const { clientId, clientSecret } = getBnetCredentials();
  const res = await postForm(TOKEN_URL, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri || getRedirectUri(),
    client_id: clientId,
    client_secret: clientSecret,
    code_verifier: verifier
  });
  if (res.status < 200 || res.status >= 300 || !res.data?.access_token) {
    const detail = res.data?.error_description || res.data?.error || res.raw || 'token exchange failed';
    throw new Error(`Battle.net token exchange failed: ${detail}`);
  }
  return res.data;
}

async function refreshAccessToken(refreshToken) {
  const { clientId, clientSecret } = getBnetCredentials();
  const res = await postForm(TOKEN_URL, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret
  });
  if (res.status < 200 || res.status >= 300 || !res.data?.access_token) {
    const detail = res.data?.error_description || res.data?.error || res.raw || 'refresh failed';
    throw new Error(`Battle.net token refresh failed: ${detail}`);
  }
  return res.data;
}

async function fetchUserInfo(accessToken) {
  const res = await getJson(USERINFO_URL, accessToken);
  if (res.status < 200 || res.status >= 300 || !res.data?.sub) {
    throw new Error('Battle.net userinfo request failed');
  }
  return res.data;
}

function tokenExpiresAt(expiresInSec) {
  const ms = Math.max(60, Number(expiresInSec) || 3600) * 1000;
  return new Date(Date.now() + ms - 60 * 1000).toISOString();
}

let clientAccessToken = null;
let clientAccessTokenExpiresAt = 0;

/** App token for public Game Data / Profile APIs (character statistics, etc.). */
async function getBnetClientAccessToken() {
  if (clientAccessToken && Date.now() < clientAccessTokenExpiresAt) return clientAccessToken;
  const { clientId, clientSecret } = getBnetCredentials();
  const res = await postForm(TOKEN_URL, {
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret
  });
  if (res.status < 200 || res.status >= 300 || !res.data?.access_token) return null;
  clientAccessToken = res.data.access_token;
  const ttlSec = Math.max(60, Number(res.data.expires_in) || 3600);
  clientAccessTokenExpiresAt = Date.now() + (ttlSec - 60) * 1000;
  return clientAccessToken;
}

module.exports = {
  PENDING_COOKIE,
  PENDING_TTL_MS,
  createPkcePair,
  sealPendingOAuth,
  openPendingOAuth,
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  refreshAccessToken,
  fetchUserInfo,
  getBnetClientAccessToken,
  tokenExpiresAt,
  getRedirectUri,
  getLoginRedirectUri
};
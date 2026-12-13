const https = require('https');
const { clientId, clientSecret } = require('../config/warcraftlogs');

let cachedToken = null;
let tokenExpiresAt = 0;

/**
 * Fetch a fresh access token using client credentials (Warcraft Logs v2 API).
 * Token is cached in-memory for ~1 hour.
 */
async function getWclAccessToken(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedToken && now < tokenExpiresAt - 30000) {
    return cachedToken;
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const postData = 'grant_type=client_credentials';

  const options = {
    hostname: 'www.warcraftlogs.com',
    path: '/oauth/token',
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postData)
    }
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      res.setEncoding('utf8'); // keep multi-byte chars intact across chunks
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.access_token) {
            cachedToken = json.access_token;
            // expires_in is usually 3600
            const ttlMs = (json.expires_in || 3600) * 1000;
            tokenExpiresAt = Date.now() + ttlMs;
            resolve(cachedToken);
          } else {
            reject(new Error('No access_token in response: ' + data));
          }
        } catch (e) {
          reject(new Error('Failed to parse token response: ' + data));
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

/**
 * Convenience: return Authorization header value for v2 queries.
 */
async function getWclAuthHeader(forceRefresh = false) {
  const token = await getWclAccessToken(forceRefresh);
  return `Bearer ${token}`;
}

module.exports = {
  getWclAccessToken,
  getWclAuthHeader,
  // raw creds if a script really needs them (avoid in client bundles!)
  clientId,
  clientSecret
};

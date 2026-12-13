const crypto = require('crypto');
const https = require('https');

const HIBP_TIMEOUT_MS = 2500;

function sha1Hex(password) {
  return crypto.createHash('sha1').update(String(password), 'utf8').digest('hex').toUpperCase();
}

function queryHibpRange(prefix) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      `https://api.pwnedpasswords.com/range/${prefix}`,
      { headers: { 'User-Agent': 'guez.io-password-check' }, timeout: HIBP_TIMEOUT_MS },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HIBP HTTP ${res.statusCode}`));
          return;
        }
        let body = '';
        res.setEncoding('utf8'); // utf8 decoder: multi-byte char split across chunks must not become U+FFFD (2026-10-24)
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve(body));
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('HIBP timeout'));
    });
    req.on('error', reject);
  });
}

async function isPasswordBreached(password) {
  const hash = sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const body = await queryHibpRange(prefix);
  return body.split('\n').some((line) => {
    const [hashSuffix] = line.trim().split(':');
    return hashSuffix === suffix;
  });
}

async function assertPasswordNotBreached(password) {
  try {
    const breached = await isPasswordBreached(password);
    if (breached) {
      throw new Error('This password appears in a known data breach. Choose a different password.');
    }
  } catch (e) {
    if (e.message.includes('data breach')) throw e;
    console.warn('[password-breach] check skipped:', e.message);
  }
}

module.exports = { assertPasswordNotBreached };
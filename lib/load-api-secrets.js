const fs = require('fs');
const path = require('path');

// 2026-10-02: overridable for consumers that must not read the default secrets file
// (set GUEZ_IO_API_SECRETS to an alternate env file, e.g. a bridge running as another user).
const ENV_PATH = process.env.GUEZ_IO_API_SECRETS || path.join(__dirname, '../data/api-secrets.env');
let loaded = false;

function loadApiSecrets() {
  if (loaded) return;
  loaded = true;
  let content;
  try {
    content = fs.readFileSync(ENV_PATH, 'utf8');
  } catch (err) {
    // Unreadable / missing file: fall back to process.env (requireEnv still throws if a key is absent).
    if (err && (err.code === 'EACCES' || err.code === 'ENOENT' || err.code === 'EPERM')) {
      console.warn(`[load-api-secrets] ${err.code} on ${ENV_PATH}, using process.env only`);
      return;
    }
    throw err;
  }
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function requireEnv(name) {
  loadApiSecrets();
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env: ${name}`);
  return value;
}

function getRioAccessKey() {
  return getRioAccessKeys()[0];
}

function getRioAccessKeys() {
  loadApiSecrets();
  const keys = [];
  const primary = process.env.RIO_ACCESS_KEY;
  if (primary) keys.push(primary);
  for (let i = 2; i <= 8; i++) {
    const extra = process.env[`RIO_ACCESS_KEY_${i}`];
    if (extra && !keys.includes(extra)) keys.push(extra);
  }
  if (keys.length === 0) throw new Error('Missing required env: RIO_ACCESS_KEY');
  return keys;
}

function getWclCredentials() {
  return {
    clientId: requireEnv('WCL_CLIENT_ID'),
    clientSecret: requireEnv('WCL_CLIENT_SECRET')
  };
}

/** Patreon tier cap when WCL rateLimitData lags (Silver 3600, Gold 9000, Platinum 18000). */
function getWclApiLimitOverride() {
  loadApiSecrets();
  const value = Number(process.env.WCL_API_LIMIT_PER_HOUR);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function getBnetCredentials() {
  return {
    clientId: requireEnv('BNET_CLIENT_ID'),
    clientSecret: requireEnv('BNET_CLIENT_SECRET')
  };
}

function getDiscordWatchlistWebhookUrl() {
  loadApiSecrets();
  const value = String(process.env.DISCORD_WATCHLIST_WEBHOOK_URL || '').trim();
  return value || null;
}

function getDiscordNewsWebhookUrl() {
  loadApiSecrets();
  const value = String(process.env.DISCORD_NEWS_WEBHOOK_URL || '').trim();
  return value || null;
}

function getDiscordWatchlistUsername() {
  loadApiSecrets();
  return String(process.env.DISCORD_WATCHLIST_USERNAME || 'guezio').trim().toLowerCase();
}

function getDiscordWatchlistGroupName() {
  loadApiSecrets();
  return String(process.env.DISCORD_WATCHLIST_GROUP_NAME || 'BLUE TEAM').trim();
}

function getDiscordWatchlistGroupId() {
  loadApiSecrets();
  const value = Number(process.env.DISCORD_WATCHLIST_GROUP_ID);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function getDiscordPublicKey() {
  loadApiSecrets();
  const value = String(process.env.DISCORD_PUBLIC_KEY || '').trim();
  return value || null;
}

function getDiscordApplicationId() {
  loadApiSecrets();
  const value = String(process.env.DISCORD_APPLICATION_ID || '').trim();
  return value || null;
}

function getDiscordBotToken() {
  loadApiSecrets();
  const value = String(process.env.DISCORD_BOT_TOKEN || '').trim();
  return value || null;
}

function getDiscordGuildId() {
  loadApiSecrets();
  const value = String(process.env.DISCORD_GUILD_ID || '').trim();
  return value || null;
}

/**
 * Optional Giphy API key for live GIF search in PM.
 * When unset, the built-in reaction GIF catalog is used (no signup required).
 */
function getGiphyApiKey() {
  loadApiSecrets();
  const value = String(
    process.env.GIPHY_API_KEY
    || process.env.GIPHY_KEY
    || ''
  ).trim();
  return value || null;
}

/** @deprecated use getGiphyApiKey */
function getTenorApiKey() {
  return getGiphyApiKey();
}

module.exports = {
  loadApiSecrets,
  requireEnv,
  getRioAccessKey,
  getRioAccessKeys,
  getWclCredentials,
  getWclApiLimitOverride,
  getBnetCredentials,
  getDiscordWatchlistWebhookUrl,
  getDiscordNewsWebhookUrl,
  getDiscordWatchlistUsername,
  getDiscordWatchlistGroupName,
  getDiscordWatchlistGroupId,
  getDiscordPublicKey,
  getDiscordApplicationId,
  getDiscordBotToken,
  getDiscordGuildId,
  getGiphyApiKey,
  getTenorApiKey
};
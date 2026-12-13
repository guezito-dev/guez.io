/**
 * Discord Interactions (HTTP) helpers: Ed25519 verify + follow-up edits.
 * No gateway; slash commands hit POST /api/discord/interactions.
 */

const crypto = require('crypto');
const https = require('https');

const INTERACTION_TYPE = {
  PING: 1,
  APPLICATION_COMMAND: 2,
  MESSAGE_COMPONENT: 3,
  APPLICATION_COMMAND_AUTOCOMPLETE: 4,
  MODAL_SUBMIT: 5
};

const INTERACTION_RESPONSE_TYPE = {
  PONG: 1,
  CHANNEL_MESSAGE_WITH_SOURCE: 4,
  DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE: 5,
  APPLICATION_COMMAND_AUTOCOMPLETE_RESULT: 8
};

/** SPKI DER prefix for a raw 32-byte Ed25519 public key */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function getDiscordPublicKey() {
  try {
    return require('./load-api-secrets').getDiscordPublicKey();
  } catch {
    return String(process.env.DISCORD_PUBLIC_KEY || '').trim() || null;
  }
}

function getDiscordApplicationId() {
  try {
    return require('./load-api-secrets').getDiscordApplicationId();
  } catch {
    return String(process.env.DISCORD_APPLICATION_ID || '').trim() || null;
  }
}

function getDiscordBotToken() {
  try {
    return require('./load-api-secrets').getDiscordBotToken();
  } catch {
    return String(process.env.DISCORD_BOT_TOKEN || '').trim() || null;
  }
}

function getDiscordGuildId() {
  try {
    return require('./load-api-secrets').getDiscordGuildId();
  } catch {
    const v = String(process.env.DISCORD_GUILD_ID || '').trim();
    return v || null;
  }
}

/** Public OAuth2 invite: bot + slash commands. */
const DISCORD_BOT_INVITE_FALLBACK_CLIENT_ID = '1530269595850772540';

function getDiscordBotInviteUrl() {
  const clientId =
    getDiscordApplicationId() ||
    String(process.env.DISCORD_APPLICATION_ID || '').trim() ||
    DISCORD_BOT_INVITE_FALLBACK_CLIENT_ID;
  // Prefer %20 (Discord docs / OAuth screens); URLSearchParams would emit +.
  return (
    'https://discord.com/oauth2/authorize'
    + `?client_id=${encodeURIComponent(clientId)}`
    + '&scope=bot%20applications.commands'
  );
}

/**
 * Verify Discord X-Signature-Ed25519 using Node crypto (no extra deps).
 * @param {string} publicKeyHex
 * @param {string} signatureHex
 * @param {string} timestamp
 * @param {string|Buffer} rawBody
 */
function verifyDiscordEd25519(publicKeyHex, signatureHex, timestamp, rawBody) {
  if (!publicKeyHex || !signatureHex || !timestamp || rawBody == null) return false;
  try {
    const keyBytes = Buffer.from(String(publicKeyHex).trim(), 'hex');
    const sig = Buffer.from(String(signatureHex).trim(), 'hex');
    if (keyBytes.length !== 32 || sig.length !== 64) return false;

    const keyObject = crypto.createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, keyBytes]),
      format: 'der',
      type: 'spki'
    });
    const message = Buffer.concat([
      Buffer.from(String(timestamp), 'utf8'),
      Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8')
    ]);
    return crypto.verify(null, message, keyObject, sig);
  } catch {
    return false;
  }
}

function verifyIncomingDiscordRequest(req) {
  const publicKey = getDiscordPublicKey();
  if (!publicKey) return { ok: false, reason: 'no_public_key' };
  const signature = req.get('X-Signature-Ed25519') || req.get('x-signature-ed25519');
  const timestamp = req.get('X-Signature-Timestamp') || req.get('x-signature-timestamp');
  const rawBody = req.rawBody;
  if (!rawBody) return { ok: false, reason: 'no_raw_body' };
  if (!verifyDiscordEd25519(publicKey, signature, timestamp, rawBody)) {
    return { ok: false, reason: 'bad_signature' };
  }
  return { ok: true };
}

function interactionOptionValue(interaction, name) {
  const options = interaction?.data?.options || [];
  const opt = options.find((o) => o.name === name);
  return opt?.value;
}

function httpsJson(method, urlPath, body, headers = {}) {
  const payload = body == null ? null : JSON.stringify(body);
  return new Promise((resolve) => {
    const req = https.request({
      hostname: 'discord.com',
      path: urlPath,
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'guez.io-discord-bot (https://guez.io, 1.0)',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers
      }
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data });
      });
    });
    req.on('error', (err) => resolve({ ok: false, status: 0, data: { error: err.message } }));
    req.setTimeout(15000, () => {
      req.destroy();
      resolve({ ok: false, status: 0, data: { error: 'timeout' } });
    });
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * Interaction tokens must NOT be encodeURIComponent'd (base64 can include "=" which breaks the path).
 */
function interactionWebhookPath(applicationId, interactionToken, suffix = '') {
  const appId = String(applicationId || getDiscordApplicationId() || '').trim();
  const token = String(interactionToken || '').trim();
  if (!appId || !token) return null;
  const base = `/api/v10/webhooks/${appId}/${token}`;
  return suffix ? `${base}${suffix}` : base;
}

/**
 * Edit the original deferred interaction response (uses interaction token, no bot auth).
 */
async function editOriginalInteractionResponse(applicationId, interactionToken, payload) {
  const path = interactionWebhookPath(applicationId, interactionToken, '/messages/@original');
  if (!path) {
    return { ok: false, status: 0, data: { error: 'missing app id or token' } };
  }
  return httpsJson('PATCH', path, payload);
}

/**
 * Fallback: post a follow-up message on the interaction token webhook.
 */
async function createFollowupInteractionMessage(applicationId, interactionToken, payload) {
  const path = interactionWebhookPath(applicationId, interactionToken, '');
  if (!path) {
    return { ok: false, status: 0, data: { error: 'missing app id or token' } };
  }
  return httpsJson('POST', path, payload);
}

/**
 * Deliver final payload after a deferred ACK (edit original, then follow-up if needed).
 */
async function deliverDeferredInteractionResult(applicationId, interactionToken, payload) {
  const appId = applicationId || getDiscordApplicationId();
  const edited = await editOriginalInteractionResponse(appId, interactionToken, payload);
  if (edited.ok) return { ...edited, via: 'edit' };
  console.warn(
    '[discord] edit @original failed',
    edited.status,
    JSON.stringify(edited.data)?.slice(0, 300)
  );
  const follow = await createFollowupInteractionMessage(appId, interactionToken, payload);
  if (!follow.ok) {
    console.warn(
      '[discord] follow-up POST failed',
      follow.status,
      JSON.stringify(follow.data)?.slice(0, 300)
    );
  }
  return { ...follow, via: 'followup', editStatus: edited.status };
}

const BOT_APPLICATION_DESCRIPTION = [
  'guez.io Mythic+ helper.',
  '/rank Name-Realm shows FR and EU ranks plus guez.io, Raider.io and Warcraft Logs links.'
].join(' ');

function discordAuthHeaders(token) {
  return { Authorization: `Bot ${token}` };
}

function applicationCommandsPath(appId, guildId = null) {
  const app = encodeURIComponent(appId);
  if (guildId) {
    return `/api/v10/applications/${app}/guilds/${encodeURIComponent(guildId)}/commands`;
  }
  return `/api/v10/applications/${app}/commands`;
}

/**
 * Register /rank + /cutoffs (guild + global). Guild PUT bulk-overwrites leftover
 * per-player commands. Global commands reach other servers (up to about 1 hour).
 * @param {object} [_db] unused; kept so existing callers can pass db
 */
async function registerGuezioSlashCommand(_db) {
  const appId = getDiscordApplicationId();
  const token = getDiscordBotToken();
  if (!appId || !token) {
    throw new Error('DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN are required to register commands.');
  }

  const { RANK_SLASH_COMMAND } = require('./discord-rank-command');
  const { CUTOFFS_SLASH_COMMAND } = require('./discord-cutoffs-command');
  const commands = [RANK_SLASH_COMMAND, CUTOFFS_SLASH_COMMAND];
  const auth = discordAuthHeaders(token);
  const guildId = getDiscordGuildId();

  const guildResult = guildId
    ? await httpsJson('PUT', applicationCommandsPath(appId, guildId), commands, auth)
    : null;
  const globalResult = await httpsJson(
    'PUT',
    applicationCommandsPath(appId),
    commands,
    auth
  );

  const ok = Boolean((guildResult ? guildResult.ok : true) && globalResult.ok);
  return {
    ok,
    status: ok ? 200 : (guildResult && !guildResult.ok ? guildResult.status : globalResult.status),
    data: {
      guild: guildResult?.data || null,
      global: globalResult.data
    },
    scope: guildId ? `guild:${guildId}+global` : 'global',
    commands,
    guildCommands: commands,
    globalCommands: commands,
    guild: guildResult,
    global: globalResult
  };
}

/** @deprecated kept for callers that still import the single-command constant */
const GUEZIO_SLASH_COMMAND = {
  name: 'guezio',
  description: 'Guezio: missing timed keys for next RESI level',
  type: 1
};

/**
 * Update Discord application description (shown on the bot profile / integration).
 */
async function updateDiscordApplicationProfile(overrides = {}) {
  const token = getDiscordBotToken();
  if (!token) throw new Error('DISCORD_BOT_TOKEN is required.');

  const body = {
    description: overrides.description || BOT_APPLICATION_DESCRIPTION,
    ...overrides
  };
  // Only send known safe fields
  const payload = {};
  if (body.description != null) payload.description = String(body.description).slice(0, 400);

  return httpsJson('PATCH', '/api/v10/applications/@me', payload, {
    Authorization: `Bot ${token}`
  });
}

/**
 * Update the bot user username (optional). Returns Discord API result.
 */
async function updateDiscordBotUsername(username) {
  const token = getDiscordBotToken();
  if (!token) throw new Error('DISCORD_BOT_TOKEN is required.');
  const name = String(username || '').trim().slice(0, 32);
  if (!name) throw new Error('username required');
  return httpsJson('PATCH', '/api/v10/users/@me', { username: name }, {
    Authorization: `Bot ${token}`
  });
}

/**
 * Fetch bot + application public-facing info (for logs / verification).
 */
async function fetchDiscordBotInfo() {
  const token = getDiscordBotToken();
  if (!token) throw new Error('DISCORD_BOT_TOKEN is required.');
  const [me, app] = await Promise.all([
    httpsJson('GET', '/api/v10/users/@me', null, { Authorization: `Bot ${token}` }),
    httpsJson('GET', '/api/v10/applications/@me', null, { Authorization: `Bot ${token}` })
  ]);
  return { me, app };
}

const BOT_GUILDS_CACHE_MS = 2 * 60 * 1000;
let botGuildsCache = { at: 0, result: null };

/**
 * Guilds where the guezio bot is installed (GET /users/@me/guilds).
 */
async function fetchDiscordBotGuilds({ bypassCache = false } = {}) {
  if (!bypassCache && botGuildsCache.result && Date.now() - botGuildsCache.at < BOT_GUILDS_CACHE_MS) {
    return botGuildsCache.result;
  }
  const token = getDiscordBotToken();
  if (!token) {
    return { ok: false, status: 0, guilds: [], error: 'missing_bot_token' };
  }
  const res = await httpsJson(
    'GET',
    '/api/v10/users/@me/guilds?with_counts=true',
    null,
    { Authorization: `Bot ${token}` }
  );
  const guilds = Array.isArray(res.data) ? res.data : [];
  const result = {
    ok: res.ok,
    status: res.status,
    error: res.ok ? null : (res.data?.message || `http_${res.status}`),
    guilds: guilds.map((g) => ({
      id: String(g.id || ''),
      name: String(g.name || 'Sans nom'),
      icon: g.icon || null,
      owner: Boolean(g.owner),
      iconUrl: g.icon
        ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=64`
        : null,
      memberCount: Number(g.approximate_member_count) || null
    })).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  };
  if (result.ok) botGuildsCache = { at: Date.now(), result };
  return result;
}

module.exports = {
  INTERACTION_TYPE,
  INTERACTION_RESPONSE_TYPE,
  GUEZIO_SLASH_COMMAND,
  BOT_APPLICATION_DESCRIPTION,
  getDiscordPublicKey,
  getDiscordApplicationId,
  getDiscordBotInviteUrl,
  getDiscordBotToken,
  getDiscordGuildId,
  verifyDiscordEd25519,
  verifyIncomingDiscordRequest,
  interactionOptionValue,
  editOriginalInteractionResponse,
  createFollowupInteractionMessage,
  deliverDeferredInteractionResult,
  registerGuezioSlashCommand,
  updateDiscordApplicationProfile,
  updateDiscordBotUsername,
  fetchDiscordBotInfo,
  fetchDiscordBotGuilds
};

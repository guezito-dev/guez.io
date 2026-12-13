#!/usr/bin/env node
/**
 * Register Discord slash commands: /rank + /cutoffs (guild + global).
 *
 * Requires in data/api-secrets.env:
 *   DISCORD_APPLICATION_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID (recommended)
 *
 * Usage:
 *   cd backend && node register-discord-commands.js
 */

const path = require('path');
process.chdir(path.join(__dirname, '..'));

const {
  registerGuezioSlashCommand,
  updateDiscordApplicationProfile,
  fetchDiscordBotInfo,
  getDiscordGuildId,
  getDiscordApplicationId
} = require('../lib/discord-interactions');
const { RANK_SLASH_COMMAND } = require('../lib/discord-rank-command');
const { CUTOFFS_SLASH_COMMAND } = require('../lib/discord-cutoffs-command');
const db = require('../server/db');

async function main() {
  console.log('Updating Discord application description…');
  const profile = await updateDiscordApplicationProfile();
  if (!profile.ok) {
    console.warn('Profile update failed', profile.status, JSON.stringify(profile.data));
  } else {
    console.log('  description OK');
  }

  const planned = [RANK_SLASH_COMMAND, CUTOFFS_SLASH_COMMAND];
  console.log(`Registering ${planned.length} slash command(s)…`);
  console.log('  application:', getDiscordApplicationId() || '(missing)');
  console.log(
    '  scope:',
    getDiscordGuildId()
      ? `guild ${getDiscordGuildId()} + global ( /rank /cutoffs )`
      : 'global (up to ~1h)'
  );
  for (const cmd of planned) {
    console.log(`  /${cmd.name} — ${cmd.description}`);
  }

  const result = await registerGuezioSlashCommand(db);
  if (!result.ok) {
    console.error('FAILED', result.status, JSON.stringify(result.data, null, 2));
    process.exit(1);
  }
  const guildCmds = Array.isArray(result.guild?.data) ? result.guild.data : [];
  const globalCmds = Array.isArray(result.global?.data) ? result.global.data : [];
  console.log(
    'OK',
    result.scope,
    'guild',
    guildCmds.map((c) => `/${c.name}`).join(' ') || '(none)',
    '| global',
    globalCmds.map((c) => `/${c.name}`).join(' ') || '(none)'
  );

  try {
    const info = await fetchDiscordBotInfo();
    if (info.me?.ok) {
      console.log('Bot user:', info.me.data?.username, `id=${info.me.data?.id}`);
    }
    if (info.app?.ok) {
      console.log('App:', info.app.data?.name, '|', String(info.app.data?.description || '').slice(0, 140));
    }
  } catch { /* optional */ }

  console.log('Interactions URL: https://guez.io/api/discord/interactions');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

/**
 * Discord Interactions endpoint for slash commands.
 * POST /api/discord/interactions
 *
 * Active: /rank player:Name-Realm → FR + EU ranks + 1% / 0.1% pts
 *         /cutoffs → EU Top 1% and Top 0.1% scores
 */

const {
  INTERACTION_TYPE,
  INTERACTION_RESPONSE_TYPE,
  verifyIncomingDiscordRequest,
  deliverDeferredInteractionResult,
  interactionOptionValue,
  getDiscordPublicKey,
  getDiscordApplicationId
} = require('../lib/discord-interactions');
const { recordCommand } = require('../lib/discord-stats');
const {
  RANK_COMMAND_NAME,
  RANK_SLASH_COMMAND,
  buildRankAutocompleteChoices,
  buildRankReport
} = require('../lib/discord-rank-command');
const {
  CUTOFFS_COMMAND_NAME,
  CUTOFFS_SLASH_COMMAND,
  buildCutoffsReport
} = require('../lib/discord-cutoffs-command');

/** Prefer immediate reply when Raider.io is fast enough (Discord 3s ACK limit). */
const IMMEDIATE_REPLY_BUDGET_MS = 2200;

function reportToInteractionData(report) {
  if (report?.ok) {
    return { embeds: report.embeds };
  }
  return {
    content: report?.content || 'Error.',
    flags: 64
  };
}

function registerDiscordRoutes(app, { db }) {
  app.post('/api/discord/interactions', async (req, res) => {
    const verified = verifyIncomingDiscordRequest(req);
    if (!verified.ok) {
      if (verified.reason === 'no_public_key') {
        console.warn('[discord] DISCORD_PUBLIC_KEY missing');
      } else {
        console.warn(`[discord] bad signature: ${verified.reason}`);
      }
      return res.status(401).send('invalid request signature');
    }

    const interaction = req.body;
    if (!interaction || typeof interaction !== 'object') {
      return res.status(400).json({ error: 'invalid body' });
    }

    if (interaction.type === INTERACTION_TYPE.PING) {
      return res.json({ type: INTERACTION_RESPONSE_TYPE.PONG });
    }

    if (interaction.type === INTERACTION_TYPE.APPLICATION_COMMAND_AUTOCOMPLETE) {
      const commandName = String(interaction.data?.name || '').toLowerCase();
      let choices = [];
      if (commandName === RANK_COMMAND_NAME) {
        const focused = (interaction.data?.options || []).find((o) => o.focused);
        try {
          choices = buildRankAutocompleteChoices(focused?.value);
        } catch (err) {
          console.warn('[discord] /rank autocomplete failed:', err.message);
        }
      }
      return res.json({
        type: INTERACTION_RESPONSE_TYPE.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
        data: { choices }
      });
    }

    if (interaction.type !== INTERACTION_TYPE.APPLICATION_COMMAND) {
      return res.status(400).json({ error: 'unsupported interaction' });
    }

    const commandName = String(interaction.data?.name || '').toLowerCase();
    const appId = getDiscordApplicationId() || interaction.application_id;
    console.log(`[discord] /${commandName} interaction=${interaction.id}`);
    // 2026-11-01 discord-stats : 1 ligne par interaction (dédoublonnée sur interaction.id), jamais bloquant ;
    // appelé APRÈS res.json (les E/S fichier ne retardent jamais la réponse à Discord).
    const countCommand = (ok, via) => {
      try {
        recordCommand({ interactionId: interaction.id, cmd: commandName, guildId: interaction.guild_id || null, ok, via });
      } catch { /* stats jamais bloquantes */ }
    };

    if (commandName !== RANK_COMMAND_NAME && commandName !== CUTOFFS_COMMAND_NAME) {
      res.json({
        type: INTERACTION_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          content: `Unknown command \`/${commandName}\`. Use \`/rank\` or \`/cutoffs\`.`,
          flags: 64
        }
      });
      countCommand(false, 'immediate');
      return;
    }

    const reportPromise = (commandName === CUTOFFS_COMMAND_NAME
      ? buildCutoffsReport()
      : buildRankReport(interactionOptionValue(interaction, 'player')))
      .catch((err) => {
        console.error(`[discord] /${commandName} report error:`, err.message);
        return {
          ok: false,
          content: 'Failed to load ranks. Try again in a moment.'
        };
      });

    // Race: answer immediately if report is ready before budget; else defer.
    const raced = await Promise.race([
      reportPromise.then((report) => ({ kind: 'ready', report })),
      new Promise((resolve) => {
        setTimeout(() => resolve({ kind: 'slow' }), IMMEDIATE_REPLY_BUDGET_MS);
      })
    ]);

    if (raced.kind === 'ready') {
      const data = reportToInteractionData(raced.report);
      console.log(
        `[discord] /${commandName} immediate ok=${Boolean(raced.report?.ok)}`
      );
      res.json({
        type: INTERACTION_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
        data
      });
      countCommand(Boolean(raced.report?.ok), 'immediate');
      return;
    }

    // Slow path: ACK with thinking… then edit/follow-up.
    if (!res.headersSent) {
      res.json({
        type: INTERACTION_RESPONSE_TYPE.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE
      });
    }
    console.log(`[discord] /${commandName} deferred`);

    try {
      const report = await reportPromise;
      const data = reportToInteractionData(report);
      const delivered = await deliverDeferredInteractionResult(
        appId,
        interaction.token,
        data
      );
      console.log(
        `[discord] /${commandName} delivered via=${delivered.via} ok=${delivered.ok} status=${delivered.status}`
      );
      countCommand(Boolean(delivered.ok && report?.ok), 'deferred');
    } catch (err) {
      console.error(`[discord] /${commandName} failed:`, err.message);
      try {
        await deliverDeferredInteractionResult(appId, interaction.token, {
          content: 'Failed to load ranks. Try again in a moment.',
          flags: 64
        });
      } catch (e2) {
        console.error('[discord] deliver error failed:', e2.message);
      }
      countCommand(false, 'deferred');
    }
  });

  app.get('/api/discord/health', (_req, res) => {
    let commands = [];
    try {
      commands = [RANK_SLASH_COMMAND.name, CUTOFFS_SLASH_COMMAND.name];
    } catch { /* ignore */ }
    res.json({
      ok: true,
      configured: Boolean(getDiscordPublicKey() && getDiscordApplicationId()),
      commands,
      interactionsPath: '/api/discord/interactions'
    });
  });
}

module.exports = { registerDiscordRoutes };

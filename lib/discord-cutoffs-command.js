/**
 * Slash command /cutoffs: EU Mythic+ scores for Top 1% and Top 0.1%.
 * Shared formatters for /rank progress lines (Discord has no charts).
 */

const {
  fetchSeasonCutoffs,
  getTop01CutoffScore,
  getTop1CutoffScore,
  formatCutoffGap
} = require('./rio-score');
const { SEASON } = require('../config/seasons');
function formatParisDateTime(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

const EMBED_COLOR = 0x10b981;
const CUTOFFS_PAGE_URL = `https://raider.io/mythic-plus/cutoffs/${SEASON}/eu`;
const CUTOFFS_COMMAND_NAME = 'cutoffs';

const CUTOFFS_SLASH_COMMAND = {
  name: CUTOFFS_COMMAND_NAME,
  description: 'EU Mythic+ scores for Top 1% and Top 0.1%',
  type: 1
};

function formatScore1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '…';
  return (Math.round(n * 10) / 10).toFixed(1);
}

function asciiBar(percent, width = 10) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const filled = Math.round((p / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, width - filled))}`;
}

function cutoffGoalLine(label, playerScore, cutoffScore) {
  const goal = formatCutoffGap(playerScore, cutoffScore);
  if (!goal) return null;
  const cutoff = formatScore1(goal.cutoff);
  if (goal.reached) {
    return `**${label}** reached · ${cutoff}`;
  }
  const score = Number(playerScore) || 0;
  const pct = Math.min(99, Math.max(1, Math.round((score / goal.cutoff) * 100)));
  return `**${label}** +${formatScore1(goal.gap)} pts  \`${asciiBar(pct)}\`  ${formatScore1(score)} → ${cutoff}`;
}

function cutoffProgressLines(playerScore, cutoffs) {
  if (playerScore == null) return [];
  return [
    cutoffGoalLine('Top 1% EU', playerScore, getTop1CutoffScore(cutoffs)),
    cutoffGoalLine('Top 0.1% EU', playerScore, getTop01CutoffScore(cutoffs))
  ].filter(Boolean);
}

function populationBit(entry) {
  const n = Number(entry?.quantilePopulationCount);
  if (!Number.isFinite(n) || n <= 0) return '';
  return ` (~${n.toLocaleString('en-GB')} players)`;
}

async function buildCutoffsReport() {
  const cutoffs = await fetchSeasonCutoffs('eu');
  const top1 = getTop1CutoffScore(cutoffs);
  const top01 = getTop01CutoffScore(cutoffs);
  if (!top1 && !top01) {
    return {
      ok: false,
      content: 'EU cutoffs are unavailable right now. Try again in a moment.',
      ephemeral: true
    };
  }
  const p990 = cutoffs?.p990?.all;
  const p999 = cutoffs?.p999?.all;
  const total = Number(p990?.totalPopulationCount || p999?.totalPopulationCount);
  const lines = [
    top1 != null ? `**Top 1% EU** ${formatScore1(top1)}${populationBit(p990)}` : null,
    top01 != null ? `**Top 0.1% EU** ${formatScore1(top01)}${populationBit(p999)}` : null,
    Number.isFinite(total) && total > 0
      ? `EU ranked players: ${total.toLocaleString('en-GB')}`
      : null
  ].filter((x) => x != null);

  return {
    ok: true,
    embeds: [{
      author: {
        name: 'EU Mythic+ cutoffs',
        url: CUTOFFS_PAGE_URL,
        icon_url: 'https://cdn.raiderio.net/images/brand/icon-180.png'
      },
      description: lines.join('\n').slice(0, 4096),
      color: EMBED_COLOR,
      footer: { text: formatParisDateTime() }
    }]
  };
}

module.exports = {
  CUTOFFS_COMMAND_NAME,
  CUTOFFS_SLASH_COMMAND,
  cutoffProgressLines,
  buildCutoffsReport,
  formatScore1
};

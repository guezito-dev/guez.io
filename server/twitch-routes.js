const path = require('path');
const boardsMod = require('../config/boards');
const { ACTIVE_SEASON_ID } = require('../config/seasons');
const BOARDS = typeof boardsMod.getBoardsForSeason === 'function'
  ? boardsMod.getBoardsForSeason(ACTIVE_SEASON_ID)
  : boardsMod;
const {
  resolveTwitchProfilesForBoard,
  resolveTwitchProfilesForAllSpecs,
  getTwitchLiveSummaryResponse,
  twitchLiveSummaryPath,
  normalizeRegionId
} = require('../lib/twitch-handles');
const { loadStore } = require('../lib/site-access');

const ALL_SPECS_BOARD_ID = 'all-specs';
const VALID_BOARDS = new Set([...BOARDS.map((board) => board.id), ALL_SPECS_BOARD_ID]);

function publicVipHandles() {
  try {
    const vips = loadStore().vips || [];
    return vips
      .map((row) => String(row && row.handle || '').trim().toLowerCase())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function registerTwitchRoutes(app, { ROOT, DATA_DIR }) {
  const cachePath = path.join(DATA_DIR, 'twitch-profiles-cache.json');

  app.get('/api/twitch-live-summary', async (req, res) => {
    try {
      const refreshLive = req.query.refresh === '1';
      const regionId = normalizeRegionId(req.query.region);
      const regionSummaryPath = twitchLiveSummaryPath(DATA_DIR, regionId);
      const summary = await getTwitchLiveSummaryResponse(ROOT, cachePath, regionSummaryPath, { refreshLive, regionId });
      res.json({
        liveCount: summary.liveCount,
        liveEntries: summary.liveEntries,
        liveCharacters: summary.liveCharacters,
        updatedAt: summary.updatedAt || null,
        vipHandles: publicVipHandles()
      });
    } catch (err) {
      console.error('[twitch-live-summary]', err);
      res.status(500).json({ error: 'Failed to load Twitch live summary.' });
    }
  });

  app.get('/api/twitch-handles', async (req, res) => {
    const boardId = String(req.query.board || '').trim();
    if (!boardId || !VALID_BOARDS.has(boardId)) {
      return res.status(400).json({ error: 'Invalid board id.' });
    }

    try {
      const refreshLive = req.query.refresh === '1';
      const regionId = normalizeRegionId(req.query.region);
      const profiles = boardId === ALL_SPECS_BOARD_ID
        ? await resolveTwitchProfilesForAllSpecs(ROOT, cachePath, { refreshLive, regionId })
        : await resolveTwitchProfilesForBoard(ROOT, boardId, cachePath, { refreshLive, regionId });
      res.json({ board: boardId, region: regionId, profiles });
    } catch (err) {
      console.error('[twitch-handles]', err);
      res.status(500).json({ error: 'Failed to load Twitch handles.' });
    }
  });
}

module.exports = { registerTwitchRoutes };
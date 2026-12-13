const boardsMod = require('../config/boards');
const BOARDS = [...boardsMod, ...(boardsMod.BOARDS_S2 || [])];
const { formatSpec, resolveActiveSpecId } = require('./spec-meta');
const {
  normalizeDefensiveClassSpec,
  resolveDefensiveClassSpecFromProfile
} = require('./wcl-defensive-abilities');

function boardForMatch(match) {
  if (!match) return null;
  return match.board || BOARDS.find((b) => b.id === match.boardId) || null;
}

function specMetaFromBoard(board) {
  if (!board?.specId) return null;
  return formatSpec(board.specId);
}

/**
 * Pick class/spec for timed-keys log panel (defensives, WCL rankings).
 * When a player is on a spec board but their Raider.io active spec is a sibling
 * (e.g. Vengeance on dh-devourer), use the board spec instead of the profile spec.
 */
function resolveLogPanelClassSpec(profile, boardMatches = []) {
  const profileSpecId = resolveActiveSpecId(profile);
  const matches = (boardMatches || []).filter((m) => m?.boardId && m.boardId !== 'all-specs');

  for (const match of matches) {
    const board = boardForMatch(match);
    const meta = specMetaFromBoard(board);
    if (!meta) continue;
    if (profileSpecId === board.specId) {
      return normalizeDefensiveClassSpec(meta.specName, meta.className);
    }
  }

  for (const match of matches) {
    const board = boardForMatch(match);
    const meta = specMetaFromBoard(board);
    if (!meta) continue;
    const siblings = new Set(board.siblingSpecIds || []);
    if (profileSpecId && siblings.has(profileSpecId)) {
      return normalizeDefensiveClassSpec(meta.specName, meta.className);
    }
  }

  const specBoardMatches = matches.filter((match) => boardForMatch(match)?.specId);
  if (specBoardMatches.length === 1) {
    const meta = specMetaFromBoard(boardForMatch(specBoardMatches[0]));
    if (meta) return normalizeDefensiveClassSpec(meta.specName, meta.className);
  }

  return resolveDefensiveClassSpecFromProfile(profile);
}

const LOG_PANEL_SPEC_BY_BOARD_ID = {
  'monk-tank': { className: 'Monk', specName: 'Brewmaster' },
  'druid-tank': { className: 'Druid', specName: 'Guardian' },
  'monk-heal': { className: 'Monk', specName: 'Mistweaver' },
  'dh-devourer': { className: 'Demon Hunter', specName: 'Devourer' },
  'dh-vengeance': { className: 'Demon Hunter', specName: 'Vengeance' },
  'dk-unholy': { className: 'Death Knight', specName: 'Unholy' },
  'dk-frost': { className: 'Death Knight', specName: 'Frost' },
  'evoker-dev': { className: 'Evoker', specName: 'Devastation' },
  'rogue-outlaw': { className: 'Rogue', specName: 'Outlaw' },
  'evoker-aug': { className: 'Evoker', specName: 'Augmentation' },
  'shaman-heal': { className: 'Shaman', specName: 'Restoration' },
  'warlock-demonology': { className: 'Warlock', specName: 'Demonology' },
  'priest-discipline': { className: 'Priest', specName: 'Discipline' },
  'priest-shadow': { className: 'Priest', specName: 'Shadow' }
};

function logPanelClassSpecFromBoardId(boardId) {
  const entry = LOG_PANEL_SPEC_BY_BOARD_ID[boardId];
  if (!entry) return null;
  return normalizeDefensiveClassSpec(entry.specName, entry.className);
}

function siblingSpecNamesForClassSpec(className, specName) {
  const resolved = normalizeDefensiveClassSpec(specName, className);
  if (!resolved.className || !resolved.specName) return [];
  const siblings = new Set();
  for (const board of BOARDS) {
    if (!board.specId || !board.siblingSpecIds?.length) continue;
    const meta = formatSpec(board.specId);
    if (meta.className !== resolved.className || meta.specName !== resolved.specName) continue;
    for (const siblingId of board.siblingSpecIds) {
      const sibling = formatSpec(siblingId);
      if (sibling.specName) siblings.add(sibling.specName);
    }
  }
  return [...siblings];
}

module.exports = {
  resolveLogPanelClassSpec,
  logPanelClassSpecFromBoardId,
  siblingSpecNamesForClassSpec
};
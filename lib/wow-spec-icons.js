/**
 * Complete Midnight retail spec icon catalog (Maxroll CDN).
 * Single source for Twitch marquee, boards, and /player chips.
 */
const { SPEC_META, CLASS_NAMES, ACTIVE_SPEC_BY_CLASS } = require('./spec-meta');
const { BOARD_SPEC_ICON_URL } = require('./board-icons');

function maxrollIcon(slug) {
  return `https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/${slug}-class-icon.webp`;
}

function classSlug(classId) {
  return String(CLASS_NAMES[classId] || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function specSlug(classId, specName) {
  const cls = classSlug(classId);
  const spec = String(specName || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  return `${cls}-${spec}`;
}

function buildCatalog() {
  const bySpecId = {};
  const byClassSpec = {};
  const bySpecName = {};
  const specs = [];

  for (const [id, meta] of Object.entries(SPEC_META)) {
    const specId = Number(id);
    const icon = meta.icon || maxrollIcon(specSlug(meta.classId, meta.name));
    const className = CLASS_NAMES[meta.classId] || '';
    const classSpecKey = `${className}::${meta.name}`.toLowerCase();
    const specNameKey = String(meta.name || '').toLowerCase();
    const row = {
      specId,
      name: meta.name,
      classId: meta.classId,
      className,
      role: meta.role,
      icon
    };
    bySpecId[specId] = row;
    byClassSpec[classSpecKey] = icon;
    if (!bySpecName[specNameKey]) bySpecName[specNameKey] = icon;
    else bySpecName[specNameKey] = null;
    specs.push(row);
  }

  return {
    generatedAt: new Date().toISOString(),
    source: 'maxroll',
    specCount: specs.length,
    bySpecId,
    byClassSpec,
    bySpecName,
    byBoardId: { ...BOARD_SPEC_ICON_URL },
    specs
  };
}

const CATALOG = buildCatalog();

function iconForSpecId(specId) {
  return CATALOG.bySpecId[Number(specId)]?.icon || null;
}

function iconForClassSpec(className, specName) {
  const key = `${String(className || '')}::${String(specName || '')}`.toLowerCase();
  if (CATALOG.byClassSpec[key]) return CATALOG.byClassSpec[key];
  const specId = ACTIVE_SPEC_BY_CLASS[className]?.[specName];
  return iconForSpecId(specId);
}

function iconForSpecName(specName) {
  const key = String(specName || '').trim().toLowerCase();
  return CATALOG.bySpecName[key] || null;
}

function iconForBoardId(boardId) {
  return CATALOG.byBoardId[boardId] || null;
}

function resolveSpecIcon({ spec_icon, specId, spec_name, className, boardId } = {}) {
  if (spec_icon) return spec_icon;
  if (specId) {
    const fromId = iconForSpecId(specId);
    if (fromId) return fromId;
  }
  if (className && spec_name) {
    const fromPair = iconForClassSpec(className, spec_name);
    if (fromPair) return fromPair;
  }
  const fromBoard = iconForBoardId(boardId);
  if (fromBoard) return fromBoard;
  return iconForSpecName(spec_name);
}

function clientPayload() {
  return {
    bySpecId: Object.fromEntries(
      Object.entries(CATALOG.bySpecId).map(([id, row]) => [id, row.icon])
    ),
    byClassSpec: CATALOG.byClassSpec,
    bySpecName: Object.fromEntries(
      Object.entries(CATALOG.bySpecName).filter(([, icon]) => Boolean(icon))
    ),
    byBoardId: CATALOG.byBoardId
  };
}

module.exports = {
  CATALOG,
  buildCatalog,
  iconForSpecId,
  iconForClassSpec,
  iconForSpecName,
  iconForBoardId,
  resolveSpecIcon,
  clientPayload
};

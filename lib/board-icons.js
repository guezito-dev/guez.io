const BOARDS = require('../backend/config/boards');
const { SPEC_META, CLASS_NAMES } = require('./spec-meta');

const BOARD_SPEC_ICON_URL = {
  'druid-tank': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-guardian-class-icon.webp',
  'monk-heal': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-mistweaver-class-icon.webp',
  'dh-devourer': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-devourer-class-icon.webp',
  'dk-unholy': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-unholy-class-icon.webp',
  'evoker-aug': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-augmentation-class-icon.webp',
  'monk-tank': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-brewmaster-class-icon.webp',
  'shaman-heal': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-restoration-class-icon.webp',
  'warrior-all': 'https://wow.zamimg.com/images/wow/icons/large/class_warrior.jpg',
  'druid-feral': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-feral-class-icon.webp',
  'rogue-all': 'https://wow.zamimg.com/images/wow/icons/large/class_rogue.jpg',
  'hunter-all': 'https://wow.zamimg.com/images/wow/icons/large/class_hunter.jpg',
  'paladin-ret': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-retribution-class-icon.webp',
  'warlock-demonology': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-demonology-class-icon.webp',
  'dk-blood': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-blood-class-icon.webp',
  'paladin-prot': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-protection-class-icon.webp',
  'paladin-holy': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-holy-class-icon.webp',
  'mage-arcane': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-arcane-class-icon.webp',
  'warrior-arms': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-arms-class-icon.webp',
  'druid-balance': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-balance-class-icon.webp',
  'shaman-ele': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-elemental-class-icon.webp',
  'rogue-subtlety': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-subtlety-class-icon.webp',
  'monk-dps': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-windwalker-class-icon.webp',
  'dh-vengeance': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-vengeance-class-icon.webp',
  'rogue-outlaw': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-outlaw-class-icon.webp',
  'dk-frost': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-frost-class-icon.webp',
  'evoker-dev': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-devastation-class-icon.webp',
  'rogue-assassination': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-assassination-class-icon.webp',
  'shaman-enh': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-enhancement-class-icon.webp',
  'evoker-pres': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-preservation-class-icon.webp',
  'priest-discipline': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-discipline-class-icon.webp',
  'priest-shadow': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-shadow-class-icon.webp',
  'warrior-prot': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-protection-class-icon.webp',
  'warrior-fury': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-fury-class-icon.webp',
  'priest-holy': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-holy-class-icon.webp',
  'druid-resto': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-restoration-class-icon.webp',
  'mage-fire': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-fire-class-icon.webp',
  'mage-frost': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-frost-class-icon.webp',
  'warlock-affliction': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-affliction-class-icon.webp',
  'warlock-destruction': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-destruction-class-icon.webp',
  'hunter-bm': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-beast-mastery-class-icon.webp',
  'hunter-mm': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-marksmanship-class-icon.webp',
  'hunter-survival': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-survival-class-icon.webp',
  'dh-havoc': 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-havoc-class-icon.webp'
};

const ALL_BOARDS = [...BOARDS, ...(BOARDS.BOARDS_S2 || [])];
const BOARD_LABELS = Object.fromEntries(ALL_BOARDS.map((b) => [b.id, b.label]));

function boardSpecIconUrl(boardId) {
  return BOARD_SPEC_ICON_URL[boardId] || null;
}

function renderBoardSpecIcon(boardId, escapeHtml, opts = {}) {
  const src = boardSpecIconUrl(boardId);
  if (!src) return '';
  const sizeClass = opts.sizeClass || 'w-5 h-5';
  const label = BOARD_LABELS[boardId] || boardId || 'Spec';
  return `<img src="${escapeHtml(src)}" class="${sizeClass} rounded-sm shrink-0" title="${escapeHtml(label)}" alt="">`;
}

function specIconUrl(specId) {
  return SPEC_META[specId]?.icon || null;
}

function specFilterLabel(specId) {
  const meta = SPEC_META[specId];
  if (!meta) return `Spec ${specId}`;
  const className = meta.classId ? CLASS_NAMES[meta.classId] : '';
  return className ? `${className} ${meta.name}` : meta.name;
}

function renderSpecIcon(specId, escapeHtml, opts = {}) {
  const meta = SPEC_META[specId];
  if (!meta?.icon) return '';
  const sizeClass = opts.sizeClass || 'w-5 h-5';
  const label = specFilterLabel(specId);
  return `<img src="${escapeHtml(meta.icon)}" class="${sizeClass} rounded-sm shrink-0" title="${escapeHtml(label)}" alt="">`;
}

module.exports = {
  BOARD_SPEC_ICON_URL,
  boardSpecIconUrl,
  renderBoardSpecIcon,
  specIconUrl,
  specFilterLabel,
  renderSpecIcon
};
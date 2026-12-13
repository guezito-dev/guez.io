(function () {
  const MAXROLL = (slug) =>
    `/assets/vendor/maxroll-class-icons-20261027/${slug}-class-icon.webp`;
  const BOARD_SPEC_GROUPS = [
    [
      { id: 'dk-blood', src: MAXROLL('death-knight-blood') },
      { id: 'paladin-prot', src: MAXROLL('paladin-protection') },
      { id: 'dh-vengeance', src: MAXROLL('demon-hunter-vengeance') },
      { id: 'druid-tank', src: MAXROLL('druid-guardian') },
      { id: 'monk-tank', src: MAXROLL('monk-brewmaster') }
    ],
    [
      { id: 'paladin-holy', src: MAXROLL('paladin-holy') },
      { id: 'shaman-heal', src: MAXROLL('shaman-restoration') },
      { id: 'monk-heal', src: MAXROLL('monk-mistweaver') },
      { id: 'priest-discipline', src: MAXROLL('priest-discipline') }
    ],
    [
      { id: 'warrior-arms', src: MAXROLL('warrior-arms') },
      { id: 'mage-arcane', src: MAXROLL('mage-arcane') },
      { id: 'shaman-ele', src: MAXROLL('shaman-elemental') },
      { id: 'rogue-subtlety', src: MAXROLL('rogue-subtlety') },
      { id: 'rogue-outlaw', src: MAXROLL('rogue-outlaw') },
      { id: 'dk-unholy', src: MAXROLL('death-knight-unholy') },
      { id: 'monk-dps', src: MAXROLL('monk-windwalker') },
      { id: 'dh-devourer', src: MAXROLL('demon-hunter-devourer') },
      { id: 'druid-balance', src: MAXROLL('druid-balance') },
      { id: 'evoker-dev', src: MAXROLL('evoker-devastation') },
      { id: 'druid-feral', src: MAXROLL('druid-feral') },
      { id: 'shaman-enh', src: MAXROLL('shaman-enhancement') },
      { id: 'priest-shadow', src: MAXROLL('priest-shadow') }
    ]
  ];
  const BOARD_SPECS = BOARD_SPEC_GROUPS.flat();
  const brewIcon = BOARD_SPECS.find((s) => s.id === 'monk-tank').src;
  const mwIcon = BOARD_SPECS.find((s) => s.id === 'monk-heal').src;

  const TWITCH_LIVE_MOCK = [
    { name: 'Oshuu', spec: 'Monk Brewmaster', specIcon: brewIcon, score: 3372.0 },
    { name: 'Djusko', spec: 'Monk Brewmaster', specIcon: brewIcon, score: 3480.3 },
    { name: 'Pøingé', spec: 'Monk Brewmaster', specIcon: brewIcon, score: 3344.8 }
  ];

  const BREW_LB_ROWS = [
    { rank: 1, eu: 76, name: 'Djusko', realm: "Vol'jin", score: 3480.3, delta: 0 },
    { rank: 2, eu: 509, name: 'Oshuu', realm: 'Hyjal', score: 3372.0, delta: 0, twitch: 'oshuutv', twitchLive: true },
    { rank: 3, eu: 771, name: 'Pøingé', realm: 'Hyjal', score: 3344.8, delta: 12, rankUp: 1, highlight: true },
    { rank: 4, eu: 1176, name: 'Lmonkgl', realm: 'Hyjal', score: 3317.4, delta: 8 },
    { rank: 5, eu: 2494, name: 'Tropchiante', realm: 'Ysondre', score: 3251.9, delta: 0 },
    { rank: 6, eu: 2801, name: 'Iwonk', realm: 'Ysondre', score: 3220.0, delta: 0 },
    { rank: 7, eu: 3102, name: 'Tomybrew', realm: 'Hyjal', score: 3188.4, delta: 0 },
    { rank: 8, eu: 3400, name: 'Zankmonk', realm: 'Ysondre', score: 3150.1, delta: 0 }
  ];

  const DUNGEON_ICONS = {
    AOF: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_altaroffangs.jpg',
    DON: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_proveyourworth.jpg',
    KR: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_kingsrest.jpg',
    MR: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_murderrow.jpg',
    RLP: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_lifepools.jpg',
    TOS: 'https://cdn.raiderio.net/images/wow/icons/large/achievement_dungeon_templeofsethraliss.jpg',
    BV: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_lightbloom.jpg',
    VSA: 'https://cdn.raiderio.net/images/wow/icons/large/inv_achievement_dungeon_voidscararena.jpg'
  };

  const RIO_ICON = 'https://assets.rpglogs.com/img/warcraft/raiderio_square_xl.png';
  const WCL_ICON = 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';
  const MONK_COLOR = '#00FF98';
  const DH_COLOR = '#A330C9';
  const BLUR_ICON = 'https://wow.zamimg.com/images/wow/icons/large/ability_demonhunter_blur.jpg';
  const DARKNESS_ICON = 'https://wow.zamimg.com/images/wow/icons/large/ability_demonhunter_darkness.jpg';
  const RIO_SCORE_TIERS = [
    { score: 4275, rgbHex: '#ff8000' }, { score: 4000, rgbHex: '#f16961' }, { score: 3600, rgbHex: '#ff8000' },
    { score: 3450, rgbHex: '#fe7e17' }, { score: 3350, rgbHex: '#fd7b24' }, { score: 3250, rgbHex: '#f9753f' },
    { score: 3150, rgbHex: '#f46e54' }, { score: 3050, rgbHex: '#ef6767' }, { score: 2900, rgbHex: '#e96078' },
    { score: 0, rgbHex: '#ffffff' }
  ];

  function rioScoreColor(score) {
    const s = Number(score) || 0;
    for (const tier of RIO_SCORE_TIERS) {
      if (s >= tier.score) return tier.rgbHex;
    }
    return '#ffffff';
  }

  function mockScore(score) {
    const n = Number(score);
    const text = Number.isFinite(n) ? n.toFixed(1) : score;
    return `<span class="mock-score" style="color:${rioScoreColor(n)}">${text}</span>`;
  }

  function mockTwitchIcon(live = false) {
    return `<span class="mock-twitch${live ? ' mock-twitch-live' : ''}" title="Twitch" aria-hidden="true"><svg class="mock-twitch-icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M11.64 5.5H9.5V11h2.14V5.5zm5.14 0h-2.14V11h2.14V5.5zM4.5 2 2 4.5v15h5.25V22h2.75l2.5-2.5h3.86L21 15.36V2H4.5zm14.25 11.86L16.36 16H12l-2.5 2.5V16H6.75V4.5h12v9.36z"/></svg></span>`;
  }

  function renderMockRunLinks({ twitch, twitchLive = false } = {}) {
    const twitchHtml = twitch ? mockTwitchIcon(twitchLive) : '';
    return `<img src="${RIO_ICON}" alt=""><img src="${WCL_ICON}" alt="">${twitchHtml}`;
  }

  function renderMockLbLinks({ twitch, twitchLive = false } = {}) {
    const twitchHtml = twitch ? mockTwitchIcon(twitchLive) : '';
    return `<span class="mock-guez-link" title="guez.io player profile" aria-hidden="true">G</span>${twitchHtml}`;
  }

  function specIcons(activeId = 'monk-tank') {
    const icon = (s) => `<img src="${s.src}" class="mock-spec${s.id === activeId ? ' mock-spec-active' : ''}" alt="">`;
    const gap = '<span class="mock-spec-gap" aria-hidden="true"></span>';
    return BOARD_SPEC_GROUPS.map((group) => group.map(icon).join('')).join(gap);
  }

  function mockGoalRow({ label, sublabel, reached, gap, target, percent }) {
    const statusHtml = reached
      ? '<span class="mock-goal-status mock-goal-reached">Reached</span>'
      : `<span class="mock-goal-status mock-goal-gap">+${gap.toFixed(1)} pts</span>`;
    const barClass = reached ? 'mock-goal-fill-ok' : 'mock-goal-fill-warn';
    const detail = reached
      ? `Cutoff ${target.toFixed(1)}`
      : `You ${(target - gap).toFixed(1)} → ${target.toFixed(1)}`;
    return `
      <div class="mock-goal-row">
        <div class="mock-goal-head">
          <div>
            <div class="mock-goal-label">${label}</div>
            ${sublabel ? `<div class="mock-goal-sub">${sublabel}</div>` : ''}
          </div>
          ${statusHtml}
        </div>
        <div class="mock-goal-track"><div class="mock-goal-fill ${barClass}" style="width:${percent}%"></div></div>
        <div class="mock-goal-detail">${detail}</div>
      </div>`;
  }

  function buildTwitchMarquee(players) {
    return players.map((p, i) => {
      const sep = i ? '<span class="mock-twitch-marquee-sep">•</span>' : '';
      const score = Number(p.score).toFixed(1);
      return `${sep}<span class="mock-twitch-marquee-item">
        <span class="mock-twitch-marquee-name">${p.name}</span>
        <span class="mock-twitch-marquee-spec">
          <img src="${p.specIcon}" alt="" width="14" height="14">
          <span>${p.spec}</span>
        </span>
        <span class="mock-twitch-marquee-score" style="color:${rioScoreColor(p.score)}">${score}</span>
      </span>`;
    }).join('');
  }

  function risingCard({ rank, name, realm, value, unit, recentKeys }) {
    const keysLine = recentKeys
      ? `<div class="mock-recent-keys">Recent keys: ${recentKeys.map((k) => `<span>${k}</span>`).join(', ')}</div>`
      : '';
    return `
      <div class="mock-rising-card">
        <div class="mock-rising-badge">#${rank}</div>
        <div class="mock-rising-info">
          <div class="mock-rising-name">${name}</div>
          <div class="mock-rising-realm">${realm}</div>
        </div>
        <div class="mock-rising-val">
          <div class="mock-rising-big">+${value}</div>
          <div class="mock-rising-unit">${unit}</div>
        </div>
        ${keysLine}
      </div>`;
  }

  function renderMockDungeonCell(abbr, level) {
    const icon = DUNGEON_ICONS[abbr] || 'https://cdn.raiderio.net/images/wow/icons/large/inv_misc_questionmark.jpg';
    return `<div class="mock-pk-dungeon">
      <img src="${icon}" class="mock-pk-icon" alt="">
      <span class="mock-wt-abbr">${abbr}</span>
      <span class="mock-wt-lvl">+${level}</span>
    </div>`;
  }

  function watchRow({ name, realm, color, abbr, level, time, remaining, ago, highlight, twitch, twitchLive }) {
    return `
      <tr class="mock-wt-row${highlight ? ' mock-wt-row-new' : ''}">
        <td><span class="mock-wt-name" style="color:${color}">${name}</span><span class="mock-wt-realm">${realm}</span></td>
        <td>${renderMockDungeonCell(abbr, level)}</td>
        <td class="mock-wt-mono">${time}</td>
        <td class="mock-wt-rem">${remaining}</td>
        <td class="mock-wt-ago">${ago}</td>
        <td class="mock-wt-links">${renderMockRunLinks({ twitch, twitchLive })}</td>
      </tr>`;
  }

  function playerKeyRow({ abbr, level, time, remaining, ago }) {
    return `
      <tr class="mock-pk-row">
        <td>${renderMockDungeonCell(abbr, level)}</td>
        <td class="mock-wt-mono">${time}</td>
        <td class="mock-wt-rem">${remaining}</td>
        <td class="mock-wt-ago">${ago}</td>
        <td class="mock-wt-links">${renderMockRunLinks()}</td>
      </tr>`;
  }

  function renderMockLogDefSpells(defCasts) {
    if (!defCasts?.length) return '<span class="mock-log-def-empty">—</span>';
    return `<span class="mock-log-def-spells">${defCasts.map((cast) =>
      `<span class="mock-log-def-spell" title="${cast.name}">
        <img src="${cast.icon}" class="mock-log-def-icon" alt="">
        <span class="mock-log-def-count">${cast.count}</span>
      </span>`
    ).join('')}</span>`;
  }

  function renderMockLogLinks() {
    return `<span class="mock-log-links">
      <img src="${RIO_ICON}" class="mock-log-link-icon" alt="">
      <img src="${WCL_ICON}" class="mock-log-link-icon" alt="">
    </span>`;
  }

  function playerLogKeyRow({ abbr, level, remaining, dps, dpsColor, deaths, defCasts }) {
    const deathsClass = deaths === 0 ? 'mock-log-deaths-ok' : 'mock-log-deaths-warn';
    const dpsStyle = dpsColor ? ` style="color:${dpsColor}"` : '';
    return `
      <tr class="mock-pk-row mock-pk-row--log">
        <td>${renderMockDungeonCell(abbr, level)}</td>
        <td class="mock-log-rem">${remaining}</td>
        <td class="mock-log-dps"${dpsStyle}>${dps}</td>
        <td class="mock-log-deaths ${deathsClass}">${deaths}</td>
        <td class="mock-log-def">${renderMockLogDefSpells(defCasts)}</td>
        <td class="mock-log-links-cell">${renderMockLogLinks()}</td>
      </tr>`;
  }

  function isMobileUA() {
    const ua = navigator.userAgent || '';
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) return true;
    if (navigator.userAgentData?.mobile === true) return true;
    return false;
  }

  function renderMockPlayerName(name, nonFrRealm = false) {
    const marker = nonFrRealm
      ? '<span class="mock-non-fr-marker" title="French player on a non-FR realm">*</span>'
      : '';
    return `${name}${marker}`;
  }

  function lbRow({ rank, eu, name, realm, score, delta, rankUp, highlight, nonFrRealm, twitch, twitchLive }) {
    const deltaHtml = delta > 0
      ? `<span class="mock-delta">+${delta}</span>`
      : delta < 0
        ? `<span class="mock-delta mock-delta-neg">${delta}</span>`
        : `<span class="mock-delta mock-delta-zero">0</span>`;
    const rankBadge = rankUp > 0 ? `<span class="mock-gain-badge">+${rankUp}</span>` : '';
    return `
      <div class="mock-lb-row${highlight ? ' mock-lb-row-hi' : ''}">
        <span class="mock-rank-fr-cell"><span class="mock-rank">#${rank}</span>${rankBadge}</span>
        <span class="mock-rank mock-rank-eu">#${eu}</span>
        <span class="mock-lb-name">${renderMockPlayerName(name, nonFrRealm)}</span>
        <span class="mock-lb-realm">${realm}</span>
        ${mockScore(score)}
        ${deltaHtml}
        <span class="mock-lb-links">${renderMockLbLinks({ twitch, twitchLive })}</span>
      </div>`;
  }

  function lbMobileCard({ rank, eu, name, realm, score, delta, rankUp, highlight, nonFrRealm, twitch, twitchLive }) {
    const deltaHtml = delta > 0
      ? `<span class="mock-delta">+${delta}</span>`
      : delta < 0
        ? `<span class="mock-delta mock-delta-neg">${delta}</span>`
        : `<span class="mock-delta mock-delta-zero">0</span>`;
    const rankBadge = rankUp > 0 ? `<span class="mock-gain-badge">+${rankUp}</span>` : '';
    return `
      <div class="mock-lb-card${highlight ? ' mock-lb-card-hi' : ''}">
        <div class="mock-lb-card-top">
          <span class="mock-rank-fr-cell"><span class="mock-rank">#${rank}</span>${rankBadge}</span>
          <span class="mock-rank mock-rank-eu">#${eu}</span>
        </div>
        <div class="mock-lb-card-name">${renderMockPlayerName(name, nonFrRealm)}</div>
        <div class="mock-lb-card-realm">${realm}</div>
        <div class="mock-lb-card-footer">
          <div>
            <div class="mock-lb-card-label">M+ score</div>
            ${mockScore(score)}
          </div>
          <div class="mock-lb-card-delta">
            <div class="mock-lb-card-label">24h</div>
            ${deltaHtml}
          </div>
        </div>
        <div class="mock-lb-card-links">${renderMockLbLinks({ twitch, twitchLive })}</div>
      </div>`;
  }

  function buildLeaderboardBoard(mobile) {
    const data = mobile ? BREW_LB_ROWS.slice(0, 4) : BREW_LB_ROWS;
    const rows = data.map((row) => (mobile ? lbMobileCard(row) : lbRow(row))).join('');
    if (mobile) {
      return `<div class="mock-lb-cards">${rows}</div>`;
    }
    return `
        <div class="mock-lb-table">
          <div class="mock-lb-head">
            <span>FR rank</span><span>EU rank</span><span>Character</span><span>Server</span><span>M+ score</span><span>24h</span><span>Profile</span>
          </div>
          ${rows}
        </div>`;
  }

  const WATCH_ROWS = [
    { name: 'Djusko', realm: "vol'jin", color: MONK_COLOR, abbr: 'TOS', level: 18, time: '28:14 / 33:00', remaining: '4:46', ago: '2h ago', highlight: true },
    { name: 'Oshuu', realm: 'hyjal', color: MONK_COLOR, abbr: 'AOF', level: 12, time: '26:41 / 30:00', remaining: '3:19', ago: '5h ago', twitch: 'oshuutv', twitchLive: true },
    { name: 'Pøingé', realm: 'hyjal', color: MONK_COLOR, abbr: 'MR', level: 16, time: '31:55 / 34:00', remaining: '2:05', ago: '1d ago' }
  ];

  function watchMobileCard(row) {
    return `
      <div class="mock-watch-card${row.highlight ? ' mock-watch-card-new' : ''}">
        <div class="mock-watch-card-head">
          <div>
            <span class="mock-wt-name" style="color:${row.color}">${row.name}</span>
            <span class="mock-wt-realm">${row.realm}</span>
          </div>
          <span class="mock-wt-ago">${row.ago}</span>
        </div>
        <div class="mock-watch-card-body">
          ${renderMockDungeonCell(row.abbr, row.level)}
          <span class="mock-wt-mono">${row.time}</span>
        </div>
        <div class="mock-wt-links">${renderMockRunLinks({ twitch: row.twitch, twitchLive: row.twitchLive })}</div>
      </div>`;
  }

  function buildWatchlistBoard(mobile) {
    if (mobile) {
      return `<div class="mock-watch-cards">${WATCH_ROWS.map((row) => watchMobileCard(row)).join('')}</div>`;
    }
    return `
        <table class="mock-watch-table">
          <thead>
            <tr><th>Player</th><th>Dungeon</th><th>Time</th><th>Rem.</th><th>Ago</th><th>Links</th></tr>
          </thead>
          <tbody>
            ${WATCH_ROWS.map((row) => watchRow(row)).join('')}
          </tbody>
        </table>`;
  }

  function mockPlayerAvatarUrl(name, realmSlug) {
    return `/player-avatar/${encodeURIComponent(realmSlug)}/${encodeURIComponent(name)}`;
  }

  const LFG_MOCK_ROWS = [
    {
      name: 'Djusko',
      realm: 'voljin',
      color: MONK_COLOR,
      specIcon: brewIcon,
      score: 3480.3,
      activity: 'PUSH',
      resi: 21,
      days: 'Mon to Thu',
      time: '20:00–23:00'
    },
    {
      name: 'Oshuu',
      realm: 'hyjal',
      color: MONK_COLOR,
      specIcon: brewIcon,
      score: 3372.0,
      activity: 'PUSH',
      resi: 22,
      days: 'Every day',
      time: '19:00 to 01:00'
    }
  ];

  function mockLfgCard(row) {
    const avatarUrl = mockPlayerAvatarUrl(row.name, row.realm);
    return `
      <div class="mock-lfg-card">
        <div class="mock-lfg-card-head">
          <div class="mock-lfg-card-id">
            <img src="${avatarUrl}" alt="" class="mock-lfg-avatar" loading="lazy" decoding="async" onerror="this.removeAttribute('src');this.classList.add('mock-lfg-avatar--fallback')">
            <div>
              <div class="mock-lfg-name-row">
                <span class="mock-lfg-name" style="color:${row.color}">${row.name}</span>
                <img src="${row.specIcon}" class="mock-lfg-spec" alt="">
              </div>
            </div>
          </div>
          ${mockScore(row.score)}
        </div>
        <div class="mock-lfg-card-meta">
          <span class="mock-lfg-schedule"><span class="mock-lfg-clock" aria-hidden="true">◷</span> ${row.days} · ${row.time}</span>
          <span class="mock-lfg-badges">
            <span class="mock-lfg-badge mock-lfg-badge--activity">${row.activity}</span>
            <span class="mock-lfg-badge">RESI ${row.resi}</span>
          </span>
        </div>
      </div>`;
  }

  function buildLfgBoard(mobile) {
    const cards = LFG_MOCK_ROWS.map((row) => mockLfgCard(row)).join('');
    return `<div class="mock-lfg-grid${mobile ? ' mock-lfg-grid--mobile' : ''}">${cards}</div>`;
  }

  function mockRail(active) {
    const items = [
      ['lb', 'LB'],
      ['twitch', 'TW'],
      ['watch', 'WL'],
      ['lfg', 'LFG'],
      ['news', 'NW'],
      ['links', 'LK'],
      ['discord', 'DC']
    ];
    return items.map(([id, label]) =>
      `<span class="mock-rail-item${id === active ? ' is-on' : ''}">${label}</span>`
    ).join('');
  }

  function mockTopbar() {
    return `<div class="mock-topbar">
      <span class="mock-clock">Sat 3 Oct · 21:40</span>
      <span class="mock-cut">Top 0.1% <b>3850</b></span>
      <span class="mock-cut">Top 1% <b>3650</b></span>
    </div>`;
  }

  function mockTicker() {
    return `<div class="mock-ticker">
      <span class="mock-ticker-vip">VIP</span>
      <span class="mock-ticker-name">Oshuu</span>
      <span class="mock-ticker-name">Djusko</span>
    </div>`;
  }

  function mockApp(active, body) {
    return `<div class="mock-app">
      <nav class="mock-rail" aria-hidden="true">${mockRail(active)}</nav>
      <div class="mock-stage">
        ${mockTopbar()}
        <div class="mock-stage-body">${body}</div>
        ${mockTicker()}
      </div>
    </div>`;
  }

  window.renderProductMockup = function renderProductMockup(url = 'guez.io/leaderboard', opts = {}) {
    const mobile = opts.mobile ?? isMobileUA();
    return `
<div class="mockup-wrap">
  <div class="mockup-frame">
    <div class="mock-chrome">
      <span class="mock-dot mock-dot-r"></span>
      <span class="mock-dot mock-dot-y"></span>
      <span class="mock-dot mock-dot-g"></span>
      <div class="mock-url">${url}</div>
      <span class="mock-chrome-live">LIVE</span>
    </div>
    <div class="mock-screen">
      <div class="mock-scene mock-scene-board mock-scene-app">
        ${mockApp('lb', `
          <div class="mock-specs">${specIcons('monk-tank')}</div>
          ${buildLeaderboardBoard(mobile)}
        `)}
      </div>

      <div class="mock-scene mock-scene-watch mock-scene-app">
        ${mockApp('watch', `
          <div class="mock-watch-page-title">Recent Keys</div>
          <div class="mock-watch-summary">3 of 5 characters tracked · refreshed every 15 min</div>
          <div class="mock-watch-filters">
            <button type="button" class="mock-wf mock-wf-on">All</button>
            <button type="button" class="mock-wf" style="color:${MONK_COLOR}">Djusko</button>
            <button type="button" class="mock-wf" style="color:${MONK_COLOR}">Oshuu</button>
            <button type="button" class="mock-wf" style="color:${MONK_COLOR}">Pøingé</button>
          </div>
          ${buildWatchlistBoard(mobile)}
        `)}
      </div>

      <div class="mock-scene mock-scene-lfg mock-scene-app">
        ${mockApp('lfg', `
          <div class="mock-lfg-header">
            <div class="mock-lfg-title">Group Search</div>
            <div class="mock-lfg-sub">Players with a published schedule</div>
          </div>
          <div class="mock-lfg-filters">
            <span class="mock-lfg-chip mock-lfg-chip-on">TANK</span>
            <span class="mock-lfg-chip">HEAL</span>
            <span class="mock-lfg-chip">MDPS</span>
            <span class="mock-lfg-chip">RDPS</span>
          </div>
          <div class="mock-lfg-filters mock-lfg-filters--activity">
            <span class="mock-lfg-filter-label">Activity</span>
            <span class="mock-lfg-chip mock-lfg-chip-on">PUSH</span>
            <span class="mock-lfg-chip">CHILL</span>
            <span class="mock-lfg-chip">OFFERS BOOSTING</span>
          </div>
          ${buildLfgBoard(mobile)}
        `)}
      </div>

      <div class="mock-scene mock-scene-demo mock-scene-app">
        ${mockApp('lb', `
        <span class="mock-demo-back">← Back to leaderboard</span>
        <div class="mock-demo-banner">
          <div class="mock-demo-banner__title">Warcraft Logs API preview</div>
          <div class="mock-demo-banner__body">Logged-in player view for <strong>Guezio</strong> (Vol'jin). Cached Warcraft Logs data only, no live API refresh.</div>
        </div>
        <div class="mock-player-card-prod mock-demo-hero">
          <div class="mock-player-hero">
            <div>
              <h1 class="mock-player-name" style="color:${DH_COLOR}">Guezio</h1>
              <p class="mock-player-meta">Vol'jin • Demon Hunter Devourer</p>
              <div class="mock-demo-rank-pills">
                <span class="mock-demo-rank-pill">#6 FR</span>
                <span class="mock-demo-rank-pill mock-demo-rank-pill--muted">EU #1014</span>
              </div>
            </div>
            <div class="mock-player-score-block">
              <div class="mock-player-score-label">Mythic+ score</div>
              <div class="mock-player-score" style="color:${rioScoreColor(3380.0)}">3380.0</div>
              <div class="mock-demo-resi">RESI 22</div>
            </div>
          </div>
          <div class="mock-player-ext-links mock-demo-ext-links">
            <span><img src="${RIO_ICON}" alt=""> Raider.io</span>
            <span><img src="${WCL_ICON}" alt=""> Warcraft Logs</span>
          </div>
          <div class="mock-demo-lfg">
            <div class="mock-demo-lfg__label">LFG availability</div>
            <div class="mock-demo-lfg__schedule">Every day · 19:00–01:00</div>
            <div class="mock-demo-lfg__badges">
              <span class="mock-lfg-badge mock-lfg-badge--activity">PUSH</span>
            </div>
          </div>
        </div>
        <div class="mock-demo-columns">
          <div class="mock-demo-col">
            <h2 class="mock-player-section-title mock-demo-section-title">Timed keys</h2>
            <div class="mock-player-keys-wrap mock-player-log-panel">
              <table class="mock-player-keys-table mock-player-log-table">
                <thead>
                  <tr><th>Dungeon</th><th>Rem.</th><th>DPS</th><th>Deaths</th><th>Def</th><th>Links</th></tr>
                </thead>
                <tbody>
                  ${playerLogKeyRow({
    abbr: 'TOS',
    level: 18,
    remaining: '+2:00',
    dps: '256K DPS',
    dpsColor: '#0070ff',
    deaths: 0,
    defCasts: [{ name: 'Blur', count: 7, icon: BLUR_ICON }]
  })}
                  ${playerLogKeyRow({
    abbr: 'MR',
    level: 17,
    remaining: '+0:26',
    dps: '245K DPS',
    dpsColor: '#0070ff',
    deaths: 0,
    defCasts: [
      { name: 'Blur', count: 12, icon: BLUR_ICON },
      { name: 'Darkness', count: 3, icon: DARKNESS_ICON }
    ]
  })}
                  ${playerLogKeyRow({
    abbr: 'AOF',
    level: 17,
    remaining: '+3:23',
    dps: '251K DPS',
    dpsColor: '#a335ee',
    deaths: 1,
    defCasts: [
      { name: 'Blur', count: 7, icon: BLUR_ICON },
      { name: 'Darkness', count: 1, icon: DARKNESS_ICON }
    ]
  })}
                </tbody>
              </table>
            </div>
          </div>
          <div class="mock-demo-col">
            <h2 class="mock-player-section-title mock-demo-section-title">Recent timed keys</h2>
            <div class="mock-player-keys-wrap">
              <table class="mock-player-keys-table mock-demo-recent-table">
                <thead>
                  <tr><th>Dungeon</th><th>Time</th><th>Rem.</th><th>Ago</th></tr>
                </thead>
                <tbody>
                  ${playerKeyRow({ abbr: 'MR', level: 17, time: '33:34 / 34:00', remaining: '+0:26', ago: '13h' })}
                  ${playerKeyRow({ abbr: 'TOS', level: 18, time: '31:00 / 33:00', remaining: '+2:00', ago: '14h' })}
                  ${playerKeyRow({ abbr: 'AOF', level: 17, time: '26:37 / 30:00', remaining: '+3:23', ago: '1d' })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        `)}
      </div>
    </div>
  </div>
</div>`;
  };

  function setupUrlCycle(root) {
    const urlEl = root.querySelector('.mock-url');
    const screen = root.querySelector('.mock-screen');
    if (!urlEl || !screen || screen.className.match(/scene-lock-/)) return;
    const urls = [
      'guez.io/leaderboard',
      'guez.io/watchlist',
      'guez.io/lfg',
      'guez.io/demo'
    ];
    let idx = 0;
    setInterval(() => {
      idx = (idx + 1) % urls.length;
      urlEl.textContent = urls[idx];
    }, 5000);
  }

  function mountMockup(el) {
    const mobile = isMobileUA();
    el.classList.toggle('mock-layout-mobile', mobile);
    el.innerHTML = renderProductMockup(el.dataset.url || 'guez.io/leaderboard', { mobile });
    const scene = el.dataset.scene;
    if (scene) {
      const screen = el.querySelector('.mock-screen');
      if (screen) screen.classList.add(`scene-lock-${scene}`);
    } else {
      setupUrlCycle(el);
    }
  }

  document.querySelectorAll('[data-product-mockup]').forEach(mountMockup);

  const revealIo = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-visible');
      revealIo.unobserve(e.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal:not(.reveal-stagger)').forEach((el) => revealIo.observe(el));

  document.querySelectorAll('[data-reveal-stagger]').forEach((container) => {
    const items = container.querySelectorAll('.reveal-stagger');
    if (!items.length) return;
    const step = Math.max(60, Number(container.dataset.revealStagger) || 120);
    const staggerIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        items.forEach((item, i) => {
          window.setTimeout(() => item.classList.add('is-visible'), i * step);
        });
        staggerIo.unobserve(e.target);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -10% 0px' });
    staggerIo.observe(container);
  });

  const canvas = document.getElementById('particle-canvas');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let w, h, pts;
    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      pts = Array.from({ length: Math.min(90, Math.floor(w * h / 18000)) }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 1.8 + 0.4
      }));
    }
    function draw() {
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(16,185,129,0.45)';
        ctx.fill();
      }
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[i].x - pts[j].x;
          const dy = pts[i].y - pts[j].y;
          const d = dx * dx + dy * dy;
          if (d < 14000) {
            ctx.strokeStyle = `rgba(16,185,129,${0.14 - d / 100000})`;
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(draw);
    }
    resize();
    window.addEventListener('resize', resize);
    draw();
  }

  document.querySelectorAll('video[data-bg]').forEach((v) => {
    v.play().catch(() => {});
  });
})();
// Exhaustive FR collection: the browser transport lives in this asset, not in the server rendering.
window.guezFetchRankingsSlice = async function ({ offset = 0, limit = 1000, query = '', sort = 'score' } = {}) {
  const params = new URLSearchParams({ offset, limit, query, sort });
  const response = await fetch('/api/leaderboard-rankings?' + params);
  if (!response.ok) throw new Error('Classement FR indisponible (HTTP ' + response.status + ')');
  const payload = await response.json();
  if (!Array.isArray(payload.players)) throw new Error('Classement FR incomplet');
  return payload;
};

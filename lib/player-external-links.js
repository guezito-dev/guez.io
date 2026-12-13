const { inlineScript } = require('./csp');

const RIO_ICON = 'https://assets.rpglogs.com/img/warcraft/raiderio_square_xl.png';
const WCL_ICON = 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';
const GUEZ_FAVICON_DATA_URI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ctext x='50%25' y='50%25' font-family='system-ui,-apple-system,BlinkMacSystemFont,&quot;Segoe UI&quot;,Roboto,Arial,sans-serif' font-size='20' font-weight='700' text-anchor='middle' dominant-baseline='middle' fill='%23fff'%3EG%3C/text%3E%3C/svg%3E";

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const PLAYER_EXTERNAL_LINKS_GAP = '0.875rem';

function renderExternalIconLink(href, iconSrc, title, iconClass = 'w-6 h-6') {
  return `<a href="${escapeAttr(href)}" target="_blank" rel="noopener" title="${escapeAttr(title)}" class="inline-flex items-center justify-center hover:scale-110 transition-transform shrink-0">
    <img src="${escapeAttr(iconSrc)}" class="${escapeAttr(iconClass)}" alt="">
  </a>`;
}

/** Raider.io + Warcraft Logs profile icons (leaderboard style). */
function renderPlayerProfileLinks(rioUrl, wclUrl, { align = 'center', iconClass = 'w-6 h-6', gapClass = 'gap-3.5', inline = false } = {}) {
  const parts = [];
  if (rioUrl) parts.push(renderExternalIconLink(rioUrl, RIO_ICON, 'Raider.io', iconClass));
  if (wclUrl) parts.push(renderExternalIconLink(wclUrl, WCL_ICON, 'Warcraft Logs', iconClass));
  if (!parts.length) return '';
  if (inline) return parts.join('');
  const justify = align === 'start' ? 'justify-start' : 'justify-center';
  return `<div class="flex items-center ${justify} ${gapClass}">${parts.join('')}</div>`;
}

function renderPlayerExternalLinksRow({
  rioUrl,
  wclUrl,
  battleTag,
  extras = [],
  iconClass = 'w-6 h-6'
} = {}) {
  const parts = [];
  if (rioUrl) parts.push(renderExternalIconLink(rioUrl, RIO_ICON, 'Raider.io', iconClass));
  if (wclUrl) parts.push(renderExternalIconLink(wclUrl, WCL_ICON, 'Warcraft Logs', iconClass));
  // 2026-10-07: extras (Twitch) before the BattleTag
  for (const extra of extras) {
    if (extra) parts.push(extra);
  }
  if (battleTag) parts.push(renderBattlenetCopyButton(battleTag));
  if (!parts.length) return '';
  return `<div class="player-external-links">${parts.join('')}</div>`;
}

/** Battle.net copy button with tag label (player page). */
function renderBattlenetCopyButton(battleTag) {
  const tag = String(battleTag || '').trim();
  if (!tag) return '';
  const title = `Copy BattleTag ${tag}`;
  return `<span class="player-bnet-copy-wrap relative inline-flex">
    <button type="button" class="player-bnet-copy inline-flex items-center gap-2.5 text-base text-zinc-400 hover:text-sky-400 transition-colors" data-bnet-tag="${escapeAttr(tag)}" data-i18n-title="lb.bnet.copy" data-i18n-title-vars='${JSON.stringify({ tag })}' title="${escapeAttr(title)}" aria-label="${escapeAttr(title)}">
      <i class="fa-brands fa-battle-net text-xl" aria-hidden="true"></i>
      <span class="font-medium">${escapeHtml(tag)}</span>
    </button>
    <span class="player-bnet-copy-toast" hidden aria-live="polite" data-i18n="player.bnet.toast">BattleTag copied</span>
  </span>`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const PLAYER_EXTERNAL_LINKS_CSS = `
.player-external-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${PLAYER_EXTERNAL_LINKS_GAP};
}
.player-external-links #player-twitch-slot:empty {
  display: none;
}
`;

const PLAYER_BNET_COPY_CSS = `
.player-bnet-copy {
  background: transparent;
  border: 0;
  padding: 0;
  cursor: pointer;
  line-height: 1;
}
.player-bnet-copy .fa-battle-net {
  line-height: 1;
}
.player-bnet-copy span {
  position: relative;
  top: -0.125rem;
  line-height: 1;
}
.player-bnet-copy--copied {
  color: #6ee7b7 !important;
}
.player-bnet-copy-toast {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 0.4rem);
  transform: translateX(-50%);
  padding: 0.2rem 0.55rem;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: #a7f3d0;
  background: rgba(6, 78, 59, 0.95);
  border: 1px solid rgba(16, 185, 129, 0.5);
  border-radius: 0.25rem;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
  z-index: 10;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
}
.player-bnet-copy-toast.is-visible {
  opacity: 1;
}`;

function renderBattlenetCopyScript(cspNonce = '') {
  return inlineScript(cspNonce, `(function () {
      function i18nCopy(key, vars) {
        if (window.guezI18n && typeof window.guezI18n.t === 'function') {
          return window.guezI18n.t(key, vars);
        }
        if (key === 'player.bnet.toast') return 'BattleTag copied';
        if (key === 'lb.bnet.copied') return 'Copied ' + (vars && vars.tag ? vars.tag : '');
        return 'Copy BattleTag ' + (vars && vars.tag ? vars.tag : '');
      }
      function showBnetCopyToast(btn) {
        var wrap = btn.closest('.player-bnet-copy-wrap');
        var toast = wrap && wrap.querySelector('.player-bnet-copy-toast');
        if (!toast) return;
        if (window.guezI18n && typeof window.guezI18n.apply === 'function') {
          window.guezI18n.apply(toast);
        }
        toast.textContent = i18nCopy('player.bnet.toast', {});
        toast.hidden = false;
        toast.classList.add('is-visible');
        window.clearTimeout(toast._hideTimer);
        toast._hideTimer = window.setTimeout(function () {
          toast.classList.remove('is-visible');
          window.setTimeout(function () { toast.hidden = true; }, 150);
        }, 1400);
      }
      document.querySelectorAll('.player-bnet-copy').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          var text = String(btn.dataset.bnetTag || '').trim();
          if (!text) return;
          try {
            await navigator.clipboard.writeText(text);
          } catch {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            if (!document.execCommand('copy')) {
              document.body.removeChild(ta);
              return;
            }
            document.body.removeChild(ta);
          }
          showBnetCopyToast(btn);
          var copiedLabel = i18nCopy('lb.bnet.copied', { tag: text });
          var prevTitle = btn.getAttribute('title') || '';
          btn.setAttribute('title', copiedLabel);
          btn.setAttribute('aria-label', copiedLabel);
          btn.classList.add('player-bnet-copy--copied');
          window.setTimeout(function () {
            btn.setAttribute('title', prevTitle);
            btn.setAttribute('aria-label', prevTitle);
            btn.classList.remove('player-bnet-copy--copied');
          }, 1600);
        });
      });
    })();`);
}

/** guez.io G icon linking to /player (muted → accent on hover, like Twitch). */
function renderGuezPlayerLink(playerPageUrl) {
  if (!playerPageUrl) return '';
  return `<a href="${escapeAttr(playerPageUrl)}" title="guez.io player profile" aria-label="guez.io player profile" class="inline-flex items-center justify-center w-6 h-6 text-xl font-bold leading-none text-zinc-400 hover:text-accent hover:scale-110 transition-all">
    G
  </a>`;
}

module.exports = {
  RIO_ICON,
  WCL_ICON,
  GUEZ_FAVICON_DATA_URI,
  PLAYER_EXTERNAL_LINKS_CSS,
  PLAYER_BNET_COPY_CSS,
  renderPlayerProfileLinks,
  renderPlayerExternalLinksRow,
  renderBattlenetCopyButton,
  renderBattlenetCopyScript,
  renderGuezPlayerLink
};
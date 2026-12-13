const db = require('../server/db');
const { escapeHtml } = require('../server/nav');
const { getRosterForUser } = require('./battlenet-account');
const { canonicalRealmSlug } = require('./realm-slug');
const { buildPublicBattletagsMap } = require('./public-battletags');

async function refreshBattlenetLeaderboardChars(userId) {
  const { roster } = await getRosterForUser(userId, { bypassCache: true });
  const chars = roster.map((c) => ({
    name: c.name,
    realm_slug: canonicalRealmSlug(c.realmSlug)
  }));
  db.replaceBattlenetLeaderboardChars(userId, chars);
  return chars.length;
}

function parseShareBnetLeaderboardFlag(body) {
  const raw = body?.share_bnet_leaderboard;
  if (raw == null) return false;
  if (Array.isArray(raw)) return raw.some((v) => String(v) === '1');
  return String(raw) === '1';
}

async function cacheBattlenetLeaderboardChars(userId) {
  try {
    return await refreshBattlenetLeaderboardChars(userId);
  } catch (err) {
    const verified = db.getVerifiedCharacterByUserId(userId);
    if (!verified) throw err;
    db.replaceBattlenetLeaderboardChars(userId, [{
      name: verified.name,
      realm_slug: verified.realm_slug
    }]);
    return 1;
  }
}

async function setBattlenetLeaderboardShare(userId, enabled) {
  if (enabled) {
    const count = await cacheBattlenetLeaderboardChars(userId);
    db.setBattlenetLeaderboardShare(userId, true);
    return count;
  }
  db.clearBattlenetLeaderboardChars(userId);
  db.setBattlenetLeaderboardShare(userId, false);
  return 0;
}

function renderBattlenetPlayerPageShareBlock(user, csrf, opts = {}) {
  const embedded = Boolean(opts.embedded);
  const useProfileForm = Boolean(opts.useProfileForm);
  const wrapClass = embedded ? 'border-t border-zinc-800 pt-4 mt-4' : 'space-y-2';
  const saveBtnClass = useProfileForm
    ? 'profile-form-save px-4 py-2 text-sm bg-sky-700 hover:bg-sky-600'
    : 'px-4 py-2 text-sm bg-sky-700 hover:bg-sky-600';
  const link = db.getBattlenetLinkByUserId(user.id);

  if (!link) {
    return `
      <div class="${wrapClass}">
        <p class="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
          <i class="fa-brands fa-battle-net text-sky-400" aria-hidden="true"></i>
          <span data-i18n="profile.socials.bnetLeaderboard">Battle.net on player page</span>
        </p>
        <p class="text-xs text-zinc-500 mt-2" data-i18n-html="profile.socials.bnetLinkFirst">Link Battle.net in <a href="/profile#connections" class="text-sky-400 hover:underline">Connections</a> to share your tag on your player page.</p>
      </div>`;
  }

  const shareEnabled = db.isBattlenetLeaderboardShareEnabled(user.id);
  const checked = shareEnabled ? ' checked' : '';
  const battleTag = link.battle_tag ? escapeHtml(link.battle_tag) : '';

  return `
    <div class="${wrapClass} space-y-2">
      <p class="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
        <i class="fa-brands fa-battle-net text-sky-400" aria-hidden="true"></i>
        <span data-i18n="profile.socials.bnetLeaderboard">Battle.net on player page</span>
      </p>
      ${battleTag ? `<p class="text-xs text-zinc-500"><span data-i18n="bnet.linkedAs">Linked as</span> <span class="text-zinc-300">${battleTag}</span></p>` : ''}
      <form method="post" action="/profile/battlenet-share" class="space-y-3"${useProfileForm ? ' data-profile-form' : ''}>
        ${csrf}
        <label class="flex items-start gap-3 cursor-pointer group">
          <input type="checkbox" name="share_bnet_leaderboard" value="1"${checked} class="mt-0.5 accent-sky-500">
          <span class="text-sm text-zinc-300 group-hover:text-zinc-100" data-i18n="profile.socials.bnetShareToggle">Share my BattleTag on my player page</span>
        </label>
        <p class="text-xs text-zinc-500" data-i18n="profile.socials.bnetShareHint">For your Battle.net roster characters. Others can copy your BattleTag from your /player page and the availability grid.</p>
        <button type="submit" class="${saveBtnClass}" data-i18n="profile.bnetShare.save">Save Battle.net sharing</button>
      </form>
    </div>`;
}

/** @deprecated Use renderBattlenetPlayerPageShareBlock */
function renderBattlenetLeaderboardShareFields(user) {
  return renderBattlenetPlayerPageShareBlock(user, '', { embedded: true });
}

module.exports = {
  refreshBattlenetLeaderboardChars,
  setBattlenetLeaderboardShare,
  parseShareBnetLeaderboardFlag,
  buildPublicBattletagsMap,
  renderBattlenetPlayerPageShareBlock,
  renderBattlenetLeaderboardShareFields
};
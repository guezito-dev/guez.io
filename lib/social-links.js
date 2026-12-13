function stripAt(value) {
  return String(value || '').trim().replace(/^@+/, '');
}

function emptyToNull(value) {
  const v = stripAt(value);
  return v || null;
}

function validateX(value) {
  const h = emptyToNull(value);
  if (!h) return null;
  if (!/^[A-Za-z0-9_]{1,15}$/.test(h)) {
    throw new Error('X username: 1 to 15 characters (letters, numbers, underscore).');
  }
  return h;
}

function validateTwitch(value) {
  const h = emptyToNull(value);
  if (!h) return null;
  if (!/^[A-Za-z0-9_]{4,25}$/.test(h)) {
    throw new Error('Twitch username: 4 to 25 characters (letters, numbers, underscore).');
  }
  return h;
}

function validateDiscord(value) {
  const h = emptyToNull(value);
  if (!h) return null;
  if (/^\d{17,20}$/.test(h)) return h;
  if (!/^[a-z0-9._]{2,32}$/i.test(h)) {
    throw new Error('Discord: username (2 to 32 chars) or numeric user ID.');
  }
  return h.toLowerCase();
}

function parseSocialInput({ x, discord, twitch }) {
  return {
    social_x: validateX(x),
    social_discord: validateDiscord(discord),
    social_twitch: validateTwitch(twitch)
  };
}

function socialProfileUrl(network, handle) {
  if (!handle) return null;
  if (network === 'x') return `https://x.com/${encodeURIComponent(handle)}`;
  if (network === 'twitch') return `https://twitch.tv/${encodeURIComponent(handle)}`;
  if (network === 'discord' && /^\d{17,20}$/.test(handle)) {
    return `https://discord.com/users/${handle}`;
  }
  return null;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSocialPreview(user) {
  const items = [];
  if (user.social_x) {
    const url = socialProfileUrl('x', user.social_x);
    items.push({ network: 'x', label: 'X', handle: user.social_x, url, icon: 'fa-brands fa-x-twitter' });
  }
  if (user.social_twitch) {
    const url = socialProfileUrl('twitch', user.social_twitch);
    items.push({ network: 'twitch', label: 'Twitch', handle: user.social_twitch, url, icon: 'fa-brands fa-twitch' });
  }
  if (user.social_discord) {
    const url = socialProfileUrl('discord', user.social_discord);
    const handle = /^\d{17,20}$/.test(user.social_discord) ? `User ${user.social_discord}` : `@${user.social_discord}`;
    items.push({ network: 'discord', label: 'Discord', handle, url, icon: 'fa-brands fa-discord' });
  }
  if (!items.length) return '';

  return `<div class="flex flex-wrap gap-3 mt-4 pt-4 border-t border-zinc-800">
    ${items.map((item) => {
      const inner = `<i class="${item.icon} text-zinc-400"></i><span>${escapeHtml(item.handle)}</span>`;
      if (item.url) {
        return `<a href="${item.url}" target="_blank" rel="noopener" class="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-accent border border-zinc-700 px-3 py-1.5 transition-colors">${inner}</a>`;
      }
      return `<span class="inline-flex items-center gap-2 text-sm text-zinc-400 border border-zinc-800 px-3 py-1.5" title="Discord username. Profile link when verified via Blizzard SSO">${inner}</span>`;
    }).join('')}
  </div>`;
}

module.exports = {
  parseSocialInput,
  socialProfileUrl,
  renderSocialPreview
};
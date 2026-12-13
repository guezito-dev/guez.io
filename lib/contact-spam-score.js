// 2026-10-27 contact-quarantine: spam score for /contact messages. It never blocks a visitor;
// at or above CONTACT_SPAM_THRESHOLD the message is stored as `suspect` and no mail is sent until released in /admin.

const CONTACT_SPAM_THRESHOLD = 5;

const BAD_LINK_HOSTS = [
  'telegra.ph', 't.me', 'telegram.me', 'bit.ly', 'tinyurl.com', 'cutt.ly', 'is.gd', 'goo.gl', 'ow.ly',
  'rb.gy', 't.ly', 'shorturl.at', 'rebrand.ly', 'tiny.cc', 'buff.ly', 'freeurlredirect.com', 'shorturl.asia', 'v.gd'
];

// links players normally send (their profile, a log, a clip): not counted
const USUAL_LINK_HOSTS = [
  'guez.io', 'raider.io', 'warcraftlogs.com', 'wowhead.com', 'blizzard.com', 'battle.net', 'twitch.tv', 'youtube.com', 'youtu.be'
];

const DISPOSABLE_DOMAINS = [
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', 'grr.la', 'yopmail.com', 'yopmail.fr',
  '10minutemail.com', 'temp-mail.org', 'tempmail.com', 'tempmail.net', 'tempail.com', 'trashmail.com', 'trashmail.de',
  'getnada.com', 'dispostable.com', 'maildrop.cc', 'mailnesia.com', 'mintemail.com', 'throwawaymail.com', 'fakeinbox.com',
  'mohmal.com', 'emailondeck.com', 'mail.tm', 'moakt.com', 'spamgourmet.com', 'nolettersbox.com', 'mailcatch.com',
  'tempr.email', 'discard.email', 'burnermail.io', 'mytemp.email', 'tmail.ws', 'tmpmail.org', 'inboxkitten.com'
];

// [label, points, regex]: each family scores once. \p{L} lookarounds instead of \b so accented words match.
const W = (alts) => new RegExp(`(?<![\\p{L}\\d])(?:${alts})(?![\\p{L}])`, 'iu');
const SPAM_KEYWORDS = [
  ['seo', 3, W('seo|backlinks?|organic traffic|search (?:ranking|engine|appearance)s?|domain authority|guest posts?|came across your (?:website|site)|i (?:just )?visited [a-z0-9-]+\\.[a-z]{2,}|wayback machine|web archives?')],
  ['marketing', 3, W('digital marketing|lead generation|targeted (?:visitors|traffic)|instagram (?:presence|growth|followers)|authority on instagram|monetiz\\p{L}*|conversion rate|b2b data|mailing list|email updates|we help (?:brands|businesses)|helping (?:businesses|brands|enterprises)|freelance writer|redesign (?:their|your) websites?|video to advertise|scale your')],
  ['gain', 3, W('jackpot|giveaway|promo code|winner|winning|claim your|earn \\$?\\d[\\d,.]*|per month|free (?:playstation|iphone|gift)|lamborghini|rolls-royce|profit system|dear beloved')],
  ['crypto', 3, W('crypto\\p{L}*|bitcoin|btc|ethereum|usdt|forex|binary options?|investment (?:company|opportunity)|financing|loan offer|inheritance|beneficiary')],
  // "I wanted to know your price" bot, in the languages seen on guez.io (bare "pris" left out: French past participle)
  ['price', 2, W('price|precio|prezo|preu|preço|prix|preis|präis|prijs|(?:din|eich|ditt|deres|your) pris|verð\\p{L}*|cijen\\p{L}*|cen[auy]|kain[aąo]|árát|hinta|cena|giá|τιμή|прайс|цен[ауы]|ფასი')]
];

function normalizeForDuplicate(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function linkHosts(message) {
  const hosts = [];
  const re = /\b(?:https?:\/\/|www\.)([^\s/?#<>"']+)/gi;
  let m;
  while ((m = re.exec(String(message || ''))) && hosts.length < 50) {
    hosts.push(m[1].toLowerCase().replace(/^www\./, '').replace(/[.,;:!)]+$/, ''));
  }
  return hosts;
}

function hostMatches(host, list) {
  return list.some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * payload: { name, email, message } (already validated).
 * recent: messages saved during the previous 24 h, [{ email, message }].
 * Returns { score, reasons: [string] }.
 */
function scoreContactMessage(payload, recent = []) {
  const reasons = [];
  let score = 0;
  const add = (points, reason) => { score += points; reasons.push(reason); };
  const text = `${payload.name || ''}\n${payload.message || ''}`;

  const hosts = linkHosts(payload.message).filter((h) => !hostMatches(h, USUAL_LINK_HOSTS));
  const bad = hosts.filter((h) => hostMatches(h, BAD_LINK_HOSTS));
  if (bad.length) add(5, `lien ${bad[0]}`);
  else if (hosts.length) add(Math.min(3, 1 + hosts.length), `${hosts.length} lien(s)`);

  for (const [label, points, re] of SPAM_KEYWORDS) {
    if (!re.test(text)) continue;
    // a one-line "your price?" with no context is the multilingual price bot
    add(label === 'price' && String(payload.message || '').length < 80 ? 5 : points, `mots ${label}`);
  }

  if (/\$\s?\d{1,3}(?:[,.\s]\d{3})+|\$\s?\d{4,}|\d{1,3}(?:[,.\s]\d{3})+\s?\$/.test(payload.message || '')) add(3, '$ + gros montant');

  const domain = String(payload.email || '').split('@')[1] || '';
  if (hostMatches(domain, DISPOSABLE_DOMAINS)) add(5, `mail jetable ${domain}`);

  const norm = normalizeForDuplicate(payload.message);
  const dupes = recent.filter((r) => normalizeForDuplicate(r.message) === norm).length;
  if (dupes) add(4, `doublon 24 h (x${dupes})`);
  else if (recent.some((r) => String(r.email || '').toLowerCase() === String(payload.email || '').toLowerCase())) add(1, 'même mail 24 h');

  return { score, reasons };
}

module.exports = { scoreContactMessage, CONTACT_SPAM_THRESHOLD };

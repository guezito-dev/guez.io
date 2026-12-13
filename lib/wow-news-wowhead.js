/**
 * Wowhead locale URLs for news chips / official hover tooltips.
 * locale 0 = EN (www.wowhead.com/spell=), locale 2 = FR (www.wowhead.com/fr/spell=).
 */

function wowheadLocalePrefix(locale) {
  return Number(locale) === 2 ? '/fr' : '';
}

/**
 * Wowhead env path prefix for PTR entities (mounts often only exist on ptr-2).
 * PTR / beta pages have NO French locale on Wowhead: never /ptr[-2]/fr/… (2026-10-19).
 */
function wowheadEnvPrefix(dataEnv) {
  const env = Number(dataEnv);
  if (env === 10) return '/ptr-2';
  if (env === 2) return '/ptr';
  return '';
}

function wowheadEntityUrl(kind, id, locale = 0, dataEnv = null, extra = null) {
  const k = String(kind || 'spell').replace(/[^\w-]/g, '') || 'spell';
  const i = String(id || '').replace(/\D/g, '');
  const envPrefix = wowheadEnvPrefix(dataEnv);
  // Wowhead has no FR locale on PTR/beta → no /fr after /ptr or /ptr-2
  const locPrefix = envPrefix ? '' : wowheadLocalePrefix(locale);
  const liveLocPrefix = wowheadLocalePrefix(locale); // kinds below that ignore envPrefix (live pages)
  // Housing decor / mounts use /kind/ID (kind=ID 404s). PTR mounts: /ptr-2/mount/ID (no /fr)
  if (k === 'decor') {
    return `https://www.wowhead.com${envPrefix}${locPrefix}/decor/${i}`;
  }
  if (k === 'mount') {
    return `https://www.wowhead.com${envPrefix}${locPrefix}/mount/${i}`;
  }
  // PTR NPCs (battle pets datamined on ptr): /ptr/npc=ID, env before locale.
  if (k === 'npc' && envPrefix) {
    return `https://www.wowhead.com${envPrefix}${locPrefix}/npc=${i}`;
  }
  // Storylines use /storyline/slug-ID (storyline=ID 404s)
  if (k === 'storyline') {
    const rawSlug = extra && extra.slug != null ? String(extra.slug) : '';
    const slug =
      rawSlug
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-\d+$/, '')
      || 'storyline';
    return `https://www.wowhead.com${liveLocPrefix}/storyline/${slug}-${i}`;
  }
  return `https://www.wowhead.com${liveLocPrefix}/${k}=${i}`;
}

function wowheadDataAttr(kind, id, locale = 0, dataEnv = null) {
  const k = String(kind || 'spell').replace(/[^\w-]/g, '') || 'spell';
  const i = String(id || '').replace(/\D/g, '');
  const env = Number(dataEnv);
  let domain = '';
  if (env === 10) domain = '&domain=ptr-2';
  else if (env === 2) domain = '&domain=ptr';
  else if (Number(locale) === 2) domain = '&domain=fr';
  return `${k}=${i}${domain}`;
}

/**
 * Wowhead journal HTML often ships root-relative entity links
 * (`href="/ptr-2/spell=…/slug"`, `href="/spell=…"`, …). On guez.io those resolve
 * to local 404s. Turn them into absolute www.wowhead.com URLs and ensure
 * target/rel for new tabs. Idempotent on already-absolute hrefs.
 * Added 2026-12-05 (#137).
 */
function absolutizeWowheadRelativeHrefs(html) {
  let out = String(html || '');
  // Protocol-relative //www.wowhead.com/…
  out = out.replace(
    /\bhref=(["'])\/\/(?:www\.)?wowhead\.com\//gi,
    'href=$1https://www.wowhead.com/'
  );
  // Root-relative Wowhead entity / env paths only (not site-local /news, /assets, …)
  out = out.replace(
    /\bhref=(["'])\/(?=(?:ptr-2|ptr|beta|fr|cn|de|es|mx|pt|ru|ko|tw)\/|(?:spell|item|npc|quest|achievement|currency|object|faction|title|zone|mount|decor|storyline|guide)=|(?:mount|decor|storyline)\/)/gi,
    'href=$1https://www.wowhead.com/'
  );
  // Ensure target/_blank + rel on absolute wowhead anchors that lack them
  out = out.replace(
    /<a\b([^>]*\bhref=(["'])https:\/\/(?:www\.)?wowhead\.com\/[^"']*\2[^>]*)>/gi,
    (full, attrs) => {
      let a = attrs;
      if (!/\btarget=/i.test(a)) a += ' target="_blank"';
      if (!/\brel=/i.test(a)) a += ' rel="noopener noreferrer"';
      else if (!/noopener/i.test(a)) {
        a = a.replace(/\brel=(["'])([^"']*)\1/i, (m, q, v) => `rel=${q}${v} noopener noreferrer${q}`);
      }
      return `<a${a}>`;
    }
  );
  return out;
}

/** Point stored EN Wowhead hrefs at the FR locale so hover tooltips stay French. */
function forceFrenchWowheadHrefs(html) {
  // Absolutize first so relative /ptr-2/… never stay on guez.io (#137).
  html = absolutizeWowheadRelativeHrefs(html);

  return String(html || '')
    .replace(/https:\/\/fr\.wowhead\.com\//gi, 'https://www.wowhead.com/fr/')
    .replace(
      /https:\/\/(?:www\.)?wowhead\.com\/(?!fr\/)(spell|item|npc|quest|achievement|currency|object|faction|title)=/gi,
      'https://www.wowhead.com/fr/$1='
    )
    .replace(
      /https:\/\/(?:www\.)?wowhead\.com\/(?!fr\/)decor\//gi,
      'https://www.wowhead.com/fr/decor/'
    )
    .replace(
      /https:\/\/(?:www\.)?wowhead\.com\/(?!fr\/)storyline\//gi,
      'https://www.wowhead.com/fr/storyline/'
    )
    // Live mount pages: /mount/ID → /fr/mount/ID
    .replace(
      /https:\/\/(?:www\.)?wowhead\.com\/(?!fr\/|ptr-2\/|ptr\/)mount\//gi,
      'https://www.wowhead.com/fr/mount/'
    )
    // PTR / beta: Wowhead has no FR locale → strip any /fr around the env segment
    // (/ptr/fr/mount/ID, /fr/ptr-2/npc=ID … → /ptr/mount/ID, /ptr-2/npc=ID)
    .replace(/https:\/\/(?:www\.)?wowhead\.com\/(ptr-2|ptr|beta)\/fr\//gi, 'https://www.wowhead.com/$1/')
    .replace(/https:\/\/(?:www\.)?wowhead\.com\/fr\/(ptr-2|ptr|beta)\//gi, 'https://www.wowhead.com/$1/');
}

module.exports = {
  wowheadLocalePrefix,
  wowheadEntityUrl,
  wowheadDataAttr,
  absolutizeWowheadRelativeHrefs,
  forceFrenchWowheadHrefs
};

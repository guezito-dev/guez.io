/**
 * Allow-list sanitizer for the final news article HTML (Wowhead mirror).
 * Added 2026-10-01 (security batch 3). Applied at display time (end of
 * displayBody in server/news-routes.js) so it also covers HTML already stored
 * in data/wow-news.json. Tags/attributes below = inventory of what the 80
 * stored articles actually use, plus a few harmless formatting tags.
 */
const sanitizeHtml = require('sanitize-html');

const PCT = /^-?\d+(?:\.\d+)?%$/;
const OPTIONS = {
  allowedTags: [
    'a', 'abbr', 'aside', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details',
    'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'iframe', 'img',
    'li', 'mark', 'ol', 'p', 'pre', 's', 'small', 'source', 'span', 'strong', 'sub', 'summary', 'sup', 'table',
    'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul', 'video'
  ],
  allowedAttributes: {
    '*': ['class', 'id', 'title', 'style', 'data-*', 'lang', 'dir'],
    a: ['href', 'target', 'rel', 'name', 'type'],
    img: ['src', 'alt', 'loading', 'decoding', 'referrerpolicy', 'width', 'height', 'fetchpriority'],  // #147 v3: LCP hint only
    iframe: ['src', 'allow', 'allowfullscreen', 'loading', 'referrerpolicy', 'width', 'height', 'frameborder'],
    blockquote: ['cite'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan', 'scope'],
    ol: ['start', 'type', 'reversed'],
    details: ['open'],
    video: ['controls', 'playsinline', 'preload', 'poster', 'width', 'height', 'muted', 'loop'],
    source: ['src', 'type']
  },
  allowedStyles: {
    '*': {
      color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\(\s*[\d.\s,%]+\)$/i],
      'text-align': [/^(left|right|center|justify)$/i],
      left: [PCT],
      top: [PCT],
      'list-style-type': [/^[a-z-]+$/i],
      'margin-left': [/^-?\d*\.?\d+(?:px|em|rem|in|pt|%)$/]
    }
  },
  allowedSchemes: ['https', 'http'],
  allowedSchemesAppliedToAttributes: ['href', 'src', 'cite', 'poster'],
  allowProtocolRelative: false,
  allowedIframeHostnames: ['www.youtube-nocookie.com', 'www.youtube.com', 'player.twitch.tv', 'clips.twitch.tv', 'raider.io'],
  allowIframeRelativeUrls: false,
  disallowedTagsMode: 'discard'
};

function sanitizeNewsHtml(html) {
  if (!html) return html;
  return sanitizeHtml(String(html), OPTIONS);
}

module.exports = { sanitizeNewsHtml, NEWS_SANITIZE_OPTIONS: OPTIONS };

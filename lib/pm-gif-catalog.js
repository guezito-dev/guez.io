/**
 * Built-in reaction GIF catalog for private messages.
 * No third-party API key required — popular public media.giphy.com / media.tenor.com URLs.
 * Optional live Giphy search is layered on top when GIPHY_API_KEY is set.
 */

/** @type {{ id: string, title: string, tags: string[], previewUrl: string, url: string }[]} */
const GIF_CATALOG = [
  // Reactions — Giphy CDN (public share links)
  { id: 'g-thumbs-up', title: 'Thumbs up', tags: ['yes', 'ok', 'thumbs', 'good', 'oui', 'bien', '👍'], previewUrl: 'https://media.giphy.com/media/111ebonMs90YLu/giphy-downsized.gif', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { id: 'g-clap', title: 'Clap', tags: ['clap', 'bravo', 'applause', 'nice', '👏'], previewUrl: 'https://media.giphy.com/media/7rj2ZgttXaw3e/giphy-downsized.gif', url: 'https://media.giphy.com/media/7rj2ZgttXaw3e/giphy.gif' },
  { id: 'g-lol', title: 'LOL', tags: ['lol', 'laugh', 'haha', 'mdr', 'rire', 'funny', '😂'], previewUrl: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy-downsized.gif', url: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif' },
  { id: 'g-rofl', title: 'ROFL', tags: ['rofl', 'lol', 'mdr', 'dead', 'hysterical'], previewUrl: 'https://media.giphy.com/media/3o6Zt6ML6BklcajjsA/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o6Zt6ML6BklcajjsA/giphy.gif' },
  { id: 'g-cry-laugh', title: 'Cry laugh', tags: ['lol', 'cry', 'laugh', 'mdr', '😂'], previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy-downsized.gif', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'g-wow', title: 'Wow', tags: ['wow', 'omg', 'surprise', 'what', '😮'], previewUrl: 'https://media.giphy.com/media/l0MYC0LajbaPoEADu/giphy-downsized.gif', url: 'https://media.giphy.com/media/l0MYC0LajbaPoEADu/giphy.gif' },
  { id: 'g-mind-blown', title: 'Mind blown', tags: ['mindblown', 'wow', 'omg', '🤯'], previewUrl: 'https://media.giphy.com/media/26u4cqiYI30juCOGY/giphy-downsized.gif', url: 'https://media.giphy.com/media/26u4cqiYI30juCOGY/giphy.gif' },
  { id: 'g-facepalm', title: 'Facepalm', tags: ['facepalm', 'fail', 'dumb', '🤦'], previewUrl: 'https://media.giphy.com/media/XYoaWAs6ZhY2eP5x5z/giphy-downsized.gif', url: 'https://media.giphy.com/media/XYoaWAs6ZhY2eP5x5z/giphy.gif' },
  { id: 'g-nope', title: 'Nope', tags: ['no', 'nope', 'non', 'refuse', 'nah'], previewUrl: 'https://media.giphy.com/media/3ohzdIuqJoo8QdKlnW/giphy-downsized.gif', url: 'https://media.giphy.com/media/3ohzdIuqJoo8QdKlnW/giphy.gif' },
  { id: 'g-yes', title: 'Yes', tags: ['yes', 'oui', 'yep', 'ok', 'agree'], previewUrl: 'https://media.giphy.com/media/3oz8xIsloV7zOmt81G/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oz8xIsloV7zOmt81G/giphy.gif' },
  { id: 'g-love', title: 'Love', tags: ['love', 'heart', 'amour', '❤️', 'kiss'], previewUrl: 'https://media.giphy.com/media/l4pTfx2qLszoacZRS/giphy-downsized.gif', url: 'https://media.giphy.com/media/l4pTfx2qLszoacZRS/giphy.gif' },
  { id: 'g-hearts', title: 'Hearts', tags: ['love', 'hearts', 'cute', '❤️'], previewUrl: 'https://media.giphy.com/media/3o7TKnO6Wve6502iJ2/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7TKnO6Wve6502iJ2/giphy.gif' },
  { id: 'g-hug', title: 'Hug', tags: ['hug', 'câlin', 'calin', 'comfort'], previewUrl: 'https://media.giphy.com/media/lrr9rHuoJOE0w/giphy-downsized.gif', url: 'https://media.giphy.com/media/lrr9rHuoJOE0w/giphy.gif' },
  { id: 'g-sad', title: 'Sad', tags: ['sad', 'cry', 'triste', '😭', 'tears'], previewUrl: 'https://media.giphy.com/media/OPU6wzx8JrHna/giphy-downsized.gif', url: 'https://media.giphy.com/media/OPU6wzx8JrHna/giphy.gif' },
  { id: 'g-angry', title: 'Angry', tags: ['angry', 'mad', 'rage', 'colère', '😡'], previewUrl: 'https://media.giphy.com/media/11tTNkNy1SdXGg/giphy-downsized.gif', url: 'https://media.giphy.com/media/11tTNkNy1SdXGg/giphy.gif' },
  { id: 'g-shrug', title: 'Shrug', tags: ['shrug', 'idk', 'dunno', '🤷', 'whatever'], previewUrl: 'https://media.giphy.com/media/3ohzdI8r9iD7wXVnWw/giphy-downsized.gif', url: 'https://media.giphy.com/media/3ohzdI8r9iD7wXVnWw/giphy.gif' },
  { id: 'g-thinking', title: 'Thinking', tags: ['think', 'hmm', 'thinking', '🤔'], previewUrl: 'https://media.giphy.com/media/d3mlE7uhX8KFgEmY/giphy-downsized.gif', url: 'https://media.giphy.com/media/d3mlE7uhX8KFgEmY/giphy.gif' },
  { id: 'g-eye-roll', title: 'Eye roll', tags: ['eyeroll', 'ugh', '🙄', 'annoyed'], previewUrl: 'https://media.giphy.com/media/l3q2K5jinAlChoCLS/giphy-downsized.gif', url: 'https://media.giphy.com/media/l3q2K5jinAlChoCLS/giphy.gif' },
  { id: 'g-party', title: 'Party', tags: ['party', 'celebrate', 'congrats', '🎉', 'woo'], previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy-downsized.gif', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'g-dance', title: 'Dance', tags: ['dance', 'danse', 'party', 'groove'], previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif' },
  { id: 'g-high-five', title: 'High five', tags: ['highfive', 'yes', 'team', 'nice'], previewUrl: 'https://media.giphy.com/media/3oEjHV0z8S7WM4MwnK/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oEjHV0z8S7WM4MwnK/giphy.gif' },
  { id: 'g-mic-drop', title: 'Mic drop', tags: ['micdrop', 'done', 'win', 'boom'], previewUrl: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy-downsized.gif', url: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif' },
  { id: 'g-deal', title: 'Deal with it', tags: ['deal', 'cool', 'sunglasses', '😎'], previewUrl: 'https://media.giphy.com/media/GyJ8p0HmSZzTO/giphy-downsized.gif', url: 'https://media.giphy.com/media/GyJ8p0HmSZzTO/giphy.gif' },
  { id: 'g-this-is-fine', title: 'This is fine', tags: ['fine', 'fire', 'ok', 'chaos'], previewUrl: 'https://media.giphy.com/media/NTur7XlVDUdqM/giphy-downsized.gif', url: 'https://media.giphy.com/media/NTur7XlVDUdqM/giphy.gif' },
  { id: 'g-waiting', title: 'Waiting', tags: ['wait', 'waiting', 'boring', 'impatient'], previewUrl: 'https://media.giphy.com/media/RKS1pHGiUUZ2g/giphy-downsized.gif', url: 'https://media.giphy.com/media/RKS1pHGiUUZ2g/giphy.gif' },
  { id: 'g-loading', title: 'Loading', tags: ['loading', 'wait', 'soon'], previewUrl: 'https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif' },
  { id: 'g-good-morning', title: 'Good morning', tags: ['morning', 'bonjour', 'hello', 'hi'], previewUrl: 'https://media.giphy.com/media/3orieUe6ejxSFxYC0s/giphy-downsized.gif', url: 'https://media.giphy.com/media/3orieUe6ejxSFxYC0s/giphy.gif' },
  { id: 'g-good-night', title: 'Good night', tags: ['night', 'sleep', 'bonne nuit', 'zzz'], previewUrl: 'https://media.giphy.com/media/l41lVsYDBC0UVQJCE/giphy-downsized.gif', url: 'https://media.giphy.com/media/l41lVsYDBC0UVQJCE/giphy.gif' },
  { id: 'g-thanks', title: 'Thanks', tags: ['thanks', 'merci', 'thank you', 'ty'], previewUrl: 'https://media.giphy.com/media/3oz8xAFtqoOUUrsh7W/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oz8xAFtqoOUUrsh7W/giphy.gif' },
  { id: 'g-sorry', title: 'Sorry', tags: ['sorry', 'désolé', 'desole', 'oops'], previewUrl: 'https://media.giphy.com/media/l3V0H7bYv5Ml5TOfu/giphy-downsized.gif', url: 'https://media.giphy.com/media/l3V0H7bYv5Ml5TOfu/giphy.gif' },
  { id: 'g-please', title: 'Please', tags: ['please', 'svp', 'beg', '🥺'], previewUrl: 'https://media.giphy.com/media/l0MYC0LajbaPoEADu/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oKIPnAiaMCws8nOsE/giphy.gif' },
  { id: 'g-shock', title: 'Shocked', tags: ['shock', 'wtf', 'omg', '😱'], previewUrl: 'https://media.giphy.com/media/bEVKYB487Lqxy/giphy-downsized.gif', url: 'https://media.giphy.com/media/bEVKYB487Lqxy/giphy.gif' },
  { id: 'g-cringe', title: 'Cringe', tags: ['cringe', 'awkward', 'gêne'], previewUrl: 'https://media.giphy.com/media/l3q2K5jinAlChoCLS/giphy-downsized.gif', url: 'https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/giphy.gif' },
  { id: 'g-perfect', title: 'Perfect', tags: ['perfect', 'parfait', 'nice', 'chef kiss'], previewUrl: 'https://media.giphy.com/media/111ebonMs90YLu/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oz8xKaR836UJOYeOc/giphy.gif' },
  { id: 'g-fail', title: 'Fail', tags: ['fail', 'oops', 'mistake', 'nope'], previewUrl: 'https://media.giphy.com/media/9J7tdYltWyXIY/giphy-downsized.gif', url: 'https://media.giphy.com/media/9J7tdYltWyXIY/giphy.gif' },
  { id: 'g-run', title: 'Run', tags: ['run', 'flee', 'panic', 'gtfo'], previewUrl: 'https://media.giphy.com/media/3o7TKrQbP0mT5xH0ri/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7TKrQbP0mT5xH0ri/giphy.gif' },
  { id: 'g-popcorn', title: 'Popcorn', tags: ['popcorn', 'drama', 'watching', '🍿'], previewUrl: 'https://media.giphy.com/media/NipFetnQOuKhW/giphy-downsized.gif', url: 'https://media.giphy.com/media/NipFetnQOuKhW/giphy.gif' },
  { id: 'g-coffee', title: 'Coffee', tags: ['coffee', 'café', 'cafe', 'morning', '☕'], previewUrl: 'https://media.giphy.com/media/3orieUe6ejxSFxYC0s/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oKIPnAiaMCws8nOsE/giphy.gif' },
  { id: 'g-gg', title: 'GG', tags: ['gg', 'game', 'win', 'nice', 'wp'], previewUrl: 'https://media.giphy.com/media/3oz8xKaR836UJOYeOc/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oz8xKaR836UJOYeOc/giphy.gif' },
  { id: 'g-rip', title: 'RIP', tags: ['rip', 'dead', 'ko', '💀'], previewUrl: 'https://media.giphy.com/media/l0MYC0LajbaPoEADu/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif' },
  { id: 'g-fire', title: 'Fire', tags: ['fire', 'lit', 'hot', '🔥'], previewUrl: 'https://media.giphy.com/media/3o7TKF1fSIs1R19B8k/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7TKF1fSIs1R19B8k/giphy.gif' },
  { id: 'g-cat-typing', title: 'Cat typing', tags: ['cat', 'typing', 'work', 'busy', 'chat'], previewUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy-downsized.gif', url: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif' },
  { id: 'g-cat-no', title: 'Cat no', tags: ['cat', 'no', 'nope', 'chat'], previewUrl: 'https://media.giphy.com/media/AYulDAhb6rjuo/giphy-downsized.gif', url: 'https://media.giphy.com/media/AYulDAhb6rjuo/giphy.gif' },
  { id: 'g-dog-smile', title: 'Dog smile', tags: ['dog', 'happy', 'cute', 'chien'], previewUrl: 'https://media.giphy.com/media/4Zo41lhzKt6iZ8xff9/giphy-downsized.gif', url: 'https://media.giphy.com/media/4Zo41lhzKt6iZ8xff9/giphy.gif' },
  { id: 'g-confused', title: 'Confused', tags: ['confused', 'what', 'huh', '❓'], previewUrl: 'https://media.giphy.com/media/3o7aTskHEUdgCQAXde/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7aTskHEUdgCQAXde/giphy.gif' },
  { id: 'g-excited', title: 'Excited', tags: ['excited', 'yay', 'hype', 'yes'], previewUrl: 'https://media.giphy.com/media/5GoVLqeAOo6PK/giphy-downsized.gif', url: 'https://media.giphy.com/media/5GoVLqeAOo6PK/giphy.gif' },
  { id: 'g-bored', title: 'Bored', tags: ['bored', 'meh', 'tired', 'ennui'], previewUrl: 'https://media.giphy.com/media/l2Je66zG6mAAZxgqI/giphy-downsized.gif', url: 'https://media.giphy.com/media/l2Je66zG6mAAZxgqI/giphy.gif' },
  { id: 'g-hello', title: 'Hello', tags: ['hello', 'hi', 'salut', 'hey', '👋'], previewUrl: 'https://media.giphy.com/media/dzaUX7CAG0Ihi/giphy-downsized.gif', url: 'https://media.giphy.com/media/dzaUX7CAG0Ihi/giphy.gif' },
  { id: 'g-bye', title: 'Bye', tags: ['bye', 'ciao', 'later', '👋'], previewUrl: 'https://media.giphy.com/media/ryQDjcUXkVwT6/giphy-downsized.gif', url: 'https://media.giphy.com/media/ryQDjcUXkVwT6/giphy.gif' },
  { id: 'g-ok-hand', title: 'OK', tags: ['ok', 'okay', 'parfait', '👍'], previewUrl: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif' },
  { id: 'g-chef-kiss', title: 'Chef kiss', tags: ['perfect', 'delicious', 'chef', 'kiss', 'mwah'], previewUrl: 'https://media.giphy.com/media/3oz8xAFtqoOUUrsh7W/giphy-downsized.gif', url: 'https://media.giphy.com/media/3oz8xKaR836UJOYeOc/giphy.gif' },
  { id: 'g-money', title: 'Money', tags: ['money', 'cash', 'rich', '💰'], previewUrl: 'https://media.giphy.com/media/67ThRZlYBvibtdF9JH/giphy-downsized.gif', url: 'https://media.giphy.com/media/67ThRZlYBvibtdF9JH/giphy.gif' },
  { id: 'g-work', title: 'Working', tags: ['work', 'busy', 'coding', 'travail'], previewUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy-downsized.gif', url: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif' },
  { id: 'g-sleep', title: 'Sleep', tags: ['sleep', 'tired', 'zzz', 'dodo'], previewUrl: 'https://media.giphy.com/media/B0vFTrb0ZGDf2/giphy-downsized.gif', url: 'https://media.giphy.com/media/B0vFTrb0ZGDf2/giphy.gif' },
  { id: 'g-strong', title: 'Strong', tags: ['strong', 'power', '💪', 'gym'], previewUrl: 'https://media.giphy.com/media/3o6ZtpxSZbQRRnwCKQ/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o6ZtpxSZbQRRnwCKQ/giphy.gif' },
  { id: 'g-victory', title: 'Victory', tags: ['win', 'victory', 'success', 'gg'], previewUrl: 'https://media.giphy.com/media/g9582DNuQppxC/giphy-downsized.gif', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { id: 'g-no-idea', title: 'No idea', tags: ['idk', 'idea', '🤷', 'dunno'], previewUrl: 'https://media.giphy.com/media/a5viI92PAF89q/giphy-downsized.gif', url: 'https://media.giphy.com/media/a5viI92PAF89q/giphy.gif' },
  { id: 'g-sus', title: 'Sus', tags: ['sus', 'suspicious', 'hmm', '👀'], previewUrl: 'https://media.giphy.com/media/AYulDAhb6rjuo/giphy-downsized.gif', url: 'https://media.giphy.com/media/AYulDAhb6rjuo/giphy.gif' },
  { id: 'g-lets-go', title: "Let's go", tags: ['go', 'letsgo', 'hype', 'start'], previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy-downsized.gif', url: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif' },
  { id: 'g-respect', title: 'Respect', tags: ['respect', 'salute', 'nice', 'f'], previewUrl: 'https://media.giphy.com/media/3ohzdIuqJoo8QdKlnW/giphy-downsized.gif', url: 'https://media.giphy.com/media/3ohs7Yom3WM5x00OhW/giphy.gif' }
];

// Fix known bad URL typos in catalog entries above if any
function normalizeCatalog() {
  return GIF_CATALOG.map((item) => ({
    id: item.id,
    title: item.title,
    tags: item.tags || [],
    previewUrl: item.previewUrl || item.url,
    url: item.url
  })).filter((item) => item.url && item.url.startsWith('https://'));
}

const CATALOG = normalizeCatalog();

function searchGifCatalog(query, { limit = 24 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  let list = CATALOG.slice();
  if (q) {
    const tokens = q.split(/\s+/).filter(Boolean);
    list = CATALOG.filter((item) => {
      const hay = [item.title, item.id, ...(item.tags || [])].join(' ').toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
    // If no tag hits, partial match any token
    if (!list.length) {
      list = CATALOG.filter((item) => {
        const hay = [item.title, item.id, ...(item.tags || [])].join(' ').toLowerCase();
        return tokens.some((t) => hay.includes(t));
      });
    }
  }
  const cap = Math.min(Math.max(Number(limit) || 24, 1), 60);
  return list.slice(0, cap).map((item) => ({
    id: item.id,
    title: item.title,
    previewUrl: item.previewUrl,
    url: item.url,
    width: null,
    height: null,
    source: 'catalog'
  }));
}

module.exports = {
  GIF_CATALOG: CATALOG,
  searchGifCatalog
};

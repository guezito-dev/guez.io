const fs = require('fs');
const path = require('path');
const readline = require('readline');
const http = require('http');
const zlib = require('zlib');

const DEDICATED_LOG = '/var/log/nginx/guez.io.access.log';
const FALLBACK_LOG = '/var/log/nginx/access.log';
const OUT_FILE = path.join(__dirname, '../visits.json');
const HISTORY_FILE = path.join(__dirname, '../visits-history.json');
const DASHBOARD_FILE = path.join(__dirname, '../visits-dashboard.json');
const NEWS_IPS_FILE = path.join(__dirname, 'state', 'visits-news-ips.json');
const HISTORY_DAYS = 730;
const BACKFILL_DAYS = 30;
const STATS_TIMEZONE = 'Asia/Dubai';

const MONTH_MAP = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12'
};

function parseLogInstant(timeLocal) {
  const m = timeLocal.match(/(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-]\d{4})/);
  if (!m) return null;
  const [, day, mon, year, hh, mm, ss, offset] = m;
  const month = MONTH_MAP[mon] || '01';
  const sign = offset[0];
  const offH = offset.slice(1, 3);
  const offM = offset.slice(3, 5);
  const iso = `${year}-${month}-${day}T${hh}:${mm}:${ss}${sign}${offH}:${offM}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function logDateInStatsTz(timeLocal) {
  const instant = parseLogInstant(timeLocal);
  if (!instant) return null;
  return instant.toLocaleDateString('en-CA', { timeZone: STATS_TIMEZONE });
}

function logHourInStatsTz(timeLocal) {
  const instant = parseLogInstant(timeLocal);
  if (!instant) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: STATS_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(instant);
}

function formatStatsDateTime(date) {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: STATS_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')} à ${get('hour')}:${get('minute')}:${get('second')}`;
}

function getTodayServer() {
  return new Date().toLocaleDateString('en-CA', { timeZone: STATS_TIMEZONE });
}

function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toLocaleDateString('en-CA', { timeZone: STATS_TIMEZONE });
}

function isBotUA(userAgent) {
  const ua = (userAgent || '').toLowerCase();
  return /bot|crawl|spider|slurp|preview|monitor|health|ping|googlebot|bingbot|yandex|duckduckbot|baiduspider|facebookexternalhit|twitterbot|linkedinbot|semrushbot|ahrefsbot|mj12bot|dotbot|exabot|ia_archiver|archive.org_bot|perplexitybot/i.test(ua);
}

// Unique-IP hits from nginx access log (bots excluded). Includes guests (not logged in).
const TRACKED_PAGES = [
  'root',
  'leaderboard-fr',
  'news',
  'news-article',
  'lfg',
  'player',
  'stats',
  'watchlist',
  'discord',
  'profile',
  'register'
];

function detectPageType(uri) {
  if (!uri || typeof uri !== 'string') return null;
  const pathOnly = uri.split('?')[0];
  if (pathOnly === '/' || pathOnly === '/index.html' || uri.startsWith('/?')) return 'leaderboard-fr';
  if (pathOnly === '/leaderboard' || pathOnly === '/leaderboard/' || pathOnly === '/leaderboard/index.html' || uri.startsWith('/leaderboard?')) return 'leaderboard-fr';
  // News list vs individual articles (guests + logged-in)
  if (pathOnly === '/news' || pathOnly === '/news/') return 'news';
  if (/^\/news\/\d+\/?$/.test(pathOnly)) return 'news-article';
  if (pathOnly.startsWith('/news/')) return 'news';
  if (pathOnly === '/lfg' || pathOnly === '/lfg/' || pathOnly.startsWith('/lfg/')
    || pathOnly === '/availability' || pathOnly.startsWith('/availability/')) return 'lfg';
  if (pathOnly === '/player' || pathOnly.startsWith('/player/')) return 'player';
  if (uri === '/stats' || uri === '/stats/' || uri === '/stats/index.html' || uri.startsWith('/stats?')) return 'stats';
  if (uri === '/watchlist' || uri.startsWith('/watchlist?')) return 'watchlist';
  if (pathOnly === '/discord' || pathOnly === '/discord/' || uri.startsWith('/discord?')) return 'discord';
  if (uri === '/profile' || uri.startsWith('/profile?')) return 'profile';
  if (uri === '/register' || uri.startsWith('/register?')) return 'register';
  return null;
}

function parseLogLine(line) {
  const m = line.match(/^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+) [^"]*" (\d+) (\d+) "([^"]*)" "([^"]*)"/);
  if (!m) return null;
  const [, ip, timeLocal, method, uri, status, , , ua] = m;
  if (method !== 'GET') return null;
  if (Number(status) !== 200) return null;
  if (isBotUA(ua)) return null;
  const page = detectPageType(uri);
  if (!page) return null;
  const pathOnly = uri.split('?')[0];
  const articleMatch = pathOnly.match(/^\/news\/(\d+)\/?$/);
  return {
    ip,
    timeLocal,
    day: logDateInStatsTz(timeLocal),
    hour: logHourInStatsTz(timeLocal),
    page,
    articleId: articleMatch ? articleMatch[1] : null,
  };
}

function createDayBucket() {
  const bucket = {
    hourly: Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h).padStart(2, '0'), 0])),
    newsHourly: Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h).padStart(2, '0'), 0])),
    newsArticles: {},
    newsVisitorMap: {},
    countries: {},
  };
  for (const page of TRACKED_PAGES) bucket[page] = new Set();
  return bucket;
}

function touchNewsVisitor(bucket, entry) {
  if (entry.page !== 'news' && entry.page !== 'news-article') return;
  if (!bucket.newsVisitorMap) bucket.newsVisitorMap = {};
  const instant = parseLogInstant(entry.timeLocal);
  const ts = instant ? instant.getTime() : 0;
  const iso = instant ? instant.toISOString() : null;
  let visitor = bucket.newsVisitorMap[entry.ip];
  if (!visitor) {
    visitor = {
      ip: entry.ip,
      pages: new Set(),
      articleIds: new Set(),
      lastIso: iso,
      lastTs: ts,
      lastHour: entry.hour || null,
      hits: 0,
    };
    bucket.newsVisitorMap[entry.ip] = visitor;
  }
  visitor.pages.add(entry.page);
  visitor.hits += 1;
  if (entry.articleId) visitor.articleIds.add(entry.articleId);
  if (ts >= (visitor.lastTs || 0)) {
    visitor.lastTs = ts;
    visitor.lastIso = iso;
    visitor.lastHour = entry.hour || visitor.lastHour;
  }
}

function addVisit(bucket, entry) {
  bucket[entry.page].add(entry.ip);
  if (entry.hour) bucket.hourly[entry.hour] += 1;
  if (entry.page === 'news' || entry.page === 'news-article') {
    if (entry.hour) bucket.newsHourly[entry.hour] += 1;
    touchNewsVisitor(bucket, entry);
  }
  if (entry.articleId) {
    if (!bucket.newsArticles[entry.articleId]) bucket.newsArticles[entry.articleId] = new Set();
    bucket.newsArticles[entry.articleId].add(entry.ip);
  }
}

function pageCounts(bucket) {
  return Object.fromEntries(TRACKED_PAGES.map((page) => [page, bucket[page].size]));
}

/** Admin-only News IP list. Never written into visits-dashboard.json. */
function finalizeNewsVisitors(bucket, ipCountryCache) {
  return Object.values(bucket.newsVisitorMap || {})
    .map((visitor) => ({
      ip: visitor.ip,
      country: ipCountryCache[visitor.ip] || null,
      pages: [...visitor.pages],
      articleIds: [...visitor.articleIds],
      lastSeen: visitor.lastIso || null,
      lastHour: visitor.lastHour || null,
      hits: visitor.hits || 0,
    }))
    .sort((a, b) => {
      const ta = a.lastSeen || '';
      const tb = b.lastSeen || '';
      if (ta !== tb) return tb.localeCompare(ta);
      return String(a.ip).localeCompare(String(b.ip));
    });
}

function countriesForPage(bucket, page, ipCountryCache) {
  const countryCounts = {};
  for (const ip of bucket[page]) {
    const cc = ipCountryCache[ip];
    if (!cc) continue;
    countryCounts[cc] = (countryCounts[cc] || 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(countryCounts).sort((a, b) => b[1] - a[1])
  );
}

function finalizeDayBucket(bucket, ipCountryCache) {
  const countryCounts = {};
  const allIps = new Set(TRACKED_PAGES.flatMap((page) => [...bucket[page]]));
  for (const ip of allIps) {
    const cc = ipCountryCache[ip];
    if (!cc) continue;
    countryCounts[cc] = (countryCounts[cc] || 0) + 1;
  }

  const counts = pageCounts(bucket);
  const total = TRACKED_PAGES.reduce((sum, page) => sum + counts[page], 0);
  const countriesByPage = Object.fromEntries(
    TRACKED_PAGES.map((page) => [page, countriesForPage(bucket, page, ipCountryCache)])
  );

  const newsArticles = Object.entries(bucket.newsArticles || {})
    .map(([id, ips]) => ({ id, uniqueIps: ips.size }))
    .sort((a, b) => b.uniqueIps - a.uniqueIps);

  return {
    ...counts,
    total,
    hourly: bucket.hourly,
    newsHourly: bucket.newsHourly || bucket.hourly,
    newsArticles,
    countries: Object.fromEntries(
      Object.entries(countryCounts).sort((a, b) => b[1] - a[1])
    ),
    countriesByPage,
    rootCountries: [...new Set([...bucket.root].map(ip => ipCountryCache[ip]).filter(Boolean))].sort(),
  };
}

// --- IP to Country (with cache + free API) ---
const IP_CACHE_FILE = path.join(__dirname, '../visits-ip-cache.json');
let ipCountryCache = {};

function loadIpCache() {
  if (fs.existsSync(IP_CACHE_FILE)) {
    try {
      ipCountryCache = JSON.parse(fs.readFileSync(IP_CACHE_FILE, 'utf8')) || {};
    } catch (e) {
      ipCountryCache = {};
    }
  }
}

function saveIpCache() {
  try {
    fs.writeFileSync(IP_CACHE_FILE, JSON.stringify(ipCountryCache, null, 2));
  } catch (e) {}
}

function isPrivateOrInvalidIP(ip) {
  if (!ip || typeof ip !== 'string') return true;
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|::1|fc00:|fe80:)/i.test(ip);
}

async function lookupCountry(ip) {
  if (isPrivateOrInvalidIP(ip)) return null;
  if (ipCountryCache[ip]) return ipCountryCache[ip];

  return new Promise((resolve) => {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,message`;
    const req = http.get(url, { timeout: 5000 }, (res) => {
      let data = '';
      res.setEncoding('utf8'); // utf8 decoder: multi-byte char split across chunks must not become U+FFFD (2026-10-24)
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.status === 'success' && json.countryCode) {
            ipCountryCache[ip] = json.countryCode;
            saveIpCache();
            resolve(json.countryCode);
          } else {
            resolve(null);
          }
        } catch (e) {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function resolveCountriesForIps(ips, maxLookups = 40) {
  let lookedUp = 0;
  for (const ip of ips) {
    if (ipCountryCache[ip]) continue;
    if (lookedUp >= maxLookups) break;
    await new Promise(r => setTimeout(r, 120));
    await lookupCountry(ip);
    lookedUp += 1;
  }
}

function loadHistory() {
  if (!fs.existsSync(HISTORY_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8')) || {};
  } catch (e) {
    return {};
  }
}

function saveHistory(history) {
  const dates = Object.keys(history).sort();
  const trimmed = {};
  for (const date of dates.slice(-HISTORY_DAYS)) {
    trimmed[date] = history[date];
  }
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(trimmed, null, 2));
}

async function readLogFile(filePath, onLine, { minDay } = {}) {
  if (!fs.existsSync(filePath)) return;

  const isGz = filePath.endsWith('.gz');
  const stream = isGz
    ? fs.createReadStream(filePath).pipe(zlib.createGunzip())
    : fs.createReadStream(filePath, { encoding: 'utf8' });

  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    const entry = parseLogLine(line);
    if (!entry || !entry.day) continue;
    if (minDay && entry.day < minDay) continue;
    onLine(entry);
  }
}

function collectBackfillLogFiles() {
  const files = [];
  if (fs.existsSync(DEDICATED_LOG)) files.push(DEDICATED_LOG);
  // Combined log kept as fallback/backfill; dedupe avoids double-counting.
  if (fs.existsSync(FALLBACK_LOG)) files.push(FALLBACK_LOG);

  const rotated = '/var/log/nginx/access.log.1';
  if (fs.existsSync(rotated)) files.push(rotated);

  const logDir = '/var/log/nginx';
  if (fs.existsSync(logDir)) {
    const gz = fs.readdirSync(logDir)
      .filter(name => /^access\.log\.\d+\.gz$/.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/(\d+)/)[1]);
        const nb = Number(b.match(/(\d+)/)[1]);
        return na - nb;
      })
      .slice(0, 14)
      .map(name => path.join(logDir, name));
    files.push(...gz);
  }

  return [...new Set(files)];
}

async function aggregateFromLogs({ minDay, targetDay }) {
  const byDay = new Map();
  const seen = new Set();

  const ensureDay = (day) => {
    if (!byDay.has(day)) byDay.set(day, createDayBucket());
    return byDay.get(day);
  };

  const files = collectBackfillLogFiles();
  for (const file of files) {
    try {
      await readLogFile(file, (entry) => {
        if (targetDay && entry.day !== targetDay) return;
        if (minDay && entry.day < minDay) return;
        const dedupeKey = `${entry.day}:${entry.page}:${entry.ip}`;
        if (seen.has(dedupeKey)) {
          touchNewsVisitor(ensureDay(entry.day), entry);
          return;
        }
        seen.add(dedupeKey);
        addVisit(ensureDay(entry.day), entry);
      }, { minDay });
    } catch (e) {
      console.error('Error reading log', file, e.message);
    }
  }

  return byDay;
}

async function updateVisits() {
  const today = getTodayServer();
  const minDay = daysAgoISO(BACKFILL_DAYS);
  loadIpCache();

  const byDay = await aggregateFromLogs({ minDay });
  const todayBucket = byDay.get(today) || createDayBucket();
  const newsIpsToday = new Set([
    ...todayBucket.news,
    ...todayBucket['news-article'],
  ]);
  const allIpsToday = new Set(TRACKED_PAGES.flatMap((page) => [...todayBucket[page]]));
  await resolveCountriesForIps(newsIpsToday, 80);
  await resolveCountriesForIps(allIpsToday, 40);

  const todayStats = finalizeDayBucket(todayBucket, ipCountryCache);
  const newsVisitors = finalizeNewsVisitors(todayBucket, ipCountryCache);
  const now = new Date();

  const payload = {
    date: today,
    root: todayStats.root,
    'leaderboard-fr': todayStats['leaderboard-fr'],
    news: todayStats.news,
    'news-article': todayStats['news-article'],
    lfg: todayStats.lfg,
    player: todayStats.player,
    stats: todayStats.stats,
    watchlist: todayStats.watchlist,
    discord: todayStats.discord,
    profile: todayStats.profile,
    register: todayStats.register,
    total: todayStats.total,
    rootCountries: todayStats.rootCountries,
    generatedAt: now.toISOString(),
    lastUpdated: formatStatsDateTime(now),
  };

  const history = loadHistory();
  for (const [day, bucket] of byDay.entries()) {
    history[day] = finalizeDayBucket(bucket, ipCountryCache);
  }
  saveHistory(history);

  const historySeries = Object.entries(history)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, stats]) => ({
      date,
      root: stats.root ?? 0,
      'leaderboard-fr': stats['leaderboard-fr'] ?? stats.leaderboard ?? 0,
      news: stats.news ?? 0,
      'news-article': stats['news-article'] ?? 0,
      lfg: stats.lfg ?? 0,
      player: stats.player ?? 0,
      stats: stats.stats ?? 0,
      watchlist: stats.watchlist ?? 0,
      discord: stats.discord ?? 0,
      profile: stats.profile ?? 0,
      register: stats.register ?? 0,
      total: stats.total ?? 0,
    }));

  const dashboard = {
    date: today,
    lastUpdated: payload.lastUpdated,
    generatedAt: payload.generatedAt,
    today: todayStats,
    history: historySeries,
    meta: {
      timezone: STATS_TIMEZONE,
      uniqueIpPerDay: true,
      pages: {
        root: 'guez.io / (legacy landing)',
        'leaderboard-fr': 'guez.io / (French leaderboard)',
        news: 'guez.io /news (list)',
        'news-article': 'guez.io /news/:id (articles)',
        lfg: 'guez.io /lfg',
        player: 'guez.io /player/…',
        stats: 'guez.io /stats',
        watchlist: 'guez.io /watchlist',
        discord: 'guez.io /discord',
        profile: 'guez.io /profile',
        register: 'guez.io /register',
      },
    },
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2));
  fs.writeFileSync(DASHBOARD_FILE, JSON.stringify(dashboard, null, 2));
  fs.mkdirSync(path.dirname(NEWS_IPS_FILE), { recursive: true });
  fs.writeFileSync(NEWS_IPS_FILE, JSON.stringify({
    date: today,
    lastUpdated: payload.lastUpdated,
    generatedAt: payload.generatedAt,
    timezone: STATS_TIMEZONE,
    visitors: newsVisitors,
  }, null, 2));
  saveIpCache();

  console.log(
    `✅ visits mis à jour pour ${today} : lb=${payload['leaderboard-fr']} news=${payload.news} news-art=${payload['news-article']} news-ips=${newsVisitors.length} lfg=${payload.lfg} player=${payload.player} wl=${payload.watchlist} discord=${payload.discord} reg=${payload.register} | history=${historySeries.length} jours`
  );
}

updateVisits().catch(err => {
  console.error('Erreur update-visits:', err);
  process.exit(1);
});
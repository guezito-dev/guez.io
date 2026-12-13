const fs = require('fs');
const path = require('path');
const https = require('https');
const { resolveApiRealmSlug } = require('./realm-slug');

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');

function resolveDataDir(dataDir) {
  return dataDir || process.env.GUEZ_DATA_DIR || DEFAULT_DATA_DIR;
}

function avatarsDirFor(dataDir) {
  return path.join(resolveDataDir(dataDir), 'player-avatars');
}

function indexPathFor(dataDir) {
  return path.join(avatarsDirFor(dataDir), 'index.json');
}

function cacheKey(name, realmSlug) {
  const realm = resolveApiRealmSlug(realmSlug);
  return `${realm}|${String(name).trim().toLowerCase()}`;
}

function playerAvatarPublicPath(name, realmSlug) {
  const realm = resolveApiRealmSlug(realmSlug);
  return `/player-avatar/${encodeURIComponent(realm)}/${encodeURIComponent(name)}`;
}

function readIndex(dataDir) {
  const indexPath = indexPathFor(dataDir);
  try {
    if (!fs.existsSync(indexPath)) return {};
    return JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } catch {
    return {};
  }
}

// tmp + rename (keeps the mode of the file it replaces): readers never see a half-written file
function writeFileAtomic(destPath, data) {
  const tmp = `${destPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    try { fs.chmodSync(tmp, fs.statSync(destPath).mode & 0o777); } catch { /* new file: default mode */ }
    fs.renameSync(tmp, destPath);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

function writeIndex(dataDir, index) {
  const dir = avatarsDirFor(dataDir);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(indexPathFor(dataDir), JSON.stringify(index, null, 2));
}

function extensionFromUrl(url) {
  const clean = String(url || '').split('?')[0];
  const ext = path.extname(clean).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) return ext;
  return '.jpg';
}

function contentTypeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function safeFilename(key, ext) {
  const base = key.replace(/[^a-z0-9|_-]/gi, '_').replace(/\|/g, '__');
  return `${base}${ext}`;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // portraits are ~6 KB

function downloadImage(url, destPath, timeoutMs = 8000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
    const request = (targetUrl, redirects = 0) => {
      if (redirects > 4) return done(false);
      let req;
      try {
        // https only: https.get throws synchronously on an http: (or other) redirect target
        if (new URL(targetUrl).protocol !== 'https:') return done(false);
        req = https.get(targetUrl, (res) => {
          if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
            res.resume();
            let next;
            try { next = new URL(res.headers.location, targetUrl).toString(); } catch { return done(false); }
            request(next, redirects + 1);
            return;
          }
          if (res.statusCode !== 200 || Number(res.headers['content-length'] || 0) > MAX_IMAGE_BYTES) {
            res.resume();
            done(false);
            return;
          }
          const chunks = [];
          let size = 0;
          res.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_IMAGE_BYTES) { res.destroy(); done(false); return; }
            chunks.push(chunk);
          });
          res.on('error', () => done(false));
          res.on('end', () => {
            if (settled) return;
            try {
              writeFileAtomic(destPath, Buffer.concat(chunks));
              done(true);
            } catch {
              done(false);
            }
          });
        });
      } catch {
        return done(false);
      }
      req.on('error', () => done(false))
        .setTimeout(timeoutMs, function onTimeout() {
          this.destroy();
          done(false);
        });
    };
    request(url);
  });
}

function getCachedAvatarEntry(name, realmSlug, dataDir) {
  const key = cacheKey(name, realmSlug);
  const index = readIndex(dataDir);
  const entry = index[key];
  if (!entry?.file) return null;
  const filePath = path.join(avatarsDirFor(dataDir), entry.file);
  if (!fs.existsSync(filePath)) return null;
  if (entry.cachedAt && Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    return { ...entry, stale: true, filePath };
  }
  return { ...entry, stale: false, filePath };
}

async function cachePlayerAvatar(name, realmSlug, thumbnailUrl, dataDir) {
  const url = String(thumbnailUrl || '').trim();
  if (!url) return null;

  const key = cacheKey(name, realmSlug);
  const dir = avatarsDirFor(dataDir);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const index = readIndex(dataDir);
  const existing = index[key];
  const ext = extensionFromUrl(url);
  const file = safeFilename(key, ext);
  const filePath = path.join(dir, file);

  if (existing?.sourceUrl === url && existing?.file && fs.existsSync(path.join(dir, existing.file))) {
    if (!existing.cachedAt || Date.now() - existing.cachedAt <= CACHE_TTL_MS) {
      return existing;
    }
  }

  const ok = await downloadImage(url, filePath);
  if (!ok) return existing || null;

  if (existing?.file && existing.file !== file) {
    const oldPath = path.join(dir, existing.file);
    if (fs.existsSync(oldPath)) {
      try { fs.unlinkSync(oldPath); } catch { /* ignore */ }
    }
  }

  const entry = {
    file,
    sourceUrl: url,
    cachedAt: Date.now()
  };
  index[key] = entry;
  writeIndex(dataDir, index);
  return entry;
}

async function cachePlayerAvatarFromProfile(name, realmSlug, profile, dataDir) {
  if (!profile?.thumbnail_url) return null;
  return cachePlayerAvatar(name, realmSlug, profile.thumbnail_url, dataDir);
}

function queuePlayerAvatarCache(name, realmSlug, profile, dataDir) {
  if (!profile?.thumbnail_url) return;
  setImmediate(() => {
    cachePlayerAvatarFromProfile(name, realmSlug, profile, dataDir).catch(() => {});
  });
}

function serveCachedAvatar(name, realmSlug, res, dataDir) {
  const entry = getCachedAvatarEntry(name, realmSlug, dataDir);
  if (!entry?.filePath) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', contentTypeForFile(entry.filePath));
  res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  res.sendFile(entry.filePath);
}

module.exports = {
  CACHE_TTL_MS,
  cacheKey,
  playerAvatarPublicPath,
  getCachedAvatarEntry,
  cachePlayerAvatar,
  cachePlayerAvatarFromProfile,
  queuePlayerAvatarCache,
  serveCachedAvatar,
  avatarsDirFor
};
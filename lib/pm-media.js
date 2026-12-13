const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const { detectImageMime, looksLikeHeic } = require('../server/avatar-validate');

const PM_MEDIA_DIR_NAME = 'pm-media';
const PM_IMAGE_MAX_BYTES = 50 * 1024 * 1024;
const PM_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
const PM_AUDIO_MAX_BYTES = 5 * 1024 * 1024;
const PM_IMAGE_MAX_EDGE = 4096;
const PM_EPHEMERAL_VIEW_SECONDS = 10;

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
const AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac'
]);

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/aac': '.aac'
};

function pmMediaDir(dataDir) {
  const dir = path.join(dataDir, PM_MEDIA_DIR_NAME);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o770 });
  try { fs.chmodSync(dir, 0o770); } catch { /* ignore */ }
  return dir;
}

function detectVideoMime(buf) {
  if (!buf || buf.length < 12) return null;
  // ISO BMFF / MP4 family: size + 'ftyp'
  if (buf.slice(4, 8).toString('ascii') === 'ftyp') {
    return 'video/mp4';
  }
  // WebM / Matroska EBML header
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return 'video/webm';
  }
  return null;
}

function detectAudioMime(buf, claimedMime = '') {
  if (!buf || buf.length < 12) return null;
  const claimed = String(claimedMime || '').toLowerCase();

  // Ogg container (Opus / Vorbis)
  if (buf.slice(0, 4).toString('ascii') === 'OggS') {
    return 'audio/ogg';
  }
  // WAV
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE') {
    return 'audio/wav';
  }
  // MP3 with ID3 tag
  if (buf.slice(0, 3).toString('ascii') === 'ID3') {
    return 'audio/mpeg';
  }
  // MP3 frame sync
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    return 'audio/mpeg';
  }
  // WebM / Matroska — audio if client claimed audio (MediaRecorder voice notes)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    if (claimed.startsWith('audio/')) return claimed === 'audio/webm' ? 'audio/webm' : 'audio/webm';
    return null; // leave to video detector when not claimed as audio
  }
  // ISO BMFF audio (M4A): ftyp + brands often M4A / mp42 / isom
  if (buf.slice(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.slice(8, 12).toString('ascii');
    if (
      claimed.startsWith('audio/')
      || /^(M4A |M4B |mp41|mp42|isom|iso2)/i.test(brand)
    ) {
      if (claimed.startsWith('audio/') || /M4A|M4B/i.test(brand)) {
        return 'audio/mp4';
      }
    }
  }
  return null;
}

function kindForMime(mime) {
  if (IMAGE_MIMES.has(mime)) return 'image';
  if (VIDEO_MIMES.has(mime)) return 'video';
  if (AUDIO_MIMES.has(mime)) return 'audio';
  return null;
}

function maxBytesForKind(kind) {
  if (kind === 'image') return PM_IMAGE_MAX_BYTES;
  if (kind === 'video') return PM_VIDEO_MAX_BYTES;
  if (kind === 'audio') return PM_AUDIO_MAX_BYTES;
  return PM_IMAGE_MAX_BYTES;
}

function randomToken() {
  return crypto.randomBytes(16).toString('hex');
}

/**
 * Validate raw bytes and write a sanitized media file.
 * Images are re-encoded via sharp (strips EXIF, defeats polyglots).
 * Videos/audio are magic-byte checked only (no re-encode without ffmpeg).
 *
 * @returns {{ filename, mime, kind, size }}
 */
async function processAndStorePmMedia(tempPath, dataDir, { claimedMime = '', forceKind = null } = {}) {
  if (!tempPath || !fs.existsSync(tempPath)) {
    throw new Error('No media file uploaded.');
  }

  const stat = fs.statSync(tempPath);
  if (!stat.isFile() || stat.size < 12) {
    throw new Error('Media file is empty or too small.');
  }

  const head = Buffer.alloc(Math.min(64, stat.size));
  const fd = fs.openSync(tempPath, 'r');
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }

  if (looksLikeHeic(head)) {
    throw new Error('HEIC/HEIF is not supported. Export as JPG, PNG or WebP.');
  }

  const claimed = String(claimedMime || '').toLowerCase();
  const imageMime = detectImageMime(head);
  const audioMime = imageMime ? null : detectAudioMime(head, claimed);
  // Prefer audio when forceKind is audio or client claimed audio/* and we detected webm/ogg/etc.
  let videoMime = null;
  if (!imageMime && !audioMime) {
    videoMime = detectVideoMime(head);
  } else if (!imageMime && audioMime && forceKind === 'video') {
    videoMime = detectVideoMime(head);
  } else if (!imageMime && !audioMime) {
    videoMime = detectVideoMime(head);
  }

  // WebM ambiguity: claimed audio/webm → audio; otherwise video/webm if EBML
  let detected = imageMime || audioMime || videoMime;
  if (!detected && detectVideoMime(head) === 'video/webm' && claimed.startsWith('audio/')) {
    detected = 'audio/webm';
  }
  if (!detected && detectVideoMime(head) === 'video/webm' && forceKind === 'audio') {
    detected = 'audio/webm';
  }

  if (!detected) {
    throw new Error('Unsupported media type. Use JPG, PNG, WebP, GIF, MP4, WebM, or audio (WebM/OGG/MP3/M4A).');
  }

  // Ignore client Content-Type when it conflicts with magic bytes.
  if (claimed && claimed !== 'application/octet-stream' && claimed !== detected) {
    const aliases = {
      'image/jpg': 'image/jpeg',
      'video/quicktime': null,
      'audio/mp3': 'audio/mpeg'
    };
    const normalized = aliases[claimed] || claimed;
    if (normalized && normalized !== detected) {
      // Soft: allow audio/webm vs video/webm kind swap when container matches
      const claimedKind = kindForMime(normalized) || (normalized.startsWith('audio/') ? 'audio' : null);
      const detectedKind = kindForMime(detected);
      if (claimedKind && detectedKind && claimedKind !== detectedKind) {
        // audio/webm claimed + video/webm detected → treat as audio
        if (claimedKind === 'audio' && detected === 'video/webm') {
          detected = 'audio/webm';
        } else if (claimedKind === 'audio' && detected === 'video/mp4' && forceKind === 'audio') {
          detected = 'audio/mp4';
        } else if (!(claimedKind === 'audio' && (detected === 'video/webm' || detected === 'video/mp4'))) {
          throw new Error('File content does not match the declared type.');
        }
      }
    }
  }

  let kind = kindForMime(detected);
  if (forceKind === 'audio' && (detected === 'video/webm' || detected === 'audio/webm')) {
    detected = 'audio/webm';
    kind = 'audio';
  }
  if (!kind) throw new Error('Unsupported media type.');

  const maxBytes = maxBytesForKind(kind);
  if (stat.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    if (kind === 'image') throw new Error(`Image must be ${mb} MB or smaller.`);
    if (kind === 'video') throw new Error(`Video must be ${mb} MB or smaller.`);
    throw new Error(`Audio must be ${mb} MB or smaller.`);
  }

  const dir = pmMediaDir(dataDir);
  const token = randomToken();

  if (kind === 'image') {
    // Re-encode to neutralize polyglot payloads and strip metadata.
    let pipeline = sharp(tempPath, { animated: detected === 'image/gif', limitInputPixels: PM_IMAGE_MAX_EDGE * PM_IMAGE_MAX_EDGE * 4 })
      .rotate()
      .resize({
        width: PM_IMAGE_MAX_EDGE,
        height: PM_IMAGE_MAX_EDGE,
        fit: 'inside',
        withoutEnlargement: true
      });

    let outMime = 'image/webp';
    let ext = '.webp';
    let outBuf;
    if (detected === 'image/gif') {
      outMime = 'image/gif';
      ext = '.gif';
      outBuf = await pipeline.gif().toBuffer();
    } else {
      outBuf = await pipeline.webp({ quality: 82, effort: 4 }).toBuffer();
    }

    if (outBuf.length > PM_IMAGE_MAX_BYTES) {
      throw new Error('Processed image is still too large.');
    }

    const filename = `${token}${ext}`;
    const finalPath = path.join(dir, filename);
    fs.writeFileSync(finalPath, outBuf, { mode: 0o660 });
    try { fs.chmodSync(finalPath, 0o660); } catch { /* ignore */ }
    try { fs.unlinkSync(tempPath); } catch { /* ignore */ }

    return {
      filename,
      mime: outMime,
      kind: 'image',
      size: outBuf.length
    };
  }

  // Video / audio: store as-is after magic validation (filename is random; no user path).
  const ext = EXT_BY_MIME[detected] || (kind === 'audio' ? '.webm' : '.bin');
  const filename = `${token}${ext}`;
  const finalPath = path.join(dir, filename);
  fs.renameSync(tempPath, finalPath);
  try { fs.chmodSync(finalPath, 0o660); } catch { /* ignore */ }

  return {
    filename,
    mime: detected,
    kind,
    size: fs.statSync(finalPath).size
  };
}

function resolvePmMediaPath(dataDir, filename) {
  if (!filename || typeof filename !== 'string') return null;
  // Only bare random filenames: hex + known extension
  if (!/^[a-f0-9]{32}\.(jpg|jpeg|png|webp|gif|mp4|webm|ogg|mp3|m4a|wav|aac)$/i.test(filename)) return null;
  const dir = pmMediaDir(dataDir);
  const full = path.join(dir, filename);
  if (!full.startsWith(dir + path.sep) && full !== dir) return null;
  if (!fs.existsSync(full)) return null;
  return full;
}

function deletePmMediaFile(dataDir, filename) {
  const full = resolvePmMediaPath(dataDir, filename);
  if (!full) return false;
  try {
    fs.unlinkSync(full);
    return true;
  } catch {
    return false;
  }
}

function parseSqliteUtcMs(value) {
  if (!value) return null;
  const raw = String(value).trim();
  // SQLite datetime('now') → "YYYY-MM-DD HH:MM:SS" (UTC)
  const iso = /Z$|[+-]\d{2}:\d{2}$/.test(raw) ? raw : raw.replace(' ', 'T') + 'Z';
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function ephemeralMediaState(viewedAtSqlite, nowMs = Date.now()) {
  const viewedMs = parseSqliteUtcMs(viewedAtSqlite);
  if (viewedMs == null) {
    return { viewed: false, expired: false, remainingSeconds: PM_EPHEMERAL_VIEW_SECONDS, viewedAt: null };
  }
  const elapsedSec = Math.floor((nowMs - viewedMs) / 1000);
  const remaining = Math.max(0, PM_EPHEMERAL_VIEW_SECONDS - elapsedSec);
  return {
    viewed: true,
    expired: remaining <= 0,
    remainingSeconds: remaining,
    viewedAt: new Date(viewedMs).toISOString()
  };
}

module.exports = {
  PM_MEDIA_DIR_NAME,
  PM_IMAGE_MAX_BYTES,
  PM_VIDEO_MAX_BYTES,
  PM_AUDIO_MAX_BYTES,
  PM_EPHEMERAL_VIEW_SECONDS,
  IMAGE_MIMES,
  VIDEO_MIMES,
  AUDIO_MIMES,
  pmMediaDir,
  detectVideoMime,
  detectAudioMime,
  kindForMime,
  processAndStorePmMedia,
  resolvePmMediaPath,
  deletePmMediaFile,
  ephemeralMediaState,
  parseSqliteUtcMs
};

const fs = require('fs');

const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

function looksLikeHeic(buf) {
  if (buf.length < 12) return false;
  if (buf.slice(4, 8).toString('ascii') !== 'ftyp') return false;
  const brand = buf.slice(8, 12).toString('ascii');
  return ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand);
}

function detectImageMime(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  if (buf.length >= 12
    && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
    && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) {
    return 'image/webp';
  }
  return null;
}

function validateAvatarFile(filePath) {
  const buf = fs.readFileSync(filePath);
  if (looksLikeHeic(buf)) {
    throw new Error('HEIC/HEIF images are not supported. Export as JPG or PNG first.');
  }
  const detected = detectImageMime(buf);
  if (!detected || !ALLOWED_AVATAR_MIMES.has(detected)) {
    throw new Error('Unsupported image type. Use JPG, PNG, WebP or GIF.');
  }
  return detected;
}

module.exports = {
  validateAvatarFile,
  detectImageMime,
  looksLikeHeic,
  extForAvatarMime: (mime) => EXT_BY_MIME[mime] || '.img'
};
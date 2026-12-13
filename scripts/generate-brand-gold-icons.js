#!/usr/bin/env node
/**
 * 2026-10-05 — Brand mark (3 barres façon Warcraft Logs ; barre haute orange légendaire WoW #FF8000 depuis 20261005leg, ex-or #F5C518) = thème PWA « classic ».
 * Génère, en rendu net (shape-rendering crispEdges, rendu direct à la taille cible) :
 *   icons/themes/classic/{icon.svg, pwa-192.png, pwa-512.png, apple-touch-icon.png,
 *     pwa-192-maskable.png, pwa-512-maskable.png, favicon-16.png, favicon-32.png, favicon-48.png, favicon.ico}
 *   + copies racine (icons/*, /icon.*, /favicon.*, /apple-touch-icon*.png) et icônes de notification.
 * Run: node scripts/generate-brand-gold-icons.js   (puis sync vers /var/www/guez.io)
 * Ne pas régénérer classic via generate-pwa-icon-themes.js (il le saute désormais).
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { GOLD_MARK_SVG } = require('../lib/pwa-icon-themes');

const ROOT = path.join(__dirname, '..');
const CLASSIC = path.join(ROOT, 'icons', 'themes', 'classic');
const ICONS = path.join(ROOT, 'icons');
const BG = '#0A0A0A';
const BARS = `
  <rect x="4" y="6" width="24" height="5" fill="#FF8000"/>
  <rect x="4" y="13.5" width="17" height="5" fill="#F0F0F0"/>
  <rect x="4" y="21" width="11" height="5" fill="#6B6B6B"/>`;

// 2026-10-05 m65 : glyphe à 65 % depuis le centre (bbox 15.6×13 u, demi-diagonale ≈ 31.7 % < 40 % zone sûre maskable).
const GLYPH_SCALE = 0.65;
function svgAt(size, { maskable = false, badge = false } = {}) {
  // badge (notification monochrome, barre d'état Android) : glyphe plein format pour rester lisible.
  // maskable : même glyphe que l'icône normale, déjà entièrement dans le cercle sûr de 80 %.
  void maskable;
  const inner = badge
    ? BARS.replace(/fill="#[0-9A-F]{6}"/g, 'fill="#FFFFFF"')
    : `<g transform="translate(16 16) scale(${GLYPH_SCALE}) translate(-16 -16)">${BARS}</g>`;
  const bg = badge ? '' : `<rect width="32" height="32" fill="${BG}"/>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" shape-rendering="crispEdges">${bg}${inner}</svg>`);
}

async function png(size, out, opts = {}) {
  let img = sharp(svgAt(size, opts));
  if (!opts.badge) img = img.flatten({ background: BG }).removeAlpha();
  await img.png({ compressionLevel: 9, palette: false }).toFile(out);
  return out;
}

function ico(pngPaths, out) {
  const bufs = pngPaths.map((p) => fs.readFileSync(p));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(bufs.length, 4);
  const dir = Buffer.alloc(16 * bufs.length);
  let offset = 6 + dir.length;
  bufs.forEach((b, i) => {
    const w = b.readUInt32BE(16); const h = b.readUInt32BE(20);
    const o = i * 16;
    dir.writeUInt8(w >= 256 ? 0 : w, o); dir.writeUInt8(h >= 256 ? 0 : h, o + 1);
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(b.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += b.length;
  });
  fs.writeFileSync(out, Buffer.concat([header, dir, ...bufs]));
}

async function main() {
  fs.mkdirSync(CLASSIC, { recursive: true });
  fs.writeFileSync(path.join(CLASSIC, 'icon.svg'), GOLD_MARK_SVG);
  const c = (n) => path.join(CLASSIC, n);
  await png(192, c('pwa-192.png'));
  await png(512, c('pwa-512.png'));
  await png(180, c('apple-touch-icon.png'));
  await png(192, c('pwa-192-maskable.png'), { maskable: true });
  await png(512, c('pwa-512-maskable.png'), { maskable: true });
  const fav = [16, 32, 48];
  for (const s of fav) await png(s, c(`favicon-${s}.png`));
  ico(fav.map((s) => c(`favicon-${s}.png`)), c('favicon.ico'));

  // Root copies (legacy paths, OG image /icon.png, iOS probes)
  const cp = (src, dst) => fs.copyFileSync(src, path.join(ROOT, dst));
  cp(c('icon.svg'), 'icon.svg');
  cp(c('icon.svg'), 'favicon.svg');
  cp(c('icon.svg'), 'icons/favicon.svg');
  cp(c('pwa-512.png'), 'icon.png');
  cp(c('pwa-192.png'), 'icons/pwa-192.png');
  cp(c('pwa-512.png'), 'icons/pwa-512.png');
  cp(c('apple-touch-icon.png'), 'icons/apple-touch-icon.png');
  cp(c('favicon.ico'), 'favicon.ico');
  for (const n of ['apple-touch-icon.png', 'apple-touch-icon-precomposed.png', 'apple-touch-icon-180x180.png', 'apple-touch-icon-180x180-precomposed.png']) {
    cp(c('apple-touch-icon.png'), n);
  }
  for (const s of [152, 167]) {
    await png(s, path.join(ROOT, `apple-touch-icon-${s}x${s}.png`));
    cp(path.join(ROOT, `apple-touch-icon-${s}x${s}.png`), `apple-touch-icon-${s}x${s}-precomposed.png`);
  }

  // Notifications (sw.js): monochrome badge + app icon with the red "1" corner badge
  await png(72, path.join(ICONS, 'notification-badge.png'), { badge: true });
  const overlay = path.join(ICONS, 'pwa-badge-overlay-1.png');
  for (const [size, os, pos] of [[192, 77, 105], [512, 205, 280]]) {
    const ov = await sharp(overlay).resize(os, os).png().toBuffer();
    await sharp(c(`pwa-${size}.png`))
      .composite([{ input: ov, left: pos, top: pos }])
      .flatten({ background: BG }).removeAlpha()
      .png({ compressionLevel: 9 })
      .toFile(path.join(ICONS, `pwa-${size}-badge1.png`));
  }
  console.log('gold brand icons written');
}

main().catch((e) => { console.error(e); process.exit(1); });

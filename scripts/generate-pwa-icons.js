#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ICON_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="#000"/>
  <text x="50%" y="50%" font-family="system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif" font-size="20" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#fff">G</text>
</svg>`;

const OUT_DIR = path.join(__dirname, '../icons');
const SIZES = [180, 192, 512];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'favicon.svg'), ICON_SVG);

  for (const size of SIZES) {
    const out = path.join(OUT_DIR, size === 180 ? 'apple-touch-icon.png' : `pwa-${size}.png`);
    await sharp(Buffer.from(ICON_SVG))
      .resize(size, size)
      .png()
      .toFile(out);
    console.log('wrote', out);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
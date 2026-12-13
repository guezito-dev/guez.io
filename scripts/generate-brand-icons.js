#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const OUT_DIR = path.join(__dirname, '../icons');
const SIZES = [72, 192, 512];

function setPixel(png, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const idx = (png.width * y + x) << 2;
  png.data[idx] = r;
  png.data[idx + 1] = g;
  png.data[idx + 2] = b;
  png.data[idx + 3] = a;
}

function fillRect(png, x0, y0, x1, y1, color) {
  for (let y = Math.floor(y0); y <= Math.floor(y1); y += 1) {
    for (let x = Math.floor(x0); x <= Math.floor(x1); x += 1) {
      setPixel(png, x, y, ...color);
    }
  }
}

function drawG(png) {
  const size = png.width;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      setPixel(png, x, y, 0, 0, 0, 255);
    }
  }

  const cx = size * 0.5;
  const cy = size * 0.52;
  const outer = size * 0.34;
  const inner = size * 0.22;
  const barH = size * 0.11;
  const barW = size * 0.2;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const inOuter = dist <= outer && dist >= inner;
      const inLowerRight = x >= cx - barH * 0.2 && x <= cx + barW && y >= cy - barH * 0.5 && y <= cy + barH * 0.5;
      const inOpening = angle > -0.55 && angle < 0.95 && dist < outer;
      if ((inOuter && !inOpening) || inLowerRight) {
        setPixel(png, x, y, 255, 255, 255, 255);
      }
    }
  }
}

function writeIcon(size, filename) {
  const png = new PNG({ width: size, height: size });
  drawG(png);
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, PNG.sync.write(png));
  console.log(`wrote ${outPath}`);
}

for (const size of SIZES) {
  const name = size === 192 ? 'pwa-192.png' : size === 512 ? 'pwa-512.png' : 'notification-badge.png';
  writeIcon(size, name);
}
writeIcon(180, 'apple-touch-icon.png');
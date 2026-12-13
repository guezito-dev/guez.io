/* 2026-10-09 (no-ip): NO LONGER USED. The first-visit popup no longer filters by hashed IP: only the browser's localStorage
 * guez-welcome-seen counts. server/index.js no longer loads this module; data/welcome-seen.json is kept
 * as is (no deletion without explicit agreement). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function welcomeSeenPath(dataDir) {
  return path.join(dataDir, 'welcome-seen.json');
}

function hashIp(ip) {
  return crypto.createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 20);
}

function loadSeen(dataDir) {
  const file = welcomeSeenPath(dataDir);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : { ips: {} };
  } catch {
    return { ips: {} };
  }
}

function saveSeen(dataDir, data) {
  const file = welcomeSeenPath(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

function hasSeenWelcome(dataDir, ip) {
  const data = loadSeen(dataDir);
  return Boolean(data.ips?.[hashIp(ip)]);
}

function markWelcomeSeen(dataDir, ip) {
  const data = loadSeen(dataDir);
  if (!data.ips) data.ips = {};
  data.ips[hashIp(ip)] = new Date().toISOString();
  saveSeen(dataDir, data);
}

module.exports = {
  hasSeenWelcome,
  markWelcomeSeen
};
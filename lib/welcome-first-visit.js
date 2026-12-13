/* 2026-10-09 (no-ip) : PLUS UTILISÉ. Le popup de première visite ne filtre plus par IP hachée : seul le localStorage
 * guez-welcome-seen du navigateur compte. server/index.js ne charge plus ce module ; data/welcome-seen.json est conservé
 * tel quel (aucune suppression sans accord explicite). */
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
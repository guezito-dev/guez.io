const fs = require('fs');
const path = require('path');

const LOG_PATH = process.env.SECURITY_AUDIT_LOG
  || path.join(process.env.GUEZ_DATA_DIR || path.join(__dirname, '../data'), 'security-audit.log');

function clientIp(req) {
  return req.ip || req.connection?.remoteAddress || null;
}

function writeEntry(entry) {
  const line = `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`;
  try {
    fs.appendFileSync(LOG_PATH, line, { encoding: 'utf8', mode: 0o660 });
    try { fs.chmodSync(LOG_PATH, 0o660); } catch { /* ignore */ }
  } catch (e) {
    console.error('[security-audit] write failed:', e.message);
  }
}

function auditAuth(event, req, extra = {}) {
  writeEntry({
    event,
    ip: clientIp(req),
    userAgent: req.get('user-agent') || null,
    ...extra
  });
}

module.exports = { auditAuth };
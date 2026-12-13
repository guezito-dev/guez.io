/**
 * 2026-11-01 discord-stats : compteurs Discord (commandes slash du bot + envois webhook news / Mamytwink).
 * Stockage append-only JSONL dans data/discord-stats/ : AAAA-MM.jsonl (mois UTC de l'événement), plus les
 * fichiers backfill-*.jsonl installés par lot (reconstruction depuis les logs). Dossier 700, fichiers 600.
 * Deux processus écrivent (guez-auth + cron update-wow-news / update-mamytwink-news) : chaque écriture est UN
 * appendFileSync d'UNE ligne < 4 Ko (O_APPEND, pas d'entrelacement). Jamais d'URL, de jeton ni d'id utilisateur.
 * Aucune fonction n'est censée lever d'exception vers l'appelant (envoi Discord jamais bloqué).
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DIR = process.env.GUEZ_DISCORD_STATS_DIR || path.join(__dirname, '../data/discord-stats');
const MAX_LINE_BYTES = 4000;
const MAX_READ_BYTES = 32 * 1024 * 1024; // au-delà : seule la fin du fichier est lue
const SEEN_MAX = 5000;
const MONTH_FILE_RE = /^\d{4}-\d{2}\.jsonl$/;
const BACKFILL_FILE_RE = /^backfill-[a-z0-9-]{1,40}\.jsonl$/;
const CHANNELS = new Set(['news', 'mamytwink']);
const VIAS = new Set(['immediate', 'deferred']);

const seen = new Set();
const seenOrder = [];
let seenLoadedFor = '';

// Pas de ':' (v2) : aucun champ stocké ne peut contenir « https: » (check jq de verify.sh).
function token(v, max = 64) {
  const s = String(v == null ? '' : v).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, max);
  return s || null;
}

/** id d'article : gardé s'il est un jeton court sûr (ids news numériques), sinon sha1 tronqué à 16 hex
 *  (ids Mamytwink = URL complète : jamais stockée). */
function articleKey(v) {
  if (v == null || v === '') return null;
  const s = String(v);
  if (/^[A-Za-z0-9_-]{1,40}$/.test(s)) return s;
  return crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
}

function monthKey(ms) {
  return new Date(ms).toISOString().slice(0, 7);
}

function append(evt) {
  try {
    const line = `${JSON.stringify(evt)}\n`;
    if (Buffer.byteLength(line) > MAX_LINE_BYTES) return false;
    fs.mkdirSync(DIR, { recursive: true, mode: 0o770 });
    fs.appendFileSync(path.join(DIR, `${monthKey(Date.parse(evt.t))}.jsonl`), line, { mode: 0o660 });
    return true;
  } catch (err) {
    console.warn('[discord-stats] append:', err.code || err.message);
    return false;
  }
}

function remember(id) {
  seen.add(id);
  seenOrder.push(id);
  while (seenOrder.length > SEEN_MAX) seen.delete(seenOrder.shift());
}

/** Après un restart : recharge les ids de commande du mois courant (anti-doublon Discord retry). */
function loadSeen(month) {
  if (seenLoadedFor === month) return;
  seenLoadedFor = month;
  for (const evt of readFileEvents(path.join(DIR, `${month}.jsonl`))) {
    if (evt.kind === 'cmd' && evt.id) remember(evt.id);
  }
}

/**
 * Commande slash reçue (APPLICATION_COMMAND). guildId null = MP.
 * @returns {boolean} true si une ligne a été écrite
 */
function recordCommand({ interactionId, cmd, guildId = null, ok = false, via = 'immediate' } = {}) {
  try {
    const id = token(interactionId, 32);
    if (!id) return false;
    const t = new Date().toISOString();
    loadSeen(monthKey(Date.parse(t)));
    if (seen.has(id)) return false;
    remember(id);
    const name = /^[a-z0-9_-]{1,32}$/.test(String(cmd || '')) ? String(cmd) : 'autre';
    return append({
      v: 1,
      kind: 'cmd',
      t,
      id,
      cmd: name,
      guild: token(guildId, 32),
      ok: ok === true,
      via: VIAS.has(via) ? via : 'immediate'
    });
  } catch (err) {
    console.warn('[discord-stats] recordCommand:', err.message);
    return false;
  }
}

/** Résultat d'un POST webhook (un par webhook). channel : news | mamytwink. */
function recordWebhook({ channel, hookId, articleId, ok = false, status = 0, test = false } = {}) {
  try {
    if (!CHANNELS.has(channel)) return false;
    const hook = token(hookId, 40);
    if (!hook) return false;
    const evt = {
      v: 1,
      kind: 'webhook',
      t: new Date().toISOString(),
      channel,
      hookId: hook,
      articleId: articleKey(articleId),
      ok: ok === true,
      status: Number.isInteger(status) ? status : 0
    };
    if (test) evt.test = true;
    return append(evt);
  } catch (err) {
    console.warn('[discord-stats] recordWebhook:', err.message);
    return false;
  }
}

function readFileEvents(file, info = null) {
  const out = [];
  let fd = null;
  try {
    const size = fs.statSync(file).size;
    const len = Math.min(size, MAX_READ_BYTES);
    const buf = Buffer.alloc(len);
    fd = fs.openSync(file, 'r');
    fs.readSync(fd, buf, 0, len, size - len);
    let text = buf.toString('utf8');
    if (size > len) {
      text = text.slice(text.indexOf('\n') + 1); // première ligne tronquée
      if (info) info.skippedBytes += size - len;
    }
    for (const line of text.split('\n')) {
      if (!line || line.length > MAX_LINE_BYTES) continue;
      try {
        const evt = JSON.parse(line);
        if (evt && typeof evt === 'object' && typeof evt.t === 'string' && Number.isFinite(Date.parse(evt.t))) out.push(evt);
      } catch {
        /* ligne corrompue ignorée */
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[discord-stats] read:', err.code || err.message);
  } finally {
    if (fd != null) try { fs.closeSync(fd); } catch { /* */ }
  }
  return out;
}

function listFiles(fromMs) {
  let names = [];
  try {
    names = fs.readdirSync(DIR);
  } catch {
    return [];
  }
  const fromMonth = Number.isFinite(fromMs) ? monthKey(fromMs) : '';
  return names.filter((n) => BACKFILL_FILE_RE.test(n) || (MONTH_FILE_RE.test(n) && n.slice(0, 7) >= fromMonth)).sort();
}

function bump(map, key, init) {
  if (!map.has(key)) map.set(key, init());
  return map.get(key);
}

/**
 * @param {{ from?: number, to?: number }} [range] bornes en ms (incluses), absentes = tout
 * @returns {{ commands: Array, webhooks: Array, totals: object, firstAt: string|null, skippedBytes: number }}
 *   skippedBytes > 0 : au moins un fichier dépasse 32 Mo, son début n'a pas été lu (compteurs partiels).
 */
function summarize({ from = null, to = null } = {}) {
  const empty = { commands: [], webhooks: [], totals: { commands: 0, news: 0, mamytwink: 0, failed: 0 }, firstAt: null, skippedBytes: 0 };
  try {
    const fromMs = Number.isFinite(from) ? from : -Infinity;
    const toMs = Number.isFinite(to) ? to : Infinity;
    const cmdIds = new Set();
    const hookKeys = new Set(); // dédup webhook (hors envois forcés) : backfill ∩ live, backfill régénéré
    const info = { skippedBytes: 0 };
    const cmds = new Map();
    const hooks = new Map();
    const totals = { ...empty.totals };
    let firstAt = null;
    for (const name of listFiles(from)) {
      for (const evt of readFileEvents(path.join(DIR, name), info)) {
        const ms = Date.parse(evt.t);
        if (ms < fromMs || ms > toMs) continue;
        if (evt.kind === 'cmd') {
          const id = token(evt.id, 32);
          if (!id || cmdIds.has(id)) continue;
          cmdIds.add(id);
          const guild = token(evt.guild, 32);
          const cmd = token(evt.cmd, 32) || 'autre';
          const row = bump(cmds, `${guild || ''}|${cmd}`, () => ({ guildId: guild, cmd, count: 0, failed: 0, lastAt: null }));
          row.count += 1;
          if (evt.ok !== true) row.failed += 1;
          if (!row.lastAt || evt.t > row.lastAt) row.lastAt = evt.t;
          totals.commands += 1;
          if (!firstAt || evt.t < firstAt) firstAt = evt.t;
        } else if (evt.kind === 'webhook' && CHANNELS.has(evt.channel)) {
          const hookId = token(evt.hookId, 40);
          if (!hookId) continue;
          const art = evt.articleId == null ? null : String(evt.articleId);
          if (evt.test !== true && art) {
            const key = `${evt.channel}|${hookId}|${art}|${evt.ok === true}`;
            if (hookKeys.has(key)) continue;
            hookKeys.add(key);
          }
          const row = bump(hooks, hookId, () => ({ hookId, news: 0, mamytwink: 0, failed: 0, lastAt: null }));
          if (evt.ok === true) {
            row[evt.channel] += 1;
            totals[evt.channel] += 1;
            if (!row.lastAt || evt.t > row.lastAt) row.lastAt = evt.t;
          } else {
            row.failed += 1;
            totals.failed += 1;
          }
        }
      }
    }
    const commands = [...cmds.values()].sort((a, b) => b.count - a.count || String(b.lastAt).localeCompare(String(a.lastAt)));
    const webhooks = [...hooks.values()].sort((a, b) => (b.news + b.mamytwink) - (a.news + a.mamytwink));
    return { commands, webhooks, totals, firstAt, skippedBytes: info.skippedBytes };
  } catch (err) {
    console.warn('[discord-stats] summarize:', err.message);
    return empty;
  }
}

module.exports = { recordCommand, recordWebhook, summarize, DISCORD_STATS_DIR: DIR };

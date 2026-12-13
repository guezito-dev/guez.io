'use strict';
/**
 * 2026-10-31 bt-guez-queue : file d'attente manuelle Blue TEAM pour Guez-Vol'jin.
 *
 * Les runs timed contenant Guez (voljin) ne partent JAMAIS automatiquement sur le
 * webhook Blue TEAM (dest 'legacy'). Le cron les dépose ici ; l'admin choisit
 * « Envoyer » ou « Ignorer » depuis /admin/discord.
 *
 * Store : data/discord-bluteam-guez-pending.json (0600, tmp+rename, lock 'wx').
 * États : pending | sending | sent | sent_unknown | ignored | expired. Rien n'est supprimé :
 * les pending de plus de 7 jours passent en expired (gardés dans le fichier).
 * Fichier illisible : on ne l'écrase jamais (ok:false), l'admin affiche l'erreur.
 *
 * 2026-10-31 bt-guez-queue-fix : sent_unknown = POST peut-être parti mais état non
 * enregistré (ou 'sending' > 2 min) : JAMAIS renvoyé sans force explicite de l'admin.
 * Verrou à jeton (on ne supprime que le sien, vol du verrou périmé par rename+inode),
 * écriture fsync + rename (tmp nettoyé en cas d'échec), dernier échec cron (champ cron).
 *
 * Ce module ne fait que le stockage / la machine d'états. Sélection des runs et
 * envoi Discord : lib/discord-watchlist-notify.js (pas de require circulaire).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FILE_NAME = 'discord-bluteam-guez-pending.json';
const LOCK_NAME = 'discord-bluteam-guez-pending.lock';
/** playerFilterKey('Guez', 'voljin') */
const GUEZ_PLAYER_KEY = 'guez-voljin';
const EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;
/** Un 'sending' plus vieux que ça = process mort en plein envoi (post Discord timeout 12 s). */
const SENDING_STALE_MS = 2 * 60 * 1000;
const LOCK_WAIT_MS = 8000;
const LOCK_POLL_MS = 40;
const STATES = Object.freeze(['pending', 'sending', 'sent', 'sent_unknown', 'ignored', 'expired']);

function queuePath(dataDir) {
  return path.join(dataDir, FILE_NAME);
}

function lockPath(dataDir) {
  return path.join(dataDir, LOCK_NAME);
}

function emptyQueue() {
  return { version: 1, updatedAt: null, player: GUEZ_PLAYER_KEY, runs: {} };
}

function playerKey(name, realmOrSlug) {
  const realm = String(realmOrSlug || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  return `${String(name || '').toLowerCase().trim()}-${realm}`;
}

/** Players of a recent-keys item or grouped run (watchlistPlayers > players > player). */
function itemPlayers(item) {
  const out = [];
  for (const list of [item?.watchlistPlayers, item?.players]) {
    if (Array.isArray(list)) out.push(...list);
  }
  if (item?.player?.name) out.push(item.player);
  return out;
}

function itemHasGuez(item) {
  return itemPlayers(item).some((p) => p?.name && playerKey(p.name, p.realmSlug || p.realm) === GUEZ_PLAYER_KEY);
}

function runIdOf(item) {
  const id = item?.run?.keystone_run_id;
  return id == null ? '' : String(id).trim();
}

function isValidRunId(id) {
  return /^\d{1,12}$/.test(String(id || ''));
}

/**
 * @returns {{ ok: true, queue: object, missing: boolean } | { ok: false, error: string }}
 */
function readQueue(dataDir) {
  const file = queuePath(dataDir);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return { ok: true, queue: emptyQueue(), missing: true };
    return { ok: false, error: `${FILE_NAME} illisible (${err?.code || err?.message})` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: `${FILE_NAME} corrompu (JSON invalide)` };
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.runs || typeof parsed.runs !== 'object' || Array.isArray(parsed.runs)) {
    return { ok: false, error: `${FILE_NAME} corrompu (champ runs manquant)` };
  }
  return {
    ok: true,
    missing: false,
    queue: {
      version: 1,
      updatedAt: parsed.updatedAt || null,
      player: GUEZ_PLAYER_KEY,
      runs: parsed.runs,
      cron: parsed.cron && typeof parsed.cron === 'object' && !Array.isArray(parsed.cron) ? parsed.cron : null
    }
  };
}

/** Message d'erreur sans chemin absolu (affichable dans l'admin). */
function stripPaths(msg) {
  return String(msg || '').replace(/(?:\/[\w.@+-]+){2,}\/?/g, '[chemin]').slice(0, 300);
}

function fsyncDirBestEffort(dir) {
  let dfd;
  try {
    dfd = fs.openSync(dir, 'r');
    fs.fsyncSync(dfd);
  } catch { /* best effort (fs sans fsync de dossier) */ } finally {
    if (dfd !== undefined) try { fs.closeSync(dfd); } catch { /* ignore */ }
  }
}

function writeQueueUnlocked(dataDir, queue) {
  const file = queuePath(dataDir);
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    player: GUEZ_PLAYER_KEY,
    runs: queue.runs || {}
  };
  if (queue.cron) payload.cron = queue.cron;
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o660);
    fs.writeFileSync(fd, JSON.stringify(payload, null, 2));
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmp, file);
  } catch (err) {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* ignore */ }
    try { fs.unlinkSync(tmp); } catch { /* absent */ }
    throw err;
  }
  fsyncDirBestEffort(dataDir);
  return payload;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function newLockToken() {
  return `${process.pid}.${Date.now()}.${crypto.randomBytes(8).toString('hex')}`;
}

/** Crée le verrou avec notre jeton. false si déjà pris. */
function tryCreateLock(lockFile, token) {
  let fd;
  try {
    fd = fs.openSync(lockFile, 'wx', 0o660);
  } catch (err) {
    if (err?.code === 'EEXIST') return false;
    throw err;
  }
  try {
    fs.writeFileSync(fd, token);
    fs.fsyncSync(fd);
  } catch (err) {
    try { fs.closeSync(fd); } catch { /* ignore */ }
    try { fs.unlinkSync(lockFile); } catch { /* ignore */ }   // créé par nous à l'instant
    throw err;
  }
  fs.closeSync(fd);
  return true;
}

/**
 * Verrou périmé (> LOCK_WAIT_MS) : on le met de côté par rename (atomique : un seul
 * voleur gagne), puis on vérifie que c'est bien le même inode que celui jugé périmé.
 * Sinon (un verrou frais a été posé entre stat et rename) on le remet par link
 * (échoue si un 3e process a déjà repris le verrou : course résiduelle documentée).
 */
function stealIfStale(lockFile, nowMs = Date.now()) {
  let st;
  try { st = fs.statSync(lockFile); } catch { return false; }
  if (nowMs - st.mtimeMs <= LOCK_WAIT_MS) return false;
  const aside = `${lockFile}.stale.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  try { fs.renameSync(lockFile, aside); } catch { return false; }   // un autre voleur a gagné
  let st2 = null;
  try { st2 = fs.statSync(aside); } catch { /* ignore */ }
  if (!st2 || (st2.ino === st.ino && st2.dev === st.dev)) {
    try { fs.unlinkSync(aside); } catch { /* ignore */ }
    console.warn('[bt-guez-queue] verrou périmé retiré');
    return true;
  }
  try { fs.linkSync(aside, lockFile); } catch { /* un autre verrou existe déjà */ }
  try { fs.unlinkSync(aside); } catch { /* ignore */ }
  return false;
}

/** Ne supprime le verrou que s'il porte encore notre jeton. */
function releaseLock(lockFile, token) {
  let cur;
  try { cur = fs.readFileSync(lockFile, 'utf8'); } catch { return; }
  if (cur === token) {
    try { fs.unlinkSync(lockFile); } catch { /* ignore */ }
  } else {
    console.warn('[bt-guez-queue] verrou repris par un autre process : non supprimé');
  }
}

async function withQueueLock(dataDir, fn) {
  const lockFile = lockPath(dataDir);
  const token = newLockToken();
  const started = Date.now();
  while (!tryCreateLock(lockFile, token)) {
    if (stealIfStale(lockFile)) continue;
    if (Date.now() - started > LOCK_WAIT_MS) {
      throw new Error('bt-guez-queue lock timeout');
    }
    await sleep(LOCK_POLL_MS);
  }
  try {
    return await fn();
  } finally {
    releaseLock(lockFile, token);
  }
}

/**
 * Read-modify-write under lock. fn(queue) mutates and returns { changed, result }.
 * Corrupt file: throws (never overwritten).
 */
async function mutateQueue(dataDir, fn) {
  return withQueueLock(dataDir, () => {
    const loaded = readQueue(dataDir);
    if (!loaded.ok) throw new Error(loaded.error);
    const { changed, result } = fn(loaded.queue) || {};
    if (changed) writeQueueUnlocked(dataDir, loaded.queue);
    return result;
  });
}

function completedMs(entry) {
  const t = new Date(entry?.completedAt || entry?.item?.run?.completed_at || '').getTime();
  return Number.isFinite(t) ? t : NaN;
}

function isEntryExpired(entry, nowMs = Date.now()) {
  const t = completedMs(entry);
  return Number.isFinite(t) && nowMs - t > EXPIRE_MS;
}

function isSendingStale(entry, nowMs = Date.now()) {
  const t = new Date(entry?.sendingAt || '').getTime();
  return !Number.isFinite(t) || nowMs - t > SENDING_STALE_MS;
}

function snapshotItem(group) {
  const snap = JSON.parse(JSON.stringify({
    players: group?.players || group?.watchlistPlayers || [],
    run: group?.run || {}
  }));
  // timeAgo change à chaque cron : recalculé à l'affichage/envoi, pas stocké (évite une réécriture toutes les 5 min)
  delete snap.run.timeAgo;
  return snap;
}

/**
 * Cron : ajoute les nouveaux runs Guez (déjà filtrés par l'appelant), rafraîchit le
 * snapshot des pending (WCL arrivé après coup), passe en expired les pending > 7 j.
 * @param {Array<object>} groups grouped runs (players + run), Guez inclus
 * @param {(id: string) => boolean} [isAlreadyNotified] claim Blue TEAM existant
 */
async function upsertGuezCandidates(dataDir, userId, groups, {
  isAlreadyNotified = () => false,
  canAdd = () => true,
  nowMs = Date.now()
} = {}) {
  return mutateQueue(dataDir, (queue) => {
    let changed = false;
    const added = [];
    const nowIso = new Date(nowMs).toISOString();
    for (const group of groups || []) {
      const id = runIdOf(group);
      if (!isValidRunId(id)) continue;
      const existing = queue.runs[id];
      if (existing) {
        if (existing.state === 'pending') {
          const snap = snapshotItem(group);
          if (JSON.stringify(snap) !== JSON.stringify(existing.item)) {
            existing.item = snap;
            existing.updatedAt = nowIso;
            changed = true;
          }
        }
        continue;
      }
      if (!canAdd(group)) continue;   // hors fenêtre « nouvelle run » : rafraîchissement seulement
      if (isAlreadyNotified(id)) continue;
      queue.runs[id] = {
        id,
        userId: Number(userId) || userId,
        state: 'pending',
        completedAt: group?.run?.completed_at || group?.run?.completedAt || null,
        queuedAt: nowIso,
        updatedAt: nowIso,
        attempts: 0,
        item: snapshotItem(group)
      };
      if (isEntryExpired(queue.runs[id], nowMs)) {
        queue.runs[id].state = 'expired';
        queue.runs[id].expiredAt = nowIso;
      } else {
        added.push(id);
      }
      changed = true;
    }
    for (const entry of Object.values(queue.runs)) {
      if (entry?.state === 'pending' && isEntryExpired(entry, nowMs)) {
        entry.state = 'expired';
        entry.expiredAt = nowIso;
        entry.updatedAt = nowIso;
        changed = true;
      } else if (entry?.state === 'sending' && isSendingStale(entry, nowMs)) {
        markSentUnknown(entry, nowIso, 'interrupted');
        changed = true;
      }
    }
    if (queue.cron?.lastError) {
      queue.cron = { ...queue.cron, lastError: null, clearedAt: nowIso };
      changed = true;
    }
    return { changed, result: { added } };
  });
}

/** 'sending' interrompu ou état final non enregistré : peut-être posté, jamais renvoyé seul. */
function markSentUnknown(entry, nowIso, why) {
  entry.state = 'sent_unknown';
  entry.sentUnknownAt = nowIso;
  entry.sentUnknownReason = why;
  entry.updatedAt = nowIso;
  delete entry.sendingAt;
}

/** Échec du cron (file non mise à jour) : visible dans l'admin. Best effort, jamais bloquant. */
async function recordCronError(dataDir, message, { nowMs = Date.now() } = {}) {
  try {
    return await mutateQueue(dataDir, (queue) => {
      const prev = queue.cron && typeof queue.cron === 'object' ? queue.cron : {};
      queue.cron = {
        ...prev,
        lastError: stripPaths(message),
        lastErrorAt: new Date(nowMs).toISOString(),
        errorCount: (Number(prev.errorCount) || 0) + 1
      };
      return { changed: true, result: true };
    });
  } catch (err) {
    console.warn(`[bt-guez-queue] lastCronError non enregistré: ${stripPaths(err?.message)}`);
    return false;
  }
}

const DEATHS_MAX_TRIES = 3;

/** Morts stockées valables pour ce log WCL (null si inconnues ou log différent). */
function storedDeathsFor(entry, run) {
  const d = entry?.deaths;
  const url = run?.wcl_url || entry?.item?.run?.wcl_url || null;
  if (!d || !url || d.wclUrl !== url) return null;
  const n = Number(d.count);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Run en attente (non expirée) avec log WCL dont les morts restent à compter (max 3 essais par log). */
function needsDeathsFetch(entry, nowMs = Date.now()) {
  if (entry?.state !== 'pending' || isEntryExpired(entry, nowMs)) return false;
  const url = entry?.item?.run?.wcl_url;
  if (!url || storedDeathsFor(entry, entry.item.run) != null) return false;
  const tries = entry.deathsTries;
  return !(tries && tries.wclUrl === url && tries.n >= DEATHS_MAX_TRIES);
}

/**
 * Enregistre le nombre de morts WCL (count entier >= 0) ou un essai raté (count null).
 * Ignoré si l'entrée a changé de log WCL entre-temps ou n'est plus pending/sending.
 */
async function setDeaths(dataDir, runId, { wclUrl, count }, { nowMs = Date.now() } = {}) {
  return mutateQueue(dataDir, (queue) => {
    const entry = queue.runs[String(runId)];
    if (!entry || !['pending', 'sending'].includes(entry.state) || !wclUrl) return { changed: false, result: false };
    if ((entry.item?.run?.wcl_url || null) !== wclUrl) return { changed: false, result: false };
    const nowIso = new Date(nowMs).toISOString();
    const n = Number(count);
    if (count != null && Number.isInteger(n) && n >= 0) {
      entry.deaths = { count: n, wclUrl, fetchedAt: nowIso };
      delete entry.deathsTries;
    } else {
      const prev = entry.deathsTries && entry.deathsTries.wclUrl === wclUrl ? entry.deathsTries.n : 0;
      entry.deathsTries = { wclUrl, n: prev + 1, lastAt: nowIso };
    }
    entry.updatedAt = nowIso;
    return { changed: true, result: true };
  });
}

/**
 * Bouton « Envoyer », étape 1 : pending -> sending (verrou). Idempotent.
 * sent_unknown (ou 'sending' > 2 min) : refusé ('sent_unknown') sauf force (bouton
 * « Renvoyer quand même », confirmé dans une modale dédiée).
 * @returns {{ go: true, entry: object, forced: boolean } | { go: false, reason: string, entry?: object }}
 */
async function beginSend(dataDir, runId, { nowMs = Date.now(), force = false } = {}) {
  const id = String(runId || '');
  return mutateQueue(dataDir, (queue) => {
    const entry = queue.runs[id];
    if (!entry) return { changed: false, result: { go: false, reason: 'not_found' } };
    if (entry.state === 'sent') return { changed: false, result: { go: false, reason: 'sent', entry } };
    if (entry.state === 'ignored') return { changed: false, result: { go: false, reason: 'ignored', entry } };
    if (entry.state === 'expired' || (entry.state === 'pending' && isEntryExpired(entry, nowMs))) {
      return { changed: false, result: { go: false, reason: 'expired', entry } };
    }
    if (entry.state === 'sending' && !isSendingStale(entry, nowMs)) {
      return { changed: false, result: { go: false, reason: 'sending', entry } };
    }
    const unknown = entry.state === 'sent_unknown' || entry.state === 'sending';   // sending ici = périmé
    if (!unknown && entry.state !== 'pending') {
      return { changed: false, result: { go: false, reason: 'bad_state', entry } };
    }
    if (unknown && !force) {
      let changed = false;
      if (entry.state === 'sending') {
        markSentUnknown(entry, new Date(nowMs).toISOString(), 'interrupted');
        changed = true;
      }
      return { changed, result: { go: false, reason: 'sent_unknown', entry } };
    }
    entry.state = 'sending';
    entry.sendingAt = new Date(nowMs).toISOString();
    entry.updatedAt = entry.sendingAt;
    entry.attempts = (Number(entry.attempts) || 0) + 1;
    if (unknown) {
      entry.forcedAt = entry.sendingAt;
      entry.forcedCount = (Number(entry.forcedCount) || 0) + 1;
    }
    return { changed: true, result: { go: true, forced: unknown, entry: JSON.parse(JSON.stringify(entry)) } };
  });
}

/** Étape finale : sending -> sent | pending (échec) ; patch libre (lastError, note...). */
async function finishSend(dataDir, runId, state, patch = {}, { nowMs = Date.now() } = {}) {
  if (!STATES.includes(state)) throw new Error(`bt-guez-queue: état inconnu ${state}`);
  const id = String(runId || '');
  return mutateQueue(dataDir, (queue) => {
    const entry = queue.runs[id];
    if (!entry) return { changed: false, result: null };
    const nowIso = new Date(nowMs).toISOString();
    Object.assign(entry, patch);
    entry.state = state;
    entry.updatedAt = nowIso;
    if (state === 'sent') entry.sentAt = nowIso;
    if (state === 'sent_unknown') {
      entry.sentUnknownAt = nowIso;
      entry.sentUnknownReason = entry.sentUnknownReason || 'finish_failed';
    }
    delete entry.sendingAt;
    return { changed: true, result: JSON.parse(JSON.stringify(entry)) };
  });
}

async function markClaimed(dataDir, runId, claimed) {
  const id = String(runId || '');
  return mutateQueue(dataDir, (queue) => {
    const entry = queue.runs[id];
    if (!entry) return { changed: false, result: null };
    entry.claimedByQueue = Boolean(claimed);
    return { changed: true, result: null };
  });
}

/** Bouton « Ignorer ». Idempotent ; refuse si un envoi est en cours (accepte sent_unknown). */
async function ignoreRun(dataDir, runId, { nowMs = Date.now() } = {}) {
  const id = String(runId || '');
  return mutateQueue(dataDir, (queue) => {
    const entry = queue.runs[id];
    if (!entry) return { changed: false, result: { ok: false, reason: 'not_found' } };
    if (entry.state === 'ignored') return { changed: false, result: { ok: true, reason: 'ignored' } };
    if (entry.state === 'sent') return { changed: false, result: { ok: false, reason: 'sent' } };
    if (entry.state === 'sending' && !isSendingStale(entry, nowMs)) {
      return { changed: false, result: { ok: false, reason: 'sending' } };
    }
    const nowIso = new Date(nowMs).toISOString();
    entry.state = 'ignored';
    entry.ignoredAt = nowIso;
    entry.updatedAt = nowIso;
    delete entry.sendingAt;
    return { changed: true, result: { ok: true, reason: null } };
  });
}

/** Lecture admin (sans lock, sans écriture). */
function listQueueForAdmin(dataDir, { nowMs = Date.now() } = {}) {
  const loaded = readQueue(dataDir);
  if (!loaded.ok) return { ok: false, error: loaded.error, path: queuePath(dataDir), visible: [], counts: {} };
  const counts = { pending: 0, sending: 0, sent: 0, sent_unknown: 0, ignored: 0, expired: 0 };
  const visible = [];
  for (const entry of Object.values(loaded.queue.runs)) {
    if (!entry || typeof entry !== 'object') continue;
    let state = STATES.includes(entry.state) ? entry.state : 'pending';
    if (state === 'pending' && isEntryExpired(entry, nowMs)) state = 'expired';
    if (state === 'sending' && isSendingStale(entry, nowMs)) state = 'sent_unknown';
    counts[state] += 1;
    if (state === 'pending' || state === 'sending' || state === 'sent_unknown') {
      visible.push({ ...entry, state });
    }
  }
  visible.sort((a, b) => (completedMs(b) || 0) - (completedMs(a) || 0));
  return {
    ok: true,
    path: queuePath(dataDir),
    visible,
    counts,
    updatedAt: loaded.queue.updatedAt || null,
    cron: loaded.queue.cron || null
  };
}

module.exports = {
  FILE_NAME,
  GUEZ_PLAYER_KEY,
  EXPIRE_MS,
  SENDING_STALE_MS,
  STATES,
  queuePath,
  itemHasGuez,
  isValidRunId,
  stripPaths,
  readQueue,
  withQueueLock,
  recordCronError,
  upsertGuezCandidates,
  DEATHS_MAX_TRIES,
  storedDeathsFor,
  needsDeathsFetch,
  setDeaths,
  beginSend,
  finishSend,
  markClaimed,
  ignoreRun,
  listQueueForAdmin
};

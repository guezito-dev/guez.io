const https = require('https');
const fs = require('fs');
const path = require('path');
function createFrPrivateArchiveStore(options = {}) {
  const fs = require('fs'), path = require('path'), crypto = require('crypto');
  const hash = x => crypto.createHash('sha256').update(x).digest('hex'), json = x => JSON.stringify(x);
  const key = options.key || (p => getRankKey(p.name, p.realmSlug || p.realm));
  const storageKey = p => hash(json([p.name,p.realm,p.realmSlug]));
  const checkpoint = options.checkpoint || (() => {}), seen = new Map();
  const object = x => x && typeof x === 'object' && !Array.isArray(x);
  function fail(message) { throw Error('FR_ARCHIVE_HOLD: ' + message); }
  function location(file) {
    const root = path.dirname(path.dirname(path.dirname(file)));
    if (path.join(root, 'data', 'mplus-activity', path.basename(file)) !== file) fail('tail path');
    const dir = options.directoryForTail ? options.directoryForTail(file) : path.join(path.dirname(root), 'backups', 'fr-private-archive-v1', hash(root));
    if (dir === root || dir.startsWith(root + path.sep)) fail('archive inside public root');
    const st = fs.lstatSync(dir);
    if (!st.isDirectory() || st.isSymbolicLink() || fs.realpathSync(dir) !== dir || (st.mode & 0o7777) !== 0o700 || st.uid !== process.getuid()) fail('private directory metadata');
    return path.join(dir, path.basename(file) + '.archive-v1.json');
  }
  function bytes(file, privateFile = false) {
    let st; try { st = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || fs.realpathSync(file) !== file) fail('nonregular file');
    if (privateFile && ((st.mode & 0o7777) !== 0o600 || st.uid !== process.getuid())) fail('private archive metadata');
    return fs.readFileSync(file);
  }
  function atomic(file, body, mode, label) {
    const old = bytes(file, label === 'archive'), st = old === null ? null : fs.lstatSync(file);
    const temp = label === 'archive' ? file + '.prepared' : file + '.fr-archive-' + crypto.randomBytes(8).toString('hex');
    const fd = fs.openSync(temp, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_WRONLY, st ? st.mode & 0o7777 : mode);
    try { fs.fchmodSync(fd, st ? st.mode & 0o7777 : mode); if (st) fs.fchownSync(fd, st.uid, st.gid); fs.writeFileSync(fd, body); checkpoint(label + ':write'); fs.fsyncSync(fd); checkpoint(label + ':file-fsync'); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temp, file); checkpoint(label + ':rename');
    const d = fs.openSync(path.dirname(file), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
    try { fs.fsyncSync(d); checkpoint(label + ':dir-fsync'); } finally { fs.closeSync(d); }
  }
  function validateTail(tail) {
    if (tail !== null && (!object(tail) || !Array.isArray(tail.players))) fail('tail format');
    const state = tail?.refreshState;
    if (tail && Object.hasOwn(tail, 'refreshState') && (!object(state) || state.version !== 1 || (Object.hasOwn(state, 'candidates') && !object(state.candidates)) || (Object.hasOwn(state, 'boards') && !object(state.boards)))) fail('planning format');
  }
  function collect(tail) {
    const map = new Map(); if (!tail) return map;
    for (const p of [...tail.players, ...Object.values(tail.refreshState?.candidates || {})]) {
      if (!object(p) || typeof p.name !== 'string' || !(p.realmSlug || p.realm)) fail('record identity');
      if (p.privateProfileAt && !Number.isFinite(Date.parse(p.privateProfileAt))) fail('invalid durable private refusal');
      const k = storageKey(p); if(!key(p))fail('record key');
      if(map.has(k)&&json(map.get(k))!==json(p)){const a={...map.get(k)},b={...p};delete a.rank;delete b.rank;if(json(a)!==json(b))fail('conflicting duplicate identity');continue;}
      map.set(k, p);
    }
    return map;
  }
  function reconstruct(a) {
    const t = { ...a.plan.template, players: a.plan.playerKeys.map(k => { if (!a.records[k]) fail('missing planned player'); return a.records[k].body; }) };
    // Preserve exact root key order: the projection itself is stored in plan, players are replaced in place.
    const target = a.plan.order.map(k => [k, k === 'players' ? t.players : t[k]]);
    return Buffer.from(json(Object.fromEntries(target)));
  }
  function validateArchive(a,file) {
    if (!object(a)) fail('archive envelope format');
    const { envelopeSHA, ...envelope } = a;
    if (typeof envelopeSHA !== 'string' || hash(json(envelope)) !== envelopeSHA) fail('archive envelope digest');
    if (!object(a) || a.version !== 1 || a.tailFile !== file || !Number.isSafeInteger(a.generation) || a.generation < 1 || !object(a.records) || !object(a.plan) || !Array.isArray(a.plan.playerKeys) || !Array.isArray(a.plan.order) || !object(a.plan.candidateKeys) || !object(a.plan.template) || hash(json(a.records)) !== a.recordsSHA) fail('archive format/digest');
    for (const [k, e] of Object.entries(a.records)) if (!object(e) || !object(e.body) || storageKey(e.body) !== k || !Number.isSafeInteger(e.revision) || e.revision < 1 || e.revision > a.generation || hash(json(e.body)) !== e.bodySHA) fail('archive record/version');
    const liveIDs=new Set(a.plan.playerKeys);for(const id of Object.values(a.plan.candidateKeys))if(typeof id!=='string'||!a.records[id]||liveIDs.has(id))fail('candidate reference');
    const target = reconstruct(a); if (hash(target) !== a.plan.targetSHA) fail('intent digest');
    const projected=JSON.parse(target);validateTail(projected);const ref=projected.refreshState?.archiveRef;if(!ref||ref.version!==1||ref.generation!==a.generation||ref.recordsSHA!==a.recordsSHA)fail('intent reference');
    collect({players:Object.values(a.records).map(e=>e.body)});
    return target;
  }
  function load(file) {
    const archiveFile = location(file), raw = bytes(file), tail = raw === null ? null : JSON.parse(raw); validateTail(tail);
    const ar = bytes(archiveFile, true); let a = ar === null ? null : JSON.parse(ar);
    let target=a?validateArchive(a,file):null;
    const pendingFile=archiveFile+'.prepared', pending=bytes(pendingFile,true);
    if(pending){const prepared=JSON.parse(pending),preparedTarget=validateArchive(prepared,file);const current=raw===null?null:hash(raw);
      if(prepared.generation!==(a?.generation||0)+1 || prepared.plan.baseSHA!==current || (a&&a.plan.targetSHA!==current))fail('prepared archive conflict');
      const fd=fs.openSync(pendingFile,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      fs.renameSync(pendingFile,archiveFile);const d=fs.openSync(path.dirname(archiveFile),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);try{fs.fsyncSync(d);}finally{fs.closeSync(d);}a=prepared;target=preparedTarget;
    }
    if (!a) { if (tail?.refreshState?.archiveRef) fail('referenced archive missing'); collect(tail);return { archiveFile, raw, tail, archive: null }; }
    const currentSHA = raw === null ? null : hash(raw);
    if (currentSHA !== a.plan.targetSHA) {
      if (currentSHA !== a.plan.baseSHA) fail('unrelated tail drift/conflict');
      // An archive rename may have survived a crash before its directory fsync: re-durabilize before projection.
      const fd = fs.openSync(archiveFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      const d = fs.openSync(path.dirname(archiveFile), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY); try { fs.fsyncSync(d); } finally { fs.closeSync(d); }
      atomic(file, target, 0o644, 'recover-tail');
    }
    const tf=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{fs.fsyncSync(tf);}finally{fs.closeSync(tf);}
    const td=fs.openSync(path.dirname(file),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);try{fs.fsyncSync(td);}finally{fs.closeSync(td);}
    const projected = JSON.parse(target), ref = projected.refreshState?.archiveRef;
    if (!ref || ref.version !== 1 || ref.generation !== a.generation || ref.recordsSHA !== a.recordsSHA || Object.keys(projected.refreshState.candidates || {}).length) fail('tail archive reference');
    validateTail(projected);
    const live = new Set(projected.players.map(storageKey));
    for (const p of projected.players) if (!a.records[storageKey(p)] || json(a.records[storageKey(p)].body) !== json(p)) fail('active record conflict');
    projected.refreshState.candidates = Object.fromEntries(Object.entries(a.plan.candidateKeys).map(([k,id])=>{if(!a.records[id]||live.has(id))fail('candidate reference');return[k,JSON.parse(json(a.records[id].body))];}));
    // Provider privacy is shared by canonical identity, even when public representations differ.
    const refused=new Map();for(const e of Object.values(a.records))if(e.body.privateProfileAt){const k=key(e.body),d=Date.parse(e.body.privateProfileAt);if(!Number.isFinite(d))fail('invalid durable private refusal');const old=refused.get(k);if(!old||d>Date.parse(old))refused.set(k,e.body.privateProfileAt);}
    for(const p of [...projected.players,...Object.values(projected.refreshState.candidates)]){const d=refused.get(key(p));if(d&&(!p.privateProfileAt||Date.parse(p.privateProfileAt)<Date.parse(d))&&!(Date.parse(p.profile?.at)>Date.parse(d)))p.privateProfileAt=d;}
    return { archiveFile, raw: target, tail: projected, archive: a };
  }
  function read(file) { const s = load(file); seen.set(file, { sha: s.raw === null ? null : hash(s.raw), generation: s.archive?.generation || 0 }); return s.tail; }
  function mergeObject(old,incoming){if(!object(old)||!object(incoming))return incoming;const out={...old};for(const[k,v]of Object.entries(incoming))out[k]=object(old[k])&&object(v)?mergeObject(old[k],v):v;return out;}
  function merge(old, incoming) {
    if (!old) return incoming;
    const merged = mergeObject(old, incoming);
    for (const field of ['profile', 'customizations']) if (object(old[field]) && Object.hasOwn(incoming, field) && !object(incoming[field])) fail('unproven enrichment removal');
    const time = x => x ? Date.parse(x) : null;
    for(const group of ['profile','customizations'])for(const field of ['at','socialCheckedAt','updatedAt'])if(incoming[group]?.[field]){
      if(!Number.isFinite(time(incoming[group][field])) || (old[group]?.[field]&&time(incoming[group][field])<time(old[group][field])))fail('stale/invalid '+group+'.'+field);
    }
    for (const field of ['privateProfileAt', 'scoreDriftAt']) if (old[field] && json(incoming[field]) !== json(old[field])) {
      if (!Number.isFinite(time(old[field]))) fail('invalid durable refusal/drift');
      if (incoming[field] && (!Number.isFinite(time(incoming[field])) || time(incoming[field]) < time(old[field]))) fail('stale refusal/drift overwrite');
      if (Object.hasOwn(incoming, field) && !incoming[field] && !(time(incoming.profile?.at) > time(old[field]))) fail('unproven refusal/drift clearance');
    }
    return merged;
  }
  function write(file, tail) {
    validateTail(tail); const base = seen.get(file); if (!base) fail('write without validated read');
    const s = load(file), currentSHA = s.raw === null ? null : hash(s.raw);
    if (currentSHA !== base.sha || (s.archive?.generation || 0) !== base.generation) fail('stale transaction baseline');
    const generation = base.generation + 1, records = { ...(s.archive?.records || {}) };
    for (const [k,p] of collect(s.tail)) if (!records[k]) records[k] = { body:p, bodySHA:hash(json(p)), revision:base.generation || 1 };
    for (const [k,p] of collect(tail)) { const old=records[k], body=merge(old?.body,p), bodySHA=hash(json(body)); records[k]={body,bodySHA,revision:old?.bodySHA===bodySHA?old.revision:generation}; }
    const activeIDs=new Set(tail.players.map(storageKey)), activeKeys=new Set(tail.players.map(key)), candidateKeys={};
    for(const[k,id]of Object.entries(s.archive?.plan.candidateKeys||{}))if(!activeIDs.has(id)&&!activeKeys.has(k))candidateKeys[k]=id;
    for(const[k,p]of Object.entries(tail.refreshState?.candidates||{}))if(!activeIDs.has(storageKey(p))&&!activeKeys.has(k))candidateKeys[k]=storageKey(p);
    for(const p of s.tail?.players||[])if(!activeIDs.has(storageKey(p))&&!activeKeys.has(key(p))&&!candidateKeys[key(p)])candidateKeys[key(p)]=storageKey(p);
    const recordsSHA=hash(json(records)), players=tail.players.map(p=>records[storageKey(p)].body), state={...(tail.refreshState||{version:1,boards:{},boardCursor:0,unknownCursor:null,runPage:0}),candidates:{},archiveRef:{version:1,generation,recordsSHA}}, projected={...tail,players,refreshState:state};
    const target=Buffer.from(json(projected)), template={...projected};delete template.players;
    const a={version:1,tailFile:file,generation,recordsSHA,records,plan:{baseSHA:currentSHA,targetSHA:hash(target),template,order:Object.keys(projected),playerKeys:players.map(storageKey),candidateKeys}};
    a.envelopeSHA = hash(json(a));
    atomic(s.archiveFile,Buffer.from(json(a)),0o600,'archive');
    atomic(file,target,0o644,'tail');
    seen.set(file,{sha:hash(target),generation}); return projected;
  }
  return {read,write,location};
}

const frPrivateArchiveStore = createFrPrivateArchiveStore();
function createFrRefreshRunner() {
  // Collecte FR incrémentale : mêmes transport d’accès, entrée cron et lease R3.
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const { performance } = require('perf_hooks');
  const PROFILE_TTL_MS = 24 * 60 * 60 * 1000;
  const SOCIAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  function budgetError() { const e = new Error('Budget de travail FR épuisé'); e.code = 'FR_WORK_BUDGET'; return e; }
  function workBudget({ now = () => performance.now(), maxRequests = 700, durationMs = 8 * 60 * 1000 } = {}) {
    const deadline = now() + durationMs; let used = 0;
    return { get used() { return used; }, get available() { return used < maxRequests && now() < deadline; },
      take() { if (used >= maxRequests || now() >= deadline) throw budgetError(); used++; } };
  }
  function strictJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  function hash(body) { return crypto.createHash('sha256').update(body).digest('hex'); }
  function atomicWrite(file, body) {
    const dir = path.dirname(file), old = fs.existsSync(file) ? fs.lstatSync(file) : null;
    if (old && (!old.isFile() || old.isSymbolicLink())) throw new Error('Destination FR non régulière');
    const mode = old ? old.mode & 0o777 : 0o664;
    const temp = path.join(dir, `.fr-refresh-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
    let fd;
    try {
      fd = fs.openSync(temp, 'wx', mode); fs.fchmodSync(fd, mode);
      const st = fs.fstatSync(fd);
      if (old && (st.uid !== old.uid || st.gid !== old.gid)) throw new Error('Propriétaire/groupe FR à préserver : revue requise');
      fs.writeFileSync(fd, body); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
      fs.renameSync(temp, file);
      const dirFd=fs.openSync(dir,'r');try{fs.fsyncSync(dirFd);}finally{fs.closeSync(dirFd);}
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
  }
  // La clé publique du lecteur n’est PAS la clé de partage des appels API.
  // Garder les lignes originales (même doublons de représentation) tant qu’aucune donnée réelle ne les remplace.
  function publicationTable(rows, key) {
    const map=new Map(rows.map(p=>[key(p),p])), touched=new Set(),patches=new Map();
    return { touched, get:k=>map.get(k), set(k,p){map.set(k,{...map.get(k),...p});patches.set(k,{...patches.get(k),...p});touched.add(k);}, delete(k){map.delete(k);touched.add(k);},
      values(){const seen=new Set(),out=[];
        for(const old of rows){const k=key(old);seen.add(k);if(!touched.has(k)){out.push(old);continue;}
          const next=map.get(k);if(next){const row={...old,...patches.get(k)};for(const field of ['name','realm','realmSlug'])if(Object.hasOwn(old,field))row[field]=old[field];out.push(row);}}
        for(const k of touched)if(!seen.has(k)&&map.has(k))out.push(map.get(k));return out;
      }
    };
  }
  function rankRows(rows) { return rows.sort((a,b) => b.score-a.score).map((p,i)=>({...p,rank:i+1})); }
  async function runFrRefresh(c) {
    const at = () => new Date().toISOString(), publicKey=c.publicKey||c.key;
    if (typeof c.isPublicEligible !== 'function') throw new Error('Filtre d’admission FR public manquant');
    const realmFor=c.realmSlug||(p=>p.realmSlug||p.realm);
    const tailFile = path.join(c.root, 'data', 'mplus-activity', c.tailFile);
    const oldTail = frPrivateArchiveStore.read(tailFile);
    if (oldTail && (!Array.isArray(oldTail.players) || oldTail.season !== c.season)) throw new Error('État FR invalide');
    if (oldTail?.refreshState) {
      const state=oldTail.refreshState, ids=new Set(c.boards.map(b=>b.id));
      const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
      if(state.version!==1||!object(state.boards)||!Number.isInteger(state.boardCursor)||state.boardCursor<0||
        !Number.isInteger(state.runPage)||state.runPage<0||state.runPage>1000||
        (state.boardBatchCount!==undefined&&(!Number.isInteger(state.boardBatchCount)||state.boardBatchCount<0||state.boardBatchCount>=25))||
        (state.workChoice!==undefined&&(!Number.isInteger(state.workChoice)||state.workChoice<0||state.workChoice>=4))||
        (state.unknownCursor!==null&&typeof state.unknownCursor!=='string')||
        (state.unknownAttemptCursor!==undefined&&state.unknownAttemptCursor!==null&&typeof state.unknownAttemptCursor!=='string')||
        (state.runsFirst!==undefined&&typeof state.runsFirst!=='boolean')||
        (state.order!==undefined&&(!Array.isArray(state.order)||new Set(state.order).size!==state.order.length||state.order.some(id=>!ids.has(id)))))
        throw Error('État de reprise FR invalide avant publication');
      for(const[id,b]of Object.entries(state.boards))if(!ids.has(id)||!object(b)||!Array.isArray(b.members)||
        new Set(b.members).size!==b.members.length||b.members.some(k=>typeof k!=='string')||
        (b.nextAttemptIndex!==undefined&&(!Number.isInteger(b.nextAttemptIndex)||b.nextAttemptIndex<0||b.nextAttemptIndex>=Math.max(1,b.members.length)))||!object(b.acks)||
        Object.entries(b.acks).some(([k,v])=>!b.members.includes(k)||!object(v)||!['fresh','unavailable'].includes(v.status)||!Number.isFinite(Date.parse(v.at))))
        throw Error('Cohorte de reprise FR invalide avant publication');
      if(state.candidates!==undefined&&(!object(state.candidates)||Object.entries(state.candidates).some(([k,v])=>!object(v)||!v.name||!v.realmSlug||c.key(v)!==k)))
        throw Error('Candidats de reprise FR invalides avant publication');
    }
    // La collecte de liste est première ; sa publication n’attend aucun fetch de profil.
    const ranks = await c.withBudget(workBudget(c.budgetOptions), () => c.collectRankings());
    await c.publishList(ranks);
    const tail = frPrivateArchiveStore.read(tailFile);
    if (!tail) throw new Error('Checkpoint FR absent');
    tail.refreshState = tail.refreshState || oldTail?.refreshState || { version:1, boards:{}, boardCursor:0, unknownCursor:null, runPage:0 };
    const s = tail.refreshState;
    if (!s.boards || typeof s.boards !== 'object') throw new Error('Reprise des spés invalide');
    s.lastAllAttemptAt = at();
    if (ranks.ok && ranks.rows.length) s.lastAllCompleteAt = s.lastAllAttemptAt;
    const records = new Map(tail.players.map(p => [c.key(p),p]));
    const tailKeys = new Set(records.keys()), liveRankKeys=new Set(ranks.rows.map(c.key));
    // Drift/due : brut de liste s'il est là, pas scoreAll arrondi. Centièmes pour l’IEEE, seuil 0,05 inchangé.
    // Voisinage d’un point (liste arrondie vs profil) : un point d’écart n’est pas un vrai drift à bloquer.
    const listRawByKey=new Map();
    for(const row of ranks.rows){const raw=Number(row.scoreAllRaw);if(Number.isFinite(raw))listRawByKey.set(c.key(row),raw);}
    const listScoreOf=p=>{const raw=listRawByKey.get(c.key(p));return Number.isFinite(raw)?raw:p.scoreAll;};
    const scoresDiverge=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(Math.round(a*100)-Math.round(b*100))>5;
    const listProfileClose=(list,prof)=>Number.isFinite(list)&&Number.isFinite(prof)&&Math.abs(Math.round(list*100)-Math.round(prof*100))<=100;
    for (const [key,p] of Object.entries(s.candidates||{})) if(c.isPublicEligible(p)&&!records.has(key))records.set(key,p);
    const maps = new Map(), memberships = new Map();
    for (const board of c.boards) {
      const rows = strictJson(path.join(c.root, `full-leaderboard-${board.id}.json`), []);
      if (!Array.isArray(rows)) throw new Error('Table FR non valide');
      maps.set(board.id, publicationTable(rows,publicKey));
      memberships.set(board.id,new Set());
      for (const p of rows) {
        if (!c.isPublicEligible(p)) continue;
        const key=c.key(p); if (p.score>0) memberships.get(board.id).add(key);
        if (!records.has(key)) records.set(key,{...p,realmSlug:realmFor(p),scoreAll:p.scoreAll,profile:null});
      }
    }
    const otherRows=strictJson(path.join(c.root,'full-leaderboard-all-specs-other.json'),[]);
    if(!Array.isArray(otherRows))throw Error('Table autres spés invalide');
    maps.set('all-specs-other',publicationTable(otherRows,publicKey));
    for(const p of otherRows)if(c.isPublicEligible(p)&&!records.has(c.key(p)))records.set(c.key(p),{...p,realmSlug:realmFor(p),profile:null});
    const legacyMerged = strictJson(path.join(c.root, 'full-leaderboard-all-specs-merged.json'),[]);
    if (!Array.isArray(legacyMerged)) throw new Error('Merged FR invalide');
    // Les exceptions/carry restent dans le merged même hors classement royaumes.
    for (const p of legacyMerged) if (c.isPublicEligible(p) && !records.has(c.key(p))) records.set(c.key(p),{...p,realmSlug:realmFor(p),profile:null});
    for (const p of records.values()) if (p.profile?.scoresBySeason) {
      const profile=c.restoreProfile(p);
      for (const board of c.boards) if (c.evaluate(profile,board)?.score>0) memberships.get(board.id).add(c.key(p));
    }
    for (const p of c.seeds) if (c.isPublicEligible(p) && !records.has(c.key(p))) records.set(c.key(p),{...p,realmSlug:p.realmSlug||p.realm,profile:null});
    const knownOrder=[...memberships.keys()].sort((a,b)=>memberships.get(b).size-memberships.get(a).size||a.localeCompare(b));
    if (!Array.isArray(s.order)) s.order=knownOrder;
    // Les nouvelles cohortes attendent la fin de l’ancienne : pas de dénominateur mouvant.
    for (const id of knownOrder) {
      const prev=s.boards[id];
      if (!prev || prev.completedAt || !prev.members.length) s.boards[id]={members:[...memberships.get(id)],acks:{},nextAttemptIndex:0,startedAt:at(),
        lastSweepCompletedAt:prev?.lastSweepCompletedAt||null,lastCompleteDataRefreshAt:prev?.lastCompleteDataRefreshAt||null,
        lastPublishedAt:prev?.lastPublishedAt||null};
      if (!s.order.includes(id)) s.order.push(id);
    }
    const due=p=>!p.profile?.at || !Number.isFinite(Date.parse(p.profile.at)) || Date.now()-Date.parse(p.profile.at)>=PROFILE_TTL_MS ||
      (Number.isFinite(listScoreOf(p))&&scoresDiverge(p.profile.rankScore||0,listScoreOf(p))&&!listProfileClose(p.scoreAll,p.profile.rankScore||0));
    const unavailable=p=>p.privateProfileAt && !(Date.now()-Date.parse(p.privateProfileAt)>=SOCIAL_TTL_MS);
    const attempted=new Set(), changed=new Set(), succeeded=new Set(), failed=new Set(), drifted=new Set(), freshRows=new Map();
    let choice=Number(s.workChoice)||0, turn=Number(s.boardCursor)||0, inTurn=Number(s.boardBatchCount)||0;
    const keys=[...records.keys()].sort();
    const cohortMembers=new Set(Object.values(s.boards).flatMap(b=>b.members));
    let unknownPosition;
    const unknown=()=>{
      if(unknownPosition===undefined){unknownPosition=keys.findIndex(k=>k>(s.unknownAttemptCursor??s.unknownCursor??''));if(unknownPosition<0)unknownPosition=0;}
      for(let n=0;n<keys.length;n++){const k=keys[unknownPosition];unknownPosition=(unknownPosition+1)%keys.length;const p=records.get(k);
        if(!attempted.has(k)&&(!p.profile||p.profile.socialPending||(!cohortMembers.has(k)&&due(p)))&&!unavailable(p))return k;}return null;
    };
    const known=()=>{
      for(let n=0;n<s.order.length;n++){
        const id=s.order[turn%s.order.length], b=s.boards[id];
        // La position d’essai tourne même après un échec non terminal ; seul ack atteste une issue.
        const start=b.nextAttemptIndex||0;let key=null;
        for(let i=0;i<b.members.length;i++){const index=(start+i)%b.members.length,k=b.members[index];
          if(!attempted.has(k)&&records.has(k)&&due(records.get(k))&&!unavailable(records.get(k))){key=k;b.nextAttemptIndex=(index+1)%b.members.length;break;}}
        if(key){if(++inTurn>=25){turn=(turn+1)%s.order.length;inTurn=0;}return key;}
        turn=(turn+1)%s.order.length;inTurn=0;
      }return null;
    };
    const ack=(key,status)=>{
      for(const b of Object.values(s.boards))if(b.members.includes(key))b.acks[key]={status,at:at()};
      if(status==='fresh')succeeded.add(key);
    };
    const budget=workBudget(c.slowBudgetOptions||c.budgetOptions),runsFirst=s.runsFirst!==false;
    await c.withBudget(budget,async()=>{
      // Au plus une page ; alterner l’ordre évite que runs consomme tous les petits lots.
      const visitRunPage=async()=>{if(c.skipRuns||!budget.available)return;
        let candidates;
        try{candidates=await c.discoverRunPage(s.runPage);}catch(e){if(e.code==='FR_WORK_BUDGET')return;throw e;}
        if(candidates!==null){for(const p of candidates){const key=c.key(p);if(!records.has(key)){records.set(key,p);keys.push(key);}}
          keys.sort();s.runPage=(s.runPage+1)%1001;}
      };
      if(runsFirst)await visitRunPage();
      while(budget.available){
        let fromUnknown=false;
        const pickUnknown=()=>{const key=unknown();if(key){fromUnknown=true;s.unknownAttemptCursor=key;}return key;};
        const key=(choice++%4===3?pickUnknown()||known():known()||pickUnknown());if(!key)break;
        // Partager la visite uniquement avec les têtes identiques : ne jamais sauter une autre fiche.
        for(const b of Object.values(s.boards))if(b.members[b.nextAttemptIndex||0]===key)b.nextAttemptIndex=((b.nextAttemptIndex||0)+1)%b.members.length;
        attempted.add(key);const p=records.get(key), prior={...p};
        try {
          // Toujours v1 réel à échéance, jamais currentTailProfile comme substitut de refresh.
          const fetchedV1=due(p);
          const profile=fetchedV1?await c.fetchProfile(p):c.restoreProfile(p);
          if(c.isPrivate(p)){p.privateProfileAt=at();ack(key,'unavailable');continue;}
          const season=c.pickSeason(profile), all=Number(season?.scores?.all);
          if(!profile?.name||!Number.isFinite(all)){failed.add(key);continue;}
          // La liste publique reste l’autorité du global ; une fiche discordante ne remplace pas le cache.
          // Écart brut >0,05 mais liste arrondie à au plus un point du profil : ack, liste inchangée.
          if(liveRankKeys.has(key)&&Number.isFinite(listScoreOf(p))&&scoresDiverge(all,listScoreOf(p))&&!listProfileClose(p.scoreAll,all)){p.scoreDriftAt=at();drifted.add(key);continue;}
          if(!liveRankKeys.has(key))p.scoreAll=all;
          const publishedKey=publicKey(p);
          const beforeRows=new Map([...maps].map(([id,m])=>[id,m.get(publishedKey)]));
          p.profile=fetchedV1?{...prior.profile,...c.summarize(profile,all,at())}:{...prior.profile};p.profile.socialCheckedAt=prior.profile?.socialCheckedAt||null;
          p.profile.socialPending=prior.profile?.socialPending||false;
          let privateDetails=false;
          const socialDue=!p.profile.socialCheckedAt||!Number.isFinite(Date.parse(p.profile.socialCheckedAt))||Date.now()-Date.parse(p.profile.socialCheckedAt)>SOCIAL_TTL_MS;
          if(socialDue&&budget.available){
            let details;
            try { details=await c.fetchDetails(p); } catch(e) { if(e.code!=='FR_WORK_BUDGET')throw e; details={data:null}; }
            if(details.profileUnavailable==='private')privateDetails=true;
            else if(details.data?.characterDetails){const d=details.data.characterDetails;
              p.customizations=d.characterCustomizations?{...prior.customizations,...d.characterCustomizations}:prior.customizations||null;
              p.twitch_profile=String(d.characterCustomizations?.twitch_profile||'').trim()||prior.twitch_profile||null;
              p.profile.socialCheckedAt=at();p.profile.socialPending=false;
            }else p.profile.socialPending=true;
          } else if(socialDue) p.profile.socialPending=true;
          if(privateDetails){for(const field of Object.keys(p))delete p[field];Object.assign(p,prior);p.privateProfileAt=at();ack(key,'unavailable');continue;}
          p.privateProfileAt=null;
          for(const board of c.boards){const map=maps.get(board.id),old=beforeRows.get(board.id);
            if(!fetchedV1){if(old&&p.twitch_profile&&p.twitch_profile!==old.twitch_profile){map.set(publishedKey,{twitch_profile:p.twitch_profile});changed.add(board.id);}continue;}
            const fresh=c.isPublicEligible(p)?c.makeRow(profile,p,board):null;
            if(fresh){map.set(publicKey(fresh),{...fresh,twitch_profile:p.twitch_profile||old?.twitch_profile||null});
              const best=freshRows.get(key);if(!best||fresh.score>best.score)freshRows.set(key,{...fresh,boardId:board.id});}
            else if(old)map.delete(publishedKey);
            if(fresh||old)changed.add(board.id);
          }
          const other=maps.get('all-specs-other'),oldOther=other.get(publishedKey);
          if(fetchedV1&&c.makeOtherRow){const fresh=c.isPublicEligible(p)?c.makeOtherRow(profile,p):null;
            if(fresh){other.set(publicKey(fresh),{...fresh,twitch_profile:p.twitch_profile||oldOther?.twitch_profile||null});
              const best=freshRows.get(key);if(!best||fresh.score>best.score)freshRows.set(key,{...fresh,boardId:'all-specs-other'});}
            else if(oldOther)other.delete(publishedKey);if(fresh||oldOther)changed.add('all-specs-other');}
          if(fetchedV1)ack(key,'fresh');
          if(fromUnknown&&(fetchedV1||p.profile.socialCheckedAt!==prior.profile?.socialCheckedAt))s.unknownCursor=key;
        }catch(e){if(e.code==='FR_WORK_BUDGET')break;throw e;}
      }
      if(!runsFirst)await visitRunPage();
    });
    c.assertActive();
    const status={version:1,scope:'known-profiles',all:{lastCompleteAt:s.lastAllCompleteAt||null,partial:!ranks.ok},boards:{}};
    for(const[id,b]of Object.entries(s.boards)){
      // Un refus privé connu est une issue disponible à afficher, PAS un refresh réussi.
      for(const key of b.members){
        const record=records.get(key);
        if(!record?.privateProfileAt)continue;
        const refusedAt=Date.parse(record.privateProfileAt),previous=b.acks[key];
        if(!Number.isFinite(refusedAt))throw Error('Date de refus privé durable invalide : aucun statut de fraîcheur publié');
        if((!previous&&unavailable(record))||(previous&&refusedAt>=Date.parse(previous.at)))
          b.acks[key]={...previous,status:'unavailable',at:record.privateProfileAt};
      }
      const a=Object.values(b.acks), fresh=a.filter(x=>x.status==='fresh').length, missing=a.filter(x=>x.status==='unavailable').length;
      if(b.members.length&&a.length===b.members.length){b.completedAt=at();b.lastSweepCompletedAt=b.completedAt;
        if(!missing)b.lastCompleteDataRefreshAt=b.completedAt;}
      if(changed.has(id))b.lastPublishedAt=at();
      status.boards[id]={known:b.members.length,refreshed:fresh,unavailable:missing,remaining:b.members.length-a.length,
        lastPublishedAt:b.lastPublishedAt,lastSweepCompletedAt:b.lastSweepCompletedAt,lastCompleteDataRefreshAt:b.lastCompleteDataRefreshAt,
        lastBatchErrors:b.members.filter(k=>failed.has(k)).length,lastBatchScoreDrift:b.members.filter(k=>drifted.has(k)).length};
    }
    if(!c.skipRuns)s.runsFirst=!runsFirst;
    s.workChoice=choice%4;s.boardCursor=turn;s.boardBatchCount=inTurn;s.lastRequestCount=budget.used;
    s.candidates=Object.fromEntries([...records].filter(([key])=>!tailKeys.has(key)));
    tail.hydrated=tail.players.filter(p=>p.profile?.socialCheckedAt).length;
    // Retrait immédiat des lignes publiques hors royaume FR / exception officielle (y compris déjà publiées).
    for (const [id, table] of maps) {
      for (const row of [...table.values()]) {
        if (c.isPublicEligible(row)) continue;
        table.delete(publicKey(row));
        changed.add(id);
      }
    }
    // Les données/copies précèdent toujours l’acquittement durable ; crash => rejeu sûr, pas d’ack mensonger.
    const outputs=[],stateOutputs=[];
    for(const id of changed){const rows=rankRows([...maps.get(id).values()]);
      const prepared=c.prepareBoard?c.prepareBoard(id,rows):{full:rows,top:rows.slice(0,100),stateFiles:[]};
      outputs.push([`full-leaderboard-${id}.json`,JSON.stringify(prepared.full)],[`leaderboard-${id}.json`,JSON.stringify(prepared.top)]);
      stateOutputs.push(...prepared.stateFiles);}
    const merged=publicationTable(legacyMerged,publicKey);
    for(const key of succeeded){const p=records.get(key),row=freshRows.get(key)||{name:p.name,realm:p.realm,realmSlug:p.realmSlug,score:p.scoreAll,scoreAll:p.scoreAll,twitch_profile:p.twitch_profile||null,recent_dungeons:p.profile?.recent_dungeons||[]};
      const id=publicKey(row);merged.set(id,{...row,score:Number(p.scoreAll)});}
    for (const row of [...merged.values()]) if (!c.isPublicEligible(row)) merged.delete(publicKey(row));
    for(const p of tail.players){const current=records.get(c.key(p));if(current&&current!==p)
      for(const field of ['profile','customizations','twitch_profile','privateProfileAt','scoreDriftAt'])if(Object.hasOwn(current,field))p[field]=current[field];}
    // Sans nouvelle donnée publique vérifiée : recopier exactement le cache, sans fusion/rang/normalisation implicites.
    const mergedBody=merged.touched.size?JSON.stringify(rankRows(merged.values().filter(p=>!merged.touched.has(publicKey(p))||p.score>=(c.minAllScore||3000))))
      :fs.readFileSync(path.join(c.root,'full-leaderboard-all-specs-merged.json'),'utf8');
    outputs.push(['full-leaderboard-all-specs-merged.json',mergedBody]);
    for(const[name,body]of outputs)for(const root of c.publicRoots){c.assertActive();atomicWrite(path.join(root,name),body);}
    // Relire/hash avant d’annoncer la publication ; chaque fichier est atomique, pas le lot multifiche entier.
    for(const[name,body]of outputs)for(const root of c.publicRoots)if(hash(fs.readFileSync(path.join(root,name)))!==hash(body))throw Error('Miroir FR divergent');
    for(const[file,body]of stateOutputs){c.assertActive();atomicWrite(file,body);}
    for(const[file,body]of stateOutputs)if(hash(fs.readFileSync(file))!==hash(body))throw Error('État quotidien FR divergent');
    status.requests=budget.used;status.failed=failed.size;status.scoreDrift=drifted.size;
    const statusBody=JSON.stringify(status);
    c.assertActive();frPrivateArchiveStore.write(tailFile,tail);
    for(const root of c.publicRoots)atomicWrite(path.join(root,'leaderboard-refresh-status.json'),statusBody);
    return {mirrorsCommitted:true,requests:budget.used,refreshed:succeeded.size,status};
  }
  return {runFrRefresh,workBudget,atomicWrite};
}
const { runFrRefresh } = createFrRefreshRunner();

const { resolveTwitchProfilesForPlayers, leaderboardPlayerKey } = require('../lib/twitch-handles');
const { cachePlayerAvatarFromProfile } = require('../lib/player-avatar-cache');

const { getRioAccessKeys } = require('../lib/load-api-secrets');
const RIO_ACCESS_KEYS = getRioAccessKeys();
let rioKeyIndex = 0;
function nextRioAccessKey() {
  const key = RIO_ACCESS_KEYS[rioKeyIndex % RIO_ACCESS_KEYS.length];
  rioKeyIndex++;
  return key;
}

function parseCliFlag(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx === -1 || !process.argv[idx + 1]) return fallback;
  const raw = process.argv[idx + 1];
  const num = Number(raw);
  return Number.isFinite(num) ? num : raw;
}

const {
  ACTIVE_SEASON_ID,
  seasonDataDir,
  allSpecsMinScore
} = require('../config/seasons');
const seasonArgIdx = process.argv.indexOf('--season');
const SEASON = (seasonArgIdx !== -1 && process.argv[seasonArgIdx + 1])
  ? String(process.argv[seasonArgIdx + 1])
  : ACTIVE_SEASON_ID;
const TOP_SIZE = parseCliFlag('--top-size', 100);
const MAX_PAGES = 500;  // Increased for registered app with higher limits (was 150)
// Pack A: broad must not re-fetch pass-1 pages (1..MAX_PAGES). Was 50..1000 (overlap 50–500).
const BROAD_PAGE_START = MAX_PAGES + 1;
const BROAD_PAGE_END = 1000;
// 14/11 rankings-fr : classement Raider.io par royaume (13 groupes FR connectés), score global >= 3000.
// État durable dans data/mplus-activity/rankings-fr-tail-SEASON.json (privé HTTP, sauvegardé avec data/).
const RANKINGS_MIN_SCORE = 3000;
const RANKINGS_MAX_PAGES_PER_GROUP = 400;
const RANKINGS_TAIL_FILE = `rankings-fr-tail-${SEASON}.json`;
const RANKINGS_PROFILE_BUDGET = Math.min(700, parseCliFlag('--rankings-profile-budget', 700));
const RANKINGS_USER_AGENT = 'guez.io-leaderboard/1.0 (+https://guez.io)';
const SKIP_RANKINGS = process.argv.includes('--skip-rankings');
const MIN_MYTHIC_SCORE = parseCliFlag('--min-score', 0);
const ALL_SPECS_MIN_SCORE = allSpecsMinScore(SEASON);
const OTHER_SPECS_BOARD_ID = 'all-specs-other';
const ALL_SPECS_MERGED_FILE = 'full-leaderboard-all-specs-merged.json';
const { mergeAllSpecsPlayers, compareAllSpecsPlayers, playerKey: allSpecsPlayerKey } = require('../lib/leaderboard-lookup');
const { resolvePlayerRealmSlug } = require('../lib/realm-slug');
const EXPERIMENT_DIR = parseCliFlag('--experiment-dir', null);
const SKIP_TWITCH = process.argv.includes('--skip-twitch');
const SKIP_STATE_WRITE = process.argv.includes('--skip-state-write') || Boolean(EXPERIMENT_DIR);
const SKIP_RUNS = process.argv.includes('--skip-runs');
const FORCE_RUN = process.argv.includes('--force');

// Pack A: prevent overlapping hourly crons (runs often > 60 min).
const LOCK_PATH = path.join(__dirname, '../data/update-leaderboard.lock');

function pidIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLeaderboardLock() {
  try {
    const fd = fs.openSync(LOCK_PATH, 'wx');
    fs.writeFileSync(fd, String(process.pid));
    fs.closeSync(fd);
    return true;
  } catch {
    try {
      const pid = Number(String(fs.readFileSync(LOCK_PATH, 'utf8') || '').trim());
      if (Number.isInteger(pid) && pid > 0 && pidIsAlive(pid)) {
        return false;
      }
      fs.unlinkSync(LOCK_PATH);
      return acquireLeaderboardLock();
    } catch {
      return false;
    }
  }
}

function releaseLeaderboardLock() {
  try {
    const pid = Number(String(fs.readFileSync(LOCK_PATH, 'utf8') || '').trim());
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && pidIsAlive(pid)) {
      return;
    }
    fs.unlinkSync(LOCK_PATH);
  } catch {
    /* ignore */
  }
}

// Rate limiting for registered app (target safe 850/min/key to have headroom)
const RATE_LIMIT_PER_KEY = 850;
// 14/11 rankings-fr : plafond global 200/min (toutes requêtes Raider.io du cron confondues).
const RATE_LIMIT_PER_MIN = Math.min(200, RATE_LIMIT_PER_KEY * RIO_ACCESS_KEYS.length);
const RIO_REGISTERED_LIMIT_PER_MIN = 1000 * RIO_ACCESS_KEYS.length;
let apiCallsThisWindow = 0;
let windowStartTime = Date.now();

const apiBudget = {
  total: 0,
  runs: 0,
  profiles: 0,
  rankings: 0,
  profileCacheHits: 0,
  profileCacheMisses: 0,
  peakPerMin: 0,
  rateLimitWaits: 0,
  rateLimitWaitMs: 0
};

function resetApiBudget() {
  apiBudget.total = 0;
  apiBudget.runs = 0;
  apiBudget.profiles = 0;
  apiBudget.rankings = 0;
  apiBudget.profileCacheHits = 0;
  apiBudget.profileCacheMisses = 0;
  apiBudget.peakPerMin = 0;
  apiBudget.rateLimitWaits = 0;
  apiBudget.rateLimitWaitMs = 0;
  apiCallsThisWindow = 0;
  windowStartTime = Date.now();
}

function logApiBudget(runStartedAt, boardCount) {
  const elapsedSec = Math.max(1, Math.round((Date.now() - runStartedAt) / 1000));
  const avgPerMin = Math.round((apiBudget.total / elapsedSec) * 60);
  const savedProfiles = apiBudget.profileCacheHits;
  console.log('📊 [API BUDGET] Run complete');
  console.log(`   Boards: ${boardCount} | Duration: ${elapsedSec}s`);
  console.log(`   Total Raider.io calls: ${apiBudget.total} (runs: ${apiBudget.runs} | profiles: ${apiBudget.profiles} | rankings: ${apiBudget.rankings})`);
  console.log(`   Profile cache: ${savedProfiles} hits / ${apiBudget.profileCacheMisses} misses (${savedProfiles + apiBudget.profileCacheMisses} lookups)`);
  console.log(`   API keys: ${RIO_ACCESS_KEYS.length} | Throughput: peak ${apiBudget.peakPerMin}/${RATE_LIMIT_PER_MIN} per min (cap ${RIO_REGISTERED_LIMIT_PER_MIN}/min) | avg ~${avgPerMin}/min`);
  if (apiBudget.rateLimitWaits > 0) {
    console.log(`   Rate-limit pauses: ${apiBudget.rateLimitWaits} (${Math.round(apiBudget.rateLimitWaitMs / 1000)}s total)`);
  } else {
    console.log('   Rate-limit pauses: 0');
  }
}

// Sérialisation des créneaux : y compris les enrichissements Twitch concurrents.
let rioRequestSlots = Promise.resolve();
let nextRioRequestAt = 0;
async function rateLimitedDelayIfNeeded() {
  const slot = rioRequestSlots.then(async () => {
    const delay = Math.max(0, nextRioRequestAt - Date.now());
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    const now = Date.now();
    nextRioRequestAt = now + 310; // <= 194 départs/minute, tous appels confondus
    if (now - windowStartTime >= 60000) {
      apiCallsThisWindow = 0;
      windowStartTime = now;
    }
    apiCallsThisWindow++;
    apiBudget.peakPerMin = Math.max(apiBudget.peakPerMin, apiCallsThisWindow);
  });
  rioRequestSlots = slot.catch(() => {});
  return slot;
}

const DUNGEON_ABBR = {
  "Magisters' Terrace": "MT",
  "Maisara Caverns": "MC",
  "Algeth'ar Academy": "AA",
  "Pit of Saron": "POS",
  "Skyreach": "SR",
  "Nexus-Point Xenas": "NPX",
  "Seat of the Triumvirate": "SEAT",
  "Windrunner Spire": "WS",
  // Add more as needed from recent runs / cles style
};

// Load configs
const REGIONS = require('./config/regions');
const boardsMod = require('../config/boards');
const BOARDS = typeof boardsMod.getBoardsForSeason === 'function'
  ? boardsMod.getBoardsForSeason(SEASON)
  : boardsMod;
const { getDungeonAbbrMap } = require('../lib/dungeon-display');
const SEASON_DUNGEON_ABBR = getDungeonAbbrMap(SEASON);

function getRegionConfig(region) {
  const config = REGIONS[region];
  if (!config) {
    console.error(`Unknown region: ${region}`);
    process.exit(1);
  }
  return config;
}

const REGION = process.argv.includes('--region') 
  ? process.argv[process.argv.indexOf('--region') + 1] 
  : 'fr';

const regionConfig = getRegionConfig(REGION);
const {
  mergeExceptionKeys: mergeFrExceptionKeys,
  loadFrRegionExceptionSeeds
} = require('../lib/fr-region-exceptions');
const REGION_EXCEPTIONS = new Set(
  REGION === 'fr'
    ? mergeFrExceptionKeys(regionConfig.exceptions || [])
    : (regionConfig.exceptions || [])
);

// Raider.io realm slugs can include accents (e.g. confrérie-du-thorium). Match canonically so
// config entries without diacritics still match API slugs from run rosters.
function canonicalRealmSlug(realm) {
  return String(realm || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const REGION_REALM_API_SLUG = new Map();
for (const slug of regionConfig.realms) {
  REGION_REALM_API_SLUG.set(canonicalRealmSlug(slug), slug);
}
const REGION_REALMS_CANONICAL = new Set(REGION_REALM_API_SLUG.keys());

function isFrRealm(realmSlug) {
  return REGION_REALMS_CANONICAL.has(canonicalRealmSlug(realmSlug));
}

function resolveApiRealmSlug(realmSlugOrName) {
  const canonical = canonicalRealmSlug(realmSlugOrName);
  return REGION_REALM_API_SLUG.get(canonical) || String(realmSlugOrName || '').toLowerCase();
}

// Classement public FR : royaume FR ou exception officielle (config + admin), jamais une simple liste de suivi.
function isPublicFrEligible(name, realmSlug) {
  if (!name || !realmSlug) return false;
  const slug = resolveApiRealmSlug(realmSlug);
  if (isFrRealm(slug)) return true;
  return REGION_EXCEPTIONS.has(`${normalizeName(name)}-${canonicalRealmSlug(slug)}`);
}

// Supplemental seeds: players known to be active mains on FR realms for these boards (esp. tanks/Brewmasters)
// but whose recent M+ runs may not surface in the first N pages of the Raider.io /mythic-plus/runs listings
// (e.g. keys around +20-22 while top pages are dominated by +23+ world keys).
// Once added via seed, the carry-over logic will keep them in future runs as long as they maintain a >0 score
// in the board's category (tank/healer/dps) even if they log out on another spec.
const SUPPLEMENTAL_SEEDS_STATIC = [
  { name: "Epiroul", realm: "hyjal", boards: ["monk-tank"] },
  { name: "Oupsïtv", realm: "confrérie-du-thorium", boards: ["shaman-heal"] },
  { name: "Héléna", realm: "ravencrest", boards: ["shaman-heal"] }, // FR sur serveur EN
  { name: "Razhäg", realm: "draenor", boards: ["monk-heal"] }, // FR sur serveur DE
  { name: "Razhag", realm: "draenor", boards: ["paladin-holy"] }, // FR sur serveur EN (marquee razhagtw)
  { name: "Azgarok", realm: "tarren-mill", boards: ["mage-arcane"] }, // FR sur serveur EN (marquee azgarok)
  { name: "Kolle", realm: "khaz-modan", boards: ["dk-blood"] }, // marquee rouge_treize
  { name: "Astralâya", realm: "dalaran", boards: ["dk-blood"] }, // marquee astralaya
  { name: "Magélius", realm: "hyjal", boards: ["mage-arcane"] }, // marquee boubou_xe
  { name: "Ønoo", realm: "hyjal", boards: ["dk-blood"] }, // marquee oonolive
  { name: "Gromleboeuf", realm: "hyjal", boards: ["dk-blood"] }, // marquee gromaya
  { name: "Yursh", realm: "sylvanas", boards: ["monk-heal"] }, // FR sur serveur EN (REGION_EXCEPTIONS)
  { name: "Xursh", realm: "sylvanas", boards: ["paladin-holy"] }, // FR sur serveur EN (REGION_EXCEPTIONS)
  { name: "Dkavc", realm: "hyjal", boards: ["dk-unholy"] },
  { name: "Nirï", realm: "suramar", boards: ["monk-heal"] },
  { name: "Tomthxx", realm: "hyjal", boards: ["dk-unholy"] },
  { name: "Tomthxtv", realm: "archimonde", boards: ["dh-devourer"] },
  { name: "Manla", realm: "suramar", boards: [] },
  { name: "Orudine", realm: "khaz-modan", boards: [] },
  { name: "Sarià", realm: "hyjal", boards: [] },
  { name: "Schkaia", realm: "kirin-tor", boards: ["monk-heal"] },
  { name: "Nirinäla", realm: "suramar", boards: ["druid-tank"] },
  { name: "Nabnila", realm: "ysondre", boards: [] },
  { name: "Dalaïnila", realm: "sargeras", boards: ["monk-heal"] },
  { name: "Melíaná", realm: "hyjal", boards: ["hunter-all"] },
  { name: "Yänkwild", realm: "hyjal", boards: [] }, // Druid resto score (logged Guardian)
  { name: "Flyermonk", realm: "hyjal", boards: ["monk-tank"] },
  { name: "Flyerwïng", realm: "hyjal", boards: [] }, // Paladin Protection
  { name: "Frøøster", realm: "dalaran", boards: ["mage-arcane"] },
  { name: "Lalwena", realm: "krasus", boards: ["mage-arcane"] }, // streamer Twitch lalwena — absent du scan runs + trou search-advanced RIO
  { name: "Louveaytchou", realm: "hyjal", boards: ["mage-frost"] }, // streamer Twitch huskaxs — score < 3000 gate discovery
  { name: "Aseylia", realm: "hyjal", boards: ["druid-resto"] }, // streamer Twitch aseylia — score < 3000, Twitch non lié RIO
  { name: "Aseylïa", realm: "hyjal", boards: ["evoker-pres"] }, // alt Evoker Pres, même Twitch aseylia
  { name: "Kohâku", realm: "dalaran", boards: ["evoker-aug"] }, // clés max +15, le scan runs s'arrête à +19
  // Add more known FR mains here if their runs are not surfaced in /mythic-plus/runs scans.
];

// Dynamic seeds from discover-fr-streamers.js (Raider.io FR live streamers, score >= 3000)
function loadDynamicFrStreamerSeeds() {
  try {
    const { loadDiscoveredSeeds } = require('../lib/rio-fr-streaming');
    return loadDiscoveredSeeds(path.join(__dirname, '..'));
  } catch (err) {
    console.warn(`   [SEEDS] discovered-fr-streamers load skipped: ${err.message}`);
    return [];
  }
}

function mergeSupplementalSeeds(staticSeeds, dynamicSeeds) {
  const byKey = new Map();
  const add = (seed) => {
    if (!seed?.name || !seed?.realm) return;
    const key = `${String(seed.name).toLowerCase()}-${String(seed.realm).toLowerCase()}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        name: seed.name,
        realm: seed.realm,
        boards: Array.isArray(seed.boards) ? [...seed.boards] : []
      });
      return;
    }
    // Union boards; empty boards means other-only and wins only if both empty
    const boards = new Set([...(prev.boards || []), ...(seed.boards || [])]);
    prev.boards = [...boards];
  };
  for (const s of staticSeeds) add(s);
  for (const s of dynamicSeeds) add(s);
  return [...byKey.values()];
}

const SUPPLEMENTAL_SEEDS = mergeSupplementalSeeds(
  mergeSupplementalSeeds(SUPPLEMENTAL_SEEDS_STATIC, loadDynamicFrStreamerSeeds()),
  REGION === 'fr' ? loadFrRegionExceptionSeeds() : []
);

// Profile match functions
function isMonkBrewmasterProfile(profile) {
  return profile?.class === "Monk" && profile?.active_spec_name === "Brewmaster";
}
function isMonkMistweaverProfile(profile) {
  return profile?.class === "Monk" && profile?.active_spec_name === "Mistweaver";
}
function isDruidGuardianProfile(profile) {
  return profile?.class === "Druid" && profile?.active_spec_name === "Guardian";
}
function isDemonHunterDevourerProfile(profile) {
  return profile?.class === "Demon Hunter" && profile?.active_spec_name === "Devourer";
}
function isDemonHunterVengeanceProfile(profile) {
  return profile?.class === "Demon Hunter" && profile?.active_spec_name === "Vengeance";
}
function isDeathKnightBloodProfile(profile) {
  return profile?.class === "Death Knight" && profile?.active_spec_name === "Blood";
}
function isPaladinProtProfile(profile) {
  return profile?.class === "Paladin" && profile?.active_spec_name === "Protection";
}
function isPaladinHolyProfile(profile) {
  return profile?.class === "Paladin" && profile?.active_spec_name === "Holy";
}
function isWarriorArmsProfile(profile) {
  return profile?.class === "Warrior" && profile?.active_spec_name === "Arms";
}
function isWarriorFuryProfile(profile) {
  return profile?.class === "Warrior" && profile?.active_spec_name === "Fury";
}
function isWarriorProtectionProfile(profile) {
  return profile?.class === "Warrior" && profile?.active_spec_name === "Protection";
}
function isDruidRestoProfile(profile) {
  return profile?.class === "Druid" && profile?.active_spec_name === "Restoration";
}
function isHunterBeastMasteryProfile(profile) {
  return profile?.class === "Hunter" && profile?.active_spec_name === "Beast Mastery";
}
function isHunterMarksmanshipProfile(profile) {
  return profile?.class === "Hunter" && profile?.active_spec_name === "Marksmanship";
}
function isHunterSurvivalProfile(profile) {
  return profile?.class === "Hunter" && profile?.active_spec_name === "Survival";
}
function isDemonHunterHavocProfile(profile) {
  return profile?.class === "Demon Hunter" && profile?.active_spec_name === "Havoc";
}
function isDruidBalanceProfile(profile) {
  return profile?.class === "Druid" && profile?.active_spec_name === "Balance";
}
function isShamanEleProfile(profile) {
  return profile?.class === "Shaman" && profile?.active_spec_name === "Elemental";
}
function isRogueSubtletyProfile(profile) {
  return profile?.class === "Rogue" && profile?.active_spec_name === "Subtlety";
}
function isRogueOutlawProfile(profile) {
  return profile?.class === "Rogue" && profile?.active_spec_name === "Outlaw";
}
function isRogueAssassinationProfile(profile) {
  return profile?.class === "Rogue" && profile?.active_spec_name === "Assassination";
}
function isShamanEnhProfile(profile) {
  return profile?.class === "Shaman" && profile?.active_spec_name === "Enhancement";
}
function isMonkWindwalkerProfile(profile) {
  return profile?.class === "Monk" && profile?.active_spec_name === "Windwalker";
}
function isDeathKnightUnholyProfile(profile) {
  return profile?.class === "Death Knight" && profile?.active_spec_name === "Unholy";
}
function isDeathKnightFrostProfile(profile) {
  return profile?.class === "Death Knight" && profile?.active_spec_name === "Frost";
}
function isEvokerAugProfile(profile) {
  return profile?.class === "Evoker" && profile?.active_spec_name === "Augmentation";
}
function isEvokerDevastationProfile(profile) {
  return profile?.class === "Evoker" && profile?.active_spec_name === "Devastation";
}
function isEvokerPreservationProfile(profile) {
  return profile?.class === "Evoker" && profile?.active_spec_name === "Preservation";
}
function isShamanRestoProfile(profile) {
  return profile?.class === "Shaman" && profile?.active_spec_name === "Restoration";
}
function isWarriorProfile(profile) {
  return profile?.class === "Warrior";
}
function isDruidFeralProfile(profile) {
  return profile?.class === "Druid" && profile?.active_spec_name === "Feral";
}
function isRogueProfile(profile) {
  return profile?.class === "Rogue";
}
function isHunterProfile(profile) {
  return profile?.class === "Hunter";
}
function isPaladinRetProfile(profile) {
  return profile?.class === "Paladin" && profile?.active_spec_name === "Retribution";
}
function isMageArcaneProfile(profile) {
  return profile?.class === "Mage" && profile?.active_spec_name === "Arcane";
}
function isMageFireProfile(profile) {
  return profile?.class === "Mage" && profile?.active_spec_name === "Fire";
}
function isMageFrostProfile(profile) {
  return profile?.class === "Mage" && profile?.active_spec_name === "Frost";
}
function isWarlockAfflictionProfile(profile) {
  return profile?.class === "Warlock" && profile?.active_spec_name === "Affliction";
}
function isWarlockDemonologyProfile(profile) {
  return profile?.class === "Warlock" && profile?.active_spec_name === "Demonology";
}
function isWarlockDestructionProfile(profile) {
  return profile?.class === "Warlock" && profile?.active_spec_name === "Destruction";
}
function isPriestDisciplineProfile(profile) {
  return profile?.class === "Priest" && profile?.active_spec_name === "Discipline";
}
function isPriestHolyProfile(profile) {
  return profile?.class === "Priest" && profile?.active_spec_name === "Holy";
}
function isPriestShadowProfile(profile) {
  return profile?.class === "Priest" && profile?.active_spec_name === "Shadow";
}

const ROGUE_SPEC_IDS = [259, 260, 261];
const HUNTER_SPEC_IDS = [253, 254, 255];
const WARRIOR_SPEC_IDS = [71, 72];

// Raider.io stores per-spec scores as spec_0, spec_1… within each class (not WoW spec IDs).
const WOW_SPEC_SCORE_KEY = {
  102: 'spec_0', 103: 'spec_1', 104: 'spec_2', 105: 'spec_3', // Druid
  71: 'spec_0', 72: 'spec_1', 73: 'spec_2', // Warrior
  259: 'spec_0', 260: 'spec_1', 261: 'spec_2', // Rogue
  262: 'spec_0', 263: 'spec_1', 264: 'spec_2', // Shaman
  253: 'spec_0', 254: 'spec_1', 255: 'spec_2', // Hunter
  65: 'spec_0', 66: 'spec_1', 70: 'spec_2', // Paladin
  577: 'spec_0', 581: 'spec_1', 1480: 'spec_2', // Demon Hunter
  250: 'spec_0', 251: 'spec_1', 252: 'spec_2', // Death Knight
  // Monk: RIO spec_N follows Brew / Mistweaver / Windwalker, not wow spec-id order
  // (268 Brew, 269 WW, 270 MW). spec_1 is healer/MW, spec_2 is dps/WW.
  268: 'spec_0', 270: 'spec_1', 269: 'spec_2', // Monk
  62: 'spec_0', 63: 'spec_1', 64: 'spec_2', // Mage
  265: 'spec_0', 266: 'spec_1', 267: 'spec_2', // Warlock
  256: 'spec_0', 257: 'spec_1', 258: 'spec_2', // Priest
  // Evoker: RIO spec_N = Devastation / Preservation / Augmentation (not wow-id order)
  1467: 'spec_0', 1468: 'spec_1', 1473: 'spec_2'
};

const SPEC_META = {
  264: { name: "Restoration", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-restoration-class-icon.webp" },
  71: { name: "Arms", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-arms-class-icon.webp" },
  72: { name: "Fury", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-fury-class-icon.webp" },
  103: { name: "Feral", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-feral-class-icon.webp" },
  259: { name: "Assassination", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-assassination-class-icon.webp" },
  260: { name: "Outlaw", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-outlaw-class-icon.webp" },
  261: { name: "Subtlety", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/rogue-subtlety-class-icon.webp" },
  253: { name: "Beast Mastery", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-beast-mastery-class-icon.webp" },
  254: { name: "Marksmanship", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-marksmanship-class-icon.webp" },
  255: { name: "Survival", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/hunter-survival-class-icon.webp" },
  70: { name: "Retribution", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-retribution-class-icon.webp" },
  62: { name: "Arcane", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-arcane-class-icon.webp" },
  63: { name: "Fire", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-fire-class-icon.webp" },
  64: { name: "Frost", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/mage-frost-class-icon.webp" },
  265: { name: "Affliction", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-affliction-class-icon.webp" },
  266: { name: "Demonology", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-demonology-class-icon.webp" },
  267: { name: "Destruction", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warlock-destruction-class-icon.webp" },
  256: { name: "Discipline", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-discipline-class-icon.webp" },
  257: { name: "Holy", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-holy-class-icon.webp" },
  258: { name: "Shadow", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/priest-shadow-class-icon.webp" },
  102: { name: "Balance", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-balance-class-icon.webp" },
  104: { name: "Guardian", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-guardian-class-icon.webp" },
  105: { name: "Restoration", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/druid-restoration-class-icon.webp" },
  73: { name: "Protection", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/warrior-protection-class-icon.webp" },
  250: { name: "Blood", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-blood-class-icon.webp" },
  251: { name: "Frost", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-frost-class-icon.webp" },
  252: { name: "Unholy", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/death-knight-unholy-class-icon.webp" },
  262: { name: "Elemental", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-elemental-class-icon.webp" },
  263: { name: "Enhancement", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/shaman-enhancement-class-icon.webp" },
  65: { name: "Holy", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-holy-class-icon.webp" },
  66: { name: "Protection", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/paladin-protection-class-icon.webp" },
  577: { name: "Havoc", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-havoc-class-icon.webp" },
  581: { name: "Vengeance", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-vengeance-class-icon.webp" },
  1480: { name: "Devourer", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/demon-hunter-devourer-class-icon.webp" },
  268: { name: "Brewmaster", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-brewmaster-class-icon.webp" },
  269: { name: "Windwalker", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-windwalker-class-icon.webp" },
  270: { name: "Mistweaver", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-mistweaver-class-icon.webp" },
  1467: { name: "Devastation", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-devastation-class-icon.webp" },
  1468: { name: "Preservation", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-preservation-class-icon.webp" },
  1473: { name: "Augmentation", icon: "https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-augmentation-class-icon.webp" }
};

const CLASS_SPEC_IDS = {
  Druid: [102, 103, 104, 105],
  Warrior: [71, 72, 73],
  Rogue: [259, 260, 261],
  Shaman: [262, 263, 264],
  Hunter: [253, 254, 255],
  Paladin: [65, 66, 70],
  'Demon Hunter': [577, 581, 1480],
  'Death Knight': [250, 251, 252],
  Mage: [62, 63, 64],
  Warlock: [265, 266, 267],
  Priest: [256, 257, 258],
  Evoker: [1467, 1468, 1473]
};

const CLASS_ROLE_SPECS = {
  Monk: [
    { specId: 268, scoreField: 'tank', name: 'Brewmaster', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-brewmaster-class-icon.webp' },
    { specId: 270, scoreField: 'healer', name: 'Mistweaver', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-mistweaver-class-icon.webp' },
    { specId: 269, scoreField: 'dps', name: 'Windwalker', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/monk-windwalker-class-icon.webp' }
  ],
  Evoker: [
    { specId: 1473, scoreField: 'dps', name: 'Augmentation', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-augmentation-class-icon.webp' },
    { specId: 1467, scoreField: 'dps', name: 'Devastation', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-devastation-class-icon.webp' },
    { specId: 1468, scoreField: 'healer', name: 'Preservation', icon: 'https://assets-ng.maxroll.gg/images/wow/build-guides/class-icons/evoker-preservation-class-icon.webp' }
  ]
};

const PROFILE_MATCHERS = {
  isMonkBrewmasterProfile,
  isMonkMistweaverProfile,
  isDruidGuardianProfile,
  isDemonHunterDevourerProfile,
  isDemonHunterVengeanceProfile,
  isDeathKnightBloodProfile,
  isDeathKnightUnholyProfile,
  isDeathKnightFrostProfile,
  isPaladinProtProfile,
  isPaladinHolyProfile,
  isWarriorArmsProfile,
  isWarriorFuryProfile,
  isWarriorProtectionProfile,
  isDruidRestoProfile,
  isHunterBeastMasteryProfile,
  isHunterMarksmanshipProfile,
  isHunterSurvivalProfile,
  isDemonHunterHavocProfile,
  isDruidBalanceProfile,
  isShamanEleProfile,
  isRogueSubtletyProfile,
  isRogueOutlawProfile,
  isRogueAssassinationProfile,
  isShamanEnhProfile,
  isMonkWindwalkerProfile,
  isEvokerAugProfile,
  isEvokerDevastationProfile,
  isEvokerPreservationProfile,
  isShamanRestoProfile,
  isWarriorProfile,
  isDruidFeralProfile,
  isRogueProfile,
  isHunterProfile,
  isPaladinRetProfile,
  isMageArcaneProfile,
  isMageFireProfile,
  isMageFrostProfile,
  isWarlockAfflictionProfile,
  isWarlockDemonologyProfile,
  isWarlockDestructionProfile,
  isPriestDisciplineProfile,
  isPriestHolyProfile,
  isPriestShadowProfile
};

function getSpecRegionRank(profile, specId) {
  return profile?.mythic_plus_ranks?.[`spec_${specId}`]?.region || 0;
}

function extractSpecScore(seasonData, specId) {
  const key = WOW_SPEC_SCORE_KEY[specId];
  if (!key || !seasonData) return 0;
  const scores = seasonData.scores || {};
  return scores[key] || 0;
}

function isPrimarySpecByScore(seasonData, specId, siblingSpecIds = []) {
  const score = extractSpecScore(seasonData, specId);
  if (score <= 0) return false;
  for (const sib of siblingSpecIds) {
    const sibScore = extractSpecScore(seasonData, sib);
    if (sibScore > score) return false;
  }
  return true;
}

function resolveBestClassSpec(profile, specIds) {
  const seasonData = pickSeasonData(profile);
  if (!seasonData) return null;

  let best = null;
  for (const specId of specIds) {
    const specScore = extractSpecScore(seasonData, specId);
    if (specScore < MIN_MYTHIC_SCORE) continue;
    if (!best || specScore > best.score) {
      const regionRank = getSpecRegionRank(profile, specId);
      best = { specId, regionRank, score: specScore, ...SPEC_META[specId] };
    }
  }
  return best;
}

function matchesBoardClass(profile, board) {
  return profile?.class === board.className;
}

function evaluateBoardProfile(profile, board) {
  const seasonData = pickSeasonData(profile);
  if (!seasonData) return null;

  if (!matchesBoardClass(profile, board)) return null;

  // S1 Brewmaster: any tank score (logout on WW). S2 uses specId 268 + siblings.
  if (board.id === 'monk-tank' && !board.specId) {
    const score = extractStrictScore(seasonData, board.scoreField);
    if (score < MIN_MYTHIC_SCORE) return null;
    return {
      score,
      regionRank: extractRegionRank(profile, board.rankKey)
    };
  }

  if (board.rogueAll || board.hunterAll || board.warriorAll) {
    const specIds = board.rogueAll ? ROGUE_SPEC_IDS : board.hunterAll ? HUNTER_SPEC_IDS : WARRIOR_SPEC_IDS;
    const classSpec = resolveBestClassSpec(profile, specIds);
    if (!classSpec) return null;
    return {
      score: classSpec.score,
      regionRank: extractRegionRank(profile, `spec_${classSpec.specId}`) || classSpec.regionRank,
      spec_name: classSpec.name,
      spec_icon: classSpec.icon
    };
  }

  if (board.specId) {
    // Spec boards qualify on highest spec score only (ignore EU spec rank comparisons).
    if (!isPrimarySpecByScore(seasonData, board.specId, board.siblingSpecIds || [])) return null;
    const score = extractSpecScore(seasonData, board.specId);
    if (score < MIN_MYTHIC_SCORE) return null;
    const meta = SPEC_META[board.specId] || {};
    return {
      score,
      regionRank: extractRegionRank(profile, board.rankKey),
      spec_name: meta.name,
      spec_icon: meta.icon
    };
  }

  const score = extractStrictScore(seasonData, board.scoreField);
  if (score <= 0 || score < MIN_MYTHIC_SCORE) return null;
  return {
    score,
    regionRank: extractRegionRank(profile, board.rankKey)
  };
}

function buildRecentDungeons(profile) {
  if (Array.isArray(profile?._rankingsRecentDungeons)) return [...profile._rankingsRecentDungeons];
  return (profile?.mythic_plus_recent_runs || [])
    .map(r => {
      const dun = r.dungeon?.name || r.dungeon || '';
      const lvl = r.mythic_level || r.level || '?';
      const abbr = SEASON_DUNGEON_ABBR[dun] || DUNGEON_ABBR[dun] || dun;
      return `+${lvl} ${abbr}`;
    })
    .filter(Boolean)
    .slice(0, 5);
}

function qualifiesAnyTrackedBoard(profile, leaderboards) {
  for (const board of leaderboards) {
    const evaluated = evaluateBoardProfile(profile, board);
    if (!evaluated || evaluated.score <= 0) continue;
    if (board.id === 'monk-tank' || board.specId || board.rogueAll || board.hunterAll || board.warriorAll) {
      return true;
    }
    if (board.profileMatch?.(profile)) return true;
  }
  return false;
}

function evaluateOtherSpecProfile(profile) {
  const seasonData = pickSeasonData(profile);
  if (!seasonData) return null;

  const className = profile?.class;
  let best = null;

  const specIds = CLASS_SPEC_IDS[className];
  if (specIds) {
    for (const specId of specIds) {
      const specScore = extractSpecScore(seasonData, specId);
      if (specScore < ALL_SPECS_MIN_SCORE) continue;
      if (!best || specScore > best.score) {
        const meta = SPEC_META[specId] || {};
        best = {
          score: specScore,
          regionRank: getSpecRegionRank(profile, specId),
          spec_name: meta.name,
          spec_icon: meta.icon
        };
      }
    }
  }

  const roleSpecs = CLASS_ROLE_SPECS[className];
  if (roleSpecs) {
    for (const spec of roleSpecs) {
      const specScore = extractStrictScore(seasonData, spec.scoreField);
      if (specScore < ALL_SPECS_MIN_SCORE) continue;
      if (!best || specScore > best.score) {
        best = {
          score: specScore,
          regionRank: extractRegionRank(profile, `spec_${spec.specId}`),
          spec_name: spec.name,
          spec_icon: spec.icon
        };
      }
    }
  }

  const overall = Number(seasonData.scores?.all) || 0;
  if (overall >= ALL_SPECS_MIN_SCORE && (!best || overall > best.score)) {
    return {
      score: overall,
      regionRank: best?.regionRank || extractRegionRank(profile, 'class_healer') || extractGlobalEuRank(profile),
      spec_name: best?.spec_name || profile?.active_spec_name || null,
      spec_icon: best?.spec_icon || null
    };
  }
  if (best && overall > best.score) {
    best.score = overall;
  }
  return best;
}

function upsertOtherSpecPlayer(state, uniqueKey, profile, displayName, realmSlug, realmName) {
  const evaluated = evaluateOtherSpecProfile(profile);
  if (!evaluated) return false;

  const { score, regionRank, spec_name, spec_icon } = evaluated;
  const entry = {
    rank: 0,
    name: displayName,
    realm: realmName,
    realmSlug,
    score,
    regionRank,
    euRank: extractGlobalEuRank(profile),
    delta: 0,
    lastRegionRank: 0,
    profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(displayName)}?season=${SEASON}`,
    recent_dungeons: buildRecentDungeons(profile),
    spec_name,
    spec_icon,
    scoreAll: extractOverallScore(profile)
  };

  upsertPlayer(state.players, uniqueKey, entry);
  return true;
}

const TRACKED_FRIENDS = [
  { name: 'Séquøiâ', realm: 'hyjal' },
  { name: 'Guezio', realm: 'voljin' },
  { name: 'Akyria', realm: 'hyjal' },
  { name: 'Epiroul', realm: 'hyjal' },
  { name: 'Biløute', realm: 'hyjal' },
  { name: 'Epipotato', realm: 'hyjal' }
];

function loadInternalProfileCandidates() {
  const candidates = [];
  const seen = new Set();
  const add = (name, realm, source) => {
    if (!name || !realm) return;
    const slug = resolveApiRealmSlug(realm);
    const key = `${normalizeName(name)}-${canonicalRealmSlug(slug)}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ name, realm: slug, source });
  };

  for (const seed of SUPPLEMENTAL_SEEDS) add(seed.name, seed.realm, 'seed');
  for (const friend of TRACKED_FRIENDS) add(friend.name, friend.realm, 'recent-keys');

  try {
    const Database = require('better-sqlite3');
    const sqlite = new Database(path.join(__dirname, '../data/users.db'), { readonly: true });
    for (const row of sqlite.prepare('SELECT name, realm_slug FROM user_tracked_characters').all()) {
      add(row.name, row.realm_slug, 'watchlist');
    }
    for (const row of sqlite.prepare('SELECT name, realm_slug FROM user_favorite_players').all()) {
      add(row.name, row.realm_slug, 'favorite');
    }
    sqlite.close();
    const siteDb = require('../server/db');
    for (const row of siteDb.getAllVerifiedCharacters()) {
      add(row.name, row.realm_slug, 'verified');
    }
  } catch (err) {
    console.warn(`   [INTERNAL] DB sources skipped: ${err.message}`);
  }

  const twitchCachePath = path.join(__dirname, '../data/twitch-profiles-cache.json');
  if (fs.existsSync(twitchCachePath)) {
    const cache = JSON.parse(fs.readFileSync(twitchCachePath, 'utf8'));
    for (const cacheKey of Object.keys(cache)) {
      const idx = cacheKey.lastIndexOf('-');
      if (idx <= 0) continue;
      add(cacheKey.slice(0, idx), cacheKey.slice(idx + 1), 'twitch-cache');
    }
  }

  return candidates;
}

function evaluateBestAllSpecsProfile(profile, leaderboards) {
  let best = null;
  for (const board of leaderboards) {
    const hit = evaluateBoardProfile(profile, board);
    if (!hit || hit.score < ALL_SPECS_MIN_SCORE) continue;
    if (!best || hit.score > best.score) {
      best = {
        score: hit.score,
        regionRank: hit.regionRank,
        spec_name: hit.spec_name,
        spec_icon: hit.spec_icon,
        boardId: board.id
      };
    }
  }
  const other = evaluateOtherSpecProfile(profile);
  if (other && other.score >= ALL_SPECS_MIN_SCORE && (!best || other.score > best.score)) {
    best = {
      score: other.score,
      regionRank: other.regionRank,
      spec_name: other.spec_name,
      spec_icon: other.spec_icon,
      boardId: OTHER_SPECS_BOARD_ID
    };
  }
  return best;
}

function buildMergedRowFromProfile(profile, displayName, realmSlug, realmName, boardId, evaluated) {
  return {
    rank: 0,
    name: displayName,
    realm: realmName,
    score: extractOverallScore(profile) || evaluated.score,
    regionRank: evaluated.regionRank,
    euRank: extractGlobalEuRank(profile),
    delta: 0,
    profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(displayName)}?season=${SEASON}`,
    recent_dungeons: buildRecentDungeons(profile),
    spec_name: evaluated.spec_name,
    spec_icon: evaluated.spec_icon,
    boardId
  };
}

async function processInternalProfileCandidate(candidate, leaderboards, boardState, otherSpecState) {
  const realmSlug = resolveApiRealmSlug(candidate.realm);
  const regionKey = `${normalizeName(candidate.name)}-${canonicalRealmSlug(realmSlug)}`;
  if (!isFrRealm(realmSlug) && !REGION_EXCEPTIONS.has(regionKey)) return false;

  const profile = await getCachedProfile({ name: candidate.name }, realmSlug);
  if (!profile) return false;

  const uniqueKey = getRankKey(candidate.name, realmSlug);
  const displayName = cleanDisplayName(profile.name || candidate.name);
  const realmName = profile.realm || candidate.realm;
  let added = false;

  for (const board of leaderboards) {
    const state = boardState[board.id];
    if (upsertBoardPlayer(state, board, uniqueKey, profile, displayName, realmSlug, realmName)) {
      added = true;
    }
  }

  if (!qualifiesAnyTrackedBoard(profile, leaderboards)) {
    if (upsertOtherSpecPlayer(otherSpecState, uniqueKey, profile, displayName, realmSlug, realmName)) {
      added = true;
    }
  }

  return added;
}

async function runInternalProfileDiscoveryPass(leaderboards, boardState, otherSpecState) {
  const candidates = loadInternalProfileCandidates();
  console.log(`🔎 Internal profile discovery (${candidates.length} candidates)...`);
  let added = 0;
  let checked = 0;
  for (const candidate of candidates) {
    if (await processInternalProfileCandidate(candidate, leaderboards, boardState, otherSpecState)) {
      added += 1;
    }
    checked += 1;
    if (checked % 50 === 0) {
      console.log(`   [INTERNAL] ${checked}/${candidates.length} checked · ${added} newly qualified`);
    }
    await new Promise((r) => setTimeout(r, 5));
  }
  console.log(`   [INTERNAL] Done: ${added} newly qualified from ${candidates.length} profile lookups`);
}

async function exportAllSpecsMergedLeaderboard({
  rootDir,
  dataDir,
  carryDataDir,
  leaderboards
}) {
  let merged = mergeAllSpecsPlayers(rootDir, leaderboards);
  const mergedByKey = new Map(
    merged.map((row) => [allSpecsPlayerKey(row.name, row.realm), row])
  );

  const prevMerged = loadJson(path.join(carryDataDir, ALL_SPECS_MERGED_FILE), []);
  let carried = 0;
  for (const prev of prevMerged) {
    const key = allSpecsPlayerKey(prev.name, prev.realm);
    if (mergedByKey.has(key)) continue;

    const slug = resolveApiRealmSlug(prev.realmSlug || prev.realm || '');
    const regionKey = `${normalizeName(prev.name)}-${canonicalRealmSlug(slug)}`;
    if (!isFrRealm(slug) && !REGION_EXCEPTIONS.has(regionKey)) continue;
    if (!slug) continue;

    const profile = await getCachedProfile({ name: prev.name }, slug);
    if (!profile && retainPrivateCarriedPlayer(mergedByKey, key, prev, slug)) {
      carried += 1;
      continue;
    }
    if (!profile) continue;

    const evaluated = evaluateBestAllSpecsProfile(profile, leaderboards);
    if (!evaluated) continue;

    const row = buildMergedRowFromProfile(
      profile,
      cleanDisplayName(profile.name || prev.name),
      slug,
      profile.realm || prev.realm,
      evaluated.boardId,
      evaluated
    );
    mergedByKey.set(key, row);
    carried += 1;
  }

  merged = Array.from(mergedByKey.values()).sort(compareAllSpecsPlayers);
  merged.forEach((player, index) => {
    player.rank = index + 1;
  });

  const payload = merged.map((entry) => {
    const row = {
      rank: entry.rank,
      name: entry.name,
      realm: entry.realm,
      score: entry.score,
      regionRank: entry.regionRank,
      euRank: entry.euRank,
      delta: entry.delta || 0,
      profile_url: entry.profile_url,
      recent_dungeons: entry.recent_dungeons || [],
      boardId: entry.boardId || entry.board_id || null
    };
    if (entry.spec_name) row.spec_name = entry.spec_name;
    if (entry.spec_icon) row.spec_icon = entry.spec_icon;
    return row;
  });

  fs.writeFileSync(path.join(dataDir, ALL_SPECS_MERGED_FILE), JSON.stringify(payload));
  if (REGION === 'fr' && !EXPERIMENT_DIR) {
    fs.writeFileSync(path.join(rootDir, ALL_SPECS_MERGED_FILE), JSON.stringify(payload));
  }
  console.log(`✅ ${REGION} ALL SPECS merged : ${payload.length} joueurs (carry +${carried} from previous merged)`);
}

async function processRegionRosterMember(member, leaderboards, boardState, otherSpecState) {
  const char = member.character;
  if (!char?.realm?.slug) return;

  const realmSlug = char.realm.slug.toLowerCase();
  const playerKey = `${normalizeName(char.name)}-${canonicalRealmSlug(realmSlug)}`;
  const isInRegion = isFrRealm(realmSlug) || REGION_EXCEPTIONS.has(playerKey);
  if (!isInRegion) return;

  const uniqueKey = getUniqueKey(char);
  let profile = null;
  let profileFetched = false;
  const ensureProfile = async () => {
    if (profileFetched) return profile;
    profileFetched = true;
    profile = await getCachedProfile(char, realmSlug);
    return profile;
  };

  for (const board of leaderboards) {
    if (!matchesBoard(member, board)) continue;

    const state = boardState[board.id];
    if (state.players.has(uniqueKey)) continue;

    const fetchedProfile = await ensureProfile();
    if (!fetchedProfile) continue;

    upsertBoardPlayer(
      state,
      board,
      uniqueKey,
      fetchedProfile,
      cleanDisplayName(char.name),
      realmSlug,
      char.realm.name
    );
  }

  if (otherSpecState.players.has(uniqueKey)) return;

  const fetchedProfile = await ensureProfile();
  if (!fetchedProfile) return;
  if (qualifiesAnyTrackedBoard(fetchedProfile, leaderboards)) return;

  upsertOtherSpecPlayer(
    otherSpecState,
    uniqueKey,
    fetchedProfile,
    cleanDisplayName(char.name),
    realmSlug,
    char.realm.name
  );
}

function upsertBoardPlayer(state, board, uniqueKey, profile, displayName, realmSlug, realmName) {
  const evaluated = evaluateBoardProfile(profile, board);
  if (!evaluated) return false;

  const { score, regionRank, spec_name, spec_icon } = evaluated;
  const baseToday = state.scoresAt8am[uniqueKey] || state.lastKnownScores[uniqueKey] || score;
  const gainedToday = Math.round(score - baseToday);
  if (gainedToday > 0) {
    state.dailyGain[uniqueKey] = gainedToday;
  }

  const entry = {
    rank: 0,
    name: displayName,
    realm: realmName,
    realmSlug: realmSlug,
    score,
    regionRank,
    euRank: extractGlobalEuRank(profile),
    delta: state.dailyGain[uniqueKey] || 0,
    lastRegionRank: state.lastRanks[uniqueKey]?.region || 0,
    profile_url: `https://raider.io/characters/eu/${realmSlug}/${encodeURIComponent(displayName)}?season=${SEASON}`,
    recent_dungeons: buildRecentDungeons(profile),
    scoreAll: extractOverallScore(profile)
  };
  if (spec_name) entry.spec_name = spec_name;
  if (spec_icon) entry.spec_icon = spec_icon;

  upsertPlayer(state.players, uniqueKey, entry);
  state.lastKnownScores[uniqueKey] = score;
  return true;
}

function normalizeRealm(realm) {
  return canonicalRealmSlug(realm);
}
function normalizeName(name) {
  return name.replace(/-\d+$/, '').toLowerCase().trim();
}
function cleanDisplayName(name) {
  return name.replace(/-\d+$/, '');
}
function getUniqueKey(char) {
  // Always use name + normalized realm for dedup key, to avoid duplicates across collection and carry-over
  const realmName = char.realm ? char.realm.name : (char.realmSlug || '');
  return getRankKey(char.name, realmName);
}
function getRankKey(name, realm) {
  return `${normalizeName(name)}-${normalizeRealm(realm)}`;
}

// Date-aware daily reset helper (Paris calendar day)
// Ensures gains are always computed relative to the 8am-8am window
// of the *current Paris day*, automatically on the first run after 8am.
function getParisDate(d) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

// Tous les appels Raider.io du cron (y compris les détails Twitch) partagent le même plafond.
function assertPublicUrl142(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'raider.io' || parsed.port
    || parsed.username || parsed.password) throw new Error('Raider.io URL refusée');
}

// Personal refusals are memoized only for this process, across profile/details calls.
const rioPrivateProfiles = new Set();
const rioPending403 = new Set();
function rioProfileIdentityParts(region, realm, name) {
  if (region !== 'eu' || !realm || !name) return null;
  return JSON.stringify([region, realm, name].map((v) => String(v).normalize('NFC').toLowerCase()));
}
function rioProfileIdentity(url) {
  const parsed = new URL(url);
  if (parsed.pathname === '/api/v1/characters/profile') {
    if (!['region', 'realm', 'name'].every((k) => parsed.searchParams.getAll(k).length === 1)) return null;
    return rioProfileIdentityParts(...['region', 'realm', 'name'].map((k) => parsed.searchParams.get(k)));
  }
  const match = /^\/api\/characters\/(eu)\/([^/]+)\/([^/]+)$/.exec(parsed.pathname);
  if (!match) return null;
  try { return rioProfileIdentityParts(...match.slice(1).map(decodeURIComponent)); }
  catch { return null; } // Ambiguous target: never eligible for a personal exception.
}
async function waitForRio403() {
  while (rioPending403.size) await Promise.all([...rioPending403]);
  if (rioAccessRefusal) throw rioAccessRefusal;
}
function isExplicitPrivateRioProfile(res, evidence, text, bodyState) {
  if (res.status !== 403 || !evidence.target || bodyState !== 'complete'
    || !['/api/v1/characters/profile', '/api/characters/<target>'].includes(evidence.endpoint)
    || (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json'
    || ['retry-after', 'cf-mitigated', 'www-authenticate'].some((h) => res.headers.get(h))
    || ['ratelimit-remaining', 'x-ratelimit-remaining'].some((h) => res.headers.get(h)?.trim() === '0')) return false;
  let data;
  try { data = JSON.parse(text); } catch { return false; }
  // Exact observed semantics, not the lossy diagnostic regexes. Compact round-trip
  // also rejects duplicate/escaped keys and conflicting or additional denial fields.
  return data && typeof data === 'object' && !Array.isArray(data)
    && Object.keys(data).length === 3 && data.statusCode === 403
    && data.error === 'Forbidden' && data.message === 'Profile is private'
    && text === JSON.stringify(data);
}

// Error evidence only: no raw URL, query, body text or arbitrary remote headers in logs.
const rioHttpEvidenceCounts = Object.create(null);
function rioRequestEvidence(url) {
  const parsed = new URL(url);
  const endpoint = ['/api/v1/characters/profile', '/api/v1/mythic-plus/runs', '/api/mythic-plus/rankings/characters'].includes(parsed.pathname)
    ? parsed.pathname : parsed.pathname.startsWith('/api/characters/') ? '/api/characters/<target>' : 'other';
  const identity = rioProfileIdentity(url);
  const target = identity ? require('crypto').createHash('sha256').update(identity).digest('hex').slice(0, 16) : null;
  const keyIndex = endpoint.startsWith('/api/v1/') ? RIO_ACCESS_KEYS.indexOf(parsed.searchParams.get('access_key')) : -1;
  return { endpoint, target, keySlot: keyIndex >= 0 ? keyIndex + 1 : null };
}
async function logRioHttpEvidence(res, evidence) {
  const key = `${evidence.endpoint}:${res.status}`;
  const count = rioHttpEvidenceCounts[key] = (rioHttpEvidenceCounts[key] || 0) + 1;
  const terminal = [401, 403, 429].includes(res.status);
  if (count > 3 && !terminal) {
    if (count === 4) console.warn('[RIO HTTP] ' + JSON.stringify({ ...evidence, status: res.status, furtherSamples: 'suppressed' }));
    // Discard non-sampled errors without retaining a potentially unbounded body.
    if (res.body) res.body.cancel().catch(() => {});
    return;
  }
  const contentType = res.headers.get('content-type') || '';
  const format = /application\/json/i.test(contentType) ? 'json' : /text\/html/i.test(contentType) ? 'html' : 'other';
  const retry = res.headers.get('retry-after') || '';
  const retryAfterSeconds = /^\d{1,8}$/.test(retry) ? Number(retry) : null;
  const server = /cloudflare/i.test(res.headers.get('server') || '') ? 'cloudflare' : 'other';
  const chunks = []; let bytes = 0; let bodyState = 'absent'; let reader; let timer;
  try {
    if (res.body) {
      reader = res.body.getReader(); bodyState = 'complete';
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('evidence deadline')), 2000); });
      while (true) {
        const part = await Promise.race([reader.read(), deadline]);
        if (part.done) break;
        const n = Math.min(part.value.byteLength, 4096 - bytes);
        chunks.push(Buffer.from(part.value.subarray(0, n))); bytes += n;
        if (bytes === 4096) { bodyState = 'bounded'; break; }
      }
    }
  } catch { bodyState = 'unavailable'; }
  finally { clearTimeout(timer); if (reader) reader.cancel().catch(() => {}); }
  const body = Buffer.concat(chunks); const text = body.toString('utf8');
  // These are evidence markers, NEVER permission to continue after a refusal.
  const markers = [];
  for (const [label, pattern] of [
    ['private-or-hidden', /\b(private|hidden|privacy)\b/i],
    ['character-unavailable', /character.{0,48}(not found|unavailable|deleted|disabled)/i],
    ['invalid-request', /\b(invalid|validation|bad request)\b/i],
    ['access-denied', /\b(forbidden|access denied|unauthorized)\b/i],
    ['rate-limit', /rate.?limit|too many requests|quota/i],
    ['challenge', /cf-chl|challenge-platform|just a moment/i]
  ]) if (pattern.test(text)) markers.push(label);
  const privateProfile = isExplicitPrivateRioProfile(res, evidence, text, bodyState);
  if (privateProfile && count > 3) {
    if (count === 4) console.warn('[RIO HTTP] ' + JSON.stringify({ endpoint: evidence.endpoint, status: res.status, disposition: 'profile-private', furtherSamples: 'suppressed' }));
    return true;
  }
  const bodyHash = require('crypto').createHash('sha256').update(body).digest('hex').slice(0, 16);
  console.warn('[RIO HTTP] ' + JSON.stringify({ ...evidence, status: res.status, ordinal: apiBudget.total,
    profiles: apiBudget.profiles, count, format, server, retryAfterSeconds, bodyState, bytes, bodyHash, markers,
    counts: terminal ? { ...rioHttpEvidenceCounts } : undefined,
    disposition: privateProfile ? 'profile-private' : undefined }));
  return privateProfile;
}

let rioAccessRefusal = null;
let collectionRioClient;
let rioSlowRequestBudget = null;
async function requestRioJson(url, timeoutMs = 20000, kind = 'details') {
  assertPublicUrl142(url);
  if (rioAccessRefusal) throw rioAccessRefusal;
  const identity = rioProfileIdentity(url);
  if (identity && rioPrivateProfiles.has(identity)) return { status: 403, data: null, profileUnavailable: 'private' };
  try {
    collectionRioClient ||= require('../lib/rio-fr-streaming').createFrRioClient(path.join(__dirname, '..'), 'collection');
    return await collectionRioClient.run(() => requestRioJsonUnlocked(url, timeoutMs, kind));
  } catch (err) {
    if (['FR_ADMISSION_CLOSED', 'FR_RIO_TERMINAL'].includes(err?.code)) rioAccessRefusal ||= err;
    throw err;
  }
}
async function requestRioJsonUnlocked(url, timeoutMs = 20000, kind = 'details') {
  assertPublicUrl142(url);
  const identity = rioProfileIdentity(url);
  for (;;) {
    while (rioPending403.size) await waitForRio403();
    if (rioAccessRefusal) throw rioAccessRefusal;
    if (identity && rioPrivateProfiles.has(identity)) return { status: 403, data: null, profileUnavailable: 'private' };
    await rateLimitedDelayIfNeeded();
    // A slot delayed by a refusal barrier is stale: reserve a fresh paced slot,
    // rather than releasing several queued requests as a burst.
    if (rioPending403.size) continue;
    if (rioAccessRefusal) throw rioAccessRefusal;
    if (identity && rioPrivateProfiles.has(identity)) return { status: 403, data: null, profileUnavailable: 'private' };
    break;
  }
  if (rioSlowRequestBudget) rioSlowRequestBudget.take();
  apiBudget.total++;
  if (kind === 'runs') apiBudget.runs++;
  else if (kind === 'profiles') apiBudget.profiles++;
  else if (kind === 'rankings') apiBudget.rankings++;
  let res;
  try {
    res = await require('../lib/rio-fr-streaming').frRioFetchOnce(url, {
      timeoutMs,
      headers: { 'User-Agent': RANKINGS_USER_AGENT, Accept: 'application/json', 'Accept-Encoding': 'gzip' },
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    if (err.code === 'FR_RIO_TERMINAL') { rioAccessRefusal ||= err; throw rioAccessRefusal; }
    while (rioPending403.size) await waitForRio403();
    if (rioAccessRefusal) throw rioAccessRefusal;
    console.warn(`   [RIO] transport indisponible (${err.name})`);
    return { status: 0, data: null, timedOut: err.name === 'TimeoutError' };
  }
  if (!res.ok) {
    const refusal = () => new Error(`Raider.io HTTP ${res.status} : collecte interrompue, portée du refus non établie`);
    if (res.status === 403) {
      // Gate queued and returning workers while bounded evidence is classified.
      // Never clear a fatal latch: a concurrent 401/429/unknown403 wins.
      let release;
      const pending = new Promise((resolve) => { release = resolve; });
      rioPending403.add(pending);
      let privateProfile = false;
      try {
        privateProfile = await logRioHttpEvidence(res, rioRequestEvidence(url));
        if (privateProfile) rioPrivateProfiles.add(identity);
        else rioAccessRefusal ||= refusal();
      } catch {
        rioAccessRefusal ||= refusal();
      } finally {
        rioPending403.delete(pending);
        release();
      }
      while (rioPending403.size) await waitForRio403();
      if (rioAccessRefusal) throw rioAccessRefusal;
      return { status: 403, data: null, profileUnavailable: 'private' };
    }
    if ([401, 429].includes(res.status)) rioAccessRefusal ||= refusal();
    await logRioHttpEvidence(res, rioRequestEvidence(url));
    while (rioPending403.size) await waitForRio403();
    if (rioAccessRefusal) throw rioAccessRefusal;
    return { status: res.status, data: null };
  }
  let data;
  try { data = await res.json(); } catch {
    while (rioPending403.size) await waitForRio403();
    if (rioAccessRefusal) throw rioAccessRefusal;
    console.warn(`   [RIO] réponse JSON invalide (HTTP ${res.status})`);
    return { status: res.status, data: null };
  }
  while (rioPending403.size) await waitForRio403();
  if (rioAccessRefusal) throw rioAccessRefusal;
  if (identity && rioPrivateProfiles.has(identity)) return { status: 403, data: null, profileUnavailable: 'private' };
  return { status: res.status, data };
}

async function fetchJson(url, kind = 'other') {
  const result = await requestRioJson(url, 20000, kind);
  return result.data;
}

// Installation limitée au processus de ce cron ; les autres services gardent leur transport habituel.
require('../lib/fetch-json').setRioTransport(requestRioJson);

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); }
  catch (e) { return fallback; }
}

function matchesBoard(member, board) {
  const char = member.character;
  if (!char?.class?.name) return false;
  return member.role === board.role && char.class.name === board.className;
}

function extractScore(seasonData, scoreField) {
  if (!seasonData) return 0;
  const scores = seasonData.scores || {};
  return scores[scoreField] || scores.all || seasonData.score || 0;
}

function extractStrictScore(seasonData, scoreField) {
  if (!seasonData) return 0;
  const scores = seasonData.scores || {};
  return scores[scoreField] || 0;
}

// 12/11 lb-merged-overall : score Raider.io global (scores.all) de la saison courante, pour ALL SPECS.
function extractOverallScore(profile) {
  return Number(pickSeasonData(profile)?.scores?.all) || 0;
}

function extractRegionRank(profile, rankKey) {
  const rank = profile?.mythic_plus_ranks?.[rankKey]?.region;
  return rank || 9999;
}

function extractGlobalEuRank(profile) {
  const rank = profile?.mythic_plus_ranks?.overall?.region;
  return rank || 9999;
}

function pickSeasonData(profile, seasonId = SEASON) {
  const seasons = profile?.mythic_plus_scores_by_season || [];
  if (!seasons.length) return null;
  // Never fall back to another season: at S2 launch RIO may still return S1
  // as the only (or first) bucket. Using it would republish last-season scores.
  return seasons.find((s) => s.season === seasonId) || null;
}

async function fetchProfile(char, realmSlug) {
  const cleanName = cleanDisplayName(char.name);
  const url = `https://raider.io/api/v1/characters/profile?region=eu&realm=${realmSlug}&name=${encodeURIComponent(cleanName)}&fields=mythic_plus_scores_by_season:${SEASON},mythic_plus_ranks,mythic_plus_recent_runs,guild&access_key=${nextRioAccessKey()}`;
  return fetchJson(url, 'profiles');
}

// Helper to fetch profile at most once per character per full script run (critical for "all specs" mode)
const profileCache = new Map(); // key -> profile

function profileCacheKey(name, realmSlug) {
  return getRankKey(name, resolveApiRealmSlug(realmSlug));
}

function boardHasPlayer(state, name, realmOrSlug) {
  const direct = getRankKey(name, realmOrSlug);
  if (state.players.has(direct)) return true;
  const slugKey = profileCacheKey(name, realmOrSlug);
  return slugKey !== direct && state.players.has(slugKey);
}

async function getCachedProfile(char, realmSlug) {
  const key = profileCacheKey(char.name, realmSlug);
  if (profileCache.has(key)) {
    apiBudget.profileCacheHits++;
    return profileCache.get(key);
  }
  apiBudget.profileCacheMisses++;
  const profile = await fetchProfile(char, realmSlug);
  if (profile) {
    profileCache.set(key, profile);
    if (profile.thumbnail_url) {
      cachePlayerAvatarFromProfile(cleanDisplayName(char.name), realmSlug, profile).catch(() => {});
    }
  }
  return profile;
}

/** Carry helper: skip if already on this board this run; reuse profileCache (no 2nd API). */
async function carryFetchProfile(prev, slug) {
  const cacheKey = profileCacheKey(prev.name, slug);
  const alreadyCached = profileCache.has(cacheKey);
  const profile = await getCachedProfile({ name: prev.name }, slug);
  return { profile, fromCache: alreadyCached };
}

let rioPrivateRetainedRows = 0;
function retainPrivateCarriedPlayer(map, key, prev, slug) {
  const identity = rioProfileIdentityParts('eu', slug, cleanDisplayName(prev.name));
  if (!identity || !rioPrivateProfiles.has(identity)) return false;
  map.set(key, { ...prev }); // Existing public row only; no new profile/spec/score or freshness stamp.
  rioPrivateRetainedRows++;
  if (rioPrivateRetainedRows <= 3) console.warn('[RIO PRIVATE] ancienne ligne publique conservée, données non rafraîchies');
  else if (rioPrivateRetainedRows === 4) console.warn('[RIO PRIVATE] conservation des anciennes lignes publiques : détails suivants supprimés');
  return true;
}

function upsertPlayer(map, key, entry) {
  const existing = map.get(key);
  if (!existing || entry.score > existing.score) {
    map.set(key, entry);
  }
}

// === 14/11 rankings-fr : classement Raider.io par royaume ===
// Une requête realm=X renvoie tout le groupe connecté de X : un groupe déjà lu est sauté dès sa page 0.
function dominantConnectedRealmId(list) {
  const counts = new Map();
  for (const item of list) {
    const id = Number(item?.character?.realm?.connectedRealmId) || 0;
    if (id > 0) counts.set(id, (counts.get(id) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [id, n] of counts) {
    if (n > bestCount) {
      best = id;
      bestCount = n;
    }
  }
  return best;
}

async function fetchRioRankingsPage(realmSlug, page) {
  const params = new URLSearchParams({
    region: 'eu', realm: realmSlug, season: SEASON,
    class: 'all', role: 'all', page: String(page)
  });
  const url = `https://raider.io/api/mythic-plus/rankings/characters?${params}`;
  let error = 'réponse sans rankedCharacters';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await requestRioJson(url, 20000, 'rankings');
    if (Array.isArray(result.data?.rankings?.rankedCharacters)) return { rankings: result.data.rankings };
    error = `HTTP ${result.status} ou réponse incomplète`;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 5000));
  }
  return { error };
}

function rankingRowFromItem(item) {
  const ch = item?.character || {};
  const realmSlug = String(ch.realm?.slug || '').toLowerCase();
  if (!ch.id || !ch.name || !realmSlug || realmSlug === 'anonymous') return null;
  if (!isFrRealm(realmSlug)) return null;
  const stream = ch.stream && ch.stream.type === 'live' && ch.stream.name ? String(ch.stream.name).toLowerCase() : null;
  return {
    id: ch.id,
    name: ch.name,
    realm: ch.realm?.name || realmSlug,
    realmSlug,
    scoreAll: Math.round((Number(item.score) || 0) * 10) / 10,
    scoreAllRaw: Number(item.score) || 0,
    className: ch.class?.name || null,
    specId: ch.spec?.id || null,
    specName: ch.spec?.name || null,
    role: ch.spec?.role || null,
    guild: item.guild?.name || null,
    guildInfo: item.guild || null,
    stream
  };
}

async function collectFrRealmRankings() {
  const startedAt = Date.now();
  const rows = new Map();
  const doneGroups = new Set();
  const failedGroups = new Map();
  let pages = 0;
  realms: for (const realm of regionConfig.realms) {
    const apiRealm = resolveApiRealmSlug(realm);
    let groupId = null;
    let complete = false;
    let failure = null;
    for (let page = 0; page < RANKINGS_MAX_PAGES_PER_GROUP; page++) {
      let res;
      try { res = await fetchRioRankingsPage(apiRealm, page); }
      catch (error) {
        if (error.code !== 'FR_WORK_BUDGET') throw error;
        failedGroups.set('budget', 'Budget FR de classement épuisé, anciennes lignes non revues conservées');
        break realms;
      }
      pages++;
      if (!res.rankings) {
        failure = `${realm} p${page}: ${res.error}`;
        break;
      }
      const list = res.rankings.rankedCharacters;
      if (page === 0) {
        groupId = dominantConnectedRealmId(list);
        if (groupId != null && doneGroups.has(groupId)) {
          complete = true;
          break;
        }
      }
      // Classement trié par score décroissant : arrêt au premier joueur sous 3000.
      let below = list.length === 0;
      for (const item of list) {
        if ((Number(item?.score) || 0) < RANKINGS_MIN_SCORE) {
          below = true;
          break;
        }
        const row = rankingRowFromItem(item);
        if (row && !rows.has(row.id)) rows.set(row.id, row);
      }
      const lastPage = Number(res.rankings.ui?.lastPage);
      if (below || (Number.isFinite(lastPage) && page >= lastPage)) {
        complete = true;
        break;
      }
    }
    const groupLabel = groupId != null ? `groupe ${groupId}` : realm;
    if (complete) {
      if (groupId != null) doneGroups.add(groupId);
      failedGroups.delete(groupLabel);
    } else if (groupId == null || !doneGroups.has(groupId)) {
      failedGroups.set(groupLabel, failure || `${realm}: plafond ${RANKINGS_MAX_PAGES_PER_GROUP} pages`);
    }
  }
  const failed = [...failedGroups.values()];
  console.log(
    `📈 [RANKINGS] ${rows.size} joueurs FR >= ${RANKINGS_MIN_SCORE} · ${doneGroups.size} groupes · ${pages} pages · ` +
      `${Math.round((Date.now() - startedAt) / 1000)}s${failed.length ? ` · ${failed.length} échec(s)` : ''}`
  );
  for (const f of failed) console.warn(`   [RANKINGS] échec ${f}`);
  return { rows: [...rows.values()], ok: failed.length === 0 && rows.size > 0, failed, pages, groups: doneGroups.size };
}

function summarizeTailProfile(profile, leaderboards, rankScore, at) {
  const best = evaluateBestAllSpecsProfile(profile, leaderboards);
  return {
    rankScore,
    at,
    score: best?.score || 0,
    boardId: best?.boardId || null,
    spec_name: best?.spec_name || profile?.active_spec_name || null,
    spec_icon: best?.spec_icon || null,
    regionRank: best?.regionRank || null,
    euRank: extractGlobalEuRank(profile),
    recent_dungeons: buildRecentDungeons(profile),
    // Données complètes déjà récupérées aujourd'hui : scores de chaque spé, rangs et guilde.
    scoresBySeason: profile.mythic_plus_scores_by_season || [],
    ranks: profile.mythic_plus_ranks || {},
    guild: profile.guild || null,
    className: profile.class || null,
    activeSpec: profile.active_spec_name || null,
    faction: profile.faction || null,
    achievementPoints: profile.achievement_points ?? null,
    thumbnail: profile.thumbnail_url || null
  };
}

/** Ajoute le joueur aux boards (déjà pleins) où il bat le 100e : listes du site plus justes sans grossir les petits boards. */
function fillTop100Gaps(profile, entry, leaderboards, boardState, topScores) {
  let added = 0;
  const rankKey = getRankKey(entry.name, entry.realmSlug);
  const displayName = cleanDisplayName(profile.name || entry.name);
  for (const board of leaderboards) {
    const top = topScores.get(board.id);
    if (!top) continue;
    const state = boardState[board.id];
    if (boardHasPlayer(state, entry.name, entry.realmSlug)) continue;
    const evaluated = evaluateBoardProfile(profile, board);
    if (!evaluated || evaluated.score <= 0) continue;
    if (top.length >= TOP_SIZE && evaluated.score <= top[top.length - 1]) continue;
    if (!upsertBoardPlayer(state, board, rankKey, profile, displayName, entry.realmSlug, profile.realm || entry.realm)) continue;
    top.push(evaluated.score);
    top.sort((a, b) => b - a);
    if (top.length > TOP_SIZE) top.length = TOP_SIZE;
    added++;
  }
  if (added && profile.thumbnail_url) {
    cachePlayerAvatarFromProfile(displayName, entry.realmSlug, profile).catch(() => {});
  }
  return added;
}

function currentTailProfile(entry) {
  const prof = entry.profile;
  if (!prof?.scoresBySeason?.length || Math.abs((Number(prof.rankScore) || 0) - entry.scoreAll) > 0.05) return null;
  return {
    name: entry.name, realm: entry.realm, class: prof.className || entry.className,
    active_spec_name: prof.activeSpec || entry.specName,
    mythic_plus_scores_by_season: prof.scoresBySeason,
    mythic_plus_ranks: prof.ranks || {}, guild: prof.guild,
    faction: prof.faction || null, achievement_points: prof.achievementPoints ?? null,
    // Les libellés récents déjà calculés restent dans le résumé ; pas de reconstruction fictive de runs.
    thumbnail_url: prof.thumbnail || null,
    _rankingsRecentDungeons: prof.recent_dungeons || []
  };
}

// Un score de spé ne peut pas dépasser le score global : cette borne couvre aussi un logout dans une autre spé.
function mayEnterTop100(entry, leaderboards, topScores) {
  if (currentTailProfile(entry)) return false;
  return leaderboards.some((board) => {
    if (board.className !== entry.className) return false;
    const top = topScores.get(board.id) || [];
    return top.length < TOP_SIZE || entry.scoreAll >= top[top.length - 1];
  });
}

function orderRankingsHydration(entries, leaderboards, topScores, cursor) {
  const priority = (entry) => entry.privateProfileAt ? 4 : mayEnterTop100(entry, leaderboards, topScores) ? 0
    : ((!currentTailProfile(entry) && entry.profile) || entry.profile?.socialPending ? 1 : (!entry.profile ? 2 : 3));
  return [...entries].sort((a, b) => {
    const pa = priority(a), pb = priority(b);
    if (pa !== pb) return pa - pb;
    if (pa <= 1) return b.scoreAll - a.scoreAll || a.id - b.id;
    // Le curseur tourne sur les nouveaux joueurs ; les liens sociaux vieillissants passent ensuite.
    if (pa === 2) return Number(a.id <= cursor) - Number(b.id <= cursor) || a.id - b.id;
    if (pa === 4) return Date.parse(a.privateProfileAt) - Date.parse(b.privateProfileAt) || a.id - b.id;
    return Date.parse(a.profile?.socialCheckedAt || '1970-01-01') - Date.parse(b.profile?.socialCheckedAt || '1970-01-01') || a.id - b.id;
  });
}

async function processRankingsTail(rankings, { leaderboards, boardState, otherSpecState, tailPath, carryDataDir, parisDate, currentHour, profileBudget = RANKINGS_PROFILE_BUDGET, fillBoardGaps = true }) {
  // Répertoire M+ déjà existant, privé HTTP et inclus dans la sauvegarde quotidienne data/.
  if (!fs.existsSync(path.dirname(tailPath))) throw new Error("Répertoire durable M+ absent : collecte interrompue sans perdre les anciennes données");
  // Une corruption du fichier durable ne doit jamais effacer silencieusement les liens déjà hydratés.
  const prevTail = frPrivateArchiveStore.read(tailPath);
  if (prevTail && (!Array.isArray(prevTail.players) || prevTail.season !== SEASON)) {
    throw new Error('État durable FR invalide : restauration de la sauvegarde requise, aucun écrasement');
  }
  // Recovery producer, NOT the original backup: keep new state opaque and caches recoverable.
  const recoveryState = prevTail?.refreshState;
  if (recoveryState !== undefined && (!recoveryState || recoveryState.version !== 1 ||
    typeof recoveryState !== 'object' || Array.isArray(recoveryState) ||
    (recoveryState.candidates !== undefined && (!recoveryState.candidates || typeof recoveryState.candidates !== 'object' || Array.isArray(recoveryState.candidates)))))
    throw Error('État de compatibilité FR invalide : aucune publication');
  const retainedCandidates = { ...(recoveryState?.candidates || {}) };
  const prevByKey = new Map();
  for (const p of prevTail?.players || []) prevByKey.set(getRankKey(p.name, p.realmSlug || p.realm), p);
  for (const [key, p] of Object.entries(retainedCandidates)) {
    if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !(p.realmSlug || p.realm) || key !== getRankKey(p.name, p.realmSlug || p.realm))
      throw Error('Candidat de compatibilité FR invalide : aucune publication');
  }
  if (!rankings.rows.length) {
    console.warn('   [RANKINGS] aucune ligne : fichier tail précédent conservé (crawl runs seul ce passage)');
    return;
  }

  // Le handle live vient directement du classement. Ne pas passer par getCachedProfile ici :
  // ce chemin téléchargerait des avatars et contournerait le budget de profils de la traîne.
  const live = rankings.rows.filter((r) => r.stream);

  // 2) 100e score de chaque board plein (liste précédente) : seuil d'entrée pour combler un trou du top 100.
  const topScores = new Map();
  for (const board of leaderboards) {
    const prevFull = loadJson(path.join(carryDataDir, `full-leaderboard-${board.id}.json`), []);
    topScores.set(board.id, prevFull.map((p) => Number(p.score) || 0).sort((a, b) => b - a).slice(0, TOP_SIZE));
  }

  // 3) Profil si jamais vu ou score changé (gratuit s'il est déjà en cache ce passage), plus haut score d'abord, budget par passage.
  const at = new Date().toISOString();
  let at8am = prevTail?.at8am || {};
  let at8amDate = prevTail?.at8amDate || null;
  if (currentHour >= 8 && at8amDate !== parisDate) {
    at8am = {};
    for (const [k, p] of prevByKey) at8am[k] = p.scoreAll;
    at8amDate = parisDate;
  }
  const players = [];
  let gapFillsFromCache = 0;
  const needProfile = [];
  const seen = new Set();
  for (const row of rankings.rows) {
    const rowKey = getRankKey(row.name, row.realmSlug);
    if (seen.has(rowKey)) continue;
    seen.add(rowKey);
    const prev = prevByKey.get(rowKey) || retainedCandidates[rowKey];
    if (recoveryState) delete retainedCandidates[rowKey]; // Same record moves to players, never duplicated or dropped.
    const base = Number(at8am[rowKey]);
    const entry = {
      ...prev,
      id: row.id,
      name: row.name,
      realm: row.realm,
      realmSlug: row.realmSlug,
      scoreAll: row.scoreAll,
      className: row.className,
      specId: row.specId,
      specName: row.specName,
      role: row.role,
      guild: row.guild,
      guildInfo: row.guildInfo || prev?.guildInfo || null,
      twitch_profile: row.stream || prev?.twitch_profile || null,
      delta: Number.isFinite(base) && row.scoreAll > base ? Math.round(row.scoreAll - base) : 0,
      profile: prev?.profile ? { ...prev.profile } : null,
      customizations: prev?.customizations ? { ...prev.customizations } : null,
      ...(prev?.privateProfileAt ? { privateProfileAt: prev.privateProfileAt } : {})
    };
    const cached = profileCache.get(profileCacheKey(row.name, row.realmSlug));
    const cachedScoreMatches = !recoveryState || (Number.isFinite(Number(pickSeasonData(cached)?.scores?.all)) && Math.abs(Number(pickSeasonData(cached)?.scores?.all) - row.scoreAll) <= 0.05);
    if (recoveryState && cached && !cachedScoreMatches) entry.scoreDriftAt = at;
    if (cached && entry.profile?.socialCheckedAt && cachedScoreMatches) {
      const { socialCheckedAt, socialPending } = entry.profile;
      entry.profile = { ...entry.profile, ...summarizeTailProfile(cached, leaderboards, row.scoreAll, at), socialCheckedAt, socialPending };
    }
    const storedProfile = currentTailProfile(entry);
    if (storedProfile && fillBoardGaps) {
      gapFillsFromCache += fillTop100Gaps(storedProfile, entry, leaderboards, boardState, topScores);
    }
    const socialsOld = Date.now() - Date.parse(entry.profile?.socialCheckedAt || '1970-01-01') > 7 * 86400000;
    if (!storedProfile || socialsOld || entry.profile?.socialPending || entry.privateProfileAt) needProfile.push(entry);
    players.push(entry);
  }
  let fetched = 0;
  let failedProfiles = 0;
  let gapFills = gapFillsFromCache;
  const cursor = Number(prevTail?.backfillCursor) || 0;
  const pending = orderRankingsHydration(needProfile, leaderboards, topScores, cursor);
  let backfillCursor = cursor;
  const deadline = Date.now() + 8 * 60 * 1000;
  // Profils de la traîne : pas de cache mémoire ni d'avatar (sauf entrée dans un top 100).
  for (const entry of pending) {
    if (fetched >= Math.min(profileBudget, RANKINGS_PROFILE_BUDGET) || Date.now() >= deadline) break;
    if (rioPrivateProfiles.has(rioProfileIdentityParts('eu', entry.realmSlug, cleanDisplayName(entry.name)))) {
      entry.privateProfileAt = at;
      backfillCursor = entry.id;
      continue; // Already refused this process: no repeated request or hydration-budget slot.
    }
    const hadProfile = Boolean(entry.profile);
    const storedProfile = currentTailProfile(entry);
    const profile = storedProfile || profileCache.get(profileCacheKey(entry.name, entry.realmSlug))
      || await fetchProfile({ name: entry.name }, entry.realmSlug);
    fetched++;
    if (!profile?.name || !pickSeasonData(profile)?.scores) {
      failedProfiles++;
      if (rioPrivateProfiles.has(rioProfileIdentityParts('eu', entry.realmSlug, cleanDisplayName(entry.name)))) {
        entry.privateProfileAt = at;
        backfillCursor = entry.id;
      }
      continue;
    }
    // Les rangs et scores réels sont utilisables même si la lecture des liens sociaux échoue ensuite.
    if (!storedProfile) {
      const oldSocialAt = entry.profile?.socialCheckedAt || null;
      entry.profile = { ...entry.profile, ...summarizeTailProfile(profile, leaderboards, entry.scoreAll, at) };
      entry.profile.socialCheckedAt = oldSocialAt;
    }
    // Le lien Twitch n'est pas dans l'API v1, seulement dans les détails du personnage (même hors ligne).
    const detailsUrl = `https://raider.io/api/characters/eu/${encodeURIComponent(entry.realmSlug)}/${encodeURIComponent(entry.name)}`;
    const details = await requestRioJson(detailsUrl, 10000);
    if (details.profileUnavailable === 'private') {
      failedProfiles++;
      entry.privateProfileAt = at;
      entry.profile = prevByKey.get(getRankKey(entry.name, entry.realmSlug))?.profile || recoveryState?.candidates?.[getRankKey(entry.name, entry.realmSlug)]?.profile || null;
      backfillCursor = entry.id;
      continue; // Keep previous public metadata/Twitch, not a false successful hydration.
    }
    gapFills += fillTop100Gaps(profile, entry, leaderboards, boardState, topScores);
    if (!details.data?.characterDetails) {
      failedProfiles++;
      entry.profile.socialPending = true;
      continue; // scores conservés, lecture des liens sociaux reprise au prochain passage
    }
    const characterDetails = details.data.characterDetails;
    const customizations = characterDetails.characterCustomizations || null;
    const handle = String(customizations?.twitch_profile || '').trim();
    entry.twitch_profile = handle || entry.twitch_profile;
    entry.customizations = customizations ? { ...entry.customizations, ...customizations } : entry.customizations;
    entry.profile.socialCheckedAt = at;
    entry.profile.socialPending = false;
    if (entry.privateProfileAt) entry.privateProfileAt = null;
    if (!hadProfile) backfillCursor = entry.id;
  }

  // 4) Collecte incomplète : les joueurs non revus gardent leurs données précédentes.
  if (!rankings.ok) {
    for (const [k, p] of prevByKey) {
      if (!seen.has(k)) players.push(p);
    }
  }
  players.sort((a, b) => b.scoreAll - a.scoreAll);
  players.forEach((p, i) => {
    p.rank = i + 1;
  });

  // Retired rows remain private recovery cache, never extra ranking rows.
  if (recoveryState && rankings.ok) for (const [key, p] of prevByKey) if (!seen.has(key)) retainedCandidates[key] = p;
  const payload = {
    ...prevTail,
    updatedAt: at,
    season: SEASON,
    minScore: RANKINGS_MIN_SCORE,
    complete: rankings.ok,
    groups: rankings.groups,
    backfillCursor,
    ...(recoveryState ? { refreshState: { ...recoveryState, candidates: retainedCandidates } } : {}),
    // Conserver la recherche locale des joueurs déjà disponibles avant le rattrapage.
    // Cette liste ne grossit pas à chaque profil ajouté : pas de transfert 37k au chargement.
    legacySearchKeys: prevTail?.legacySearchKeys || loadJson(path.join(carryDataDir, 'full-leaderboard-all-specs-merged.json'), [])
      .map((p) => getRankKey(p.name, p.realmSlug || p.realm)),
    hydrated: players.filter((p) => p.profile?.socialCheckedAt).length,
    at8amDate,
    at8am,
    players
  };
  if (rioAccessRefusal) throw rioAccessRefusal;
  frPrivateArchiveStore.write(tailPath, payload);
  console.log(
    `   [RANKINGS] traîne : ${players.length} joueurs · profils ${fetched}/${needProfile.length} ` +
      `(budget ${RANKINGS_PROFILE_BUDGET}, échecs ${failedProfiles}) · top 100 +${gapFills} · live ${live.length}`
  );
}

async function updateLeaderboard() {
  const runStartedAt = Date.now();
  resetApiBudget();
  profileCache.clear();

  const projectRoot = path.join(__dirname, '..');
  const rootDir = EXPERIMENT_DIR
    ? EXPERIMENT_DIR
    : seasonDataDir(projectRoot, SEASON);
  const dataDir = path.join(rootDir, 'regions', REGION);
  const stateDir = path.join(rootDir, 'backend', 'state', REGION);
  const carryDataDir = path.join(rootDir, 'regions', REGION);

  // Ensure dirs
  [dataDir, stateDir].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  });

  console.log(`🔄 Mise à jour des leaderboards ${REGION.toUpperCase()} (${regionConfig.realms.length} realms) ...`);
  console.log(`   Season: ${SEASON} | boards=${BOARDS.length} | out=${rootDir}`);
  console.log(`   Config: top=${TOP_SIZE} | minScore=${MIN_MYTHIC_SCORE} | keys=${RIO_ACCESS_KEYS.length}${SKIP_RUNS ? ' | skip-runs' : ''}${EXPERIMENT_DIR ? ` | experiment=${EXPERIMENT_DIR}` : ''}`);

  const now = new Date();
  const parisTime = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: 'numeric',
    hour12: false
  }).format(now);
  const currentHour = parseInt(parisTime, 10);
  const isResetTime = currentHour === 8;

  // Paris calendar date for the 8h-8h daily window
  const parisDate = getParisDate(now);

  // Build boards with matchers
  const LEADERBOARDS = BOARDS.map(b => ({
    ...b,
    profileMatch: PROFILE_MATCHERS[b.profileMatch]
  }));

  const boardState = {};
  for (const board of LEADERBOARDS) {
    const stateFilePrefix = ''; // per region dir
    let dailyGain = loadJson(path.join(stateDir, `${board.id}-daily-gain.json`), {});
    if (isResetTime) dailyGain = {};

    boardState[board.id] = {
      board,
      dailyGain,
      lastKnownScores: loadJson(path.join(stateDir, `${board.id}-last-known-scores.json`), {}),
      lastRanks: loadJson(path.join(stateDir, `${board.id}-last-ranks.json`), {}),
      initialRanks: loadJson(path.join(stateDir, `${board.id}-initial-ranks-8am.json`), {}),
      initialFullRanks: loadJson(path.join(stateDir, `${board.id}-initial-full-ranks-8am.json`), {}),
      scoresAt8am: loadJson(path.join(stateDir, `${board.id}-scores-at-8am.json`), {}),
      players: new Map(),
    };

    // === DEFINITIVE 8h-8h daily window (Paris calendar day) ===
    // The first run after 8am on a new Paris day will automatically establish
    // the baselines using the lastKnown at that moment.
    // This prevents "gens de la veille" forever, without manual bootstrap.
    // Subsequent runs the same day use the established reference.
    const scoresBaseline = boardState[board.id].scoresAt8am || {};
    const baselineResetDate = scoresBaseline._resetDate || null;
    const forceDailyReset = currentHour >= 8 && (!baselineResetDate || baselineResetDate !== parisDate);
    if (forceDailyReset || isResetTime) {
      console.log(`   [DAILY-RESET] ${board.label}: auto-establishing 8am baselines for Paris date ${parisDate} (was ${baselineResetDate || 'stale/none'})`);
      const fresh = { ...boardState[board.id].lastKnownScores };
      fresh._resetDate = parisDate;
      boardState[board.id].scoresAt8am = fresh;
      boardState[board.id].dailyGain = {};
      boardState[board.id]._forceBaselineWrite = true;
    }
  }

  // Snapshot 8am baselines on reset runs (so that daily deltas are truly "since 8am today")
  // (kept for exact 8am runs; the date-aware force above covers "first run after 8am any day")
  if (isResetTime) {
    for (const board of LEADERBOARDS) {
      const state = boardState[board.id];
      // Use the lastKnownScores loaded at the start of this run as the 8am baseline
      // (these reflect scores as of the previous update, which is before this 8am run)
      state.scoresAt8am = { ...state.lastKnownScores, _resetDate: parisDate };
      state.dailyGain = {};
      state._forceBaselineWrite = true;
    }
  }

  const otherSpecState = {
    players: new Map()
  };

  // Main high runs pass
  if (REGION === 'fr' && !SKIP_RANKINGS) {
    const withBudget = async (budget, operation) => {
      if (rioSlowRequestBudget) throw new Error('Budget FR imbriqué');
      rioSlowRequestBudget = budget;
      try { return await operation(); } finally { rioSlowRequestBudget = null; }
    };
    const result = await runFrRefresh({
      root: rootDir, tailFile: RANKINGS_TAIL_FILE, season: SEASON, boards: LEADERBOARDS,
      publicRoots: EXPERIMENT_DIR ? [rootDir, dataDir] : [rootDir, dataDir, '/var/www/guez.io', '/var/www/guez.io/regions/fr'],
      key: p => getRankKey(p.name, resolvePlayerRealmSlug(p)),
      publicKey: p => allSpecsPlayerKey(p.name, resolvePlayerRealmSlug(p)),
      realmSlug: resolvePlayerRealmSlug,
      isPublicEligible: p => isPublicFrEligible(p.name, p.realmSlug || p.realm),
      seeds: loadInternalProfileCandidates()
        .filter(p => isPublicFrEligible(p.name, p.realm))
        .map(p => ({ ...p, realmSlug: resolveApiRealmSlug(p.realm) })),
      collectRankings: collectFrRealmRankings,
      publishList: ranks => processRankingsTail(ranks, { leaderboards: LEADERBOARDS, boardState, otherSpecState,
        tailPath: path.join(rootDir, 'data', 'mplus-activity', RANKINGS_TAIL_FILE),
        carryDataDir, parisDate, currentHour, profileBudget: 0, fillBoardGaps: false }),
      withBudget, skipRuns: SKIP_RUNS, slowBudgetOptions: { maxRequests: RANKINGS_PROFILE_BUDGET },
      discoverRunPage: async page => {
        const url = `https://raider.io/api/v1/mythic-plus/runs?season=${SEASON}&region=eu&affixes=all&page=${page}&access_key=${nextRioAccessKey()}`;
        const result = await fetchJson(url, 'runs');
        if (!Array.isArray(result?.rankings)) return null;
        const found = [];
        for (const ranked of result.rankings) for (const member of ranked.run?.roster || []) {
          const ch = member.character, slug = ch?.realm?.slug;
          if (ch?.name && slug && (isFrRealm(slug) || REGION_EXCEPTIONS.has(`${normalizeName(ch.name)}-${canonicalRealmSlug(slug)}`)))
            found.push({ name: ch.name, realm: ch.realm.name || slug, realmSlug: slug, profile: null });
        }
        return found;
      },
      fetchProfile: p => fetchProfile({ name: p.name }, resolveApiRealmSlug(p.realmSlug || p.realm)),
      fetchDetails: p => requestRioJson(`https://raider.io/api/characters/eu/${encodeURIComponent(resolveApiRealmSlug(p.realmSlug || p.realm))}/${encodeURIComponent(cleanDisplayName(p.name))}`, 10000),
      isPrivate: p => rioPrivateProfiles.has(rioProfileIdentityParts('eu', resolveApiRealmSlug(p.realmSlug || p.realm), cleanDisplayName(p.name))),
      assertActive: () => { if (rioAccessRefusal) throw rioAccessRefusal; },
      restoreProfile: p => ({ name: p.name, realm: p.realm, class: p.profile?.className || p.className,
        mythic_plus_scores_by_season: p.profile?.scoresBySeason || [], mythic_plus_ranks: p.profile?.ranks || {},
        active_spec_name: p.profile?.activeSpec, _rankingsRecentDungeons: p.profile?.recent_dungeons || [] }),
      pickSeason: pickSeasonData, evaluate: evaluateBoardProfile,
      summarize: (profile, all, at) => summarizeTailProfile(profile, LEADERBOARDS, all, at),
      prepareBoard: (id, rows) => {
        if (!boardState[id]) return { full: rows, top: rows.slice(0, TOP_SIZE), stateFiles: [] };
        const state = boardState[id];
        const full = rows.filter(p => p.score >= MIN_MYTHIC_SCORE);
        if (!Object.keys(state.initialFullRanks).length) {
          const previous = loadJson(path.join(carryDataDir, `full-leaderboard-${id}.json`), []);
          state.initialFullRanks = Object.fromEntries(previous.map(p => [getRankKey(p.name, p.realmSlug || p.realm), p.rank]));
        }
        const top = full.slice(0, TOP_SIZE).map(p => {
          const key = getRankKey(p.name, p.realmSlug || p.realm), initial = state.initialRanks[key]?.region;
          const initialFull = state.initialFullRanks[key];
          const change = initial > 0 && initial <= TOP_SIZE ? initial - p.rank
            : typeof initialFull === 'number' && initialFull > p.rank ? initialFull - p.rank : 0;
          state.lastRanks[key] = { region: p.rank };
          return { ...p, change };
        });
        const stateFiles = [];
        if (!SKIP_STATE_WRITE) {
          const add = (suffix, value) => stateFiles.push([path.join(stateDir, `${id}-${suffix}.json`), JSON.stringify(value, null, 2)]);
          if (isResetTime || state._forceBaselineWrite) {
            add('initial-ranks-8am', Object.fromEntries(top.map(p => [getRankKey(p.name, p.realmSlug || p.realm), { region: p.rank }])));
            add('initial-full-ranks-8am', Object.fromEntries(full.map(p => [getRankKey(p.name, p.realmSlug || p.realm), p.rank])));
            add('scores-at-8am', { ...state.scoresAt8am, _resetDate: parisDate });
          }
          add('daily-gain', state.dailyGain); add('last-known-scores', state.lastKnownScores); add('last-ranks', state.lastRanks);
        }
        return { full, top, stateFiles };
      },
      makeOtherRow: (profile, p) => {
        if (qualifiesAnyTrackedBoard(profile, LEADERBOARDS)) return null;
        const state = { players: new Map() };
        upsertOtherSpecPlayer(state, getRankKey(p.name, p.realmSlug || p.realm), profile,
          cleanDisplayName(p.name), resolveApiRealmSlug(p.realmSlug || p.realm), p.realm);
        return state.players.values().next().value || null;
      },
      makeRow: (profile, p, board) => {
        const state = { ...boardState[board.id], players: new Map() };
        upsertBoardPlayer(state, board, getRankKey(p.name, p.realmSlug || p.realm), profile,
          cleanDisplayName(p.name), resolveApiRealmSlug(p.realmSlug || p.realm), p.realm);
        return state.players.values().next().value || null;
      }
    });
    logApiBudget(runStartedAt, LEADERBOARDS.length);
    return result;
  }

  if (SKIP_RUNS) {
    console.log('⏭ --skip-runs: discovery pages skipped (seeds + carry only)');
  }
  // 14/11 : les pages Raider.io commencent à 0 (la page 0 = 20 meilleures clés était sautée).
  for (let page = 0; !SKIP_RUNS && page <= MAX_PAGES; page++) {
    const url = `https://raider.io/api/v1/mythic-plus/runs?region=eu&season=${SEASON}&page=${page}&access_key=${nextRioAccessKey()}`;
    const data = await fetchJson(url, 'runs');
    if (!data?.rankings?.length) {
      console.log(`   Page ${page} : fin des données`);
      break;
    }

    for (const ranked of data.rankings) {
      const roster = ranked.run?.roster || [];
      for (const member of roster) {
        await processRegionRosterMember(member, LEADERBOARDS, boardState, otherSpecState);
      }
    }

    if (page % 50 === 0) {
      const summary = LEADERBOARDS.map(b => `${b.label}: ${boardState[b.id].players.size}`).join(' | ');
      console.log(`   Page ${page} : ${summary}`);
    }
    await new Promise(r => setTimeout(r, 10));
  }

  // 14/11 rankings-fr : collecte par royaume (le crawl runs reste actif, il sert aussi de secours).
  let rankings = null;
  if (!SKIP_RANKINGS && REGION === 'fr') {
    rankings = await collectFrRealmRankings();
  }

  // Broad discovery pass — pages after pass 1 only (Pack A: no overlap with 1..MAX_PAGES)
  if (!SKIP_RUNS) {
    console.log(
      `🔍 Broad discovery pass for additional ${REGION} players (pages ${BROAD_PAGE_START}→${BROAD_PAGE_END})...`
    );
  }
  for (let page = BROAD_PAGE_START; !SKIP_RUNS && page <= BROAD_PAGE_END; page++) {
    const url = `https://raider.io/api/v1/mythic-plus/runs?region=eu&season=${SEASON}&page=${page}&access_key=${nextRioAccessKey()}`;
    const data = await fetchJson(url, 'runs');
    if (!data?.rankings?.length) {
      if (page > 700) break;
      continue;
    }

    for (const ranked of data.rankings) {
      const roster = ranked.run?.roster || [];
      for (const member of roster) {
        await processRegionRosterMember(member, LEADERBOARDS, boardState, otherSpecState);
      }
    }

    if (page % 30 === 0) {
      const summary = LEADERBOARDS.map(b => `${b.label}: ${boardState[b.id].players.size}`).join(' | ');
      console.log(`   Broad page ${page} : ${summary}`);
    }
    await new Promise(r => setTimeout(r, 10));
  }

  // Supplemental seeds pass (ensures key players like Epiroul-Hyjal are always considered
  // even if their runs weren't in the scanned high keys pages of /runs).
  console.log(`🌱 Supplemental seeds check for known ${REGION} players...`);
  for (const seed of SUPPLEMENTAL_SEEDS) {
    const realmSlug = resolveApiRealmSlug(seed.realm);
    const playerKey = `${normalizeName(seed.name)}-${canonicalRealmSlug(realmSlug)}`;
    const isInRegion = isFrRealm(realmSlug) || REGION_EXCEPTIONS.has(playerKey);
    if (!isInRegion) continue;

    for (const board of LEADERBOARDS) {
      if (seed.boards && !seed.boards.includes(board.id)) continue;

      const state = boardState[board.id];
      const uniqueKey = getRankKey(seed.name, realmSlug);
      if (state.players.has(uniqueKey)) continue;

      const profile = await getCachedProfile({ name: seed.name }, realmSlug);
      if (!profile) continue;

      const displayName = cleanDisplayName(seed.name);
      const realmName = profile.realm || seed.realm;
      if (upsertBoardPlayer(state, board, uniqueKey, profile, displayName, realmSlug, realmName)) {
        const score = state.lastKnownScores[uniqueKey];
        console.log(`   [SEED] ${board.label} added ${displayName}-${realmSlug} (score ${score}) via supplemental seed`);
      }
    }

    const uniqueKey = getRankKey(seed.name, realmSlug);
    const otherOnlySeed = Array.isArray(seed.boards) && seed.boards.length === 0;
    if (otherOnlySeed) {
      for (const board of LEADERBOARDS) {
        boardState[board.id].players.delete(uniqueKey);
      }
    }
    if (!otherSpecState.players.has(uniqueKey) || otherOnlySeed) {
      const profile = await getCachedProfile({ name: seed.name }, realmSlug);
      if (profile && (otherOnlySeed || !qualifiesAnyTrackedBoard(profile, LEADERBOARDS))) {
        const displayName = cleanDisplayName(seed.name);
        const realmName = profile.realm || seed.realm;
        if (upsertOtherSpecPlayer(otherSpecState, uniqueKey, profile, displayName, realmSlug, realmName)) {
          console.log(`   [SEED] Other specs added ${displayName}-${realmSlug} via supplemental seed`);
        }
      }
    }
  }

  await runInternalProfileDiscoveryPass(LEADERBOARDS, boardState, otherSpecState);

  if (rankings) {
    try {
      await processRankingsTail(rankings, {
      leaderboards: LEADERBOARDS,
      boardState,
      otherSpecState,
      tailPath: path.join(EXPERIMENT_DIR || projectRoot, 'data', 'mplus-activity', RANKINGS_TAIL_FILE),
      carryDataDir,
      parisDate,
      currentHour
    });
    } catch (err) {
      if (rioAccessRefusal) throw rioAccessRefusal;
      if (REGION === 'fr') throw err; // Private archive errors must stop subsequent publication.
      console.error(`   [RANKINGS] état précédent conservé, sortie du crawl runs maintenue : ${err.message}`);
    }
  }

  if (rioAccessRefusal) throw rioAccessRefusal;

  // Per board output
  for (const board of LEADERBOARDS) {
    const state = boardState[board.id];

    // Carry over for stability - use FULL previous leaderboard for better retention of recent top players
    // (the top50 file only has the final slice; full has all discovered + previous carry)
    let prevForCarry = loadJson(path.join(carryDataDir, `full-leaderboard-${board.id}.json`), []);
    if (prevForCarry.length === 0) {
      // fallback to the slim leaderboard file
      prevForCarry = loadJson(path.join(carryDataDir, `leaderboard-${board.id}.json`), []);
    }

    const prevLeaderboard = prevForCarry;
    if (Object.keys(state.initialFullRanks).length === 0 && prevLeaderboard.length > 0) {
      const bootstrapped = {};
      prevLeaderboard.forEach(p => {
        bootstrapped[getRankKey(p.name, p.realm)] = p.rank;
      });
      state.initialFullRanks = bootstrapped;
      console.log(`   [FULL-RANKS-BOOTSTRAP] ${board.label}: seeded ${Object.keys(bootstrapped).length} ranks from previous full leaderboard`);
    }
    let carriedCount = 0;
    let skippedAlreadyOnBoard = 0;
    let carryCacheHits = 0;
    let carryFreshFetches = 0;
    let droppedDuringCarry = [];

    for (const prev of prevLeaderboard) {
      const key = getRankKey(prev.name, prev.realm);
      // Pack A: already refreshed via runs/seeds/internal this run → keep, no re-fetch
      if (boardHasPlayer(state, prev.name, prev.realmSlug || prev.realm)) {
        skippedAlreadyOnBoard++;
        continue;
      }

      const slug = resolveApiRealmSlug(prev.realmSlug || prev.realm || '');
      const carryPlayerKey = `${normalizeName(prev.name)}-${canonicalRealmSlug(slug)}`;
      if (!isFrRealm(slug) && !REGION_EXCEPTIONS.has(carryPlayerKey)) continue;

      if (!slug) {
        console.log(`   [CARRY-DEBUG] ${board.label} SKIP ${prev.name}-${prev.realm}: no valid slug`);
        continue;
      }

      const { profile, fromCache } = await carryFetchProfile(prev, slug);
      if (fromCache) carryCacheHits++;
      else carryFreshFetches++;
      if (!profile && retainPrivateCarriedPlayer(state.players, key, prev, slug)) {
        carriedCount++;
        continue;
      }
      if (!profile) {
        console.log(`   [CARRY-DEBUG] ${board.label} SKIP ${prev.name}-${prev.realm}: profile fetch failed or null`);
        droppedDuringCarry.push({ name: prev.name, realm: prev.realm, reason: 'profile-fetch-failed' });
        continue;
      }

      const currentSpec = profile?.active_spec_name || 'unknown';
      const evaluated = evaluateBoardProfile(profile, board);

      if (!evaluated) {
        console.log(`   [CARRY-DEBUG] ${board.label} SKIP ${prev.name}-${prev.realm}: no qualifying score/spec (current=${currentSpec})`);
        droppedDuringCarry.push({ name: prev.name, realm: prev.realm, reason: `no-qualifying-score (current=${currentSpec})` });
        continue;
      }

      const displayName = cleanDisplayName(prev.name);
      if (!upsertBoardPlayer(state, board, key, profile, displayName, slug, prev.realm)) {
        continue;
      }
      carriedCount++;
    }

    console.log(
      `   [CARRY] ${board.label}: carried ${carriedCount} / attempted from prev ${prevLeaderboard.length}` +
        ` (skip-already-on-board ${skippedAlreadyOnBoard}, profile-cache ${carryCacheHits}, fresh ${carryFreshFetches})`
    );

    const sortedPlayers = Array.from(state.players.values())
      .filter((entry) => entry.score >= MIN_MYTHIC_SCORE)
      .sort((a, b) => b.score - a.score);

    const leaderboard = sortedPlayers
      .slice(0, TOP_SIZE)
      .map((entry, i) => {
        const currentRank = i + 1;
        const rankKey = getRankKey(entry.name, entry.realm);
        // Rank change since 8am:
        // - top50 at 8am → intra-top movement (initialRanks)
        // - outside top50 at 8am but now inside → climb from initialFullRanks (no 999 fallback)
        const initialTopRank = state.initialRanks[rankKey]?.region;
        let change = 0;
        if (initialTopRank != null && initialTopRank > 0 && initialTopRank <= TOP_SIZE) {
          change = initialTopRank - currentRank;
        } else {
          const initialFullRank = state.initialFullRanks[rankKey];
          if (typeof initialFullRank === 'number' && initialFullRank > currentRank) {
            change = initialFullRank - currentRank;
          }
        }
        return {
          ...entry,
          rank: currentRank,
          change: change,
          delta: state.dailyGain[rankKey] || 0,
        };
      });

    // === DEBUG: Report players who disappeared from previous top ===
    const newTopNames = new Set(leaderboard.map(e => getRankKey(e.name, e.realm)));
    const prevTopNames = new Set(prevLeaderboard.map(p => getRankKey(p.name, p.realm)));
    const disappeared = [...prevTopNames].filter(k => !newTopNames.has(k));
    if (disappeared.length > 0) {
      console.log(`   [DROPPED-DEBUG] ${board.label} : ${disappeared.length} players from previous leaderboard are no longer in top ${TOP_SIZE}`);
      // Log details for the first few (name-realm)
      disappeared.slice(0, 10).forEach(k => {
        const prevEntry = prevLeaderboard.find(p => getRankKey(p.name, p.realm) === k);
        if (prevEntry) {
          console.log(`      - ${prevEntry.name}-${prevEntry.realm} (was rank ~${prevEntry.rank || '?'}, score ${prevEntry.score})`);
        }
      });
    }

    leaderboard.forEach(entry => {
      const rankKey = getRankKey(entry.name, entry.realm);
      state.lastRanks[rankKey] = { region: entry.rank };
    });

    if (!SKIP_TWITCH) {
      const twitchCachePath = path.join(projectRoot, 'data', 'twitch-profiles-cache.json');
      try {
        const twitchProfiles = await resolveTwitchProfilesForPlayers(leaderboard, twitchCachePath, { concurrency: 1 });
        if (rioAccessRefusal) throw rioAccessRefusal;
        for (const entry of leaderboard) {
          const profile = twitchProfiles[leaderboardPlayerKey(entry.name, entry.realm)];
          if (profile?.handle) entry.twitch_profile = profile.handle;
        }
      } catch (err) {
        if (rioAccessRefusal) throw rioAccessRefusal;
        console.warn(`   [TWITCH] ${board.label}: enrichment skipped (${err.message})`);
      }
    }

    if (rioAccessRefusal) throw rioAccessRefusal;

    if (!SKIP_STATE_WRITE && (isResetTime || state._forceBaselineWrite)) {
      const nextInitial = {};
      leaderboard.forEach(entry => {
        nextInitial[getRankKey(entry.name, entry.realm)] = { region: entry.rank };
      });
      fs.writeFileSync(path.join(stateDir, `${board.id}-initial-ranks-8am.json`), JSON.stringify(nextInitial, null, 2));

      const nextInitialFull = {};
      sortedPlayers.forEach((entry, i) => {
        nextInitialFull[getRankKey(entry.name, entry.realm)] = i + 1;
      });
      fs.writeFileSync(path.join(stateDir, `${board.id}-initial-full-ranks-8am.json`), JSON.stringify(nextInitialFull, null, 2));
      state.initialFullRanks = nextInitialFull;

      // Persist the 8am scores snapshot (with _resetDate for the Paris day)
      // so that future runs compute deltas relative to the correct 8am-8am window.
      const scoresToSave = { ...state.scoresAt8am };
      scoresToSave._resetDate = parisDate;
      fs.writeFileSync(path.join(stateDir, `${board.id}-scores-at-8am.json`), JSON.stringify(scoresToSave, null, 2));
    }

    if (leaderboard.length === 0 && prevLeaderboard.length > 0) {
      console.error(`   [SAFETY] ${board.label}: refusing to write empty leaderboard (previous had ${prevLeaderboard.length} entries — likely API failure)`);
      continue;
    }

    // Write per region
    fs.writeFileSync(path.join(dataDir, `leaderboard-${board.id}.json`), JSON.stringify(leaderboard, null, 2));

    const fullLeaderboard = sortedPlayers.map((entry, i) => {
      const row = {
        rank: i + 1,
        name: entry.name,
        realm: entry.realm,
        score: entry.score,
        regionRank: entry.regionRank,
        euRank: entry.euRank,
        delta: entry.delta,
        profile_url: entry.profile_url,
        recent_dungeons: entry.recent_dungeons || []
      };
      if (entry.spec_name) row.spec_name = entry.spec_name;
      if (entry.spec_icon) row.spec_icon = entry.spec_icon;
      if (entry.scoreAll) row.scoreAll = entry.scoreAll;
      return row;
    });
    // 14/11 rankings-fr : JSON compact (même contenu, ~22 % plus léger à parser pour le navigateur).
    fs.writeFileSync(path.join(dataDir, `full-leaderboard-${board.id}.json`), JSON.stringify(fullLeaderboard));

    if (!SKIP_STATE_WRITE) {
      fs.writeFileSync(path.join(stateDir, `${board.id}-daily-gain.json`), JSON.stringify(state.dailyGain, null, 2));
      fs.writeFileSync(path.join(stateDir, `${board.id}-last-known-scores.json`), JSON.stringify(state.lastKnownScores, null, 2));
      fs.writeFileSync(path.join(stateDir, `${board.id}-last-ranks.json`), JSON.stringify(state.lastRanks, null, 2));
    }

    console.log(`✅ ${REGION} ${board.label} : ${leaderboard.length}/${sortedPlayers.length} joueurs uniques exportés`);

    // Also write at site root for FR (simple paths like before the regions change, so nginx serves easily)
    if (REGION === 'fr' && !EXPERIMENT_DIR) {
      fs.writeFileSync(path.join(rootDir, `leaderboard-${board.id}.json`), JSON.stringify(leaderboard, null, 2));
      fs.writeFileSync(path.join(rootDir, `full-leaderboard-${board.id}.json`), JSON.stringify(fullLeaderboard));
    }
  }

  // Other FR specs (classes/specs not covered by the 13 tracked boards)
  let prevOther = loadJson(path.join(carryDataDir, `full-leaderboard-${OTHER_SPECS_BOARD_ID}.json`), []);
  let otherCarried = 0;
  let otherSkipAlready = 0;
  let otherCacheHits = 0;
  let otherFresh = 0;
  for (const prev of prevOther) {
    const key = getRankKey(prev.name, prev.realm);
    if (boardHasPlayer(otherSpecState, prev.name, prev.realmSlug || prev.realm)) {
      otherSkipAlready++;
      continue;
    }

    const slug = resolveApiRealmSlug(prev.realmSlug || prev.realm || '');
    const carryPlayerKey = `${normalizeName(prev.name)}-${canonicalRealmSlug(slug)}`;
    if (!isFrRealm(slug) && !REGION_EXCEPTIONS.has(carryPlayerKey)) continue;
    if (!slug) continue;

    const { profile, fromCache } = await carryFetchProfile(prev, slug);
    if (fromCache) otherCacheHits++;
    else otherFresh++;
    if (!profile && retainPrivateCarriedPlayer(otherSpecState.players, key, prev, slug)) {
      otherCarried++;
      continue;
    }
    if (!profile || qualifiesAnyTrackedBoard(profile, LEADERBOARDS)) continue;

    const displayName = cleanDisplayName(prev.name);
    if (upsertOtherSpecPlayer(otherSpecState, key, profile, displayName, slug, prev.realm)) {
      otherCarried++;
    }
  }
  console.log(
    `   [CARRY] Other specs: carried ${otherCarried} / attempted from prev ${prevOther.length}` +
      ` (skip-already-on-board ${otherSkipAlready}, profile-cache ${otherCacheHits}, fresh ${otherFresh})`
  );

  const sortedOtherPlayers = Array.from(otherSpecState.players.values())
    .filter((entry) => entry.score >= ALL_SPECS_MIN_SCORE)
    .sort((a, b) => b.score - a.score);

  const fullOtherLeaderboard = sortedOtherPlayers.map((entry, i) => ({
    rank: i + 1,
    name: entry.name,
    realm: entry.realm,
    score: entry.score,
    regionRank: entry.regionRank,
    euRank: entry.euRank,
    delta: entry.delta || 0,
    profile_url: entry.profile_url,
    recent_dungeons: entry.recent_dungeons || [],
    spec_name: entry.spec_name,
    spec_icon: entry.spec_icon,
    ...(entry.scoreAll ? { scoreAll: entry.scoreAll } : {})
  }));

  // Discover Twitch from Raider.io for other-specs (not covered by tracked-board top lists).
  // Without this, players like Sarià-Hyjal keep a RIO social link but never enter the cache /
  // ALL SPECS Twitch icons / live panel.
  if (!SKIP_TWITCH && fullOtherLeaderboard.length > 0) {
    const twitchCachePath = path.join(rootDir, 'data', 'twitch-profiles-cache.json');
    try {
      const twitchProfiles = await resolveTwitchProfilesForPlayers(fullOtherLeaderboard, twitchCachePath, {
        concurrency: 1
      });
      if (rioAccessRefusal) throw rioAccessRefusal;
      let withTwitch = 0;
      for (const entry of fullOtherLeaderboard) {
        const profile = twitchProfiles[leaderboardPlayerKey(entry.name, entry.realm)];
        if (profile?.handle) {
          entry.twitch_profile = profile.handle;
          withTwitch += 1;
        }
      }
      console.log(`   [TWITCH] Other specs: ${withTwitch}/${fullOtherLeaderboard.length} handles from RIO/cache`);
    } catch (err) {
      if (rioAccessRefusal) throw rioAccessRefusal;
      console.warn(`   [TWITCH] Other specs: enrichment skipped (${err.message})`);
    }
  }

  if (rioAccessRefusal) throw rioAccessRefusal;

  fs.writeFileSync(
    path.join(dataDir, `full-leaderboard-${OTHER_SPECS_BOARD_ID}.json`),
    JSON.stringify(fullOtherLeaderboard)
  );
  if (REGION === 'fr' && !EXPERIMENT_DIR) {
    fs.writeFileSync(
      path.join(rootDir, `full-leaderboard-${OTHER_SPECS_BOARD_ID}.json`),
      JSON.stringify(fullOtherLeaderboard)
    );
  }
  console.log(`✅ ${REGION} Other specs : ${fullOtherLeaderboard.length} joueurs uniques exportés (min score ${ALL_SPECS_MIN_SCORE})`);

  await exportAllSpecsMergedLeaderboard({
    rootDir,
    dataDir,
    carryDataDir,
    leaderboards: LEADERBOARDS
  });

  logApiBudget(runStartedAt, LEADERBOARDS.length);
}

async function main() {
  if (!acquireLeaderboardLock()) {
    if (!FORCE_RUN) {
      console.log('⏭️  update-leaderboard already running (lock), skip');
      return;
    }
    console.log('⚠️  --force: removing existing lock and retrying');
    try {
      fs.unlinkSync(LOCK_PATH);
    } catch {
      /* ignore */
    }
    if (!acquireLeaderboardLock()) {
      console.error('❌ Could not acquire lock even with --force');
      process.exit(1);
    }
  }

  const release = () => releaseLeaderboardLock();
  process.on('exit', release);
  process.on('SIGINT', () => {
    release();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    release();
    process.exit(143);
  });

  try {
    const { withFrWriterLock, syncPublicLeaderboards } = require('../lib/rio-fr-streaming');
    const root = path.resolve(__dirname, '..');
    if (REGION !== 'fr') {
      await updateLeaderboard();
    } else {
      // Only this CLI waits; admin/discovery still fail immediately on BUSY.
      const deadline = performance.now() + 60_000;
      let waitLogged = false;
      for (;;) {
        let operationStarted = false;
        try {
          await withFrWriterLock(root, async () => {
            operationStarted = true;
            const result = await updateLeaderboard();
            if (!result?.mirrorsCommitted) syncPublicLeaderboards(root, '/var/www/guez.io', { classificationsOnly: true });
          });
          break;
        } catch (error) {
          if (operationStarted || error.code !== 'FR_WRITER_BUSY' || FORCE_RUN || EXPERIMENT_DIR) throw error;
          const remaining = deadline - performance.now();
          if (remaining <= 0) throw error;
          if (!waitLogged) {
            console.log('[FR LOCK] BUSY: waiting at most 60s before the crawl');
            waitLogged = true;
          }
          await new Promise(resolve => setTimeout(resolve, Math.min(1000, remaining)));
          if (performance.now() >= deadline) throw error;
        }
      }
    }
  } catch (err) {
    console.error('Erreur:', err);
    release();
    process.exit(1);
  }
  release();
}

if (require.main === module) {
  main();
} else {
  // Tests sur la box uniquement (aucun effet pour le cron).
  module.exports = { updateLeaderboard, collectFrRealmRankings, processRankingsTail, rankingRowFromItem, BOARDS, PROFILE_MATCHERS, apiBudget, requestRioJson, fillTop100Gaps, orderRankingsHydration, mayEnterTop100, isPublicFrEligible };
}

/* NuitNoire - serveur Loup-Garou reseau local (WebSocket pur, aucun cloud) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

/* Code invite requis pour acceder au jeu (variable d'env NN_ACCESS_CODE, 'LOUP' par defaut ; chaine vide = acces libre) */
const ACCESS_CODE = (process.env.NN_ACCESS_CODE !== undefined ? process.env.NN_ACCESS_CODE : 'LOUP').trim();

/* ---------- Salons ---------- */
const rooms = new Map(); // code -> room

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({length:4}, () => chars[Math.floor(Math.random()*chars.length)]).join(''); }
  while (rooms.has(c));
  return c;
}

const ROLES = {
  LOUP:    { name: 'Loup-Garou', team: 'LOUPS' },
  VILLAGEOIS: { name: 'Villageois', team: 'VILLAGE' },
  VOYANTE: { name: 'Voyante', team: 'VILLAGE' },
  SORCIERE:{ name: 'Sorciere', team: 'VILLAGE' },
  CHASSEUR:{ name: 'Chasseur', team: 'VILLAGE' },
};

function newRoom() {
  const room = {
    code: makeCode(),
    players: new Map(), // id -> player
    waiting: new Map(), // id -> demande en attente d'approbation
    phase: 'LOBBY',     // LOBBY, NUIT, JOUR, VOTE, FIN
    day: 0,
    votes: new Map(),   // voterId -> targetId (vote du jour)
    wolfVotes: new Map(),
    witchSave: null, witchKill: null, witchUsed: false,
    witchNotified: false,
    nightDone: new Set(),
    pendingHunter: null,
    lastVictim: null,
    timer: null,
    discussionSeconds: 120,
  };
  rooms.set(room.code, room);
  return room;
}

function distributeRoles(room) {
  const ids = [...room.players.keys()];
  const n = ids.length;
  const wolves = Math.max(1, Math.round(n / 4));
  const roles = [];
  for (let i = 0; i < wolves; i++) roles.push('LOUP');
  roles.push('VOYANTE'); roles.push('SORCIERE'); roles.push('CHASSEUR');
  while (roles.length < n) roles.push('VILLAGEOIS');
  for (let i = roles.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [roles[i], roles[j]] = [roles[j], roles[i]]; }
  ids.forEach((id, i) => { room.players.get(id).role = roles[i]; room.players.get(id).alive = true; });
}

function roleCounts(room, team) {
  let c = 0;
  for (const p of room.players.values()) if (p.alive && ROLES[p.role].team === team) c++;
  return c;
}

function checkWin(room) {
  const l = roleCounts(room, 'LOUPS'), v = roleCounts(room, 'VILLAGE');
  if (l === 0) { endGame(room, 'VILLAGE'); return true; }
  if (l > v) { endGame(room, 'LOUPS'); return true; }
  return false;
}

function endGame(room, team) {
  room.phase = 'FIN';
  if (room.timer) clearTimeout(room.timer);
  broadcast(room, { type: 'FIN', team, roles: publicRoles(room) });
}

function publicRoles(room) {
  const out = {};
  for (const p of room.players.values()) out[p.name] = ROLES[p.role].name;
  return out;
}

function notifyHost(room) {
  const host = [...room.players.values()].find(p => p.host && p.ws.readyState === 1);
  if (!host) return;
  host.ws.send(JSON.stringify({ type: 'DEMANDES', list: [...room.waiting.values()].map(w => ({ id: w.id, name: w.name })) }));
}

function aliveList(room) {
  return [...room.players.values()].filter(p => p.alive).map(p => ({ id: p.id, name: p.name }));
}

function broadcast(room, msg) {
  for (const p of room.players.values()) {
    if (p.ws.readyState === 1) p.ws.send(JSON.stringify(msg));
  }
}

/* ---------- Phases ---------- */
/* Evenements de nuit aleatoires */
const EVENEMENTS = [
  { id: 'NUIT_CALME',   titre: 'Nuit calme',      texte: 'La nuit est calme. Rien à signaler.', p: 0.4 },
  { id: 'PLEINE_LUNE',  titre: 'Pleine lune',     texte: 'Pleine lune : la Sorcière est brouillée, elle ne peut pas sauver de victime cette nuit.', p: 0.2 },
  { id: 'BRUME',        titre: 'Brume épaisse',   texte: 'Une brume épaisse trouble la Voyante : sa vision sera floue.', p: 0.2 },
  { id: 'BONNE_GARDE',  titre: 'Bonne garde',     texte: 'Le village a monté la garde : les loups ne tueront personne cette nuit.', p: 0.2 },
];
function drawEvent() {
  const x = Math.random();
  let acc = 0;
  for (const e of EVENEMENTS) { acc += e.p; if (x <= acc) return e; }
  return EVENEMENTS[0];
}

function startNight(room) {
  room.phase = 'NUIT';
  room.day++;
  if (room.timer) clearTimeout(room.timer);
  room.wolfVotes = new Map();
  room.witchSave = null; room.witchKill = null;
  room.witchNotified = false;
  room.nightDone = new Set();
  room.evenement = drawEvent();
  for (const p of room.players.values()) {
    if (!p.alive) continue;
    const msg = { type: 'NUIT', day: room.day, texte: NUIT_TEXT[p.role] || NUIT_TEXT.VILLAGEOIS, evenement: { titre: room.evenement.titre, texte: room.evenement.texte } };
    if (p.role === 'LOUP') msg.vibre = true;
    p.ws.send(JSON.stringify(msg));
  }
  askNightRoles(room);
  room.timer = setTimeout(() => { if (room.phase === 'NUIT') resolveNight(room); }, 45000);
}

function askNightRoles(room) {
  for (const p of room.players.values()) {
    if (!p.alive) continue;
    const msg = { type: 'ACTION_NUIT', alive: aliveList(room) };
    if (p.role === 'LOUP') {
      msg.role = 'LOUP';
      msg.wolves = [...room.players.values()].filter(q => q.alive && q.role === 'LOUP').map(q => q.name);
    } else if (p.role === 'VOYANTE') msg.role = 'VOYANTE';
    else if (p.role === 'SORCIERE') { msg.role = 'SORCIERE'; msg.saveLeft = !room.witchUsed; }
    else continue;
    p.ws.send(JSON.stringify(msg));
  }
}

function killPlayer(room, targetId, cause) {
  const t = room.players.get(targetId);
  if (!t || !t.alive) return null;
  t.alive = false;
  broadcast(room, { type: 'MORT', name: t.name, cause, roleRevele: t.role });
  if (t.role === 'CHASSEUR') room.pendingHunter = t;
  return t;
}

function resolveNight(room) {
  // depouillement des votes loups
  const tally = new Map();
  for (const t of room.wolfVotes.values()) tally.set(t, (tally.get(t)||0)+1);
  let victim = null, best = 0, tie = false;
  for (const [id, c] of tally) { if (c > best) { best = c; victim = id; tie = false; } else if (c === best) tie = true; }
  if (victim !== null && !tie) {
    const ev = room.evenement ? room.evenement.id : 'NUIT_CALME';
    if (ev === 'BONNE_GARDE') {
      broadcast(room, { type: 'LOG', text: '🛡️ La garde du village a repoussé les loups !' });
    } else if (ev === 'PLEINE_LUNE') {
      broadcast(room, { type: 'LOG', text: '🌕 La pleine lune a brouillé la Sorcière.' });
      killPlayer(room, victim, 'NUIT');
    } else if (room.witchSave === victim) { room.witchUsed = true; broadcast(room, { type: 'LOG', text: 'La Sorciere a sauve la victime.' }); }
    else if (room.witchSave === true) { room.witchUsed = true; }
    else { killPlayer(room, victim, 'NUIT'); }
  }
  if (room.witchKill) { room.witchUsed = true; killPlayer(room, room.witchKill, 'SORCIERE'); }
  afterDeaths(room, () => startDay(room));
}

function wolfVictim(room) {
  const tally = new Map();
  for (const t of room.wolfVotes.values()) tally.set(t, (tally.get(t)||0)+1);
  let victim = null, best = 0, tie = false;
  for (const [id, c] of tally) { if (c > best) { best = c; victim = id; tie = false; } else if (c === best) tie = true; }
  return (victim !== null && !tie) ? victim : null;
}

function notifyWitch(room) {
  if (room.witchNotified) return;
  room.witchNotified = true;
  const witch = [...room.players.values()].find(p => p.alive && p.role === 'SORCIERE' && !room.witchUsed);
  if (!witch) return;
  const victim = wolfVictim(room);
  witch.ws.send(JSON.stringify({
    type: 'ACTION_NUIT', role: 'SORCIERE', saveLeft: !(room.evenement && room.evenement.id === 'PLEINE_LUNE'),
    victimId: victim, victimName: victim ? room.players.get(victim).name : null,
    alive: aliveList(room),
  }));
}

const NUIT_TEXT = {
  LOUP: 'C\u2019est la nuit, le village dort. Toi, tu es Loup-Garou : avec tes complices, choisissez un villageois \u00e0 d\u00e9vorer. Les innocents ne doivent rien entendre.',
  VOYANTE: 'C\u2019est la nuit, le village dort. Toi, tu es la Voyante : espionne le r\u00f4le d\u2019un joueur, cette info guidera le village.',
  SORCIERE: 'C\u2019est la nuit, le village dort. Toi, tu es la Sorci\u00e8re : deux potions, une de vie pour sauver la victime, une de mort. Chacune ne sert qu\u2019une fois.',
  CHASSEUR: 'C\u2019est la nuit, le village dort. Toi, tu es le Chasseur : dors tranquille, mais si tu meurs, ton dernier coup emportera un joueur de ton choix.',
  VILLAGEOIS: 'C\u2019est la nuit, le village dort. Toi, tu es Villageois : tu ne peux rien faire cette nuit. Prie pour survivre jusqu\u2019\u00e0 l\u2019aube.',
};

const JOUR_TEXT = 'C\u2019est le jour, le village se r\u00e9veille. La discussion commence : accusez, d\u00e9fendez-vous, rep\u00e9rez les incoh\u00e9rences. Qui accuse trop vite ? Qui reste trop silencieux ? Le vote d\u00e9cidera.';

const VOTE_TEXT = 'Le vote est ouvert : d\u00e9signez le suspect le plus louche. Exclusion \u00e0 la majorit\u00e9 absolue des votes (\u00e9galit\u00e9 ou dispersion = personne). Le r\u00f4le de l\u2019exclu sera r\u00e9v\u00e9l\u00e9.';

function startDay(room) {
  room.phase = 'JOUR';
  room.votes = new Map();
  broadcast(room, { type: 'JOUR', day: room.day, texte: JOUR_TEXT, alive: aliveList(room) });
  room.timer = setTimeout(() => startVote(room), room.discussionSeconds * 1000);
  broadcast(room, { type: 'TIMER', seconds: room.discussionSeconds });
}

function startVote(room) {
  if (room.phase !== 'JOUR') return;
  room.phase = 'VOTE';
  room.votes = new Map();
  broadcast(room, { type: 'VOTE', texte: VOTE_TEXT, alive: aliveList(room) });
}

function resolveVote(room) {
  const tally = new Map();
  for (const t of room.votes.values()) tally.set(t, (tally.get(t)||0)+1);
  let victim = null, best = 0, tie = false;
  for (const [id, c] of tally) { if (c > best) { best = c; victim = id; tie = false; } else if (c === best) tie = true; }
  const totalVotes = room.votes.size;
  const majoriteAbsolue = victim !== null && !tie && best * 2 > totalVotes;
  if (majoriteAbsolue) {
    const l = roleCounts(room, 'LOUPS'), v = roleCounts(room, 'VILLAGE');
    killPlayer(room, victim, 'VOTE');
    if (l === 0) { endGame(room, 'VILLAGE'); return; }
    if (l > v) { endGame(room, 'LOUPS'); return; }
    // dernier souffle : 30 s de parole pour le condamne
    room.souffle = { id: victim };
    broadcast(room, { type: 'DERNIER_SOUFFLE', name: room.players.get(victim).name, seconds: 30 });
    if (room.timer) clearTimeout(room.timer);
    room.timer = setTimeout(() => {
      room.souffle = null;
      broadcast(room, { type: 'FIN_SOUFFLE' });
      afterDeaths(room, () => startNight(room));
    }, 30000);
    return;
  }
  broadcast(room, { type: 'LOG', text: 'Pas de majorite absolue : personne n\u2019est exclu.' });
  afterDeaths(room, () => startNight(room));
}

function afterDeaths(room, next) {
  if (room.pendingHunter) { promptHunter(room, next); return; }
  if (!checkWin(room)) next();
}

function promptHunter(room, next) {
  const h = room.pendingHunter; room.pendingHunter = null;
  room.hunterNext = next;
  room.hunterActive = { id: h.id };
  broadcast(room, { type: 'CHASSEUR', name: h.name, alive: aliveList(room).filter(p => p.id !== h.id) });
  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => hunterShot(room, null), 20000); // garde-fou : le chasseur ne repond pas
}

function hunterShot(room, targetId) {
  if (!room.hunterActive) return;
  room.hunterActive = null;
  if (room.timer) clearTimeout(room.timer);
  if (targetId) killPlayer(room, targetId, 'CHASSEUR');
  const next = room.hunterNext || (() => startNight(room));
  room.hunterNext = null;
  afterDeaths(room, next); // permet un chasseur en chaine
}

/* ---------- Serveur ---------- */
const server = http.createServer((req, res) => {
  let file = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  if (LOGO_ROUTES.includes(file)) {
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
    res.end(logoBuf);
    return;
  }
  const p = path.join(__dirname, 'public', file);
  if (!p.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(p)) {
    res.writeHead(404); res.end('404'); return;
  }
  res.writeHead(200, { 'Content-Type': mime(path.extname(p)), 'Cache-Control': 'no-cache, must-revalidate' });
  fs.createReadStream(p).pipe(res);
});

function mime(ext) {
  return { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }[ext] || 'application/octet-stream';
}

/* logo (embarque en base64, decode au demarrage) */
const logoB64 = fs.readFileSync(path.join(__dirname, 'public', 'logo.b64'), 'utf8').replace(/\s+/g, '');
const logoBuf = Buffer.from(logoB64, 'base64');
const LOGO_ROUTES = ['/logo.jpg', '/logo.png', '/apple-touch-icon.png', '/apple-touch-icon.jpg', '/favicon.ico'];
const wss = new WebSocketServer({ server });
let nextId = 1;

wss.on('connection', (ws) => {
  let player = null, room = null;

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (ws.__player && player !== ws.__player) { player = ws.__player; room = ws.__room; }
    switch (m.type) {
      case 'ACCESS': {
        if (!ACCESS_CODE || String(m.code || '').trim().toUpperCase() === ACCESS_CODE.toUpperCase()) {
          ws.__access = true;
          ws.send(JSON.stringify({ type: 'ACCESS_OK' }));
        } else {
          ws.send(JSON.stringify({ type: 'ERREUR', text: 'Code invit\u00e9 invalide.' }));
        }
        break;
      }
      case 'LIST_SALONS': {
        if (ACCESS_CODE && !ws.__access) { ws.send(JSON.stringify({ type: 'ERREUR', text: 'Code invit\u00e9 requis.' })); return; }
        ws.send(JSON.stringify({ type: 'SALONS', salons: [...rooms.values()].filter(r => r.phase === 'LOBBY').map(r => ({ code: r.code, count: r.players.size })) }));
        break;
      }
      case 'CREATE': {
        if (ACCESS_CODE && !ws.__access) { ws.send(JSON.stringify({ type: 'ERREUR', text: 'Code invit\u00e9 requis.' })); return; }
        room = newRoom();
        player = { id: nextId++, name: (m.name || 'Joueur').slice(0, 20), ws, role: null, alive: true, host: true };
        room.players.set(player.id, player);
        ws.__player = player; ws.__room = room;
        ws.send(JSON.stringify({ type: 'BIENVENUE', code: room.code, you: player.name, host: true }));
        broadcast(room, { type: 'LOBBY', players: [...room.players.values()].map(p => ({ name: p.name, host: p.host })), code: room.code });
        break;
      }
      case 'JOIN': {
        if (ACCESS_CODE && !ws.__access) { ws.send(JSON.stringify({ type: 'ERREUR', text: 'Code invit\u00e9 requis.' })); return; }
        if (!room) room = rooms.get((m.code || '').toUpperCase());
        if (!room || room.phase !== 'LOBBY') {
          ws.send(JSON.stringify({ type: 'ERREUR', text: 'Salon introuvable ou partie en cours.' })); return;
        }
        const nm = (m.name || 'Joueur').slice(0, 20);
        // reconnexion d'un joueur deconnecte du salon
        const prev = [...room.players.values()].find(p => p.name === nm && p.ws.readyState !== 1);
        if (prev) {
          prev.ws = ws; player = prev; ws.__player = prev; ws.__room = room;
          ws.send(JSON.stringify({ type: 'BIENVENUE', code: room.code, you: prev.name, host: prev.host }));
          broadcast(room, { type: 'LOBBY', players: [...room.players.values()].map(p => ({ name: p.name, host: p.host })), code: room.code });
          break;
        }
        const existing = [...room.players.values()].find(p => p.name === nm && p.ws.readyState === 1);
        if (existing) { ws.send(JSON.stringify({ type: 'ERREUR', text: 'Pseudo deja pris.' })); return; }
        // demande d'acces : le createur doit approuver
        const pend = { id: nextId++, name: nm, ws, timer: null };
        room.waiting.set(pend.id, pend);
        ws.__pend = pend; ws.__pendRoom = room;
        pend.timer = setTimeout(() => {
          if (room.waiting.delete(pend.id)) notifyHost(room);
        }, 90000);
        notifyHost(room);
        ws.send(JSON.stringify({ type: 'EN_ATTENTE' }));
        break;
      }
      case 'APPROUVE': {
        if (!player?.host || !room || room.phase !== 'LOBBY') return;
        const pend = room.waiting.get(m.id);
        if (!pend) return;
        clearTimeout(pend.timer);
        room.waiting.delete(m.id);
        if (pend.ws === ws) { ws.__pend = null; }
        if (pend.ws.__pend === pend) pend.ws.__pend = null;
        pend.ws.__pendRoom = null;
        notifyHost(room);
        if (m.ok === false) {
          pend.ws.send(JSON.stringify({ type: 'REFUSE' }));
          return;
        }
        const np = { id: pend.id, name: pend.name, ws: pend.ws, role: null, alive: true, host: false };
        room.players.set(np.id, np);
        pend.ws.__player = np; pend.ws.__room = room;
        pend.ws.send(JSON.stringify({ type: 'BIENVENUE', code: room.code, you: np.name, host: false }));
        broadcast(room, { type: 'LOBBY', players: [...room.players.values()].map(p => ({ name: p.name, host: p.host })), code: room.code });
        break;
      }
      case 'START': {
        if (!player?.host || !room) return;
        if (room.players.size < 4) { ws.send(JSON.stringify({ type: 'ERREUR', text: 'Minimum 4 joueurs.' })); return; }
        if (room.phase !== 'LOBBY') return;
        distributeRoles(room);
        for (const p of room.players.values()) {
          p.ws.send(JSON.stringify({ type: 'ROLE', role: ROLES[p.role].name, team: ROLES[p.role].team }));
        }
        startNight(room);
        break;
      }
      case 'TIMER_SET': if (player?.host && room && room.phase === 'LOBBY') { room.discussionSeconds = Math.min(600, Math.max(30, m.seconds)); broadcast(room, { type: 'LOG', text: 'Discussion fixee a ' + room.discussionSeconds + 's.' }); } break;
      case 'VOTE_NUIT': {
        if (!room || room.phase !== 'NUIT' || !player?.alive) return;
        if (player.role === 'LOUP') {
          room.nightDone.add('LOUP-' + player.id);
          if (m.target !== null && m.target !== undefined) room.wolfVotes.set(player.id, m.target);
          notifyWitch(room);
        }
        if (player.role === 'VOYANTE') {
          room.nightDone.add('VOYANTE');
          if (m.target !== null && m.target !== undefined) {
            const t = room.players.get(m.target);
            if (!t) return;
            if (room.evenement && room.evenement.id === 'BRUME' && aliveCount(room) > 2) {
              const others = aliveList(room).filter(p => p.id !== m.target && p.id !== player.id);
              const decoy = others[Math.floor(Math.random() * others.length)];
              const cands = Math.random() < 0.5 ? [t.name, decoy.name] : [decoy.name, t.name];
              player.ws.send(JSON.stringify({ type: 'VISION_FLOU', role: ROLES[t.role].name, cands }));
            } else {
              player.ws.send(JSON.stringify({ type: 'VISION', name: t.name, role: ROLES[t.role].name }));
            }
          }
        }
        if (player.role === 'SORCIERE') {
          room.nightDone.add('SORCIERE');
          if (m.save === true) { room.witchSave = m.victimId || wolfVictim(room) || true; room.witchUsed = true; }
          if (m.kill) { room.witchKill = m.kill; room.witchUsed = true; }
        }
        maybeResolveNight(room);
        break;
      }
      case 'VOTE_JOUR': {
        if (!room || room.phase !== 'VOTE' || !player?.alive) return;
        room.votes.set(player.id, m.target);
        broadcast(room, { type: 'VOTES_PARTIELS', count: room.votes.size, total: roleCounts(room, 'LOUPS') + roleCounts(room, 'VILLAGE') });
        if (room.votes.size >= aliveCount(room)) resolveVote(room);
        break;
      }
      case 'CHAT': {
        if (!room || !player) return;
        const text = String(m.text || '').slice(0, 300).trim();
        if (!text) return;
        if (room.souffle) {
          if (player.id === room.souffle.id) broadcast(room, { type: 'CHAT', from: player.name, text, canal: 'souffle' });
          return;
        }
        if (!player.alive) return;
        if (room.phase === 'NUIT') {
          // seuls les loups vivants peuvent chuchoter entre eux
          if (player.role !== 'LOUP') return;
          for (const q of room.players.values()) {
            if (q.alive && q.role === 'LOUP' && q.ws.readyState === 1) {
              q.ws.send(JSON.stringify({ type: 'CHAT', from: player.name, text, canal: 'loups' }));
            }
          }
        } else {
          broadcast(room, { type: 'CHAT', from: player.name, text, canal: 'village' });
        }
        break;
      }
      case 'CHASSEUR_SHOT': if (room && room.hunterActive && player?.id === room.hunterActive.id) hunterShot(room, m.target); break;
    }
  });

  ws.on('close', () => {
    if (ws.__pend && ws.__pendRoom) {
      const pr = ws.__pendRoom;
      clearTimeout(ws.__pend.timer);
      pr.waiting.delete(ws.__pend.id);
      notifyHost(pr);
    }
    if (room && player) {
      broadcast(room, { type: 'LOG', text: player.name + ' s\u2019est deconnecte.' });
      player.ws = { readyState: 3, send(){} };
      if (room.phase === 'LOBBY') room.players.delete(player.id);
    }
  });
});

function aliveCount(room) { let c = 0; for (const p of room.players.values()) if (p.alive) c++; return c; }

function maybeResolveNight(room) {
  if (room.phase !== 'NUIT') return;
  const alive = [...room.players.values()].filter(p => p.alive);
  const wolves = alive.filter(p => p.role === 'LOUP');
  const wolvesDone = wolves.every(w => room.nightDone.has('LOUP-' + w.id));
  const seerDone = !alive.some(p => p.role === 'VOYANTE') || room.nightDone.has('VOYANTE');
  const witch = alive.find(p => p.role === 'SORCIERE' && !room.witchUsed);
  const witchDone = !witch || room.nightDone.has('SORCIERE') || !room.witchNotified;
  if (wolvesDone && seerDone && witchDone) resolveNight(room);
}

server.listen(PORT, () => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
  console.log('NuitNoire demarre. Les joueurs rejoignent sur :');
  for (const ip of ips) console.log('  http://' + ip + ':' + PORT);
  if (!ips.length) console.log('  http://localhost:' + PORT + ' (aucune IP locale detectee)');
});

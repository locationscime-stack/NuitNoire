/* NuitNoire - client */
const $ = (id) => document.getElementById(id);
let ws = null, myRole = null, witchVictim = null, myName = '', roomCode = '';
let joined = false, outbox = [], salonsTimer = null;

/* Illustrations par phase */
function setPhaseImage(key) {
  const g = document.querySelector('.banner-game');
  if (g && window.NN_IMAGES && window.NN_IMAGES[key]) g.src = window.NN_IMAGES[key];
}

/* Diaporama des ecrans d'accueil et de salon */
const SLIDES = ['brume', 'loupNuit', 'villageArche', 'villageRue', 'nuit', 'jour', 'fin'];
let slideIdx = 0;
function startSlideshow() {
  for (const img of document.querySelectorAll('.nn-img:not(.banner-game)')) {
    if (window.NN_IMAGES && window.NN_IMAGES[SLIDES[slideIdx]]) img.src = window.NN_IMAGES[SLIDES[slideIdx]];
  }
  setInterval(() => {
    slideIdx = (slideIdx + 1) % SLIDES.length;
    for (const img of document.querySelectorAll('.nn-img:not(.banner-game)')) {
      if (!img.closest('#screen-game') && window.NN_IMAGES[SLIDES[slideIdx]]) img.src = window.NN_IMAGES[SLIDES[slideIdx]];
    }
  }, 5000);
}

/* Ambiance sonore Web Audio (nuit / jour) */
let audioCtx = null, audioNodes = [], soundOn = false, currentSound = null;
function stopAmbiance() {
  for (const n of audioNodes) {
    if (n._howlTimer) { clearInterval(n._howlTimer); continue; }
    try { n.stop ? n.stop() : n.disconnect(); } catch (e) {}
  }
  audioNodes = [];
}
function playAmbiance(kind) {
  currentSound = kind;
  if (!soundOn) return;
  stopAmbiance();
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const master = audioCtx.createGain();
  master.gain.value = 0;
  master.connect(audioCtx.destination);
  master.gain.linearRampToValueAtTime(kind === 'nuit' ? 0.05 : 0.045, audioCtx.currentTime + 2);
  if (kind === 'jour') {
    // eau : bruit blanc filtre en bandpass, flux lent
    const len = audioCtx.sampleRate * 2;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
    const water = audioCtx.createBufferSource();
    water.buffer = buf; water.loop = true;
    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 550; bp.Q.value = 0.7;
    const wg = audioCtx.createGain(); wg.gain.value = 0.02;
    const wLfo = audioCtx.createOscillator(); wLfo.frequency.value = 0.13;
    const wLfoG = audioCtx.createGain(); wLfoG.gain.value = 0.012;
    wLfo.connect(wLfoG); wLfoG.connect(wg.gain); wLfo.start();
    water.connect(bp); bp.connect(wg); wg.connect(audioCtx.destination);
    water.start();
    audioNodes.push(water, wg, wLfo);
    // oiseaux : gazouillis aleatoires
    const chirp = () => {
      if (!soundOn || !audioCtx) return;
      const t0 = audioCtx.currentTime;
      const n = 2 + Math.floor(Math.random() * 3); // 2 a 4 notes
      const baseF = 2200 + Math.random() * 1600;
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.type = 'sine';
      for (let k = 0; k < n; k++) {
        const t = t0 + k * 0.14;
        o.frequency.setValueAtTime(baseF, t);
        o.frequency.exponentialRampToValueAtTime(baseF * (1.25 + Math.random() * 0.3), t + 0.05);
        o.frequency.exponentialRampToValueAtTime(baseF * 0.85, t + 0.11);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.035, t + 0.02);
        g.gain.linearRampToValueAtTime(0, t + 0.12);
      }
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + n * 0.14 + 0.2);
    };
    setTimeout(chirp, 1500);
    audioNodes.push({ _howlTimer: setInterval(chirp, 4500) });
  }
  const base = kind === 'nuit' ? 55 : 110;
  const drone = [];
  [[1, 'sine', 1], [1.5, 'sine', 0.35], [2.02, 'triangle', 0.2]].forEach(([mult, type, vol]) => {
    const o = audioCtx.createOscillator();
    o.type = type; o.frequency.value = base * mult;
    const g = audioCtx.createGain(); g.gain.value = vol;
    o.connect(g); g.connect(master); o.start();
    audioNodes.push(o); if (drone.length === 0) drone.push(o);
  });
  const lfo = audioCtx.createOscillator();
  lfo.frequency.value = kind === 'nuit' ? 0.07 : 0.15;
  const lfoGain = audioCtx.createGain();
  lfoGain.gain.value = kind === 'nuit' ? 8 : 3;
  lfo.connect(lfoGain); lfoGain.connect(drone[0].frequency); lfo.start();
  audioNodes.push(lfo);
  audioNodes.push(master);
  if (kind === 'nuit') {
    const howl = () => {
      if (!soundOn || !audioCtx) return;
      const t = audioCtx.currentTime;
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(200, t);
      o.frequency.exponentialRampToValueAtTime(420, t + 0.9);
      o.frequency.exponentialRampToValueAtTime(280, t + 2.4);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.5);
      g.gain.linearRampToValueAtTime(0, t + 2.6);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + 2.7);
    };
    setTimeout(howl, 3000);
    audioNodes.push({ _howlTimer: setInterval(howl, 22000) });
  }
}
$('btn-sound').onclick = () => {
  soundOn = !soundOn;
  $('btn-sound').textContent = soundOn ? '🔊 Musique' : '🔇 Musique';
  if (soundOn) { if (currentSound) playAmbiance(currentSound); }
  else stopAmbiance();
};

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return new WebSocket(proto + '://' + location.host);
}

function send(m) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  else { outbox.push(m); ensureWs(); }
}
function ensureWs() {
  if (ws && ws.readyState <= 1) return;
  ws = connect();
  ws.onopen = () => { const q = outbox; outbox = []; for (const m of q) send(m); };
  ws.onmessage = onMessage;
  ws.onclose = () => { ws = null; if (joined) log('Connexion perdue.'); joined = false; };
}

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
  $(id).classList.remove('hidden');
}

function log(text) {
  const d = document.createElement('div'); d.textContent = text;
  $('log').prepend(d);
}

$('btn-access').onclick = () => { $('err-access').textContent = ''; ensureWs(); send({ type: 'ACCESS', code: $('access-code').value }); };
$('access-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-access').onclick(); });
$('btn-create').onclick = () => join({ type: 'CREATE' });
$('btn-join').onclick = () => join({ type: 'JOIN', code: $('code').value });
$('btn-start').onclick = () => send({ type: 'START' });
$('timer-input').onchange = () => send({ type: 'TIMER_SET', seconds: +$('timer-input').value });

function join(msg) {
  const name = $('name').value.trim();
  if (!name) { $('err').textContent = 'Choisis un pseudo.'; return; }
  localStorage.setItem('nn_name', name);
  ensureWs();
  send({ ...msg, name });
}
$('name').value = localStorage.getItem('nn_name') || '';

function onMessage(ev) {
  const m = JSON.parse(ev.data);
  switch (m.type) {
    case 'ERREUR':
      if (!$('screen-access').classList.contains('hidden')) { $('err-access').textContent = m.text; return; }
      $('err').textContent = m.text;
      break;
    case 'ACCESS_OK':
      show('screen-join');
      send({ type: 'LIST_SALONS' });
      if (!salonsTimer) salonsTimer = setInterval(() => { if (!joined) send({ type: 'LIST_SALONS' }); }, 5000);
      break;
    case 'SALONS': {
      const div = $('salons-list'); div.innerHTML = '';
      if (!m.salons.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'Aucune partie ouverte pour l\u2019instant. Cr\u00e9e la tienne.'; div.appendChild(p); break; }
      for (const s of m.salons) {
        const b = document.createElement('button');
        b.textContent = s.code + ' · ' + s.count + ' joueur' + (s.count > 1 ? 's' : '');
        b.onclick = () => { $('code').value = s.code; join({ type: 'JOIN', code: s.code }); };
        div.appendChild(b);
      }
      break;
    }
    case 'EN_ATTENTE':
      $('err').textContent = '';
      show('screen-join');
      $('err').textContent = 'Demande envoy\u00e9e \u2014 le cr\u00e9ateur doit t\u2019accueillir...';
      break;
    case 'REFUSE':
      $('err').textContent = 'Le cr\u00e9ateur a refus\u00e9 ton acc\u00e8s.';
      break;
    case 'DEMANDES': {
      const div = $('demandes'); div.innerHTML = '';
      for (const d of m.list) {
        const row = document.createElement('div');
        row.className = 'demande-row';
        const lab = document.createElement('span');
        lab.textContent = '🚪 ' + d.name + ' veut entrer';
        row.appendChild(lab);
        const ok = document.createElement('button');
        ok.className = 'primary'; ok.textContent = 'Accueillir';
        ok.onclick = () => send({ type: 'APPROUVE', id: d.id, ok: true });
        const no = document.createElement('button');
        no.textContent = 'Refuser';
        no.onclick = () => send({ type: 'APPROUVE', id: d.id, ok: false });
        row.appendChild(ok); row.appendChild(no);
        div.appendChild(row);
      }
      break;
    }
    case 'BIENVENUE':
      joined = true;
      myName = m.you; roomCode = m.code;
      setPhaseImage('brume');
      show('screen-lobby');
      $('lobby-code').textContent = m.code; $('big-code').textContent = m.code;
      $('host-controls').classList.toggle('hidden', !m.host);
      $('err').textContent = '';
      break;
    case 'LOBBY':
      const ul = $('player-list'); ul.innerHTML = '';
      for (const p of m.players) { const li = document.createElement('li'); li.textContent = p.name + (p.host ? ' 👑' : ''); ul.appendChild(li); }
      break;
    case 'ROLE':
      myRole = m.role;
      show('screen-game');
      $('role-banner').textContent = (myName || 'Toi') + ' · ' + m.role + (roomCode ? ' · Salon ' + roomCode : '');
      $('role-banner').classList.remove('hidden');
      const conf = m.role === 'Loup-Garou'
        ? { img: 'loupGarou', title: 'Tu es LOUP-GAROU 🐺', cls: 'rc-loup' }
        : (m.role === 'Sorciere' || m.role === 'Sorcière')
          ? { img: 'sorciere', title: 'Tu es la SORCIÈRE 🧙‍♀️', cls: 'rc-sorciere' }
          : null;
      const card = $('role-card');
      if (conf && window.NN_IMAGES && window.NN_IMAGES[conf.img]) {
        $('role-img').src = window.NN_IMAGES[conf.img];
        $('role-title').textContent = (myName ? myName + ' — ' : '') + conf.title + (roomCode ? ' · Salon ' + roomCode : '');
        card.className = 'role-card ' + conf.cls;
      } else { card.classList.add('hidden'); }
      break;
    case 'NUIT':
      setPhaseImage('nuit');
      playAmbiance('nuit');
      if (m.texte) $('phase-desc').textContent = m.texte;
      if (m.evenement) log('☄️ ' + m.evenement.titre + ' — ' + m.evenement.texte);
      if (m.vibre && navigator.vibrate) navigator.vibrate([120, 60, 120, 60, 400]);
      show('screen-game'); $('phase-title').textContent = '🌙 Nuit ' + m.day;
      $('timer-banner').classList.add('hidden');
      break;
    case 'ACTION_NUIT':
      if (!m.role) break;
      if (m.role === 'LOUP') {
        log('Loups : ' + m.wolves.join(', '));
        renderTargets(m.alive, (t) => send({ type: 'VOTE_NUIT', target: t }), 'Dévorer qui ?');
      } else if (m.role === 'VOYANTE') {
        renderTargets(m.alive.filter(p => p.name !== localStorage.getItem('nn_name')), (t) => send({ type: 'VOTE_NUIT', target: t }), 'Espionner qui ?');
      } else if (m.role === 'SORCIERE') {
        renderWitch(m);
      }
      break;
    case 'VISION': log('🔮 ' + m.name + ' est ' + m.role + '.'); break;
    case 'VISION_FLOU': log('🔮 Brouillé : ' + m.cands[0] + ' ou ' + m.cands[1] + ' est ' + m.role + '.'); break;
    case 'JOUR':
      setPhaseImage('jour');
      playAmbiance('jour');
      if (m.texte) $('phase-desc').textContent = m.texte;
      $('phase-title').textContent = '☀️ Jour ' + m.day;
      log('Le village se réveille. Discussion en cours.');
      renderTargets([], null, '');
      break;
    case 'TIMER': startCountdown(m.seconds); break;
    case 'VOTE':
      if (m.texte) $('phase-desc').textContent = m.texte;
      $('phase-title').textContent = '🗳️ Vote';
      $('timer-banner').classList.add('hidden');
      renderTargets(m.alive, (t) => send({ type: 'VOTE_JOUR', target: t }), 'Exclure qui ?');
      break;
    case 'VOTES_PARTIELS': $('phase-title').textContent = '🗳️ Vote ' + m.count + '/' + m.total; break;
    case 'MORT': log('☠️ ' + m.name + ' est mort (' + m.cause + '). Rôle : ' + m.roleRevele); if (navigator.vibrate) navigator.vibrate(80); break;
    case 'LOG': log(m.text); break;
    case 'DERNIER_SOUFFLE':
      $('phase-desc').textContent = '💬 ' + m.name + ' a 30 s de dernier souffle. Tout le village écoute.';
      startCountdown(m.seconds);
      log('⏳ Dernier souffle de ' + m.name + '...');
      break;
    case 'FIN_SOUFFLE':
      $('timer-banner').classList.add('hidden');
      log('Le dernier souffle de ' + m.name + " s'éteint.");
      break;
    case 'CHAT': addChat(m.from, m.text, m.canal); break;
    case 'CHASSEUR':
      renderTargets(m.alive, (t) => send({ type: 'CHASSEUR_SHOT', target: t }), '🏹 Chasseur, vise ta cible');
      break;
    case 'FIN':
      setPhaseImage('fin');
      stopAmbiance();
      show('screen-game');
      $('phase-title').textContent = m.team === 'LOUPS' ? '🐺 Victoire des Loups-Garous' : '🌾 Victoire du Village';
      log('--- Rôles ---');
      for (const [name, role] of Object.entries(m.roles)) log(name + ' : ' + role);
      break;
  }
}

function renderTargets(alive, onPick, title) {
  const div = $('target-list'); div.innerHTML = '';
  if (title) { const h = document.createElement('p'); h.textContent = title; div.appendChild(h); }
  for (const p of alive) {
    const b = document.createElement('button');
    b.textContent = p.name;
    b.onclick = () => { if (onPick) onPick(p.id); div.innerHTML = ''; log('Choix envoyé.'); };
    div.appendChild(b);
  }
}

function renderWitch(m) {
  witchVictim = null;
  const div = $('target-list'); div.innerHTML = '';
  $('witch-controls').classList.remove('hidden');
  if (m.saveLeft) {
    $('btn-save').classList.remove('hidden');
    $('btn-save').onclick = () => { send({ type: 'VOTE_NUIT', save: true, victim: witchVictim }); $('witch-controls').classList.add('hidden'); log('Potion de vie utilisée.'); };
  } else $('btn-save').classList.add('hidden');
  $('btn-nothing').onclick = () => { $('witch-controls').classList.add('hidden'); log('Tu passes ton tour.'); };
  // potion de mort
  const h = document.createElement('p'); h.textContent = 'Potion de mort (optionnel) :'; div.appendChild(h);
  for (const p of m.alive) {
    const b = document.createElement('button'); b.textContent = '☠️ ' + p.name;
    b.onclick = () => { send({ type: 'VOTE_NUIT', kill: p.id }); $('witch-controls').classList.add('hidden'); log('Potion de mort utilisée.'); };
    div.appendChild(b);
  }
}

let cdTimer = null;
function startCountdown(sec) {
  clearInterval(cdTimer);
  $('timer-banner').classList.remove('hidden');
  let left = sec;
  $('timer-banner').textContent = '⏱️ ' + left + 's';
  cdTimer = setInterval(() => {
    left--;
    if (left <= 0) { clearInterval(cdTimer); $('timer-banner').textContent = 'Le vote commence…'; return; }
    $('timer-banner').textContent = '⏱️ ' + left + 's';
  }, 1000);
}

/* Chat du village */
function addChat(from, text, canal) {
  const box = $('chat-msgs');
  const d = document.createElement('div');
  d.className = 'chat-msg' + (canal === 'loups' ? ' chat-loups' : '');
  const b = document.createElement('b'); b.textContent = from + ' : ';
  d.appendChild(b); d.appendChild(document.createTextNode(text));
  box.prepend(d);
  box.scrollTop = 0;
}
function sendChat() {
  const input = $('chat-input');
  const text = input.value.trim();
  if (!text) return;
  send({ type: 'CHAT', text });
  input.value = '';
}
$('chat-send').onclick = sendChat;
$('chat-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });

/* Charger les bannieres des l'ouverture de la page */
setPhaseImage('brume');
startSlideshow();

/* NuitNoire - client */
const $ = (id) => document.getElementById(id);
let ws, myRole = null, witchVictim = null;

/* Illustrations par phase */
function setPhaseImage(key) {
  for (const img of document.querySelectorAll('.nn-img')) {
    const k = img.closest('#screen-game') ? key : (img.dataset.key || 'brume');
    if (window.NN_IMAGES && window.NN_IMAGES[k]) img.src = window.NN_IMAGES[k];
  }
}
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return new WebSocket(proto + '://' + location.host);
}

function send(m) { ws.send(JSON.stringify(m)); }

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
  $(id).classList.remove('hidden');
}

function log(text) {
  const d = document.createElement('div'); d.textContent = text;
  $('log').appendChild(d);
}

$('btn-create').onclick = () => join({ type: 'CREATE' });
$('btn-join').onclick = () => join({ type: 'JOIN', code: $('code').value });
$('btn-start').onclick = () => send({ type: 'START' });
$('timer-input').onchange = () => send({ type: 'TIMER_SET', seconds: +$('timer-input').value });

function join(msg) {
  const name = $('name').value.trim();
  if (!name) { $('err').textContent = 'Choisis un pseudo.'; return; }
  localStorage.setItem('nn_name', name);
  ws = connect();
  ws.onopen = () => send({ ...msg, name });
  ws.onmessage = onMessage;
  ws.onclose = () => log('Connexion perdue.');
}
$('name').value = localStorage.getItem('nn_name') || '';

function onMessage(ev) {
  const m = JSON.parse(ev.data);
  switch (m.type) {
    case 'ERREUR': $('err').textContent = m.text; break;
    case 'BIENVENUE':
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
      $('role-banner').textContent = 'Ton rôle : ' + m.role;
      $('role-banner').classList.remove('hidden');
      break;
    case 'NUIT':
      setPhaseImage('nuit');
      if (m.texte) $('phase-desc').textContent = m.texte;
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
    case 'JOUR':
      setPhaseImage('jour');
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
    case 'MORT': log('☠️ ' + m.name + ' est mort (' + m.cause + '). Rôle : ' + m.roleRevele); break;
    case 'LOG': log(m.text); break;
    case 'CHAT': addChat(m.from, m.text, m.canal); break;
    case 'CHASSEUR':
      renderTargets(m.alive, (t) => send({ type: 'CHASSEUR_SHOT', target: t }), '🏹 Chasseur, vise ta cible');
      break;
    case 'FIN':
      setPhaseImage('fin');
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
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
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

// GERMAN HIT – Spielablauf und Animationen (GSAP)
(function () {
  const $ = (id) => document.getElementById(id);
  const COLORS = window.RUSHIT_COLORS;
  const PALETTE_HEX = window.RUSHIT_COLOR_KEYS.map((k) => COLORS[k].glow);
  // Spielbare Lieder hängen von der gewählten Musikquelle ab (Apple Music / YouTube)
  const songList = () => (window.RUSHIT_SONGS || []).filter((s) => window.Music.playable(s));
  const gsap = window.gsap;
  const T = window.I18n.t;

  // ---------- Einstellungen ----------
  const stored = localStorage.getItem('germanhit.reduced');
  // Volle Effekte auch dann, wenn am Handy "Bewegung reduzieren" an ist; abschaltbar in den Einstellungen.
  const settings = { reduced: stored === '1' };
  const D = (s) => (settings.reduced ? s * 0.35 : s); // Animationsdauer
  // Bedenkzeit pro Lied: Sekunden als Zahl oder 'inf' (unendlich). Gilt nur mit Apple Music (ganze Lieder);
  // mit Hörproben sind es immer 30 Sekunden.
  const THINK_OPTIONS = ['15', '30', '60', 'inf'];
  settings.think = localStorage.getItem('germanhit.think');
  if (!THINK_OPTIONS.includes(settings.think)) settings.think = '30'; // z. B. früher gespeicherte eigene Zeit
  function applySettings() {
    $('optReduced').checked = settings.reduced;
    window.Fx.setReduced(settings.reduced);
    document.body.classList.toggle('reduced', settings.reduced);
  }

  // ---------- Elemente ----------
  const screens = { start: $('screenStart'), players: $('screenPlayers'), game: $('screenGame'), end: $('screenEnd') };
  const game = screens.game;
  const deckEl = $('deck'), activeCard = $('activeCard'), cardInner = $('cardInner');
  const ringBar = $('ringBar'), ring = $('ring'), qmark = $('qmark'), countdownEl = $('countdown');
  const cardGlow = $('cardGlow'), timeEl = $('time'), appleLink = $('appleLink'), resultEl = $('result');
  const RING_C = 2 * Math.PI * 96;
  ringBar.style.strokeDasharray = RING_C;

  window.Music.init($('audio'));
  window.Fx.buildEqualizer($('eq'));
  window.Fx.addPulse(qmark, 0.22);

  // ---------- Zustand ----------
  let deck = [], idx = 0, current = null, source = null, phase = 'ready', docked = false;
  let floatTl = null, lastCount = null, wakeLock = null, revealTl = null;

  // ---------- Spieler, Zeitleisten & Punkte ----------
  let GOAL = Number(localStorage.getItem('germanhit.goal')) || 10; // so viele richtig eingeordnete Karten = Sieg (5, 10 oder 15)
  const START_MIN = 1970, NOW = new Date().getFullYear();
  const PLAYER_COLORS = ['rot', 'blau', 'gold', 'gruen', 'lila', 'rosa', 'tuerkis', 'lachs', 'gelb', 'braun'];
  let players = [], turn = 0, chosenSlot = null;
  const colVars = (key) => { const c = COLORS[key]; return `--l:${c.light};--d:${c.dark};--g:${c.glow}`; };
  const esc = (t) => String(t).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const score = (p) => p.timeline.length - 1; // Startkarte zählt nicht
  const active = () => players[turn];

  // ---------- Online (Lobby mit Code, siehe online.js) ----------
  // Jedes Handy führt das Spiel selbst aus; übertragen werden nur die Spielzüge (ziehen, legen, aufdecken, weiter).
  // Nur wer dran ist, kann tippen – alle anderen schauen zu und hören dasselbe Lied auf ihrem eigenen Handy.
  const ON = window.Online;
  let online = false;
  const keyOf = (s) => (s.appleId ? 'a:' + s.appleId : 'y:' + s.yt);
  // Wer führt den Zug für Spieler i aus? Dessen Handy – ist es weg, übernimmt der Host.
  const actorOf = (i) => { const p = players[i]; if (!p || !p.peer) return null; return ON.isGone(p.peer) ? ON.hostId : p.peer; };
  const myTurn = () => !online || !players.length || actorOf(turn) === ON.myId;
  function emit(a, data) { if (online) ON.act(a, data); }
  function setSpectator() {
    const watch = online && players.length && !myTurn();
    game.classList.toggle('spectator', !!watch);
    $('specInfo').textContent = watch ? T('onWatch', { name: active().name }) : '';
  }
  function soundHelp(on) { $('btnTapSound').hidden = !on; if (on) $('btnTapSound').textContent = T('onTapSound'); }
  // Züge der anderen nacheinander ausführen. Kommt einer zu früh (Animation läuft noch), kurz warten.
  const queue = []; let qTimer = 0;
  const canApply = (a) => ({ draw: phase === 'ready', slot: phase === 'playing', reveal: phase === 'playing' && chosenSlot !== null,
    next: phase === 'revealed', broken: phase === 'playing' || phase === 'error', skip: phase === 'playing' || phase === 'error' })[a];
  function runQueue() {
    clearTimeout(qTimer);
    while (queue.length) {
      const q = queue[0];
      if (!online || currentScreen !== game) { queue.length = 0; return; }
      if (!canApply(q.m.a)) {
        if (Date.now() - q.t < 8000) { qTimer = setTimeout(runQueue, 120); return; }
        console.warn('Online-Zug übersprungen', q.m); queue.shift(); continue;
      }
      queue.shift();
      const m = q.m;
      if (m.a === 'draw') drawCard();
      else if (m.a === 'slot') { chosenSlot = m.i; renderTimeline({ animateGhost: true }); }
      else if (m.a === 'reveal') reveal();
      else if (m.a === 'next') nextCard();
      else if (m.a === 'broken') showBroken(true);
      else if (m.a === 'skip') { if (phase !== 'error') showBroken(true); skipBroken(); }
    }
  }
  ON.on('action', (m) => { queue.push({ m, t: Date.now() }); runQueue(); });

  function loadNames() {
    try { const n = JSON.parse(localStorage.getItem('germanhit.players')); if (Array.isArray(n) && n.length) return n; } catch (e) {}
    return [`${T('player')} 1`, `${T('player')} 2`];
  }
  function renderPlayerInputs(names) {
    const list = $('playerList'); list.innerHTML = '';
    names.forEach((n) => addPlayerRow(n, false));
  }
  function addPlayerRow(name, animate) {
    const list = $('playerList');
    if (list.children.length >= 10) return toast(T('maxPlayers'));
    const i = list.children.length;
    const row = document.createElement('div');
    row.className = 'player-row';
    row.style.cssText = colVars(PLAYER_COLORS[i % PLAYER_COLORS.length]);
    row.innerHTML = `<span class="player-dot"></span><input type="text" maxlength="16" placeholder="${T('name')}" value="${esc(name)}" aria-label="${T('name')} ${i + 1}"><button class="btn btn-icon" aria-label="${T('remove')}">✕</button>`;
    row.querySelector('button').addEventListener('click', () => {
      if (list.children.length <= 1) return;
      gsap.to(row, { x: 80, opacity: 0, duration: D(0.25), onComplete: () => { row.remove(); recolorRows(); } });
    });
    list.appendChild(row);
    if (animate) { gsap.from(row, { x: -60, opacity: 0, duration: D(0.4), ease: 'back.out(2)' }); row.querySelector('input').focus(); }
  }
  function recolorRows() { [...$('playerList').children].forEach((r, i) => { r.style.cssText = colVars(PLAYER_COLORS[i % PLAYER_COLORS.length]); }); }

  // Namensliste mit der Maus hoch-/runterziehen (am Handy wischt der Browser selbst)
  (function () {
    const list = $('playerList');
    let drag = null, dragged = false;
    list.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.pointerType === 'mouse' && e.button === 0) drag = { y: e.clientY, top: list.scrollTop };
    });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      if (!dragged && Math.abs(dy) < 6) return;
      if (!dragged && document.activeElement) document.activeElement.blur(); // beim Ziehen keinen Text markieren
      dragged = true;
      getSelection().removeAllRanges();
      list.scrollTop = drag.top - dy;
    });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointercancel', () => { drag = null; });
    list.addEventListener('dragstart', (e) => e.preventDefault());
    // Nach dem Ziehen nicht aus Versehen auf ✕ klicken
    list.addEventListener('click', (e) => { if (dragged && e.detail) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  })();
  function readPlayers() {
    const names = [...$('playerList').querySelectorAll('input')].map((inp, i) => inp.value.trim() || `${T('player')} ${i + 1}`);
    localStorage.setItem('germanhit.players', JSON.stringify(names));
    return names.map((name, i) => ({ name, color: PLAYER_COLORS[i % PLAYER_COLORS.length], timeline: [] }));
  }
  function renderScoreboard() {
    $('scoreboard').innerHTML = players.map((p, i) => `<div class="score-chip${i === turn ? ' active' : ''}" style="${colVars(p.color)}" data-i="${i}"><span class="dot"></span>${esc(p.name)} <span class="pts">${score(p)}<small>/${GOAL}</small></span></div>`).join('');
    const chip = document.querySelector(`.score-chip[data-i="${turn}"]`);
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }
  function renderTurn() {
    const p = active();
    const t = $('turn'); t.style.cssText = colVars(p.color);
    $('turnName').textContent = T('turn', { name: p.name });
    setSpectator();
    gsap.fromTo(t, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.5), ease: 'back.out(2.5)' });
  }

  // ----- Zeitleiste -----
  const tl = $('timeline');
  function miniCard(c) {
    if (c.start) return `<div class="tl-card start"><span class="tl-tag">${T('startTag')}</span><b>${c.year}</b></div>`;
    const col = COLORS[c.song.color] || COLORS.gold;
    return `<div class="tl-card" style="--l:${col.light};--d:${col.dark}"><b>${c.year}</b><small>${esc(c.song.artist)}</small></div>`;
  }
  function renderTimeline(opts = {}) {
    const p = active();
    const canPlace = phase === 'playing' && myTurn();
    let html = '';
    p.timeline.forEach((c, i) => {
      html += chosenSlot === i ? '<div class="tl-card ghost" data-slot="' + i + '"><span>?</span></div>' : `<button class="tl-slot" data-slot="${i}" ${canPlace ? '' : 'disabled'} aria-label="${T('placeHere')}">＋</button>`;
      html += miniCard(c);
    });
    const n = p.timeline.length;
    html += chosenSlot === n ? `<div class="tl-card ghost" data-slot="${n}"><span>?</span></div>` : `<button class="tl-slot" data-slot="${n}" ${canPlace ? '' : 'disabled'} aria-label="${T('placeHere')}">＋</button>`;
    tl.innerHTML = html;
    tl.classList.toggle('placing', canPlace);
    $('tlLabel').textContent = !myTurn() ? T('onWatch', { name: p.name })
      : phase === 'playing'
      ? (chosenSlot === null ? T('tapPlus', { name: p.name }) : T('sure'))
      : phase === 'error' ? T('brokenLabel')
      : T(phase === 'ready' ? 'tapDeck' : 'timeline', { name: p.name });
    const ghost = tl.querySelector('.ghost');
    if (ghost) {
      ghost.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      if (opts.animateGhost) gsap.fromTo(ghost, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.4), ease: 'back.out(2.5)' });
    }
    updateRevealBtn();
    setSpectator();
  }
  // Zeitleiste wischen: am Handy macht das der Browser, mit der Maus ziehen oder das Mausrad drehen
  (function () {
    let drag = null, dragged = false;
    tl.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, left: tl.scrollLeft };
    });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!dragged && Math.abs(dx) < 6) return;
      dragged = true;
      tl.scrollLeft = drag.left - dx;
    });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointercancel', () => { drag = null; });
    tl.addEventListener('wheel', (e) => {
      if (tl.scrollWidth <= tl.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      tl.scrollLeft += e.deltaY;
    }, { passive: false });
    // Nach dem Ziehen nicht aus Versehen die Karte einordnen
    tl.addEventListener('click', (e) => { if (dragged && e.detail) { e.stopImmediatePropagation(); dragged = false; } }, true);
  })();
  tl.addEventListener('click', (e) => {
    const b = e.target.closest('.tl-slot'); if (!b || phase !== 'playing' || !myTurn()) return;
    chosenSlot = +b.dataset.slot;
    renderTimeline({ animateGhost: true });
    emit('slot', { i: chosenSlot });
    if (navigator.vibrate) navigator.vibrate(15);
  });
  function updateRevealBtn() {
    const btn = $('btnReveal');
    const ready = chosenSlot !== null;
    btn.disabled = !ready;
    btn.textContent = ready ? T('reveal') : T('placeFirst');
  }
  // Richtig, wenn das Jahr zwischen die Nachbarn passt (gleiches Jahr zählt als richtig)
  function isCorrect(p, slot, year) {
    const prev = p.timeline[slot - 1], next = p.timeline[slot];
    return (!prev || prev.year <= year) && (!next || year <= next.year);
  }
  function correctSlot(p, year) { let i = 0; while (i < p.timeline.length && p.timeline[i].year <= year) i++; return i; }

  function setPhase(p) { phase = p; game.dataset.phase = p; }

  // ---------- Bildschirmwechsel ----------
  let currentScreen = screens.start;
  function show(name) {
    const next = screens[name];
    if (next === currentScreen) return;
    const prev = currentScreen; currentScreen = next;
    gsap.to(prev, { opacity: 0, scale: 0.96, duration: D(0.35), ease: 'power2.in', onComplete: () => { prev.classList.remove('active'); gsap.set(prev, { clearProps: 'scale' }); } });
    next.classList.add('active');
    gsap.fromTo(next, { opacity: 0, scale: 1.05 }, { opacity: 1, scale: 1, duration: D(0.5), delay: D(0.2), ease: 'power3.out', clearProps: 'scale' });
  }

  // ---------- Hilfen ----------
  const fmt = (t) => { t = Math.max(0, Math.floor(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  window.toastRushit = (msg) => toast(msg); // auch für decks.js (Daumen)
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    gsap.fromTo(t, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
    gsap.to(t, { opacity: 0, y: -10, delay: 2.2, duration: 0.3, onComplete: () => t.remove() });
  }

  // ---------- Bildschirm wach halten ----------
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* nicht unterstützt */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && currentScreen === game) keepAwake(); });

  // ---------- Sperrbildschirm / Medien-Steuerung: nichts verraten ----------
  function setMediaSession() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'GERMAN HIT – ?', artist: 'GERMAN HIT', album: 'GERMAN HIT', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
      navigator.mediaSession.setActionHandler('play', () => togglePause(false));
      navigator.mediaSession.setActionHandler('pause', () => togglePause(true));
      ['nexttrack', 'previoustrack', 'seekbackward', 'seekforward'].forEach((a) => { try { navigator.mediaSession.setActionHandler(a, null); } catch (e) {} });
    } catch (e) {}
  }

  // ---------- Startbildschirm ----------
  let logoLetters = [];
  async function loadLogo() {
    try {
      const svg = await fetch('logo.svg').then((r) => r.text());
      $('logo').innerHTML = svg;
      window.I18n.apply(); // Schriftband im Logo
    } catch (e) { $('logo').textContent = 'GERMAN HIT'; $('logo').style.fontSize = '3rem'; }
    logoLetters = gsap.utils.toArray('#logo #word text');
  }
  async function animateStart() {
    await loadLogo();
    // Buchstaben fallen einzeln rein (alle Ebenen – Kontur, 3D, Leuchten – folgen automatisch)
    gsap.fromTo(logoLetters, { y: -260, opacity: 0, rotation: () => gsap.utils.random(-30, 30) },
      { y: 0, opacity: 1, rotation: 0, duration: D(0.9), ease: 'bounce.out', stagger: 0.08 });
    const bolt = document.querySelector('#logo #boltWrap');
    if (bolt) {
      gsap.set(bolt, { transformOrigin: '50% 50%' });
      gsap.fromTo(bolt, { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: D(0.6), ease: 'back.out(3)', delay: D(0.7) });
      if (!settings.reduced) gsap.timeline({ repeat: -1, repeatDelay: 2.2, delay: 2 })
        .to(bolt, { scale: 1.18, duration: 0.08 }).to(bolt, { scale: 0.95, duration: 0.08 }).to(bolt, { scale: 1.1, duration: 0.07 }).to(bolt, { scale: 1, duration: 0.2 });
    }
    if (!settings.reduced) gsap.to(logoLetters, { y: -10, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: { each: 0.12, repeat: -1, yoyo: true }, delay: 1.5 });
    const minis = document.querySelectorAll('.start-deck .mini-card');
    gsap.set(minis, { transformOrigin: '50% 100%' });
    gsap.timeline({ repeat: settings.reduced ? 0 : -1, repeatDelay: 1.2, delay: 0.6 })
      .to(minis, { rotation: (i) => (i - 1) * 16, x: (i) => (i - 1) * 26, duration: 0.6, ease: 'back.out(2)' })
      .to(minis, { rotation: (i) => (i - 1) * 2, x: 0, duration: 0.5, ease: 'power2.inOut', delay: 0.8 });
  }

  // ---------- Stapel ----------
  function buildDeckVisual() {
    deckEl.innerHTML = '';
    const n = Math.min(6, deck.length - idx);
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div');
      c.className = 'card';
      c.innerHTML = '<div class="face back"><div class="panel chochloma-bg"></div></div>';
      deckEl.appendChild(c);
      gsap.set(c, { y: -i * 3, x: i * 1.5, rotation: gsap.utils.random(-3, 3) });
    }
  }
  let shuffleTl = null;
  function shuffleAnim() {
    const cards = gsap.utils.toArray(deckEl.children);
    const n = cards.length;
    const tl = shuffleTl = gsap.timeline();
    const w = deckEl.offsetWidth; // Fächer richtet sich nach der Kartengröße
    tl.to(cards, { x: (i) => (i - (n - 1) / 2) * w * 0.14, y: (i) => Math.abs(i - (n - 1) / 2) * 8, rotation: (i) => (i - (n - 1) / 2) * 8, duration: D(0.5), ease: 'back.out(1.8)', stagger: 0.04 })
      .to(cards, { x: (i) => (i % 2 ? w * 0.3 : -w * 0.3), rotation: (i) => (i % 2 ? 8 : -8), duration: D(0.25), ease: 'power2.inOut', stagger: 0.03 })
      .to(cards, { x: (i) => i * 1.5, y: (i) => -i * 3, rotation: () => gsap.utils.random(-3, 3), duration: D(0.35), ease: 'back.out(2)', stagger: 0.03 });
    return tl;
  }
  function dockDeck(on) {
    docked = on;
    const stage = deckEl.parentElement.getBoundingClientRect();
    const h = deckEl.offsetHeight, w = deckEl.offsetWidth, sc = 0.2;
    // Ziel: kleiner Stapel oben rechts in der Spielfläche (unter dem Punktestand)
    const cx = stage.width / 2, cy = stage.height * 0.40 - h * 0.05;
    if (on) gsap.to(deckEl, { x: stage.width - (w * sc) / 2 - 8 - cx, y: (h * sc) / 2 + 6 - cy, scale: sc, duration: D(0.6), ease: 'power3.inOut' });
    else gsap.to(deckEl, { x: 0, y: 0, scale: 1, duration: D(0.6), ease: 'power3.inOut' });
  }

  // ---------- Neues Spiel ----------
  function newGame(remote) {
    if (remote && remote.deck) {
      // Online-Gast: Stapel, Spieler, Startjahre und Regeln kommen vom Host
      const byKey = new Map((window.RUSHIT_SONGS || []).map((s) => [keyOf(s), s]));
      deck = remote.deck.map((k) => byKey.get(k)).filter(Boolean);
      players = remote.players.map((p) => ({ name: p.name, color: p.color, peer: p.peer, timeline: [{ start: true, year: p.start }] }));
      GOAL = remote.goal; settings.think = remote.think; window.Music.mode = remote.mode;
      renderSource();
    } else {
      if (online) players = players.filter((p) => !ON.isGone(p.peer)); // Online: wer gegangen ist, spielt die neue Runde nicht mit
      // Eigenes Deck (Premium) – sonst alle Lieder im gewählten Jahreszeitraum. Gespielt wird immer gemischt.
      const own = window.Decks.apply(songList());
      deck = shuffle(own || window.YearFilter.filter(songList()));
      // Jeder bekommt ein zufälliges Startjahr zwischen 1970 und heute – bei Jahresfilter/eigenem Deck aus dessen Zeitraum
      const ys = own && own.length ? own.map((s) => s.year) : null;
      const { from, to } = (ys ? { from: Math.min(...ys), to: Math.max(...ys) } : window.YearFilter.range()) || { from: START_MIN, to: NOW };
      players.forEach((p) => { p.timeline = [{ start: true, year: from + Math.floor(Math.random() * (to - from + 1)) }]; });
      if (online) ON.start({ // Online-Host: allen dasselbe Spiel schicken
        deck: deck.map(keyOf), goal: GOAL, think: settings.think, mode: window.Music.mode,
        players: players.map((p) => ({ name: p.name, color: p.color, peer: p.peer, start: p.timeline[0].year })),
      });
    }
    idx = 0; current = null; turn = 0; chosenSlot = null; queue.length = 0;
    stopAudio();
    setPhase('ready');
    gsap.set(deckEl, { xPercent: -50, yPercent: -55, x: 0, y: 0, scale: 1 });
    docked = false;
    buildDeckVisual();
    renderScoreboard();
    window.Fx.setMode('idle');
    show('game');
    if (window.Music.mode === 'youtube') window.Music.prepareYouTube().catch((e) => console.warn(e));
    keepAwake();
    gsap.delayedCall(D(0.5), () => { renderTurn(); renderTimeline(); gsap.from('#timeline > *', { y: 30, opacity: 0, stagger: 0.05, duration: D(0.4), ease: 'back.out(2)', clearProps: 'transform,opacity' }); shuffleAnim(); });
  }

  // ---------- Karte ziehen ----------
  function drawCard() {
    if (idx >= deck.length) return endGame();
    current = deck[idx++];
    // Lied hat für die gewählte Quelle nichts (z. B. Quelle mitten im Spiel gewechselt) -> still überspringen
    if (!window.Music.sourceFor(current)) { deck.splice(--idx, 1); return drawCard(); }
    if (shuffleTl) { shuffleTl.progress(1).kill(); shuffleTl = null; }

    // Musik sofort im Tipp-Ereignis starten (Autoplay-Regeln der Browser)
    startMusic(current);

    // Karte vorbereiten: Rückseite zeigen, Vorderseite leer lassen (nichts verraten!)
    clearFront();
    if (revealTl) revealTl.kill();
    gsap.set(cardInner, { rotationY: 0, y: 0, rotationX: 0, rotationZ: 0 });
    gsap.set(appleLink, { opacity: 0 }); appleLink.hidden = true;
    window.Decks.hideVotes();
    soundHelp(false);
    countdownEl.style.opacity = 0; lastCount = null; ring.classList.remove('blink');
    ringBar.style.strokeDashoffset = RING_C;
    timeEl.textContent = window.Music.fullSongs() ? (settings.think === 'inf' ? '0:00 · ∞' : `0:00 / ${fmt(Number(settings.think))}`) : `0:00 / 0:${window.Music.CLIP}`;
    setPhase('playing');
    chosenSlot = null;
    resultEl.className = 'result'; resultEl.textContent = '';
    renderTimeline();
    window.Fx.setMode('party');

    // Flug vom Stapel in die Mitte
    const top = deckEl.lastElementChild;
    const from = (top || deckEl).getBoundingClientRect();
    gsap.set(activeCard, { clearProps: 'transform' });
    const to = activeCard.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    if (top) gsap.to(top, { opacity: 0, duration: 0.15, onComplete: () => { top.remove(); if (deck.length - idx >= 6) addDeckCardBottom(); } });
    gsap.timeline()
      .fromTo(activeCard, { x: dx, y: dy, scale: from.width / to.width, rotation: -25, opacity: 1 },
        { x: 0, y: 0, scale: 1, rotation: 360, duration: D(0.85), ease: 'power3.out' })
      .set(activeCard, { rotation: 0 })
      .fromTo(activeCard, { scaleY: 0.92, scaleX: 1.06 }, { scaleY: 1, scaleX: 1, duration: D(0.6), ease: 'elastic.out(1, 0.35)' })
      .add(startFloat);
    if (!docked) dockDeck(true);
  }
  function addDeckCardBottom() {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = '<div class="face back"><div class="panel chochloma-bg"></div></div>';
    deckEl.insertBefore(c, deckEl.firstChild);
    gsap.utils.toArray(deckEl.children).forEach((el, i) => gsap.set(el, { y: -i * 3, x: i * 1.5 }));
  }
  function startFloat() {
    if (floatTl) floatTl.kill();
    if (settings.reduced || phase !== 'playing') return;
    floatTl = gsap.timeline({ repeat: -1, yoyo: true, defaults: { ease: 'sine.inOut' } })
      .to(cardInner, { y: -12, rotationX: 7, rotationZ: 2, duration: 1.6 })
      .to(cardInner, { y: 6, rotationX: -5, rotationZ: -2, duration: 1.8 });
  }
  function stopFloat() { if (floatTl) { floatTl.kill(); floatTl = null; } gsap.to(cardInner, { y: 0, rotationX: 0, rotationZ: 0, duration: 0.3 }); }

  // ---------- Musik ----------
  function startMusic(song) {
    stopAudio();
    source = window.Music.sourceFor(song);
    source.onEnded = onEnded;
    game.classList.toggle('yt-on', window.Music.isYouTube(source));
    setMediaSession();
    const s = source;
    timeUp = false;
    setExpired(false);
    roundStart = Date.now();
    const failed = (e) => playFallback(song, s, e);
    s.onError = failed;
    watch(song, s, failed);
    s.start(song).then(() => {
      if (source !== s) return;
      window.Fx.Beat.use(s.analyser);
      window.Fx.Beat.playing = true;
      setPauseLabel();
      setMediaSession(); // nach dem Start nochmal: der Apple-Music-Player setzt sonst den echten Titel
    }).catch(failed);
  }
  // Kommt nach 12 Sekunden nichts, gilt das Lied als nicht abspielbar – so kann sich das Spiel nicht aufhängen
  let watchTimer = 0;
  function watch(song, s, failed) {
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
      if (current === song && source === s && phase === 'playing' && !s.alive()) failed(new Error('Zeitüberschreitung'));
    }, 12000);
  }
  // Lied lässt sich nicht abspielen: Apple-Hörprobe nehmen, sonst Fehlerkarte
  function playFallback(song, s, e) {
    console.warn(e);
    if (current !== song || source !== s || phase !== 'playing' || game.classList.contains('expired')) return;
    const yt = window.Music.isYouTube(s);
    const config = yt && e && e.code === 153; // liegt am Player, nicht am Lied -> immer auf die Hörprobe ausweichen
    // Video kaputt/gesperrt (z. B. 150: Plattenfirma erlaubt Einbetten auf dieser Adresse nicht) ->
    // immer lieber die Apple-Hörprobe spielen als eine Fehlerkarte zeigen.
    // Gilt auch ohne Fehlercode: Auf Handys meldet YouTube die Sperre teils gar nicht, dann greift die Wache.
    if (!window.Music.isFull(s) || !(song.preview || song.appleId)) return showBroken();
    stopAudio();
    setExpired(false);
    toast(T(config ? 'ytNoWeb' : yt ? 'videoBad' : 'fullBad'));
    const p = source = window.Music.previewSource(); p.onEnded = onEnded;
    const failed = (err) => playFallback(song, p, err);
    p.onError = failed;
    watch(song, p, failed);
    p.start(song).then(() => { if (source !== p || phase !== 'playing') return; window.Fx.Beat.use(p.analyser); window.Fx.Beat.playing = true; setPauseLabel(); })
      .catch(failed);
  }
  // Fehlerkarte: grau, "Fehler", weiter mit der nächsten Karte (gleicher Spieler)
  function showBroken(remote) {
    // Online und gerade nicht dran: Lied geht nur bei MIR nicht (oder Ton blockiert) -> Spiel läuft weiter,
    // ich bekomme einen Knopf, um den Ton per Tippen zu starten.
    if (online && !remote && !myTurn()) { stopAudio(); source = null; soundHelp(true); return; }
    if (online && !remote) emit('broken');
    stopAudio();
    source = null;
    setExpired(false);
    setPhase('error');
    chosenSlot = null;
    stopFloat();
    ring.classList.remove('blink'); countdownEl.style.opacity = 0; lastCount = null;
    window.Fx.setMode('idle');
    renderTimeline();
  }
  function skipBroken() {
    if (phase !== 'error') return; // doppeltes Tippen ignorieren
    idx--; deck.splice(idx, 1);
    setPhase('ready');
    drawCard(); // direkt im Tipp-Ereignis, damit die Musik starten darf
  }
  function stopAudio() {
    clearTimeout(watchTimer);
    window.Fx.freeze(false);
    if (flyCall) { flyCall.kill(); flyCall = null; }
    if (flyTween) { flyTween.kill(); flyTween = null; }
    game.classList.remove('landed');
    if (source) { source.onEnded = source.onError = null; source.stop(); }
    game.classList.remove('yt-on');
    window.Fx.Beat.playing = false;
  }
  // YouTube-Modus: Zeit um -> anhalten, Player schließen, Karte gesperrt ("Abgelaufen")
  function setExpired(on) {
    game.classList.toggle('expired', on);
    $('btnPause').disabled = $('btnReplay').disabled = on;
  }
  function lockCard() {
    if (window.Music.isYouTube(source)) source.lock(); else source.pause();
    game.classList.remove('yt-on');
    setExpired(true);
    stopFloat();
  }
  function onEnded() { window.Fx.Beat.playing = false; setPauseLabel(); if (phase === 'playing') window.Fx.setMode('idle'); }
  // playing: gerade gedrückt – YouTube meldet seinen neuen Zustand erst etwas später
  function setPauseLabel(playing = !!source && !source.isPaused()) { $('btnPause').textContent = playing ? `⏸ ${T('pause')}` : `▶ ${T('resume')}`; }
  function togglePause(forcePause) {
    if (!source || game.classList.contains('expired')) return;
    const paused = source.isPaused();
    if (forcePause === true || (forcePause === undefined && !paused)) {
      source.pause(); window.Fx.Beat.playing = false;
      window.Fx.freeze(true);
      if (phase === 'playing') window.Fx.setMode('idle');
      if (floatTl) floatTl.pause();
    } else {
      window.Fx.freeze(false);
      const t = source.time();
      (timeUp || (!window.Music.isFull(source) && t.cur >= t.dur - 0.2) ? (timeUp = false, source.replay()) : source.resume());
      window.Fx.Beat.playing = true;
      if (phase === 'playing') window.Fx.setMode('party');
      if (floatTl) floatTl.resume();
    }
    setPauseLabel(!(forcePause === true || (forcePause === undefined && !paused)));
  }
  function replay() {
    if (!source || game.classList.contains('expired')) return;
    timeUp = false; source.replay(); window.Fx.Beat.playing = true;
    window.Fx.freeze(false);
    if (phase === 'playing') window.Fx.setMode('party');
    lastCount = null; ring.classList.remove('blink'); countdownEl.style.opacity = 0;
    if (floatTl) floatTl.resume();
    setPauseLabel(true);
    gsap.fromTo(qmark, { rotation: -360 }, { rotation: 0, duration: D(0.7), ease: 'back.out(1.5)' });
  }

  // ---------- Pro Bild: Ring, Zeit, Countdown, Leuchten ----------
  let colorShift = 0, lastShift = -1, timeUp = false, msTimer = 0;
  // Im YouTube-Modus läuft die Bedenkzeit als eigene Uhr ab dem Ziehen der Karte – egal, was das Video macht
  let roundStart = 0;
  const ownClock = () => window.Music.mode === 'youtube';
  // Wie lange darf das aktuelle Lied laufen? (Sekunden oder Infinity)
  function thinkLimit(t) {
    if (ownClock()) return settings.think === 'inf' ? Infinity : Number(settings.think);
    if (!source || !window.Music.isFull(source)) return t.dur || window.Music.CLIP;   // Hörprobe: 30 s
    if (settings.think === 'inf') return Infinity;
    return Math.max(5, Number(settings.think) || 30);
  }
  window.Fx.onFrame((dt) => {
    if (currentScreen !== game || !source || phase === 'ready') return;
    const t = source.time();
    const cur = ownClock() ? (Date.now() - roundStart) / 1000 : t.cur, limit = thinkLimit(t);
    const inf = limit === Infinity;
    const dur = inf ? (t.dur || 1) : limit;
    const p = Math.min(1, cur / dur);
    // Apple-Music-Player schreibt ggf. den Titel in die Medien-Steuerung -> regelmäßig überschreiben
    if (window.Music.isFull(source) && (msTimer += dt) > 1) { msTimer = 0; setMediaSession(); }
    if (phase === 'playing' && !inf && !timeUp && cur >= limit && (ownClock() || window.Music.isFull(source))) {
      timeUp = true;
      if (ownClock()) lockCard(); else source.pause();
      onEnded(); toast(`⏱ ${T('timeUp')}`);
    }
    if (phase === 'playing') {
      ringBar.style.strokeDashoffset = (RING_C * (1 - p)).toFixed(1);
      timeEl.textContent = inf ? `${fmt(cur)} · ∞` : `${fmt(Math.min(cur, dur))} / ${fmt(dur)}`;
      colorShift += dt * 1.5;
      const k = Math.floor(colorShift);
      if (k !== lastShift) {
        lastShift = k;
        ['rg1', 'rg2', 'rg3'].forEach((id, i) => $(id).setAttribute('stop-color', PALETTE_HEX[(k + i * 3) % PALETTE_HEX.length]));
      }
      const left = inf ? Infinity : dur - cur;
      const playing = ownClock() || !source.isPaused();
      if (left <= 5.05 && left > 0.05 && playing) {
        const n = Math.ceil(left);
        if (n !== lastCount) {
          lastCount = n; ring.classList.add('blink');
          countdownEl.textContent = n;
          gsap.fromTo(countdownEl, { scale: 2.4, opacity: 1, rotation: -15 }, { scale: 1, opacity: 0.95, rotation: 0, duration: D(0.45), ease: 'back.out(2.5)' });
        }
      } else if (lastCount !== null && (left > 5.05 || left <= 0.05)) {
        lastCount = null; ring.classList.remove('blink');
        gsap.to(countdownEl, { opacity: 0, duration: 0.3 });
      }
    }
    const st = window.Fx.state;
    const party = st.mode === 'party' && !settings.reduced;
    cardGlow.style.opacity = phase === 'revealed' || phase === 'leaving' ? '0.75' : party ? (0.35 + st.level * 0.4 + st.pulse * 0.25).toFixed(3) : '0.25';
    cardGlow.style.transform = `scale(${(1 + (party ? st.pulse * 0.08 + st.level * 0.05 : 0)).toFixed(3)})`;
  });

  // ---------- Aufdecken ----------
  function keepPlaying() {
    if (!source) return;
    timeUp = false; setExpired(false);
    window.Fx.freeze(false);
    if (window.Music.isYouTube(source)) game.classList.add('yt-on');
    source.resume(); // direkt im Tipp-Ereignis, sonst blockiert der Browser den Ton
    window.Fx.Beat.playing = true;
  }
  function clearFront() { $('fTitle').textContent = ''; $('fArtist').textContent = ''; $('fYear').textContent = ''; }
  function reveal() {
    if (phase !== 'playing' || !current || chosenSlot === null) return;
    const song = current, p = active(), slot = chosenSlot;
    const ok = isCorrect(p, slot, song.year);
    const col = COLORS[song.color] || COLORS.gold;
    keepPlaying(); // richtig oder falsch: das Lied läuft weiter, bis der nächste Spieler dran ist
    setPhase('revealed');
    $('btnNext').disabled = true; $('btnNext').textContent = '…';
    stopFloat();
    ring.classList.remove('blink'); gsap.to(countdownEl, { opacity: 0, duration: 0.2 }); lastCount = null;
    $('tlLabel').textContent = T('timeline', { name: p.name });
    tl.querySelectorAll('.tl-slot').forEach((b) => { b.disabled = true; });

    // Jetzt erst Inhalt in die Karte schreiben
    activeCard.style.setProperty('--light', col.light);
    activeCard.style.setProperty('--dark', col.dark);
    cardGlow.style.setProperty('--glow', col.glow);
    $('fTitle').textContent = song.title;
    $('fArtist').textContent = song.artist;
    const yEl = $('fYear');
    yEl.textContent = String(NOW);
    gsap.set(yEl, { opacity: 0 });

    // Jahreszahl zählt von heute herunter, bis sie beim richtigen Jahr stehen bleibt
    const steps = Math.max(0, NOW - song.year);
    const counter = { v: 0 };
    let shown = NOW;
    revealTl = gsap.timeline();
    revealTl
      .to(activeCard, { scale: 1.06, duration: D(0.15), ease: 'power1.out' })
      .to(cardInner, { rotationY: 180, duration: D(0.9), ease: 'back.out(1.3)' })
      .to(activeCard, { scale: 1, duration: D(0.3), ease: 'power2.out' }, '<0.3')
      .addLabel('flipped', '>')
      // Erst wenn die Karte ganz umgedreht ist: "2026" fliegt mittig in die Karte, dann wird heruntergezählt
      .fromTo(yEl, { x: 0, y: -240, scale: 3.2, rotation: -20, opacity: 0 },
        { x: 0, y: 0, scale: 1.15, rotation: 0, opacity: 1, duration: D(0.75), ease: 'back.out(1.6)' }, 'flipped')
      .addLabel('landed', `>+${D(0.35)}`)
      .to(counter, {
        v: steps, duration: D(Math.min(3.2, 1.4 + steps * 0.04)), ease: 'power2.out',
        onUpdate: () => {
          const y = NOW - Math.round(counter.v);
          if (y !== shown) { shown = y; yEl.textContent = y; gsap.fromTo(yEl, { y: -6 }, { y: 0, duration: 0.08 }); }
        }
      }, 'landed')
      .add(() => { yEl.textContent = song.year; })
      .fromTo(yEl, { scale: 2.3 }, { scale: 1, duration: D(0.6), ease: 'elastic.out(1.1, 0.35)' })
      .fromTo(activeCard, { x: -8 }, { x: 0, duration: D(0.4), ease: 'elastic.out(3, 0.2)' }, '<')
      .add(() => showResult(ok, song, p, slot), '<0.1')
      .add(() => {
        if (song.appleUrl) {
          appleLink.href = song.appleUrl; appleLink.hidden = false;
          gsap.fromTo(appleLink, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: D(0.4) });
        }
        window.Decks.showVotes(song); // Premium: 👍/👎 – erst nach dem Aufdecken, damit nichts verraten wird
      });
  }

  // Richtig erraten: die Karte fliegt unten in die Leiste, das Video (bzw. die Musik) läuft weiter
  let flyCall = null, flyTween = null;
  function flyToTimeline() {
    flyCall = null;
    const ghost = tl.querySelector('.ghost.ok');
    if (phase !== 'revealed' || !ghost) return;
    const slot = +ghost.dataset.slot;
    const g = ghost.getBoundingClientRect(), c = activeCard.getBoundingClientRect();
    gsap.to(resultEl, { opacity: 0, duration: D(0.3) });
    flyTween = gsap.to(activeCard, {
      x: `+=${g.left + g.width / 2 - (c.left + c.width / 2)}`, y: `+=${g.top + g.height / 2 - (c.top + c.height / 2)}`,
      scale: g.width / c.width, duration: D(0.65), ease: 'power3.in',
      onComplete: () => {
        flyTween = null;
        gsap.set(activeCard, { opacity: 0 });
        chosenSlot = null;
        renderTimeline(); // aus dem "?" wird die echte Karte
        const card = tl.querySelectorAll('.tl-card')[slot];
        if (card) { card.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); gsap.fromTo(card, { scale: 1.45 }, { scale: 1, duration: D(0.5), ease: 'elastic.out(1.2, 0.4)' }); }
        game.classList.add('landed');
      }
    });
  }

  let pendingWin = null;
  function showResult(ok, song, p, slot) {
    resultEl.textContent = resultText(ok);
    resultEl.className = 'result ' + (ok ? 'ok' : 'bad');
    // Schild knallt groß in die Mitte und wandert dann über die Karte, damit man alles lesen kann
    const lift = 6 - (activeCard.offsetHeight * 0.4 + resultEl.offsetHeight * 0.5); // Schild auf der oberen Kartenkante, nicht auf den Namen
    gsap.timeline()
      .fromTo(resultEl, { scale: 3, opacity: 0, y: 0, rotation: ok ? -12 : 12 }, { scale: 1, opacity: 1, rotation: ok ? -6 : 6, duration: D(0.5), ease: 'back.out(2.2)' })
      .to(resultEl, { y: lift, scale: 0.62, rotation: 0, duration: D(0.5), ease: 'power3.inOut', delay: D(0.9) });
    const ghost = tl.querySelector('.ghost');
    if (ok) {
      window.Fx.confettiBurst(song.color);
      window.Fx.setMode('calm', song.color);
      if (navigator.vibrate) navigator.vibrate([40, 40, 80]);
      p.timeline.splice(slot, 0, { year: song.year, song });
      if (ghost) { ghost.classList.add('ok'); gsap.fromTo(ghost, { scale: 1.3 }, { scale: 1, duration: D(0.5), ease: 'elastic.out(1.2, 0.4)' }); }
      pendingWin = score(p) >= GOAL ? p : null;
      flyCall = gsap.delayedCall(D(2.2), flyToTimeline);
    } else {
      window.Fx.setMode('calm', 'rot');
      if (navigator.vibrate) navigator.vibrate(250);
      gsap.fromTo(activeCard, { x: -14 }, { x: 0, duration: D(0.6), ease: 'elastic.out(4, 0.15)' });
      if (ghost) { ghost.classList.add('bad'); gsap.fromTo(ghost, { x: -8 }, { x: 0, duration: D(0.5), ease: 'elastic.out(4, 0.15)' }); }
      // Zeigen, wo die Karte hingehört hätte
      const right = tl.querySelector(`.tl-slot[data-slot="${correctSlot(p, song.year)}"]`);
      if (right) { right.classList.add('hint'); }
      pendingWin = null;
    }
    renderScoreboard();
    $('btnNext').disabled = false;
    $('btnNext').textContent = nextLabel();
  }
  const resultText = (ok) => (ok ? `✓ ${T('right')}` : `✗ ${T('wrong')}`);
  function nextLabel() {
    if (pendingWin) return `${T('ceremony')} 🏆`;
    return players.length > 1 ? T('nextPlayer', { name: players[(turn + 1) % players.length].name }) : T('nextCard');
  }

  // ---------- Nächster Zug ----------
  function nextCard() {
    if (phase !== 'revealed') return; // doppeltes Tippen ignorieren
    if (flyTween) flyTween.progress(1); // Flug läuft noch: sofort landen
    const landed = game.classList.contains('landed');
    setPhase('leaving');
    stopAudio();
    if (revealTl) revealTl.progress(1).kill();
    stopFloat();
    gsap.to(appleLink, { opacity: 0, duration: 0.2 });
    window.Decks.hideVotes();
    soundHelp(false);
    gsap.to(resultEl, { opacity: 0, duration: 0.2 });
    if (landed) return afterMove(); // Karte liegt schon in der Leiste
    const ghost = tl.querySelector('.ghost');
    const placed = ghost && ghost.classList.contains('ok');
    const fly = placed
      ? (() => { const g = ghost.getBoundingClientRect(), a = activeCard.getBoundingClientRect();
          return { x: `+=${g.left + g.width / 2 - (a.left + a.width / 2)}`, y: `+=${g.top + g.height / 2 - (a.top + a.height / 2)}`, scale: g.width / a.width, opacity: 0.2, duration: D(0.55), ease: 'power3.in' }; })()
      : { x: -innerWidth, rotation: -35, opacity: 0, duration: D(0.45), ease: 'power2.in' };
    gsap.to(activeCard, { ...fly, onComplete: afterMove });
  }
  function afterMove() {
    window.Fx.setMode('idle');
    chosenSlot = null;
    if (pendingWin) { const w = pendingWin; pendingWin = null; return winGame([w]); }
    if (idx >= deck.length) return endGame();
    turn = (turn + 1) % players.length;
    setPhase('ready');
    dockDeck(false);
    renderScoreboard(); renderTurn(); renderTimeline();
    gsap.from('#timeline > *', { x: 30, opacity: 0, stagger: 0.03, duration: D(0.3), ease: 'power2.out', clearProps: 'transform,opacity' });
    gsap.set(activeCard, { clearProps: 'transform,opacity' });
    if (deckEl.children.length) gsap.fromTo(deckEl.lastElementChild, { y: -14 }, { y: -(deckEl.children.length - 1) * 3, duration: 0.6, ease: 'bounce.out', repeat: 1, repeatDelay: 0.6 });
  }

  // Werbung NUR nach Spielende (nur App-Store-Version ohne GERMAN HIT Premium), nie mitten im Spiel.
  // Sie kommt, wenn man den Endbildschirm verlässt ("Neu mischen" / "Zum Start"),
  // damit Rangliste und Siegerehrung vorher in Ruhe zu sehen sind. Einmal pro Spiel.
  let adPending = false, adRunning = false;
  async function endAd() {
    if (!adPending || adRunning) return;
    adPending = false;
    if (!window.Store.adsDue()) return;
    adRunning = true;
    await window.Store.showAd();
    adRunning = false;
  }
  const afterEndAd = (fn) => async () => { if (adRunning) return; await endAd(); fn(); };

  // ---------- Ende ----------
  function endGame() {
    adPending = true;
    stopAudio();
    setPhase('ready');
    $('endTitle').innerHTML = `Stopp!<br><small>${T('deckEmpty')}</small>`;
    $('endText').textContent = T('allDone', { n: deck.length });
    $('trophy').hidden = true;
    renderRanking();
    window.Fx.setMode('party');
    endScreenOnline();
    show('end');
    gsap.delayedCall(D(0.6), () => { window.Fx.confettiBurst('gold'); gsap.delayedCall(0.8, () => window.Fx.confettiBurst('rot')); });
    gsap.delayedCall(3, () => window.Fx.setMode('idle'));
  }

  function renderRanking() {
    const sorted = players.slice().sort((a, b) => score(b) - score(a));
    $('ranking').innerHTML = sorted.map((p, i) => `<li style="${colVars(p.color)}"><span class="pos">${i + 1}.</span><span class="nm">${esc(p.name)}</span><span class="pts">${score(p)}</span></li>`).join('');
    gsap.from('#ranking li', { x: -40, opacity: 0, stagger: 0.08, duration: D(0.4), delay: D(0.7), ease: 'back.out(2)' });
  }
  function winGame(winners) {
    adPending = true;
    stopAudio();
    setPhase('ready');
    const names = winners.map((w) => w.name);
    const txt = T('wins', { name: names.join(', ') });
    $('endTitle').innerHTML = `${esc(T('winner'))}<br><small>${esc(txt)}</small>`;
    $('endText').textContent = T('winGoal', { goal: GOAL });
    $('trophy').hidden = false;
    renderRanking();
    window.Fx.setMode('party');
    window.Fx.Beat.use(null); window.Fx.Beat.playing = true; // Party-Puls für die Siegerehrung
    endScreenOnline();
    show('end');
    gsap.fromTo('#trophy', { scale: 0, rotation: -180 }, { scale: 1, rotation: 0, duration: D(1), delay: D(0.4), ease: 'elastic.out(1, 0.4)' });
    if (!settings.reduced) gsap.to('#trophy', { y: -12, rotation: 6, yoyo: true, repeat: -1, duration: 0.7, ease: 'sine.inOut', delay: 1.4 });
    const wc = winners[0].color;
    [0.5, 1.1, 1.7, 2.4].forEach((t, i) => gsap.delayedCall(D(t), () => window.Fx.confettiBurst(i % 2 ? 'gold' : wc)));
    gsap.delayedCall(5, () => { window.Fx.Beat.playing = false; window.Fx.setMode('calm', wc); });
  }

  function goHome() {
    if (online) leaveOnline();
    stopAudio(); setPhase('ready'); current = null;
    window.Fx.setMode('idle');
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    show('start');
  }

  // ---------- Spiellänge (Lobby): bis 5, 10 oder 15 Lieder ----------
  if (![5, 10, 15].includes(GOAL)) GOAL = 10;
  function renderGoal() {
    $('goalOptions').querySelectorAll('button').forEach((b) => {
      const on = Number(b.dataset.v) === GOAL;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    });
  }
  $('goalOptions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    GOAL = Number(b.dataset.v); localStorage.setItem('germanhit.goal', GOAL);
    renderGoal(); window.I18n.apply(); // die Zahl steht auch im Erklärtext
    gsap.fromTo(b, { scale: 1.25 }, { scale: 1, duration: D(0.4), ease: 'elastic.out(1.2, 0.4)' });
  });
  renderGoal();

  // ---------- Bedenkzeit (Lobby) ----------
  const thinkBox = $('thinkSettings');
  function renderThink() {
    const connected = window.Music.fullSongs();
    const isYt = window.Music.mode === 'youtube';
    thinkBox.classList.toggle('locked', !connected);
    $('thinkBadge').textContent = isYt ? 'YouTube ✓' : connected ? 'Apple Music ✓' : T('onlyApple');
    $('thinkBadge').classList.toggle('on', connected);
    thinkBox.querySelectorAll('#thinkOptions button').forEach((b) => {
      const on = b.dataset.v === settings.think;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.disabled = !connected;
    });
    $('thinkHint').textContent = !connected ? T('thinkLocked')
      : settings.think === 'inf' ? T('thinkInf') : T('thinkSecs', { time: humanTime(Number(settings.think)) });
  }
  function humanTime(s) { return s === 60 ? T('min1') : T('secs', { n: s }); }
  function setThink(v) {
    settings.think = String(v); localStorage.setItem('germanhit.think', settings.think); renderThink();
  }
  $('thinkOptions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    setThink(b.dataset.v);
    gsap.fromTo(b, { scale: 1.25 }, { scale: 1, duration: D(0.4), ease: 'elastic.out(1.2, 0.4)' });
  });

  // ---------- Premium: was ist eingebunden? ----------
  const store = window.Store, pm = $('premiumModal');
  const pop = (modal) => { modal.hidden = false; gsap.fromTo(modal.firstElementChild, { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.4), ease: 'back.out(2)' }); };
  function renderPremium() {
    const state = (id, on, yes, no) => { const el = $(id); el.textContent = T(on ? yes : no); el.classList.toggle('on', on); };
    const inStore = store.inStore(), has = store.premium(), apple = window.Music.appleMusic.isConnected();
    state('prRushitState', has, store.simulated() ? 'pSim' : 'pOn', 'pOff');
    state('prAppleState', apple, 'amOn', 'amOff');
    $('prRushitDesc').textContent = inStore ? T('pDesc') : `${T('pDesc')} ${T('pSoon')}`;
    $('btnBuy').hidden = $('btnRestore').hidden = !inStore || has;
    $('btnPrApple').hidden = apple; $('btnPrApple').textContent = T('connect');
    $('btnPremium').classList.toggle('on', has);
    window.Decks.render(); // Premium gekauft/wiederhergestellt -> eigene Decks freischalten
  }
  async function purchase(action) {
    try { await store[action](); } catch (e) { console.warn(e); toast(T('pFail')); }
    renderPremium();
  }
  $('btnPremium').addEventListener('click', () => { renderPremium(); pop(pm); });
  $('btnPremiumClose').addEventListener('click', () => { pm.hidden = true; });
  $('btnBuy').addEventListener('click', () => purchase('buy'));
  $('btnRestore').addEventListener('click', () => purchase('restore'));
  $('btnPrApple').addEventListener('click', () => $('btnApple').click());
  pm.addEventListener('click', (e) => { if (e.target === pm) pm.hidden = true; });

  // ---------- Apple Music verbinden ----------
  const am = window.Music.appleMusic;
  function renderAppleBtn() {
    const c = am.isConnected();
    $('btnApple').classList.toggle('connected', c);
    $('appleSmall').textContent = T(c ? 'connected' : 'fullSongs');
    $('appleLabel').textContent = c ? 'Apple Music' : T('connect');
    renderThink();
    renderPremium();
  }
  window.Music.onConnectionChange = renderAppleBtn;
  window.Music.onNowPlaying = () => setMediaSession();
  const amModal = $('appleModal');
  function appleInfo(title, text, actionLabel, action) {
    $('appleModalTitle').textContent = title; $('appleModalText').textContent = text;
    const b = $('btnAppleModalAction');
    b.hidden = !actionLabel; b.textContent = actionLabel || ''; b.onclick = action || null;
    amModal.hidden = false;
    gsap.fromTo(amModal.firstElementChild, { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.4), ease: 'back.out(2)' });
  }
  $('btnAppleModalClose').addEventListener('click', () => { amModal.hidden = true; });
  $('btnApple').addEventListener('click', async () => {
    if (!am.configured()) {
      return appleInfo(T('soonTitle'), T('soonText'));
    }
    if (am.isConnected()) {
      return appleInfo(T('linkedTitle'), T('linkedText'), T('disconnect'), async () => {
        await am.disconnect(); amModal.hidden = true; renderAppleBtn(); toast(T('disconnected'));
      });
    }
    try {
      $('appleSmall').textContent = T('connecting');
      const ok = await am.connect();
      renderAppleBtn();
      if (ok) { toast(T('linked')); window.Fx.confettiBurst('rot'); }
    } catch (e) {
      console.warn(e); renderAppleBtn();
      appleInfo(T('failTitle'), T('failText'));
    }
  });

  // ---------- Musikquelle wählen (Apple Music / YouTube) ----------
  const ytModal = $('ytModal');
  function renderSource() {
    const m = window.Music.mode;
    document.body.dataset.source = m;
    document.querySelectorAll('.sp-options button').forEach((b) => {
      const on = b.dataset.src === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    });
    renderThink();
  }
  function pickSource(m) {
    if (m === window.Music.mode) return;
    if (m === 'youtube') {
      ytModal.hidden = false;
      gsap.fromTo(ytModal.firstElementChild, { scale: 0.7, opacity: 0, rotation: 3 }, { scale: 1, opacity: 1, rotation: 0, duration: D(0.45), ease: 'back.out(2.2)' });
      gsap.fromTo('.yt-steps', { scale: 0.6 }, { scale: 1, duration: D(0.7), ease: 'elastic.out(1.2, 0.4)', delay: D(0.2) });
      return;
    }
    window.Music.setMode('apple'); renderSource();
  }
  document.querySelector('.sp-options').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    gsap.fromTo(b, { scale: 0.88 }, { scale: 1, duration: D(0.45), ease: 'elastic.out(1.2, 0.4)' });
    pickSource(b.dataset.src);
  });
  $('btnYtOk').addEventListener('click', () => {
    ytModal.hidden = true; window.Music.setMode('youtube'); renderSource();
    window.Music.prepareYouTube().catch(() => toast(T('ytLoadFail')));
    toast(`▶ ${T('ytChosen')}`);
  });
  $('btnYtCancel').addEventListener('click', () => { ytModal.hidden = true; });

  // ---------- Spiel beenden? ----------
  const qm = $('confirmModal');
  let wasPlaying = false;
  function askQuit() {
    if (currentScreen !== game) return goHome();
    wasPlaying = !!(source && !source.isPaused());
    if (wasPlaying) togglePause(true);
    qm.hidden = false;
    gsap.fromTo(qm.firstElementChild, { scale: 0.7, opacity: 0, rotation: -4 }, { scale: 1, opacity: 1, rotation: 0, duration: D(0.4), ease: 'back.out(2.2)' });
  }
  $('btnQuitYes').addEventListener('click', () => { qm.hidden = true; goHome(); });
  $('btnQuitNo').addEventListener('click', () => { qm.hidden = true; if (wasPlaying) togglePause(false); });
  qm.addEventListener('click', (e) => { if (e.target === qm) { qm.hidden = true; if (wasPlaying) togglePause(false); } });

  // ---------- Ereignisse ----------
  $('btnStart').addEventListener('click', () => { if (!songList().length) return toast(T('noneFound')); renderPlayerInputs(loadNames()); renderThink(); window.YearFilter.open(songList); window.Decks.open(songList); show('players'); });
  $('btnPlayersBack').addEventListener('click', () => { if (online) leaveOnline(); show('start'); });
  $('btnAddPlayer').addEventListener('click', () => addPlayerRow('', true));
  $('btnGo').addEventListener('click', () => {
    if (online) {
      const m = ON.members();
      if (m.length < 2) return toast(T('onNeed2'));
      window.Music.unlock();
      players = m.map((x, i) => ({ name: x.name, color: PLAYER_COLORS[i % PLAYER_COLORS.length], peer: x.id, timeline: [] }));
    } else players = readPlayers();
    newGame();
  });
  deckEl.addEventListener('click', () => { if (phase === 'ready' && players.length && myTurn()) { drawCard(); emit('draw'); } });
  deckEl.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && phase === 'ready') { e.preventDefault(); drawCard(); } });
  $('btnPause').addEventListener('click', () => togglePause());
  $('btnReplay').addEventListener('click', replay);
  $('btnReveal').addEventListener('click', () => { if (myTurn() && phase === 'playing' && chosenSlot !== null) { reveal(); emit('reveal'); } });
  $('btnNext').addEventListener('click', () => { if (myTurn() && phase === 'revealed') { nextCard(); emit('next'); } });
  $('btnSkip').addEventListener('click', () => { if (myTurn() && phase === 'error') { skipBroken(); emit('skip'); } });
  $('btnTapSound').addEventListener('click', () => { soundHelp(false); if (current && (phase === 'playing' || phase === 'revealed')) { startMusic(current); if (phase === 'revealed') keepPlaying(); } });
  $('btnReshuffle').addEventListener('click', afterEndAd(newGame));
  $('btnEndHome').addEventListener('click', afterEndAd(goHome));
  $('btnHome').addEventListener('click', askQuit);

  const sm = $('settingsModal');
  const openSettings = () => { sm.hidden = false; gsap.fromTo(sm.firstElementChild, { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.4), ease: 'back.out(2)' }); };
  $('btnSettings').addEventListener('click', openSettings);
  $('btnSettings2').addEventListener('click', openSettings);
  $('btnSettingsClose').addEventListener('click', () => { sm.hidden = true; });
  sm.addEventListener('click', (e) => { if (e.target === sm) sm.hidden = true; });
  $('optReduced').addEventListener('change', (e) => {
    settings.reduced = e.target.checked;
    localStorage.setItem('germanhit.reduced', settings.reduced ? '1' : '0');
    applySettings();
    if (settings.reduced) { stopFloat(); gsap.killTweensOf(logoLetters); gsap.set(logoLetters, { y: 0 }); }
    else if (phase === 'playing') startFloat();
  });

  // Spielregeln in Bildern (Fragezeichen auf dem Startbildschirm)
  const hm = $('howModal');
  $('btnHow').addEventListener('click', () => {
    hm.hidden = false;
    hm.querySelector('.how-list').scrollTop = 0;
    gsap.fromTo(hm.firstElementChild, { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.4), ease: 'back.out(2)' });
    gsap.fromTo('.how-list li', { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: D(0.35), delay: D(0.15), stagger: D(0.08), ease: 'back.out(1.8)' });
  });
  $('btnHowClose').addEventListener('click', () => { hm.hidden = true; });
  hm.addEventListener('click', (e) => { if (e.target === hm) hm.hidden = true; });

  $('optSound').checked = localStorage.getItem('germanhit.sound') !== '0';
  $('optSound').addEventListener('change', (e) => localStorage.setItem('germanhit.sound', e.target.checked ? '1' : '0'));

  // Sprache gewechselt: feste Texte macht I18n selbst, hier die laufenden
  // ---------- Online spielen: Fenster, Lobby, Verbindung ----------
  const om = $('onlineModal');
  let saved = null; // eigene Einstellungen, die ein Online-Spiel (als Gast) vorübergehend überschreibt
  function onlineTexts() {
    $('btnOnline').textContent = '🌐 ' + T('onBtn');
    $('onTitle').textContent = '🌐 ' + T('onBtn');
    $('onNameLbl').textContent = T('onName');
    $('btnOnCreate').textContent = T('onCreate');
    $('onOr').textContent = T('onOr');
    $('btnOnJoin').textContent = T('onJoin');
    $('btnOnClose').textContent = ON.role === 'client' ? T('onLeave') : T('onClose');
    $('olCodeLbl').textContent = $('onWaitLbl').textContent = T('onCodeLbl');
    $('btnOlShare').textContent = T('onShare');
    $('olHint').textContent = T('onHostHint');
    renderMembers(ON.members());
  }
  function renderMembers(list) {
    const html = list.map((m, i) => `<li style="${colVars(PLAYER_COLORS[i % PLAYER_COLORS.length])}"><span class="player-dot"></span><span>${esc(m.name)}</span>`
      + `${m.id === ON.hostId ? `<small>${T('onHostTag')}</small>` : ''}${m.id === ON.myId ? `<small>${T('onYou')}</small>` : ''}</li>`).join('');
    $('olList').innerHTML = html; $('onWaitList').innerHTML = html;
    const host = list.find((m) => m.id === ON.hostId);
    $('onWaitText').textContent = T('onWaitHost', { name: host ? host.name : 'Host' });
    $('btnGo').disabled = online && ON.role === 'host' && list.length < 2;
  }
  function onStatus(msg, bad) { const el = $('onStatus'); el.textContent = msg || ''; el.classList.toggle('bad', !!bad); }
  function onBusy(on) { $('btnOnCreate').disabled = $('btnOnJoin').disabled = on; }
  const onError = (e) => T({ notfound: 'errNotFound', badcode: 'errBadCode', started: 'errStarted', full: 'errFull' }[e && e.type] || 'errNet');
  const myName = () => { const n = $('onName').value.trim().slice(0, 16) || loadNames()[0]; localStorage.setItem('germanhit.onName', n); return n; };
  function openOnline() {
    $('onName').value = localStorage.getItem('germanhit.onName') || loadNames()[0];
    $('onStart').hidden = false; $('onWait').hidden = true; onStatus(''); onBusy(false);
    onlineTexts(); pop(om);
  }
  function enterOnline(role) {
    online = true;
    saved = { mode: window.Music.mode, goal: GOAL, think: settings.think };
    document.body.classList.toggle('online-host', role === 'host');
    document.body.classList.toggle('online-client', role === 'client');
  }
  function leaveOnline() {
    ON.leave();
    online = false; queue.length = 0;
    document.body.classList.remove('online-host', 'online-client');
    game.classList.remove('spectator'); soundHelp(false);
    $('onlineBox').hidden = true; $('btnGo').disabled = false; window.YearFilter.refresh();
    if (saved) { window.Music.mode = saved.mode; GOAL = saved.goal; settings.think = saved.think; saved = null; renderSource(); renderGoal(); renderThink(); }
  }
  $('btnOnline').addEventListener('click', openOnline);
  $('btnOnClose').addEventListener('click', () => { if (ON.role === 'client') leaveOnline(); om.hidden = true; });
  $('onCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('onCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnOnJoin').click(); });
  $('btnOnCreate').addEventListener('click', async () => {
    if (!songList().length) return toast(T('noneFound'));
    window.Music.unlock(); onBusy(true); onStatus(T('onCreating'));
    try {
      const code = await ON.create(myName());
      enterOnline('host');
      om.hidden = true;
      $('olCode').textContent = code; $('onlineBox').hidden = false;
      renderThink(); window.YearFilter.open(songList); window.Decks.open(songList);
      document.querySelector('.lobby-tabs [data-tab="players"]').click();
      onlineTexts(); show('players');
    } catch (e) { console.warn(e); onStatus(onError(e), true); }
    onBusy(false);
  });
  $('btnOnJoin').addEventListener('click', async () => {
    window.Music.unlock(); onBusy(true); onStatus(T('onConnecting'));
    try {
      const code = await ON.join($('onCode').value, myName());
      enterOnline('client');
      $('onStart').hidden = true; $('onWait').hidden = false; $('onWaitCode').textContent = code;
      onStatus(''); onlineTexts();
    } catch (e) { console.warn(e); onStatus(onError(e), true); }
    onBusy(false);
  });
  $('btnOlShare').addEventListener('click', async () => {
    const text = T('onShareText', { code: ON.code }), url = location.href.split('#')[0];
    try {
      if (navigator.share) await navigator.share({ title: 'GERMAN HIT', text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast(T('onCopied')); }
    } catch (e) { /* abgebrochen */ }
  });
  ON.on('members', (list) => renderMembers(list));
  ON.on('start', (m) => { om.hidden = true; $('endWait').textContent = ''; if (!online) return; newGame(m); });
  ON.on('gone', (id) => {
    const p = players.find((x) => x.peer === id) || ON.members().find((x) => x.id === id);
    if (p) toast(T('onGone', { name: p.name }));
    if (currentScreen === game) { setSpectator(); renderTimeline(); }
  });
  ON.on('closed', (why) => {
    if (!online) return;
    toast(T(why === 'hostLeft' ? 'onHostLeft' : 'onLost'));
    online = true; // damit goHome/leaveOnline sauber aufräumt
    if (!om.hidden) { leaveOnline(); om.hidden = true; return; }
    if (currentScreen === screens.start) leaveOnline(); else goHome();
  });
  // Endbildschirm online: nur der Host mischt neu
  function endScreenOnline() {
    if (!online || ON.role !== 'client') { $('endWait').textContent = ''; return; }
    const host = ON.members().find((m) => m.id === ON.hostId);
    $('endWait').textContent = T('onEndWait', { name: host ? host.name : 'Host' });
  }

  window.I18n.onChange(() => {
    renderAppleBtn(); onlineTexts();
    if (currentScreen !== game || !players.length) return;
    renderTurn(); renderTimeline(); setPauseLabel();
    if (phase === 'revealed') { $('btnNext').textContent = nextLabel(); resultEl.textContent = resultText(resultEl.classList.contains('ok')); }
  });

  // ---------- Los geht's ----------
  window.I18n.apply();
  setPhase('ready');
  applySettings();
  renderAppleBtn();
  renderSource();
  onlineTexts();
  animateStart();
  store.refresh().then(renderPremium).catch((e) => console.warn(e));

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

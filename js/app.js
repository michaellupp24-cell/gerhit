// GERHIT – Spielablauf und Animationen (GSAP)
(function () {
  const $ = (id) => document.getElementById(id);
  const COLORS = window.RUSHIT_COLORS;
  // Spielbar ist jedes Lied mit Apple-Hörprobe
  const songList = () => (window.RUSHIT_SONGS || []).filter((s) => window.Music.playable(s));
  const gsap = window.gsap;
  const T = window.I18n.t;

  // ---------- Einstellungen ----------
  const stored = localStorage.getItem('germanhit.reduced');
  // Volle Effekte auch dann, wenn am Handy "Bewegung reduzieren" an ist; abschaltbar in den Einstellungen.
  const settings = { reduced: stored === '1' };
  const Motion = window.Motion;
  settings.fx = localStorage.getItem('germanhit.fx') || 'normal'; // Animationsstufe: soft | normal | party
  const D = (s) => (settings.reduced ? s * 0.35 : s); // Animationsdauer
  // Bedenkzeit pro Lied: Sekunden als Zahl oder 'inf' (unendlich). Gilt nur mit Apple Music (ganze Lieder);
  // mit Hörproben sind es immer 30 Sekunden.
  const THINK_OPTIONS = ['15', '30', '60', 'inf'];
  settings.think = localStorage.getItem('germanhit.think');
  if (!THINK_OPTIONS.includes(settings.think)) settings.think = '30'; // z. B. früher gespeicherte eigene Zeit
  function applySettings() {
    $('optReduced').checked = settings.reduced;
    window.Fx.setReduced(settings.reduced);
    window.Fx.setLevel(settings.fx);
    $('fxLevel').classList.toggle('locked', settings.reduced); // "Weniger Animationen" hat Vorrang
    $('fxOptions').querySelectorAll('button').forEach((b) => {
      const on = b.dataset.v === window.Fx.state.level_;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.disabled = settings.reduced;
    });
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
  window.Fx.addPulse(qmark, 0.16, 7);
  window.Fx.addPulse(activeCard, 0.022);
  window.Fx.setViz($('viz'), () => currentScreen === game && phase === 'playing' && !game.classList.contains('expired'));

  // ---------- Zustand ----------
  let deck = [], idx = 0, current = null, source = null, phase = 'ready', docked = false;
  let floatTl = null, lastCount = null, wakeLock = null, revealTl = null, leaveTween = null, resultTl = null;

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
  function renderScoreboard(up) {
    $('scoreboard').innerHTML = players.map((p, i) => `<div class="score-chip${i === turn ? ' active' : ''}" style="${colVars(p.color)}" data-i="${i}"><span class="dot"></span>${esc(p.name)} <span class="pts">${score(p)}<small>/${GOAL}</small></span></div>`).join('');
    const chip = document.querySelector(`.score-chip[data-i="${turn}"]`);
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    if (up) Motion.scoreUp(chip, score(active()) - 1, score(active()), active().streak);
  }
  function renderTurn(enter) {
    const p = active();
    const t = $('turn'); t.style.cssText = colVars(p.color);
    $('turnName').textContent = T('turn', { name: p.name });
    setSpectator();
    if (!enter) return;
    gsap.fromTo(t, { x: 90, opacity: 0 }, { x: 0, opacity: 1, duration: D(0.55), ease: 'back.out(1.9)' });
    Motion.turnChange(T('turn', { name: p.name }), p.color, deckEl, players.length > 1);
  }

  // ----- Zeitleiste -----
  const tl = $('timeline');
  function miniCard(c) {
    if (c.start) return `<div class="tl-card start"><span class="tl-tag">${T('startTag')}</span><b>${c.year}</b></div>`;
    const col = COLORS[c.song.color] || COLORS.gold;
    return `<div class="tl-card" style="--l:${col.light};--d:${col.dark}"><b>${c.year}</b><small>${esc(c.song.artist)}</small></div>`;
  }
  // Nachbarkarten gleiten an ihren neuen Platz (vorher/nachher messen, Unterschied animieren)
  let shown = []; // zuletzt gezeigte Einträge, in der Reihenfolge der Karten
  const realCards = () => [...tl.querySelectorAll('.tl-card:not(.ghost)')];
  function measureCards() {
    const m = new Map();
    realCards().forEach((el, i) => { if (shown[i]) m.set(shown[i], el.getBoundingClientRect().left); });
    return m;
  }
  function glideCards(before) {
    if (settings.reduced || !before.size) return;
    realCards().forEach((el, i) => {
      if (!before.has(shown[i])) return;
      const d = before.get(shown[i]) - el.getBoundingClientRect().left;
      if (Math.abs(d) > 1 && Math.abs(d) < innerWidth) el.animate({ translate: [`${d}px 0`, '0 0'] }, { duration: 430, easing: 'cubic-bezier(.3,1.45,.5,1)' });
    });
  }
  function clearTimeline() { tl.innerHTML = ''; shown = []; }
  function renderTimeline(opts = {}) {
    cancelDrag();
    const p = active(), before = opts.before || measureCards();
    const canPlace = phase === 'playing' && myTurn();
    let html = '';
    p.timeline.forEach((c, i) => {
      html += chosenSlot === i ? '<div class="tl-card ghost" data-slot="' + i + '"><span>?</span></div>' : `<button class="tl-slot" data-slot="${i}" ${canPlace ? '' : 'disabled'} aria-label="${T('placeHere')}">＋</button>`;
      html += miniCard(c);
    });
    const n = p.timeline.length;
    html += chosenSlot === n ? `<div class="tl-card ghost" data-slot="${n}"><span>?</span></div>` : `<button class="tl-slot" data-slot="${n}" ${canPlace ? '' : 'disabled'} aria-label="${T('placeHere')}">＋</button>`;
    tl.innerHTML = html;
    shown = p.timeline.slice();
    glideCards(before);
    tl.classList.toggle('placing', canPlace);
    $('tlLabel').textContent = !myTurn() ? T('onWatch', { name: p.name })
      : phase === 'playing'
      ? (chosenSlot === null ? T('tapPlus', { name: p.name }) : T('sure'))
      : phase === 'error' ? T('brokenLabel')
      : T(phase === 'ready' ? 'tapDeck' : 'timeline', { name: p.name });
    const ghost = tl.querySelector('.ghost');
    if (ghost) {
      ghost.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      if (opts.animateGhost) {
        gsap.fromTo(ghost, { scale: 0.3, y: -26, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: D(0.4), ease: 'back.out(2.2)' });
        const c = Motion.center(ghost); window.Fx.burst(c.x, c.y, { n: 8, speed: 130, size: 4, life: 0.5 });
      }
    }
    updateRevealBtn();
    setSpectator();
  }
  // Zeitleiste wischen: am Handy macht das der Browser, mit der Maus ziehen oder das Mausrad drehen
  (function () {
    let drag = null, dragged = false;
    tl.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.pointerType === 'mouse' && e.button === 0 && !e.target.closest('.ghost')) drag = { x: e.clientX, left: tl.scrollLeft };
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
  // ----- Karte mit dem Finger einordnen -----
  // Die große Karte (oder das "?" in der Leiste) anfassen und über die Zeitleiste ziehen. Nachbarn weichen aus,
  // der mögliche Platz leuchtet auf, beim Loslassen rastet die Karte ein. Tippen auf ＋ geht weiterhin.
  let grab = null, held = null;
  const canDrag = () => phase === 'playing' && myTurn() && currentScreen === game;
  game.addEventListener('pointerdown', (e) => {
    if (held || !canDrag() || e.button > 0) return;
    const src = e.target.closest('.tl-card.ghost') || e.target.closest('#activeCard');
    if (src) grab = { id: e.pointerId, x: e.clientX, y: e.clientY, src };
  });
  addEventListener('pointermove', (e) => {
    if (grab && e.pointerId === grab.id && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 7) { const g = grab; grab = null; if (canDrag()) lift(g, e); }
    if (held && e.pointerId === held.id) { held.tx = e.clientX; held.ty = e.clientY; }
  });
  const letGo = (e, drop) => {
    if (grab && e.pointerId === grab.id) grab = null;
    if (held && e.pointerId === held.id) { if (drop) dropCard(); else cancelDrag(); }
  };
  addEventListener('pointerup', (e) => letGo(e, true));
  addEventListener('pointercancel', (e) => letGo(e, false));

  function lift(g, e) {
    const sample = tl.querySelector('.tl-card:not(.ghost)'), slotEl = tl.querySelector('.tl-slot');
    if (!sample || !slotEl) return;
    const w = sample.offsetWidth, h = sample.offsetHeight, el = document.createElement('div');
    el.className = 'tl-card ghost drag-card'; el.innerHTML = '<span>?</span>';
    el.style.width = `${w}px`; el.style.height = `${h}px`;
    document.body.appendChild(el);
    held = { id: g.id, el, x: g.x, y: g.y, tx: e.clientX, ty: e.clientY, w, h, extra: w - slotEl.offsetWidth,
      ratio: w / slotEl.offsetWidth, from: chosenSlot, over: undefined, size: 0.6, fromCard: g.src === activeCard };
    tl.classList.add('dragging'); game.classList.toggle('drag-card-on', held.fromCard);
    if (navigator.vibrate) navigator.vibrate(12);
    moveHeld(0.016);
  }
  // Welcher Platz liegt unter dem Finger? Gemessen ohne die Ausweich-Verschiebung, damit nichts zittert
  function slotUnder() {
    const r = tl.getBoundingClientRect();
    if (held.ty < r.top - 34 || held.ty > r.bottom + 50) return null;
    const x = held.tx - r.left + tl.scrollLeft - tl.clientLeft;
    let best = null, dist = Infinity;
    for (let i = 0; i < tl.children.length; i += 2) { // Plätze und Karten wechseln sich ab: 0, 2, 4 … sind Plätze
      const c = tl.children[i], d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - x);
      if (d < dist) { dist = d; best = i / 2; }
    }
    return best;
  }
  function makeRoom(over) {
    const g = held.from, X = held.extra;
    [...tl.children].forEach((c, i) => {
      let d = 0; const slot = i % 2 === 0 ? i / 2 : -1;
      if (over !== null) {
        if (g === null) d = i < 2 * over ? -X / 2 : i > 2 * over ? X / 2 : 0;
        else if (over > g) d = i > 2 * g && i < 2 * over ? -X : i === 2 * over ? -X / 2 : 0;
        else if (over < g) d = i > 2 * over && i < 2 * g ? X : i === 2 * over ? X / 2 : 0;
      }
      c.style.translate = d ? `${d}px 0` : '';
      c.classList.toggle('near', slot === over);
      c.style.scale = slot === over && slot !== g ? `${held.ratio} 1.18` : slot >= 0 && slot === g && over !== null ? `${1 / held.ratio} .8` : '';
      if (slot === over) c.style.scale = slot === g ? '' : c.style.scale;
    });
  }
  function moveHeld(dt) {
    const k = 1 - Math.exp(-dt * 30), vx = held.tx - held.x; // folgt fast direkt, schwingt nur minimal nach
    held.x += vx * k; held.y += (held.ty - held.y) * k;
    held.size += (1.2 - held.size) * (1 - Math.exp(-dt * 16));
    const tilt = settings.reduced ? 0 : Math.max(-16, Math.min(16, vx * 0.7));
    gsap.set(held.el, { x: held.x - held.w / 2, y: held.y - held.h * 0.8, rotation: tilt, scale: held.size });
    const over = slotUnder();
    if (over !== null) { // am Rand scrollt die Leiste weich mit
      const r = tl.getBoundingClientRect(), zone = 56, left = held.tx - r.left, right = r.right - held.tx;
      const v = left < zone ? -(1 - Math.max(0, left) / zone) : right < zone ? 1 - Math.max(0, right) / zone : 0;
      if (v) tl.scrollLeft += v * 480 * dt;
    }
    if (over !== held.over) { held.over = over; makeRoom(over); if (over !== null && navigator.vibrate) navigator.vibrate(6); }
  }
  window.Fx.onFrame((dt) => { if (held) moveHeld(dt); });
  function closeRoom() {
    tl.classList.remove('dragging'); game.classList.remove('drag-card-on');
    [...tl.children].forEach((c) => { c.style.translate = c.style.scale = ''; c.classList.remove('near'); });
  }
  function cancelDrag() {
    grab = null;
    if (!held) return;
    held.el.remove(); held = null;
    closeRoom();
  }
  function dropCard() {
    moveHeld(0.016); // letzte Fingerposition berücksichtigen
    const h = held, over = h.over;
    if (over === null || !canDrag()) { // nicht über der Leiste: zurückgleiten, nichts ändert sich
      held = null; closeRoom();
      const c = Motion.center((!h.fromCard && tl.querySelector('.ghost')) || activeCard);
      gsap.to(h.el, { x: c.x - h.w / 2, y: c.y - h.h / 2, scale: 0.6, opacity: 0, duration: D(0.28), ease: 'power2.in', onComplete: () => h.el.remove() });
      return;
    }
    held = null; chosenSlot = over;
    const before = measureCards(); // inklusive der ausgewichenen Karten
    tl.classList.remove('dragging'); game.classList.remove('drag-card-on');
    renderTimeline({ before });
    if (over !== h.from) emit('slot', { i: over });
    const ghost = tl.querySelector('.ghost');
    ghost.scrollIntoView({ block: 'nearest', inline: 'center' });
    const g = ghost.getBoundingClientRect();
    ghost.style.visibility = 'hidden';
    // magnetisch einrasten
    gsap.to(h.el, { x: g.left, y: g.top, rotation: 0, scale: 1, duration: D(0.26), ease: 'back.out(2)', onComplete: () => {
      h.el.remove(); ghost.style.visibility = '';
      gsap.fromTo(ghost, { scaleX: 1.14, scaleY: 0.88 }, { scaleX: 1, scaleY: 1, duration: D(0.45), ease: 'elastic.out(1.2, 0.4)' });
      window.Fx.edgeSparks(g, window.Fx.NEON, 16, 120);
    } });
    if (navigator.vibrate) navigator.vibrate(20);
  }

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

  function setPhase(p) { phase = p; game.dataset.phase = p; if (p !== 'playing') { cancelDrag(); game.classList.remove('counting'); } }

  // ---------- Bildschirmwechsel ----------
  let currentScreen = screens.start;
  function show(name) {
    const next = screens[name];
    if (next === currentScreen) return;
    const prev = currentScreen, order = [screens.start, screens.players, screens.game, screens.end];
    currentScreen = next;
    if (prev === screens.end) Motion.stopVictory();
    if (prev === game) { Motion.clearTurn(); window.Fx.setAccent(null); }
    window.Fx.setScreen(name);
    Motion.runMenu(name === 'start'); // Menü-Animationen ruhen, solange man es nicht sieht
    Motion.swap(prev, next, order.indexOf(next) > order.indexOf(prev) ? 1 : -1, (el) => el === currentScreen);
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
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'GERHIT – ?', artist: 'GERHIT', album: 'GERHIT', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
      navigator.mediaSession.setActionHandler('play', () => togglePause(false));
      navigator.mediaSession.setActionHandler('pause', () => togglePause(true));
      ['nexttrack', 'previoustrack', 'seekbackward', 'seekforward'].forEach((a) => { try { navigator.mediaSession.setActionHandler(a, null); } catch (e) {} });
    } catch (e) {}
  }

  // ---------- Startbildschirm ----------
  async function loadLogo() {
    try {
      const svg = await fetch('logo.svg').then((r) => r.text());
      $('logo').innerHTML = svg;
      window.I18n.apply(); // Schriftband im Logo
    } catch (e) { $('logo').textContent = 'GERHIT'; $('logo').style.fontSize = '3rem'; }
  }
  async function animateStart() {
    await loadLogo();
    Motion.startMenu();
  }

  // ---------- Stapel ----------
  function buildDeckVisual() {
    deckEl.innerHTML = '';
    const n = Math.min(6, deck.length - idx);
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div');
      c.className = 'card';
      c.innerHTML = '<div class="face back"><div class="panel"><i class="holo"></i></div></div>';
      deckEl.appendChild(c);
      gsap.set(c, { y: -i * 4, x: i * 1.5, rotation: gsap.utils.random(-2.5, 2.5) });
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
      .to(cards, { x: (i) => i * 1.5, y: (i) => -i * 4, rotation: () => gsap.utils.random(-2.5, 2.5), duration: D(0.35), ease: 'back.out(2)', stagger: 0.03 });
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
      GOAL = remote.goal; settings.think = remote.think;
      renderThink();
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
    players.forEach((p) => { p.streak = 0; }); // Serie richtiger Antworten, nur für die Stärke der Effekte
    $('discard').innerHTML = ''; clearTimeline();
    stopAudio(); resetCard();
    setPhase('ready');
    gsap.set(deckEl, { xPercent: -50, yPercent: -55, x: 0, y: 0, scale: 1 });
    docked = false;
    buildDeckVisual();
    renderScoreboard(); renderTurn(); renderTimeline(); // auch richtig, wenn jemand sofort zieht
    window.Fx.setMode('idle');
    show('game');
    keepAwake();
    gsap.killTweensOf(startRound);
    gsap.delayedCall(D(0.5), startRound);
  }
  function startRound() {
    if (currentScreen !== game || phase !== 'ready') return;
    renderTurn(true); renderTimeline();
    gsap.from('#timeline > *', { y: 30, opacity: 0, stagger: 0.05, duration: D(0.4), ease: 'back.out(2)', clearProps: 'transform,opacity' });
    shuffleAnim();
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
    setCount(null);
    ringBar.style.strokeDashoffset = 0; // voller Ring = volle Zeit
    Motion.clearTurn(); Motion.cardLight(0);
    timeEl.textContent = window.Music.fullSongs() ? (settings.think === 'inf' ? '0:00 · ∞' : `0:00 / ${fmt(Number(settings.think))}`) : `0:00 / 0:${window.Music.CLIP}`;
    setPhase('playing');
    chosenSlot = null;
    resultEl.className = 'result'; resultEl.textContent = '';
    renderTimeline();
    window.Fx.setMode('party');

    // Stapel wird zusammengedrückt, oberste Karte hebt ab, kippt im Raum, fliegt nach vorne und landet federnd (ca. 0,8 s)
    const top = deckEl.lastElementChild;
    const from = (top || deckEl).getBoundingClientRect();
    if (drawTl) drawTl.kill();
    gsap.killTweensOf([activeCard, cardInner]);
    gsap.set(activeCard, { clearProps: 'transform,opacity' });
    const to = activeCard.getBoundingClientRect();
    const cx = to.left + to.width / 2, cy = to.top + to.height / 2, s0 = from.width / to.width;
    const dx = from.left + from.width / 2 - cx, dy = from.top + from.height / 2 - cy;
    Object.assign(window.Fx.focus, { x: cx / innerWidth, y: cy / innerHeight, r: to.width * 0.5 }); // Mittelpunkt der Lichteffekte
    gsap.set(activeCard, { x: dx, y: dy, scale: s0, opacity: 0 });
    const trail = () => window.Fx.burst(cx + gsap.getProperty(activeCard, 'x'), cy + gsap.getProperty(activeCard, 'y') + to.height * 0.3, { n: 3, speed: 90, g: 60, area: to.width * 0.32, size: 5, life: 0.5, kinds: ['streak', 'dot', 'mist'] });
    const light = () => { const a = gsap.getProperty(cardInner, 'rotationY'); Motion.cardLight(a, Math.min(1, Math.abs(a) / 34)); };
    if (!settings.reduced) deckEl.animate({ scale: ['1 1', '1.05 .92', '.99 1.03', '1 1'] }, { duration: 340, easing: 'ease-out' });
    window.Fx.busy(D(0.85));
    const t0 = D(0.09), t1 = t0 + D(0.25), t2 = t1 + D(0.24);
    drawTl = gsap.timeline();
    drawTl.to(gsap.utils.toArray(deckEl.children), { y: (i) => -i * 1.5, duration: t0, ease: 'power2.out' }, 0)
      .call(() => { if (top) top.remove(); if (deck.length - idx >= 6) addDeckCardBottom(); settleDeck(); if (!docked) dockDeck(true); }, null, t0)
      .set(activeCard, { opacity: 1 }, t0)
      .to(activeCard, { x: dx * 0.6, y: dy - 34, scale: Math.max(s0 * 1.08, 0.5), duration: D(0.25), ease: 'power2.out', onUpdate: trail }, t0)
      .to(cardInner, { rotationX: 20, rotationY: -34, rotationZ: -7, duration: D(0.25), ease: 'power2.out', onUpdate: light }, t0)
      .to(activeCard, { x: 0, y: 0, scale: 1.07, duration: D(0.24), ease: 'power2.inOut', onUpdate: trail }, t1)
      .to(cardInner, { rotationX: -6, rotationY: 12, rotationZ: 2, duration: D(0.24), ease: 'power2.inOut', onUpdate: light }, t1)
      .to(activeCard, { scale: 1, duration: D(0.22), ease: 'back.out(3)' }, t2)
      .to(cardInner, { rotationX: 0, rotationY: 0, rotationZ: 0, duration: D(0.22), ease: 'back.out(1.8)', onUpdate: light }, t2)
      .call(() => window.Fx.wave(cx, cy, '#3fd7ed', 0.3, 0.5), null, t2)
      .add(startFloat);
  }
  let drawTl = null;
  // Restliche Karten federn nach, als hätte man ihnen eine Karte weggezogen
  function settleDeck() {
    gsap.utils.toArray(deckEl.children).forEach((el, i) => gsap.fromTo(el, { y: -i * 1.5 + 5, rotation: gsap.utils.random(-5, 5) },
      { y: -i * 4, rotation: gsap.utils.random(-2.5, 2.5), duration: D(0.6), ease: 'elastic.out(1, 0.45)', delay: i * 0.015 }));
  }
  function addDeckCardBottom() {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = '<div class="face back"><div class="panel"><i class="holo"></i></div></div>';
    deckEl.insertBefore(c, deckEl.firstChild);
    gsap.utils.toArray(deckEl.children).forEach((el, i) => gsap.set(el, { y: -i * 4, x: i * 1.5 }));
  }
  function startFloat() {
    if (floatTl) floatTl.kill();
    floatTl = null;
    if (settings.reduced || phase !== 'playing') return;
    floatTl = gsap.timeline({ repeat: -1, yoyo: true, defaults: { ease: 'sine.inOut' } })
      .to(cardInner, { y: -7, rotationX: 5, rotationZ: 1.2, duration: 1.8 })
      .to(cardInner, { y: 5, rotationX: -4, rotationZ: -1.2, duration: 2 });
    if (window.Fx.state.frozen) floatTl.pause(); // gerade Pause: erst beim Weiterspielen schweben
  }
  // Alles anhalten, was an der großen Karte noch läuft (Spiel verlassen oder neu gestartet)
  function resetCard() {
    [drawTl, revealTl, leaveTween, resultTl].forEach((a) => { if (a) a.kill(); });
    drawTl = revealTl = leaveTween = resultTl = null; pendingWin = null;
    if (floatTl) { floatTl.kill(); floatTl = null; }
    gsap.killTweensOf([activeCard, cardInner, resultEl, countdownEl]);
    gsap.set(resultEl, { opacity: 0 }); gsap.set(cardInner, { rotationX: 0, rotationY: 0, rotationZ: 0, y: 0 });
    clearFront(); setCount(null); Motion.cardLight(0); Motion.dim(0, 0.3);
    appleLink.hidden = true; window.Decks.hideVotes(); soundHelp(false);
  }
  function stopFloat() { if (drawTl) { drawTl.progress(1).kill(); drawTl = null; } if (floatTl) { floatTl.kill(); floatTl = null; } gsap.to(cardInner, { y: 0, rotationX: 0, rotationZ: 0, duration: 0.3 }); }

  // ---------- Musik ----------
  function startMusic(song) {
    stopAudio();
    game.classList.add('loading');
    source = window.Music.sourceFor(song);
    source.onEnded = onEnded;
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
      game.classList.remove('loading');
      window.Fx.Beat.use(s.analyser);
      window.Fx.Beat.playing = !window.Fx.state.frozen;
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
    // Ganzes Lied geht nicht -> lieber die Apple-Hörprobe spielen als eine Fehlerkarte zeigen
    if (!window.Music.isFull(s) || !(song.preview || song.appleId)) return showBroken();
    stopAudio();
    setExpired(false);
    toast(T('fullBad'));
    const p = source = window.Music.previewSource(); p.onEnded = onEnded;
    game.classList.add('loading');
    const failed = (err) => playFallback(song, p, err);
    p.onError = failed;
    watch(song, p, failed);
    p.start(song).then(() => { if (source !== p || phase !== 'playing') return; game.classList.remove('loading'); window.Fx.Beat.use(p.analyser); window.Fx.Beat.playing = true; setPauseLabel(); })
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
    setCount(null);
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
    game.classList.remove('loading');
    if (flyCall) { flyCall.kill(); flyCall = null; }
    if (flyTween) { flyTween.kill(); flyTween = null; }
    game.classList.remove('landed');
    if (source) { source.onEnded = source.onError = null; source.stop(); }
    window.Fx.Beat.playing = false;
  }
  function setExpired(on) {
    game.classList.toggle('expired', on);
    $('btnPause').disabled = $('btnReplay').disabled = on;
  }
  function onEnded() { window.Fx.Beat.playing = false; setPauseLabel(); if (phase === 'playing') window.Fx.setMode('idle'); }
  // playing: gerade gedrückt – der Player meldet seinen neuen Zustand erst etwas später
  function setPauseLabel(playing = !!source && !source.isPaused()) { $('btnPause').textContent = playing ? `⏸ ${T('pause')}` : `▶ ${T('resume')}`; }
  function togglePause(forcePause) {
    if (!source || game.classList.contains('expired')) return;
    const paused = source.isPaused();
    if (forcePause === true || (forcePause === undefined && !paused)) {
      source.pause(); window.Fx.Beat.playing = false;
      window.Fx.freeze(true); // alles friert ein: Hintergrund, Platte, Visualizer, Ring, Karte
      if (drawTl) drawTl.progress(1);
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
    setCount(null);
    if (floatTl) floatTl.resume();
    setPauseLabel(true);
    gsap.fromTo(qmark, { rotation: -360 }, { rotation: 0, duration: D(0.7), ease: 'back.out(1.5)' });
  }

  // ---------- Pro Bild: Ring, Zeit, Countdown, Leuchten ----------
  let colorShift = 0, lastShift = -1, timeUp = false, msTimer = 0;
  let roundStart = 0;
  // Wie lange darf das aktuelle Lied laufen? (Sekunden oder Infinity)
  function thinkLimit(t) {
    if (!source || !window.Music.isFull(source)) return t.dur || window.Music.CLIP;   // Hörprobe: 30 s
    if (settings.think === 'inf') return Infinity;
    return Math.max(5, Number(settings.think) || 30);
  }
  const mixHex = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  let hotShown = 0, glowBeat = -1;
  // Countdown vor der Karte: n = Zahl, null = aus
  function setCount(n) {
    if (n === lastCount) return;
    lastCount = n;
    ring.classList.toggle('tense', n !== null); game.classList.toggle('counting', n !== null);
    gsap.killTweensOf(countdownEl);
    if (n === null) { gsap.to(countdownEl, { opacity: 0, duration: 0.2 }); return; }
    countdownEl.textContent = n;
    gsap.fromTo(countdownEl, { scale: 1.9, opacity: 0, rotation: -12 }, { scale: 1, opacity: 0.95, rotation: 0, duration: D(0.45), ease: 'back.out(2.2)' });
  }
  window.Fx.onFrame((dt) => {
    game.classList.toggle('spin', window.Fx.Beat.playing); // Schallplatte hinter dem Fragezeichen dreht sich mit
    if (window.Fx.state.frozen) return; // Pause: Ring, Uhr und Farben bleiben stehen
    if (currentScreen !== game || !source || phase === 'ready') return;
    const t = source.time();
    const cur = t.cur, limit = thinkLimit(t);
    const inf = limit === Infinity;
    const dur = inf ? (t.dur || 1) : limit;
    const p = Math.min(1, cur / dur);
    // Apple-Music-Player schreibt ggf. den Titel in die Medien-Steuerung -> regelmäßig überschreiben
    if (window.Music.isFull(source) && (msTimer += dt) > 1) { msTimer = 0; setMediaSession(); }
    if (phase === 'playing' && !inf && !timeUp && cur >= limit && window.Music.isFull(source)) {
      timeUp = true;
      source.pause();
      onEnded(); toast(`⏱ ${T('timeUp')}`);
    }
    if (phase === 'playing') {
      ringBar.style.strokeDashoffset = (RING_C * p).toFixed(1); // zeigt die verbleibende Zeit
      const clock = inf ? `${fmt(cur)} · ∞` : `${fmt(Math.min(cur, dur))} / ${fmt(dur)}`;
      if (timeEl.textContent !== clock) timeEl.textContent = clock; // nur einmal pro Sekunde, spart Layout-Arbeit
      colorShift += dt * 0.6;
      const k = Math.floor(colorShift), left = inf ? Infinity : dur - cur, playing = !source.isPaused();
      // Letzte fünf Sekunden: Ring und Hintergrund werden langsam orange, dann rot
      const hot = left < 5.5 ? Math.min(1, (5.5 - left) / 5) : 0;
      window.Fx.state.tension = playing ? hot : 0;
      if (k !== lastShift || Math.abs(hot - hotShown) > 0.03) {
        lastShift = k; hotShown = hot;
        const warm = mixHex('#ff9a1f', '#ff2d3d', hot), N = window.Fx.NEON;
        ['rg1', 'rg2', 'rg3'].forEach((id, i) => $(id).setAttribute('stop-color', mixHex(N[(k + i) % N.length], warm, Math.min(1, hot * 2))));
      }
      if (left <= 5.05 && left > 0.05 && playing) setCount(Math.ceil(left));
      else if (left > 5.05 || left <= 0.05) setCount(null);
    }
    const st = window.Fx.state, A = st.fx.amp;
    const party = st.mode === 'party' && !settings.reduced;
    // Lichtschein hinter der Karte: neue Farbe einmal pro Takt
    if (phase === 'playing' && party && st.beats !== glowBeat && st.beats % 4 === 0) {
      glowBeat = st.beats;
      cardGlow.style.setProperty('--glow', hotShown > 0.2 ? '#ff5a1f' : window.Fx.NEON[(st.beats / 4) % 4]);
    }
    cardGlow.style.opacity = phase === 'revealed' || phase === 'leaving' ? '0.75' : party ? Math.min(1, 0.4 + (st.level * 0.35 + st.pulse * 0.25) * A).toFixed(3) : '0.25';
    cardGlow.style.transform = `scale(${(1 + (party ? (st.pulse * 0.09 + st.bass * 0.06) * A : 0)).toFixed(3)})`;
  });

  // ---------- Aufdecken ----------
  function keepPlaying() {
    if (!source) return;
    timeUp = false; setExpired(false);
    window.Fx.freeze(false);
    source.resume(); // direkt im Tipp-Ereignis, sonst blockiert der Browser den Ton
    window.Fx.Beat.playing = true;
  }
  function clearFront() { $('fTitle').textContent = ''; $('fArtist').textContent = ''; $('fYear').textContent = ''; activeCard.style.removeProperty('--light'); activeCard.style.removeProperty('--dark'); }
  function reveal() {
    if (phase !== 'playing' || !current || chosenSlot === null) return;
    const song = current, p = active(), slot = chosenSlot;
    const ok = isCorrect(p, slot, song.year);
    const col = COLORS[song.color] || COLORS.gold;
    // Knöpfe und Uhr verschwinden, der Link bekommt schon jetzt seinen Platz: Karte und Leiste gleiten statt zu springen
    const moved = [$('activeWrap'), $('timelineWrap')], wasAt = moved.map((el) => el.getBoundingClientRect().top);
    keepPlaying(); // richtig oder falsch: das Lied läuft weiter, bis der nächste Spieler dran ist
    setPhase('revealed');
    appleLink.hidden = !song.appleUrl; appleLink.style.pointerEvents = 'none';
    moved.forEach((el, i) => { const d = wasAt[i] - el.getBoundingClientRect().top; if (Math.abs(d) > 1) el.animate({ translate: [`0 ${d}px`, '0 0'] }, { duration: D(420), easing: 'cubic-bezier(.3,0,.2,1)' }); });
    $('btnNext').disabled = true; $('btnNext').textContent = '…';
    stopFloat(); setCount(null);
    $('tlLabel').textContent = T('timeline', { name: p.name });
    tl.querySelectorAll('.tl-slot').forEach((b) => { b.disabled = true; });

    const title = $('fTitle'), yEl = $('fYear'), artist = $('fArtist');
    gsap.set([title, yEl, artist], { opacity: 0, x: 0, y: 0, scale: 1, rotation: 0 });
    const at = activeCard.getBoundingClientRect(), shift = wasAt[0] - $('activeWrap').getBoundingClientRect().top; // Zielplatz nach dem Gleiten
    const box = new DOMRect(at.left, at.top - shift, at.width, at.height), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const light = () => { const a = gsap.getProperty(cardInner, 'rotationY'); Motion.cardLight(a, Math.max(0, Math.sin(a * Math.PI / 180))); };
    window.Fx.busy(D(0.75));
    revealTl = gsap.timeline();
    revealTl
      // 0–150 ms: Hintergrund dunkler, Karte zieht sich zusammen
      .call(() => Motion.dim(0.45, 0.15), null, 0.001)
      .to(activeCard, { scale: 0.94, duration: D(0.15), ease: 'power2.out' }, 0)
      // 150–700 ms: anheben und drehen, Lichtpunkte sammeln sich an den Kanten
      .call(() => window.Fx.gather(box, window.Fx.NEON), null, D(0.12))
      .to(activeCard, { scale: 1.12, y: -16, duration: D(0.28), ease: 'power2.out' }, D(0.15))
      .to(cardInner, { rotationY: 180, duration: D(0.55), ease: 'power2.inOut', onUpdate: light }, D(0.15))
      // Erst jetzt, während die Karte auf der Kante steht, kommt der Inhalt auf die Vorderseite
      .call(() => {
        activeCard.style.setProperty('--light', col.light);
        activeCard.style.setProperty('--dark', col.dark);
        cardGlow.style.setProperty('--glow', col.glow);
        title.textContent = song.title; artist.textContent = song.artist; yEl.textContent = song.year;
      }, null, D(0.4))
      // 400–650 ms: weicher Lichtimpuls in der Kartenfarbe, der Hintergrund stimmt sich darauf ein
      .call(() => { Motion.pulse(col.glow, 0.5); window.Fx.wave(cx, cy, col.glow, 0.6, 0.9); window.Fx.setMode('calm', song.color); }, null, D(0.43))
      // 650–950 ms: federnde Landung mit Leuchtring und Funken
      .to(activeCard, { scale: 1, y: 0, duration: D(0.3), ease: 'back.out(2.6)' }, D(0.65))
      .call(() => { Motion.ring(col.glow); window.Fx.edgeSparks(box, [col.glow, col.light, '#ffffff'], 34); if (navigator.vibrate) navigator.vibrate(25); }, null, D(0.7))
      .call(() => Motion.dim(0, 0.5), null, D(0.9))
      // ab 900 ms der Titel, ab 1000 ms springt die Jahreszahl hinein, ab 1200 ms der Interpret
      .fromTo(title, { y: -14, opacity: 0 }, { y: 0, opacity: 1, duration: D(0.22), ease: 'power2.out' }, D(0.9))
      .fromTo(yEl, { scale: 2.6, rotation: -10 }, { scale: 1, rotation: 0, duration: D(0.6), ease: 'elastic.out(1.1, 0.45)' }, D(1))
      .to(yEl, { opacity: 1, duration: D(0.12) }, D(1))
      .fromTo(artist, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: D(0.24), ease: 'power2.out' }, D(1.2))
      .call(() => showResult(ok, song, p, slot), null, D(1.7)) // kurz Zeit, das Jahr zu lesen
      .call(() => {
        if (song.appleUrl) {
          appleLink.href = song.appleUrl; appleLink.style.pointerEvents = '';
          gsap.fromTo(appleLink, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: D(0.4) });
        }
        window.Decks.showVotes(song); // Premium: 👍/👎 – erst nach dem Aufdecken, damit nichts verraten wird
      }, null, D(1.95));
  }

  // Richtig erraten: die Karte fliegt unten in die Leiste, die Musik läuft weiter
  let flyCall = null, flyTween = null;
  function flyToTimeline() {
    flyCall = null;
    const ghost = tl.querySelector('.ghost.ok');
    if (phase !== 'revealed' || !ghost) return;
    const slot = +ghost.dataset.slot;
    const g = ghost.getBoundingClientRect(), c = activeCard.getBoundingClientRect();
    gsap.to(resultEl, { opacity: 0, duration: D(0.3) });
    flyTween = gsap.timeline({
      onComplete: () => {
        flyTween = null;
        gsap.set(activeCard, { opacity: 0 });
        chosenSlot = null;
        renderTimeline(); // aus dem "?" wird die echte Karte
        const card = tl.querySelectorAll('.tl-card')[slot];
        if (card) { card.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); gsap.fromTo(card, { scale: 1.45 }, { scale: 1, duration: D(0.5), ease: 'elastic.out(1.2, 0.4)' }); window.Fx.edgeSparks(card.getBoundingClientRect(), window.Fx.NEON, 18, 130); }
        game.classList.add('landed');
      }
    });
    flyTween.to(activeCard, { x: `+=${g.left + g.width / 2 - (c.left + c.width / 2)}`, duration: D(0.6), ease: 'power1.inOut' }, 0)
      .to(activeCard, { y: `+=${g.top + g.height / 2 - (c.top + c.height / 2)}`, scale: g.width / c.width, duration: D(0.6), ease: 'back.in(1.4)' }, 0);
  }

  let pendingWin = null;
  function showResult(ok, song, p, slot) {
    const col = COLORS[song.color] || COLORS.gold;
    resultEl.textContent = resultText(ok);
    resultEl.className = 'result ' + (ok ? 'ok' : 'bad');
    // Schild knallt groß in die Mitte und wandert dann über die Karte, damit man alles lesen kann
    const lift = 6 - (activeCard.offsetHeight * 0.4 + resultEl.offsetHeight * 0.5); // Schild auf der oberen Kartenkante, nicht auf den Namen
    resultTl = gsap.timeline()
      .fromTo(resultEl, { scale: 2.4, opacity: 0, y: 0, rotation: ok ? -12 : 12 }, { scale: 1, opacity: 1, rotation: ok ? -6 : 6, duration: D(0.5), ease: 'back.out(2.2)' })
      .to(resultEl, { y: lift, scale: 0.62, rotation: 0, duration: D(0.5), ease: 'power3.inOut', delay: D(0.9) });
    const ghost = tl.querySelector('.ghost');
    if (ok) {
      p.streak = (p.streak || 0) + 1;
      const power = 0.85 + Math.min(4, p.streak - 1) * 0.22, hue = p.streak > 1 ? '#ffb12b' : '#7ed957'; // Serie: mehr Effekt, bernsteinfarben statt grün
      const c = Motion.center(activeCard);
      window.Fx.confettiBurst(song.color, power, c);
      window.Fx.wave(c.x, c.y, hue, 0.45 * power, 0.9);
      Motion.pulse(hue, Math.min(0.6, 0.38 * power));
      if (p.streak > 1) { const n = Math.min(5, p.streak); Motion.ring(hue); window.Fx.edgeSparks(c.r, [hue, '#ffffff', col.glow], 14 * n, 180 + 40 * n); }
      gsap.fromTo(activeCard, { y: -18 }, { y: 0, duration: D(0.6), ease: 'bounce.out' });
      if (navigator.vibrate) navigator.vibrate([40, 40, 80]);
      p.timeline.splice(slot, 0, { year: song.year, song });
      if (ghost) { ghost.classList.add('ok'); gsap.fromTo(ghost, { scale: 1.3 }, { scale: 1, duration: D(0.5), ease: 'elastic.out(1.2, 0.4)' }); }
      pendingWin = score(p) >= GOAL ? p : null;
      flyCall = gsap.delayedCall(D(2.2), flyToTimeline);
    } else {
      p.streak = 0;
      if (navigator.vibrate) navigator.vibrate(120);
      Motion.pulse('#ff2d45', 0.42);
      gsap.timeline().to(activeCard, { keyframes: { x: [0, -11, 10, -7, 5, 0] }, duration: D(0.42), ease: 'none' })
        .to(activeCard, { rotation: -4, y: 5, duration: D(0.35), ease: 'back.out(2)' }); // kippt enttäuscht zur Seite
      if (ghost) { ghost.classList.add('bad'); gsap.fromTo(ghost, { x: -8 }, { x: 0, duration: D(0.5), ease: 'elastic.out(4, 0.15)' }); }
      // Zeigen, wo die Karte hingehört hätte
      const right = tl.querySelector(`.tl-slot[data-slot="${correctSlot(p, song.year)}"]`);
      if (right) { right.classList.add('hint'); }
      pendingWin = null;
    }
    renderScoreboard(ok);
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
      : (() => { const g = $('discard').getBoundingClientRect(), a = activeCard.getBoundingClientRect(); // falsche Karte: auf die Ablage
          return { x: `+=${g.left + g.width / 2 - (a.left + a.width / 2)}`, y: `+=${g.top + g.height / 2 - (a.top + a.height / 2)}`, scale: g.width / activeCard.offsetWidth, rotation: -14, duration: D(0.45), ease: 'power2.inOut' }; })();
    const song = current;
    gsap.killTweensOf(activeCard);
    leaveTween = gsap.to(activeCard, { ...fly, onComplete: () => { if (!placed) toDiscard(song); afterMove(); } });
  }
  function toDiscard(song) {
    const col = COLORS[song.color] || COLORS.gold, box = $('discard'), el = document.createElement('i');
    el.style.cssText = `--l:${col.light};--d:${col.dark};rotate:${gsap.utils.random(-14, 14).toFixed(0)}deg`;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    gsap.fromTo(box, { scale: 1.15 }, { scale: 1, duration: D(0.4), ease: 'elastic.out(1.2, 0.4)' });
  }
  function afterMove() {
    if (phase !== 'leaving') return; // Spiel wurde inzwischen verlassen
    window.Fx.setMode('idle');
    chosenSlot = null;
    if (pendingWin) { const w = pendingWin; pendingWin = null; return winGame([w]); }
    if (idx >= deck.length) return endGame();
    turn = (turn + 1) % players.length;
    setPhase('ready');
    dockDeck(false);
    clearTimeline(); // gehört dem nächsten Spieler: nichts herübergleiten lassen
    renderScoreboard(); renderTurn(true); renderTimeline();
    gsap.from('#timeline > *', { x: 30, opacity: 0, stagger: 0.03, duration: D(0.3), ease: 'power2.out', clearProps: 'transform,opacity' });
    gsap.set(activeCard, { clearProps: 'transform,opacity' });
  }

  // Werbung NUR nach Spielende (nur App-Store-Version ohne GERHIT Premium), nie mitten im Spiel.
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
    $('endText').textContent = T('allDone');
    $('trophy').hidden = true;
    renderRanking();
    gsap.killTweensOf(['#screenEnd .btn', '#endText']);
    gsap.set(['#screenEnd .btn', '#endText'], { clearProps: 'opacity,transform' }); // Reste einer früheren Siegerehrung
    gsap.from('#ranking li', { x: -40, opacity: 0, stagger: 0.1, duration: D(0.45), delay: D(0.5), ease: 'back.out(2)' });
    window.Fx.setMode('win');
    endScreenOnline();
    show('end');
    gsap.delayedCall(D(0.6), () => { if (currentScreen === screens.end) window.Fx.confettiBurst('gold', 1.1); });
  }

  function renderRanking() {
    const sorted = players.slice().sort((a, b) => score(b) - score(a));
    $('ranking').innerHTML = sorted.map((p, i) => `<li class="${i ? '' : 'first'}" style="${colVars(p.color)}"><span class="pos">${i + 1}.</span><span class="nm">${esc(p.name)}</span><span class="pts">${score(p)}</span></li>`).join('');
  }
  function winGame(winners) {
    adPending = true;
    stopAudio();
    setPhase('ready');
    const names = winners.map((w) => w.name);
    const txt = T('wins', { name: names.join(', ') });
    $('endTitle').innerHTML = `<span class="w1">${esc(T('winner'))}</span><br><small class="winner" style="${colVars(winners[0].color)}">${esc(txt)}</small>`;
    $('endText').textContent = T('winGoal', { goal: GOAL });
    $('trophy').hidden = false;
    renderRanking();
    window.Fx.setMode('win');
    endScreenOnline();
    show('end');
    Motion.victory(winners[0].color);
  }

  function goHome() {
    if (online) leaveOnline();
    stopAudio(); setPhase('ready'); resetCard(); current = null; source = null;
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
    thinkBox.classList.toggle('locked', !connected);
    $('thinkBadge').textContent = connected ? 'Apple Music ✓' : T('onlyApple');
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
  const pop = (modal) => { modal.hidden = false; }; // auf und zu animieren style.css und motion.js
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
    $('btnApple').classList.toggle('connected', c); $('btnApple').classList.remove('busy');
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
      $('appleSmall').textContent = T('connecting'); $('btnApple').classList.add('busy');
      const ok = await am.connect();
      renderAppleBtn();
      if (ok) { toast(T('linked')); window.Fx.confettiBurst('rot'); }
    } catch (e) {
      console.warn(e); renderAppleBtn();
      appleInfo(T('failTitle'), T('failText'));
    }
  });

  // ---------- Spiel beenden? ----------
  const qm = $('confirmModal');
  let wasPlaying = false;
  function askQuit() {
    if (currentScreen !== game) return goHome();
    wasPlaying = !!(source && !source.isPaused());
    if (wasPlaying) togglePause(true);
    qm.hidden = false;
   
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
  const openSettings = () => { sm.hidden = false; sm.querySelector('.settings-scroll').scrollTop = 0; };
  $('btnSettings').addEventListener('click', openSettings);
  $('btnSettings2').addEventListener('click', openSettings);
  $('btnSettingsClose').addEventListener('click', () => { sm.hidden = true; });
  sm.addEventListener('click', (e) => { if (e.target === sm) sm.hidden = true; });
  $('optReduced').addEventListener('change', (e) => {
    settings.reduced = e.target.checked;
    localStorage.setItem('germanhit.reduced', settings.reduced ? '1' : '0');
    applySettings();
    Motion.runMenu(currentScreen === screens.start);
    if (settings.reduced) stopFloat(); else if (phase === 'playing') startFloat();
  });
  $('fxOptions').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    settings.fx = b.dataset.v; localStorage.setItem('germanhit.fx', settings.fx);
    applySettings();
    const c = Motion.center(b); // kleine Vorschau der gewählten Stufe
    window.Fx.burst(c.x, c.y, { n: 18, speed: 260, size: 6 });
  });

  // Spielregeln in Bildern (Fragezeichen auf dem Startbildschirm)
  const hm = $('howModal');
  $('btnHow').addEventListener('click', () => {
    hm.hidden = false;
    hm.querySelector('.how-list').scrollTop = 0;
   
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
  function onBusy(on) { $('btnOnCreate').disabled = $('btnOnJoin').disabled = on; $('onStatus').classList.toggle('busy', on); }
  const onError = (e) => T({ notfound: 'errNotFound', badcode: 'errBadCode', started: 'errStarted', full: 'errFull' }[e && e.type] || 'errNet');
  const myName = () => { const n = $('onName').value.trim().slice(0, 16) || loadNames()[0]; localStorage.setItem('germanhit.onName', n); return n; };
  function openOnline() {
    $('onName').value = localStorage.getItem('germanhit.onName') || loadNames()[0];
    $('onStart').hidden = false; $('onWait').hidden = true; onStatus(''); onBusy(false);
    onlineTexts(); pop(om);
  }
  function enterOnline(role) {
    online = true;
    saved = { goal: GOAL, think: settings.think };
    document.body.classList.toggle('online-host', role === 'host');
    document.body.classList.toggle('online-client', role === 'client');
  }
  function leaveOnline() {
    ON.leave();
    online = false; queue.length = 0;
    document.body.classList.remove('online-host', 'online-client');
    game.classList.remove('spectator'); soundHelp(false);
    $('onlineBox').hidden = true; $('btnGo').disabled = false; window.YearFilter.refresh();
    if (saved) { GOAL = saved.goal; settings.think = saved.think; saved = null; renderGoal(); renderThink(); }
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
      if (navigator.share) await navigator.share({ title: 'GERHIT', text, url });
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
    renderTurn(); setPauseLabel();
    if (phase !== 'revealed' && phase !== 'leaving') renderTimeline(); // beim Aufdecken liegt die Karte noch als Platzhalter in der Leiste
    if (phase === 'revealed') { $('btnNext').textContent = nextLabel(); resultEl.textContent = resultText(resultEl.classList.contains('ok')); }
  });

  // ---------- Los geht's ----------
  window.Fx.setScreen('start');
  window.I18n.apply();
  setPhase('ready');
  applySettings();
  renderAppleBtn();
  renderThink();
  onlineTexts();
  animateStart();
  store.refresh().then(renderPremium).catch((e) => console.warn(e));

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

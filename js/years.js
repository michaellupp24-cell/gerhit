// GERMAN HIT – Filter nach Erscheinungsjahr (Regler mit zwei Griffen im Reiter "Jahre")
window.YearFilter = (function () {
  const $ = (id) => document.getElementById(id);
  const track = $('yrTrack'), fill = $('yrFill');
  const thumbs = [$('yrFrom'), $('yrTo')];
  let songs = [], min = 1970, max = 2000, from = 1970, to = 2000;

  // Gespeichert wird nur eine wirklich gesetzte Grenze (null = offen), damit neue Lieder automatisch dabei sind.
  let saved = [null, null];
  try { const s = JSON.parse(localStorage.getItem('germanhit.years')); if (Array.isArray(s)) saved = s; } catch (e) {}

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const inRange = (s) => s.year >= from && s.year <= to;

  // Rollende Ziffern: jede Stelle ist ein Streifen 0–9, der an die richtige Stelle geschoben wird
  function roll(el, year) {
    const digits = String(year);
    if (el.children.length !== digits.length) {
      el.innerHTML = [...digits].map(() => `<span class="yr-digit"><span>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<i>${n}</i>`).join('')}</span></span>`).join('');
    }
    [...digits].forEach((d, i) => { el.children[i].firstChild.style.transform = `translateY(${-d * 10}%)`; });
    el.setAttribute('aria-label', digits);
  }

  function render() {
    const pos = (v) => (max === min ? 0 : (v - min) / (max - min));
    [from, to].forEach((v, i) => {
      thumbs[i].style.left = `${pos(v) * 100}%`;
      thumbs[i].setAttribute('aria-valuemin', i ? from : min);
      thumbs[i].setAttribute('aria-valuemax', i ? max : to);
      thumbs[i].setAttribute('aria-valuenow', v);
    });
    fill.style.left = `${pos(from) * 100}%`;
    fill.style.right = `${(1 - pos(to)) * 100}%`;
    roll($('yrFromNum'), from);
    roll($('yrToNum'), to);
    const n = songs.filter(inRange).length;
    $('yrCount').textContent = n ? window.I18n.t('count', { n, all: songs.length }) : window.I18n.t('noSongs');
    $('yrCount').classList.toggle('empty', !n);
    // Eigenes Deck (Premium) aktiv? Dann gilt der Jahresfilter nicht.
    const own = window.Decks && window.Decks.active();
    $('yrTabBadge').textContent = own ? '🃏' : from > min || to < max ? `${from}–${to}` : '';
    $('yearBox').classList.toggle('off', !!own);
    $('yrDeckNote').hidden = !own;
    if (own) $('yrDeckNote').textContent = window.I18n.t('deckNote', { name: own.name });
    $('btnGo').disabled = own ? !window.Decks.count() : !n;
  }

  // Griff 0 = frühestes Jahr, Griff 1 = spätestes Jahr; sie dürfen sich treffen, aber nie kreuzen
  function set(i, year) {
    if (i === 0) { from = clamp(year, min, to); saved[0] = from > min ? from : null; }
    else { to = clamp(year, from, max); saved[1] = to < max ? to : null; }
    localStorage.setItem('germanhit.years', JSON.stringify(saved));
    render();
  }

  function yearAt(x) {
    const r = track.getBoundingClientRect();
    return Math.round(min + clamp((x - r.left) / r.width, 0, 1) * (max - min));
  }

  let drag = null; // { i: Griff (null, solange beide übereinander liegen), year: Startjahr }
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    track.setPointerCapture(e.pointerId);
    const y = yearAt(e.clientX);
    // Liegen beide aufeinander und man greift genau dort, entscheidet erst die Zugrichtung
    if (from === to && y === from) { drag = { i: null, year: y }; return; }
    const i = y < from ? 0 : y > to ? 1 : (y - from <= to - y ? 0 : 1);
    drag = { i };
    thumbs[i].focus({ preventScroll: true });
    set(i, y);
  });
  track.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const y = yearAt(e.clientX);
    if (drag.i === null) {
      if (y === drag.year) return;
      drag.i = y < drag.year ? 0 : 1;
      thumbs[drag.i].focus({ preventScroll: true });
    }
    set(drag.i, y);
  });
  const release = () => { drag = null; };
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  track.addEventListener('lostpointercapture', release);

  thumbs.forEach((t, i) => t.addEventListener('keydown', (e) => {
    const v = i ? to : from;
    const next = { ArrowLeft: v - 1, ArrowDown: v - 1, ArrowRight: v + 1, ArrowUp: v + 1, PageDown: v - 5, PageUp: v + 5, Home: min, End: max }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    set(i, next);
  }));

  // Grenzen aus den spielbaren Liedern bestimmen und neu zeichnen
  let getSongs = () => [];
  function update() {
    songs = getSongs();
    const years = songs.map((s) => s.year);
    min = Math.min(...years); max = Math.max(...years);
    from = clamp(saved[0] === null ? min : saved[0], min, max);
    to = clamp(saved[1] === null ? max : saved[1], from, max);
    mark('ytApple', window.Music.ytWithApple);
    // Mit verbundenem Apple Music laufen diese Lieder ganz – dann passt der Hörproben-Hinweis nicht
    $('ytApple').querySelector('.ls-hint').hidden = window.Music.appleMusic.isConnected();
    mark('ytMiddle', window.Music.ytMiddle);
    render();
  }

  // Ja/Nein-Schalter: die gewählte Seite hervorheben
  function mark(id, on) {
    $(id).querySelectorAll('button').forEach((b) => {
      const sel = (b.dataset.v === '1') === on;
      b.classList.toggle('on', sel); b.setAttribute('aria-checked', sel);
    });
  }
  $('ytMiddle').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    window.Music.setYtMiddle(b.dataset.v === '1');
    mark('ytMiddle', window.Music.ytMiddle);
  });

  // ---------- YouTube: Lieder ohne Video über Apple dazunehmen ----------
  $('ytApple').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    window.Music.setYtWithApple(b.dataset.v === '1');
    update();
  });

  // ---------- Reiter ----------
  const tabs = [...document.querySelectorAll('.lobby-tabs button')];
  function openTab(name) {
    tabs.forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
      $(b.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));

  return {
    // Beim Öffnen der Lobby: Grenzen aus den spielbaren Liedern (je nach Musikquelle) bestimmen
    open(list) {
      getSongs = list;
      $('ytApple').hidden = $('ytMiddle').hidden = window.Music.mode !== 'youtube';
      openTab('players');
      update();
    },
    filter: (list) => list.filter(inRange),
    refresh: () => { if (songs.length) render(); },
    // null, wenn nichts eingeschränkt ist
    range: () => (from > min || to < max ? { from, to } : null)
  };
})();

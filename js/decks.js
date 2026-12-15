// GERMAN HIT – Eigene Kartendecks (GERMAN HIT Premium).
// Man stellt aus den VORHANDENEN Karten ein eigenes Deck zusammen. Bewusst nur Karten
// (Titel, Interpret, Jahr) – im Editor wird KEINE Musik abgespielt, und gespielt wird das
// Deck immer gemischt. So verkauft Premium keinen Musikzugang: Alle Lieder sind auch ohne
// Premium im normalen Spiel enthalten.
window.Decks = (function () {
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => window.I18n.t(k, v);
  const esc = (t) => String(t).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const KEY = 'germanhit.decks', ACTIVE = 'germanhit.deck', MIN = 5;
  // Fester Schlüssel pro Lied (bleibt gleich, auch wenn sich die Liste ändert)
  const keyOf = (s) => (s.appleId ? 'a:' + s.appleId : 'y:' + s.yt);
  const all = () => window.RUSHIT_SONGS || [];

  let decks = [];
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(d)) decks = d; } catch (e) {}
  let activeId = localStorage.getItem(ACTIVE) || '';
  // Spielbare Lieder (je nach Musikquelle) – auch im Hauptmenü, bevor die Lobby offen ist
  let getSongs = () => all().filter((s) => window.Music.playable(s));
  const store = () => localStorage.setItem(KEY, JSON.stringify(decks));

  // ---------- Bewertungen (Premium): 1 = 👍, -1 = 👎 ----------
  // 👍-Lieder bilden automatisch das Deck "Gefällt mir" (id 'liked'). 👎 nimmt ein Lied dort heraus.
  const VOTES = 'germanhit.votes', LIKED = 'liked';
  let votes = {};
  try { const v = JSON.parse(localStorage.getItem(VOTES)); if (v && typeof v === 'object') votes = v; } catch (e) {}
  const likedDeck = () => ({ id: LIKED, name: '♥ ' + T('deckLiked'), songs: Object.keys(votes).filter((k) => votes[k] === 1), auto: true });
  // Alle Decks inkl. "Gefällt mir" (steht immer oben, sobald es mindestens ein 👍 gibt)
  const allDecks = () => { const l = likedDeck(); return (l.songs.length ? [l] : []).concat(decks); };
  const premium = () => window.Store.premium();

  // Aktives eigenes Deck (nur mit Premium; sonst wird immer mit allen Liedern gespielt)
  function active() {
    const d = premium() ? allDecks().find((x) => x.id === activeId) : null;
    return d && (!d.auto || d.songs.length >= MIN) ? d : null; // "Gefällt mir" erst ab MIN Liedern spielbar
  }
  // Spielbare Lieder des aktiven Decks – oder null, wenn kein eigenes Deck aktiv ist
  function apply(list) {
    const d = active(); if (!d) return null;
    const set = new Set(d.songs);
    return list.filter((s) => set.has(keyOf(s)));
  }
  const playableIn = (d) => { const set = new Set(d.songs); return getSongs().filter((s) => set.has(keyOf(s))).length; };
  function select(id) {
    activeId = id; localStorage.setItem(ACTIVE, id);
    render();
  }
  const row = (r, on, lock, tools) => `<div class="deck-row${on ? ' on' : ''}${lock ? ' locked' : ''}">
      <button class="deck-pick" ${r.id != null ? `data-id="${esc(r.id)}" role="radio" aria-checked="${on}"` : `data-edit="${esc(r.edit)}"`} ${lock ? 'disabled' : ''}>
        <b>${esc(r.name)}</b><small>${T('deckCards', { n: r.n })}</small></button>${tools}
    </div>`;

  function render() { renderManage(); renderPick(); }

  // ---------- Hauptmenü: "Meine Decks" (erstellen, bearbeiten, löschen) ----------
  const manage = $('decksModal');
  function renderManage() {
    const has = premium();
    $('btnDecks').textContent = '🃏 ' + T('decksBtn');
    $('decksTitle').textContent = '🃏 ' + T('decksBtn');
    $('deckIntro').textContent = T('deckIntro');
    $('deckHint').textContent = has ? T('deckShuffled') : T('deckLocked');
    $('btnNewDeck').textContent = has ? '＋ ' + T('deckNew') : '🔒 ' + T('deckPremium');
    $('btnDecksClose').textContent = T('done');
    $('deckManageList').innerHTML = allDecks().map((x) => x.auto
      ? row({ edit: '', name: x.name, n: playableIn(x) }, false, !has, '')
      : row({ edit: x.id, name: x.name, n: playableIn(x) }, false, !has,
        has ? `<button class="deck-icon" data-edit="${esc(x.id)}" aria-label="${esc(T('deckEdit'))}">✎</button>
        <button class="deck-icon" data-del="${esc(x.id)}" aria-label="${esc(T('remove'))}">🗑</button>` : '')).join('');
    $('deckLikedHint').textContent = has ? T('deckLikedHint') + ' ' + T('deckLikedMin', { n: MIN }) : '';
  }
  $('btnDecks').addEventListener('click', () => {
    renderManage(); manage.hidden = false;
    if (window.gsap) window.gsap.fromTo(manage.firstElementChild, { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' });
  });
  $('btnDecksClose').addEventListener('click', () => { manage.hidden = true; });
  manage.addEventListener('click', (e) => { if (e.target === manage) manage.hidden = true; });
  $('deckManageList').addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (edit && !edit.disabled && edit.dataset.edit) return openEditor(decks.find((x) => x.id === edit.dataset.edit));
    if (del) {
      const x = decks.find((y) => y.id === del.dataset.del);
      if (!x || !confirm(T('deckDelQ', { name: x.name }))) return;
      decks = decks.filter((y) => y !== x); store();
      if (activeId === x.id) select(''); else render();
    }
  });
  $('btnNewDeck').addEventListener('click', () => {
    if (!premium()) { manage.hidden = true; return $('btnPremium').click(); } // Premium-Fenster zeigen
    openEditor(null);
  });

  // ---------- Lobby, Reiter "Jahre": fertiges Deck auswählen ----------
  function renderPick() {
    const has = premium(), d = active();
    $('deckPickHead').textContent = '🃏 ' + T('deckPickHead');
    const rows = [{ id: '', name: T('deckAll'), n: getSongs().length }]
      .concat(allDecks().map((x) => ({ id: x.id, name: x.name, n: playableIn(x) })));
    $('deckPickList').innerHTML = rows.map((r) => row(r, (d ? d.id : '') === r.id, r.id !== '' && (!has || r.n < MIN), '')).join('');
    $('deckPickHint').textContent = !has ? T('deckLocked') : allDecks().length ? T('deckShuffled') : T('deckNone');
    window.YearFilter.refresh();
  }
  $('deckPickList').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-id]');
    if (pick && !pick.disabled) select(pick.dataset.id);
  });

  // ---------- Editor: nur Karten, keine Musik ----------
  const modal = $('deckModal');
  let editing = null, chosen = new Set(), decade = 0, query = '';
  const decadeOf = (y) => Math.floor(y / 10) * 10;

  function openEditor(deck) {
    editing = deck;
    chosen = new Set(deck ? deck.songs : []);
    decade = 0; query = '';
    $('deckName').value = deck ? deck.name : T('deckDefault', { n: decks.length + 1 });
    $('deckSearch').value = '';
    $('deckEditTitle').textContent = T(deck ? 'deckEdit' : 'deckNew');
    $('deckName').placeholder = T('deckNameLbl'); $('deckName').setAttribute('aria-label', T('deckNameLbl'));
    $('deckSearch').placeholder = T('deckSearch'); $('deckSearch').setAttribute('aria-label', T('deckSearch'));
    $('deckSelAll').textContent = T('deckSelAll'); $('deckSelNone').textContent = T('deckSelNone');
    $('deckCancel').textContent = T('deckCancel'); $('deckSave').textContent = T('deckSave');
    $('deckNoMusic').textContent = T('deckNoMusic');
    const decs = [...new Set(all().map((s) => decadeOf(s.year)))].sort((a, b) => a - b);
    $('deckChips').innerHTML = [0, ...decs].map((v) => `<button data-dec="${v}">${v ? v + '–' + String(v + 9).slice(2) : T('deckAllChip')}</button>`).join('');
    modal.hidden = false;
    renderCards();
    if (window.gsap) window.gsap.fromTo(modal.firstElementChild, { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2)' });
  }
  const visible = () => {
    const q = query.trim().toLowerCase().replace(/ё/g, 'е');
    return all().filter((s) => (!decade || decadeOf(s.year) === decade)
      && (!q || (s.title + ' ' + s.artist).toLowerCase().replace(/ё/g, 'е').includes(q)));
  };
  function renderCards() {
    const C = window.RUSHIT_COLORS;
    $('deckChips').querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.dec) === decade));
    const list = visible().sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    $('deckCards').innerHTML = list.map((s) => {
      const c = C[s.color] || C.gold, k = keyOf(s), on = chosen.has(k);
      return `<li><button class="deck-card${on ? ' on' : ''}" data-k="${esc(k)}" role="checkbox" aria-checked="${on}">
        <span class="dc-year" style="background:linear-gradient(160deg,${c.light},${c.dark})">${s.year}</span>
        <span class="dc-text"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></span>
        <span class="dc-check" aria-hidden="true">${on ? '✓' : ''}</span></button></li>`;
    }).join('') || `<li class="dc-empty">${esc(T('noneFound'))}</li>`;
    renderCount();
  }
  function renderCount() {
    const n = chosen.size;
    $('deckCount').textContent = T('deckChosen', { n });
    $('deckSave').disabled = n < MIN;
    $('deckMin').textContent = n < MIN ? T('deckMin', { n: MIN }) : '';
  }

  $('deckCards').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, on = !chosen.has(k);
    if (on) chosen.add(k); else chosen.delete(k);
    b.classList.toggle('on', on); b.setAttribute('aria-checked', on);
    b.querySelector('.dc-check').textContent = on ? '✓' : '';
    renderCount();
  });
  $('deckChips').addEventListener('click', (e) => { const b = e.target.closest('[data-dec]'); if (!b) return; decade = Number(b.dataset.dec); renderCards(); });
  let searchT = 0;
  $('deckSearch').addEventListener('input', (e) => { query = e.target.value; clearTimeout(searchT); searchT = setTimeout(renderCards, 120); });
  $('deckSelAll').addEventListener('click', () => { visible().forEach((s) => chosen.add(keyOf(s))); renderCards(); });
  $('deckSelNone').addEventListener('click', () => { visible().forEach((s) => chosen.delete(keyOf(s))); renderCards(); });
  $('deckCancel').addEventListener('click', () => { modal.hidden = true; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });
  $('deckSave').addEventListener('click', () => {
    if (chosen.size < MIN) return;
    const name = $('deckName').value.trim().slice(0, 30) || T('deckDefault', { n: decks.length + 1 });
    const songs = [...chosen];
    if (editing) { editing.name = name; editing.songs = songs; }
    else { editing = { id: 'd' + Date.now().toString(36), name, songs }; decks.push(editing); }
    store();
    modal.hidden = true;
    select(editing.id); // neues/bearbeitetes Deck gleich auswählen (gilt fürs nächste Spiel)
  });

  // ---------- Daumen im Spiel (nach dem Aufdecken) ----------
  let votingKey = null;
  function paintVotes() {
    const v = votes[votingKey] || 0;
    [['btnVoteUp', 1], ['btnVoteDown', -1]].forEach(([id, val]) => {
      const b = $(id); b.classList.toggle('on', v === val); b.setAttribute('aria-pressed', v === val);
    });
  }
  function showVotes(song) {
    if (!premium() || !song) return hideVotes();
    votingKey = keyOf(song);
    $('btnVoteUp').setAttribute('aria-label', T('voteUp')); $('btnVoteDown').setAttribute('aria-label', T('voteDown'));
    $('voteBar').setAttribute('aria-label', T('voteQ'));
    paintVotes();
    $('voteBar').hidden = false;
    if (window.gsap) window.gsap.fromTo('#voteBar', { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.45, ease: 'back.out(1.6)' });
  }
  function hideVotes() { $('voteBar').hidden = true; votingKey = null; }
  function vote(val) {
    if (!votingKey || !premium()) return;
    if (votes[votingKey] === val) delete votes[votingKey]; else votes[votingKey] = val; // nochmal tippen = zurücknehmen
    localStorage.setItem(VOTES, JSON.stringify(votes));
    paintVotes();
    const b = $(val === 1 ? 'btnVoteUp' : 'btnVoteDown');
    if (window.gsap) window.gsap.fromTo(b, { scale: 1.35 }, { scale: 1, duration: 0.45, ease: 'elastic.out(1.2, 0.4)' });
    if (val === 1 && votes[votingKey] === 1 && window.toastRushit) window.toastRushit(T('votedLiked'));
  }
  $('btnVoteUp').addEventListener('click', () => vote(1));
  $('btnVoteDown').addEventListener('click', () => vote(-1));

  window.I18n.onChange(render); // Sprache wechselt man nur in den Einstellungen, nicht im offenen Editor

  return {
    // Beim Öffnen der Lobby
    open(list) { getSongs = list; render(); },
    render,
    active,
    showVotes,
    hideVotes,
    apply,
    count: () => { const d = active(); return d ? playableIn(d) : 0; }
  };
})();

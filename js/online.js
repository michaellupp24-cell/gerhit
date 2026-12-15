// GERMAN HIT – Online zusammen spielen (Lobby mit Code).
// Verbindung: PeerJS (WebRTC, direkt von Handy zu Handy). Wer die Lobby erstellt, ist "Host":
// Alle anderen verbinden sich mit ihm, er leitet die Spielzüge an alle weiter.
// Es wird KEINE Musik übertragen – jedes Handy spielt das Lied selbst ab (wie im normalen Spiel).
// Später austauschbar gegen einen Server (z. B. Firebase): Nach außen zählt nur window.Online.
window.Online = (function () {
  const PREFIX = 'germanhit-v1-';
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O, 1/I – leichter abzutippen
  const PING = 3000, DEAD = 12000, MAX = 10;
  const newCode = () => Array.from({ length: 4 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');

  let peer = null, role = null, code = '', myId = '', hostId = '';
  let members = [];              // [{ id, name }] – Host zuerst, dann in Beitritts-Reihenfolge
  let conns = new Map();         // Host: id -> Verbindung
  let hostConn = null;           // Gast: Verbindung zum Host
  let lastSeen = new Map(), pingTimer = 0, started = false;
  const gone = new Set();
  const cb = { members() {}, start() {}, action() {}, closed() {}, gone() {} };

  function reset() {
    clearInterval(pingTimer); pingTimer = 0;
    conns.forEach((c) => { try { c.close(); } catch (e) {} });
    if (hostConn) { try { hostConn.close(); } catch (e) {} }
    if (peer) { try { peer.destroy(); } catch (e) {} }
    peer = null; role = null; code = ''; myId = ''; hostId = ''; members = []; conns = new Map(); hostConn = null;
    lastSeen = new Map(); started = false; gone.clear();
  }
  const lib = () => {
    if (!window.Peer) throw Object.assign(new Error('PeerJS fehlt'), { type: 'nolib' });
    return window.Peer;
  };
  const toAll = (m, except) => conns.forEach((c, id) => { if (id !== except && c.open) c.send(m); });

  // ---------- Host ----------
  function create(name, tries = 0) {
    reset();
    return new Promise((resolve, reject) => {
      const Peer = lib();
      const c = newCode();
      const p = peer = new Peer(PREFIX + c, { debug: 0 });
      p.on('open', (id) => {
        role = 'host'; code = c; myId = hostId = id;
        members = [{ id, name }];
        pingTimer = setInterval(hostTick, PING);
        resolve(c);
      });
      p.on('error', (err) => {
        if (role) return console.warn(err);
        if (err.type === 'unavailable-id' && tries < 4) { create(name, tries + 1).then(resolve, reject); return; }
        reset(); reject(err);
      });
      p.on('connection', (conn) => {
        conn.on('open', () => { lastSeen.set(conn.peer, Date.now()); });
        conn.on('data', (m) => hostData(conn, m));
        conn.on('close', () => drop(conn.peer));
        conn.on('error', () => drop(conn.peer));
      });
      p.on('disconnected', () => { try { p.reconnect(); } catch (e) {} }); // nur der Vermittlungs-Server, Spieler bleiben verbunden
    });
  }
  function hostData(conn, m) {
    if (!m || typeof m !== 'object') return;
    lastSeen.set(conn.peer, Date.now());
    if (m.t === 'hello') {
      if (started) return conn.send({ t: 'refused', why: 'started' }), setTimeout(() => conn.close(), 500);
      if (members.length >= MAX) return conn.send({ t: 'refused', why: 'full' }), setTimeout(() => conn.close(), 500);
      conns.set(conn.peer, conn);
      const name = String(m.name || '').slice(0, 16) || 'Spieler';
      members.push({ id: conn.peer, name });
      conn.send({ t: 'welcome', code, hostId, songs: m.songs });
      pushMembers();
    } else if (m.t === 'pong') {
      /* nur Lebenszeichen */
    } else if (m.t === 'act') {
      cb.action(m);                 // selbst ausführen …
      toAll(m, conn.peer);          // … und an alle anderen weitergeben
    }
  }
  function pushMembers() { const m = { t: 'members', members }; toAll(m); cb.members(members.slice()); }
  function hostTick() {
    toAll({ t: 'ping' });
    const now = Date.now();
    conns.forEach((c, id) => { if (now - (lastSeen.get(id) || now) > DEAD) drop(id); });
  }
  function drop(id) {
    const c = conns.get(id); if (!c) return;
    conns.delete(id); try { c.close(); } catch (e) {}
    if (!started) { members = members.filter((x) => x.id !== id); pushMembers(); return; }
    gone.add(id);
    toAll({ t: 'gone', id });
    cb.gone(id);
  }

  // ---------- Gast ----------
  function join(rawCode, name) {
    reset();
    const c = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return new Promise((resolve, reject) => {
      if (c.length !== 4) return reject(Object.assign(new Error('Code'), { type: 'badcode' }));
      const Peer = lib();
      const p = peer = new Peer({ debug: 0 });
      let done = false;
      const fail = (type) => { if (done) return; done = true; reset(); reject(Object.assign(new Error(type), { type })); };
      const timer = setTimeout(() => fail('timeout'), 15000);
      p.on('error', (err) => {
        if (!done) return fail(err.type === 'peer-unavailable' ? 'notfound' : err.type || 'network');
        console.warn(err);
      });
      p.on('open', (id) => {
        myId = id;
        const conn = hostConn = p.connect(PREFIX + c, { reliable: true });
        conn.on('open', () => conn.send({ t: 'hello', name, songs: (window.RUSHIT_SONGS || []).length }));
        conn.on('data', (m) => {
          if (!m || typeof m !== 'object') return;
          lastSeen.set('host', Date.now());
          if (m.t === 'welcome') {
            clearTimeout(timer); done = true;
            role = 'client'; code = c; hostId = m.hostId;
            pingTimer = setInterval(() => { if (Date.now() - (lastSeen.get('host') || 0) > DEAD) closed('lost'); }, PING);
            resolve(c);
          } else if (m.t === 'refused') { clearTimeout(timer); fail(m.why); }
          else if (m.t === 'ping') conn.send({ t: 'pong' });
          else if (m.t === 'members') { members = m.members; cb.members(members.slice()); }
          else if (m.t === 'start') { started = true; cb.start(m); }
          else if (m.t === 'act') cb.action(m);
          else if (m.t === 'gone') { gone.add(m.id); cb.gone(m.id); }
          else if (m.t === 'bye') closed('hostLeft');
        });
        conn.on('close', () => { if (done && role) closed('lost'); else fail('notfound'); });
        conn.on('error', () => { if (done && role) closed('lost'); });
      });
    });
  }
  function closed(why) {
    if (!role) return;
    reset();
    cb.closed(why);
  }

  return {
    create, join,
    // Lobby/Spiel verlassen (Host beendet damit die Lobby für alle)
    leave() {
      if (role === 'host') toAll({ t: 'bye' });
      setTimeout(reset, 800); // Abschiedsnachricht erst noch rausschicken
      role = null;
    },
    on(name, fn) { cb[name] = fn; },
    // Host: Spiel starten (Daten an alle)
    start(data) { if (role !== 'host') return; started = true; toAll({ t: 'start', ...data }); },
    // Spielzug senden (Host: an alle, Gast: an den Host, der ihn weiterleitet)
    act(a, data = {}) {
      const m = { t: 'act', a, from: myId, ...data };
      if (role === 'host') toAll(m); else if (hostConn && hostConn.open) hostConn.send(m);
    },
    get active() { return !!role; },
    get role() { return role; },
    get code() { return code; },
    get myId() { return myId; },
    get hostId() { return hostId; },
    members: () => members.slice(),
    isGone: (id) => gone.has(id),
  };
})();

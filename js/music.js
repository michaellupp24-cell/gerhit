// Musikquellen für GERMAN HIT. Jede Quelle hat dieselbe Schnittstelle:
//   start(song) -> Promise, pause(), resume(), replay(), stop(),
//   isPaused(), time() -> {cur, dur}, analyser (oder null), onEnded (Callback)
// Aktuell: Apple-Hörproben. Später für den App Store: eine "MusicKitSource" mit derselben Schnittstelle ergänzen
// und in Music.sourceFor() auswählen. Der Rest der App bleibt gleich.
(function () {
  const CLIP = 30; // Sekunden pro Lied
  const COUNTRY = 'DE';

  // ---------- Apple-Hörprobe (iTunes Search API, previewUrl) ----------
  // Gestreamt direkt von Apple, nichts wird heruntergeladen oder gespeichert.
  function lookupPreview(trackId) {
    // JSONP, damit es ohne Server/Schlüssel im Browser funktioniert.
    return new Promise((resolve, reject) => {
      const cb = '__rushitLookup' + Date.now();
      const s = document.createElement('script');
      const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, 8000);
      function cleanup() { clearTimeout(timer); delete window[cb]; s.remove(); }
      window[cb] = (data) => {
        cleanup();
        const r = data && data.results && data.results[0];
        r && r.previewUrl ? resolve(r) : reject(new Error('kein previewUrl'));
      };
      s.src = `https://itunes.apple.com/lookup?id=${encodeURIComponent(trackId)}&country=${COUNTRY}&callback=${cb}`;
      s.onerror = () => { cleanup(); reject(new Error('lookup fehlgeschlagen')); };
      document.head.appendChild(s);
    });
  }

  class AppleSource {
    constructor(audio) {
      this.audio = audio;
      this.audio.crossOrigin = 'anonymous'; // Apple erlaubt CORS -> echte Takterkennung
      this.ctx = null; this.analyser = null; this.onEnded = null; this.onError = null;
      this.run = 0; this.live = false;
      this.audio.addEventListener('error', () => this.live && this.onError && this.onError(new Error('Audio-Fehler beim Abspielen')));
      this.audio.addEventListener('ended', () => this.onEnded && this.onEnded());
    }
    ensureGraph() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        const src = this.ctx.createMediaElementSource(this.audio);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.smoothingTimeConstant = 0.6;
        src.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
      } catch (e) { console.warn('Web Audio nicht verfügbar', e); this.analyser = null; }
    }
    async start(song) {
      this.ensureGraph(); // muss im Tipp-Ereignis passieren (Autoplay-Regeln)
      this.song = song; this.live = false;
      const run = ++this.run;
      try { await this.playUrl(song.preview); }
      catch (e) {
        // Gespeicherter Link kaputt? Einmal neu bei Apple nachschlagen.
        const r = await lookupPreview(song.appleId);
        if (run !== this.run) return; // inzwischen ist eine andere Karte dran
        song.preview = r.previewUrl;
        await this.playUrl(song.preview);
      }
      if (run === this.run) this.live = true;
    }
    playUrl(url) {
      const a = this.audio;
      return new Promise((resolve, reject) => {
        const ok = () => { off(); resolve(); };
        const bad = () => { off(); reject(new Error('Audio-Fehler')); };
        const off = () => { a.removeEventListener('playing', ok); a.removeEventListener('error', bad); };
        a.addEventListener('playing', ok, { once: true });
        a.addEventListener('error', bad, { once: true });
        a.src = url;
        a.currentTime = 0;
        const p = a.play();
        if (p && p.catch) p.catch(bad);
      });
    }
    pause() { this.audio.pause(); }
    resume() { this.ensureGraph(); return this.audio.play(); }
    replay() { this.ensureGraph(); this.audio.currentTime = 0; return this.audio.play(); }
    stop() { this.run++; this.live = false; this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); }
    alive() { return this.audio.currentTime > 0 || this.audio.readyState >= 3; }
    isPaused() { return this.audio.paused; }
    time() { return { cur: this.audio.currentTime || 0, dur: Math.min(CLIP, this.audio.duration || CLIP) }; }
  }

  // ---------- Apple Music (MusicKit JS): ganze Lieder für Abonnenten ----------
  // Braucht einen Entwickler-Token in js/config.js und eine https-Adresse.
  // Ganze Lieder sind kopiergeschützt: keine Web-Audio-Analyse möglich -> Effekte
  // laufen dann im vorgetäuschten 120-BPM-Takt.
  const CFG = window.RUSHIT_CONFIG || {};
  const MK_SRC = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
  let mkPromise = null, mk = null;
  function loadMusicKit() {
    if (mkPromise) return mkPromise;
    mkPromise = new Promise((resolve, reject) => {
      if (window.MusicKit) return resolve();
      const timer = setTimeout(() => reject(new Error('MusicKit lädt nicht')), 15000);
      document.addEventListener('musickitloaded', () => { clearTimeout(timer); resolve(); }, { once: true });
      const s = document.createElement('script');
      s.src = MK_SRC; s.async = true;
      s.onerror = () => { clearTimeout(timer); reject(new Error('MusicKit konnte nicht geladen werden')); };
      document.head.appendChild(s);
    }).then(async () => {
      await window.MusicKit.configure({
        developerToken: CFG.musicKitDeveloperToken,
        app: { name: CFG.appName || 'GERMAN HIT', build: CFG.appBuild || '1.0.0' }
      });
      mk = window.MusicKit.getInstance();
      return mk;
    });
    mkPromise.catch(() => { mkPromise = null; });
    return mkPromise;
  }

  class MusicKitSource {
    constructor() { this.analyser = null; this.onEnded = null; this.bound = false; }
    bind() {
      if (this.bound) return; this.bound = true;
      mk.addEventListener('playbackStateDidChange', (e) => {
        const PS = window.MusicKit.PlaybackStates;
        if (e.state === PS.completed || e.state === PS.ended) this.onEnded && this.onEnded();
      });
      mk.addEventListener('nowPlayingItemDidChange', () => window.Music.onNowPlaying && window.Music.onNowPlaying());
    }
    async start(song) {
      await loadMusicKit(); this.bind();
      await mk.setQueue({ song: String(song.appleId), startPlaying: true });
      if (mk.playbackState !== window.MusicKit.PlaybackStates.playing) await mk.play();
    }
    pause() { mk && mk.pause(); }
    resume() { return mk && mk.play(); }
    async replay() { if (!mk) return; await mk.seekToTime(0); return mk.play(); }
    stop() { try { mk && mk.stop(); } catch (e) {} }
    alive() { return !!(mk && mk.currentPlaybackDuration > 0); }
    isPaused() { return !mk || mk.playbackState !== window.MusicKit.PlaybackStates.playing; }
    time() { return { cur: (mk && mk.currentPlaybackTime) || 0, dur: (mk && mk.currentPlaybackDuration) || 0, full: true }; }
  }

  // ---------- YouTube (IFrame Player API) ----------
  // Der Player ist während des Liedes SICHTBAR (YouTube-Regeln: nicht verstecken,
  // nicht überdecken, mind. 200x200 px). Deshalb sieht man dort Titel und Interpret –
  // ein anderer Spieler hält das Handy. Keine Takt-Analyse möglich -> 120-BPM-Ersatztakt.
  let ytPromise = null;
  function loadYouTube() {
    if (ytPromise) return ytPromise;
    ytPromise = new Promise((resolve, reject) => {
      if (window.YT && window.YT.Player) return resolve();
      const timer = setTimeout(() => reject(new Error('YouTube lädt nicht')), 15000);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); prev && prev(); resolve(); };
      const sc = document.createElement('script');
      sc.src = 'https://www.youtube.com/iframe_api'; sc.async = true;
      sc.onerror = () => { clearTimeout(timer); reject(new Error('YouTube konnte nicht geladen werden')); };
      document.head.appendChild(sc);
    });
    ytPromise.catch(() => { ytPromise = null; });
    return ytPromise;
  }

  class YouTubeSource {
    constructor() { this.analyser = null; this.onEnded = null; this.player = null; this.ready = null; this.startAt = 0; this.pending = null; this.onError = null; this.run = 0; this.locked = false; }
    // Zeit um: anhalten und gesperrt halten, auch wenn das Video erst danach fertig lädt
    lock() { this.locked = true; this.pause(); }
    // Player vorab anlegen, damit später der Tipp auf den Stapel direkt abspielen darf
    prepare(elId) {
      if (this.ready) return this.ready;
      this.ready = loadYouTube().then(() => new Promise((resolve) => {
        this.player = new window.YT.Player(elId, {
          width: '100%', height: '100%',
          playerVars: { playsinline: 1, rel: 0, controls: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => resolve(this.player),
            onStateChange: (e) => {
              const S = window.YT.PlayerState;
              if (e.data === S.PLAYING && this.locked) this.player.pauseVideo();
              if (e.data === S.PLAYING && this.pending) { this.pending.resolve(); this.pending = null; }
              if (e.data === S.ENDED) this.onEnded && this.onEnded();
            },
            onError: (e) => {
              const err = new Error('YouTube-Fehler ' + e.data); // 101/150 = Einbetten verboten, 100 = Video weg, 153 = Seite nicht erkannt
              err.code = e.data;
              if (this.pending) { this.pending.reject(err); this.pending = null; }
              else this.onError && this.onError(err); // Fehler kam erst nach dem Start
            }
          }
        });
      }));
      this.ready.catch(() => { this.ready = null; });
      return this.ready;
    }
    async start(song) {
      this.locked = false;
      // Als Datei geöffnet (file://) bekommt YouTube keine Absender-Adresse -> "Fehler bei der Konfiguration des Videoplayers"
      if (location.protocol === 'file:') throw Object.assign(new Error('YouTube braucht eine Web-Adresse'), { code: 153 });
      const run = ++this.run;
      await this.prepare('ytPlayer');
      if (run !== this.run) return;
      // "Anfang überspringen": dort starten, wo die Apple-Hörprobe beginnt (tools/hoerprobe_start.py).
      // Kein Startpunkt bekannt -> wie bisher ab der Mitte (Länge erst bekannt, wenn das Video läuft).
      const skip = window.Music.ytMiddle, known = song.ytStart != null && song.ytStart !== '';
      this.startAt = skip && known ? Number(song.ytStart) || 0 : 0;
      this.toMiddle = skip && !known;
      return new Promise((resolve, reject) => {
        this.pending = { resolve, reject };
        this.player.loadVideoById({ videoId: song.yt, startSeconds: this.startAt });
        this.watchBlocked(run);
        // Blockiert der Browser Autoplay, kann man im sichtbaren Player selbst auf Play tippen
        setTimeout(() => { if (run === this.run && this.pending) { this.pending = null; resolve(); } }, 5000);
      });
    }
    // Gesperrtes Video erkennen: YouTube zeigt dann nur "Video nicht verfügbar – auf YouTube ansehen",
    // feuert aber oft KEIN onError (v. a. auf Handys / Adressen wie 192.168.x.x) und meldet sogar eine Länge.
    // Verräterisch ist getVideoData().errorCode (z. B. "auth") -> wie Fehler 150 behandeln.
    blockedCode() {
      try { const d = this.player && this.player.getVideoData && this.player.getVideoData(); return d && d.errorCode ? d.errorCode : null; }
      catch (e) { return null; }
    }
    watchBlocked(run) {
      clearInterval(this.blockTimer);
      let n = 0;
      this.blockTimer = setInterval(() => {
        const S = window.YT.PlayerState, st = this.player.getPlayerState();
        if (run !== this.run || ++n > 40 || st === S.PLAYING) return clearInterval(this.blockTimer);
        const code = this.blockedCode();
        if (!code) return;
        clearInterval(this.blockTimer);
        const err = Object.assign(new Error('YouTube-Video gesperrt (' + code + ')'), { code: 150 });
        if (this.pending) { const p = this.pending; this.pending = null; p.reject(err); }
        else this.onError && this.onError(err);
      }, 500);
    }
    pause() { this.player && this.player.pauseVideo(); }
    resume() { this.locked = false; this.player && this.player.playVideo(); }
    replay() { if (!this.player) return; this.player.seekTo(this.startAt, true); this.player.playVideo(); }
    stop() { this.run++; clearInterval(this.blockTimer); try { this.player && this.player.stopVideo(); } catch (e) {} this.pending = null; }
    // Video geladen? (auch wenn der Browser noch auf den Tipp auf Play wartet) – gesperrte Videos zählen nicht
    alive() { return !!(this.player && this.player.getDuration && this.player.getDuration() > 0) && !this.blockedCode(); }
    isPaused() { return !this.player || !this.player.getPlayerState || this.player.getPlayerState() !== window.YT.PlayerState.PLAYING; }
    time() {
      const p = this.player;
      if (!p || !p.getCurrentTime) return { cur: 0, dur: 0, full: true };
      // Zur Mitte springen: hier (in jedem Bild geprüft), weil die Videolänge beim ersten "spielt" oft noch 0 ist
      if (this.toMiddle && p.getPlayerState() === window.YT.PlayerState.PLAYING && p.getDuration() > 0) {
        this.toMiddle = false;
        this.startAt = Math.floor(p.getDuration() / 2); // auch "Nochmal" beginnt dann hier
        p.seekTo(this.startAt, true);
      }
      return { cur: Math.max(0, p.getCurrentTime() - this.startAt), dur: Math.max(0, (p.getDuration() || 0) - this.startAt), full: true };
    }
  }

  let apple, full, yt;
  window.Music = {
    CLIP,
    init(audioEl) {
      apple = new AppleSource(audioEl); full = new MusicKitSource(); yt = new YouTubeSource();
      // War man schon einmal verbunden? Dann Verbindung still wiederherstellen.
      if (this.appleMusic.configured() && localStorage.getItem('germanhit.appleMusic') === '1') {
        loadMusicKit().then(() => this.onConnectionChange && this.onConnectionChange()).catch(() => {});
      }
    },
    // Gewählte Musikquelle: 'apple' (Hörprobe bzw. ganzes Lied mit Apple Music) oder 'youtube'
    mode: localStorage.getItem('germanhit.source') === 'youtube' ? 'youtube' : 'apple',
    setMode(m) { this.mode = m === 'youtube' ? 'youtube' : 'apple'; localStorage.setItem('germanhit.source', this.mode); },
    // Welche Quelle spielt dieses Lied?
    sourceFor(song) {
      if (this.mode === 'youtube' && song.yt) return yt;
      if (this.appleMusic.isConnected() && song.appleId) return full;
      return song.preview || song.appleId ? apple : null;
    },
    previewSource() { return apple; },
    // Online-Spiel: Lieder starten dort auch ohne eigenes Tippen (Zug kommt vom Mitspieler).
    // Handys erlauben das nur, wenn der Ton vorher einmal in einem Tipp-Ereignis "freigeschaltet" wurde.
    unlock() {
      try {
        apple.ensureGraph();
        const a = apple.audio;
        if (a.getAttribute('src')) return;
        a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
        const p = a.play();
        const done = () => { if (a.src.startsWith('data:')) { a.pause(); a.removeAttribute('src'); a.load(); } };
        if (p && p.then) p.then(done, done); else done();
      } catch (e) { console.warn(e); }
    },
    prepareYouTube() { return yt.prepare('ytPlayer'); },
    isFull(src) { return src === full || src === yt; },
    isYouTube(src) { return src === yt; },
    // Ganze Lieder (-> einstellbare Bedenkzeit)?
    fullSongs() { return this.mode === 'youtube' || this.appleMusic.isConnected(); },
    // YouTube: Anfang überspringen – ab der Stelle der Apple-Hörprobe (sonst ab der Mitte)
    ytMiddle: localStorage.getItem('germanhit.ytMiddle') === '1',
    setYtMiddle(on) { this.ytMiddle = !!on; localStorage.setItem('germanhit.ytMiddle', on ? '1' : '0'); },
    // Bei YouTube kommen nur Lieder mit Video in den Stapel – außer man bindet die übrigen über Apple ein
    ytWithApple: localStorage.getItem('germanhit.ytApple') === '1',
    setYtWithApple(on) { this.ytWithApple = !!on; localStorage.setItem('germanhit.ytApple', on ? '1' : '0'); },
    playable(song) {
      const apple = !!(song.preview || song.appleId);
      return this.mode === 'youtube' ? !!song.yt || (this.ytWithApple && apple) : apple;
    },
    lookupPreview,
    onConnectionChange: null,
    onNowPlaying: null,
    appleMusic: {
      configured() { return !!CFG.musicKitDeveloperToken; },
      isConnected() { return !!(mk && mk.isAuthorized); },
      async connect() {
        await loadMusicKit();
        await mk.authorize();          // öffnet Apples eigenes Anmeldefenster
        localStorage.setItem('germanhit.appleMusic', mk.isAuthorized ? '1' : '0');
        return mk.isAuthorized;
      },
      async disconnect() {
        if (mk) { try { mk.stop(); } catch (e) {} await mk.unauthorize(); }
        localStorage.setItem('germanhit.appleMusic', '0');
      }
    }
  };
})();

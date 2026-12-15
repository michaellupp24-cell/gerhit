// Musikquellen für GERHIT. Jede Quelle hat dieselbe Schnittstelle:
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
        app: { name: CFG.appName || 'GERHIT', build: CFG.appBuild || '1.0.0' }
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

  let apple, full;
  window.Music = {
    CLIP,
    init(audioEl) {
      apple = new AppleSource(audioEl); full = new MusicKitSource();
      // War man schon einmal verbunden? Dann Verbindung still wiederherstellen.
      if (this.appleMusic.configured() && localStorage.getItem('germanhit.appleMusic') === '1') {
        loadMusicKit().then(() => this.onConnectionChange && this.onConnectionChange()).catch(() => {});
      }
    },
    // Einzige Musikquelle: Apple (Hörprobe bzw. ganzes Lied mit Apple Music)
    mode: 'apple',
    // Welche Quelle spielt dieses Lied?
    sourceFor(song) {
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
    isFull(src) { return src === full; },
    // Ganze Lieder (-> einstellbare Bedenkzeit)?
    fullSongs() { return this.appleMusic.isConnected(); },
    playable(song) { return !!(song.preview || song.appleId); },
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

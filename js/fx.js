// Effekte: Neon-Nebel-Hintergrund in Straßenfarben, schwebende Deutschrap-Motive
// (Mikro, Boombox, Kassette, Sprühdose, Platte, Krone), Takterkennung, Lottie-Equalizer und Konfetti.
(function () {
  const COLORS = window.RUSHIT_COLORS, KEYS = window.RUSHIT_COLOR_KEYS;
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lerp = (a, b, t) => a + (b - a) * t;
  // Straßenfarben für den Hintergrund: Laternen-Bernstein, Korallenrot, Neon-Cyan, Nachtblau, Violett
  // (wie Kartenrückseite und Hauptmenü). Nach dem Aufdecken übernimmt die Farbe der Karte.
  const PALETTE = [[255, 177, 43], [255, 64, 88], [63, 215, 237], [30, 70, 200], [140, 60, 255], [255, 120, 40], [0, 160, 200], [200, 30, 80]];

  const state = {
    reduced: false,
    mode: 'idle',          // idle | party | calm
    calmColor: null,       // Farbfamilie nach dem Aufdecken
    level: 0, pulse: 0,    // Gesamtlautstärke (0..1) und Bass-Schlag (springt auf 1, klingt ab)
    bass: 0, mid: 0, high: 0, // Frequenzbänder 0..1
    hat: 0,                // Hi-Hat/Höhen-Impuls (springt auf 1, klingt schnell ab)
    beats: 0,              // Zähler aller erkannten Schläge
    t: 0
  };

  // ================= Takterkennung (Bass / Mitten / Höhen) =================
  // Analysiert die Musik live (Web Audio). Geht das nicht (z. B. kopiergeschützte
  // ganze Lieder), wird ein gleichmäßiger 120-BPM-Takt vorgetäuscht.
  function band(data, from, to) { let s = 0; for (let i = from; i < to; i++) s += data[i]; return s / (to - from); }
  const Beat = {
    analyser: null, data: null, playing: false, fake: false, silentFor: 0,
    avgBass: 0, avgHigh: 0, lastBeat: 0, lastHat: 0,
    peak: { bass: 1, mid: 1, high: 1, all: 1 },
    use(analyser) { this.analyser = analyser; this.data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null; this.silentFor = 0; this.fake = !analyser; },
    update(dt, now) {
      if (!this.playing) {
        state.level = lerp(state.level, 0, 0.05); state.bass = lerp(state.bass, 0, 0.05);
        state.mid = lerp(state.mid, 0, 0.05); state.high = lerp(state.high, 0, 0.05);
        state.pulse *= 0.9; state.hat *= 0.8; return;
      }
      let bass, mid, high, all, beat = false, hat = false;
      if (this.analyser && !this.fake) {
        const d = this.data;
        this.analyser.getByteFrequencyData(d);
        // fftSize 512 bei 44,1 kHz: 1 Bin ≈ 86 Hz
        const rb = band(d, 1, 4), rm = band(d, 4, 30), rh = band(d, 30, 100), ra = band(d, 0, 128);
        if (ra < 1) { this.silentFor += dt; if (this.silentFor > 1.5) this.fake = true; } else this.silentFor = 0;
        const P = this.peak;
        P.bass = Math.max(P.bass * 0.996, rb, 1); P.mid = Math.max(P.mid * 0.996, rm, 1);
        P.high = Math.max(P.high * 0.996, rh, 1); P.all = Math.max(P.all * 0.996, ra, 1);
        bass = rb / P.bass; mid = rm / P.mid; high = rh / P.high; all = ra / P.all;
        this.avgBass = lerp(this.avgBass, rb, 0.05); this.avgHigh = lerp(this.avgHigh, rh, 0.08);
        if (rb > this.avgBass * 1.15 && rb > 80 && now - this.lastBeat > 250) { beat = true; this.lastBeat = now; }
        if (rh > this.avgHigh * 1.25 && rh > 20 && now - this.lastHat > 110) { hat = true; this.lastHat = now; }
      }
      if (this.fake || !this.analyser) { // Ersatz: 120 BPM, Hi-Hat auf den Achteln
        const ph = (now % 500) / 500;
        bass = Math.max(0, 1 - ph * 2.5); mid = 0.5 + 0.3 * Math.sin(now / 900); high = 0.4 + 0.4 * Math.max(0, Math.cos(ph * Math.PI * 4));
        all = 0.55 + 0.35 * Math.cos(ph * Math.PI * 2);
        if (now - this.lastBeat >= 500) { beat = true; this.lastBeat = now - (now % 500); }
        if (now - this.lastHat >= 250) { hat = true; this.lastHat = now - (now % 250); }
      }
      state.level = lerp(state.level, all, 0.25);
      state.bass = lerp(state.bass, bass, 0.35);
      state.mid = lerp(state.mid, mid, 0.2);
      state.high = lerp(state.high, high, 0.3);
      if (beat) { state.pulse = 1; state.beats++; } else state.pulse *= 0.88;
      state.hat = hat ? 1 : state.hat * 0.75;
    }
  };

  // ================= Polarlicht / Lavalampe =================
  const aur = document.getElementById('aurora');
  const actx = aur.getContext('2d');
  const blobs = Array.from({ length: 11 }, (_, i) => ({
    ci: (i * 3) % PALETTE.length, col: PALETTE[(i * 3) % PALETTE.length].slice(),
    ax: 0.2 + Math.random() * 0.35, ay: 0.15 + Math.random() * 0.35,
    fx: 0.05 + Math.random() * 0.08, fy: 0.04 + Math.random() * 0.07, ph: Math.random() * 6.28,
    r: 0.28 + Math.random() * 0.2, change: Math.random() * 4
  }));
  function sizeAurora() { aur.width = Math.ceil(innerWidth / 6); aur.height = Math.ceil(innerHeight / 6); }
  function drawAurora(dt) {
    const w = aur.width, h = aur.height, m = Math.max(w, h);
    const speed = state.reduced ? 0.25 : state.mode === 'party' ? 1 + state.level * 0.8 : state.mode === 'calm' ? 0.35 : 0.5;
    actx.globalCompositeOperation = 'source-over';
    actx.fillStyle = '#000'; actx.fillRect(0, 0, w, h);
    actx.globalCompositeOperation = 'screen';
    const calm = state.mode === 'calm' && state.calmColor;
    const calmCols = calm ? [hex2rgb(COLORS[state.calmColor].glow), hex2rgb(COLORS[state.calmColor].dark), hex2rgb(COLORS[state.calmColor].light)] : null;
    const base = state.mode === 'party' ? 0.5 : state.mode === 'calm' ? 0.42 : 0.34;
    const alpha = Math.min(0.85, base + (state.mode === 'party' ? state.level * 0.2 + state.pulse * 0.15 : 0));
    blobs.forEach((b, i) => {
      b.ph += dt * speed;
      b.change -= dt * speed;
      if (b.change <= 0) { b.ci = (b.ci + 1 + Math.floor(Math.random() * 5)) % PALETTE.length; b.change = 3 + Math.random() * 4; }
      const target = calm ? calmCols[i % 3] : PALETTE[b.ci];
      for (let k = 0; k < 3; k++) b.col[k] = lerp(b.col[k], target[k], 0.02);
      const x = w * (0.5 + b.ax * Math.sin(b.ph * b.fx * 6 + i));
      const y = h * (0.5 + b.ay * Math.cos(b.ph * b.fy * 6 + i * 1.7));
      const r = m * b.r * (1 + (state.mode === 'party' ? state.pulse * 0.12 : 0));
      if (!Number.isFinite(x + y + r)) { b.ph = i; return; }
      const g = actx.createRadialGradient(x, y, 0, x, y, r);
      const [cr, cg, cb] = b.col.map(Math.round);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha})`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      actx.fillStyle = g; actx.fillRect(0, 0, w, h);
    });
  }

  // ================= Schwebende Motive =================
  const pc = document.getElementById('particles');
  const pctx = pc.getContext('2d');
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const MOTIF_KEYS = ['mic', 'boombox', 'cassette', 'spray', 'vinyl', 'crown', 'mic', 'spray'];
  const INK = ['#ffb12b', '#ff4058', '#3fd7ed', '#f4f4f6'];
  function rrect(x, y, w, h, r) { pctx.beginPath(); pctx.moveTo(x + r, y); pctx.arcTo(x + w, y, x + w, y + h, r); pctx.arcTo(x + w, y + h, x, y + h, r); pctx.arcTo(x, y + h, x, y, r); pctx.arcTo(x, y, x + w, y, r); pctx.closePath(); }
  function drawMusicMotif(key, color) {
    pctx.strokeStyle = color; pctx.fillStyle = color; pctx.lineWidth = 1.8; pctx.lineCap = 'round'; pctx.lineJoin = 'round';
    if (key === 'mic') {            // Rap-Mikro mit Kabel
      rrect(-6, -20, 12, 16, 6); pctx.fill();
      pctx.beginPath(); pctx.moveTo(-9, -9); pctx.quadraticCurveTo(-9, 2, 0, 2); pctx.quadraticCurveTo(9, 2, 9, -9); pctx.stroke();
      pctx.beginPath(); pctx.moveTo(0, 2); pctx.lineTo(0, 10); pctx.quadraticCurveTo(0, 18, 8, 18); pctx.stroke();
    } else if (key === 'boombox') { // Ghettoblaster mit zwei Boxen
      rrect(-20, -10, 40, 22, 3); pctx.stroke();
      pctx.beginPath(); pctx.moveTo(-12, -10); pctx.lineTo(-9, -17); pctx.lineTo(9, -17); pctx.lineTo(12, -10); pctx.stroke();
      for (const x of [-11, 11]) { pctx.beginPath(); pctx.arc(x, 2, 6, 0, Math.PI * 2); pctx.stroke(); pctx.beginPath(); pctx.arc(x, 2, 2, 0, Math.PI * 2); pctx.fill(); }
      pctx.fillRect(-3, -6, 6, 3);
    } else if (key === 'cassette') {
      rrect(-18, -11, 36, 22, 2.5); pctx.stroke();
      pctx.beginPath(); pctx.arc(-7, -2, 3, 0, Math.PI * 2); pctx.arc(7, -2, 3, 0, Math.PI * 2); pctx.fill();
      pctx.beginPath(); pctx.moveTo(-11, 11); pctx.lineTo(-8, 5); pctx.lineTo(8, 5); pctx.lineTo(11, 11); pctx.stroke();
    } else if (key === 'spray') {   // Sprühdose mit Farbnebel
      rrect(-6, -10, 12, 26, 3); pctx.fill();
      pctx.fillRect(-3, -15, 6, 5);
      for (const [x, y, r] of [[9, -15, 1.6], [13, -18, 1.2], [13, -12, 1.1], [17, -15, 1], [16, -20, .8]]) { pctx.beginPath(); pctx.arc(x, y, r, 0, Math.PI * 2); pctx.fill(); }
    } else if (key === 'vinyl') {
      for (const r of [17, 12, 8]) { pctx.beginPath(); pctx.arc(0, 0, r, 0, Math.PI * 2); pctx.stroke(); }
      pctx.beginPath(); pctx.arc(0, 0, 3, 0, Math.PI * 2); pctx.fill();
    } else {                        // Krone
      pctx.beginPath(); pctx.moveTo(-14, 8); pctx.lineTo(-16, -8); pctx.lineTo(-7, -1); pctx.lineTo(0, -12); pctx.lineTo(7, -1); pctx.lineTo(16, -8); pctx.lineTo(14, 8); pctx.closePath(); pctx.stroke();
      pctx.beginPath(); pctx.arc(0, -15, 1.8, 0, Math.PI * 2); pctx.fill();
    }
  }
  let parts = [];
  function sizeParticles() { pc.width = innerWidth * DPR; pc.height = innerHeight * DPR; }
  function spawn(anywhere) {
    const key = MOTIF_KEYS[Math.floor(Math.random() * MOTIF_KEYS.length)];
    const isDot = Math.random() < 0.25;
    return {
      key, isDot, color: INK[Math.floor(Math.random() * INK.length)],
      x: Math.random() * innerWidth,
      y: anywhere ? Math.random() * innerHeight : innerHeight + 40,
      vx: (Math.random() - 0.5) * 18, vy: -(18 + Math.random() * 34),
      rot: Math.random() * 6.28, vr: 0.6 + Math.random() * 1.2,
      s: isDot ? 2 + Math.random() * 3 : 0.55 + Math.random() * 0.6,
      tw: Math.random() * 6.28, life: 0
    };
  }
  function targetCount() {
    if (state.reduced) return 0;
    return state.mode === 'party' ? 26 : state.mode === 'calm' ? 14 : 10;
  }
  function drawParticles(dt) {
    const want = targetCount();
    if (!want) {
      parts = [];
      pctx.setTransform(1, 0, 0, 1, 0, 0);
      pctx.clearRect(0, 0, pc.width, pc.height);
      return;
    }
    while (parts.length < want) parts.push(spawn(parts.length < want / 2 && state.t < 1));
    pctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    pctx.clearRect(0, 0, innerWidth, innerHeight);
    const boost = state.mode === 'party' ? 1 + state.level * 1.2 + state.pulse * 0.6 : 0.8;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx * dt * boost; p.y += p.vy * dt * boost; p.rot += p.vr * dt; p.tw += dt * 3; p.life += dt;
      const fadeIn = Math.min(1, p.life / 1.2);
      const twinkle = 0.55 + 0.45 * Math.sin(p.tw);
      if (p.y < -60 || p.x < -60 || p.x > innerWidth + 60) {
        if (parts.length > want) { parts.splice(i, 1); continue; }
        parts[i] = spawn(false); continue;
      }
      pctx.globalAlpha = fadeIn * (p.isDot ? twinkle : 0.55 + 0.35 * twinkle);
      if (p.isDot) {
        const r = p.s * (1 + state.pulse * 0.5);
        pctx.fillStyle = p.color;
        pctx.beginPath(); pctx.arc(p.x, p.y, r, 0, 6.283); pctx.fill();
        pctx.globalAlpha *= 0.35; pctx.beginPath(); pctx.arc(p.x, p.y, r * 2.6, 0, 6.283); pctx.fill();
      } else {
        const sc = p.s * (1 + state.pulse * 0.12);
        pctx.save(); pctx.translate(p.x, p.y); pctx.rotate(Math.sin(p.rot) * 0.45); // nur wippen, damit Mikro & Co. nicht kopfüber fliegen pctx.scale(sc, sc);
        drawMusicMotif(p.key, p.color);
        pctx.restore();
      }
    }
    pctx.globalAlpha = 1;
  }

  // ================= Puls auf Elementen (nur transform/opacity) =================
  const glow = document.getElementById('beatGlow');
  const pulseTargets = [];
  function applyPulse() {
    const party = state.mode === 'party';
    const k = party && !state.reduced ? state.level * 0.5 + state.pulse * 0.5 : 0;
    glow.style.opacity = party ? (0.25 + k * 0.6).toFixed(3) : '0';
    glow.style.transform = `scale(${(1 + k * 0.15).toFixed(3)})`;
    pulseTargets.forEach(({ el, amount }) => { el.style.transform = `scale(${(1 + k * amount).toFixed(3)})`; });
  }

  // ================= Lottie-Equalizer =================
  let eqAnim = null;
  function buildEqualizer(container) {
    const N = 10, W = 300, H = 110, bw = 20, gap = (W - N * bw) / (N + 1), FR = 60, OP = 60;
    const layers = KEYS.slice(0, N).map((key, i) => {
      const [r, g, b] = hex2rgb(COLORS[key].glow).map((v) => v / 255);
      const steps = 6, kf = [];
      for (let s = 0; s <= steps; s++) {
        const hgt = s === 0 || s === steps ? 25 : 20 + Math.random() * 80;
        const f = { t: Math.round((OP / steps) * s), s: [100, hgt, 100] };
        if (s < steps) { f.i = { x: [0.4, 0.4, 0.4], y: [1, 1, 1] }; f.o = { x: [0.6, 0.6, 0.6], y: [0, 0, 0] }; }
        kf.push(f);
      }
      return {
        ddd: 0, ind: i + 1, ty: 4, nm: 'bar' + i, sr: 1, ao: 0, ip: 0, op: OP, st: 0, bm: 0,
        ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [gap + bw / 2 + i * (bw + gap), H, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 1, k: kf } },
        shapes: [{ ty: 'gr', nm: 'g', it: [
          { ty: 'rc', d: 1, nm: 'r', s: { a: 0, k: [bw, H - 6] }, p: { a: 0, k: [0, -(H - 6) / 2] }, r: { a: 0, k: 8 } },
          { ty: 'fl', nm: 'f', c: { a: 0, k: [r, g, b, 1] }, o: { a: 0, k: 100 }, r: 1 },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } }
        ] }]
      };
    });
    const data = { v: '5.7.4', fr: FR, ip: 0, op: OP, w: W, h: H, nm: 'GERMAN HIT Equalizer', ddd: 0, assets: [], layers };
    if (!window.lottie) return;
    eqAnim = window.lottie.loadAnimation({ container, renderer: 'svg', loop: true, autoplay: false, animationData: data });
  }

  // ================= Konfetti =================
  // Eigene Leinwand statt der Standard-Kanone von canvas-confetti: Die Standard-Kanone zeichnet in einem
  // Worker auf einer Leinwand ohne Pixeldichte. Auf Handys war das Konfetti dadurch unscharf/verzerrt und
  // sprang oder streckte sich, wenn die Adressleiste ein- und ausfährt. Hier: kein Worker, scharf in
  // Handy-Pixeldichte, Größe selbst nachgeführt, und alle Maße (Größe, Tempo, Schwerkraft) mitskaliert.
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches; // Handy/Tablet
  let fire = null, fCanvas = null, fDpr = 1, emojiShapes = null, emojiDpr = 0;
  function sizeConfetti() {
    if (!fCanvas) return;
    fDpr = Math.min(2, window.devicePixelRatio || 1); // mehr als 2x kostet nur Akku
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = window.innerHeight;
    const W = Math.round(w * fDpr), H = Math.round(h * fDpr);
    if (fCanvas.width !== W || fCanvas.height !== H) { fCanvas.width = W; fCanvas.height = H; }
  }
  function getFire() {
    if (fire || !window.confetti || !window.confetti.create) return fire;
    fCanvas = document.createElement('canvas');
    fCanvas.setAttribute('aria-hidden', 'true');
    // Nur sichtbar, solange Konfetti fliegt: Eine dauerhafte Ebene über dem YouTube-Video macht es auf iPhones schwarz
    fCanvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:50;display:none;';
    document.body.appendChild(fCanvas);
    sizeConfetti();
    let t = 0;
    const later = () => { clearTimeout(t); t = setTimeout(sizeConfetti, 120); }; // Adressleiste/Drehen
    window.addEventListener('resize', later);
    window.addEventListener('orientationchange', later);
    fire = window.confetti.create(fCanvas, { resize: false, useWorker: false, disableForReducedMotion: false });
    return fire;
  }
  // Optionen von "CSS-Pixeln" auf Leinwand-Pixel umrechnen
  let flying = 0;
  function shoot(o) {
    const k = fDpr;
    flying++;
    fCanvas.style.display = 'block';
    const done = () => { if (--flying <= 0) { flying = 0; fCanvas.style.display = 'none'; } };
    const p = fire({ gravity: 1, drift: 0, scalar: 1, startVelocity: 45, ...o,
      scalar: (o.scalar || 1) * k, startVelocity: (o.startVelocity || 45) * k,
      gravity: (o.gravity == null ? 1 : o.gravity) * k, drift: (o.drift || 0) * k });
    if (p && p.then) p.then(done, done); else setTimeout(done, 6000);
    return p;
  }
  function confettiBurst(colorKey) {
    if (!getFire()) return;
    sizeConfetti();
    const c = COLORS[colorKey] || COLORS.rot;
    const cols = [c.light, c.dark, c.glow, ...KEYS.map((k) => COLORS[k].glow)];
    const many = (state.reduced ? 0.3 : 1) * (coarse ? 0.6 : 1); // Handys: weniger Teilchen, flüssiger
    const common = { colors: cols };
    shoot({ ...common, particleCount: Math.round(140 * many), spread: 100, startVelocity: 48, origin: { y: 0.45 } });
    if (state.reduced) return;
    setTimeout(() => {
      shoot({ ...common, particleCount: Math.round(60 * many), angle: 60, spread: 70, origin: { x: 0, y: 0.7 } });
      shoot({ ...common, particleCount: Math.round(60 * many), angle: 120, spread: 70, origin: { x: 1, y: 0.7 } });
    }, 180);
    try {
      // Emoji-Bilder passend zur Pixeldichte erzeugen (sonst klein/unscharf); flach fallen lassen,
      // das 3D-Kippen verzerrt Emojis auf Handys stark.
      if (window.confetti.shapeFromText && emojiDpr !== fDpr) {
        emojiShapes = ['🎤', '🔥', '💯', '👑'].map((text) => window.confetti.shapeFromText({ text, scalar: 2.2 * fDpr }));
        emojiDpr = fDpr;
      }
      if (emojiShapes) shoot({ shapes: emojiShapes, scalar: 2.2, particleCount: Math.round(26 * (coarse ? 0.7 : 1)), spread: 120, startVelocity: 38, origin: { y: 0.45 }, flat: true });
    } catch (e) { emojiShapes = null; emojiDpr = fDpr; /* Emoji-Konfetti optional (z. B. ältere iPhones) */ }
  }

  // ================= Hauptschleife =================
  const frameHooks = [];
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop); // zuerst: ein Fehler in einem Effekt darf Uhr und Animationen nicht anhalten
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // Pause: das Bild bleibt stehen. Die Haken laufen weiter, damit die Uhr nicht anhält.
    if (state.frozen) {
      if (eqAnim && !eqAnim.isPaused) eqAnim.pause();
      frameHooks.forEach((f) => f(dt, now));
      return;
    }
    state.t += dt;
    Beat.update(dt, now);
    drawAurora(dt);
    drawParticles(dt);
    applyPulse();
    if (eqAnim) {
      const playing = Beat.playing && state.mode === 'party';
      if (playing) { if (eqAnim.isPaused) eqAnim.play(); eqAnim.setSpeed(state.reduced ? 0.4 : 0.5 + state.level * 1.6); }
      else if (!eqAnim.isPaused) eqAnim.pause();
    }
    frameHooks.forEach((f) => f(dt, now));
  }

  function resize() { sizeAurora(); sizeParticles(); }
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(loop);

  window.Fx = {
    state, Beat,
    freeze(v) { state.frozen = v; },
    setMode(mode, colorKey) { state.mode = mode; if (colorKey) state.calmColor = colorKey; },
    setReduced(v) { state.reduced = v; if (v) parts.length = Math.min(parts.length, 0); },
    addPulse(el, amount) { pulseTargets.push({ el, amount }); },
    onFrame(f) { frameHooks.push(f); },
    buildEqualizer, confettiBurst, PALETTE
  };
})();

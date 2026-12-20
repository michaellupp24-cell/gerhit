// GERHIT – Effekt-Kern. EINE Zeichenschleife für alles:
//   Musikanalyse (Bass/Mitten/Höhen + Spektrum), Neon-Nebel, schwebende Motive in drei Tiefenebenen,
//   Neonfunken/Sprühnebel/Konfetti, Lichtwellen aus den Boxen, Equalizer und Kreis-Visualizer.
// Stärke: Animationsstufe (Dezent/Normal/Party) × automatische Qualität (passt sich der Geräteleistung an).
(function () {
  const COLORS = window.RUSHIT_COLORS, KEYS = window.RUSHIT_COLOR_KEYS;
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate); // gleich schnell bei 60 und 120 Hz
  const TAU = Math.PI * 2;

  // Straßenfarben: Laternen-Bernstein, Korallenrot, Neon-Cyan, Violett, Nachtblau
  const PALETTE = [[255, 177, 43], [255, 64, 88], [63, 215, 237], [140, 60, 255], [30, 70, 200], [255, 120, 40], [0, 150, 200], [200, 40, 110]];
  const NEON = ['#ffb12b', '#ff4058', '#3fd7ed', '#8c3cff'];
  const LAMP = ['#ffb12b', '#ffd98a', '#fff3d6'];

  // ================= Animationsstufen =================
  // amp: Stärke der Musikreaktion, parts: Teilchenmenge, stage: Bühnenlicht, speed: Tempo des Hintergrunds
  const LEVELS = {
    soft: { amp: 0.5, parts: 0.55, stage: 0.45, confetti: 0.5, speed: 0.65 },
    normal: { amp: 1, parts: 1, stage: 0.8, confetti: 1, speed: 1 },
    party: { amp: 1.4, parts: 1.6, stage: 1, confetti: 1.5, speed: 1.3 }
  };

  const state = {
    reduced: false, level_: 'normal', fx: LEVELS.normal, frozen: false,
    screen: 'start',
    mode: 'idle',          // idle | party | calm | win
    calmColor: null,       // Farbfamilie nach dem Aufdecken
    accent: null,          // Farbe des Spielers, der dran ist
    tension: 0,            // 0..1 in den letzten fünf Sekunden
    level: 0, pulse: 0,    // Gesamtlautstärke (0..1) und Bass-Schlag (springt auf 1, klingt ab)
    glow: 0,               // geglätteter Schlag für große Lichtflächen (nie ruckartig heller)
    bass: 0, mid: 0, high: 0,
    hat: 0,                // Höhen-Impuls
    beats: 0,              // Zähler aller erkannten Schläge
    spec: new Float32Array(32), // Spektrum, tief -> hoch, je 0..1
    t: 0, busy: 0
  };
  const amp = () => (state.reduced ? 0 : state.fx.amp);

  // ================= Automatische Qualität =================
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  const Q = { v: cores <= 2 || mem <= 2 ? 0.5 : coarse && (cores <= 4 || mem <= 3) ? 0.8 : 1, acc: 0, n: 0, good: 0, ups: 0 };
  const dpr = () => Math.min(Q.v < 0.45 ? 1 : Q.v < 0.65 ? 1.25 : Q.v < 0.85 ? 1.6 : 2, window.devicePixelRatio || 1);
  function setQuality(v) {
    const before = dpr();
    Q.v = clamp(v, 0.3, 1);
    document.body.classList.toggle('lowq', Q.v <= 0.5);
    if (before !== dpr()) sizeAll();
  }
  function measure(raw) {
    if (raw > 0.2) { Q.acc = Q.n = 0; return; } // Tab war im Hintergrund
    Q.acc += raw; Q.n++;
    if (Q.acc < 1.5) return;
    const avg = Q.acc / Q.n; Q.acc = Q.n = 0;
    if (avg > 1 / 50) { Q.good = 0; if (Q.v > 0.3) setQuality(Q.v - 0.2); }
    else if (avg < 1 / 56) { if (++Q.good >= 6 && Q.ups < 2 && Q.v < 1) { Q.ups++; Q.good = 0; setQuality(Q.v + 0.2); } }
    else Q.good = 0;
  }

  // ================= Musikanalyse =================
  // Echte Frequenzen per Web Audio. Geht das nicht (kopiergeschützte ganze Lieder),
  // läuft ein ruhiger, gleichmäßiger Ersatzrhythmus mit 120 BPM.
  const band = (d, from, to) => { let s = 0; for (let i = from; i < to; i++) s += d[i]; return s / (to - from); };
  const NB = state.spec.length;
  const EDGES = Array.from({ length: NB + 1 }, (_, i) => Math.round(1 + Math.pow(i / NB, 2.1) * 149)); // log-ähnlich bis ~13 kHz
  for (let i = 1; i <= NB; i++) EDGES[i] = Math.max(EDGES[i], EDGES[i - 1] + 1);
  const specPeak = new Float32Array(NB).fill(60);
  const Beat = {
    analyser: null, data: null, playing: false, fake: false, silentFor: 0,
    avgBass: 0, avgHigh: 0, lastBeat: 0, lastHat: 0,
    peak: { bass: 1, mid: 1, high: 1, all: 1 },
    use(analyser) { this.analyser = analyser; this.data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null; this.silentFor = 0; this.fake = !analyser; },
    update(dt, now) {
      state.glow = lerp(state.glow, state.pulse, ease(dt, state.pulse > state.glow ? 9 : 5));
      if (!this.playing) {
        const k = ease(dt, 4);
        state.level = lerp(state.level, 0, k); state.bass = lerp(state.bass, 0, k);
        state.mid = lerp(state.mid, 0, k); state.high = lerp(state.high, 0, k);
        for (let i = 0; i < NB; i++) state.spec[i] = lerp(state.spec[i], 0, k);
        state.pulse *= Math.exp(-dt * 6); state.hat *= Math.exp(-dt * 12); return;
      }
      let bass, mid, high, all, beat = false, hat = false;
      const spec = state.spec, up = ease(dt, 28), down = ease(dt, 9);
      const setSpec = (i, v) => { spec[i] = lerp(spec[i], v, v > spec[i] ? up : down); };
      if (this.analyser && !this.fake) {
        const d = this.data;
        this.analyser.getByteFrequencyData(d);
        // fftSize 512 bei 44,1 kHz: 1 Bin ≈ 86 Hz
        const rb = band(d, 1, 4), rm = band(d, 4, 30), rh = band(d, 30, 100), ra = band(d, 0, 128);
        if (ra < 1) { this.silentFor += dt; if (this.silentFor > 1.5) this.fake = true; } else this.silentFor = 0;
        const P = this.peak, f = Math.exp(-dt * 0.24);
        P.bass = Math.max(P.bass * f, rb, 1); P.mid = Math.max(P.mid * f, rm, 1);
        P.high = Math.max(P.high * f, rh, 1); P.all = Math.max(P.all * f, ra, 1);
        bass = rb / P.bass; mid = rm / P.mid; high = rh / P.high; all = ra / P.all;
        this.avgBass = lerp(this.avgBass, rb, ease(dt, 3)); this.avgHigh = lerp(this.avgHigh, rh, ease(dt, 5));
        if (rb > this.avgBass * 1.15 && rb > 80 && now - this.lastBeat > 250) { beat = true; this.lastBeat = now; }
        if (rh > this.avgHigh * 1.25 && rh > 20 && now - this.lastHat > 110) { hat = true; this.lastHat = now; }
        for (let i = 0; i < NB; i++) {
          const v = band(d, EDGES[i], EDGES[i + 1]);
          specPeak[i] = Math.max(specPeak[i] * f, v, 40);
          setSpec(i, Math.pow(v / specPeak[i], 1.8)); // Kontrast: leise Bänder bleiben unten
        }
      }
      if (this.fake || !this.analyser) {
        const ph = (now % 500) / 500, bar = Math.floor(now / 500) % 4; // Vierertakt: Schlag 1 und 3 betont
        const kick = Math.max(0, 1 - ph * 2.5) * (bar % 2 ? 0.75 : 1);
        bass = kick; mid = 0.5 + 0.25 * Math.sin(now / 900); high = 0.35 + 0.3 * Math.max(0, Math.cos(ph * Math.PI * 4));
        all = 0.5 + 0.25 * Math.cos(ph * TAU);
        if (now - this.lastBeat >= 500) { beat = true; this.lastBeat = now - (now % 500); }
        if (now - this.lastHat >= 250) { hat = true; this.lastHat = now - (now % 250); }
        for (let i = 0; i < NB; i++) {
          const x = i / NB;
          setSpec(i, clamp(kick * Math.max(0, 1 - x * 3) + (0.3 + 0.25 * Math.sin(now / 340 + i * 0.9) + 0.2 * Math.sin(now / 190 - i * 1.7)) * (1 - x * 0.5) + high * x * 0.3, 0.04, 1));
        }
      }
      state.level = lerp(state.level, all, ease(dt, 17));
      state.bass = lerp(state.bass, bass, ease(dt, 26));
      state.mid = lerp(state.mid, mid, ease(dt, 13));
      state.high = lerp(state.high, high, ease(dt, 21));
      if (beat) { state.pulse = 1; state.beats++; onBeat(now); } else state.pulse *= Math.exp(-dt * 7.5);
      if (hat) { state.hat = 1; onHat(); } else state.hat *= Math.exp(-dt * 15);
    }
  };

  // Mittelpunkt der Lichteffekte (die Karte); wird vom Spiel gesetzt
  const focus = { x: 0.5, y: 0.42, r: 90 };
  let lastWave = 0, side = 0;
  function onBeat(now) { // starker Bass: weiche Lichtwelle aus den Boxen in den unteren Ecken, abwechselnd links und rechts
    if (state.mode !== 'party' || !amp() || state.bass < 0.6 || now - lastWave < 620) return;
    lastWave = now; side ^= 1;
    wave(side ? innerWidth * 1.02 : -innerWidth * 0.02, innerHeight * 0.98, side ? PALETTE[2] : PALETTE[state.beats % 4 < 2 ? 0 : 1], 0.3 * Math.min(1.2, amp()), 0.85);
  }
  function onHat() { // Höhen: kleine Neonfunken rund um die Karte
    if (state.mode !== 'party' || !amp() || back.length > 60) return;
    const n = Math.round(rnd(0.4, 2) * amp() * Q.v);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = focus.r * rnd(1.1, 1.9);
      add(back, { x: focus.x * innerWidth + Math.cos(a) * r, y: focus.y * innerHeight + Math.sin(a) * r * 1.2, vx: 0, vy: -rnd(8, 30), life: rnd(0.35, 0.8), size: rnd(3, 7), kind: 'glint', col: pick(NEON) });
    }
  }

  // ================= Vorgezeichnete Bilder (Sprites) =================
  const cache = new Map();
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function cached(key, make) { let s = cache.get(key); if (!s) { s = make(); cache.set(key, s); } return s; }

  // Deutschrap-Motive, gezeichnet um (0,0), etwa 44 Einheiten groß
  function rrect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  const dot = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); };
  const line = (c, ...p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); };
  const DRAW = {
    mic(c) { // Bühnenmikro
      c.save(); c.rotate(0.6);
      dot(c, 0, -11, 9); c.stroke(); line(c, [-8.5, -8], [8.5, -8]); c.stroke();
      line(c, [-5, -18], [5, -5]); c.stroke(); line(c, [5, -18], [-5, -5]); c.stroke();
      line(c, [-6, -2], [6, -2], [3.5, 21], [-3.5, 21]); c.closePath(); c.stroke(); dot(c, 0, 6, 1.6); c.fill();
      c.restore();
    },
    boombox(c) {
      rrect(c, -21, -9, 42, 24, 3); c.stroke(); line(c, [-13, -9], [-10, -17], [10, -17], [13, -9]); c.stroke();
      for (const x of [-12, 12]) { dot(c, x, 4, 6.5); c.stroke(); dot(c, x, 4, 2.2); c.fill(); }
      rrect(c, -4, -5, 8, 6, 1); c.stroke(); line(c, [-3, 9], [3, 9]); c.stroke();
    },
    cassette(c) {
      rrect(c, -20, -13, 40, 26, 3); c.stroke(); rrect(c, -13, -8, 26, 11, 2); c.stroke();
      for (const x of [-7, 7]) { dot(c, x, -2.5, 2.6); c.fill(); }
      line(c, [-11, 13], [-8, 7], [8, 7], [11, 13]); c.stroke();
    },
    spray(c) { // Sprühdose mit Farbnebel
      rrect(c, -8, -8, 14, 29, 3); c.stroke(); line(c, [-6, -8], [-4, -13], [2, -13], [4, -8]); c.stroke(); c.fillRect(-3, -18, 4, 5);
      line(c, [-8, 1], [6, 1]); c.stroke(); line(c, [-8, 12], [6, 12]); c.stroke();
      for (const [x, y, r] of [[7, -17, 1.7], [12, -20, 1.4], [12, -14, 1.3], [17, -17, 1.2], [17, -22, 1], [18, -12, 1]]) { dot(c, x, y, r); c.fill(); }
    },
    vinyl(c) { for (const r of [20, 15, 11]) { dot(c, 0, 0, r); c.stroke(); } dot(c, 0, 0, 6); c.fill(); },
    crown(c) {
      line(c, [-16, 12], [-19, -9], [-9, 0], [0, -14], [9, 0], [19, -9], [16, 12]); c.closePath(); c.stroke();
      line(c, [-15, 7], [15, 7]); c.stroke(); for (const [x, y] of [[-19, -12], [0, -17], [19, -12]]) { dot(c, x, y, 2); c.fill(); }
    },
    bolt(c) { line(c, [4, -21], [-11, 3], [-1, 3], [-5, 21], [12, -5], [2, -5]); c.closePath(); c.stroke(); c.save(); c.globalAlpha *= 0.45; c.fill(); c.restore(); }
  };
  // Neonröhre: Leuchten einmal weich vorzeichnen, darüber heller Kern
  const motif = (key, col) => cached(`m${key}${col}`, () => {
    const k = 3, S = 60, c = canvas(S * k, S * k), x = c.getContext('2d');
    x.scale(k, k); x.translate(S / 2, S / 2); x.lineCap = x.lineJoin = 'round';
    x.strokeStyle = x.fillStyle = x.shadowColor = col;
    x.shadowBlur = 8 * k; x.lineWidth = 2.6; DRAW[key](x); x.shadowBlur = 3 * k; DRAW[key](x);
    x.shadowBlur = 0; x.lineWidth = 0.9; x.strokeStyle = x.fillStyle = 'rgba(255,255,255,.8)'; DRAW[key](x);
    return { c, w: S, h: S };
  });
  // Satte Fassung für das Konfetti
  const solid = (key, col) => cached(`c${key}${col}`, () => {
    const k = 3, S = 50, c = canvas(S * k, S * k), x = c.getContext('2d');
    x.scale(k, k); x.translate(S / 2, S / 2); x.lineCap = x.lineJoin = 'round';
    x.strokeStyle = x.fillStyle = '#0a0a12'; x.lineWidth = 7; DRAW[key](x);
    x.strokeStyle = x.fillStyle = col; x.lineWidth = 3.4; DRAW[key](x);
    return { c, w: S, h: S };
  });
  const hundred = () => cached('100', () => { const c = canvas(120, 120), x = c.getContext('2d'); x.font = '92px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('💯', 60, 66); return { c, w: 50, h: 50 }; });
  const radial = (key, stops, w = 64, h = 64) => cached(key, () => {
    const c = canvas(w, h), x = c.getContext('2d');
    x.scale(1, h / w); const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, w, w); return { c, w, h };
  });
  const rgba = (hex, a) => { const [r, g, b] = hex2rgb(hex); return `rgba(${r},${g},${b},${a})`; };
  const glowDot = (hex) => radial('d' + hex, [[0, 'rgba(255,255,255,1)'], [0.16, rgba(hex, 0.95)], [0.4, rgba(hex, 0.28)], [1, rgba(hex, 0)]]);
  const streak = (hex) => radial('l' + hex, [[0, 'rgba(255,255,255,1)'], [0.25, rgba(hex, 0.95)], [0.6, rgba(hex, 0.35)], [1, rgba(hex, 0)]], 96, 14);
  const mist = (hex) => cached('n' + hex, () => { // Sprühnebel: weicher Kern und feine Farbtröpfchen
    const c = canvas(96, 96), x = c.getContext('2d'), g = x.createRadialGradient(48, 48, 0, 48, 48, 46);
    g.addColorStop(0, rgba(hex, 0.4)); g.addColorStop(0.5, rgba(hex, 0.15)); g.addColorStop(1, rgba(hex, 0)); x.fillStyle = g; x.fillRect(0, 0, 96, 96);
    x.fillStyle = hex;
    for (let i = 0; i < 70; i++) { const a = Math.random() * TAU, r = 44 * Math.sqrt(Math.random()); x.globalAlpha = rnd(0.2, 0.7) * (1 - r / 48); dot(x, 48 + Math.cos(a) * r, 48 + Math.sin(a) * r, rnd(0.5, 1.5)); x.fill(); }
    return { c, w: 96, h: 96 };
  });
  const glint = (hex) => cached('g' + hex, () => {
    const c = canvas(64, 64), x = c.getContext('2d'); x.translate(32, 32); x.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 5 : 30, a = (i / 8) * TAU - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    x.closePath(); x.fillStyle = hex; x.fill(); x.scale(0.5, 0.5); x.fillStyle = '#fff'; x.fill(); return { c, w: 64, h: 64 };
  });

  // ================= Funken, Sprühnebel und Konfetti =================
  // back: hinter dem Spiel (auf der Motiv-Leinwand), front: darüber (Leinwand nur sichtbar, solange etwas fliegt)
  const back = [], front = [];
  const pc = document.getElementById('particles'), pctx = pc.getContext('2d');
  const fc = document.getElementById('sparks'), fctx = fc.getContext('2d');
  function add(pool, p) {
    if (pool.length > 460 * Q.v) return;
    p.age = p.age || 0; p.vx = p.vx || 0; p.vy = p.vy || 0; p.g = p.g || 0; p.drag = p.drag || 0;
    p.rot = p.rot === undefined ? Math.random() * TAU : p.rot; p.vr = p.vr || 0; p.ph = Math.random() * TAU;
    pool.push(p);
  }
  function drawPool(pool, ctx, dt) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const p = pool[i];
      p.age += dt;
      if (p.age < 0) continue; // startet verzögert
      if (p.age >= p.life || p.y > innerHeight + 50) { pool[i] = pool[pool.length - 1]; pool.pop(); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.g * dt;
      p.x += (p.vx + (p.sway ? Math.sin(p.ph + p.age * 2.4) * p.sway : 0)) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const q = p.age / p.life, s = p.size, a = Math.min(1, (1 - q) * 2.5) * (p.alpha || 1);
      switch (p.kind) {
        case 'dot': ctx.globalCompositeOperation = 'lighter'; blit(ctx, glowDot(p.col), p.x, p.y, s * 3 * (1 - q * 0.5), 0, 1, a); ctx.globalCompositeOperation = 'source-over'; break;
        case 'streak': ctx.globalCompositeOperation = 'lighter'; blit(ctx, streak(p.col), p.x, p.y, s * (2.5 + Math.min(6, Math.hypot(p.vx, p.vy) / 55)), Math.atan2(p.vy, p.vx), 1, a); ctx.globalCompositeOperation = 'source-over'; break;
        case 'mist': blit(ctx, mist(p.col), p.x, p.y, s * (4 + q * 7), p.rot, 1, a * 0.55); break;
        case 'glint': { const b = Math.sin(q * Math.PI); ctx.globalCompositeOperation = 'lighter'; blit(ctx, glint(p.col), p.x, p.y, s * 2.4 * b, 0, 1, b); ctx.globalCompositeOperation = 'source-over'; break; }
        case 'drop': ctx.globalAlpha = a; ctx.fillStyle = p.col; dot(ctx, p.x, p.y, s * 0.45); ctx.fill(); break;
        case 'rect': // Papierschnipsel, der sich beim Fallen dreht
          ctx.globalAlpha = a; ctx.fillStyle = p.col; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.ph + p.age * 8));
          ctx.fillRect(-s / 2, -s * 0.35, s, s * 0.7); ctx.restore(); break;
        case '100': blit(ctx, hundred(), p.x, p.y, s * 3, Math.sin(p.rot) * 0.5, 1, a); break;
        default: blit(ctx, solid(p.kind, p.col), p.x, p.y, s * 3.2, Math.sin(p.rot) * 0.8, 1, a);
      }
    }
    ctx.globalAlpha = 1;
  }
  function blit(ctx, sp, x, y, size, rot, flip, alpha) {
    if (alpha <= 0.01 || size < 0.3) return;
    const w = size, h = size * sp.h / sp.w;
    ctx.globalAlpha = Math.min(1, alpha);
    if (!rot && flip === 1) { ctx.drawImage(sp.c, x - w / 2, y - h / 2, w, h); return; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(flip, 1);
    ctx.drawImage(sp.c, -w / 2, -h / 2, w, h); ctx.restore();
  }
  let frontOn = false, rainLeft = 0, rainAcc = 0;
  function drawFront(dt) {
    if (rainLeft > 0) {
      rainLeft -= dt; rainAcc += dt * 46 * state.fx.confetti * Q.v;
      while (rainAcc > 1) { rainAcc--; confettiPiece({ x: Math.random() * innerWidth, y: -20, vx: rnd(-20, 20), vy: rnd(110, 210), sway: rnd(20, 60), life: 9 }); }
    }
    if (!front.length) { if (frontOn) { frontOn = false; fc.style.display = 'none'; } return; }
    if (!frontOn) { frontOn = true; fc.style.display = 'block'; }
    const d = dpr();
    fctx.setTransform(d, 0, 0, d, 0, 0); fctx.clearRect(0, 0, innerWidth, innerHeight);
    drawPool(front, fctx, dt);
  }

  // Funkenstoß: o = { n, cols, speed, size, g, life, angle, spread, kinds, area, back }
  function burst(x, y, o = {}) {
    if (state.reduced) return;
    const n = Math.max(1, Math.round((o.n || 10) * state.fx.parts * Q.v)), cols = o.cols || NEON;
    for (let i = 0; i < n; i++) {
      const a = o.angle === undefined ? Math.random() * TAU : o.angle + rnd(-1, 1) * (o.spread || 0.6), kind = pick(o.kinds || ['streak', 'streak', 'dot', 'mist']);
      const v = (o.speed || 160) * rnd(0.35, 1) * (kind === 'mist' ? 0.35 : 1);
      add(o.back ? back : front, { x: x + rnd(-1, 1) * (o.area || 0), y: y + rnd(-1, 1) * (o.area || 0), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: kind === 'mist' ? -10 : o.g === undefined ? 260 : o.g, drag: 2.6,
        life: (o.life || 0.7) * rnd(0.6, 1.1), size: (o.size || 5) * rnd(0.6, 1.3), kind, col: pick(cols), vr: rnd(-5, 5) });
    }
  }
  const edgePoint = (r) => { // zufälliger Punkt auf dem Kartenrand
    const t = Math.random() * 2 * (r.width + r.height);
    if (t < r.width) return [r.left + t, r.top];
    if (t < r.width + r.height) return [r.right, r.top + t - r.width];
    if (t < 2 * r.width + r.height) return [r.left + t - r.width - r.height, r.bottom];
    return [r.left, r.top + t - 2 * r.width - r.height];
  };
  // Lichtpunkte sammeln sich an den Kartenkanten
  function gather(rect, cols = NEON, n = 34) {
    if (state.reduced) return;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    for (let i = Math.round(n * state.fx.parts * Q.v); i > 0; i--) {
      const [x, y] = edgePoint(rect), life = rnd(0.28, 0.48), f = rnd(0.45, 1), ox = (x - cx) * f, oy = (y - cy) * f;
      add(front, { x: x + ox, y: y + oy, vx: -ox / life, vy: -oy / life, life, size: rnd(3, 6), kind: 'dot', col: pick(cols) });
    }
  }
  // Neonfunken und Sprühnebel von den Kartenkanten weg
  function edgeSparks(rect, cols = NEON, n = 30, speed = 170) {
    if (state.reduced) return;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    for (let i = Math.round(n * state.fx.parts * Q.v); i > 0; i--) {
      const [x, y] = edgePoint(rect), kind = pick(['streak', 'streak', 'dot', 'drop', 'mist']), a = Math.atan2(y - cy, x - cx) + rnd(-0.5, 0.5), v = speed * rnd(0.3, 1) * (kind === 'mist' ? 0.4 : 1);
      add(front, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: kind === 'mist' ? 0 : 240, drag: 2.4, life: rnd(0.4, 0.9), size: rnd(3, 7), kind, col: pick(cols) });
    }
  }

  const CONFETTI = KEYS.map((k) => COLORS[k].glow);
  function confettiPiece(o) {
    const r = Math.random(), kind = r < 0.5 ? 'rect' : r < 0.64 ? 'drop' : pick(['mic', 'crown', 'bolt', '100']);
    add(front, { vr: rnd(-4, 4), kind, size: kind === 'rect' ? rnd(7, 12) : kind === 'drop' ? rnd(6, 11) : rnd(7, 11),
      col: kind === 'rect' || kind === 'drop' ? pick(CONFETTI) : kind === 'crown' ? '#ffb12b' : kind === 'bolt' ? '#ffd83d' : pick(NEON), ...o });
  }
  // Konfetti-Explosion: Schnipsel, Farbtropfen, Mikros, Kronen, Blitze und 💯. power steigt mit der Serie richtiger Antworten.
  function confettiBurst(colorKey, power = 1, at) {
    const c = COLORS[colorKey] || COLORS.rot, main = [c.light, c.glow, c.dark];
    const many = (state.reduced ? 0.25 : state.fx.confetti) * Q.v * power * (coarse ? 0.8 : 1);
    const x = at ? at.x : innerWidth / 2, y = at ? at.y : innerHeight * 0.45, v = clamp(innerHeight / 800, 0.8, 1.25);
    const shot = (n, px, py, ang, spread, speed, delay) => {
      for (let i = 0; i < n; i++) {
        const a = ang + rnd(-spread, spread), s = speed * v * rnd(0.35, 1);
        confettiPiece({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 460, drag: 2.5, sway: rnd(0, 30), life: rnd(2, 3.6), age: -delay, ...(Math.random() < 0.3 ? { kind: 'rect', col: pick(main) } : {}) });
      }
    };
    shot(Math.round(90 * many), x, y, -Math.PI / 2, 1.1, 1250, 0);
    if (state.reduced || power < 0.9) return;
    shot(Math.round(30 * many), 0, innerHeight * 0.72, -1.05, 0.5, 1300, 0.16);
    shot(Math.round(30 * many), innerWidth, innerHeight * 0.72, -2.09, 0.5, 1300, 0.16);
  }
  function rain(seconds) {
    rainLeft = state.reduced ? 0 : seconds;
    if (!rainLeft) front.forEach((p) => { p.life = Math.min(p.life, Math.max(0, p.age) + 0.45); }); // Rest schnell ausblenden
  }

  // ================= Neon-Nebel und Lichtwellen =================
  const aur = document.getElementById('aurora'), actx = aur.getContext('2d');
  const art = document.getElementById('bgArt');
  const blobs = Array.from({ length: 7 }, (_, i) => ({
    ci: i * 3, col: PALETTE[(i * 3) % PALETTE.length].slice(),
    ax: rnd(0.25, 0.52), ay: rnd(0.2, 0.5), fx: rnd(0.3, 0.7), fy: rnd(0.25, 0.6), ph: Math.random() * TAU, r: rnd(0.26, 0.42), change: rnd(0, 4)
  }));
  // Nebelschwaden: einmal vorgezeichnete Wolke, wird je Schwade eingefärbt und zieht langsam durchs Bild
  const cloud = (() => {
    const c = canvas(160, 60), x = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const px = 80 + rnd(-1, 1) * 56, py = 30 + rnd(-1, 1) * 14 * (1 - Math.abs(px - 80) / 80), r = rnd(7, 17);
      const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(255,255,255,${rnd(0.08, 0.24)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
    }
    return c;
  })();
  const wisps = [0.14, 0.36, 0.62, 0.86].map((y, i) => ({ y, i, x: rnd(-0.3, 1.1), v: rnd(0.014, 0.028) * (i % 2 ? -1 : 1), ph: i * 1.9, tint: canvas(160, 60) }));
  const waves = [];
  let aurDt = 0;
  // Weiche Lichtwelle von (x, y) aus, in CSS-Pixeln
  function wave(x, y, col, strength = 0.5, size = 0.75) {
    if (state.reduced || waves.length > 5) return;
    waves.push({ x, y, col: typeof col === 'string' ? hex2rgb(col) : col.slice(), a: strength, age: 0, size });
  }
  const calmCols = (k) => [hex2rgb(COLORS[k].glow), hex2rgb(COLORS[k].dark), hex2rgb(COLORS[k].light)];
  const HOT = [[255, 130, 20], [255, 60, 30], [220, 20, 40]], WIN = [[255, 190, 50], [255, 120, 20], [255, 64, 88], [140, 60, 255]];
  function drawFog(dtFrame) {
    // Nach Zeit statt pro Bild (120-Hz-Displays!): höchstens 60-mal pro Sekunde, im Ruhezustand die Hälfte,
    // auf schwachen Geräten und während die Karte fliegt ein Drittel
    aurDt += dtFrame;
    if (aurDt < (Q.v < 0.5 || state.t < state.busy ? 0.045 : state.mode === 'party' || waves.length ? 0.0135 : 0.03)) return;
    const dt = aurDt; aurDt = 0;
    const w = aur.width, h = aur.height, m = Math.max(w, h), A = amp(), party = state.mode === 'party', menu = state.screen === 'start';
    const speed = state.reduced ? 0.2 : (party ? 1 + state.level * 0.8 * A : state.mode === 'calm' ? 0.4 : 0.55) * state.fx.speed;
    const base = party ? 0.4 : state.mode === 'calm' ? 0.46 : state.mode === 'win' ? 0.42 : menu ? 0.24 : 0.36;
    const alpha = Math.min(0.8, base + (party ? (state.level * 0.12 + state.glow * 0.07) * A : 0));
    const calm = state.mode === 'calm' && state.calmColor ? calmCols(state.calmColor) : null;
    const acc = !calm && state.accent ? calmCols(state.accent) : null;
    const target = (i, ci) => {
      let c = state.mode === 'win' ? WIN[i % 4] : calm ? calm[i % 3] : acc && (state.mode === 'idle' ? i % 2 === 0 : i % 4 === 0) ? acc[i % 4 ? 1 : 0] : PALETTE[ci % PALETTE.length];
      if (state.tension > 0) { const k = state.tension * 0.8, t = HOT[i % 3]; c = c.map((v, n) => lerp(v, t[n], k)); }
      return c;
    };
    const mix = ease(dt, 1.8);
    actx.setTransform(1, 0, 0, 1, 0, 0); actx.globalAlpha = 1;
    actx.globalCompositeOperation = 'source-over'; actx.clearRect(0, 0, w, h);
    actx.globalCompositeOperation = 'lighter';
    blobs.forEach((b, i) => {
      b.ph += dt * speed; b.change -= dt * speed;
      if (b.change <= 0) { b.ci += 1 + Math.floor(Math.random() * 5); b.change = rnd(4, 8); }
      const tc = target(i, b.ci);
      for (let k = 0; k < 3; k++) b.col[k] = lerp(b.col[k], tc[k], mix);
      const x = w * (0.5 + b.ax * Math.sin(b.ph * b.fx + i)) + par.x * 0.25, y = h * (0.5 + b.ay * Math.cos(b.ph * b.fy + i * 1.7)) + par.y * 0.25;
      const r = m * b.r * (1 + (party ? state.glow * 0.08 * A : 0)), [cr, cg, cb] = b.col.map(Math.round), g = actx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha * 0.62})`); g.addColorStop(0.5, `rgba(${cr},${cg},${cb},${alpha * 0.22})`); g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      actx.fillStyle = g; actx.fillRect(x - r, y - r, r * 2, r * 2);
    });
    wisps.forEach((f) => {
      f.ph += dt * speed * 0.5; f.x += f.v * dt * speed;
      if (f.x > 1.7) f.x = -0.7; if (f.x < -0.7) f.x = 1.7;
      const t = f.tint.getContext('2d'), [cr, cg, cb] = blobs[f.i + 2].col.map(Math.round);
      t.globalCompositeOperation = 'copy'; t.drawImage(cloud, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = `rgb(${cr},${cg},${cb})`; t.fillRect(0, 0, 160, 60);
      const W = Math.max(w, m * 0.6) * 1.7, H = h * (0.26 + (party ? state.mid * 0.06 * A : 0));
      actx.globalAlpha = Math.min(1, alpha * (1.15 + 0.35 * Math.sin(f.ph)));
      actx.drawImage(f.tint, f.x * w - W / 2 + par.x * 0.3, (f.y + Math.sin(f.ph * 0.7) * 0.03) * h - H / 2, W, H);
    });
    actx.globalAlpha = 1;
    // Bildmitte ruhig halten
    actx.globalCompositeOperation = 'destination-out';
    const cg = actx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, m * 0.42);
    cg.addColorStop(0, `rgba(0,0,0,${state.mode === 'calm' || state.mode === 'win' ? 0.25 : 0.66})`); cg.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = cg; actx.fillRect(0, 0, w, h);
    // Lichtwellen
    actx.globalCompositeOperation = 'lighter';
    const sx = w / innerWidth;
    for (let i = waves.length - 1; i >= 0; i--) {
      const v = waves[i]; v.age += dt;
      const q = v.age / 1.25; if (q >= 1) { waves.splice(i, 1); continue; }
      const r = Math.max(1, m * v.size * (1 - Math.pow(1 - q, 2.2))), a = v.a * (1 - q) * Math.min(1, q * 7), [r0, g0, b0] = v.col.map(Math.round);
      const g = actx.createRadialGradient(v.x * sx, v.y * sx, r * 0.35, v.x * sx, v.y * sx, r);
      g.addColorStop(0, `rgba(${r0},${g0},${b0},0)`); g.addColorStop(0.72, `rgba(${r0},${g0},${b0},${a})`); g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
      actx.fillStyle = g; actx.fillRect(0, 0, w, h);
    }
  }

  // ================= Parallaxe =================
  // Sanftes Eigenschweben + Finger/Maus (+ Neigung des Handys, wo der Browser sie ohne Nachfrage liefert)
  const par = { x: 0, y: 0, tx: 0, ty: 0, push: 0 };
  addEventListener('pointermove', (e) => { par.tx = (e.clientX / innerWidth - 0.5) * -16; par.ty = (e.clientY / innerHeight - 0.5) * -12; }, { passive: true });
  if (coarse) addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; par.tx = clamp(e.gamma, -30, 30) * -0.6; par.ty = clamp((e.beta || 45) - 45, -30, 30) * -0.4; });
  function updateParallax(dt) {
    if (state.reduced) { par.x = par.y = 0; art.style.transform = 'scale(1.05)'; return; }
    par.push *= Math.exp(-dt * 2.6);
    const k = ease(dt, 3);
    par.x = lerp(par.x, par.tx + Math.sin(state.t * 0.16) * 7 + par.push, k);
    par.y = lerp(par.y, par.ty + Math.cos(state.t * 0.13) * 6, k);
    if (state.screen !== 'game') art.style.transform = `translate3d(${(par.x * 0.5).toFixed(2)}px,${(par.y * 0.5).toFixed(2)}px,0) scale(1.07)`;
  }

  // ================= Schwebende Motive in drei Tiefenebenen =================
  const DEPTHS = [{ z: 0.45, a: 0.38 }, { z: 0.8, a: 0.6 }, { z: 1.35, a: 0.78 }];
  const MOTIF_KEYS = ['mic', 'boombox', 'cassette', 'spray', 'vinyl', 'crown', 'bolt'], WIN_KEYS = ['crown', 'mic', 'bolt', 'crown', 'vinyl'];
  let parts = [];
  function spawn(anywhere) {
    const win = state.mode === 'win', r = Math.random(), d = DEPTHS[r < 0.45 ? 0 : r < 0.8 ? 1 : 2], k = Math.random();
    const kind = win ? 'motif' : k < 0.5 ? 'motif' : k < 0.82 ? 'dot' : 'mist';
    // Motive eher an den Rändern, die Mitte gehört der Karte
    const x = Math.random() < 0.75 ? (Math.random() < 0.5 ? rnd(-0.02, 0.22) : rnd(0.78, 1.02)) : Math.random();
    return { d, kind, win, key: pick(win ? WIN_KEYS : MOTIF_KEYS), x: x * innerWidth, y: anywhere ? Math.random() * innerHeight : innerHeight + 40,
      vx: rnd(-7, 7), vy: -rnd(14, 34) * d.z, rot: rnd(-0.6, 0.6), s: kind === 'dot' ? rnd(2, 4.5) * d.z : kind === 'mist' ? rnd(60, 110) * d.z : rnd(38, 54) * d.z, tw: Math.random() * TAU, life: 0, col: win ? pick(LAMP) : pick(NEON) };
  }
  function drawParticles(dt) {
    const base = state.reduced ? 0 : state.mode === 'party' ? 24 : state.mode === 'win' ? 30 : state.mode === 'calm' ? 16 : 15;
    const want = Math.round(base * state.fx.parts * Q.v);
    while (parts.length < want) parts.push(spawn(state.t < 1 || state.mode === 'win'));
    if (!parts.length && !back.length) { if (!pc.dataset.clear) { pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.clearRect(0, 0, pc.width, pc.height); pc.dataset.clear = '1'; } return; }
    delete pc.dataset.clear;
    const d = dpr(), A = amp(), party = state.mode === 'party';
    pctx.setTransform(d, 0, 0, d, 0, 0); pctx.clearRect(0, 0, innerWidth, innerHeight);
    const boost = (party ? 1 + (state.level * 0.9 + state.glow * 0.6) * A : 0.8) * state.fx.speed;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += (p.vx + Math.sin(p.tw * 0.35) * 8 * p.d.z) * dt * boost; p.y += p.vy * dt * boost; p.tw += dt * 2.2; p.life += dt;
      if (p.y < -90 || p.x < -110 || p.x > innerWidth + 110) { if (parts.length > want) parts.splice(i, 1); else parts[i] = spawn(false); continue; }
      if ((parts.length > want || p.win !== (state.mode === 'win')) && !p.out) p.out = p.life; // überzählige Teilchen weich ausblenden
      const fade = Math.min(1, p.life / 1.2) * (p.out ? Math.max(0, 1 - (p.life - p.out) / 0.8) : 1);
      if (p.out && fade <= 0) { parts.splice(i, 1); continue; }
      const x = p.x + par.x * p.d.z * 1.6, y = p.y + par.y * p.d.z * 1.6;
      const calm = 0.22 + 0.78 * Math.min(1, Math.abs(x / innerWidth - 0.5) / 0.34); // zur Mitte hin zurückhaltender
      const tw = 0.6 + 0.4 * Math.sin(p.tw), al = fade * p.d.a * calm;
      if (p.kind === 'dot') { pctx.globalCompositeOperation = 'lighter'; blit(pctx, glowDot(p.col), x, y, p.s * 4.4 * (1 + state.pulse * 0.4 * A), 0, 1, al * tw); pctx.globalCompositeOperation = 'source-over'; }
      else if (p.kind === 'mist') blit(pctx, mist(p.col), x, y, p.s, 0, 1, al * 0.6);
      else blit(pctx, motif(p.key, p.col), x, y, p.s * (1 + state.pulse * 0.08 * A), p.rot + Math.sin(p.tw * 0.4) * 0.22, 1, al * (0.75 + 0.25 * tw)); // nur wippen, nie kopfüber
    }
    drawPool(back, pctx, dt);
  }

  // ================= Puls auf Elementen =================
  // Nutzt die Einzel-Eigenschaften scale/rotate, damit GSAP (transform) nicht überschrieben wird
  const pulseTargets = [];
  let wasParty = false;
  function applyPulse() {
    const party = state.mode === 'party';
    if (!party && !wasParty) return;
    wasParty = party;
    const A = amp(), k = party ? (state.level * 0.4 + state.pulse * 0.6) * A : 0;
    pulseTargets.forEach(({ el, amount, tilt }) => {
      el.style.scale = (1 + k * amount).toFixed(3);
      if (tilt) el.style.rotate = party ? `${((state.beats % 2 ? 1 : -1) * state.pulse * tilt * Math.min(1, A)).toFixed(2)}deg` : '0deg';
    });
  }

  // ================= Equalizer (Balken) =================
  let bars = [], barsOn = false;
  function buildEqualizer(container) {
    container.innerHTML = KEYS.concat(KEYS.slice(0, 4)).map((k) => `<i style="background:linear-gradient(0deg,${COLORS[k].dark},${COLORS[k].glow} 45%,${COLORS[k].light})"></i>`).join('');
    bars = [...container.children];
  }
  function drawBars() {
    const on = Beat.playing || state.level > 0.02;
    if (!on && !barsOn) return;
    barsOn = on;
    const k = state.reduced ? 0.5 : 1;
    bars.forEach((b, i) => { b.style.transform = `scaleY(${on ? (0.08 + state.spec[Math.floor(i * NB / bars.length)] * 0.9 * k).toFixed(3) : 0.08})`; });
  }

  // ================= Kreis-Visualizer um die Schallplatte =================
  let viz = null;
  function setViz(cv, active) { viz = { cv, ctx: cv.getContext('2d'), active, clear: true }; }
  const RAMP = [PALETTE[0], PALETTE[1], PALETTE[3], PALETTE[2]]; // Bass bernsteinfarben, Höhen cyan
  function drawViz() {
    if (!viz) return;
    const { cv, ctx } = viz;
    if (!viz.active() || state.reduced) { if (!viz.clear) { ctx.clearRect(0, 0, cv.width, cv.height); viz.clear = true; } return; }
    viz.clear = false;
    const S = cv.width, c = S / 2, r0 = S * 0.383, max = S * 0.115, N = 56, T = state.tension;
    ctx.clearRect(0, 0, S, S);
    ctx.lineCap = 'round'; ctx.lineWidth = S * 0.0135;
    for (let i = 0; i < N; i++) {
      // gespiegelt: Bass unten, Höhen oben
      const half = i < N / 2 ? i : N - 1 - i, q = half / (N / 2 - 1), v = state.spec[Math.min(NB - 1, Math.floor(q * NB))];
      const a = Math.PI / 2 + (i + 0.5) / N * TAU, len = S * 0.006 + max * Math.min(1, v * (0.55 + 0.45 * Math.min(1.2, amp())));
      const p = Math.min(2.999, q * 3), n = Math.floor(p);
      const [r, g, b] = [0, 1, 2].map((j) => Math.round(lerp(lerp(lerp(RAMP[n][j], RAMP[n + 1][j], p - n), HOT[1][j], T), 255, v * 0.25)));
      ctx.strokeStyle = `rgba(${r},${g},${b},${(0.5 + v * 0.5).toFixed(2)})`;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); ctx.lineTo(c + Math.cos(a) * (r0 + len), c + Math.sin(a) * (r0 + len)); ctx.stroke();
    }
  }

  // ================= Hauptschleife =================
  const frameHooks = [];
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop); // zuerst: ein Fehler in einem Effekt darf Uhr und Animationen nicht anhalten
    const raw = (now - last) / 1000, dt = Math.max(0, Math.min(0.05, raw)); last = now;
    measure(raw);
    if (!state.frozen) { // Pause: das Bild bleibt stehen, nur Knopf-Funken und die Uhr laufen weiter
      state.t += dt;
      Beat.update(dt, now);
      updateParallax(dt);
      drawFog(dt);
      drawParticles(dt);
      applyPulse();
      drawBars();
      drawViz();
    }
    drawFront(dt);
    frameHooks.forEach((f) => f(dt, now));
  }

  const sizeHooks = [];
  function sizeAll() {
    const d = dpr();
    aur.width = Math.ceil(innerWidth / 6); aur.height = Math.ceil(innerHeight / 6);
    [pc, fc].forEach((c) => { c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d); });
    sizeHooks.forEach((f) => f());
  }
  let sizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(sizeTimer); sizeTimer = setTimeout(sizeAll, 120); }); // Adressleiste/Drehen
  sizeAll(); setQuality(Q.v);
  requestAnimationFrame(loop);

  window.Fx = {
    state, Beat, NEON, focus,
    busy(s) { state.busy = state.t + s; },   // Vorrang für die Karte: Hintergrund zeichnet so lange seltener
    freeze(v) { state.frozen = v; document.body.classList.toggle('frozen', v); },
    setScreen(name) { state.screen = name; document.body.dataset.screen = name; },
    setMode(mode, colorKey) { state.mode = mode; if (colorKey) state.calmColor = colorKey; if (mode !== 'party') state.tension = 0; },
    setAccent(key) { state.accent = key || null; },
    setReduced(v) { state.reduced = v; if (v) { parts.length = front.length = back.length = waves.length = 0; rainLeft = 0; } },
    setLevel(name) { state.level_ = LEVELS[name] ? name : 'normal'; state.fx = LEVELS[state.level_]; document.body.dataset.fx = state.level_; },
    quality: () => Q.v, setQuality,
    nudge(px) { par.push += px; },           // Hintergrund gleitet beim Bildschirmwechsel mit
    addPulse(el, amount, tilt) { pulseTargets.push({ el, amount, tilt }); },
    onFrame(f) { frameHooks.push(f); },
    onSize(f) { sizeHooks.push(f); f(); },
    buildEqualizer, setViz, burst, gather, edgeSparks, wave, confettiBurst, rain, PALETTE
  };
})();

// GERHIT – Straßen-Bühne hinter dem Spiel, gesteuert von der Musik:
//  - Bühnenscheinwerfer schwenken von oben (Helligkeit = Mitten, Breite = Bass, weicher Farbwechsel einmal pro Takt)
//  - Neon-Skyline aus Plattenbauten: Fenster gehen im Takt an und aus (Lautstärke = wie viele)
//  - Handylichter der Crowd wippen im Takt und glimmen mit den Höhen
//  - Graffiti-Farbspritzer mit Laufnasen an den Seitenrändern
// Kein Blitzlicht, alle Helligkeiten ändern sich weich. Ohne Musik bleibt die Skyline schwach stehen.
// Läuft in der gemeinsamen Schleife von fx.js. Bei "Weniger Animationen" ein ruhiges Standbild der Skyline.
(function () {
  const Fx = window.Fx, S = Fx.state;
  const STREET = [[255, 177, 43], [255, 64, 88], [63, 215, 237], [140, 60, 255]];
  const LAMP = [[255, 177, 43], [63, 215, 237], [255, 64, 88], [140, 60, 255]];
  const WINDOW = [[255, 200, 90], [255, 177, 43], [120, 210, 255], [255, 120, 140]];
  const WARM = [255, 90, 30];

  const cv = document.getElementById('disco'), ctx = cv.getContext('2d');
  const RES = 0.5; // halbe Auflösung reicht für weiches Licht und spart Leistung
  const mixTo = (a, b, k) => { for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * k; };

  // --- Skyline (wird bei jeder Größenänderung neu gebaut) ---
  let skyline = [], outline = null;
  function buildSkyline() {
    const w = cv.width, h = cv.height;
    skyline = []; outline = new Path2D();
    let x = -4;
    while (x < w + 4) {
      const bw = Math.max(18, w * (0.07 + Math.random() * 0.09)), tall = Math.random() < 0.3;
      const bh = h * (tall ? 0.13 + Math.random() * 0.06 : 0.06 + Math.random() * 0.06), top = h - bh;
      const roof = Math.random() < 0.3 ? 'antenna' : Math.random() < 0.3 ? 'step' : 'flat';
      const cols = Math.max(2, Math.floor(bw / 9)), rows = Math.max(2, Math.floor(bh / 11)), cw = bw / cols, rh = bh / (rows + 0.5), wins = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        wins.push({ x: x + c * cw + cw * 0.25, y: top + rh * 0.5 + r * rh, w: cw * 0.5, h: rh * 0.45, th: Math.random(), on: 0, tint: Math.floor(Math.random() * WINDOW.length) });
      }
      outline.moveTo(x, h); outline.lineTo(x, top);
      if (roof === 'step') { outline.lineTo(x + bw * 0.3, top); outline.lineTo(x + bw * 0.3, top - h * 0.02); outline.lineTo(x + bw * 0.7, top - h * 0.02); outline.lineTo(x + bw * 0.7, top); }
      outline.lineTo(x + bw, top); outline.lineTo(x + bw, h);
      if (roof === 'antenna') { outline.moveTo(x + bw * 0.6, top); outline.lineTo(x + bw * 0.6, top - h * 0.035); outline.moveTo(x + bw * 0.5, top - h * 0.025); outline.lineTo(x + bw * 0.7, top - h * 0.025); }
      skyline.push({ x, w: bw, top, roof, wins });
      x += bw + Math.random() * 4;
    }
  }
  let dirty = true;
  Fx.onSize(() => {
    const w = Math.ceil(innerWidth * RES), h = Math.ceil(innerHeight * RES);
    if (cv.width !== w || cv.height !== h || !skyline.length) { cv.width = w; cv.height = h; buildSkyline(); }
    dirty = true;
  });

  let show = 0, amount = 0, t = 0, lastBeats = 0, dir = 1, swing = 0, colorShift = 0, bounce = 0, shimmer = 0, acc = 0;
  const beams = [0.1, 0.5, 0.9, 0.3, 0.7].map((x, i) => ({ x, ph: i * 2.1, speed: 0.5 + i * 0.1, ci: i, col: LAMP[i % 4].slice() }));
  const phones = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), ph: Math.random() * 6.28, blue: Math.random() < 0.6 }));
  let splats = [];

  function newSplat(w, h) {
    const right = Math.random() < 0.5, r = Math.min(w, h) * (0.035 + Math.random() * 0.04); // nur am Rand, die Mitte bleibt frei
    return { x: right ? w * (0.86 + Math.random() * 0.14) : w * Math.random() * 0.14, y: h * (0.12 + Math.random() * 0.5), r, age: 0, life: 2.6,
      color: STREET[(colorShift + Math.floor(Math.random() * 3)) % STREET.length],
      blobs: Array.from({ length: 6 + Math.floor(Math.random() * 4) }, () => ({ a: Math.random() * 6.28, d: 0.4 + Math.random() * 1.3, r: 0.12 + Math.random() * 0.22 })),
      drips: Array.from({ length: 2 + Math.floor(Math.random() * 3) }, () => ({ dx: (Math.random() - 0.5) * 1.2, len: 0.8 + Math.random() * 2.2, wd: 0.08 + Math.random() * 0.08 })) };
  }

  Fx.onFrame((dtFrame) => {
    if (S.frozen) return; // Pause: Lichter bleiben stehen
    const inGame = S.screen === 'game', playing = inGame && !S.reduced && S.mode === 'party' && Fx.Beat.playing;
    const ease = (k) => Math.min(1, dtFrame * k);
    amount += ((playing ? S.fx.stage : 0) - amount) * ease(playing ? 2.5 : 4);
    show += ((inGame ? (S.reduced ? 0.3 : 0.4) : 0) - show) * ease(3);
    if (show < 0.01) { if (cv.dataset.clear !== '1') { ctx.clearRect(0, 0, cv.width, cv.height); cv.dataset.clear = '1'; } splats = []; return; }
    cv.dataset.clear = '0';
    // Ohne Musik genügt ein Bruchteil der Bilder; "Weniger Animationen" zeichnet nur bei Änderungen
    acc += dtFrame;
    const still = amount < 0.01 && !splats.length, settled = Math.abs((S.reduced ? 0.3 : 0.4) - show) < 0.005;
    if (S.reduced && still && settled && !dirty) return;
    if (acc < (still && settled ? 0.095 : S.t < S.busy ? 0.045 : Fx.quality() < 0.5 ? 0.03 : 0.0135)) return; // nach Zeit, nicht pro Bild
    const dt = Math.min(0.12, acc); acc = 0; dirty = false;
    t += dt;
    const w = cv.width, h = cv.height, lift = Math.max(show, amount);

    if (S.beats !== lastBeats) { // auf jeden neuen Schlag reagieren
      lastBeats = S.beats; bounce = 1;
      if (S.beats % 4 === 0) colorShift++;       // ruhiger Farbwechsel: einmal pro Takt
      if (S.beats % 8 === 0) dir *= -1;          // alle 8 Schläge Schwenkrichtung wechseln
      if (!S.reduced) skyline.forEach((b) => b.wins.forEach((win) => { if (Math.random() < 0.16) win.th = Math.random(); }));
      if (playing && S.beats % (S.fx.parts > 1 ? 2 : S.fx.parts < 1 ? 6 : 4) === 0) { splats.push(newSplat(w, h)); if (splats.length > 5) splats.shift(); }
    }
    bounce *= Math.pow(0.02, dt);
    swing += dir * dt;
    shimmer += (S.hat - shimmer) * Math.min(1, dt * 8);

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);

    if (amount > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      // --- Bühnenscheinwerfer ---
      const beamAlpha = amount * (0.08 + S.mid * 0.12 + S.glow * 0.08);
      beams.slice(0, S.fx.parts > 1 ? 5 : 3).forEach((b) => {
        mixTo(b.col, S.tension > 0.15 ? WARM : LAMP[(b.ci + colorShift) % LAMP.length], Math.min(1, dt * 1.6));
        const c = b.col.map(Math.round), ox = b.x * w, oy = -h * 0.04, L = h * 1.2;
        const ang = Math.PI / 2 + Math.sin(swing * b.speed + b.ph) * 0.5, half = 0.04 + S.bass * 0.03;
        const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * L, oy + Math.sin(ang) * L);
        g.addColorStop(0, `rgba(${c},${beamAlpha})`); g.addColorStop(0.6, `rgba(${c},${beamAlpha * 0.3})`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(ox, oy);
        ctx.lineTo(ox + Math.cos(ang - half) * L, oy + Math.sin(ang - half) * L); ctx.lineTo(ox + Math.cos(ang + half) * L, oy + Math.sin(ang + half) * L); ctx.closePath(); ctx.fill();
        const rg = ctx.createRadialGradient(ox, oy + 4, 0, ox, oy + 4, 30);
        rg.addColorStop(0, `rgba(${c},${amount * (0.4 + S.glow * 0.25)})`); rg.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = rg; ctx.fillRect(ox - 32, oy - 32, 64, 70);
      });
      // Mitte hinter der Karte ruhig halten
      ctx.globalCompositeOperation = 'destination-out';
      const fx = Fx.focus.x * w, fy = Fx.focus.y * h, fr = w * 0.62, hole = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      hole.addColorStop(0, 'rgba(0,0,0,.75)'); hole.addColorStop(0.5, 'rgba(0,0,0,.5)'); hole.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hole; ctx.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // --- Graffiti-Farbspritzer ---
    splats = splats.filter((s) => {
      s.age += dt;
      if (s.age >= s.life) return false;
      const R = s.r * (1 - Math.pow(1 - Math.min(1, s.age / 0.22), 3)), fade = Math.min(1, s.age / 0.15) * (s.age < 1.4 ? 1 : 1 - (s.age - 1.4) / (s.life - 1.4));
      ctx.globalAlpha = Math.max(amount, 0.2) * fade * 0.55; // ein Pfad je Fleck, damit sich Überlappungen nicht aufhellen
      ctx.fillStyle = `rgb(${s.color})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, 6.283);
      s.blobs.forEach((bl) => { const x = s.x + Math.cos(bl.a) * R * bl.d, y = s.y + Math.sin(bl.a) * R * bl.d, r = R * bl.r * 1.6; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.283); });
      const run = Math.min(1, s.age / 1.5); // Laufnasen wachsen langsam nach unten
      s.drips.forEach((d) => { const x = s.x + d.dx * R, wd = Math.max(1, R * d.wd), y = s.y + R * 0.6 + R * d.len * run; ctx.rect(x - wd / 2, s.y, wd, y - s.y); ctx.moveTo(x + wd, y); ctx.arc(x, y, wd * 0.8, 0, 6.283); });
      ctx.fill();
      return true;
    });
    ctx.globalAlpha = 1;

    // --- Neon-Skyline mit Fenstern ---
    const lit = 0.18 + S.level * 0.55; // lauter = mehr Fenster an
    ctx.lineWidth = 1.2; ctx.strokeStyle = `rgba(63,215,237,${lift * (0.3 + S.mid * 0.25 + S.glow * 0.12)})`; ctx.stroke(outline);
    const k = S.reduced ? 1 : Math.min(1, dt * 5);
    skyline.forEach((b) => {
      b.wins.forEach((win) => {
        win.on += ((win.th < lit ? 1 : 0) - win.on) * k;
        if (win.on < 0.05) return;
        ctx.globalAlpha = lift * win.on * 0.6; ctx.fillStyle = `rgb(${WINDOW[win.tint]})`; ctx.fillRect(win.x, win.y, win.w, win.h);
      });
      if (b.roof === 'antenna') { // Lämpchen auf der Antenne glimmt im Takt
        ctx.globalAlpha = lift * (0.45 + S.glow * 0.55); ctx.fillStyle = '#ff4058'; ctx.beginPath(); ctx.arc(b.x + b.w * 0.6, b.top - h * 0.037, 1.6 + S.glow, 0, 6.283); ctx.fill();
      }
    });

    // --- Handylichter der Crowd ---
    if (amount > 0.01) {
      const sway = Math.sin(t * 2.2) * 0.5 + bounce * 0.5, n = phones.length * Math.max(0.4, Fx.quality());
      for (let i = 0; i < n; i++) {
        const p = phones[i], x = p.x * w + Math.sin(t * 1.6 + p.ph) * w * 0.012 * (1 + sway), y = h * (0.9 + p.y * 0.08) - bounce * h * 0.008;
        const a = amount * Math.min(1, 0.45 + 0.25 * Math.sin(t * 2 + p.ph) + shimmer * 0.3);
        ctx.fillStyle = p.blue ? '#c8e6ff' : '#ffdc96';
        ctx.globalAlpha = a * 0.8; ctx.beginPath(); ctx.arc(x, y, 1.3, 0, 6.283); ctx.fill();
        ctx.globalAlpha = a * 0.15; ctx.beginPath(); ctx.arc(x, y, 4 + S.glow * 1.5, 0, 6.283); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  });
})();

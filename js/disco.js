// Straßen-Bühne hinter dem Spiel, gesteuert von der Musik (passend zu Deutschrap):
//  - Bühnenscheinwerfer schwenken von oben (Helligkeit = Mitten, Breite = Bass, Farbwechsel auf dem Schlag)
//  - Neon-Skyline aus Plattenbauten am unteren Rand: Fenster gehen im Takt an und aus (Lautstärke = wie viele)
//  - Handylichter der Crowd wippen im Takt und flackern auf den Hi-Hats
//  - Graffiti-Farbspritzer mit Laufnasen klatschen auf starke Bass-Schläge an die Wand
//  - Basswellen aus den Boxen und ein kurzer Kamerablitz auf besonders harten Schlägen (max. ~2 pro Sekunde)
// Nur während ein Lied läuft. Bei "Weniger Animationen" komplett aus.
(function () {
  const Fx = window.Fx, S = Fx.state;
  // Straßenfarben: Bernstein (Straßenlaterne), Korallenrot, Neon-Cyan, Violett, Sprühlack-Grün
  const STREET = [[255, 177, 43], [255, 64, 88], [63, 215, 237], [150, 90, 255], [90, 240, 140], [255, 111, 181]];
  const LAMP = [[255, 236, 200], [255, 177, 43], [63, 215, 237], [255, 64, 88]];
  const WINDOW = [[255, 200, 90], [255, 177, 43], [120, 210, 255], [255, 120, 140]];

  const cv = document.getElementById('disco');
  const ctx = cv.getContext('2d');
  const strobe = document.getElementById('strobe');
  const RES = 0.5; // halbe Auflösung reicht für weiches Licht und spart Leistung

  // --- Skyline (wird bei jeder Größenänderung neu gebaut) ---
  let skyline = [];
  function buildSkyline() {
    const w = cv.width, h = cv.height;
    skyline = [];
    let x = -4;
    while (x < w + 4) {
      const bw = Math.max(18, w * (0.07 + Math.random() * 0.09));
      const tall = Math.random() < 0.3;
      const bh = h * (tall ? 0.13 + Math.random() * 0.06 : 0.06 + Math.random() * 0.06);
      const roof = Math.random() < 0.3 ? 'antenna' : Math.random() < 0.3 ? 'step' : 'flat';
      const cols = Math.max(2, Math.floor(bw / 9)), rows = Math.max(2, Math.floor(bh / 11));
      const wins = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        wins.push({ c, r, th: Math.random(), on: 0, tint: Math.floor(Math.random() * WINDOW.length) });
      }
      skyline.push({ x, w: bw, h: bh, roof, cols, rows, wins });
      x += bw + Math.random() * 4;
    }
  }
  function size() { cv.width = Math.ceil(innerWidth * RES); cv.height = Math.ceil(innerHeight * RES); buildSkyline(); }
  addEventListener('resize', size); size();

  let amount = 0, t = 0, lastBeats = 0, dir = 1, colorShift = 0, strobeVal = 0, lastStrobe = 0, bounce = 0;
  const beams = [0.12, 0.5, 0.88].map((x, i) => ({ x, ph: i * 2.1, speed: 0.5 + i * 0.12, ci: i }));
  const phones = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), ph: Math.random() * 6.28, blue: Math.random() < 0.6 }));
  let bassWaves = [], splats = [];

  function newSplat(w, h) {
    // eher an den Rändern, damit die Karte in der Mitte frei bleibt
    const side = Math.random() < 0.5 ? 0 : 1;
    const x = side ? w * (0.72 + Math.random() * 0.24) : w * (0.04 + Math.random() * 0.24);
    const y = h * (0.12 + Math.random() * 0.5);
    const blobs = Array.from({ length: 6 + Math.floor(Math.random() * 4) }, () => ({
      a: Math.random() * 6.28, d: 0.4 + Math.random() * 1.3, r: 0.12 + Math.random() * 0.22
    }));
    const drips = Array.from({ length: 2 + Math.floor(Math.random() * 3) }, () => ({
      dx: (Math.random() - 0.5) * 1.2, len: 0.8 + Math.random() * 2.2, wd: 0.08 + Math.random() * 0.08
    }));
    return { x, y, r: Math.min(w, h) * (0.035 + Math.random() * 0.035), age: 0, life: 1.8, color: STREET[(colorShift + Math.floor(Math.random() * 3)) % STREET.length], blobs, drips };
  }

  Fx.onFrame((dt, now) => {
    if (S.reduced) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      cv.dataset.clear = '1';
      bassWaves = []; splats = []; amount = 0; strobeVal = 0;
      lastBeats = S.beats;
      strobe.style.opacity = '0';
      return;
    }
    if (S.frozen) return; // Pause: Lichter bleiben stehen
    const want = !S.reduced && S.mode === 'party' && Fx.Beat.playing ? 1 : 0;
    amount += (want - amount) * Math.min(1, dt * (want ? 2.5 : 4));
    if (amount < 0.01) {
      if (cv.dataset.clear !== '1') { ctx.clearRect(0, 0, cv.width, cv.height); cv.dataset.clear = '1'; }
      strobe.style.opacity = '0';
      bassWaves = []; splats = [];
      return;
    }
    cv.dataset.clear = '0';
    t += dt;
    const w = cv.width, h = cv.height;

    // Auf jeden neuen Schlag reagieren
    if (S.beats !== lastBeats) {
      const n = S.beats - lastBeats; lastBeats = S.beats;
      colorShift += n;
      bounce = 1;
      bassWaves.push({ age: 0, color: S.beats % 2 ? '255,177,43' : '255,64,88' });
      if (bassWaves.length > 4) bassWaves.shift();
      if (S.beats % 8 === 0) dir *= -1; // alle 8 Schläge Schwenkrichtung wechseln
      // Fenster: einige gehen an, andere aus
      skyline.forEach((b) => b.wins.forEach((win) => { if (Math.random() < 0.18) win.th = Math.random(); }));
      // Farbspritzer auf jedem zweiten kräftigen Schlag
      if (S.beats % 2 === 0) { splats.push(newSplat(w, h)); if (splats.length > 5) splats.shift(); }
      if (S.bass > 0.8 && S.level > 0.55 && now - lastStrobe > 450) { strobeVal = 0.12; lastStrobe = now; }
    }
    bounce *= Math.pow(0.02, dt);

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen';

    // --- Bühnenscheinwerfer ---
    const beamAlpha = amount * (0.06 + S.mid * 0.12 + S.pulse * 0.18);
    beams.forEach((b) => {
      const ox = b.x * w, oy = -h * 0.04;
      const ang = Math.PI / 2 + Math.sin(t * b.speed * dir + b.ph) * 0.5;
      const half = 0.04 + S.bass * 0.035;
      const L = h * 1.3;
      const c = LAMP[(b.ci + colorShift) % LAMP.length];
      const x1 = ox + Math.cos(ang - half) * L, y1 = oy + Math.sin(ang - half) * L;
      const x2 = ox + Math.cos(ang + half) * L, y2 = oy + Math.sin(ang + half) * L;
      const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * L, oy + Math.sin(ang) * L);
      g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${beamAlpha})`);
      g.addColorStop(0.6, `rgba(${c[0]},${c[1]},${c[2]},${beamAlpha * 0.3})`);
      g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fill();
      const rg = ctx.createRadialGradient(ox, oy + 4, 0, ox, oy + 4, 24 + S.pulse * 12);
      rg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${amount * (0.4 + S.pulse * 0.45)})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg; ctx.fillRect(ox - 50, oy - 50, 100, 100);
    });

    // --- Graffiti-Farbspritzer ---
    splats = splats.filter((s) => {
      s.age += dt;
      if (s.age >= s.life) return false;
      const grow = Math.min(1, s.age / 0.08);                  // klatscht schnell an die Wand
      const fade = s.age < 0.9 ? 1 : 1 - (s.age - 0.9) / (s.life - 0.9);
      const a = amount * fade * 0.55;
      const [r, g, b] = s.color;
      ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
      const R = s.r * grow;
      ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, 6.283); ctx.fill();
      s.blobs.forEach((bl) => {
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(bl.a) * R * bl.d, s.y + Math.sin(bl.a) * R * bl.d, R * bl.r * 1.6, 0, 6.283);
        ctx.fill();
      });
      // Laufnasen wachsen langsam nach unten
      const run = Math.min(1, s.age / 1.2);
      s.drips.forEach((d) => {
        const dx = s.x + d.dx * R, len = R * d.len * run, wd = Math.max(1, R * d.wd);
        ctx.fillRect(dx - wd / 2, s.y, wd, R * 0.6 + len);
        ctx.beginPath(); ctx.arc(dx, s.y + R * 0.6 + len, wd * 0.8, 0, 6.283); ctx.fill();
      });
      return true;
    });

    // --- Basswellen aus den Boxen ---
    bassWaves = bassWaves.filter((wave) => {
      wave.age += dt;
      if (wave.age >= 1.2) return false;
      const progress = wave.age / 1.2;
      ctx.strokeStyle = `rgba(${wave.color},${amount * (1 - progress) * 0.22})`;
      ctx.lineWidth = 1.5;
      [0.02, 0.98].forEach((sx) => { // zwei Boxen in den unteren Ecken
        ctx.beginPath();
        ctx.arc(w * sx, h * 1.02, Math.min(w, h) * (0.05 + progress * 0.55), Math.PI, Math.PI * 2);
        ctx.stroke();
      });
      return true;
    });

    // --- Neon-Skyline mit Fenstern ---
    const base = h;
    const lit = 0.15 + S.level * 0.55;            // lauter = mehr Fenster an
    const lineA = amount * (0.25 + S.mid * 0.3 + S.pulse * 0.25);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = `rgba(63,215,237,${lineA})`;
    ctx.beginPath();
    skyline.forEach((b) => {
      const top = base - b.h;
      ctx.moveTo(b.x, base); ctx.lineTo(b.x, top);
      if (b.roof === 'step') { ctx.lineTo(b.x + b.w * 0.3, top); ctx.lineTo(b.x + b.w * 0.3, top - h * 0.02); ctx.lineTo(b.x + b.w * 0.7, top - h * 0.02); ctx.lineTo(b.x + b.w * 0.7, top); }
      ctx.lineTo(b.x + b.w, top); ctx.lineTo(b.x + b.w, base);
      if (b.roof === 'antenna') { ctx.moveTo(b.x + b.w * 0.6, top); ctx.lineTo(b.x + b.w * 0.6, top - h * 0.035); ctx.moveTo(b.x + b.w * 0.5, top - h * 0.025); ctx.lineTo(b.x + b.w * 0.7, top - h * 0.025); }
    });
    ctx.stroke();
    skyline.forEach((b) => {
      const top = base - b.h;
      const cw = b.w / b.cols, rh = b.h / (b.rows + 0.5);
      b.wins.forEach((win) => {
        const target = win.th < lit ? 1 : 0;
        win.on += (target - win.on) * Math.min(1, dt * 10);
        if (win.on < 0.05) return;
        const c = WINDOW[win.tint];
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${amount * win.on * 0.55})`;
        ctx.fillRect(b.x + win.c * cw + cw * 0.25, top + rh * 0.5 + win.r * rh, cw * 0.5, rh * 0.45);
      });
      // Antennen-Lämpchen blinkt im Takt
      if (b.roof === 'antenna') {
        ctx.fillStyle = `rgba(255,64,88,${amount * (0.3 + S.pulse * 0.7)})`;
        ctx.beginPath(); ctx.arc(b.x + b.w * 0.6, top - h * 0.037, 1.6 + S.pulse * 1.5, 0, 6.283); ctx.fill();
      }
    });

    // --- Handylichter der Crowd ---
    const sway = Math.sin(t * 2.2) * 0.5 + bounce * 0.5;
    phones.forEach((p) => {
      const x = p.x * w + Math.sin(t * 1.6 + p.ph) * w * 0.012 * (1 + sway);
      const y = h * (0.9 + p.y * 0.08) - bounce * h * 0.008;
      const flick = 0.35 + 0.35 * Math.sin(t * 3 + p.ph) + S.hat * 0.4;
      const c = p.blue ? [200, 230, 255] : [255, 220, 150];
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${amount * Math.min(1, flick) * 0.8})`;
      ctx.beginPath(); ctx.arc(x, y, 1.2 + S.hat * 0.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${amount * Math.min(1, flick) * 0.15})`;
      ctx.beginPath(); ctx.arc(x, y, 4 + S.pulse * 2, 0, 6.283); ctx.fill();
    });

    // --- Kamerablitz ---
    strobeVal *= 0.78;
    strobe.style.opacity = (strobeVal * amount).toFixed(3);
  });
})();

// Disco-Effekte hinter dem Spiel, gesteuert von der Musik:
//  - Scheinwerfer schwenken von oben (Helligkeit = Mitten, Breite = Bass, Farbwechsel auf jedem Schlag)
//  - Discokugel-Lichtpunkte wandern über den Bildschirm (Funkeln = Höhen, Tempo = Lautstärke)
//  - Laser-Fächer aus den unteren Ecken blitzen auf den Hi-Hats auf
//  - kurze helle Blitze auf besonders starken Bass-Schlägen (max. ~2 pro Sekunde)
// Nur während ein Lied läuft. Bei "Weniger Animationen" komplett aus.
(function () {
  const Fx = window.Fx, S = Fx.state;
  const COLORS = window.RUSHIT_COLORS, KEYS = window.RUSHIT_COLOR_KEYS;
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const COLS = KEYS.map((k) => hex2rgb(COLORS[k].glow)).concat([[255, 40, 200], [40, 220, 255], [255, 230, 40], [120, 255, 120]]);
  const LASER = [[60, 255, 120], [255, 40, 200], [40, 220, 255], [255, 230, 40]];

  const cv = document.getElementById('disco');
  const ctx = cv.getContext('2d');
  const strobe = document.getElementById('strobe');
  const RES = 0.5; // halbe Auflösung reicht für weiches Licht und spart Leistung
  function size() { cv.width = Math.ceil(innerWidth * RES); cv.height = Math.ceil(innerHeight * RES); }
  addEventListener('resize', size); size();

  let amount = 0, t = 0, lastBeats = 0, dir = 1, colorShift = 0, strobeVal = 0, lastStrobe = 0;
  const beams = [0.08, 0.36, 0.64, 0.92].map((x, i) => ({ x, ph: i * 1.7, speed: 0.6 + i * 0.15, ci: i * 3 }));
  const spots = Array.from({ length: 70 }, () => ({ th: Math.random() * Math.PI * 2, ph: (Math.random() - 0.5) * 2.4, s: 0.6 + Math.random() * 0.9, tint: Math.floor(Math.random() * COLS.length) }));
  let ballRot = 0;

  Fx.onFrame((dt, now) => {
    if (S.frozen) return; // Pause: Lichter bleiben stehen
    const want = !S.reduced && S.mode === 'party' && Fx.Beat.playing ? 1 : 0;
    amount += (want - amount) * Math.min(1, dt * (want ? 2.5 : 4));
    if (amount < 0.01) {
      if (cv.dataset.clear !== '1') { ctx.clearRect(0, 0, cv.width, cv.height); cv.dataset.clear = '1'; }
      strobe.style.opacity = '0';
      return;
    }
    cv.dataset.clear = '0';
    t += dt;

    // Auf jeden neuen Schlag reagieren
    if (S.beats !== lastBeats) {
      const n = S.beats - lastBeats; lastBeats = S.beats;
      colorShift += n;
      if (S.beats % 8 === 0) dir *= -1; // alle 8 Schläge Schwenkrichtung wechseln
      if (S.bass > 0.8 && S.level > 0.55 && now - lastStrobe > 450) { strobeVal = 0.14; lastStrobe = now; }
    }

    const w = cv.width, h = cv.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen';

    // --- Scheinwerfer ---
    const beamAlpha = amount * (0.07 + S.mid * 0.13 + S.pulse * 0.2);
    beams.forEach((b, i) => {
      const ox = b.x * w, oy = -h * 0.04;
      const ang = Math.PI / 2 + Math.sin(t * b.speed * dir + b.ph) * 0.6;     // um "nach unten" schwenken
      const half = 0.035 + S.bass * 0.03;                                      // Bass macht den Kegel breiter
      const L = h * 1.35;
      const c = COLS[(b.ci + colorShift) % COLS.length];
      const x1 = ox + Math.cos(ang - half) * L, y1 = oy + Math.sin(ang - half) * L;
      const x2 = ox + Math.cos(ang + half) * L, y2 = oy + Math.sin(ang + half) * L;
      const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(ang) * L, oy + Math.sin(ang) * L);
      g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${beamAlpha})`);
      g.addColorStop(0.55, `rgba(${c[0]},${c[1]},${c[2]},${beamAlpha * 0.35})`);
      g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fill();
      // heller Lampenkopf
      const rg = ctx.createRadialGradient(ox, oy + 4, 0, ox, oy + 4, 26 + S.pulse * 14);
      rg.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${amount * (0.45 + S.pulse * 0.5)})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg; ctx.fillRect(ox - 50, oy - 50, 100, 100);
    });

    // --- Discokugel-Lichtpunkte ---
    ballRot += dt * (0.25 + S.level * 0.55) * dir;
    const cx = w / 2, cy = h * 0.45;
    const twinkle = 0.25 + S.high * 0.6 + S.hat * 0.3;
    spots.forEach((p) => {
      const a = p.th + ballRot;
      const front = Math.sin(a);
      if (front <= 0) return;
      const x = cx + Math.cos(a) * Math.cos(p.ph) * w * 0.75;
      const y = cy + Math.sin(p.ph) * h * 0.55;
      const r = (1.4 + p.s * 2.2) * (1 + S.hat * 0.6);
      const c = p.tint % 3 === 0 ? COLS[(p.tint + colorShift) % COLS.length] : [255, 255, 255];
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${amount * twinkle * front})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    });

    // --- Laser aus den unteren Ecken (auf den Hi-Hats) ---
    const laserA = amount * S.hat * (0.25 + S.high * 0.6);
    if (laserA > 0.02) {
      const lc = LASER[colorShift % LASER.length];
      ctx.strokeStyle = `rgba(${lc[0]},${lc[1]},${lc[2]},${laserA})`;
      ctx.lineWidth = 1.6;
      const sweep = Math.sin(t * 1.7) * 0.35;
      [[0, h, -1], [w, h, 1]].forEach(([lx, ly, side]) => {
        for (let k = 0; k < 6; k++) {
          const ang = -Math.PI / 2 + side * (0.15 + k * 0.13) + sweep * side;
          ctx.beginPath(); ctx.moveTo(lx, ly);
          ctx.lineTo(lx + Math.cos(ang) * h * 1.4, ly + Math.sin(ang) * h * 1.4);
          ctx.stroke();
        }
      });
    }

    // --- Blitz ---
    strobeVal *= 0.78;
    strobe.style.opacity = (strobeVal * amount).toFixed(3);
  });
})();

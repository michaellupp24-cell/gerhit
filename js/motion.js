// GERHIT – Bewegungs-Bausteine: Hauptmenü, Knöpfe, Fenster, Bildschirmwechsel, Spielerwechsel, Siegerehrung.
// Der Spielablauf selbst steht in app.js, gezeichnete Effekte (Funken, Licht) in fx.js.
(function () {
  const $ = (id) => document.getElementById(id);
  const gsap = window.gsap, Fx = window.Fx, S = Fx.state, COLORS = window.RUSHIT_COLORS;
  const off = () => S.reduced;
  const D = (s) => (S.reduced ? s * 0.35 : s);
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

  // ================= Licht über dem Hintergrund =================
  const flash = $('flash'), dimEl = $('dim');
  function pulse(color, strength = 0.5) { // weicher Lichtimpuls vom Bildrand
    flash.style.setProperty('--fc', color);
    gsap.killTweensOf(flash);
    gsap.timeline().to(flash, { opacity: off() ? strength * 0.4 : strength, duration: 0.22, ease: 'sine.out' }).to(flash, { opacity: 0, duration: D(0.8), ease: 'sine.inOut' });
  }
  function dim(v, dur = 0.15) { gsap.to(dimEl, { opacity: v, duration: dur, ease: 'power1.inOut', overwrite: true }); }

  // ================= Bildschirmwechsel =================
  // Alter Bildschirm gleitet weg, neuer kommt aus derselben Richtung; der Hintergrund zieht leicht mit.
  function swap(prev, next, dir, stillCurrent) {
    next.classList.add('active'); next.style.pointerEvents = '';
    prev.style.pointerEvents = 'none'; // der gehende Bildschirm fängt keine Klicks mehr ab
    Fx.nudge(-dir * 26);
    const x = off() ? 0 : dir * 46, d = D(380);
    const out = prev.animate([{ opacity: 1, translate: '0 0', scale: 1 }, { opacity: 0, translate: `${-x}px 0`, scale: 0.95 }], { duration: d * 0.75, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
    out.onfinish = () => { if (!stillCurrent(prev)) prev.classList.remove('active'); out.cancel(); };
    next.getAnimations().forEach((a) => a.cancel());
    next.animate([{ opacity: 0, translate: `${x}px 0`, scale: 0.97 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: d * 1.3, delay: d * 0.35, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
  }

  // ================= Knöpfe =================
  // Elastische Verformung + Neonfunken in der Knopffarbe. "scale/rotate" statt transform -> kein Streit mit GSAP.
  const SQUASH = { scale: ['1 1', '1.05 .86', '.96 1.07', '1.02 .98', '1 1'] };
  const SPECIAL = { // eigene Handschrift für einzelne Knöpfe
    btnSettings2: { rotate: ['0deg', '-25deg', '190deg', '180deg'], scale: ['1', '.85', '1.1', '1'] },
    btnHome: { rotate: ['0deg', '-18deg', '16deg', '-8deg', '0deg'], scale: ['1', '.85', '1.08', '1', '1'] },
    btnHow: { translate: ['0 0', '0 3px', '0 -9px', '0 0'], rotate: ['0deg', '0deg', '14deg', '0deg'] },
    btnPremium: { rotate: ['0deg', '-14deg', '14deg', '-7deg', '0deg'], scale: ['1', '1.18', '1.12', '1.04', '1'] },
    btnPlayersBack: { translate: ['0 0', '-9px 0', '3px 0', '0 0'] },
    btnReplay: { scale: ['1 1', '1.05 .86', '.96 1.07', '1 1'], rotate: ['0deg', '-4deg', '2deg', '0deg'] },
    btnNext: { translate: ['0 0', '-5px 0', '9px 0', '0 0'], scale: ['1 1', '.97 1.03', '1.04 .95', '1 1'] },
    btnVoteUp: { translate: ['0 0', '0 4px', '0 -12px', '0 0'], rotate: ['0deg', '8deg', '-14deg', '0deg'] },
    btnVoteDown: { translate: ['0 0', '0 -4px', '0 10px', '0 0'], rotate: ['0deg', '-8deg', '12deg', '0deg'] }
  };
  const BIG = ['btnStart', 'btnGo', 'btnReveal', 'btnReshuffle'];
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button, .switch-row, .apple-link');
    if (!b || b.disabled || e.button > 0 || b.classList.contains('tl-slot')) return;
    const flat = b.matches('.switch-row, .deck-card');
    if (!flat) b.animate(off() ? { scale: ['1', '.95', '1'] } : SPECIAL[b.id] || SQUASH, { duration: off() ? 160 : 440, easing: 'ease-out' });
    if (off() || flat) return;
    const gc = getComputedStyle(b).getPropertyValue('--gc').trim(), col = /^#[0-9a-f]{6}$/i.test(gc) ? gc : '#ffb12b', big = BIG.includes(b.id);
    Fx.burst(e.clientX, e.clientY, { n: big ? 20 : 8, cols: [col, col, '#ffffff'], speed: big ? 280 : 150, size: big ? 5 : 4, life: 0.55 });
  }, true);

  // ================= Fenster weich schließen =================
  // Öffnen macht das CSS (Animation beim Einblenden). Beim Schließen setzt der Code überall nur hidden = true;
  // hier bleibt das Fenster dafür kurz sichtbar und blendet aus.
  const watcher = new MutationObserver((list) => list.forEach(({ target: m, oldValue }) => {
    if (!m.hidden) return m.classList.remove('closing');
    if (oldValue !== null) return; // war schon zu
    m.classList.add('closing');
    clearTimeout(m._close); m._close = setTimeout(() => m.classList.remove('closing'), off() ? 90 : 220);
  }));
  document.querySelectorAll('.modal').forEach((m) => watcher.observe(m, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true }));

  // ================= Logo zerlegen =================
  // Jeder Buchstabe, der Blitz und die Krone werden eigene kleine Bilder. Die Leucht-Filter rechnet der Browser
  // dadurch nur einmal; bewegt wird danach nur noch mit transform auf dem Grafikchip.
  const NS = 'http://www.w3.org/2000/svg', GROUP = 'rotate(-4 500 230) skewX(-6)'; // Schräglage wie in logo.svg
  const place = (x, y) => { // Punkt im Logo -> Lage nach der Schrägstellung
    const x1 = x + Math.tan(-6 * Math.PI / 180) * y - 500, y1 = y - 230, a = -4 * Math.PI / 180;
    return [500 + x1 * Math.cos(a) - y1 * Math.sin(a), 230 + x1 * Math.sin(a) + y1 * Math.cos(a)];
  };
  function piece(logo, inner, cx, cy, w, h, cls) {
    const s = document.createElementNS(NS, 'svg'), [px, py] = place(cx, cy);
    s.setAttribute('viewBox', `${px - w / 2} ${py - h / 2} ${w} ${h}`); s.setAttribute('class', `lg ${cls || ''}`); s.setAttribute('aria-hidden', 'true');
    s.style.cssText = `left:${(px - w / 2) / 10}%;top:${(py - h / 2) / 4.6}%;width:${w / 10}%`;
    s.innerHTML = `<g transform="${GROUP}">${inner}</g>`;
    logo.appendChild(s); return s;
  }
  function splitLogo(logo) {
    const svg = logo.querySelector('svg'), word = svg && svg.querySelector('#word');
    if (!word) return null;
    const texts = [...word.querySelectorAll('text')].map((t) => ({ c: t.textContent, x: +t.getAttribute('x'), y: +t.getAttribute('y') }));
    const take = (id) => { const g = svg.querySelector(id), h = g ? g.outerHTML : ''; if (g) g.remove(); return h; };
    const bolt = take('#boltWrap'), crown = take('#crownWrap');
    svg.querySelectorAll('use[href="#word"], [clip-path="url(#wordClip)"]').forEach((n) => { if (!n.closest('clipPath')) n.remove(); });
    const T = (t, attr) => `<text class="L" x="${t.x}" y="${t.y}" ${attr}>${t.c}</text>`;
    const backs = texts.map((t) => piece(logo, `${T(t, 'fill="#ff2bd6" filter="url(#glow)" opacity=".75" transform="translate(6 10)"')}${T(t, 'fill="#22d3ff" filter="url(#glow)" opacity=".55" transform="translate(-6 -6)"')}
      <g fill="#2a0a52" stroke="#12002a" stroke-width="26" stroke-linejoin="round" paint-order="stroke">${[[14, 16], [10, 12], [6, 8]].map(([a, b]) => T(t, `transform="translate(${a} ${b})"`)).join('')}</g>
      ${T(t, 'fill="none" stroke="#12002a" stroke-width="26" stroke-linejoin="round"')}`, t.x, 220, 300, 300));
    const fronts = texts.map((t, i) => piece(logo, `<clipPath id="lc${i}">${T(t, '')}</clipPath>${T(t, 'fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"')}${T(t, 'fill="url(#fill)"')}
      <g clip-path="url(#lc${i})"><rect x="0" y="60" width="1000" height="260" fill="url(#gloss)"/></g>`, t.x, 220, 300, 300));
    // Lichtreflex: filterfreie Kopie der Buchstaben mit wanderndem Verlauf
    const shine = document.createElementNS(NS, 'svg');
    shine.setAttribute('viewBox', '0 0 1000 460'); shine.setAttribute('class', 'logo-shine'); shine.setAttribute('aria-hidden', 'true');
    shine.innerHTML = `<defs><linearGradient id="shineG" gradientUnits="userSpaceOnUse" x1="-300" y1="0" x2="-80" y2="60"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><g transform="${GROUP}" fill="url(#shineG)">${texts.map((t) => T(t, '')).join('')}</g>`;
    logo.appendChild(shine);
    return { n: texts.length, backs, fronts, shine, bolt: bolt && piece(logo, bolt, 548, 92, 160, 220), crown: crown && piece(logo, crown, 100, 92, 220, 200) };
  }

  // ================= Hauptmenü =================
  let menu = [], menuOn = true;
  function runMenu(on) { menuOn = on; menu.forEach((a) => a.paused(!on || off())); }
  function startMenu() {
    const logo = $('logo'), L = splitLogo(logo);
    const deck = document.querySelector('.start-deck'), minis = gsap.utils.toArray('.start-deck .mini-card'), top = minis[minis.length - 1], mid = (minis.length - 1) / 2;
    const paused = { paused: true };
    menu = [];
    if (L) {
      const all = L.backs.concat(L.fronts), n = (i) => i % L.n, each = (s) => (i) => n(i) * s;
      const tilt = L.backs.map(() => gsap.utils.random(-35, 35));
      // Buchstaben springen federnd und zeitversetzt an ihren Platz …
      gsap.fromTo(all, { y: (i) => (n(i) % 2 ? 150 : -170), scale: 0.4, rotation: (i) => tilt[n(i)] }, { y: 0, scale: 1, rotation: 0, duration: D(1.1), ease: 'elastic.out(1, 0.55)', delay: each(D(0.085)) });
      gsap.fromTo(all, { opacity: 0 }, { opacity: 1, duration: D(0.2), delay: each(D(0.085)) });
      // … danach schlägt der Blitz von oben ein, der Schriftzug zuckt zusammen
      const hit = D(1.05);
      if (L.bolt) gsap.timeline({ delay: hit }).fromTo(L.bolt, { y: -220, scale: 1.9, opacity: 0, rotation: -14 }, { y: 0, scale: 1, opacity: 1, rotation: 0, duration: D(0.2), ease: 'power4.in' })
        .fromTo(L.bolt, { scaleY: 0.7, scaleX: 1.35 }, { scaleY: 1, scaleX: 1, duration: D(0.7), ease: 'elastic.out(1.2, 0.35)' });
      gsap.delayedCall(hit + D(0.2), () => {
        if (!menuOn) return;
        const c = L.bolt ? center(L.bolt) : center(logo);
        Fx.burst(c.x, c.y, { n: 34, speed: 380, cols: ['#ffd83d', '#ffffff', '#3fd7ed', '#ff4058'], size: 6, life: 0.9 }); Fx.wave(c.x, c.y, '#ffb12b', 0.45, 0.6);
        if (!off()) gsap.fromTo(all, { y: (i) => (n(i) === 2 || n(i) === 3 ? 10 : 5) }, { y: 0, duration: 0.6, ease: 'elastic.out(1.2, 0.3)' });
      });
      if (L.crown) gsap.fromTo(L.crown, { y: -90, rotation: 40, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: D(0.7), ease: 'bounce.out', delay: hit + D(0.35) });
      const idle = gsap.timeline({ repeat: -1, repeatDelay: 2, delay: 2.4, ...paused });
      idle.set(L.shine, { opacity: 1 }).fromTo('#shineG', { attr: { x1: -300, x2: -80 } }, { attr: { x1: 1050, x2: 1270 }, duration: 1.1, ease: 'power1.inOut' }).set(L.shine, { opacity: 0 })
        .to(all, { y: -9, duration: 0.2, ease: 'power2.out', stagger: (i) => n(i) * 0.07 }, '+=2.2').to(all, { y: 0, duration: 0.5, ease: 'bounce.out', stagger: (i) => n(i) * 0.07 }, '<0.2');
      if (L.bolt) idle.to(L.bolt, { scale: 1.2, duration: 0.14 }, '<0.2').to(L.bolt, { scale: 1, duration: 0.6, ease: 'elastic.out(1.2, 0.4)' });
      menu.push(idle);
    }
    const fan = (k, r) => ({ rotation: (i) => (i - mid) * r, x: (i) => (i - mid) * k });
    gsap.set(minis, { transformOrigin: '50% 100%', ...fan(1.2, 1.4), y: (i) => -i * 2 });
    gsap.from(minis, { y: 60, opacity: 0, duration: D(0.6), ease: 'back.out(1.8)', stagger: 0.05, delay: D(0.35) });
    menu.push(
      gsap.to(logo, { y: 6, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1, ...paused }),
      gsap.to(deck, { y: -9, rotation: 1.2, duration: 2.1, ease: 'sine.inOut', yoyo: true, repeat: -1, ...paused }),
      gsap.timeline({ repeat: -1, repeatDelay: 1.6, delay: 1.6, ...paused })
        .to(minis, { ...fan(17, 10), duration: 0.7, ease: 'back.out(2)', stagger: 0.025 })
        .to(minis, { ...fan(1.2, 1.4), duration: 0.6, ease: 'power2.inOut' }, '+=0.9')
        // oberste Karte hebt sich kurz an, als wollte sie gezogen werden
        .to(top, { y: -36, rotation: -7, scale: 1.07, rotationX: 16, transformPerspective: 600, duration: 0.5, ease: 'back.out(1.7)' }, '+=1.1')
        .to(top, { y: -(minis.length - 1) * 2, rotation: mid * 1.4, scale: 1, rotationX: 0, duration: 0.6, ease: 'bounce.out' }, '+=0.45'));
    runMenu(menuOn);
  }

  // ================= Karten-Licht: Glanz und Schatten folgen der Drehung =================
  const shadow = $('cardShadow'), gloss = [...document.querySelectorAll('#activeCard .gloss')];
  function cardLight(deg, lift = 0) {
    const c = Math.cos(deg * Math.PI / 180), s = Math.abs(Math.sin(deg * Math.PI / 180));
    gloss.forEach((g) => { g.style.transform = `translateX(${(c * 90).toFixed(1)}%)`; g.style.opacity = Math.min(1, s * 1.5).toFixed(2); });
    shadow.style.transform = `translateY(${(lift * 22).toFixed(1)}px) scale(${((0.3 + 0.7 * Math.abs(c)) * (1 + lift * 0.12)).toFixed(3)},${(1 - lift * 0.15).toFixed(3)})`;
    shadow.style.opacity = (0.75 - lift * 0.35).toFixed(2);
  }
  // Farbiger Lichtring hinter der Karte
  function ring(color) {
    const el = $('burstRing'); el.style.setProperty('--rc', color);
    gsap.fromTo(el, { scale: 0.55, opacity: off() ? 0.4 : 1 }, { scale: off() ? 1.1 : 2.1, opacity: 0, duration: D(0.8), ease: 'power2.out', overwrite: true });
  }

  // ================= Spielerwechsel =================
  const banner = $('turnBanner'), streak = $('lightStreak');
  let turnTl = null;
  function clearTurn() { if (turnTl) { turnTl.kill(); turnTl = null; } gsap.killTweensOf(streak); gsap.set([banner, streak], { opacity: 0 }); }
  // Neonstreifen mit dem Namen zieht durchs Bild, danach läuft Licht vom aktiven Spieler zum Kartenstapel
  function turnChange(text, colorKey, deckEl, big) {
    clearTurn();
    const c = COLORS[colorKey];
    Fx.setAccent(colorKey);
    banner.firstElementChild.textContent = text; banner.style.cssText = `--l:${c.light};--d:${c.dark};--g:${c.glow};opacity:0`;
    streak.style.setProperty('--g', c.glow);
    const tl = turnTl = gsap.timeline({ onComplete: () => { turnTl = null; } });
    tl.call(() => Fx.wave(innerWidth / 2, innerHeight * 0.15, c.glow, 0.4));
    if (big) tl.fromTo(banner, { xPercent: 110, skewX: -18, opacity: 0 }, { xPercent: 0, skewX: -6, opacity: 1, duration: D(0.4), ease: 'back.out(1.4)' })
      .to(banner, { xPercent: -115, skewX: -20, opacity: 0, duration: D(0.32), ease: 'power3.in' }, `+=${off() ? 0.5 : 0.55}`);
    if (off()) return;
    tl.call(() => {
      const chip = document.querySelector('.score-chip.active'); if (!chip || !deckEl.offsetWidth) return;
      const a = center(chip), b = center(deckEl), len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      gsap.set(streak, { left: a.x, top: a.y, rotation: ang, opacity: 1 });
      gsap.timeline().fromTo(streak, { x: 0, y: 0, scaleX: 0.1 }, { x: (b.x - a.x) * 0.5, y: (b.y - a.y) * 0.5, scaleX: len / 200, duration: 0.2, ease: 'power2.in' })
        .to(streak, { x: b.x - a.x, y: b.y - a.y, scaleX: 0.1, opacity: 0, duration: 0.18, ease: 'power2.out' });
      gsap.delayedCall(0.24, () => {
        const top = deckEl.lastElementChild; if (!top || S.screen !== 'game' || $('screenGame').dataset.phase !== 'ready') return;
        Fx.edgeSparks(top.getBoundingClientRect(), [c.glow, c.light, '#ffffff'], 20, 130);
        top.animate({ translate: ['0 0', '0 -16px', '0 0', '0 -5px', '0 0'], rotate: ['0deg', '-3deg', '0deg'] }, { duration: 620, easing: 'ease-out' });
      });
    }, null, big ? '-=0.15' : '+=0.1');
  }

  // Punktestand springt hoch; ab zwei Richtigen in Folge kommt eine Flamme dazu
  function scoreUp(chip, from, to, streakN) {
    if (!chip) return;
    const box = chip.querySelector('.pts'), n = box.firstChild;
    n.nodeValue = from;
    gsap.timeline().to(box, { y: -12, opacity: 0, duration: D(0.16), ease: 'power2.in', onComplete: () => { n.nodeValue = to; } })
      .fromTo(box, { y: 14, opacity: 0, scale: 1.7 }, { y: 0, opacity: 1, scale: 1, duration: D(0.55), ease: 'elastic.out(1.2, 0.45)' });
    const c = center(chip), el = document.createElement('div');
    el.className = 'plus-one'; el.style.cssText = chip.style.cssText; el.textContent = streakN > 1 ? `+1 🔥×${streakN}` : '+1';
    document.body.appendChild(el);
    gsap.set(el, { left: Math.max(50, Math.min(innerWidth - 50, c.x)), top: c.r.bottom + 4, xPercent: -50 });
    gsap.timeline({ onComplete: () => el.remove() }).fromTo(el, { scale: 0.3, opacity: 0 }, { scale: 1 + Math.min(4, streakN - 1) * 0.12, opacity: 1, duration: D(0.35), ease: 'back.out(3)' }).to(el, { y: -20, opacity: 0, duration: D(0.5), delay: 0.7 });
    Fx.burst(c.x, c.y, { n: 10 + streakN * 3, speed: 150 });
  }

  // ================= Siegerehrung =================
  const CUP = 'M30 8H90V14Q108 12 108 30Q108 54 82 58Q76 70 66 73V90H78Q84 90 84 98V102H90Q94 102 94 108V118H26V108Q26 102 30 102H36V98Q36 90 42 90H54V73Q44 70 38 58Q12 54 12 30Q12 12 30 14ZM30 22Q20 22 20 30Q20 44 33 49Q30 38 30 22ZM90 22Q90 38 87 49Q100 44 100 30Q100 22 90 22Z';
  const CROWN = 'M38 7L32 -18L47 -7L60 -25L73 -7L88 -18L82 7Z';
  function buildTrophy() {
    // Echte Dicke: mehrere Ebenen hintereinander im 3D-Raum, vorne und hinten verziert (Krone oben, Mikrofon auf dem Kelch)
    const gold = 'fill="url(#tg)" stroke="#8a4a08" stroke-width="1.5" stroke-linejoin="round"';
    const face = `<path ${gold} fill-rule="evenodd" d="${CUP}"/><path ${gold} d="${CROWN}"/><path d="M37 14Q36 44 47 60" stroke="#fff" stroke-opacity=".75" stroke-width="5" fill="none" stroke-linecap="round"/>
      <g fill="#ff4058"><circle cx="60" cy="0" r="3.4"/><circle cx="46" cy="1.500" r="2.300" fill="#3fd7ed"/><circle cx="74" cy="1.500" r="2.300" fill="#3fd7ed"/></g>
      <g transform="translate(61 37) rotate(28)" stroke="#5a2c04" stroke-width="2" stroke-linejoin="round"><path d="M-4.500 0H4.500L2.800 20H-2.800Z" fill="#2b1a3a"/><circle cy="-7" r="8" fill="#ff4058"/><path d="M-7 -10L6 -2M-3 -14L7.500 -8M-7.500 -4L1 .8" stroke="#ffd98a" stroke-width="1.200" fill="none"/><path d="M-6 0H6" stroke="#ffd98a" stroke-width="2.600"/></g>
      <path d="M36 110H84" stroke="#8a4a08" stroke-width="3" stroke-linecap="round"/>`;
    const layer = (z, inner) => `<svg viewBox="0 -28 120 148" style="transform:translateZ(${z}px)">${inner}</svg>`;
    let html = '<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffb12b"/><stop offset="1" stop-color="#c96a10"/></linearGradient></defs></svg>';
    for (let z = -5; z <= 5; z += 2) html += layer(z, `<g fill="${z % 4 ? '#b8700e' : '#d48c18'}"><path fill-rule="evenodd" d="${CUP}"/><path d="${CROWN}"/></g>`);
    $('trophy').innerHTML = `<div class="trophy-3d">${layer(-6, `<g transform="matrix(-1 0 0 1 120 0)">${face}</g>`)}${html}${layer(6, face)}</div>`;
  }
  let winTl = null;
  const rays = $('rays');
  function stopVictory() {
    if (winTl) { winTl.kill(); winTl = null; }
    Fx.rain(0); dim(0, 0.4);
    gsap.killTweensOf([rays, '#trophy']); if ($('trophy').firstChild) gsap.killTweensOf('.trophy-3d');
    gsap.to(rays, { opacity: 0, duration: 0.3, onComplete: () => { rays.classList.remove('on'); } });
  }
  function victory(colorKey) {
    if (!$('trophy').firstChild) buildTrophy();
    if (winTl) winTl.kill();
    const cup = document.querySelector('.trophy-3d'), tl = winTl = gsap.timeline(), c = COLORS[colorKey], btns = '#screenEnd .btn';
    gsap.killTweensOf([cup, '#trophy', rays]);
    gsap.set(cup, { rotationY: 0, rotationX: 0, scale: 0 }); gsap.set('#trophy', { y: 0 }); gsap.set(rays, { scale: 0, opacity: 0 });
    gsap.set(['#endTitle .w1', '#endTitle .winner', '#endText', '#ranking li', btns], { opacity: 0 });
    const spot = () => center($('trophy'));
    dim(0.7, 0.45);
    tl.call(() => { const p = spot(); gsap.set(rays, { left: p.x, top: p.y }); rays.classList.add('on'); }, null, D(0.45))
      .to(rays, { scale: 1, opacity: 1, duration: D(0.9), ease: 'expo.out' }, D(0.5))
      .call(() => dim(0.35, 1), null, D(0.7))
      .to(cup, { scale: 1, duration: D(0.9), ease: 'back.out(1.8)' }, D(0.55))
      .to(cup, { rotationY: 720, duration: D(1.7), ease: 'power3.out' }, D(0.55))
      .call(() => { const p = spot(); Fx.burst(p.x, p.y, { n: 46, speed: 420, size: 7, life: 1.1, cols: ['#ffb12b', '#ffd98a', '#ffffff', c.glow] }); Fx.wave(p.x, p.y, '#ffb12b', 0.6, 1); Fx.confettiBurst(colorKey, 1.2, p); }, null, D(0.95))
      .fromTo('#endTitle .w1', { scale: 0, opacity: 0, rotation: -6 }, { scale: 1, opacity: 1, rotation: 0, duration: D(0.6), ease: 'back.out(2.4)' }, D(1.1))
      .fromTo('#endTitle .winner', { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.75), ease: 'elastic.out(1.1, 0.45)' }, D(1.45))
      .call(() => { pulse(c.glow, 0.45); Fx.rain(Math.round(7 * S.fx.confetti) + 2); Fx.edgeSparks(document.querySelector('#endTitle .winner').getBoundingClientRect(), [c.glow, '#ffb12b'], 30, 240); }, null, D(1.55))
      .fromTo('#endText', { opacity: 0, y: 10 }, { opacity: 0.85, y: 0, duration: D(0.35) }, D(1.8))
      .fromTo([...document.querySelectorAll('#ranking li')].reverse(), { x: -60, opacity: 0, scale: 0.9 }, { x: 0, opacity: 1, scale: 1, duration: D(0.5), ease: 'back.out(1.8)', stagger: D(0.13) }, D(1.95)) // letzter Platz zuerst, Sieger zum Schluss
      .to(btns, { opacity: 1, duration: D(0.4), stagger: 0.08, clearProps: 'opacity' }, D(2.3));
    if (!off()) { // danach ruhig schweben
      tl.to('#trophy', { y: -7, duration: 1.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 2.3)
        .fromTo(cup, { rotationY: 0 }, { keyframes: { rotationY: [0, 24, 0, -24, 0] }, duration: 7, ease: 'none', repeat: -1, immediateRender: false }, 2.35);
    }
  }

  window.Motion = { D, center, pulse, dim, swap, startMenu, runMenu, cardLight, ring, turnChange, clearTurn, scoreUp, victory, stopVictory };
})();

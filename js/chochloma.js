// Eigenes Volkskunst-Muster im Chochloma-Stil (selbst gezeichnet, als SVG).
// Liefert: Kachel für Kartenrücken + Hintergrund, und Zeichenfunktionen für die Partikel.
(function () {
  const C = {
    bg: '#07070a', cherry: '#e0182d', cherryHi: '#ff8a8a', cherryDark: '#8a0010',
    leaf: '#2aa9c9', leafDark: '#0f5f78', leafHi: '#7fe0f0',
    stem: '#3f9b3a', gold: '#f2b632', goldHi: '#ffe08a',
    berry: '#1b2d7a', berryHi: '#5a74d6', flower: '#f7c815', flowerDark: '#e07a10'
  };

  // --- SVG-Bausteine -----------------------------------------------------
  const leaf = (x, y, rot, s = 1) => `
    <g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
      <path d="M0 0 C10 -14 32 -15 46 0 C32 15 10 14 0 0Z" fill="${C.leaf}"/>
      <path d="M0 0 C10 -14 32 -15 46 0 C30 -4 14 -4 0 0Z" fill="${C.leafHi}" opacity=".35"/>
      <path d="M2 0 Q24 -2 44 0" stroke="${C.leafDark}" stroke-width="2" fill="none"/>
      <path d="M14 0 l6 -6 M24 0 l6 -6 M14 0 l6 6 M24 0 l6 6" stroke="${C.leafDark}" stroke-width="1.2"/>
    </g>`;

  const cherry = (x, y, r = 9) => `
    <g transform="translate(${x} ${y})">
      <circle r="${r}" fill="${C.cherry}"/>
      <circle r="${r}" fill="url(#chShade)"/>
      <ellipse cx="${-r * .35}" cy="${-r * .4}" rx="${r * .32}" ry="${r * .2}" fill="${C.cherryHi}" opacity=".9" transform="rotate(-30 ${-r * .35} ${-r * .4})"/>
      <circle cx="${r * .2}" cy="${-r * .85}" r="1.3" fill="${C.cherryDark}"/>
    </g>`;

  const cherryPair = (x, y, rot) => `
    <g transform="translate(${x} ${y}) rotate(${rot})">
      <path d="M0 -26 Q-4 -10 -10 2 M0 -26 Q6 -8 9 4" stroke="${C.stem}" stroke-width="2" fill="none"/>
      ${cherry(-10, 8)}${cherry(9, 10, 8.5)}
    </g>`;

  const berries = (x, y, s = 1) => {
    const pts = [[0, 0], [7, -3], [3, 6], [-6, 5], [-4, -6], [9, 5]];
    return `<g transform="translate(${x} ${y}) scale(${s})">${pts.map(([a, b]) =>
      `<circle cx="${a}" cy="${b}" r="4.3" fill="${C.berry}"/><circle cx="${a - 1.3}" cy="${b - 1.4}" r="1.3" fill="${C.berryHi}"/>`).join('')}</g>`;
  };

  const flower = (x, y, rot) => `
    <g transform="translate(${x} ${y}) rotate(${rot})">
      <path d="M0 0 C-10 -4 -12 -18 -6 -24 C-4 -18 -1 -18 0 -24 C1 -18 4 -18 6 -24 C12 -18 10 -4 0 0Z" fill="${C.flower}" stroke="${C.flowerDark}" stroke-width="1.4"/>
      <path d="M0 0 L0 10" stroke="${C.stem}" stroke-width="2"/>
    </g>`;

  const curl = (x, y, rot, s = 1) => `
    <path transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"
      d="M0 0 C8 -10 22 -8 22 2 C22 10 12 12 9 6 C7 2 12 -1 14 3"
      stroke="${C.gold}" stroke-width="2" fill="none" stroke-linecap="round"/>`;

  const dots = (list) => list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r || 2.4}" fill="${C.gold}"/>`).join('');

  // --- Kachel (240 x 240), nahtlos wiederholbar ---------------------------
  function tileSVG() {
    const vine = `
      <path d="M-10 60 C40 20 80 110 130 70 S210 20 250 60" stroke="${C.stem}" stroke-width="3" fill="none"/>
      <path d="M-10 190 C30 150 90 230 140 190 S220 150 250 190" stroke="${C.stem}" stroke-width="3" fill="none"/>
      <path d="M60 -10 C30 40 110 80 70 130 S40 210 60 250" stroke="${C.stem}" stroke-width="2" fill="none" opacity=".75"/>`;
    const body = [
      vine,
      leaf(10, 52, -30), leaf(96, 92, 20, .9), leaf(150, 64, -150, .95), leaf(210, 40, -40, .8),
      leaf(30, 186, 30, .9), leaf(118, 200, -20), leaf(176, 176, 160, .85), leaf(60, 128, 100, .7),
      cherryPair(62, 46, -10), cherryPair(186, 92, 15), cherryPair(146, 160, -20), cherryPair(14, 140, 25), cherryPair(222, 210, -5),
      berries(120, 28), berries(30, 232, .9), berries(200, 140, .85), berries(92, 160, .8),
      flower(232, 120, 30), flower(84, 222, -25), flower(168, 228, 10), flower(6, 100, -40),
      curl(160, 112, 0), curl(40, 98, 160, .9), curl(100, 8, 30, .8), curl(196, 232, -60, .8),
      dots([[48, 20], [84, 30], [140, 104], [170, 20], [226, 76], [20, 170], [100, 182], [130, 236], [186, 206], [236, 164], [74, 78], [210, 112]])
    ].join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
      <defs><radialGradient id="chShade" cx="35%" cy="30%" r="75%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>
      <rect width="240" height="240" fill="${C.bg}"/>${body}</svg>`;
  }

  const tileURL = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tileSVG()) + '")';
  document.documentElement.style.setProperty('--chochloma', tileURL);

  // --- Einzelne Motive als Bilder für die Canvas-Partikel -----------------
  const wrap = (inner, w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-w / 2} ${-h / 2} ${w} ${h}">
    <defs><radialGradient id="chShade" cx="35%" cy="30%" r="75%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>${inner}</svg>`;
  const note = (glyph, color) => `<text x="0" y="12" font-size="40" text-anchor="middle" fill="${color}" font-family="Arial, sans-serif" font-weight="bold">${glyph}</text>`;

  const motifSVGs = {
    cherry: wrap(cherryPair(0, 4, 0), 50, 50),
    leaf: wrap(leaf(-23, 0, 0), 50, 34),
    berries: wrap(berries(0, 0, 1.4), 40, 40),
    flower: wrap(flower(0, 10, 0), 30, 40),
    curl: wrap(curl(-11, 2, 0), 30, 24),
    note1: wrap(note('♪', C.goldHi), 40, 44),
    note2: wrap(note('♫', C.leafHi), 44, 44),
    note3: wrap(note('♪', C.cherryHi), 40, 44)
  };

  const motifs = {};
  for (const [k, svg] of Object.entries(motifSVGs)) {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    motifs[k] = img;
  }

  window.Chochloma = { colors: C, motifs, tileSVG };
})();

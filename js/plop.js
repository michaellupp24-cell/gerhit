// GERMAN HIT – kurzer 808-Kick mit Hi-Hat-Klick beim Drücken auf Knöpfe und Karten (wird erzeugt, keine Tondatei)
(function () {
  let ctx = null;
  function plop() {
    if (localStorage.getItem('germanhit.sound') === '0') return; // in den Einstellungen abgeschaltet
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
      // 808-Kick: Ton fällt schnell nach unten
      osc.type = 'sine';
      osc.frequency.setValueAtTime(170, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.4, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.17);
      // kurzer Hi-Hat-Klick obendrauf (gefiltertes Rauschen)
      const n = Math.floor(ctx.sampleRate * 0.03), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), hg = ctx.createGain();
      src.buffer = buf; hp.type = 'highpass'; hp.frequency.value = 7000; hg.gain.value = 0.12;
      src.connect(hp).connect(hg).connect(ctx.destination);
      src.start(t);
    } catch (e) { /* ohne Web Audio bleibt es still */ }
  }
  // In der Fang-Phase, damit es auch klingt, wenn ein Knopf sich dabei selbst ersetzt
  document.addEventListener('click', (e) => {
    if (e.target.closest('button, [role="button"], .switch-row')) plop();
  }, true);
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('.yr-track')) plop(); }, true);
})();

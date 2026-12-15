// GERMAN HIT – kurzer "Plopp" beim Drücken auf Knöpfe und Karten (wird erzeugt, keine Tondatei)
(function () {
  let ctx = null;
  function plop() {
    if (localStorage.getItem('germanhit.sound') === '0') return; // in den Einstellungen abgeschaltet
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(720, t + 0.07); // Ton rutscht nach oben = "Plopp"
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.12);
    } catch (e) { /* ohne Web Audio bleibt es still */ }
  }
  // In der Fang-Phase, damit es auch klingt, wenn ein Knopf sich dabei selbst ersetzt
  document.addEventListener('click', (e) => {
    if (e.target.closest('button, [role="button"], .switch-row')) plop();
  }, true);
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('.yr-track')) plop(); }, true);
})();

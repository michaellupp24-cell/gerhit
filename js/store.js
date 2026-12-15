// GERMAN HIT – Schnittstelle zum App Store: Premium-Kauf und Werbung.
// Im Browser gibt es sie nicht: dann läuft keine Werbung und man kann nichts kaufen.
// Die App-Store-Hülle muss vor diesem Skript (oder spätestens vor dem ersten Zug) bereitstellen:
//   window.RUSHIT_STORE = {
//     showAd():     Promise           – zeigt eine Werbung, erfüllt sich nach dem Schließen
//     isPremium():  Promise<boolean>  – ist Premium gekauft?
//     buyPremium(): Promise<boolean>  – startet den In-App-Kauf
//     restore():    Promise<boolean>  – stellt einen früheren Kauf wieder her (verlangt Apple)
//   };
window.Store = (function () {
  const KEY = 'germanhit.premium';
  const bridge = () => window.RUSHIT_STORE || null;
  // Nur zum Testen auf dem eigenen PC (localhost): localStorage 'germanhit.devPremium' = '1' schaltet Premium frei.
  const dev = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem('germanhit.devPremium') === '1';
  // Echter Kauf (nur in der App). NUR der schaltet die Werbung ab.
  const real = () => !!bridge() && localStorage.getItem(KEY) === '1';
  // Simuliert: nur im Browser (ohne App-Hülle) und nur, wenn in config.js eingeschaltet.
  const simulated = () => !bridge() && !!(window.RUSHIT_CONFIG || {}).simulatePremiumInBrowser;
  const premium = () => dev() || real() || simulated();
  const save = (on) => { localStorage.setItem(KEY, on ? '1' : '0'); return on; };
  async function ask(method) { return save(!!(await bridge()[method]())); }
  return {
    inStore: () => !!bridge(),
    premium,
    simulated,
    buy: () => ask('buyPremium'),
    restore: () => ask('restore'),
    refresh: () => (bridge() ? ask('isPremium') : Promise.resolve(false)),
    // Werbung: nur in der App-Store-Version, ohne Premium und nur nach Spielende (siehe app.js endAd).
    // Premium entfernt nur diese Werbung – Musik (Hörproben, ganze Lieder mit Apple Music) ist nie daran gebunden.
    // Hängt sie, geht es nach 90 s weiter.
    adsDue: () => !!bridge() && !real(),
    showAd: () => Promise.race([Promise.resolve().then(() => bridge().showAd()), new Promise((r) => setTimeout(r, 90000))]).catch((e) => console.warn(e))
  };
})();

// GERMAN HIT – Einstellungen für Apple Music (MusicKit)
//
// Sobald du Mitglied im Apple Developer Program bist, erzeugst du mit
//   python tools/musickit_token.py
// einen Entwickler-Token und trägst ihn hier ein. Ohne Token zeigt der
// Knopf "Mit Apple Music verbinden" nur einen Hinweis, und GERMAN HIT spielt
// wie bisher die 30-Sekunden-Hörproben.
window.RUSHIT_CONFIG = {
  musicKitDeveloperToken: '',   // hier den Token eintragen (beginnt mit "eyJ…")
  appName: 'GERMAN HIT',
  appBuild: '1.0.0',
  storefront: 'de',

  // SIMULIERTES PREMIUM – nur für die Browser-Version (GitHub Pages) zum Ausprobieren.
  // true  = im Browser sind alle Premium-Funktionen (z. B. eigene Decks) freigeschaltet.
  // In der App-Store-Version hat das KEINE Wirkung: Sobald die App-Hülle (window.RUSHIT_STORE)
  // da ist, zählt nur der echte Kauf – und nur der schaltet die Werbung ab.
  // Vor der Veröffentlichung der App trotzdem auf false setzen, damit die Web-Version nichts verschenkt.
  simulatePremiumInBrowser: true
};

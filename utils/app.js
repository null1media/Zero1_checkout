// Was nur Zero1 checkout hat. Die Bausteine in utils/ und build/ kommen
// unverändert aus null1media/checkpoint (bibliotheken/electron) und lesen
// alles Eigene von hier.

module.exports = {
  name: "Zero1 checkout",

  // Dateien im Datenverzeichnis, als paths.<schlüssel>
  files: {
    // Getrennt von der Konfiguration: Das Token ist verschlüsselt, und wer die
    // Konfiguration zur Fehlersuche herumschickt, soll es nicht mitschicken.
    deviceFile: "device.json",
    database: "zero1-checkout.sqlite",
    // Assets, die der Updater ausliefert (public/assets/** auf dem Server).
    // Zero1 checkout bringt derzeit keine mit; der Pfad muss trotzdem stehen,
    // weil der Updater der von Zero1 arena ist.
    assets: "assets"
  },

  // Vorgaben der config.json. Ein Geheimnis steht darin: die Seriennummer in
  // update.manifestUrl, wie bei Zero1 arena. Das Kassentoken steht
  // verschlüsselt in device.json (utils/device.js).
  config: {
    // Kopplung und Abgleich: der Vereinsserver. Das Kassentoken steht nicht
    // hier, sondern verschlüsselt in device.json.
    server: "https://tv-fridingen.de/checkout/",
    // Aktualisierung wie bei Zero1 arena: Die Seriennummer steckt als token in
    // der Adresse und wird beim ersten Start abgefragt. Ohne sie gibt es keine
    // Aktualisierungen.
    update: {
      enabled: true,
      manifestUrl: "https://checkout.null1.media?token=",
      timeoutMs: 10000
    },
    sync: {
      // Regelmäßiger Abgleich, solange das Programm offen ist. Nach jeder
      // Änderung an der Kasse wird zusätzlich sofort abgeglichen.
      intervalSeconds: 60,
      timeoutMs: 15000,
      // Beim Start: Wie lange wird auf den Server gewartet, bevor die Kasse
      // mit dem lokalen Stand öffnet? Auf einem Fest ohne Netz soll niemand
      // eine Viertelminute vor dem Ladebildschirm stehen.
      startTimeoutMs: 6000
    },
    // Der Bondrucker. Leer heißt Standarddrucker — an den Kassen ist das der
    // Bondrucker. preview legt statt zu drucken PDFs im Datenverzeichnis ab
    // (Ordner bons), für Probeläufe ohne Drucker.
    printer: {
      enabled: true,
      deviceName: "",
      preview: false
    },
    debug: false
  },

  // Zero1-Produkt: Ladebildschirm im Null1 Design, Produktlogo aus
  // misc/design/zero1/out/checkout/ in null1.media. Das Vereinslogo steht
  // erst in der Kasse selbst.
  splash: {
    design: "null1",
    logo: "utils/splash/logo.svg",
    logoWidth: 300,
    codeLabel: "Kopplungscode aus dem Adminbereich des Vereins eingeben"
  },

  release: {
    hint: "Plesk rollt sie nach lib/app/zero1-checkout auf checkout.null1.media aus, der Cron baut die Auslieferung beim nächsten Lauf."
  }
};

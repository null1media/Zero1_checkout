// Baustein aus null1media/checkpoint (bibliotheken/electron) — unverändert übernehmen.
//
// Programmdateien und Daten trennen.
//
// Alles, was sich zur Laufzeit ändert — Konfiguration, Gerätetoken, die lokale
// Datenbank, das Protokoll —, liegt im Datenverzeichnis und nicht beim
// Programm. Das Programmverzeichnis gehört dem Updater: Er ersetzt dort Dateien
// und entfernt, was die neue Fassung nicht mehr mitbringt.
//
// Die Hülle setzt das Datenverzeichnis über setDataDir() auf das Benutzerprofil.
// Ohne Angabe — Tests, Werkzeuge — liegt es unter .data neben dem Quelltext.
//
// Was nur ein Programm hat (Datenbank, Gerätedatei, Spielstand …), steht in
// utils/app.js unter files und erscheint hier als gleichnamiger Pfad:
// files: { database: "zero1-checkout.sqlite" } ergibt paths.database.
// Ordner darunter, die es immer geben muss, nennt dirs (Schlüssel aus files):
// dirs: ["assets"] legt paths.assets bei setDataDir() an.

const fs = require("fs"),
      path = require("path"),
      app = require("./app"),
      APP_DIR = path.join(__dirname, "..");

let dataDir = path.join(APP_DIR, ".data");

function ensure(dir) {
  fs.mkdirSync(dir, { recursive: true });

  return dir;
}

const paths = {
  get appDir() {
    return APP_DIR;
  },

  get dataDir() {
    return dataDir;
  },

  get configFile() {
    return path.join(dataDir, "config.json");
  },

  get logs() {
    return path.join(dataDir, "logs");
  },

  // Zwischenablage des Updaters. Wird nach jedem Lauf geleert.
  get stage() {
    return path.join(dataDir, ".stage");
  },

  // Eine Datei oder ein Ordner im Datenverzeichnis, für alles, was nicht
  // unter files steht.
  file(name) {
    return path.join(dataDir, name);
  },

  setDataDir(dir) {
    if (!dir) {
      return;
    }

    dataDir = ensure(dir);
    ensure(paths.logs);

    for (const key of app.dirs || []) {
      ensure(paths[key]);
    }
  }
};

for (const [key, name] of Object.entries(app.files || {})) {
  if (key in paths) {
    throw new Error(`utils/app.js: files.${key} gibt es schon in utils/paths.js.`);
  }

  Object.defineProperty(paths, key, {
    enumerable: true,
    get: () => path.join(dataDir, name)
  });
}

module.exports = paths;

// Baustein aus null1media/checkpoint (bibliotheken/electron) — unverändert übernehmen.
//
// Einstellungen dieser Installation, config.json im Datenverzeichnis. Die
// Vorgaben stehen in utils/app.js unter config.
//
// Fehlt die Datei, gelten die Vorgaben und sie wird angelegt. Ist sie kaputt,
// bricht der Start ab, statt sie zu überschreiben — sonst wären mühsam
// gesetzte Einstellungen weg, und niemand wüsste, warum. Geheimnisse, die
// sich verschlüsseln lassen (Gerätetoken), gehören nicht hierher, sondern in
// eine eigene Datei über safeStorage.
//
// Muss ein Programm alte Werte umstellen (die Kartenkasse etwa unberührte
// Druckvorgaben einer früheren Fassung), steht in utils/app.js
// migrateConfig(config): null, wenn nichts zu tun ist, sonst
// { config, message }. Die neue Fassung wird gespeichert, die Meldung
// steht im Protokoll.

const fs = require("fs"),
      paths = require("./paths"),
      app = require("./app");

const DEFAULTS = app.config || {};

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Gespeicherte Werte über die Vorgaben legen. Neue Schlüssel einer neueren
// Fassung kommen so automatisch dazu, ohne dass jemand die Datei anfasst.
function merge(base, over) {
  const out = { ...base };

  for (const [key, value] of Object.entries(over || {})) {
    out[key] = isObject(value) && isObject(base[key]) ? merge(base[key], value) : value;
  }

  return out;
}

// Nur bekannte Schlüssel mit dem Typ der Vorgabe. Die Einstellungsseite
// schickt, was im Formular steht; was dort nicht hingehört, landet nicht in
// der Datei.
function pick(shape, patch) {
  const out = {};

  for (const [key, value] of Object.entries(patch || {})) {
    if (!(key in shape)) {
      continue;
    }

    if (isObject(shape[key])) {
      if (isObject(value)) {
        out[key] = pick(shape[key], value);
      }
    }
    else if (shape[key] === null || typeof value === typeof shape[key]) {
      out[key] = value;
    }
  }

  return out;
}

let current = null;

function write(data) {
  const tmp = `${paths.configFile}.neu`;

  fs.mkdirSync(paths.dataDir, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, paths.configFile);
}

function load() {
  let stored = {};

  if (fs.existsSync(paths.configFile)) {
    try {
      stored = JSON.parse(fs.readFileSync(paths.configFile, "utf8"));
    }
    catch(e) {
      throw new Error(`Die Konfiguration ist beschädigt und wurde nicht überschrieben: ${paths.configFile} (${e.message})`);
    }
  }

  current = merge(DEFAULTS, stored);

  const migrated = typeof app.migrateConfig === "function" ? app.migrateConfig(current) : null;

  if (migrated && migrated.config) {
    current = migrated.config;

    if (migrated.message) {
      // Erst hier geladen: logger braucht paths, und config wird früh gebraucht
      require("./logger").info(migrated.message);
    }
  }

  if ((migrated && migrated.config) || !fs.existsSync(paths.configFile)) {
    write(current);
  }

  return current;
}

function get() {
  return current || load();
}

function save(patch) {
  const next = merge(get(), pick(DEFAULTS, patch));

  write(next);
  current = next;

  return current;
}

module.exports = { DEFAULTS, load, get, save, merge, pick };

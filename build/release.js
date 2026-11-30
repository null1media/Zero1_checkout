// Baustein aus null1media/checkpoint (bibliotheken/electron) — unverändert übernehmen.
//
// Eine Version herausgeben.
//
// Zwei Dinge scheitern bei den Programmen lautlos, und beide fallen erst beim
// Einsatz auf:
//
//   1. Wer die Version in package.json nicht anhebt, lässt den Cron auf dem
//      Server stehen: Er baut die Auslieferung nur bei steigender Version, und
//      kein einziges Gerät bekommt die Änderung.
//   2. Wer gebündelte Dateien hat (npm run build) und das Bauen vergisst,
//      pusht Bündel von gestern. Die Oberfläche lädt nur die gebaute Fassung.
//
// Dieses Skript führt deshalb die ganze Kette in einem Befehl: bauen (wenn es
// ein Skript "build" gibt), testen, Version heben, committen, taggen, pushen.
// Waren die committeten Bündel nicht aktuell, kommen die frischen in den
// Commit der Version. Was der Server danach tut, steht in utils/app.js unter
// release.
//
// Aufruf: npm run release            (Patch:  0.1.0 -> 0.1.1)
//         npm run release -- minor   (Minor:  0.1.0 -> 0.2.0)
//         npm run release -- major
//         npm run release -- 1.0.0   (genau diese Version)

const { execFileSync } = require("child_process"),
      fs = require("fs"),
      path = require("path"),
      ROOT = path.join(__dirname, ".."),
      PKG = path.join(ROOT, "package.json"),
      LOCK = path.join(ROOT, "package-lock.json");

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

function run(command, args) {
  execFileSync(command, args, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
}

function abort(text) {
  console.error(`\nAbbruch: ${text}\n`);
  process.exit(1);
}

function nextVersion(current, wish) {
  if (/^\d+\.\d+\.\d+$/.test(wish)) {
    return wish;
  }

  const [major, minor, patch] = current.split(".").map(Number);

  if (wish === "major") {
    return `${major + 1}.0.0`;
  }

  if (wish === "minor") {
    return `${major}.${minor + 1}.0`;
  }

  if (wish === "patch") {
    return `${major}.${minor}.${patch + 1}`;
  }

  return null;
}

// Für die Tests: ohne Aufruf von der Kommandozeile nur die Rechnung.
if (require.main !== module) {
  module.exports = { nextVersion };

  return;
}

const wish = (process.argv[2] || "patch").trim(),
      app = require("../utils/app"),
      branch = git("rev-parse", "--abbrev-ref", "HEAD");

if (branch !== "main") {
  abort(`Herausgegeben wird von main, nicht von "${branch}".`);
}

if (git("status", "--porcelain")) {
  abort("Es liegen uncommittete Änderungen vor. Erst die eigene Arbeit committen, dann herausgeben.");
}

const pkgText = fs.readFileSync(PKG, "utf8"),
      pkg = JSON.parse(pkgText);

if (pkg.scripts && pkg.scripts.build) {
  console.log("\n> Bauen\n");

  try {
    run("npm", ["run", "build"]);
  }
  catch(e) {
    abort("Das Bauen ist gescheitert. Es wird nichts herausgegeben.");
  }
}

const stale = git("status", "--porcelain");

if (stale) {
  console.log("\nHinweis: Die committeten Bündel waren nicht aktuell. Neu gebaut und im Commit der Version:\n");
  console.log(stale + "\n");
}

console.log("\n> Tests\n");

try {
  run("npm", ["test"]);
}
catch(e) {
  abort("Die Tests sind nicht durchgelaufen. Es wird nichts herausgegeben.");
}

const current = pkg.version,
      next = nextVersion(current, wish);

if (!next) {
  abort(`Unbekannte Angabe "${wish}". Erlaubt: patch, minor, major oder eine Version wie 1.0.0.`);
}

if (next === current) {
  abort(`Die neue Version ${next} ist keine Erhöhung von ${current}.`);
}

// Gezielt ersetzen statt neu schreiben: JSON.stringify setzte Reihenfolge und
// Einrückung nach eigenem Gutdünken, und der Diff wäre unlesbar.
let updated = pkgText.replace(`"version": "${current}"`, `"version": "${next}"`);

if (updated === pkgText) {
  abort(`Die Version ${current} ließ sich in package.json nicht ersetzen.`);
}

// Das Copyright-Jahr steht nur hier und wandert von dort in den Installer und
// den Ladebildschirm. Einmal im Jahr wäre es falsch, wenn es niemand anfasst.
updated = updated.replace(/("copyright": "[^"]*?Copyright © )(\d{4})/, `$1${new Date().getFullYear()}`);

// package-lock.json trägt die Version zweimal im Kopf. Bleibt sie stehen,
// schreibt das nächste npm install sie nach — und die nächste Herausgabe
// bricht an den uncommitteten Änderungen ab. Nur der Kopf bis zum ersten
// Paket: Weiter unten kann eine Abhängigkeit zufällig dieselbe Nummer tragen.
const lockText = fs.readFileSync(LOCK, "utf8"),
      lockHead = lockText.indexOf('"node_modules/'),
      head = lockHead < 0 ? lockText : lockText.slice(0, lockHead),
      newHead = head.split(`"version": "${current}"`).join(`"version": "${next}"`);

if (newHead === head) {
  abort(`Die Version ${current} ließ sich in package-lock.json nicht ersetzen.`);
}

fs.writeFileSync(PKG, updated, "utf8");
fs.writeFileSync(LOCK, newHead + lockText.slice(head.length), "utf8");
console.log(`\n> Version ${current} -> ${next}\n`);

git("add", "-A");
git("commit", "-m", `Version ${next}`);

// Mit Nachricht: Steht tag.gpgsign auf true, ist ein Tag immer annotiert, und
// ohne -m bricht git ab, nachdem der Commit schon steht.
git("tag", "-m", `Version ${next}`, `v${next}`);

console.log("> Push\n");
run("git", ["push", "origin", "main"]);
run("git", ["push", "origin", `v${next}`]);

console.log(`\nVersion ${next} ist auf GitHub.`);

if (app.release && app.release.hint) {
  console.log(app.release.hint);
}

console.log("");

// Die Brücke zwischen Oberfläche und Hauptprozess.
//
// Die Oberfläche hat kein Node und keinen Zugriff auf IPC. Sie bekommt genau
// die Aufrufe, die hier stehen, als window.checkout — nicht mehr. Wer eine
// neue Funktion in die Oberfläche bringen will, trägt sie hier UND in main.js
// (registerIpc) ein.

const { contextBridge, ipcRenderer } = require("electron");

function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);

  ipcRenderer.on(channel, listener);

  return () => ipcRenderer.removeListener(channel, listener);
}

// Ein Knopf, der einen Aufruf an den Hauptprozess auslöst, bleibt gesperrt,
// bis die Antwort da ist, und zeigt so lange den Spinner statt seines Symbols
// (Codestil, „Knöpfe beim Warten“). Gemerkt wird der zuletzt getippte Knopf;
// gilt nur, wenn der Aufruf noch im selben Durchlauf des Klicks kommt, damit
// ein Abruf im Takt keinen fremden Knopf sperrt. Ist der Knopf schon gesperrt
// (eigene Logik der Seite), bleibt er unberührt. data-no-busy nimmt ihn aus.
const busyIcon = "fa-solid fa-circle-notch fa-spin";
let busyTrigger = null;

function busyOn(button) {
  button.dataset.busy = "1";
  button.disabled = true;
  button.setAttribute("aria-busy", "true");

  let icon = button.querySelector("i.fa-solid, i.fa-regular, i.fa-brands, i.fas, i.far, i.fab");

  if (icon) {
    icon.setAttribute("data-icon", icon.className);
    icon.className = [busyIcon].concat(icon.className.match(/\bm[se]-\d\b/g) || []).join(" ");
  }
  else {
    icon = document.createElement("i");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("data-added", "1");
    icon.className = busyIcon;
    button.append(" ", icon);
  }
}

function busyOff(button) {
  if (!button.dataset.busy) {
    return;
  }

  delete button.dataset.busy;
  button.disabled = false;
  button.removeAttribute("aria-busy");

  const icon = button.querySelector("i[data-added], i[data-icon]");

  if (!icon) {
    return;
  }

  if (icon.hasAttribute("data-added")) {
    if (icon.previousSibling && icon.previousSibling.nodeType === Node.TEXT_NODE && icon.previousSibling.data === " ") {
      icon.previousSibling.remove();
    }

    icon.remove();
  }
  else {
    icon.className = icon.getAttribute("data-icon");
    icon.removeAttribute("data-icon");
  }
}

window.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("button") : null;

  busyTrigger = button && !button.closest("[data-no-busy]") ? button : null;
  setTimeout(() => {
    if (busyTrigger === button) {
      busyTrigger = null;
    }
  }, 0);
}, true);

function invoke(...args) {
  const button = busyTrigger;

  busyTrigger = null;

  const request = ipcRenderer.invoke(...args);

  if (button && button.isConnected && !button.disabled) {
    busyOn(button);
    request.then(() => busyOff(button), () => busyOff(button));
  }

  return request;
}

contextBridge.exposeInMainWorld("checkout", {
  info: () => invoke("checkout:info"),
  sync: () => invoke("checkout:sync"),
  pair: (code) => invoke("checkout:pair", code),
  config: () => invoke("checkout:config"),
  saveConfig: (patch) => invoke("checkout:config-save", patch),
  configDefaults: () => invoke("checkout:config-defaults"),
  openSettings: () => invoke("checkout:open-settings"),
  openPath: (which) => invoke("checkout:open-path", which),
  onStatus: (callback) => on("checkout:status", callback),
  onNotices: (callback) => on("checkout:notices", callback),
  onData: (callback) => on("checkout:data", callback),
  onAskSettings: (callback) => on("checkout:ask-settings", callback),

  // Kassieren
  state: () => invoke("checkout:state"),
  sell: (sale) => invoke("checkout:sell", sale),
  receipt: (uuid) => invoke("checkout:receipt", uuid),
  cardStart: (payment) => invoke("checkout:card-start", payment),
  cardStatus: (id) => invoke("checkout:card-status", id),
  cardCancel: (id) => invoke("checkout:card-cancel", id),
  cardPending: () => invoke("checkout:card-pending"),
  cardBook: (id) => invoke("checkout:card-book", id),

  // PIN
  unlock: (pin) => invoke("checkout:unlock", pin),
  lock: () => invoke("checkout:lock"),

  // Hinter der PIN
  setEvent: (uuid) => invoke("checkout:set-event", uuid),
  saveCategory: (data) => invoke("checkout:save-category", data),
  deleteCategory: (uuid) => invoke("checkout:delete-category", uuid),
  saveArticle: (data) => invoke("checkout:save-article", data),
  deleteArticle: (uuid) => invoke("checkout:delete-article", uuid),
  soldOut: (uuid, soldOut) => invoke("checkout:sold-out", uuid, soldOut),
  saveLayout: (layout) => invoke("checkout:save-layout", layout),
  recentSales: () => invoke("checkout:recent-sales"),
  reprintBons: (uuid) => invoke("checkout:reprint-bons", uuid),
  cancelSale: (uuid, reason) => invoke("checkout:cancel-sale", uuid, reason),
  addCash: (entry) => invoke("checkout:add-cash", entry),
  summary: (day) => invoke("checkout:summary", day),
  printSummary: (day) => invoke("checkout:print-summary", day),

  // Einstellungen
  printers: () => invoke("checkout:printers"),
  printTest: () => invoke("checkout:print-test")
});

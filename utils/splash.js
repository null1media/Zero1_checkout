// Baustein aus null1media/checkpoint (bibliotheken/electron) — unverändert übernehmen.
//
// Der Ladebildschirm: Fenster, Seite und Zeitsteuerung in einem.
//
// Er steht vom ersten Moment an bis zu dem Augenblick, in dem das Hauptfenster
// fertig gezeichnet ist — über Seriennummer, Aktualisierung, Kopplung und
// Abgleich hinweg. Die Seite hängt an nichts (es läuft noch kein Server, und
// ein Preload ist auf einer data-URL nicht verlässlich), deshalb kommt sie als
// data-URL, Logo und Schriften als Base64 darin.
//
// Vier Ansichten, immer nur eine sichtbar:
//
//   status    Meldung und Fortschrittsbalken           status(text, anteil)
//   serial    Abfrage der Seriennummer                 await askSerial(fehler)
//   code      Abfrage eines Kopplungscodes XXXX-XXXX   await askCode(fehler)
//   question  Meldung mit zwei Knöpfen                 await askQuestion({ text, yes, no })
//
// Zwei Zeiten, beide aus der Erfahrung mit Zero1 arena:
//
//   - Jede Meldung steht mindestens 420 ms. Der Start ist an vielen Stellen
//     schneller als das Auge. Kommt in der Zeit eine neue, ersetzt sie die
//     wartende, damit sich beim Herunterladen nichts aufstaut.
//   - Der Ladebildschirm als Ganzes steht mindestens 3 s. Gewartet wird in der
//     Übergabe: hold(fertig) ruft fertig erst, wenn die Zeit voll ist — etwa im
//     ready-to-show des Hauptfensters. Abbruchwege rufen close() sofort.
//
// Geblendet wird nur, wenn sich der Wortlaut ändert. „312 von 1.100 MB“ und
// „318 von 1.100 MB“ sind dieselbe Meldung und werden ohne Blende getauscht;
// sonst flackert die Zeile bei jedem Fortschrittsschritt.
//
// Design und Texte kommen aus utils/app.js (splash):
//
//   design     "null1" (Zero1-Produkte, DESIGN.md: Grund #06080c, Raster,
//              Nullen und Einsen, Inter und JetBrains Mono, Akzentblau) oder
//              "own" mit colors und font — für Programme, die kein
//              Zero1-Produkt sind (HSG Kartenkasse)
//   logo       Pfad zum Logo ab Programmwurzel (SVG oder PNG)
//   logoWidth  Breite in Pixeln
//   title      Zeile unter dem Logo, nur bei "own"; *Wort* wird Akzentfarbe
//   codeLabel  Beschriftung der Code-Abfrage: woher der Code kommt
//   colors     bei "own": background (Liste für den Verlauf), accent,
//              accentLight, text, muted
//   font       bei "own": Pfad zu einer woff2 ab Programmwurzel
//   height     Fensterhöhe, Vorgabe 400

const fs = require("fs"),
      path = require("path"),
      app = require("./app"),
      APP_DIR = path.join(__dirname, ".."),
      MIN_MESSAGE_MS = 420,
      MIN_TOTAL_MS = 3000;

const settings = app.splash || {};

let win = null,
    openedAt = 0,
    lastDrawn = 0,
    waiting = null,
    timer = null;

/* ------------------------------------------------------------ Seite */

function embed(file) {
  try {
    return fs.readFileSync(file).toString("base64");
  }
  catch(e) {
    // Fehlt eine Datei, bleibt die Seite schmuckloser, aber nicht kaputt.
    return "";
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
}

function null1Style() {
  const inter = embed(path.join(__dirname, "splash", "inter.woff2")),
        mono = embed(path.join(__dirname, "splash", "jetbrains-mono.woff2"));

  return `
    ${inter ? `@font-face{font-family:"Inter";font-weight:100 900;src:url(data:font/woff2;base64,${inter}) format("woff2")}` : ""}
    ${mono ? `@font-face{font-family:"JetBrains Mono";font-weight:400;src:url(data:font/woff2;base64,${mono}) format("woff2")}` : ""}
    :root{--bg:#06080c;--accent:#0071bc;--accent-light:#2f9ee8;--text:#e7ecf2;--soft:#c9d3df;--muted:#5d6878;
      --sans:"Inter","Segoe UI",system-ui,sans-serif;--mono:"JetBrains Mono",ui-monospace,Consolas,monospace}
    .card{background:var(--bg);border:1px solid rgba(255,255,255,.08)}`;
}

function ownStyle() {
  const c = settings.colors || {},
        font = settings.font ? embed(path.join(APP_DIR, settings.font)) : "",
        stops = (c.background && c.background.length ? c.background : ["#010a11", "#031521", "#0d2d45", "#031521"]).join(",");

  return `
    ${font ? `@font-face{font-family:"Own";font-weight:100 900;src:url(data:font/woff2;base64,${font}) format("woff2")}` : ""}
    :root{--accent:${c.accent || "#c42221"};--accent-light:${c.accentLight || "#e0403f"};--text:${c.text || "#eef3f7"};
      --soft:${c.text || "#eef3f7"};--muted:${c.muted || "#8a99a8"};
      --sans:${font ? "\"Own\"," : ""}"Segoe UI",system-ui,sans-serif;--mono:var(--sans)}
    .card{background:linear-gradient(-45deg,${stops});background-size:400% 400%;
      animation:drift 18s cubic-bezier(.65,.05,.36,1) infinite}
    .card::before{content:"";position:absolute;inset:0;
      background:radial-gradient(115% 85% at 50% 40%,transparent 20%,rgba(0,0,0,.6) 100%)}
    @keyframes drift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}`;
}

// Hintergrund wie das Intro von null1.media: blauer Schein, 32-px-Raster,
// Nullen und Einsen, die leise flackern. Viermal je Sekunde neu gezeichnet.
const NULL1_BACKGROUND = `
  (function() {
    const cv = document.getElementById("ground"),
          ctx = cv.getContext("2d"),
          calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          CELL = 22;

    function hash(a, b, c) {
      let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;

      h = (h ^ (h >>> 13)) * 1274126177;

      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    }

    function draw(tick) {
      const dpr = window.devicePixelRatio || 1,
            W = cv.clientWidth,
            H = cv.clientHeight;

      if (cv.width !== Math.round(W * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#06080c";
      ctx.fillRect(0, 0, W, H);

      const cx = W / 2,
            cy = H * 0.42;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1.6, 1);

      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, H * 0.75);

      g.addColorStop(0, "rgba(0,113,188,0.30)");
      g.addColorStop(1, "rgba(0,113,188,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-cx * 2, -cy * 2, W * 2, H * 2);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.07;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1;
      ctx.beginPath();

      for (let x = (W / 2) % 32; x <= W; x += 32) {
        ctx.moveTo(Math.round(x) + .5, 0);
        ctx.lineTo(Math.round(x) + .5, H);
      }

      for (let y = 6; y <= H; y += 32) {
        ctx.moveTo(0, y + .5);
        ctx.lineTo(W, y + .5);
      }

      ctx.stroke();
      ctx.restore();

      ctx.font = "10px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let zy = 0; zy < H / CELL; zy++) {
        for (let zx = 0; zx < W / CELL; zx++) {
          const x = zx * CELL + CELL / 2,
                y = zy * CELL + CELL / 2,
                fade = Math.max(0, 1 - Math.hypot((x - cx) / 1.6, (y - cy) * 1.2) / (H * 0.95)),
                flicker = hash(zx, zy, tick);

          let a = 0.07 + 0.09 * hash(zx, zy, 1);

          if (flicker > 0.985) {
            a += 0.5;
          }
          else if (flicker > 0.96) {
            a += 0.18;
          }

          if (Math.abs(x - cx) < 190 && Math.abs(y - H * 0.5) < 95) {
            a *= 0.3;
          }

          a *= fade;

          if (a < 0.02) {
            continue;
          }

          ctx.fillStyle = a > 0.3 ? "rgba(120,195,245," + Math.min(1, a) + ")" : "rgba(150,170,195," + Math.min(1, a) + ")";
          ctx.fillText(hash(zx, zy, Math.floor(tick / 3) + (zx % 7)) > 0.5 ? "1" : "0", x, y);
        }
      }
    }

    let tick = 0;

    document.fonts.ready.then(() => draw(tick));
    draw(tick);

    if (!calm) {
      setInterval(() => draw(++tick), 250);
    }
  })();`;

const PAGE_SCRIPT = `
  const $ = (id) => document.getElementById(id),
        views = ["status", "serial", "code", "question"];

  let last = $("text").textContent,
      fading = null;

  function show(name) {
    for (const v of views) {
      $(v).hidden = v !== name;
    }
  }

  function answer(value) {
    if (typeof window.__answer === "function") {
      const resolve = window.__answer;

      window.__answer = null;
      resolve(value);
    }
  }

  function wording(t) {
    return String(t).replace(/\\d[\\d.,]*/g, "#");
  }

  $("codeinput").addEventListener("input", (e) => {
    const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

    e.target.value = raw.length > 4 ? raw.slice(0, 4) + "-" + raw.slice(4) : raw;
  });

  $("code").addEventListener("submit", (e) => {
    e.preventDefault();

    const value = $("codeinput").value.replace(/[^A-Z0-9]/g, "");

    if (value.length !== 8) {
      $("codeerror").textContent = "Der Code hat acht Zeichen.";
      $("codeinput").focus();

      return;
    }

    answer(value);
  });

  $("serial").addEventListener("submit", (e) => {
    e.preventDefault();

    const value = $("serialinput").value.trim();

    if (!value) {
      $("serialinput").focus();

      return;
    }

    answer(value);
  });

  $("serialcancel").addEventListener("click", () => answer(null));
  $("codecancel").addEventListener("click", () => answer(null));
  $("questionyes").addEventListener("click", () => answer(true));
  $("questionno").addEventListener("click", () => answer(false));

  window.addEventListener("message", (e) => {
    const d = e.data || {};

    if (d.mode === "serial" || d.mode === "code") {
      const input = $(d.mode + "input");

      show(d.mode);
      $(d.mode + "error").textContent = d.error || "";
      input.focus();
      input.select();

      return;
    }

    if (d.mode === "question") {
      show("question");
      $("questiontext").textContent = d.text || "";
      $("questionyes").textContent = d.yes || "OK";
      $("questionno").textContent = d.no || "Abbrechen";
      $("questionyes").focus();

      return;
    }

    show("status");

    if (typeof d.text === "string" && d.text !== last) {
      const sameKind = wording(d.text) === wording(last);

      last = d.text;

      if (sameKind && !fading) {
        $("text").textContent = d.text;
      }
      else if (!fading) {
        $("text").classList.add("muted");
        fading = setTimeout(() => {
          fading = null;
          $("text").textContent = last;
          $("text").classList.remove("muted");
        }, 160);
      }
    }

    if (typeof d.share === "number" && isFinite(d.share)) {
      $("track").classList.remove("indeterminate");
      $("bar").style.width = Math.max(0, Math.min(100, d.share * 100)) + "%";
    }
    else {
      $("track").classList.add("indeterminate");
      $("bar").style.width = "";
    }
  });`;

function html({ version = "", copyright = "" } = {}) {
  const null1 = (settings.design || "null1") === "null1",
        logoFile = settings.logo ? path.join(APP_DIR, settings.logo) : "",
        logo = logoFile ? embed(logoFile) : "",
        logoType = logoFile.endsWith(".svg") ? "image/svg+xml" : "image/png",
        title = !null1 && settings.title ? escapeHtml(settings.title).replace(/\*([^*]+)\*/g, "<b>$1</b>") : "";

  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(app.name || "")}</title><style>
    ${null1 ? null1Style() : ownStyle()}

    html,body{margin:0;height:100%;background:transparent;overflow:hidden;cursor:default;
      font:13px/1.6 var(--sans);color:var(--text);-webkit-user-select:none}

    [hidden]{display:none !important}

    .card{position:relative;height:100%;box-sizing:border-box;border-radius:14px;overflow:hidden;
      display:flex;flex-direction:column;align-items:center;justify-content:center}
    #ground{position:absolute;inset:0;width:100%;height:100%}

    .content{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:26px;width:100%;margin-top:-6px}
    #logo{width:${Number(settings.logoWidth) || 230}px;opacity:0;transform:translateY(10px) scale(.985);
      animation:enter .9s cubic-bezier(.2,.7,.2,1) .08s forwards}
    .title{margin:-10px 0 0;font-size:21px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;
      opacity:0;animation:enter .9s cubic-bezier(.2,.7,.2,1) .2s forwards}
    .title b{color:var(--accent-light);font-weight:700}
    @keyframes enter{to{opacity:1;transform:none}}

    .status{display:flex;flex-direction:column;align-items:center;gap:12px;width:300px;
      opacity:0;animation:enter .9s cubic-bezier(.2,.7,.2,1) .32s forwards}
    #text{margin:0;font:12px/1.6 var(--mono);color:var(--soft);letter-spacing:.01em;
      height:3.2em;display:flex;align-items:center;justify-content:center;text-align:center;transition:opacity .16s ease}
    #text.muted{opacity:0}
    .track{position:relative;width:100%;height:3px;border-radius:2px;background:rgba(255,255,255,.08);overflow:hidden}
    #bar{position:absolute;top:0;bottom:0;left:0;width:0;border-radius:2px;
      background:linear-gradient(90deg,var(--accent),var(--accent-light));
      transition:width .35s cubic-bezier(.22,1,.36,1)}
    .track.indeterminate #bar{width:38%;transition:none;animation:run 1.25s cubic-bezier(.65,.05,.36,1) infinite}
    @keyframes run{0%{left:-38%}100%{left:100%}}

    .dialog{display:flex;flex-direction:column;align-items:center;gap:10px;width:320px;
      opacity:0;animation:enter .5s cubic-bezier(.2,.7,.2,1) forwards}
    .dialog label,.dialog .question{font:12px/1.5 var(--mono);color:var(--accent-light);letter-spacing:.03em;text-align:center;margin:0}
    .dialog .question{color:var(--text);font-family:var(--sans);font-size:13px}
    .dialog input{width:100%;box-sizing:border-box;text-align:center;font:14px var(--mono);letter-spacing:.08em;color:#fff;
      background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:9px 12px;outline:none;
      transition:border-color .18s ease,box-shadow .18s ease}
    .dialog input:focus{border-color:var(--accent-light);box-shadow:0 0 0 3px rgba(255,255,255,.12)}
    .dialog .error{margin:0;font-size:11.5px;color:#ff6b6b;min-height:1.3em;text-align:center}
    .dialog .buttons{display:flex;gap:9px;width:100%}
    .dialog button{flex:1;font:700 11.5px var(--sans);letter-spacing:.06em;text-transform:uppercase;cursor:pointer;
      border-radius:6px;padding:9px 10px;border:1px solid transparent;transition:background .2s ease,border-color .2s ease}
    .dialog button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
    .dialog button.primary:hover,.dialog button.primary:focus-visible{box-shadow:0 10px 30px -8px var(--accent)}
    .dialog button.quiet{background:rgba(255,255,255,.02);color:#fff;border-color:rgba(255,255,255,.14)}
    .dialog button.quiet:hover,.dialog button.quiet:focus-visible{border-color:var(--accent-light)}
    .dialog button:focus-visible{outline:2px solid var(--accent-light);outline-offset:2px}

    .footer{position:absolute;left:16px;right:16px;bottom:11px;z-index:1;display:flex;justify-content:space-between;
      align-items:baseline;gap:12px;font:10.5px var(--sans);letter-spacing:.03em;color:var(--muted)}
    .footer span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

    @media (prefers-reduced-motion:reduce){
      .card,#logo,.title,.status,.dialog{animation:none;opacity:1;transform:none}
      .track.indeterminate #bar{animation:none;left:0;width:100%;opacity:.5}
    }
  </style></head><body>
    <main class="card">
      ${null1 ? "<canvas id=\"ground\" aria-hidden=\"true\"></canvas>" : ""}
      <div class="content">
        ${logo ? `<img id="logo" src="data:${logoType};base64,${logo}" alt="${escapeHtml(app.name || "")}">` : ""}
        ${title ? `<p class="title">${title}</p>` : ""}
        <div class="status" id="status" role="status" aria-live="polite">
          <p id="text">Wird gestartet…</p>
          <div class="track indeterminate" id="track"><div id="bar"></div></div>
        </div>
        <form class="dialog" id="serial" hidden>
          <label for="serialinput">Bitte Seriennummer eingeben</label>
          <input id="serialinput" type="text" autocomplete="off" spellcheck="false" autocapitalize="off">
          <p class="error" id="serialerror" role="alert"></p>
          <div class="buttons">
            <button type="submit" class="primary">Weiter</button>
            <button type="button" class="quiet" id="serialcancel">Beenden</button>
          </div>
        </form>
        <form class="dialog" id="code" hidden>
          <label for="codeinput">${escapeHtml(settings.codeLabel || "Kopplungscode eingeben")}</label>
          <input id="codeinput" type="text" maxlength="9" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX">
          <p class="error" id="codeerror" role="alert"></p>
          <div class="buttons">
            <button type="submit" class="primary">Koppeln</button>
            <button type="button" class="quiet" id="codecancel">Beenden</button>
          </div>
        </form>
        <div class="dialog" id="question" hidden>
          <p class="question" id="questiontext"></p>
          <div class="buttons">
            <button type="button" class="primary" id="questionyes"></button>
            <button type="button" class="quiet" id="questionno"></button>
          </div>
        </div>
      </div>
      <div class="footer">
        <span>${escapeHtml(copyright)}</span>
        <span>${version ? `Version ${escapeHtml(version)}` : ""}</span>
      </div>
    </main>
  ${null1 ? `<script>${NULL1_BACKGROUND}</script>` : ""}
  <script>${PAGE_SCRIPT}</script></body></html>`;
}

// Der Hauptknopf behält bei Hover und Fokus seine Fläche: Weiß auf dem hellen
// Akzent (#2f9ee8) hat nur 2,9 : 1. Den Fokus zeigt ein Rahmen im hellen
// Akzent (DESIGN.md, Barrierefreiheit).

/* ---------------------------------------------------------- Fenster */

function isOpen() {
  return Boolean(win && !win.isDestroyed());
}

// version und copyright kommen von der Hülle (app.getVersion(),
// package.json build.copyright), icon ist das Fenstersymbol.
function open({ version = "", copyright = "", icon, BrowserWindow } = {}) {
  const Window = BrowserWindow || require("electron").BrowserWindow;

  openedAt = Date.now();
  lastDrawn = 0;
  win = new Window({
    width: 620,
    height: Number(settings.height) || 400,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    show: false,
    title: app.name || "",
    icon,
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  });

  win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html({ version, copyright })));
  win.once("ready-to-show", () => isOpen() && win.show());

  return win;
}

function send(message) {
  if (isOpen()) {
    win.webContents.executeJavaScript(`window.postMessage(${JSON.stringify(message)}, "*")`).catch(() => {});
  }
}

function status(text, share = null) {
  const draw = (entry) => {
    lastDrawn = Date.now();
    send({ mode: "status", text: entry.text, share: entry.share });
  };

  const rest = MIN_MESSAGE_MS - (Date.now() - lastDrawn);

  if (rest <= 0 && !timer) {
    draw({ text, share });

    return;
  }

  waiting = { text, share };

  if (!timer) {
    timer = setTimeout(() => {
      timer = null;

      if (waiting) {
        draw(waiting);
        waiting = null;
      }
    }, Math.max(0, rest));
  }
}

// Eine Frage an die Seite; die Antwort kommt über ein Promise dort zurück.
async function ask(message) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
    waiting = null;
  }

  if (!isOpen()) {
    return null;
  }

  send(message);

  try {
    return await win.webContents.executeJavaScript("new Promise((r) => { window.__answer = r; })", true);
  }
  catch(e) {
    return null;
  }
}

function askSerial(error = "") {
  return ask({ mode: "serial", error });
}

function askCode(error = "") {
  return ask({ mode: "code", error });
}

function askQuestion({ text = "", yes = "OK", no = "Abbrechen" } = {}) {
  return ask({ mode: "question", text, yes, no });
}

// Die Übergabe ans Hauptfenster erst, wenn der Ladebildschirm seine drei
// Sekunden gestanden hat. Ohne Ladebildschirm geschieht sie sofort.
function hold(done) {
  const rest = isOpen() ? MIN_TOTAL_MS - (Date.now() - openedAt) : 0;

  if (rest > 0) {
    setTimeout(done, rest);

    return;
  }

  done();
}

function close() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
    waiting = null;
  }

  if (isOpen()) {
    win.destroy();
  }

  win = null;
}

module.exports = {
  html,
  open,
  status,
  askSerial,
  askCode,
  askQuestion,
  hold,
  close,
  isOpen,
  get window() {
    return win;
  },
  MIN_MESSAGE_MS,
  MIN_TOTAL_MS
};

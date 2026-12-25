"use strict";
// RadarNovedades: lógica de la página (lista, reproductor, Mi playlist, Elegidos, paleta, login de amigos).
// Los efectos (radar, espectro, arranque, descifrado, bleeps, parallax) viven en fx.js y son opcionales.
const TOKEN = ((document.querySelector('meta[name="radar-token"]') || {}).content) || "";
const LOCAL = TOKEN !== "" && TOKEN !== "__TO"+"KEN__";   // el servidor local reemplaza el token; en el sitio estático queda el literal
const DRAFT_KEY = "radar.draft.v1", HEARD_KEY = "radar.heard.v1", PREFS_KEY = "radar.prefs.v1", BOOT_KEY = "radar.boot.v1";
const MIME = "application/x-radar-idx";
const MAX_DRAFT = 500, MAX_HEARD = 2000;
// Acentos a luminosidad parecida (OKLCH L≈0.78–0.85) y ≥4.5:1 sobre #0B1120; cada género conserva su familia.
const PALETTE = ["#C2AEFF","#4FD8EB","#F5B84A","#FF96CE","#A8E05F","#8EBEFF","#FFA766","#5FE0C0","#FF9A9A","#DDA6FF"];
const GENRE_COLORS = [["melodic","#C2AEFF"],["progre","#4FD8EB"],["house","#F5B84A"],["indie dance","#FF96CE"],
  ["psytrance","#A8E05F"],["reflexivos","#8EBEFF"],["cerato","#FFA766"]];
const TYPE_LABEL = { single: "Single", ep: "EP", album: "Álbum" };
const TYPE_ORDER = { single: 0, ep: 1, album: 2 };
const DAYS = ["dom","lun","mar","mié","jue","vie","sáb"];
const MONTHS = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const MONTHS_LONG = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const svg = (p, extra) => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill-rule="evenodd"' + (extra || "") + '>' + p + '</svg>';
const ICONS = {
  play: svg('<path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z"/>'),
  pause: svg('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>'),
  plus: svg('<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>'),
  check: svg('<path d="M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z"/>'),
  ext: svg('<path d="M14 4h6v6h-2V7.4l-7.3 7.3-1.4-1.4L16.6 6H14zM5 6h6v2H6v10h10v-5h2v7H4V6z"/>'),
  spotify: svg('<path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-1.02-.12-1.14-.6-.12-.48.12-1.02.6-1.14C9.6 9.9 15 10.56 18.72 12.84c.36.18.54.78.24 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z"/>'),
  heart: svg('<path d="M12 20.3s-7.4-4.5-9.5-9C1.1 8 3.1 4.6 6.6 4.6c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.5 0 5.5 3.4 4.1 6.7-2.1 4.5-9.5 9-9.5 9z"/>'),
  more: svg('<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>'),
  grip: svg('<circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/>'),
  close: svg('<path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z"/>'),
  up: svg('<path d="m12 7 6 6-1.4 1.4L12 9.8l-4.6 4.6L6 13z"/>'),
  down: svg('<path d="m12 17-6-6 1.4-1.4 4.6 4.6 4.6-4.6L18 11z"/>'),
  next: svg('<path d="M6 5.5v13l9-6.5zM16 5.5h2v13h-2z"/>'),
  prev: svg('<path d="M18 5.5v13l-9-6.5zM6 5.5h2v13H6z"/>'),
  spin: '<span class="spin">' + svg('<path d="M12 3a9 9 0 1 0 9 9h-2.2A6.8 6.8 0 1 1 12 5.2z"/>') + '</span>',
  eq: '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>'
};
let data = null, cur = null, nowId = null, nowPaused = true, loadingId = null, loadTimer = null, queue = [];
let saveWarned = false, panelOpen = false, scopeOpen = false;
let lite = false, snd = false;
const trackIndex = new Map();
const genreMaps = new Map();  // género -> Map(id -> tema): un mismo tema puede estar en dos géneros
const codes = new Map();      // género -> código de canal de 3 letras
const $ = id => document.getElementById(id);
const RM = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function ibtn(cls, icon, label) {
  const b = el("button", cls); b.type = "button"; b.innerHTML = ICONS[icon]; b.setAttribute("aria-label", label); b.title = label;
  return b;
}
const safeImg = u => (typeof u === "string" && u.startsWith("https://")) ? u : null;
const pad = n => String(n).padStart(2, "0");
const pad3 = n => String(n).padStart(3, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const dm = d => pad(d.getDate()) + "." + pad(d.getMonth() + 1);
function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof s === "string" ? s : "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function humanDate(s) {
  const d = parseDay(s);
  return d ? DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()] : (s || "");
}
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const wd = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - wd);
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 60)) + ":" + pad(s % 60); };
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const trackLink = id => "https://open.spotify.com/track/" + id;
function genreColor(name) {
  const n = (name || "").toLowerCase();
  for (const [k, c] of GENRE_COLORS) if (n.includes(k)) return c;
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
// Código de canal: primera letra + consonantes (o iniciales si son varias palabras); único y estable.
function codeCandidates(name) {
  const words = norm(name).toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return ["GEN"];
  const cons = w => w.slice(1).replace(/[AEIOU]/g, "");
  const last = words[words.length - 1];
  let c = words.length === 1 ? last[0] + cons(last) : words.map(w => w[0]).join("") + cons(last);
  if (c.length < 3) c += last.slice(-1);
  const letters = words.join(""), out = [(c + letters + "XX").slice(0, 3)];
  for (let i = 1; i < letters.length; i++) for (let j = i + 1; j < letters.length; j++) out.push(letters[0] + letters[i] + letters[j]);
  return out;
}
function assignCodes(names) {
  codes.clear(); const used = new Set();
  for (const n of names) {
    let code = codeCandidates(n).find(c => !used.has(c));
    for (let k = 1; !code; k++) { const c = norm(n).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 1) + pad(k); if (!used.has(c)) code = c; }
    used.add(code); codes.set(n, code);
  }
}
const codeOf = g => codes.get(g) || "---";
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
function coverEl(t, px, sizes) {
  const w = el("div", "cv brk");
  const big = safeImg(t.image), small = safeImg(t.image_small) || big;
  if (!small) { w.appendChild(el("div", "nocover")); return w; }
  const i = el("img", "cover"); i.alt = ""; i.width = px; i.height = px; i.loading = "lazy"; i.decoding = "async"; i.src = small;
  if (big && big !== small) { i.srcset = small + " 64w, " + big + " 300w"; i.sizes = sizes || (px + "px"); }
  w.appendChild(i);
  return w;
}
function setSeg(bar, frac) {  // barra segmentada: se enciende de a celdas enteras
  if (!bar) return;
  const w = bar.clientWidth || 0, cells = Math.max(1, Math.floor((w + 2) / 6));
  const on = Math.round(Math.max(0, Math.min(1, frac || 0)) * cells);
  bar.style.setProperty("--p", (w ? on * 6 : Math.round((frac || 0) * 100)) + (w ? "px" : "%"));
}

// ---- Efectos (fx.js, opcional): si no cargó o falla, no pasa nada ----
function FX(name, ...args) {
  try { const f = window.RadarFX && window.RadarFX[name]; return typeof f === "function" ? f.apply(window.RadarFX, args) : undefined; }
  catch (e) { return undefined; }
}

// ---- Mensajes y "Deshacer" ----
let flashTimer = null, undoTimer = null;
function msg(text, kind, extra) {  // kind: ok | err | warn | info. extra: {action:{label,fn}, link:{href,text}}
  const m = $("msg");
  clearTimeout(flashTimer);
  m.textContent = text || ""; m.className = text ? kind : "";
  if (text && extra && extra.link && typeof extra.link.href === "string" && extra.link.href.startsWith("https://open.spotify.com/")) {
    const a = el("a", "", extra.link.text || "Abrir en Spotify"); a.href = extra.link.href; a.target = "_blank"; a.rel = "noopener";
    m.appendChild(a);
  }
  if (text && extra && extra.action) {
    const b = el("button", "btn mact", extra.action.label); b.type = "button"; b.onclick = extra.action.fn; m.appendChild(b);
  }
}
function flash(text) { msg(text, "ok"); flashTimer = setTimeout(() => { if ($("msg").textContent === text) msg("", ""); }, 2500); }
function hideUndo() { clearTimeout(undoTimer); $("undo").hidden = true; $("undo").textContent = ""; }
function showUndo(text, restore) {  // devuelve el botón Deshacer
  const u = $("undo"); u.textContent = "";
  const b = el("button", "btn", "Deshacer"); b.type = "button";
  b.onclick = () => { hideUndo(); restore(); };
  u.append(el("span", "", text), b); u.hidden = false;
  clearTimeout(undoTimer); undoTimer = setTimeout(hideUndo, 6000);
  return b;
}

// ---- Reproductor: un solo lugar para cambiar de técnica. ----
// Primero el iFrame API oficial de Spotify (play() recién cuando avisa que cargó); si no carga en ~4 s o falla,
// iframe común cambiando el src.
const player = (() => {
  let ctrl = null, state = "idle", scriptP = null, retries = 0, iframeMode = false, gen = 0, want = null, awaiting = null, awaitTimer = null;
  let last = { pos: 0, dur: 0 }, endedFor = null;
  const h = { update() {}, ended() {}, started() {}, fallback() {} };
  const host = () => $("embed");
  const uriOf = id => "spotify:track:" + id;
  function loadScript() {
    if (scriptP) return scriptP;
    scriptP = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 4000);
      window.onSpotifyIframeApiReady = api => { clearTimeout(timer); resolve(api); };
      const s = document.createElement("script");
      s.src = "https://open.spotify.com/embed/iframe-api/v1"; s.async = true;
      s.onerror = () => { clearTimeout(timer); reject(new Error("script")); };
      document.head.appendChild(s);
    });
    scriptP.catch(() => {});
    return scriptP;
  }
  function fallback(id, retry) {
    state = retry ? "idle" : "failed"; iframeMode = true; gen++; ctrl = null; awaiting = null; clearTimeout(awaitTimer);
    host().textContent = "";
    const f = document.createElement("iframe");
    f.title = "Reproductor de Spotify";
    f.setAttribute("allow", "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture");
    f.src = "https://open.spotify.com/embed/track/" + encodeURIComponent(id) + "?utm_source=generator";
    host().appendChild(f);
    h.fallback();
  }
  function kick() {
    if (!awaiting || !ctrl) return;
    awaiting = null; clearTimeout(awaitTimer);
    try { ctrl.play(); } catch (e) {}
  }
  function arm() { clearTimeout(awaitTimer); awaitTimer = setTimeout(kick, 1200); }
  function onUpdate(e) {
    const d = (e && e.data) || {};
    const uri = d.playingURI || d.uri || null;
    if (awaiting && uri && uri !== awaiting) return;  // aviso del tema anterior
    const dur = d.duration || 0, pos = d.position || 0;
    kick();
    if (d.isPaused && last.dur > 0 && last.pos > 0 && last.dur - last.pos < 2500 && (pos === 0 || pos >= dur - 300) && endedFor !== want) {
      endedFor = want; last = { pos: 0, dur: 0 }; h.ended(); return;
    }
    last = { pos, dur };
    h.update(!!d.isPaused, { pos, dur, buffering: !!d.isBuffering });
    if (!d.isPaused || d.isBuffering) h.started();
  }
  function request(uri) {
    awaiting = uri; endedFor = null; last = { pos: 0, dur: 0 };
    try { (ctrl.loadEntity || ctrl.loadUri).call(ctrl, uri); try { ctrl.play(); } catch (e2) {} arm(); }  // play() dentro del click; ready/update lo reintentan
    catch (e) { fallback(want); }
  }
  async function play(id) {
    want = id; endedFor = null; last = { pos: 0, dur: 0 };
    if (state === "failed") { fallback(id); return; }
    if (state === "ready" && ctrl) { request(uriOf(id)); return; }
    if (state === "loading") return;  // queda en `want`: se toca apenas cargue
    state = "loading"; const mine = ++gen;
    try {
      const api = await loadScript();
      if (mine !== gen) return;
      const box = el("div"); host().textContent = ""; host().appendChild(box);
      const first = uriOf(want);
      const c = await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timeout")), 4000);
        api.createController(box, { uri: first, width: "100%", height: 80 }, ctl => { clearTimeout(t); resolve(ctl); });
      });
      if (mine !== gen) return;  // llegó tarde, después del plan B
      ctrl = c; state = "ready"; iframeMode = false;
      c.addListener("ready", kick);
      c.addListener("playback_update", onUpdate);
      if (uriOf(want) !== first) request(uriOf(want)); else { awaiting = first; arm(); }
    } catch (e) {
      if (mine !== gen) return;
      const retry = !!e && e.message === "timeout" && retries < 2;  // solo si falló por demora: se reintenta en el próximo click
      if (retry) { retries++; scriptP = null; }
      fallback(want, retry);
    }
  }
  function toggle() { try { ctrl.togglePlay(); } catch (e) {} }
  return { play, toggle, h, canPause: () => state === "ready" && !!ctrl, failed: () => iframeMode };
})();

// ---- Preferencias y escuchados ----
let heard = new Set();
function loadHeard() {
  const a = store.get(HEARD_KEY);
  heard = new Set(Array.isArray(a) ? a.filter(x => typeof x === "string" && /^[A-Za-z0-9]{1,40}$/.test(x)).slice(-MAX_HEARD) : []);
}
function getPrefs() {  // el origen se comparte con otras páginas: se valida todo
  const p = store.get(PREFS_KEY), o = {};
  if (p && typeof p === "object" && !Array.isArray(p)) {
    if (typeof p.genre === "string" && p.genre.length <= 100) o.genre = p.genre;
    if (["fecha", "artista", "tipo"].includes(p.sort)) o.sort = p.sort;
    if (typeof p.lite === "boolean") o.lite = p.lite;
    if (typeof p.snd === "boolean") o.snd = p.snd;
    if (typeof p.slot === "boolean") o.slot = p.slot;
  }
  return o;
}
function setPref(k, v) { const p = getPrefs(); p[k] = v; store.set(PREFS_KEY, p); }
function saveHeard() {
  let arr = [...heard]; if (arr.length > MAX_HEARD) { arr = arr.slice(-MAX_HEARD); heard = new Set(arr); }
  store.set(HEARD_KEY, arr);
}
function pruneHeard() {
  if (!trackIndex.size || !data || data.error || data.genres.some(g => g.error)) return;  // lectura incompleta: no se borra nada
  const n = heard.size; heard = new Set([...heard].filter(id => trackIndex.has(id)));
  if (heard.size !== n) saveHeard();
}
function markHeard(id) { if (heard.has(id)) return; heard.add(id); saveHeard(); paintTabs(); }

// ---- Corazones (marca local; si hay cuenta, también a los Me gusta de Spotify; solo agrega) ----
const LIKES_KEY = "radar.likes", PENDING_KEY = "radar.likes.pending", SENT_KEY = "radar.likes.sent", MAX_LIKES = 5000;
let likes = new Set();    // corazones de este navegador
let pending = new Set();  // con corazón pero todavía sin confirmar en los Me gusta de Spotify
let sent = new Set();     // confirmados en Spotify (para avisar bien al sacar el corazón)
const idList = a => Array.isArray(a) ? a.filter(x => typeof x === "string" && /^[A-Za-z0-9]{22}$/.test(x)).slice(-MAX_LIKES) : [];
function loadLikes() {
  likes = new Set(idList(store.get(LIKES_KEY)));
  sent = new Set(idList(store.get(SENT_KEY)));
  const raw = store.get(PENDING_KEY);  // sin dato (corazones de antes): todo lo no confirmado queda pendiente
  pending = new Set((raw === null ? [...likes].filter(id => !sent.has(id)) : idList(raw)).filter(id => likes.has(id)));
  if (raw === null && pending.size) store.set(PENDING_KEY, [...pending]);
}
function saveLikes() {
  let arr = [...likes]; if (arr.length > MAX_LIKES) { arr = arr.slice(-MAX_LIKES); likes = new Set(arr); }
  store.set(LIKES_KEY, arr);
  for (const id of [...pending]) if (!likes.has(id)) pending.delete(id);
  store.set(PENDING_KEY, [...pending].slice(-MAX_LIKES));
  store.set(SENT_KEY, [...sent].slice(-MAX_LIKES));
}

// ---- Modo liviano y sonido ----
function setLite(on, persist) {
  lite = !!on; document.body.classList.toggle("lite", lite);
  $("lite").setAttribute("aria-checked", String(lite));
  if (persist) setPref("lite", lite);
  FX("setLite", lite);
}
function setSound(on, persist) {
  snd = !!on; $("snd").setAttribute("aria-checked", String(snd));
  if (persist) setPref("snd", snd);
  FX("setSound", snd);
  if (snd && persist) FX("bleep", "ok");
}
$("lite").onclick = () => setLite(!lite, true);
$("snd").onclick = () => setSound(!snd, true);

// ---- Reproducción en la página ----
let gotPlay = false, needTap = false, tapTimer = null;
let prog = { id: null, pos: 0, dur: 0, at: 0, paused: true, buffering: false }, progTimer = null;
function findTrack(id) { return trackIndex.get(id) || cartAll().find(t => t.id === id) || null; }
function playTrack(id, q, force) {
  if (!force && id === nowId && player.canPause()) { player.toggle(); return; }
  if (q) queue = q;
  nowId = id; nowPaused = false; markHeard(id);
  gotPlay = false; needTap = false; clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { if (nowId === id && !gotPlay) { needTap = true; refreshPlay(true); measureBar(); } }, 3000);
  loadingId = id; clearTimeout(loadTimer);
  loadTimer = setTimeout(() => { loadingId = null; refreshPlay(true); }, 8000);
  prog = { id, pos: 0, dur: 0, at: performance.now(), paused: true, buffering: true };
  $("foot").hidden = false; measureBar();
  player.play(id);
  showNow(); refreshPlay(true); paintProgress();
}
function step(dir) {
  if (!queue.length) return;
  let i = queue.indexOf(nowId);
  i = i < 0 ? (dir > 0 ? 0 : queue.length - 1) : i + dir;
  if (i < 0 || i >= queue.length) return;
  playTrack(queue[i], null, true);
}
function showNow() {
  const t = findTrack(nowId);
  $("nowt").textContent = t ? t.name : ""; $("nowt").title = t ? t.name : "";
  const a = t ? t.artists.join(", ") : ""; $("nowa").textContent = a; $("nowa").title = a;
  const old = document.querySelector("#now .cover, #now .nocover");
  const fresh = t ? coverEl(t, 56).firstChild : el("div", "nocover");
  old.replaceWith(fresh);
  const add = $("nowadd");
  add.innerHTML = ICONS.plus + "<span>Sumar</span>";
  $("nowsp").hidden = !t; if (t) { $("nowsp").href = trackLink(t.id); $("nowsp").setAttribute("aria-label", "Abrir " + t.name + " en Spotify"); }
  paintLike($("nowlike"));
  add.disabled = !t || inDraft(nowId);
  if (t) FX("decipher", $("nowt"), t.name);
}
let lastKey = "";
function playState(id) {
  if (loadingId === id) return "loading";
  if (id === nowId && !nowPaused && player.canPause()) return "playing";
  return "idle";
}
function paintPlayBtn(b) {
  const id = b.dataset.id, st = playState(id), t = findTrack(id), name = t ? t.name : "";
  b.innerHTML = st === "loading" ? ICONS.spin : st === "playing" ? ICONS.eq : ICONS.play;
  b.setAttribute("aria-label", (st === "playing" ? "Pausar " : "Escuchar ") + name);
  b.title = b.getAttribute("aria-label");
}
const audible = () => !!nowId && ((!nowPaused && player.canPause()) || player.failed());
function refreshPlay(force) {
  const key = [nowId, nowPaused, loadingId, player.canPause(), player.failed()].join("|");
  if (!force && key === lastKey) return;  // nada cambió: no se toca el DOM
  lastKey = key;
  for (const li of document.querySelectorAll("li.row")) {
    const id = li.dataset.id;
    li.classList.toggle("playing", id === nowId);
    li.classList.toggle("heard", heard.has(id) && id !== nowId);
    const ht = li.querySelector(".tag.heardt"); if (ht) ht.hidden = !heard.has(id);
  }
  for (const li of document.querySelectorAll("#cgroups li")) li.classList.toggle("playing", li.dataset.id === nowId);
  for (const b of document.querySelectorAll("button.pl")) paintPlayBtn(b);
  const pp = $("pp"), st = nowId ? playState(nowId) : "idle";
  pp.innerHTML = st === "loading" ? ICONS.spin : st === "playing" ? ICONS.pause : ICONS.play;
  pp.setAttribute("aria-label", st === "playing" ? "Pausar" : "Seguir"); pp.hidden = !player.canPause() && player.failed();
  $("phint").hidden = !(player.failed() || needTap);
  paintSlot();
  $("nowlbl").textContent = st === "loading" ? "Buscando señal" : st === "playing" || player.failed() ? "Sonando" : "En pausa";
  document.body.classList.toggle("playing", audible());
  const t = nowId && findTrack(nowId);
  document.title = t && (st === "playing" || (player.failed() && nowId)) ? "▶ " + t.name + " — RadarNovedades" : "RadarNovedades";
  FX("setPlaying", nowId, { playing: st === "playing", loading: st === "loading", iframe: player.failed() });
  clearInterval(progTimer); progTimer = null;
  if (st === "playing") progTimer = setInterval(paintProgress, 500);
}
function curPos() { return prog.paused || prog.buffering ? prog.pos : Math.min(prog.dur || Infinity, prog.pos + performance.now() - prog.at); }
function paintProgress() {
  const known = !player.failed() && prog.id === nowId && prog.dur > 0;
  $("tpos").textContent = known ? mmss(curPos()) : "--:--";
  $("tdur").textContent = known ? mmss(prog.dur) : "--:--";
  setSeg($("prog"), known ? curPos() / prog.dur : 0);
}
player.h.update = (paused, info) => {
  if (!paused && !gotPlay) { gotPlay = true; if (needTap) { needTap = false; refreshPlay(true); } }
  if (info) {
    prog = { id: nowId, pos: info.pos, dur: info.dur, at: performance.now(), paused, buffering: info.buffering };
    FX("playback", { id: nowId, pos: info.pos, dur: info.dur, paused, buffering: info.buffering, mode: "api" });
    paintProgress();
  }
  if (nowPaused !== paused) { nowPaused = paused; refreshPlay(); }
};
player.h.started = () => { if (loadingId) { loadingId = null; clearTimeout(loadTimer); refreshPlay(true); } };
player.h.fallback = () => { loadingId = null; clearTimeout(loadTimer); refreshPlay(true); paintProgress(); FX("playback", { id: nowId, mode: "iframe" }); };
player.h.ended = () => { nowPaused = true; refreshPlay(true); step(1); };
function measureBar() {  // alto real del reproductor (y de la barra de Mi playlist en el celu) para el relleno de abajo
  const f = $("foot"), mobile = mq.matches, root = document.documentElement.style;
  root.setProperty("--bar-h", f.hidden ? "0px" : (f.offsetHeight + (mobile ? 0 : 8)) + "px");
  root.setProperty("--dock-h", mobile ? $("drawerbtn").offsetHeight + "px" : "0px");
  document.body.classList.toggle("hasfoot", !f.hidden);
}
if (window.ResizeObserver) { const ro = new ResizeObserver(measureBar); ro.observe($("foot")); ro.observe($("drawerbtn")); ro.observe($("slot")); }
window.addEventListener("resize", () => { measureBar(); placeUnderline(); paintReadouts(); paintProgress(); });
$("pp").onclick = () => { if (player.canPause()) player.toggle(); };
let slotShut = false;
function paintSlot() {
  const shut = slotShut && !player.failed() && !needTap;  // si hay que tocar ▶ adentro, no se esconde
  $("slot").classList.toggle("collapsed", shut);
  $("slotbtn").setAttribute("aria-expanded", String(!shut));
  $("slotbtn").innerHTML = shut ? ICONS.up : ICONS.down;
  $("slotbtn").disabled = player.failed() || needTap;
}
$("slotbtn").onclick = () => { slotShut = !slotShut; setPref("slot", slotShut); paintSlot(); measureBar(); };
$("prev").innerHTML = ICONS.prev; $("next").innerHTML = ICONS.next;
$("prev").onclick = () => step(-1); $("next").onclick = () => step(1);
$("nowadd").onclick = () => { const t = findTrack(nowId); if (t) sumar(t); };

// ---- Carrito (reemplaza a "Mi playlist"): temas agrupados por su género de origen ----
const CART_KEY = "radar.cart.v1", DEST_KEY = "radar.cartdest.v1", NOGENRE = "otros";
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const newGroups = () => Object.create(null);  // sin prototipo: "__proto__" o "constructor" no pueden romper nada
let cart = { groups: newGroups() };  // género -> [tema], en el orden del carrito
const collapsed = new Set();    // grupos plegados
const csel = new Set();         // ids seleccionados
let cartBusy = false;           // una operación con Spotify a la vez
const isTrackId = id => typeof id === "string" && /^[A-Za-z0-9]{22}$/.test(id);
function groupName(g) {  // solo géneros conocidos (si ya hay datos); lo demás va a "otros"
  if (typeof g !== "string" || !g || g.length > 100 || BAD_KEYS.has(g)) return NOGENRE;
  if (data && Array.isArray(data.genres) && !data.genres.some(x => x.genre === g)) return NOGENRE;
  return g;
}
function normalizeCart(c) {
  if (!c || typeof c !== "object" || !c.groups || typeof c.groups !== "object" || Array.isArray(c.groups)) return null;
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  const seen = new Set(), groups = newGroups();
  let n = 0;
  for (const [raw, list] of Object.entries(c.groups)) {
    const g = groupName(raw);
    if (!Array.isArray(list)) continue;
    for (const t of list) {
      if (n >= MAX_DRAFT) break;
      if (!t || !isTrackId(t.id) || seen.has(t.id)) continue;
      seen.add(t.id); n++;
      (groups[g] = groups[g] || []).push({ id: t.id, name: str(t.name, 300), genre: str(t.genre, 100) || g,
        artists: Array.isArray(t.artists) ? t.artists.filter(a => typeof a === "string").map(a => a.slice(0, 200)) : [],
        image: safeImg(t.image), image_small: safeImg(t.image_small) });
    }
  }
  return { groups };
}
function migrateDraft() {  // el borrador viejo de "Mi playlist" pasa al carrito, cada tema al grupo de su género
  const d = store.get(DRAFT_KEY);
  if (!d || !Array.isArray(d.tracks) || !d.tracks.length) return null;
  const groups = newGroups();
  for (const t of d.tracks) {
    if (!t || typeof t !== "object") continue;
    const g = typeof t.genre === "string" && t.genre.trim() ? t.genre.trim() : NOGENRE;
    (groups[g] = groups[g] || []).push(t);
  }
  return normalizeCart({ groups });
}
{
  try {
    const raw = store.get(CART_KEY), c = normalizeCart(raw);
    if (c) cart = c;
    else if (raw !== null) throw new Error("carrito ilegible");
    else { const m = migrateDraft(); if (m) { cart = m; store.set(CART_KEY, cart); } }
  } catch (e) {
    cart = { groups: newGroups() };
    try { localStorage.removeItem(CART_KEY); } catch (x) {}
    setTimeout(() => msg("El carrito guardado en este navegador estaba dañado y lo vacié.", "warn"), 0);
  }
}
function regroupCart() {  // con los datos de la semana: grupos con nombres desconocidos pasan a "otros"
  const c = normalizeCart(cart);
  if (c && JSON.stringify(c) !== JSON.stringify(cart)) { cart = c; saveCart(); }
}
const cartGenres = () => {  // todos los géneros (los de la semana y los que haya en el carrito)
  const order = data ? data.genres.map(g => g.genre) : [];
  return [...order, ...Object.keys(cart.groups).filter(g => !order.includes(g)).sort()];
};
const groupsInOrder = () => cartGenres().filter(g => (cart.groups[g] || []).length);
const cartAll = () => groupsInOrder().flatMap(g => cart.groups[g]);
const cartCount = () => Object.values(cart.groups).reduce((n, l) => n + l.length, 0);
function cartWhere(id) {
  for (const [g, l] of Object.entries(cart.groups)) { const i = l.findIndex(t => t.id === id); if (i >= 0) return { g, i }; }
  return null;
}
const inCart = id => !!cartWhere(id);
const inDraft = inCart;
const codeFor = g => codes.get(g) || codeCandidates(g)[0];
const SAVED_KEY = "radar.saved.v1";
const savedSigs = new Set((() => {  // lo ya guardado (o quizás guardado): nunca se manda dos veces lo mismo
  try { const a = JSON.parse(sessionStorage.getItem(SAVED_KEY) || "[]"); return Array.isArray(a) ? a.filter(x => typeof x === "string").slice(-50) : []; }
  catch (e) { return []; }
})());
function markSaved(sig) {
  savedSigs.add(sig);
  try { sessionStorage.setItem(SAVED_KEY, JSON.stringify([...savedSigs].slice(-50))); } catch (e) {}
}
function saveCart() {
  if (store.set(CART_KEY, cart)) { saveWarned = false; return; }
  if (!saveWarned) { saveWarned = true; msg("No pude guardar el carrito en este navegador; si cerrás la página se pierde.", "err"); }
}
const snapCart = () => ({ groups: Object.assign(newGroups(), JSON.parse(JSON.stringify(cart.groups))) });
function afterCartChange(focus) {
  for (const id of [...csel]) if (!inCart(id)) csel.delete(id);
  saveCart(); renderPanel(focus); paintAddButtons(); if (typeof paintLikes === "function") paintLikes();
}
function cartPush(t, g) {
  const grp = groupName(g || t.genre || cur || NOGENRE);
  (cart.groups[grp] = cart.groups[grp] || []).push({ id: t.id, name: t.name, artists: t.artists, image: safeImg(t.image),
    image_small: safeImg(t.image_small), genre: t.genre || grp });
}
function sumar(t) {
  if (!t || inCart(t.id)) return;
  if (cartCount() >= MAX_DRAFT) { msg("El carrito admite hasta 500 temas.", "err"); return; }
  cartPush(t); afterCartChange();
  flash("Sumé «" + t.name + "» al carrito (" + (t.genre || cur) + ").");
  if (!audible()) FX("bleep", "ok");
}
function sumarTodos() {
  const list = visibleTracks(); let n = 0, full = false;
  for (const t of list) {
    if (inCart(t.id)) continue;
    if (cartCount() >= MAX_DRAFT) { full = true; break; }
    cartPush(t); n++;
  }
  afterCartChange();
  if (full) msg("Sumé " + n + ". El carrito admite hasta 500 temas.", "err");
  else flash(n ? "Sumé " + n + " temas al carrito." : "Ya estaban todos en el carrito.");
}
function moveTo(id, g2, index) {  // a otro grupo o a otra posición del mismo
  const w = cartWhere(id); if (!w) return false;
  g2 = groupName(g2);
  const [t] = cart.groups[w.g].splice(w.i, 1);
  const list = cart.groups[g2] = cart.groups[g2] || [];
  list.splice(index === undefined ? list.length : Math.max(0, Math.min(index, list.length)), 0, t);
  for (const g of Object.keys(cart.groups)) if (!cart.groups[g].length) delete cart.groups[g];
  return true;
}
function cartUndo(text, snap) { return showUndo(text, () => { cart = snap; afterCartChange(); }); }
function moveWithUndo(id, g2, index) {
  const w = cartWhere(id); if (!w) return;
  const t = cart.groups[w.g][w.i], snap = snapCart();
  if (w.g === g2 && (index === undefined || index === w.i)) return;
  if (!moveTo(id, g2, index)) return;
  collapsed.delete(g2);
  afterCartChange({ id, act: "menu" });
  if (w.g !== g2) cartUndo("Moví «" + t.name + "» a " + g2 + ".", snap);
}
function removeFromCart(id) {
  const w = cartWhere(id); if (!w) return;
  const snap = snapCart(), t = cart.groups[w.g][w.i];
  cart.groups[w.g].splice(w.i, 1);
  const rest = cart.groups[w.g], next = rest[w.i] || rest[w.i - 1];
  if (!rest.length) delete cart.groups[w.g];
  afterCartChange(next ? { id: next.id, act: "rm" } : null);
  const ub = cartUndo("Quité «" + t.name + "».", snap);
  if (!next) ub.focus();  // nunca a un campo de texto (abriría el teclado del celu)
}
function uncart(id, btn) {
  const w = cartWhere(id); if (!w) return;
  const snap = snapCart(), t = cart.groups[w.g][w.i];
  cart.groups[w.g].splice(w.i, 1);
  if (!cart.groups[w.g].length) delete cart.groups[w.g];
  afterCartChange();
  cartUndo("Saqué «" + t.name + "» del carrito.", snap);
  if (btn && document.contains(btn)) btn.focus();
}
function heartBtn(id, cls) {
  const b = el("button", "ib lk " + (cls || "")); b.type = "button"; b.dataset.like = id; b.innerHTML = ICONS.heart;
  b.onclick = () => toggleLike(id, b);
  paintLike(b);
  return b;
}
function paintLike(b) {
  const id = b.dataset.like || nowId, on = !!id && likes.has(id), t = id && findTrack(id), name = t ? t.name : "";
  b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
  b.setAttribute("aria-label", on ? "Sacar el corazón de " + name : "Corazón a " + name);
  b.title = (on ? "Sacar el corazón" : "Corazón") + " (L)";
}
function paintLikes() {
  for (const b of document.querySelectorAll("button[data-like]")) paintLike(b);
  paintLike($("nowlike"));
  $("rlikes").textContent = pad3(likes.size);
  $("sumlikes").disabled = !likedHere().some(t => !inCart(t.id));
  const sv = $("savelikes"), n = [...pending].filter(id => likes.has(id)).length;
  sv.hidden = !canSendLikes(); sv.disabled = likeSending || likesPaused();
  sv.textContent = "Guardar corazones en Me gusta (" + n + ")";
}
const likedOnly = () => $("likedonly").getAttribute("aria-pressed") === "true";
function likedHere() {  // los con corazón del género actual (o de lo que se ve, buscando en todos)
  const g = genre();
  return (allMode() ? visibleTracks() : g ? g.tracks : []).filter(t => likes.has(t.id));
}
function toggleLike(id, btn) {
  if (!id) return;
  if (likes.has(id)) {  // solo la marca local: en Spotify no se borra nada
    const wasSent = sent.has(id), wasPending = pending.has(id);
    likes.delete(id); pending.delete(id); likeQueue = likeQueue.filter(x => x !== id);
    saveLikes(); afterLikeChange(id);
    showUndo(wasSent ? "Sacado de tus corazones. En Spotify sigue en tus Me gusta." : "Sacado de tus corazones.", () => {
      likes.add(id); if (wasPending) pending.add(id); saveLikes(); afterLikeChange(id);
    });
    return;
  }
  likes.add(id); if (!sent.has(id)) pending.add(id); saveLikes(); afterLikeChange(id);
  if (btn) { btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop"); }
  if (!audible()) FX("bleep", "ok");
  if (pending.has(id)) queueRemoteLike(id);
}
function afterLikeChange(id) {
  if (likedOnly()) {  // la lista filtrada cambia: se recalcula y el foco vuelve al corazón si sigue a la vista
    const had = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.like === id;
    renderList();
    if (had) { const b = document.querySelector('#list button.lka[data-like="' + id + '"]'); if (b) b.focus(); }
  }
  paintLikes();
}
let likeQueue = [], likeTimer = null, likeOff = false, likeErrShown = false, likeHintShown = false, likeSending = false;
let likePausedUntil = 0;
function remoteLikeMode() {
  if (LOCAL) return "local";
  if (auth.ready && auth.loggedIn) return "friend";
  return auth.ready ? "hint" : null;
}
const likesPaused = () => Date.now() < likePausedUntil;
function queueRemoteLike(id) {
  const mode = remoteLikeMode();
  if (mode === "hint") {
    if (!likeHintShown) { likeHintShown = true; msg("Conectá Spotify para que también se guarden en tus Me gusta", "info", { action: { label: "Conectar Spotify", fn: authLogin } }); }
    return;
  }
  if (!mode || likeOff || likesPaused()) return;  // queda pendiente: se manda con el botón
  if (!likeQueue.includes(id)) likeQueue.push(id);
  clearTimeout(likeTimer);
  likeTimer = setTimeout(flushLikes, likeQueue.length >= 40 ? 0 : 700);  // los corazones seguidos van juntos
}
function sendLikes(ids) { return LOCAL ? api("/api/like", { track_ids: ids }) : A().likeTracks(ids); }
function confirmLikes(ids) { for (const id of ids) { pending.delete(id); sent.add(id); } saveLikes(); paintLikes(); }
async function flushLikes() {
  if (likeSending || likeOff || likesPaused()) return;
  const ids = likeQueue.splice(0, 40).filter(id => likes.has(id) && pending.has(id)); if (!ids.length) return;
  likeSending = true;
  try { await sendLikes(ids); confirmLikes(ids); flash(ids.length === 1 ? "Guardado en tus Me gusta." : "Guardé " + ids.length + " en tus Me gusta."); }
  catch (e) { likeFail(e); }  // los ids siguen en "pendientes": no se pierden
  finally { likeSending = false; paintLikes(); }
  if (likeQueue.length && !likeOff && !likesPaused()) flushLikes();
}
function likeFail(e) {
  const code = e && e.code;
  likeQueue = [];
  if (code === "rate_limited") {  // pausa: nada de PUT hasta que pase (mínimo 30 s)
    const wait = Math.max(30, Number(e.retryAfter) || 0);
    likePausedUntil = Date.now() + wait * 1000;
    setTimeout(paintLikes, wait * 1000 + 50);
    msg("Spotify pidió esperar " + wait + " s. Los corazones quedaron marcados y los guardo cuando toques «Guardar corazones».", "warn");
    return;
  }
  if (code === "need_scope" || code === "needs_reconnect" || code === "not_allowed") {
    likeOff = true;  // no se reintenta solo: los corazones quedan acá
    if (!likeErrShown) {
      likeErrShown = true;
      const text = (e && e.message) || "No pude guardar en tus Me gusta.";
      if (code === "needs_reconnect") msg(text, "warn", { action: { label: "Conectar Spotify", fn: authLogin } });
      else msg(text + (code === "not_allowed" ? " Los corazones quedan marcados acá." : ""), code === "need_scope" ? "warn" : "err");
    }
    return;
  }
  if (!likeErrShown) { likeErrShown = true; msg(((e && e.message) || "No pude guardar en tus Me gusta.") + " El corazón quedó marcado acá.", "err"); }
}
const canSendLikes = () => (LOCAL || (auth.ready && auth.loggedIn)) && !likeOff && pending.size > 0;
async function savePendingLikes() {  // solo con un clic: manda los pendientes
  if (!canSendLikes() || likeSending) return;
  if (likesPaused()) { msg("Spotify pidió esperar; probá de nuevo en un rato.", "warn"); return; }
  const ids = [...pending].filter(id => likes.has(id)); let done = 0;
  likeSending = true; paintLikes();
  try {
    for (let k = 0; k < ids.length; k += 40) {
      const part = ids.slice(k, k + 40);
      await sendLikes(part); confirmLikes(part); done += part.length;
    }
    msg("Listo: guardé " + done + (done === 1 ? " tema" : " temas") + " en tus Me gusta.", "ok");
  } catch (e) { likeErrShown = false; likeFail(e); }
  finally { likeSending = false; paintLikes(); }
}
function sumarLikes() {
  const list = likedHere().filter(t => !inCart(t.id));
  if (!list.length) { flash("No hay temas con corazón para sumar."); return; }
  let n = 0, full = false;
  for (const t of list) { if (cartCount() >= MAX_DRAFT) { full = true; break; } cartPush(t); n++; }
  afterCartChange();
  if (full) msg("Sumé " + n + " de " + list.length + ". El carrito admite hasta 500 temas.", "err");
  else flash(n === 1 ? "Sumé 1 tema con corazón al carrito." : "Sumé " + n + " temas con corazón al carrito.");
}
$("likedonly").onclick = () => { const b = $("likedonly"); b.setAttribute("aria-pressed", String(!likedOnly())); renderList(); };
$("sumlikes").onclick = sumarLikes;
$("savelikes").onclick = savePendingLikes;
$("nowlike").innerHTML = ICONS.heart;
$("nowlike").onclick = () => toggleLike(nowId, $("nowlike"));
$("nowsp").innerHTML = ICONS.spotify;
function selIds() { return cartAll().filter(t => csel.has(t.id)).map(t => t.id); }
function selGroups(ids) { const s = new Set(ids); return groupsInOrder().filter(g => cart.groups[g].some(t => s.has(t.id))); }
const targetIds = () => { const s = selIds(); return s.length ? s : cartAll().map(t => t.id); };
function canSave() {
  if (LOCAL) return { ok: true };
  if (auth.ready && auth.loggedIn) return { ok: true };
  if (auth.ready) return { ok: false, why: "Para guardar en tu Spotify, conectate arriba (Conectar Spotify). Mientras tanto: Copiar links." };
  return { ok: false, why: "Copiá los links y pegalos en una playlist de Spotify de escritorio." };
}
function paintCartBar() {
  const n = cartCount(), s = selIds().length, all = $("callsel"), can = canSave();
  all.checked = n > 0 && s === n; all.indeterminate = s > 0 && s < n; all.disabled = !n;
  $("selcount").textContent = pad3(s) + (s === 1 ? " seleccionado" : " seleccionados");
  setSeg($("selbar"), n ? s / n : 0);
  $("cnew").hidden = $("cadd").hidden = !can.ok;
  $("cnew").disabled = $("cadd").disabled = !s || cartBusy;
  $("cnew").textContent = cartBusy ? "Guardando..." : "Playlist nueva";
  $("savehint").textContent = !n ? "" : !can.ok ? can.why : s ? "" : "Elegí temas con las casillas (o un grupo entero) para guardarlos.";
  const scope = s ? " (" + s + ")" : "";
  $("plisten").textContent = "Escuchar" + scope; $("pcopy").textContent = "Copiar links" + scope; $("pshare").textContent = "Compartir" + scope;
  $("plisten").disabled = $("pcopy").disabled = !n; $("pclear").disabled = !n;
}
function renderPanel(focus) {
  const n = cartCount(), box = $("cgroups"), groups = groupsInOrder();
  $("pbadge").textContent = n; $("fabn").textContent = n;
  $("pcount").textContent = n ? pad3(n) + (n === 1 ? " tema · " : " temas · ") + groups.length + (groups.length === 1 ? " grupo" : " grupos") : "";
  box.textContent = "";
  if (!n) box.appendChild(el("p", "hint cempty", "Vacío. Sumá temas con el + de cada fila: quedan agrupados por género."));
  for (const g of groups) {
    const list = cart.groups[g], sec = el("section", "cgroup acc"), open = !collapsed.has(g);
    sec.dataset.genre = g; sec.style.setProperty("--acc", genreColor(g));
    const hd = el("div", "ghd");
    const gs = el("input", "gsel"); gs.type = "checkbox"; gs.setAttribute("aria-label", "Todo el grupo " + g);
    const k = list.filter(t => csel.has(t.id)).length; gs.checked = k === list.length; gs.indeterminate = k > 0 && k < list.length;
    gs.onchange = () => { for (const t of list) gs.checked ? csel.add(t.id) : csel.delete(t.id); renderPanel({ genre: g, act: "gsel" }); };
    const tg = el("button", "gtoggle"); tg.type = "button"; tg.setAttribute("aria-expanded", String(open));
    tg.setAttribute("aria-label", g + ", " + list.length + (list.length === 1 ? " tema" : " temas") + (open ? "" : ", plegado"));
    const code = el("span", "code", codeFor(g)), chev = el("span", "chev"); chev.innerHTML = open ? ICONS.up : ICONS.down;
    tg.append(code, el("span", "gn", g), el("span", "val", pad(list.length)), chev);
    tg.onclick = () => { open ? collapsed.add(g) : collapsed.delete(g); renderPanel({ genre: g, act: "toggle" }); };
    const gw = el("label", "ckw"); gw.appendChild(gs);  // zona de toque de 44px
    hd.append(gw, tg);
    hd.addEventListener("dragover", e => { if (Array.from(e.dataTransfer.types || []).includes(MIME)) { e.preventDefault(); hd.classList.add("over"); } });
    hd.addEventListener("dragleave", () => hd.classList.remove("over"));
    hd.addEventListener("drop", e => {
      hd.classList.remove("over");
      const id = e.dataTransfer.getData(MIME); if (!isTrackId(id)) return;
      e.preventDefault(); moveWithUndo(id, g);
    });
    sec.appendChild(hd);
    if (open) {
      const ul = el("ul", "glist");
      list.forEach((t, i) => {
        const li = el("li"); li.draggable = true; li.dataset.id = t.id; li.classList.toggle("playing", t.id === nowId);
        li.addEventListener("dragstart", e => { e.dataTransfer.setData(MIME, t.id); e.dataTransfer.effectAllowed = "move"; li.classList.add("dragging"); });
        li.addEventListener("dragend", () => li.classList.remove("dragging"));
        li.addEventListener("dragover", e => { if (Array.from(e.dataTransfer.types || []).includes(MIME)) { e.preventDefault(); li.classList.add("over"); } });
        li.addEventListener("dragleave", () => li.classList.remove("over"));
        li.addEventListener("drop", e => {
          li.classList.remove("over");
          const id = e.dataTransfer.getData(MIME); if (!isTrackId(id) || id === t.id) return;
          e.preventDefault(); e.stopPropagation(); moveWithUndo(id, g, i);
        });
        const grip = el("span", "grip"); grip.innerHTML = ICONS.grip; grip.setAttribute("aria-hidden", "true");
        const cb = el("input", "tsel"); cb.type = "checkbox"; cb.checked = csel.has(t.id); cb.setAttribute("aria-label", "Elegir " + t.name); cb.dataset.act = "sel";
        cb.onchange = () => { cb.checked ? csel.add(t.id) : csel.delete(t.id); renderPanel({ id: t.id, act: "sel" }); };
        const play = ibtn("ib mini pl", "play", "Escuchar " + t.name); play.dataset.id = t.id;
        play.onclick = () => playTrack(t.id, cartAll().map(x => x.id));
        const info = el("div", "info"), tt = el("div", "t", t.name), aa = el("div", "a", t.artists.join(", "));
        tt.title = t.name; aa.title = aa.textContent; info.append(tt, aa);
        const more = ibtn("ib mini", "more", "Mover o reordenar " + t.name); more.dataset.act = "menu"; more.setAttribute("aria-haspopup", "menu");
        more.onclick = () => openCartMenu(more, t.id);
        const rm = ibtn("ib mini rmx", "close", "Quitar " + t.name + " del carrito"); rm.dataset.act = "rm";
        rm.onclick = () => removeFromCart(t.id);
        const cw = el("label", "ckw"); cw.appendChild(cb);
        li.append(grip, cw, play, coverEl(t, 40), info, more, rm);
        ul.appendChild(li);
      });
      sec.appendChild(ul);
    }
    box.appendChild(sec);
  }
  for (const b of box.querySelectorAll("button.pl")) paintPlayBtn(b);
  paintCartBar();
  if (focus) {
    let target = null;
    if (focus.genre) { const sec = [...box.children].find(x => x.dataset && x.dataset.genre === focus.genre); target = sec && sec.querySelector(focus.act === "gsel" ? ".gsel" : ".gtoggle"); }
    else { const li = [...box.querySelectorAll("li")].find(x => x.dataset.id === focus.id); target = li && li.querySelector('[data-act="' + focus.act + '"]'); }
    if (target) target.focus();
  }
}
$("callsel").onchange = e => { for (const t of cartAll()) e.target.checked ? csel.add(t.id) : csel.delete(t.id); renderPanel(); };
$("pclear").onclick = () => {
  const n = cartCount(); if (!n) return;
  const snap = snapCart(); cart = { groups: newGroups() }; csel.clear(); $("manual").hidden = true; $("cresult").textContent = ""; afterCartChange();
  cartUndo("Vaciaste el carrito (" + n + ").", snap).focus();
};
$("plisten").onclick = () => { const ids = targetIds(); if (ids.length) playTrack(ids[0], ids, true); };

// Menú de cada tema: subir, bajar, mover a otro grupo (sirve con teclado y en el celu), quitar
let menuBack = null;
function closeCartMenu(restore) {
  const m = $("cmenu"); if (m.hidden) return;
  m.hidden = true; m.textContent = "";
  if (restore !== false && menuBack && document.contains(menuBack)) try { menuBack.focus(); } catch (e) {}
}
function openCartMenu(btn, id) {
  const w = cartWhere(id); if (!w) return;
  const m = $("cmenu"); m.textContent = ""; menuBack = btn;
  const list = cart.groups[w.g];
  const item = (label, fn, off, g) => {
    const b = el("button", "mi" + (g ? " acc" : ""), label); b.type = "button"; b.setAttribute("role", "menuitem"); b.disabled = !!off;
    if (g) b.style.setProperty("--acc", genreColor(g));
    b.onclick = () => { closeCartMenu(false); fn(); };
    m.appendChild(b);
  };
  item("Subir", () => { moveTo(id, w.g, w.i - 1); afterCartChange({ id, act: "menu" }); }, w.i === 0);
  item("Bajar", () => { moveTo(id, w.g, w.i + 1); afterCartChange({ id, act: "menu" }); }, w.i === list.length - 1);
  m.appendChild(el("span", "lbl mh", "Mover a"));
  for (const g of cartGenres()) if (g !== w.g) item(codeFor(g) + " · " + g, () => moveWithUndo(id, g), false, g);
  item("Quitar del carrito", () => removeFromCart(id));
  m.hidden = false;
  if (!mq.matches) {
    const r = btn.getBoundingClientRect(), h = m.offsetHeight || 300;
    m.style.left = Math.max(8, Math.min(window.innerWidth - 268, r.right - 260)) + "px";
    m.style.top = Math.max(8, r.bottom + h + 8 > window.innerHeight ? r.top - h - 4 : r.bottom + 4) + "px";
  } else { m.style.left = ""; m.style.top = ""; }
  const first = m.querySelector("button:not([disabled])"); if (first) first.focus();
}
$("cmenu").addEventListener("keydown", e => {
  const items = [...$("cmenu").querySelectorAll("button:not([disabled])")], i = items.indexOf(document.activeElement);
  if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); closeCartMenu(); }
  else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});
document.addEventListener("mousedown", e => { if (!$("cmenu").hidden && !e.target.closest("#cmenu")) closeCartMenu(false); });

async function copyText(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) {}
  const ta = el("textarea"); ta.value = text; ta.readOnly = true; ta.setAttribute("aria-hidden", "true"); ta.tabIndex = -1;
  ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0;";
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy") === true; } catch (e) {}
  ta.remove();
  return ok;
}
async function copyLinks(ids) {
  const text = ids.map(trackLink).join("\n"), n = ids.length;
  if (await copyText(text)) {
    $("manual").hidden = true;
    msg("Listo: copié " + n + " links. Pegalos en una playlist de Spotify de escritorio (Ctrl+V).", "ok");
  } else {
    if (panelHidden()) setPanel(true, false);
    const m = $("manual"); m.value = text; m.hidden = false; m.focus(); m.select();
    msg("No pude copiar solo. Copiá los links de la caja de abajo (Ctrl+C).", "err");
  }
}
const panelHidden = () => mq.matches && !panelOpen;
$("pcopy").onclick = () => { const ids = targetIds(); if (ids.length) copyLinks(ids); };
if (navigator.share) $("pshare").hidden = false;
$("pshare").onclick = async () => {
  const ids = new Set(targetIds()); if (!ids.size) return;
  const lines = cartAll().filter(t => ids.has(t.id)).map(t => (t.artists.join(", ") || "—") + " – " + t.name + "\n" + trackLink(t.id));
  try { await navigator.share({ title: "Carrito RadarNovedades", text: "Carrito RadarNovedades\n\n" + lines.join("\n\n") }); }
  catch (e) { if (!e || e.name !== "AbortError") msg("No pude abrir el menú de compartir.", "err"); }
};
window.addEventListener("storage", e => {
  if (e.key === CART_KEY) {
    cart = normalizeCart((() => { try { return JSON.parse(e.newValue || "null"); } catch (x) { return null; } })()) || { groups: newGroups() };
    afterCartChange();
  } else if (e.key === HEARD_KEY) { loadHeard(); paintTabs(); refreshPlay(true); }
  else if (e.key === LIKES_KEY || e.key === PENDING_KEY || e.key === SENT_KEY) { loadLikes(); paintLikes(); }
});

// Guardar: playlist nueva o agregar a una propia (página local: por el servidor; sitio: auth.js)
const RESERVED_NAME = /^(novedades|elegidos) /i;
const RESERVED_MSG = "Elegí otro nombre: los que empiezan con Novedades o Elegidos están reservados.";
let cartCtx = null, myPls = null, caSel = null;
function dlgErr(id, text) { $(id).textContent = text || ""; $(id).hidden = !text; }
function defaultName(groups) {
  return (groups.length === 1 ? "Radar " + groups[0] + " " + weekShort() : "Radar " + weekShort()).slice(0, 100);
}
function startCtx() {
  const ids = selIds();
  if (!ids.length || cartBusy || !canSave().ok) return null;
  return { ids, groups: selGroups(ids) };
}
function openNewDlg() {
  const ctx = startCtx(); if (!ctx) return;
  cartCtx = ctx;
  $("cnname").value = defaultName(ctx.groups); dlgErr("cnerr", "");
  $("cninfo").textContent = "Se crea una playlist nueva con " + ctx.ids.length + (ctx.ids.length === 1 ? " tema" : " temas") +
    (ctx.groups.length === 1 ? " de " + ctx.groups[0] + "." : " de " + ctx.groups.length + " grupos.");
  openDialog("cndlg", $("cnname"));
}
$("cnew").onclick = openNewDlg;
$("cncancel").onclick = () => closeDialog();
$("cnname").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("cnok").click(); } });
$("cnok").onclick = () => {
  if (!cartCtx || cartBusy) return;
  const name = $("cnname").value.trim();
  if (!name) { dlgErr("cnerr", "Poné un nombre para la playlist."); return; }
  if (RESERVED_NAME.test(name)) { dlgErr("cnerr", RESERVED_MSG); $("cnname").focus(); return; }
  const ctx = cartCtx, sig = "new|" + JSON.stringify([name, ctx.ids]);
  if (savedSigs.has(sig)) { dlgErr("cnerr", "Esa playlist ya la guardaste. Cambiale el nombre si querés otra."); return; }
  closeDialog();
  runCartOp(sig, ctx, { kind: "new", name });
};
function destMap() {
  const m = store.get(DEST_KEY), o = Object.create(null);
  if (m && typeof m === "object" && !Array.isArray(m)) for (const [g, v] of Object.entries(m))
    if (typeof g === "string" && g.length <= 100 && !BAD_KEYS.has(g) && v && typeof v === "object" && isTrackId(v.id))
      o[g] = { id: v.id, name: String(v.name || "").slice(0, 100) };
  return o;
}
function rememberDest(groups, dest) {
  const m = destMap(); for (const g of groups) m[g] = { id: dest.id, name: dest.name }; store.set(DEST_KEY, m);
}
async function loadMyPlaylists(refresh) {
  if (myPls && !refresh) return myPls;
  if (LOCAL) myPls = (await api("/api/my_playlists")).playlists || [];
  else myPls = (await A().listMyPlaylists({ refresh: !!refresh })).map(p => Object.assign({ kind: "other" }, p));
  return myPls;
}
function suggestScore(p, groups) {
  const last = destMap(); let s = 0;
  for (const g of groups) {
    if (last[g] && last[g].id === p.id) s = Math.max(s, 300);
    if (p.kind === "genre" && p.genre === g) s = Math.max(s, 200);
    if (p.kind === "elegidos" && p.genre === g) s = Math.max(s, 150);
  }
  return s;
}
const KIND_TAG = { genre: "GÉNERO", elegidos: "ELEGIDOS", created: "CREADA" };
async function openAddDlg() {
  const ctx = startCtx(); if (!ctx) return;
  cartCtx = ctx; caSel = null;
  $("caq").value = ""; dlgErr("caerr", ""); $("caconfirm").textContent = ""; $("caok").disabled = true; $("calist").textContent = "";
  openDialog("cadlg", $("caq"));
  await fillAddList(false);
}
async function fillAddList(refresh) {
  $("cainfo").textContent = "Leyendo tus playlists..."; $("carefresh").disabled = true;
  try { await loadMyPlaylists(refresh); }
  catch (e) {
    $("cainfo").textContent = "";
    const text = (e && e.message) || "No pude leer tus playlists.";
    if (!LOCAL && e && e.code === "expired") { closeDialog(); msg(text, "warn", { action: { label: "Conectar Spotify", fn: authLogin } }); }
    else dlgErr("caerr", text);
    return;
  } finally { $("carefresh").disabled = false; }
  paintAddList();
}
function paintAddList() {
  if (!myPls || dlgOpen !== "cadlg") return;
  const q = norm($("caq").value.trim()), groups = cartCtx ? cartCtx.groups : [], ul = $("calist");
  const rows = myPls.filter(p => !q || norm(p.name).includes(q)).map(p => [suggestScore(p, groups), p])
    .sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name, "es", { sensitivity: "base" }));
  ul.textContent = "";
  $("cainfo").textContent = !myPls.length ? "No encontré playlists tuyas." : rows.length ? myPls.length + " playlists tuyas" + (q ? " · " + rows.length + " coinciden" : "") : "Ninguna coincide.";
  for (const [score, p] of rows.slice(0, 200)) {
    const li = el("li"), b = el("button", "copt"); b.type = "button"; b.dataset.id = p.id;
    b.setAttribute("aria-pressed", String(!!caSel && caSel.id === p.id));
    if (p.genre) { b.classList.add("acc"); b.style.setProperty("--acc", genreColor(p.genre)); }
    const tag = KIND_TAG[p.kind]; if (tag) b.appendChild(el("span", "chip ktag", tag + (p.genre ? " · " + codeFor(p.genre) : "")));
    b.append(el("span", "cn", p.name), el("span", "val", pad3(p.total || 0)));
    if (score) b.appendChild(el("span", "chip sug", "Sugerida"));
    b.setAttribute("aria-label", p.name + ", " + (p.total || 0) + " temas" + (score ? ", sugerida" : ""));
    b.onclick = () => chooseDest(p);
    li.appendChild(b); ul.appendChild(li);
  }
}
function chooseDest(p) {
  caSel = p;
  for (const b of $("calist").querySelectorAll(".copt")) b.setAttribute("aria-pressed", String(b.dataset.id === p.id));
  const n = cartCtx ? cartCtx.ids.length : 0;
  $("caconfirm").textContent = (n === 1 ? "Se agrega 1 tema" : "Se agregan " + n + " temas") + " al final de «" + p.name + "». No se borra ni cambia nada.";
  $("caok").disabled = false; dlgErr("caerr", "");
}
$("cadd").onclick = openAddDlg;
$("cacancel").onclick = () => closeDialog();
$("caq").addEventListener("input", paintAddList);
$("carefresh").onclick = () => fillAddList(true);
$("caok").onclick = () => {
  if (!caSel || !cartCtx || cartBusy) return;
  const ctx = cartCtx, d = caSel, sig = null;  // agregar se puede repetir: no duplica (se revisa el destino)
  closeDialog();
  runCartOp(sig, ctx, { kind: "add", id: d.id, name: d.name, tag: d.kind, genre: d.genre });
};
async function runCartOp(sig, ctx, dest) {
  if (cartBusy) return;
  cartBusy = true; paintCartBar(); $("cresult").textContent = "";
  msg(dest.kind === "new" ? "Creando «" + dest.name + "» en Spotify..." : "Agregando " + ctx.ids.length + " temas a «" + dest.name + "»...", "info");
  try {
    let r;
    if (LOCAL) r = dest.kind === "new" ? await api("/api/cart/create", { name: dest.name, track_ids: ctx.ids })
      : await api("/api/cart/add", { playlist_id: dest.id, track_ids: ctx.ids });
    else r = dest.kind === "new" ? await A().savePlaylist({ name: dest.name, description: "Armada con RadarNovedades.", trackIds: ctx.ids })
      : await A().addToPlaylist({ playlistId: dest.id, trackIds: ctx.ids });
    if (sig) markSaved(sig);
    if (dest.kind === "add") rememberDest(ctx.groups, dest);
    else if (r && r.id) { myPls = null; rememberDest(ctx.groups, { id: r.id, name: r.name || dest.name }); }
    if (dest.tag === "elegidos" && dest.genre && genreMaps.has(dest.genre)) {
      for (const id of ctx.ids) { const t = genreMaps.get(dest.genre).get(id); if (t) t.in_elegidos = true; }
      updateRows();
    }
    showCartResult(ctx, dest, r || {});
  } catch (e) { cartFail(e, sig, ctx); }
  finally { cartBusy = false; paintCartBar(); }
}
function showCartResult(ctx, dest, r) {
  const name = r.name || dest.name, added = Number(r.added) || 0, skipped = Number(r.skipped) || 0;
  let text = dest.kind === "new" ? "Listo: creé «" + name + "» con " + added + (added === 1 ? " tema." : " temas.")
    : "Listo: «" + name + "»: se agregaron " + added + (skipped ? " · " + skipped + " ya estaban." : ".");
  if (!LOCAL && dest.kind === "add") text += " (Los repetidos se revisan por id de tema.)";
  if (r.warning) text += " " + r.warning;
  const news = LOCAL && Array.isArray(r.new_artists) && r.new_artists.length && r.genre
    ? "Entran al radar de " + r.genre + " desde el viernes: " + r.new_artists.join(", ") : "";
  msg(text + (news ? " " + news + "." : ""), "ok", { link: { href: r.url } });
  const box = $("cresult"); box.textContent = "";
  const line = el("p", "rline", text + " ");
  if (typeof r.url === "string" && r.url.startsWith("https://open.spotify.com/")) {
    const a = el("a", "", "Abrir en Spotify"); a.href = r.url; a.target = "_blank"; a.rel = "noopener"; line.appendChild(a);
  }
  box.appendChild(line);
  if (news) box.appendChild(el("p", "rnew", news));
  const ids = ctx.ids.filter(inCart);
  if (!ids.length) return;
  const offer = el("div", "roffer"), q = el("span", "", ids.length === 1 ? "¿Quitar ese tema del carrito?" : "¿Quitar esos " + ids.length + " temas del carrito?");
  const yes = el("button", "btn primary", "Quitar del carrito"); yes.type = "button";
  const no = el("button", "btn", "Dejar"); no.type = "button";
  yes.onclick = () => {
    const snap = snapCart();
    for (const id of ids) { const w = cartWhere(id); if (w) cart.groups[w.g].splice(w.i, 1); csel.delete(id); }
    for (const g of Object.keys(cart.groups)) if (!cart.groups[g].length) delete cart.groups[g];
    offer.remove(); afterCartChange();
    cartUndo(ids.length === 1 ? "Quité 1 tema del carrito." : "Quité " + ids.length + " temas del carrito.", snap);
  };
  no.onclick = () => offer.remove();
  offer.append(q, yes, no); box.appendChild(offer);
  if (!panelHidden()) yes.focus();
}
function cartFail(e, sig, ctx) {
  const code = e && e.code, text = (e && e.message) || "No pude guardar en Spotify.";
  if (LOCAL) { msg(text, e && e.status === 429 ? "warn" : "err"); return; }
  if (code === "busy") return;
  if (sig && (code === "partial" || code === "network")) markSaved(sig);  // una playlist nueva quizás creada: no otra igual
  if (code === "not_allowed") msg(text, "err", { action: { label: "Copiar links", fn: () => copyLinks(ctx.ids) } });
  else if (code === "expired") msg(text, "warn", { action: { label: "Conectar Spotify", fn: authLogin } });
  else if (code === "partial") msg(text, "warn", { link: { href: e.url } });
  else if (code === "rate_limited") msg(text, "warn", { action: { label: "Copiar links", fn: () => copyLinks(ctx.ids) } });
  else msg(text, "err");
}

// ---- Panel (cajón en el celu) y radar (hoja en el celu) ----
const mq = window.matchMedia("(max-width: 899px)");  // mismo corte que app.css
function syncPanel() {
  const mobile = mq.matches, open = mobile && panelOpen, shut = mobile && !panelOpen;
  const sOpen = mobile && scopeOpen;
  const p = $("panel");
  p.classList.toggle("open", open); p.inert = shut;
  if (shut) p.setAttribute("aria-hidden", "true"); else p.removeAttribute("aria-hidden");
  p.setAttribute("role", mobile ? "dialog" : "complementary");
  $("scope").classList.toggle("open", sOpen);
  $("scopestrip").setAttribute("aria-expanded", String(sOpen));
  $("backdrop").hidden = !(open || sOpen); document.body.classList.toggle("lock", open || sOpen);
  $("drawerbtn").setAttribute("aria-expanded", String(open));
  $("top").inert = open || sOpen; $("main").inert = open || sOpen;
  if (open) $("scope").inert = true; else $("scope").inert = false;
  if (sOpen) p.inert = true;
  FX("resize");
}
function setPanel(open, back) {
  panelOpen = open; if (open) scopeOpen = false; syncPanel();
  if (open) $("pclose").focus(); else if (back) $("drawerbtn").focus();
}
function setScope(open, back) {
  scopeOpen = open; if (open) panelOpen = false; syncPanel();
  if (open) $("scopeclose").focus(); else if (back) $("scopestrip").focus();
}
$("drawerbtn").onclick = () => setPanel(!panelOpen, false);
$("pclose").onclick = () => setPanel(false, true);
$("backdrop").onclick = () => { if (scopeOpen) setScope(false, true); else setPanel(false, true); };
$("scopestrip").onclick = () => setScope(true);
$("scopeclose").onclick = () => setScope(false, true);
if (mq.addEventListener) mq.addEventListener("change", syncPanel); else mq.addListener(syncPanel);

// ---- Datos y lista ----
async function api(path, body) {
  const opt = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Radar-Token": TOKEN },
    body: JSON.stringify(body)
  };
  const r = await fetch(path, opt);
  let j = {};
  try { j = await r.json(); } catch (e) {}
  if (!r.ok) { const e = new Error(j.error || ("Error " + r.status)); e.status = r.status; if (typeof j.code === "string") e.code = j.code; throw e; }
  return j;
}
const genre = () => data && data.genres.find(g => g.genre === cur);
function allMode() { return $("qall").checked && $("q").value.trim() !== ""; }
const unheardOn = () => $("unheard").getAttribute("aria-pressed") === "true";
function sortTracks(list) {
  const by = $("sort").value, date = t => t.date || "";
  const byDate = (x, y) => date(y).localeCompare(date(x));
  if (by === "artista") list.sort((x, y) => (x.artists[0] || "").localeCompare(y.artists[0] || "", "es", { sensitivity: "base" }) || byDate(x, y));
  else if (by === "tipo") list.sort((x, y) => (TYPE_ORDER[x.type] ?? 9) - (TYPE_ORDER[y.type] ?? 9) || byDate(x, y));
  else list.sort(byDate);
  return list;
}
function visibleTracks() {
  if (!data) return [];
  const q = norm($("q").value.trim());
  let list;
  if (allMode()) list = [...trackIndex.values()];
  else { const g = genre(); list = g ? g.tracks.slice() : []; }
  if (q) list = list.filter(t => norm(t.name + " " + t.artists.join(" ")).includes(q));
  if (unheardOn()) list = list.filter(t => !heard.has(t.id) || t.id === nowId);
  if (likedOnly()) list = list.filter(t => likes.has(t.id));
  return sortTracks(list);
}
function chip(cls, text, led) {
  const c = el("span", "chip " + cls);
  if (led) c.appendChild(el("span", "led"));
  c.appendChild(document.createTextNode(text));
  return c;
}
function buildRow(t, showGenre, i) {
  const li = el("li", "row brk"); li.dataset.id = t.id; li.style.setProperty("--i", String(Math.min(i, 10)));
  if (showGenre) { li.classList.add("acc"); li.style.setProperty("--acc", genreColor(t.genre)); }
  const idx = el("span", "idx", pad3(i + 1)); idx.setAttribute("aria-hidden", "true");
  const info = el("div", "info"), tt = el("div", "t", t.name), aa = el("div", "a", t.artists.join(", "));
  tt.title = t.name; aa.title = aa.textContent;
  const meta = el("div", "meta");
  const extm = el("a", "extm sp"); extm.href = trackLink(t.id); extm.target = "_blank"; extm.rel = "noopener";
  extm.innerHTML = ICONS.spotify; extm.setAttribute("aria-label", "Abrir " + t.name + " en Spotify"); extm.title = "Abrir en Spotify";
  meta.append(extm, heartBtn(t.id, "lkm"));
  if (showGenre) meta.appendChild(chip("gen", codeOf(t.genre) + " · " + t.genre));
  if (TYPE_LABEL[t.type]) meta.appendChild(chip(t.type, TYPE_LABEL[t.type]));
  if (t.date) meta.appendChild(chip("date", humanDate(t.date)));
  if (t.date && t.date === ymd(new Date())) meta.appendChild(chip("tag new", "Nuevo hoy", true));
  const ht = chip("tag heardt", "Escuchado", true); ht.hidden = !heard.has(t.id); meta.appendChild(ht);
  const il = chip("tag inl", "En carrito", true); il.hidden = !inCart(t.id); meta.appendChild(il);
  if (LOCAL && !showGenre) { const h = chip("tag have", "ya en Elegidos", true); h.hidden = true; meta.appendChild(h); }
  info.append(tt, aa, meta);
  const ext = el("a", "ib ext sp"); ext.href = trackLink(t.id); ext.target = "_blank"; ext.rel = "noopener";
  ext.innerHTML = ICONS.spotify; ext.setAttribute("aria-label", "Abrir " + t.name + " en Spotify"); ext.title = "Abrir en Spotify";
  const play = el("button", "ib pl"); play.type = "button"; play.dataset.id = t.id;
  play.onclick = () => playTrack(t.id, visibleTracks().map(x => x.id));
  const add = el("button", "ib addb"); add.type = "button"; add.dataset.add = t.id;
  add.onclick = () => { if (inCart(t.id)) uncart(t.id, add); else sumar(t); };
  const act = el("div", "actions"); act.append(ext, heartBtn(t.id, "lka"), play, add);
  li.append(idx, coverEl(t, 64, "64px"), info, act);
  return li;
}
function paintAddButtons() {
  for (const b of document.querySelectorAll("button[data-add]")) {
    const id = b.dataset.add, t = trackIndex.get(id), have = inDraft(id), name = t ? t.name : "";
    b.innerHTML = have ? ICONS.check : ICONS.plus; b.disabled = false; b.classList.toggle("on", have);
    b.setAttribute("aria-pressed", String(have));
    b.setAttribute("aria-label", have ? "Quitar " + name + " del carrito" : "Sumar " + name + " al carrito");
    b.title = b.getAttribute("aria-label");
    const li = b.closest("li.row"), il = li && li.querySelector(".tag.inl");
    if (il) il.hidden = !have;
  }
  if (nowId) $("nowadd").disabled = inDraft(nowId);
}
function rowTrack(id) {
  if (!allMode()) { const m = genreMaps.get(cur); if (m && m.has(id)) return m.get(id); }
  return trackIndex.get(id);
}
function updateRows() {
  for (const li of document.querySelectorAll("li.row")) {
    const t = rowTrack(li.dataset.id); if (!t) continue;
    const h = li.querySelector(".tag.have");
    if (h) h.hidden = !t.in_elegidos;
  }
  paintAddButtons(); refreshPlay(true); updateBar();
}
function stateBox(title, text, btnText, fn, code, bad) {  // vacío/error como mensaje de sistema
  const d = el("li", "state brk" + (bad ? " bad" : ""));
  d.append(el("span", "code", code || "SIN SEÑAL // 0 LANZAMIENTOS"), el("strong", "", title), el("span", "", text));
  if (btnText) { const b = el("button", "btn", btnText); b.type = "button"; b.onclick = fn; d.appendChild(b); }
  return d;
}
function setGenreHead(name, count, kind) {
  FX("cancel", $("gname"), $("gcountv"));
  $("gname").textContent = name; $("gname").removeAttribute("aria-label");
  const txt = count === null ? "" : count + (kind === "r" ? (count === 1 ? " resultado" : " resultados") : (count === 1 ? " tema" : " temas"));
  $("gcount").textContent = txt;
  $("gcountv").textContent = count === null ? "" : (kind === "r" ? "RES " : "TRK ") + pad3(count);
}
let lastVisible = [], enterTimer = null;
function renderList(retune) {
  const ul = $("list"); ul.textContent = "";
  const g = genre(), all = allMode();
  const color = genreColor(cur);
  document.documentElement.style.setProperty("--acc", color);
  $("gcode").textContent = all ? "TODOS" : codeOf(cur);
  $("scode").textContent = all ? "TODOS" : codeOf(cur);
  if (!data || (!g && !all)) {
    setGenreHead(all ? "Resultados" : (cur || ""), null);
    ul.appendChild(stateBox("Todavía no hay novedades", "Volvé el viernes: se actualizan cada semana."));
    lastVisible = []; paintScope([]); updateBar(); return;
  }
  if (!all && g.error && !data.error) {
    setGenreHead(cur, null);
    ul.appendChild(stateBox("No pude leer este género", g.error, null, null, "FALLA DE LECTURA // " + codeOf(cur), true));
    lastVisible = []; paintScope([]); updateBar(); return;
  }
  const list = visibleTracks(), filtered = $("q").value.trim() !== "" || unheardOn() || likedOnly();
  setGenreHead(all ? "Resultados" : cur, list.length, filtered ? "r" : "t");
  if (!list.length) {
    ul.appendChild(filtered ? stateBox("Nada por acá", "Probá con otra búsqueda o sacá el filtro.", null, null, "SIN COINCIDENCIAS // FILTRO")
      : stateBox("Esta semana no hay temas", "Todavía no salió nada en " + (g.genre || "este género") + ". Volvé el viernes."));
  }
  clearTimeout(enterTimer);
  if (retune) { ul.classList.remove("enter"); void ul.offsetWidth; ul.classList.add("enter"); enterTimer = setTimeout(() => ul.classList.remove("enter"), 900); }
  else ul.classList.remove("enter");
  const frag = document.createDocumentFragment();
  list.forEach((t, i) => frag.appendChild(buildRow(t, all, i)));
  ul.appendChild(frag);
  lastVisible = list;
  paintScope(list);
  updateRows();
  paintLikes();
}
// ---- Lecturas del radar (datos reales; el dibujo lo hace fx.js) ----
function weekDays() {  // los 7 días de la semana: del sábado (después del viernes anterior) al viernes
  const s = parseDay(data && data.week && data.week.start);
  if (!s) return null;
  const out = [];
  for (let i = 1; i <= 7; i++) { const d = new Date(s); d.setDate(s.getDate() + i); out.push(d); }
  return out;
}
function dayIndex(t, days) {
  if (!days || !t.date) return -1;
  const d = parseDay(t.date); if (!d) return -1;
  return days.findIndex(x => ymd(x) === ymd(d));
}
function paintScope(list) {
  const days = weekDays(), counts = [0, 0, 0, 0, 0, 0, 0];
  let out = 0; const types = { single: 0, ep: 0, album: 0 };
  for (const t of list) {
    const i = dayIndex(t, days); if (i >= 0) counts[i]++; else out++;
    if (types[t.type] !== undefined) types[t.type]++; else types.single++;
  }
  $("nsgl").textContent = pad(types.single); $("nep").textContent = pad(types.ep); $("nalb").textContent = pad(types.album);
  $("scount").textContent = pad3(list.length);
  const max = Math.max(1, ...counts), today = ymd(new Date());
  const box = $("days"), strip = $("stripdays"); box.textContent = ""; strip.textContent = "";
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const d = days ? days[i] : null, lab = d ? DAYS[d.getDay()] : "—";
    const c = el("div", "day" + (d && ymd(d) === today ? " today" : ""));
    const bar = el("div", "bar"); bar.style.setProperty("--h", Math.round(counts[i] / max * 100) + "%");
    c.append(bar, el("span", "lbl", lab.toUpperCase()), el("span", "val", pad(counts[i])));
    box.appendChild(c);
    const s = el("i"); s.style.height = Math.max(4, Math.round(counts[i] / max * 100)) + "%"; strip.appendChild(s);
    parts.push(lab + " " + counts[i]);
  }
  if (out) { const c = el("div", "day out"); c.append(el("div", "bar"), el("span", "lbl", "ANT"), el("span", "val", pad(out))); box.appendChild(c); box.style.gridTemplateColumns = "repeat(8, 1fr)"; parts.push("antes " + out); }
  else box.style.gridTemplateColumns = "";
  box.setAttribute("aria-label", "Temas por día: " + parts.join(", "));
  paintNewArtists();
  const all = allMode();
  FX("setTracks", list.map(t => ({ id: t.id, name: t.name, artists: t.artists.join(", "), type: t.type, day: dayIndex(t, days),
    color: all ? genreColor(t.genre) : null, heard: heard.has(t.id) })), { days: days ? days.map(d => DAYS[d.getDay()].toUpperCase()) : null, all });
}
function paintNewArtists() {  // página local: artistas que entraron al radar del género en las últimas semanas
  const rows = LOCAL && data && data.new_artists && !allMode() ? (data.new_artists[cur] || []) : [];
  const ul = $("newartl"); ul.textContent = "";
  $("newart").hidden = !rows.length;
  const list = Array.isArray(rows) ? rows.filter(r => r && typeof r.name === "string") : [];
  for (const r of list.slice(0, 8)) {
    const d = parseDay(r.since), li = el("li");
    li.append(el("span", "", r.name), el("span", "val", d ? dm(d) : ""));
    ul.appendChild(li);
  }
  if (list.length > 8) ul.appendChild(el("li", "hint", "y " + (list.length - 8) + " más"));
}
function paintReadouts() {
  if ($("rlikes")) $("rlikes").textContent = pad3(likes.size);
  if (!data) return;
  const total = trackIndex.size, h = [...trackIndex.keys()].filter(id => heard.has(id)).length;
  $("rtot").textContent = pad3(total);
  $("rheard").textContent = h + "/" + total;
  setSeg($("heardbar"), total ? h / total : 0);
  $("heardbar").parentNode.parentNode.setAttribute("aria-label", "Escuchados " + h + " de " + total);
}
function buildTabs() {
  const tabs = $("tabs"); tabs.textContent = "";
  for (const g of data.genres) {
    const b = el("button", "tab"); b.type = "button"; b.dataset.genre = g.genre; b.style.setProperty("--c", genreColor(g.genre));
    const code = el("span", "code", codeOf(g.genre)); code.setAttribute("aria-hidden", "true");
    b.append(code, el("span", "nm", g.genre), el("small", ""));
    b.onclick = () => selectGenre(g.genre, true);
    tabs.appendChild(b);
  }
  tabs.appendChild($("tabul"));
  paintTabs();
}
function paintTabs() {
  if (!data) return;
  for (const b of $("tabs").children) {
    const g = data.genres.find(x => x.genre === b.dataset.genre); if (!g) continue;
    const on = g.genre === cur, n = g.tracks.length, h = g.tracks.filter(t => heard.has(t.id)).length;
    b.setAttribute("aria-pressed", String(on));
    b.lastChild.textContent = pad(h) + "/" + pad(n);
    b.setAttribute("aria-label", g.genre + ", " + (h ? h + " escuchados de " + n : n + " temas"));
  }
  paintReadouts(); placeUnderline();
}
function placeUnderline() {
  const u = $("tabul"), b = [...$("tabs").children].find(x => x.dataset && x.dataset.genre === cur && !allMode());
  if (!b) { u.style.width = "0px"; return; }
  u.style.width = b.offsetWidth + "px"; u.style.transform = "translateX(" + b.offsetLeft + "px)";
}
function selectGenre(name, scroll) {
  const changed = name !== cur;
  cur = name;
  const p = getPrefs(); p.genre = name; p.sort = $("sort").value; store.set(PREFS_KEY, p);
  try { history.replaceState(null, "", "#" + encodeURIComponent(name)); } catch (e) {}
  if (allMode()) { $("qall").checked = false; }
  paintTabs(); renderList(changed);
  centerTab(name);
  if (changed && scroll) {
    FX("retune", { name, el: $("gname"), countEl: $("gcountv") });
    if (!audible()) FX("bleep", "tick");
  }
}
function centerTab(name) {  // solo la tira de pestañas, sin mover la página en vertical
  const t = $("tabs"), b = [...t.children].find(x => x.dataset && x.dataset.genre === name);
  if (!b) return;
  const left = b.getBoundingClientRect().left - t.getBoundingClientRect().left + t.scrollLeft - (t.clientWidth - b.offsetWidth) / 2;
  t.scrollLeft = Math.max(0, left);
}
function updateBar() { $("sumall").disabled = !visibleTracks().length; }
function setSort(v) { $("sort").value = v; setPref("sort", v); renderList(); }
function toggleUnheard() { const b = $("unheard"); b.setAttribute("aria-pressed", String(!unheardOn())); renderList(); }
$("sort").onchange = () => setSort($("sort").value);
$("unheard").onclick = toggleUnheard;
$("sumall").onclick = sumarTodos;
let qTimer = null;
$("q").oninput = () => { clearTimeout(qTimer); qTimer = setTimeout(() => { renderList(); placeUnderline(); }, 120); };
$("qall").onchange = () => { renderList(); placeUnderline(); };
function weekLine() {
  const a = parseDay(data.week && data.week.start), b = parseDay(data.week && data.week.end);
  if (!a || !b) return "Las novedades de la semana, por género.";
  a.setDate(a.getDate() + 1);  // el viernes anterior no entra
  let s = a.getMonth() === b.getMonth()
    ? "Semana del " + a.getDate() + " al " + b.getDate() + " de " + MONTHS_LONG[b.getMonth()]
    : "Semana del " + a.getDate() + " de " + MONTHS_LONG[a.getMonth()] + " al " + b.getDate() + " de " + MONTHS_LONG[b.getMonth()];
  const g = parseDay(data.generated);
  if (g) s += " · actualizado el " + DAYS[g.getDay()] + " " + g.getDate();
  return s;
}
function weekCode() {  // "47 / 15.11–21.11" (semana ISO del viernes de cierre)
  const a = parseDay(data && data.week && data.week.start), b = parseDay(data && data.week && data.week.end);
  if (!a || !b) return null;
  a.setDate(a.getDate() + 1);
  return { n: isoWeek(b), range: dm(a) + "–" + dm(b) };
}
function weekShort() {  // "15–21 nov" para el nombre de la playlist del amigo
  const a = parseDay(data && data.week && data.week.start), b = parseDay(data && data.week && data.week.end);
  if (!a || !b) return ymd(new Date());
  a.setDate(a.getDate() + 1);
  return a.getMonth() === b.getMonth() ? a.getDate() + "–" + b.getDate() + " " + MONTHS[b.getMonth()]
    : a.getDate() + " " + MONTHS[a.getMonth()] + "–" + b.getDate() + " " + MONTHS[b.getMonth()];
}
async function fetchStatic() {
  const r = await fetch("./novedades.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("No encontré las novedades (novedades.json).");
  const text = await r.text();
  try { const j = JSON.parse(text); FX("bootLine", "CARGANDO NOVEDADES.JSON", "ok", Math.max(1, Math.round(text.length / 1024)) + " KB"); return j; }
  catch (e) { throw new Error("Las novedades llegaron en un formato que no entiendo."); }
}
function skeletons() {
  const ul = $("list"); ul.textContent = "";
  for (let i = 0; i < 6; i++) { const s = el("li", "skel"); s.setAttribute("aria-hidden", "true"); ul.appendChild(s); }
  ul.setAttribute("aria-busy", "true");
}
function pickGenre() {
  if (!data.genres.length) return null;
  const names = data.genres.map(g => g.genre);
  let h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
  const p = getPrefs();
  for (const c of [h, cur, p.genre]) if (c && names.includes(c)) return c;
  return names[0];
}
async function load(reload) {
  msg(reload ? "Leyendo tus playlists de Spotify..." : "", "info");
  if ($("reload")) $("reload").disabled = true;
  if (!data || reload) skeletons();
  try {
    if (!reload) FX("bootLine", LOCAL ? "LEYENDO /API/DATA" : "CARGANDO NOVEDADES.JSON", "wait");
    if (reload) data = await api("/api/reload", {});
    else data = LOCAL ? await api("/api/data") : await fetchStatic();  // en modo local nunca se cae a novedades.json
    if (LOCAL && !reload) FX("bootLine", "LEYENDO /API/DATA", "ok");
    $("list").removeAttribute("aria-busy");
    if (!data || !Array.isArray(data.genres)) throw new Error("Las novedades llegaron en un formato que no entiendo.");
    trackIndex.clear(); genreMaps.clear();
    for (const g of data.genres) {
      const m = new Map(); genreMaps.set(g.genre, m);
      for (const t of g.tracks) { t.genre = g.genre; trackIndex.set(t.id, t); m.set(t.id, t); }
    }
    assignCodes(data.genres.map(g => g.genre));
    pruneHeard();
    $("week").textContent = weekLine();
    const wc = weekCode(), gd = parseDay(data.generated);
    $("rweek").textContent = wc ? pad(wc.n) + " / " + wc.range : "--";
    $("rgen").textContent = gd ? dm(gd) : "--.--";
    if (data.error) msg(data.error, /esperar|tope/i.test(data.error) ? "warn" : "err"); else msg("", "");  // el error global manda sobre el de cada género
    cur = pickGenre();
    regroupCart(); buildTabs(); renderList(true); centerTab(cur); renderPanel();  // grupos en el orden de los géneros
    if (cur) { try { history.replaceState(null, "", "#" + encodeURIComponent(cur)); } catch (e) {} }
    if (!reload) {
      const n = trackIndex.size, h = [...trackIndex.keys()].filter(id => heard.has(id)).length;
      FX("bootLine", "GÉNEROS " + data.genres.length + " · TEMAS " + n, "ok");
      if (wc) FX("bootLine", "SEMANA " + pad(wc.n) + " · " + wc.range, "ok");
      FX("bootLine", "ESCUCHADOS " + h + "/" + n + " · CARRITO " + cartCount(), "ok");
      FX("bootEnd", !data.error);
    }
  } catch (e) {
    $("list").removeAttribute("aria-busy");
    msg(e.message, e.status === 429 ? "warn" : "err");
    if (!reload) { FX("bootLine", "FALLA // " + e.message, "bad"); FX("bootEnd", false); }
    if (!data) {
      const ul = $("list"); ul.textContent = "";
      ul.appendChild(stateBox("No pude cargar las novedades", "Revisá tu conexión y probá de nuevo.", "Reintentar", () => load(false),
        "FALLA DE ENLACE // " + (LOCAL ? "/API/DATA" : "NOVEDADES.JSON"), true));
      paintScope([]);
    } else renderList();
  } finally { if ($("reload")) $("reload").disabled = false; }
}
$("reload").onclick = () => { if (LOCAL) load(true); };
function syncHashGenre() {
  if (!data) return;
  let h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
  if (h && h !== cur && data.genres.some(g => g.genre === h)) selectGenre(h, true);
}
window.addEventListener("hashchange", syncHashGenre);
function locateAndPlay(id) {  // desde el radar o la paleta: ir a la fila y reproducir
  if (scopeOpen) setScope(false);
  let t = trackIndex.get(id); if (!t) return;
  if (!visibleTracks().some(x => x.id === id)) {
    if (!allMode() && t.genre !== cur) selectGenre(t.genre, true);
    if (!visibleTracks().some(x => x.id === id)) { $("q").value = ""; $("unheard").setAttribute("aria-pressed", "false"); renderList(); }
  }
  playTrack(id, visibleTracks().map(x => x.id), true);
  const li = document.querySelector('#list li.row[data-id="' + id + '"]');
  if (li) {
    li.scrollIntoView({ block: "center", behavior: RM.matches || lite ? "auto" : "smooth" });
    li.classList.add("locate"); setTimeout(() => li.classList.remove("locate"), 1200);
    const b = li.querySelector("button.pl"); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
}

// ---- Diálogos (paleta y guardar género): foco atrapado y devuelto ----
let dlgBack = null, dlgOpen = null;
function openDialog(id, focusEl) {
  if (dlgOpen) closeDialog(false);
  dlgBack = document.activeElement; dlgOpen = id;
  $(id).hidden = false;
  for (const k of ["top", "main", "panel", "scope", "foot"]) $(k).inert = true;
  (focusEl || $(id).querySelector("input,button")).focus();
}
function closeDialog(restore) {
  if (!dlgOpen) return;
  $(dlgOpen).hidden = true; dlgOpen = null;
  for (const k of ["top", "main", "panel", "scope", "foot"]) $(k).inert = false;
  syncPanel();
  if (restore !== false && dlgBack && document.contains(dlgBack)) try { dlgBack.focus(); } catch (e) {}
}
for (const id of ["pal", "cndlg", "cadlg"]) {
  $(id).addEventListener("mousedown", e => { if (e.target === $(id)) closeDialog(); });
  $(id).addEventListener("keydown", e => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(); return; }
    if (e.key !== "Tab") return;
    const f = [...$(id).querySelectorAll("input:not([hidden]),button:not([disabled]),[tabindex='0']")].filter(x => !x.closest("[hidden]"));
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
}

// ---- Paleta de comandos ----
let palItems = [], palSel = 0;
function normMap(text) {  // texto normalizado + a qué carácter original corresponde cada posición
  let n = ""; const map = [];
  for (let i = 0; i < text.length; i++) for (const ch of norm(text[i])) { n += ch; map.push(i); }
  return { n, map };
}
// Niveles: 3 = el texto contiene la búsqueda; 2 = cada palabra buscada empieza una palabra del texto;
// 1 = letras en orden, solo con ≥3 letras y si quedan juntas (tramo ≤ 2× lo buscado). Devuelve rangos para resaltar.
function matchText(q, text) {
  const { n, map } = normMap(text), back = (a, b) => [map[a], map[b - 1] + 1];
  const i = n.indexOf(q);
  if (i >= 0) return { tier: 3, score: 1000 - i + (i === 0 || !/[a-z0-9]/.test(n[i - 1]) ? 300 : 0), ranges: [back(i, i + q.length)] };
  const toks = q.split(/\s+/).filter(Boolean), words = [...n.matchAll(/[a-z0-9]+/g)], ranges = [];
  if (toks.length && toks.every(t => { const w = words.find(x => x[0].startsWith(t)); if (w) ranges.push(back(w.index, w.index + t.length)); return !!w; }))
    return { tier: 2, score: 500 - ranges[0][0], ranges };
  const qq = q.replace(/\s+/g, "");
  if (qq.length < 3) return null;
  let best = null;
  for (let st = n.indexOf(qq[0]); st >= 0; st = n.indexOf(qq[0], st + 1)) {
    const pos = [st];
    for (let j = 1, k = st + 1; j < qq.length && k < n.length; k++) if (n[k] === qq[j]) { pos.push(k); j++; }
    if (pos.length < qq.length) break;
    const span = pos[pos.length - 1] - st + 1;
    if (span <= 2 * qq.length && (!best || span < best.span)) best = { span, pos };
  }
  if (!best) return null;
  return { tier: 1, score: 200 - best.span, ranges: best.pos.map(k => back(k, k + 1)) };
}
const SEP = "\u0000";  // separa título y artistas: ninguna búsqueda lo cruza
function splitRanges(ranges, cut) {  // rangos sobre "a SEP b" -> [rangos de a, rangos de b]
  const a = [], b = [];
  for (const [x, y] of ranges) { if (y <= cut) a.push([x, y]); else if (x > cut) b.push([x - cut - 1, y - cut - 1]); }
  return [a, b];
}
function marked(text, ranges) {  // texto con <mark> en los rangos (sin innerHTML)
  const f = document.createDocumentFragment(); let at = 0;
  for (const [x, y] of (ranges || []).slice().sort((p, q) => p[0] - q[0])) {
    if (x < at) continue;
    if (x > at) f.appendChild(document.createTextNode(text.slice(at, x)));
    f.appendChild(el("mark", "", text.slice(x, y))); at = y;
  }
  if (at < text.length) f.appendChild(document.createTextNode(text.slice(at)));
  return f;
}
function palCommands() {
  const cmds = [], c = (label, hint, run, ok) => { if (ok !== false) cmds.push({ label, hint, run }); };
  const t = nowId && findTrack(nowId);
  c(nowPaused ? "Reproducir" : "Pausar", "Espacio", () => player.toggle(), !!nowId && player.canPause());
  c("Siguiente tema", "J", () => step(1), !!nowId);
  c("Tema anterior", "K", () => step(-1), !!nowId);
  const ns = selIds().length, saveOk = canSave().ok && ns > 0 && !cartBusy;
  c("Sumar el tema que suena al carrito", "A", () => sumar(t), !!t && !inCart(nowId));
  c(nowId && likes.has(nowId) ? "Sacar el corazón al tema que suena" : "Corazón al tema que suena", "L", () => toggleLike(nowId, $("nowlike")), !!nowId);
  c(likedOnly() ? "Mostrar también los sin corazón" : "Solo con corazón", "Filtro", () => $("likedonly").click(), !!data);
  c("Sumar los con corazón al carrito", "", sumarLikes, !!data && likedHere().some(x => !inCart(x.id)));
  c("Guardar corazones en Me gusta", pending.size + " pendientes", savePendingLikes, canSendLikes() && !likesPaused());
  c("Abrir carrito", cartCount() === 1 ? "1 tema" : cartCount() + " temas", openCart);
  const nt = k => k === 1 ? "1 tema" : k + " temas";
  c("Playlist nueva con lo seleccionado", nt(ns), openNewDlg, saveOk);
  c("Agregar a playlist…", nt(ns), openAddDlg, saveOk);
  c("Copiar links del carrito", nt(ns || cartCount()), () => copyLinks(targetIds()), cartCount() > 0);
  c("Sumar todos los que veo al carrito", "", sumarTodos, !!data);
  c(unheardOn() ? "Mostrar también los escuchados" : "Solo sin escuchar", "Filtro", toggleUnheard, !!data);
  c("Ordenar por fecha", "Orden", () => setSort("fecha"), $("sort").value !== "fecha");
  c("Ordenar por artista", "Orden", () => setSort("artista"), $("sort").value !== "artista");
  c("Ordenar por tipo", "Orden", () => setSort("tipo"), $("sort").value !== "tipo");
  c(lite ? "Apagar modo liviano" : "Prender modo liviano", "Efectos", () => setLite(!lite, true));
  c(snd ? "Apagar sonido" : "Prender sonido", "Bleeps", () => setSound(!snd, true));
  if (!LOCAL && auth.ready) c("Conectar Spotify", "Login", authLogin, !auth.loggedIn);
  return cmds;
}
const KIND_BONUS = { "CANAL": 60, "ACCIÓN": 40, "TEMA": 0 };
function openCart() {
  if (mq.matches) { setPanel(true, false); return; }
  const f = $("callsel"); if (!f.disabled) f.focus(); else $("panel").scrollIntoView({ block: "nearest" });
}
function palFilter() {
  const q = norm($("palq").value.trim()), res = [];
  const add = (x, label, hint, withHint) => {
    if (!q) { res.push([KIND_BONUS[x.k], Object.assign(x, { label, hint })]); return; }
    const m = matchText(q, withHint ? label + SEP + hint : label);
    if (!m) return;
    const [lr, hr] = withHint ? splitRanges(m.ranges, label.length) : [m.ranges, []];
    res.push([m.tier * 10000 + m.score + KIND_BONUS[x.k], Object.assign(x, { label, hint, lr, hr })]);
  };
  for (const c of palCommands()) add({ k: "ACCIÓN", run: c.run }, c.label, c.hint, false);
  if (data) for (const g of data.genres) {
    add({ k: "CANAL", run: () => selectGenre(g.genre, true), color: genreColor(g.genre) }, g.genre, codeOf(g.genre) + " · " + g.tracks.length + " temas", true);
  }
  if (q && data) for (const t of trackIndex.values()) {
    add({ k: "TEMA", run: () => locateAndPlay(t.id), color: genreColor(t.genre) }, t.name, t.artists.join(", "), true);
  }
  res.sort((a, b) => b[0] - a[0]);
  palItems = res.slice(0, 12).map(x => x[1]); palSel = 0; paintPal();
}
function paintPal() {
  const ul = $("palres"); ul.textContent = "";
  if (!palItems.length) { const li = el("li", "empty", "Nada coincide."); ul.appendChild(li); $("palq").removeAttribute("aria-activedescendant"); return; }
  palItems.forEach((x, i) => {
    const li = el("li"); li.id = "palopt" + i; li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(i === palSel));
    const k = el("span", "k", x.k); if (x.color) k.style.color = x.color;
    const pt = el("span", "pt"); pt.appendChild(marked(x.label, x.lr));
    const ph = el("span", "ph"); ph.appendChild(marked(x.hint || "", x.hr));
    li.append(k, pt, ph);
    li.onmousemove = () => { if (palSel !== i) { palSel = i; paintPalSel(); } };
    li.onclick = () => runPal(i);
    ul.appendChild(li);
  });
  paintPalSel();
}
function paintPalSel() {
  [...$("palres").children].forEach((li, i) => li.setAttribute("aria-selected", String(i === palSel)));
  const a = $("palopt" + palSel);
  if (a) { $("palq").setAttribute("aria-activedescendant", a.id); if (a.scrollIntoView) a.scrollIntoView({ block: "nearest" }); }
}
function runPal(i) {
  const x = palItems[i]; if (!x) return;
  closeDialog(); x.run();
}
function openPalette() {
  if (dlgOpen) return;  // ni dos veces ni encima de otro diálogo
  $("palq").value = ""; palFilter(); openDialog("pal", $("palq"));
  if (!audible()) FX("bleep", "open");
}
$("palq").addEventListener("input", palFilter);
$("palq").addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); if (palItems.length) { palSel = (palSel + 1) % palItems.length; paintPalSel(); } }
  else if (e.key === "ArrowUp") { e.preventDefault(); if (palItems.length) { palSel = (palSel - 1 + palItems.length) % palItems.length; paintPalSel(); } }
  else if (e.key === "Enter") { e.preventDefault(); runPal(palSel); }
});
$("palbtn").onclick = openPalette;

// ---- Login de amigos (solo sitio estático; auth.js) ----
const auth = { ready: false, loggedIn: false, user: null, saving: false };
const A = () => window.RadarAuth;
function paintAuth() {
  const show = !LOCAL && auth.ready;
  $("authbox").hidden = !show; paintSys();
  $("authin").hidden = !show || auth.loggedIn;
  $("authuser").hidden = !show || !auth.loggedIn;
  $("authout").hidden = !show || !auth.loggedIn;
  $("authname").textContent = auth.loggedIn ? ((auth.user && auth.user.display_name) || "Conectado") : "";
  $("authiso").hidden = !show;
  for (const n of document.querySelectorAll(".authvis")) n.hidden = !show || !auth.loggedIn;
  paintCartBar();
}
let userAsked = false;  // GET /me como mucho una vez por login (auth.js vuelve a avisar ante cada cambio)
function applyAuth(s) {
  const was = auth.loggedIn;
  auth.loggedIn = !!(s && s.loggedIn); auth.user = (s && s.user) || null;
  if (!auth.loggedIn) userAsked = false;
  if (was && !auth.loggedIn && s && s.error && s.error.code === "expired") msg(s.error.message, "warn", { action: { label: "Conectar Spotify", fn: authLogin } });
  if (!auth.loggedIn) { myPls = null; if (dlgOpen === "cndlg" || dlgOpen === "cadlg") closeDialog(); }
  if (!was && auth.loggedIn) { likeOff = false; likeErrShown = false; }
  if (was && !auth.loggedIn) { clearTimeout(likeTimer); likeQueue = []; }  // lo que estaba en cola sigue pendiente
  paintLikes();
  paintAuth();
  if (auth.loggedIn && !auth.user && !userAsked) {
    userAsked = true;
    Promise.resolve().then(() => A().user()).then(u => { if (u && auth.loggedIn) { auth.user = u; paintAuth(); } }).catch(e => {
      const code = e && e.code, text = (e && e.message) || "No pude leer tu cuenta de Spotify.";
      if (code === "busy") return;
      if (code === "not_allowed") msg(text, "err", { action: { label: "Copiar links", fn: () => copyLinks(linkIds()) } });
      else authFail(e);
    });
  }
}
function linkIds() {  // el carrito (o lo elegido) si tiene temas; si no, lo que se ve
  return cartCount() ? targetIds() : visibleTracks().map(t => t.id);
}
function authLogin() {
  if (!auth.ready || !A()) return;
  try { Promise.resolve(A().login()).catch(authFail); } catch (e) { authFail(e); }
}
function authFail(e) {
  const code = e && e.code, text = (e && e.message) || "No pude conectar con Spotify.";
  if (code === "busy") return;
  msg(text, code === "rate_limited" || code === "expired" || code === "cancelled" ? "warn" : "err");
}
$("authin").onclick = authLogin;
$("authout").onclick = () => { try { A().logout(); } catch (e) {} msg("Listo: saliste de Spotify en esta pestaña.", "ok"); $("authin").focus(); };
function loadAuthScript() {
  if (window.RadarAuth) return Promise.resolve();
  const src = (document.querySelector('meta[name="radar-auth-src"]') || {}).content;
  if (!src || !/^static\/auth\.js(\?v=[0-9a-z]+)?$/.test(src)) return Promise.reject(new Error("sin auth"));
  return new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = src; s.async = true;
    const t = setTimeout(() => reject(new Error("timeout")), 8000);
    s.onload = () => { clearTimeout(t); resolve(); }; s.onerror = () => { clearTimeout(t); reject(new Error("script")); };
    document.head.appendChild(s);
  });
}
async function initAuth() {
  if (LOCAL) return;  // en la página local nunca: Ivan usa "Crear en Spotify"
  try { if (window.top !== window.self) return; } catch (e) { return; }  // dentro de un marco: sin login (clickjacking)
  let cfg = null;
  try { const r = await fetch("./config.json", { cache: "no-cache" }); if (!r.ok) return; cfg = await r.json(); } catch (e) { return; }
  if (!cfg || typeof cfg.client_id !== "string" || !/^[A-Za-z0-9]{1,64}$/.test(cfg.client_id)) return;
  const redirectUri = typeof cfg.redirect_uri === "string" && cfg.redirect_uri.startsWith("https://") ? cfg.redirect_uri : null;
  if (!redirectUri) return;
  try { await loadAuthScript(); } catch (e) { return; }
  if (!A() || typeof A().init !== "function") return;
  let snap;
  try { snap = await A().init({ clientId: cfg.client_id, redirectUri }); } catch (e) { return; }
  try { if (!A().isConfigured()) return; } catch (e) { return; }
  auth.ready = true;
  try { A().onChange(applyAuth); } catch (e) {}
  applyAuth(snap || { loggedIn: A().isLoggedIn() });
  if (snap && snap.error && snap.error.code !== "expired") authFail(snap.error);
  else if (snap && snap.error) msg(snap.error.message, "warn", { action: { label: "Conectar Spotify", fn: authLogin } });
  syncHashGenre();  // auth.js devuelve el # que había antes de ir a Spotify
}
// ---- Ajustes en el celu (popover) y ayuda para amigos descartable ----
const HOMES = ["qallwrap", "lite", "snd", "authiso"].map(id => ({ id, parent: $(id).parentNode, next: $(id).nextSibling }));
function syncSettings() {  // en el celu "en todos los géneros", Liviano y Sonido van al popover de Ajustes
  const mobile = mq.matches, pop = $("setpop");
  for (const h of HOMES) {
    const e = $(h.id);
    if (mobile && e.parentNode !== pop) pop.appendChild(e);
    else if (!mobile && e.parentNode !== h.parent) h.parent.insertBefore(e, h.next && h.next.parentNode === h.parent ? h.next : null);
  }
  if (!mobile) setSettings(false);
  paintSys();
}
function paintSys() { document.querySelector(".sys").classList.toggle("empty", mq.matches && $("authbox").hidden); }
function setSettings(open, back) {
  $("setpop").hidden = !open; $("setbtn").setAttribute("aria-expanded", String(open));
  if (open) { const f = $("setpop").querySelector("input,button"); if (f) f.focus(); } else if (back) $("setbtn").focus();
}
$("setbtn").onclick = () => setSettings($("setpop").hidden);
document.addEventListener("click", e => { if (!$("setpop").hidden && !e.target.closest("#setpop,#setbtn")) setSettings(false); });
$("setpop").addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); setSettings(false, true); } });
if (mq.addEventListener) mq.addEventListener("change", () => { syncSettings(); measureBar(); }); else mq.addListener(() => { syncSettings(); measureBar(); });
const FHELP_KEY = "radar.fhelp.v1";
$("fclose").innerHTML = ICONS.close;
$("fclose").onclick = () => { document.body.classList.add("fhelp-off"); store.set(FHELP_KEY, true); $("q").focus(); };
if (store.get(FHELP_KEY) === true) document.body.classList.add("fhelp-off");

// ---- Teclado ----
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K")) { e.preventDefault(); if (dlgOpen === "pal") closeDialog(); else if (!dlgOpen) openPalette(); return; }
  if (dlgOpen) return;  // los diálogos manejan su propio teclado
  if (e.key === "Escape" && scopeOpen) { setScope(false, true); return; }
  if (e.key === "Escape" && panelOpen) { setPanel(false, true); return; }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const tg = e.target, tag = tg && tg.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (tg && tg.isContentEditable)) return;
  if (tg && tg.closest && tg.closest("#panel, #cmenu")) return;
  const k = e.key;
  if (k === "/") { e.preventDefault(); openPalette(); }
  else if (k === " " || k === "Spacebar") {
    if (tag === "BUTTON" || tag === "A" || !nowId || !player.canPause()) return;
    e.preventDefault(); player.toggle();
  } else if (k === "j" || k === "J") { if (nowId) { e.preventDefault(); step(1); } }
  else if (k === "k" || k === "K") { if (nowId) { e.preventDefault(); step(-1); } }
  else if (k === "a" || k === "A") { const t = nowId && findTrack(nowId); if (t) sumar(t); }
  else if (k === "l" || k === "L") { if (nowId) { e.preventDefault(); toggleLike(nowId, $("nowlike")); } }
});

// ---- Arranque ----
document.body.classList.toggle("static", !LOCAL);
{
  const p = getPrefs();
  if (p.sort) $("sort").value = p.sort;
  let l = p.lite;
  if (typeof l !== "boolean") {  // primera visita: equipos modestos arrancan livianos (se puede cambiar)
    const hc = navigator.hardwareConcurrency, mem = navigator.deviceMemory;
    l = (typeof hc === "number" && hc > 0 && hc <= 4) || (typeof mem === "number" && mem > 0 && mem <= 4);
    setPref("lite", l);
  }
  setLite(l, false); setSound(p.snd === true, false);
  slotShut = p.slot === true; paintSlot();
}
FX("init", {
  lite: () => lite, reduced: () => !!RM.matches, sound: () => snd, audible,
  locate: locateAndPlay, mobile: () => mq.matches,
});
if (!window.RadarFX || typeof window.RadarFX.init !== "function") document.body.classList.add("nofx");
{
  let first = false;
  try { first = !sessionStorage.getItem(BOOT_KEY); sessionStorage.setItem(BOOT_KEY, "1"); } catch (e) {}
  if (first && !lite && !RM.matches) FX("bootStart", LOCAL ? "MODO LOCAL // 127.0.0.1" : "MODO PÚBLICO // SOLO LECTURA");
}
loadHeard(); loadLikes(); renderPanel(); syncPanel(); syncSettings(); measureBar(); paintLikes();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeUnderline).catch(() => {});
load(false).then(initAuth);

"use strict";
// Efectos de la consola (opcional): radar, espectro, arranque, descifrado, conteo, bleeps y parallax.
// Si este archivo falla o no carga, la página sigue andando igual (app.js llama todo a través de FX()).
// Modo liviano y prefers-reduced-motion: sin barrido, descifrado, parallax ni parpadeos.
(function () {
  let api = null;
  const $ = id => document.getElementById(id);
  const calm = () => !api || api.lite() || api.reduced();
  const now = () => performance.now();

  // ---- Un solo rAF compartido, pausado con la pestaña oculta ----
  const tasks = new Set();
  let raf = 0;
  function loop(t) {
    raf = 0;
    if (document.hidden) return;
    for (const fn of [...tasks]) {
      let keep = false;
      try { keep = fn(t) !== false; } catch (e) { keep = false; }
      if (!keep) tasks.delete(fn);
    }
    if (tasks.size) raf = requestAnimationFrame(loop);
  }
  function addTask(fn) { tasks.add(fn); if (!raf && !document.hidden) raf = requestAnimationFrame(loop); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tasks.size && !raf) raf = requestAnimationFrame(loop); });

  // ---- Utilidades ----
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function mix(a, b, c) {  // ruido determinístico 0..1
    let h = (a ^ Math.imul(b, 374761393) ^ Math.imul(c, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function rgba(hex, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    const n = m ? parseInt(m[1], 16) : 0x4FD8EB;
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  let acc = "#4FD8EB";
  function readAcc() {
    try {  // con @property el valor computado llega como rgb(); el inline, como #hex
      let v = document.documentElement.style.getPropertyValue("--acc").trim() || getComputedStyle(document.documentElement).getPropertyValue("--acc").trim();
      const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(v);
      if (m) v = "#" + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, "0")).join("");
      if (/^#[0-9a-f]{6}$/i.test(v)) acc = v;
    } catch (e) {}
  }
  const ease = x => 1 - Math.pow(1 - x, 3);
  const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

  // ---- 1. Radar de la semana ----
  const R = { cv: null, ctx: null, box: null, layer: null, size: 0, dpr: 1, blips: [], days: null, all: false,
    playing: null, hover: null, visible: true, sweep: -Math.PI / 2, last: 0, tw: 0, running: false };
  const RING = { single: .80, ep: .55, album: .30 };  // singles afuera: son mayoría y ahí hay más lugar
  function geo() { const s = R.size; return { c: s / 2, r: s / 2 - 22 }; }
  function sectorAng(i) { return -Math.PI / 2 + i * (2 * Math.PI / 7); }
  function radarInit() {
    R.cv = $("scopecv"); R.box = $("scopebox");
    if (!R.cv || !R.cv.getContext) return;
    R.ctx = R.cv.getContext("2d");
    if (!R.ctx) return;
    if (window.ResizeObserver) new ResizeObserver(radarResize).observe(R.box);
    if (window.IntersectionObserver) new IntersectionObserver(es => { R.visible = es.some(e => e.isIntersecting); radarKick(); }).observe(R.box);
    R.cv.addEventListener("pointermove", e => { const b = pick(e); if (b !== R.hover) { R.hover = b; tip(b); radarKick(); } R.cv.style.cursor = b ? "pointer" : "crosshair"; });
    R.cv.addEventListener("pointerleave", () => { R.hover = null; tip(null); radarKick(); });
    R.cv.addEventListener("click", e => { const b = pick(e); if (b && api) { tip(null); api.locate(b.id); } });
    radarResize();
  }
  function radarResize() {
    if (!R.ctx) return;
    const w = Math.round(R.box.clientWidth || 0);
    if (!w) { R.size = 0; return; }
    R.dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== R.size || R.cv.width !== Math.round(w * R.dpr)) {
      R.size = w; R.cv.width = Math.round(w * R.dpr); R.cv.height = Math.round(w * R.dpr);
      buildLayer(); place(false);
    }
    radarKick();
  }
  function buildLayer() {  // anillos, sectores, marcas y etiquetas: una vez por tamaño, en un canvas aparte
    const L = document.createElement("canvas"); L.width = R.cv.width; L.height = R.cv.height;
    const x = L.getContext("2d"); if (!x) { R.layer = null; return; }
    const { c, r } = geo();
    x.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    x.lineWidth = 1;
    x.strokeStyle = "#263850"; x.beginPath(); x.arc(c, c, r, 0, 2 * Math.PI); x.stroke();
    x.setLineDash([2, 4]); x.strokeStyle = "#1A2740";
    for (const k of ["single", "ep", "album"]) { x.beginPath(); x.arc(c, c, r * RING[k], 0, 2 * Math.PI); x.stroke(); }
    x.setLineDash([]);
    for (let i = 0; i < 7; i++) {
      const a = sectorAng(i); x.beginPath();
      x.moveTo(c + Math.cos(a) * r * .14, c + Math.sin(a) * r * .14); x.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); x.stroke();
    }
    x.strokeStyle = "rgba(74,96,128,.7)";
    for (let d = 0; d < 360; d += 5) {
      const a = d * Math.PI / 180, l = d % 30 === 0 ? 6 : 3; x.beginPath();
      x.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r); x.lineTo(c + Math.cos(a) * (r - l), c + Math.sin(a) * (r - l)); x.stroke();
    }
    x.fillStyle = "rgba(224,240,255,.55)"; x.font = "10px " + MONO; x.textAlign = "center"; x.textBaseline = "middle";
    if (R.days) R.days.forEach((d, i) => { const a = sectorAng(i + .5); x.fillText(d, c + Math.cos(a) * (r + 12), c + Math.sin(a) * (r + 12)); });
    x.fillStyle = "rgba(124,147,179,.8)"; x.textAlign = "left";
    const a0 = sectorAng(0) + .05;
    for (const [k, t] of [["single", "SGL"], ["ep", "EP"], ["album", "ALB"]]) x.fillText(t, c + Math.cos(a0) * r * RING[k] + 3, c + Math.sin(a0) * r * RING[k] - 6);
    x.fillStyle = "#4A6080"; x.beginPath(); x.arc(c, c, 2, 0, 2 * Math.PI); x.fill();
    R.layer = L;
  }
  function target(b) {
    const { c, r } = geo(), rnd = hash(b.id);
    const j1 = (rnd & 1023) / 1023, j2 = ((rnd >>> 10) & 1023) / 1023;
    let ang, rad;
    if (b.day >= 0) { ang = sectorAng(b.day) + (.12 + .76 * j1) * (2 * Math.PI / 7); rad = r * ((RING[b.type] || RING.single) + (j2 - .5) * .2); }
    else { ang = -Math.PI / 2 + j1 * 2 * Math.PI; rad = r * (.95 + (j2 - .5) * .04); }  // fuera de la semana: borde
    return { x: c + Math.cos(ang) * rad, y: c + Math.sin(ang) * rad, ang: ((ang + Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) };
  }
  function place(animate) {
    const t0 = now();
    for (const b of R.blips) {
      const p = target(b);
      if (animate && b.x !== undefined && !calm()) { b.fx = b.x; b.fy = b.y; } else { b.fx = p.x; b.fy = p.y; b.x = p.x; b.y = p.y; }
      b.tx = p.x; b.ty = p.y; b.ang = p.ang;
    }
    R.tw = animate && !calm() ? t0 : 0;
  }
  function setTracks(list, opt) {
    const old = new Map(R.blips.map(b => [b.id, b])), { c } = geo();
    const daysChanged = JSON.stringify(opt && opt.days) !== JSON.stringify(R.days);
    R.days = (opt && opt.days) || null; R.all = !!(opt && opt.all);
    R.blips = (list || []).map(t => {
      const o = old.get(t.id);
      return Object.assign({}, t, { x: o ? o.x : c, y: o ? o.y : c, hit: o ? o.hit : 0 });
    });
    if (R.hover && !R.blips.some(b => b.id === R.hover.id)) { R.hover = null; tip(null); }
    if (daysChanged && R.size) buildLayer();
    readAcc(); setTimeout(() => { readAcc(); radarKick(); }, 350);
    if (R.size) place(old.size > 0);
    radarKick();
  }
  function pick(e) {
    const r = R.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 22 * 22;  // radio de toque ≥22px
    for (const b of R.blips) { const d = (b.x - x) ** 2 + (b.y - y) ** 2; if (d < bd) { bd = d; best = b; } }
    return best;
  }
  function tip(b) {
    const t = $("scopetip"); if (!t) return;
    if (!b) { t.hidden = true; return; }
    t.textContent = "";
    const a = document.createElement("div"); a.className = "t"; a.textContent = b.name;
    const s = document.createElement("div"); s.className = "a"; s.textContent = b.artists;
    t.append(a, s); t.hidden = false;
    const w = t.offsetWidth || 160, h = t.offsetHeight || 40;
    t.style.left = Math.max(4, Math.min(R.size - w - 4, b.x + 14)) + "px";
    t.style.top = Math.max(4, Math.min(R.size - h - 4, b.y + 14)) + "px";
  }
  function radarKick() {
    if (!R.ctx || !R.size) return;
    if (calm() || !R.visible) { draw(now(), true); return; }
    if (!R.running) { R.running = true; R.last = 0; addTask(radarTask); }
  }
  function radarTask(t) {
    if (calm() || !R.visible || !R.size || !R.ctx) { R.running = false; draw(t, true); return false; }
    if (t - R.last < 33) return true;  // ~30 fps
    const dt = R.last ? Math.min(100, t - R.last) : 33; R.last = t;
    const prev = R.sweep; R.sweep += dt / 4000 * 2 * Math.PI;  // una vuelta cada 4 s
    const p0 = ((prev + Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), p1 = ((R.sweep + Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    for (const b of R.blips) if (p0 <= p1 ? (b.ang > p0 && b.ang <= p1) : (b.ang > p0 || b.ang <= p1)) b.hit = t;
    if (R.sweep > 10 * Math.PI) R.sweep -= 10 * Math.PI;
    draw(t, false);
    return true;
  }
  function draw(t, still) {
    const x = R.ctx, { c, r } = geo(), s = R.size;
    x.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    x.clearRect(0, 0, s, s);
    if (R.layer) x.drawImage(R.layer, 0, 0, s, s);
    if (R.tw) {
      const k = Math.min(1, (t - R.tw) / 300), e = ease(k);
      for (const b of R.blips) { b.x = b.fx + (b.tx - b.fx) * e; b.y = b.fy + (b.ty - b.fy) * e; }
      if (k >= 1) R.tw = 0;
    }
    if (!still) {  // barrido: cuña con gradiente cónico + línea guía
      const a = R.sweep;
      if (x.createConicGradient) {
        const g = x.createConicGradient(a - .7, c, c);
        g.addColorStop(0, rgba(acc, 0)); g.addColorStop(.7 / (2 * Math.PI), rgba(acc, .16)); g.addColorStop(.7 / (2 * Math.PI) + .001, rgba(acc, 0)); g.addColorStop(1, rgba(acc, 0));
        x.fillStyle = g; x.beginPath(); x.moveTo(c, c); x.arc(c, c, r, a - .7, a); x.closePath(); x.fill();
      }
      x.strokeStyle = rgba(acc, .6); x.lineWidth = 1; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); x.stroke();
    }
    if (!R.blips.length) {
      x.fillStyle = "rgba(224,240,255,.55)"; x.font = "11px " + MONO; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText("SIN SEÑAL // 0", c, c + 24);
    }
    let lock = null;
    for (const b of R.blips) {
      const col = b.color || acc;
      const e = still ? 0 : Math.exp(-(t - (b.hit || -1e9)) / 1400);
      const base = b.heard ? .3 : (still ? .9 : .45), a = Math.min(1, base + e * (b.heard ? .35 : .55));
      if (e > .25 && !b.heard) { x.fillStyle = rgba(col, e * .18); x.beginPath(); x.arc(b.x, b.y, 7, 0, 2 * Math.PI); x.fill(); }
      x.fillStyle = rgba(col, a); x.beginPath(); x.arc(b.x, b.y, b.heard ? 2 : 2.5 + e, 0, 2 * Math.PI); x.fill();
      if (b.id === R.playing) lock = b;
    }
    if (R.hover) { x.strokeStyle = "rgba(224,240,255,.8)"; x.lineWidth = 1; x.beginPath(); x.arc(R.hover.x, R.hover.y, 8, 0, 2 * Math.PI); x.stroke(); }
    if (lock) {  // retícula de enganche sobre el que suena
      const rot = still ? 0 : t / 1600, d = 11, l = 4;
      x.save(); x.translate(lock.x, lock.y); x.rotate(rot);
      x.strokeStyle = lock.color || acc; x.lineWidth = 1; x.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.moveTo(sx * d, sy * (d - l)); x.lineTo(sx * d, sy * d); x.lineTo(sx * (d - l), sy * d); }
      x.stroke(); x.restore();
      x.strokeStyle = rgba(lock.color || acc, .3); x.setLineDash([2, 3]); x.beginPath(); x.moveTo(c, c); x.lineTo(lock.x, lock.y); x.stroke(); x.setLineDash([]);
    }
  }

  // ---- 4. Espectro simulado (decorativo: sin números) ----
  const P = { cv: null, ctx: null, w: 0, h: 0, dpr: 1, st: null, on: false, running: false, frozen: null };
  const BARS = 40;
  function specInit() {
    P.cv = $("spec"); if (!P.cv || !P.cv.getContext) return;
    P.ctx = P.cv.getContext("2d"); if (!P.ctx) return;
    if (window.ResizeObserver) new ResizeObserver(specResize).observe(P.cv);
    specResize();
  }
  function specResize() {
    if (!P.ctx) return;
    P.w = P.cv.clientWidth || 0; P.h = P.cv.clientHeight || 0; P.dpr = Math.min(2, window.devicePixelRatio || 1);
    if (P.w) { P.cv.width = Math.round(P.w * P.dpr); P.cv.height = Math.round(P.h * P.dpr); }
    specKick();
  }
  function specKick() {
    if (!P.ctx || !P.w || !P.st) return;
    if (api && api.lite()) return;  // en modo liviano el espectro no se muestra
    const moving = P.on && !(api && api.reduced()) && (P.st.mode === "iframe" || (!P.st.paused && !P.st.buffering));
    if (moving) { if (!P.running) { P.running = true; addTask(specTask); } }
    else specDraw(now());
  }
  let specLast = 0;
  function specTask(t) {
    const ok = P.on && P.st && P.w && !(api && (api.lite() || api.reduced())) && (P.st.mode === "iframe" || (!P.st.paused && !P.st.buffering));
    if (!ok) { P.running = false; specDraw(t); return false; }
    if (t - specLast < 33) return true;
    specLast = t; specDraw(t);
    return true;
  }
  function specDraw(t) {
    const x = P.ctx, w = P.w, h = P.h, st = P.st;
    x.setTransform(P.dpr, 0, 0, P.dpr, 0, 0); x.clearRect(0, 0, w, h);
    if (!st) return;
    const bw = w / BARS, cell = 3, gap = 1;
    let vals;
    if (st.mode === "iframe") {  // sin eventos del reproductor: ondulación baja, sin pretender datos
      vals = []; for (let i = 0; i < BARS; i++) vals.push(P.on ? .1 + .06 * (1 + Math.sin(t / 700 + i * .45)) : .06);
    } else if (st.buffering) { vals = new Array(BARS).fill(.08); }
    else {
      const pos = st.paused ? st.pos : st.pos + (t - st.at), seed = hash(st.id || "");
      const f = Math.max(0, pos) / 90, k = Math.floor(f), fr = f - k, sm = fr * fr * (3 - 2 * fr);
      const env = Math.min(1, pos / 1500);
      vals = [];
      for (let i = 0; i < BARS; i++) {
        const v = mix(seed, i, k) * (1 - sm) + mix(seed, i, k + 1) * sm;
        vals.push(.06 + env * (.12 + .8 * v * (1 - i / BARS * .55)));
      }
    }
    const col = st.buffering ? "#F5B84A" : acc;
    for (let i = 0; i < BARS; i++) {
      const n = Math.max(1, Math.round(vals[i] * h / (cell + gap)));
      x.fillStyle = rgba(col, st.paused && st.mode !== "iframe" ? .35 : .6);
      for (let j = 0; j < n; j++) x.fillRect(i * bw + .5, h - (j + 1) * (cell + gap) + gap, Math.max(1, bw - 2), cell);
    }
  }

  // ---- 2. Arranque (una vez por sesión, salteable, atado a la carga real) ----
  const B = { on: false, q: [], timer: 0, cap: 0, ended: false };
  function bootStart(modeLine) {
    const box = $("boot"), log = $("bootlog");
    if (!box || !log || calm()) return;
    B.on = true; B.q = []; B.ended = false; log.textContent = "";
    box.hidden = false;
    bootPush("RADARNOVEDADES // CONSOLA DE RADAR", "hi");
    bootPush(modeLine, "");
    B.cap = setTimeout(() => bootClose(), 1200);  // nunca más de 1,2 s
    box.addEventListener("click", bootClose, { once: true });
    document.addEventListener("keydown", bootKey, true);
  }
  function bootKey(e) { if (B.on) { e.preventDefault(); e.stopPropagation(); bootClose(); } }
  function bootPush(text, cls, key) {
    const log = $("bootlog"); if (!log) return null;
    const line = document.createElement("div"); line.textContent = text; if (cls) line.className = cls;
    if (key) line.dataset.k = key;
    log.appendChild(line);
    return line;
  }
  function dots(text, tail) { const n = Math.max(2, 40 - text.length - tail.length); return text + " " + ".".repeat(n) + " " + tail; }
  function bootLine(text, status, extra) {
    if (!B.on) return;
    const log = $("bootlog"), k = String(text);
    const pend = log && [...log.children].find(l => l.dataset.k === k && l.classList.contains("cur"));
    if (status === "wait") { if (!pend) bootPush(k + " ", "cur", k); return; }
    const tail = (extra ? extra + " " : "") + (status === "bad" ? "FALLA" : "OK");
    if (pend) { pend.textContent = dots(k, tail); pend.className = status === "bad" ? "bad" : "okk"; }
    else if (status === "bad") bootPush(k, "bad");
    else { const l = bootPush(dots(k, tail), "okk"); if (l) l.dataset.k = k; }
  }
  function bootEnd(ok) {
    if (!B.on || B.ended) return;
    B.ended = true;
    bootPush(ok ? "SEÑAL LISTA" : "SEÑAL CON FALLAS", ok ? "hi" : "bad");
    setTimeout(bootClose, 260);
  }
  function bootClose() {
    if (!B.on) return;
    B.on = false; clearTimeout(B.cap);
    document.removeEventListener("keydown", bootKey, true);
    const box = $("boot"); if (!box) return;
    box.classList.add("out");
    setTimeout(() => { box.hidden = true; box.classList.remove("out"); }, 200);
  }

  // ---- 3. Resintonía: destello, descifrado y conteo ----
  const CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>_";
  const runs = new WeakMap();
  function decipher(el, text) {
    if (!el) return;
    const token = {}; runs.set(el, token);
    el.textContent = text;
    if (calm() || !text) { el.removeAttribute("aria-label"); el.style.minWidth = ""; return; }
    el.setAttribute("aria-label", text);  // el texto real, para lectores de pantalla
    const w = el.getBoundingClientRect ? el.getBoundingClientRect().width : 0;
    if (w) el.style.minWidth = Math.ceil(w) + "px";  // ancho reservado: no salta el layout
    const t0 = now(), dur = Math.min(500, 120 + text.length * 22), seed = hash(text);
    const finish = () => { if (runs.get(el) !== token) return; runs.delete(el); el.textContent = text; el.style.minWidth = ""; el.removeAttribute("aria-label"); };
    setTimeout(finish, dur + 150);  // aunque no haya cuadros (pestaña oculta, rAF frenado), el texto real vuelve
    addTask(t => {
      if (runs.get(el) !== token) return false;
      const k = Math.min(1, (Math.max(t, t0) - t0) / dur);
      if (k >= 1 || calm()) { finish(); return false; }
      let out = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        out += ch === " " || i / text.length < k ? ch : CH[Math.floor(mix(seed, i, Math.floor(t / 50)) * CH.length)];
      }
      el.textContent = out;
      return true;
    });
  }
  function countUp(el) {
    if (!el || calm()) return;
    const m = /^(\D*)(\d+)$/.exec(el.textContent || ""); if (!m) return;
    const pre = m[1], n = parseInt(m[2], 10), w = m[2].length, t0 = now(), token = {}, final = el.textContent; runs.set(el, token);
    setTimeout(() => { if (runs.get(el) === token) { runs.delete(el); el.textContent = final; } }, 550);
    addTask(t => {
      if (runs.get(el) !== token) return false;
      const k = Math.min(1, (t - t0) / 400);
      el.textContent = pre + String(Math.round(n * ease(Math.max(0, k)))).padStart(w, "0");
      if (k >= 1) runs.delete(el);
      return k < 1;
    });
  }
  function retune(o) {
    readAcc(); setTimeout(readAcc, 320);
    if (calm()) return;
    document.body.classList.remove("retune"); void document.body.offsetWidth; document.body.classList.add("retune");
    setTimeout(() => document.body.classList.remove("retune"), 160);
    if (o && o.el) decipher(o.el, o.el.textContent);
    if (o && o.countEl) countUp(o.countEl);
  }

  // ---- 6. Bleeps: WebAudio, apagados por defecto, nunca mientras suena un tema ----
  let ac = null;
  function ensureAudio(e) {  // el AudioContext se crea solo dentro de un gesto real del usuario
    const onSwitch = e && e.target && e.target.closest && e.target.closest("#snd");  // al prender el sonido ya suena el primero
    if (ac || !e || !e.isTrusted || !api || !(api.sound() || onSwitch)) return;
    try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ac = new AC(); } catch (x) { ac = null; }
  }
  for (const t of ["pointerdown", "keydown"]) document.addEventListener(t, ensureAudio, { capture: true, passive: true });
  function bleep(kind) {
    if (!api || !api.sound() || api.audible() || !ac) return;
    try {
      if (ac.state === "suspended" && ac.resume) ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(kind === "ok" ? 1760 : kind === "open" ? 1180 : 1420, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.04, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
      o.connect(g); g.connect(ac.destination);
      o.start(t); o.stop(t + 0.04);
    } catch (e) {}
  }

  // ---- 7. Parallax con el cursor (solo escritorio) ----
  let px = 0, py = 0, pq = false;
  function parallaxInit() {
    const fine = window.matchMedia ? window.matchMedia("(pointer: fine) and (min-width: 1100px)") : null;
    window.addEventListener("mousemove", e => {
      if (!fine || !fine.matches || calm()) return;
      px = (e.clientX / window.innerWidth - .5) * -12; py = (e.clientY / window.innerHeight - .5) * -8;
      if (pq) return; pq = true;
      requestAnimationFrame(() => { pq = false; const bg = $("bg"); if (bg && !calm()) bg.style.transform = "translate3d(" + px.toFixed(1) + "px," + py.toFixed(1) + "px,0)"; });
    }, { passive: true });
  }

  window.RadarFX = {
    init(a) {
      api = a;
      try { radarInit(); } catch (e) { R.ctx = null; }
      try { specInit(); } catch (e) { P.ctx = null; }
      try { parallaxInit(); } catch (e) {}
    },
    setTracks(list, opt) { if (R.ctx) setTracks(list, opt); },
    setPlaying(id, st) {
      R.playing = id; radarKick();
      P.on = !!id && !!st && (st.playing || st.iframe);
      if (!id) { P.st = null; if (P.ctx && P.w) P.ctx.clearRect(0, 0, P.cv.width, P.cv.height); }
      else if (!P.st || P.st.id !== id) P.st = { id, pos: 0, dur: 0, at: now(), paused: !P.on, buffering: !!(st && st.loading), mode: st && st.iframe ? "iframe" : "api" };
      else if (st && st.iframe) P.st.mode = "iframe";
      specResize();
    },
    playback(info) {
      if (!info) return;
      P.st = info.mode === "iframe" ? { id: info.id, mode: "iframe", paused: false, buffering: false, pos: 0, at: now() }
        : { id: info.id, pos: info.pos || 0, dur: info.dur || 0, paused: !!info.paused, buffering: !!info.buffering, at: now(), mode: "api" };
      specKick();
    },
    retune, decipher, bleep,
    cancel(...els) {  // el texto cambió por otro lado: se corta el descifrado/conteo en curso
      for (const el of els) if (el && runs.has(el)) { runs.delete(el); el.style.minWidth = ""; el.removeAttribute("aria-label"); }
    },
    bootStart, bootLine, bootEnd,
    setLite(on) { if (on) { const bg = $("bg"); if (bg) bg.style.transform = ""; } radarKick(); specKick(); },
    setSound() {},
    resize() { radarResize(); specResize(); },
  };
})();

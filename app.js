import { SEED } from "./seed.js";
import * as C from "./calc.js";
import * as V from "./charts.js";
import { LOGO_W, LOGO_H, LOGO_PATHS } from "./logo.js";
import * as R from "./revisor.js";
import { L, U, want, LANGS, lang, setLang, initTranslations, eur, eur3, eur0, pct, pct0, numL, numTxt, fmtDate, dNum, shortDate, unitName, unitLong, locale } from "./i18n.js";

/* ───────────────────────── Datos y guardado ─────────────────────────
   Los datos viven en este dispositivo (localStorage) y en la nube (Neon vía /api/data).
   Cada guardado lleva el número de versión de la nube: si otro dispositivo guardó antes, se
   fusionan los cambios plato a plato e ingrediente a ingrediente y se vuelve a guardar. */
const LS = "barbuuf-data", LS_DIRTY = "barbuuf-dirty", LS_PIN = "barbuuf-pin", LS_BASE = "barbuuf-base", LS_VER = "barbuuf-ver";
const COLL = ["ingredients", "dishes", "purchases", "moves", "closings"];
const clone = (o) => JSON.parse(JSON.stringify(o));
const J = (o) => JSON.stringify(o);

function fix(d) {
  d.config = { ...SEED.config, demo: false, ...(d.config || {}) };
  COLL.forEach((k) => (d[k] ||= []));
  d.tr ||= {};
  d.updatedAt ||= 0;
  return d;
}
function loadLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(LS));
    if (d && Array.isArray(d.ingredients) && Array.isArray(d.dishes)) return fix(d);
  } catch {}
  return fix(clone(SEED));
}
let data = loadLocal();
R.sanitize(data, true);
let base = (() => { try { return JSON.parse(localStorage.getItem(LS_BASE)); } catch { return null; } })();
let ver = +localStorage.getItem(LS_VER) || 0;
let syncState = "local"; // ok | saving | offline | local | pin
let syncTimer = null;
const isDirty = () => localStorage.getItem(LS_DIRTY) === "1";
const persist = () => localStorage.setItem(LS, J(data));
const persistBase = () => { localStorage.setItem(LS_BASE, J(base)); localStorage.setItem(LS_VER, String(ver)); };

function save() {
  R.sanitize(data);
  data.updatedAt = Date.now();
  scheduleReview();
  persist();
  localStorage.setItem(LS_DIRTY, "1");
  setSync("saving");
  clearTimeout(syncTimer);
  syncTimer = setTimeout(push, 800);
}

const pin = () => localStorage.getItem(LS_PIN) || "";
async function api(method, body, path = "/api/data") {
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json", "x-pin": pin() }, body: body ? J(body) : undefined });
  if (r.status === 401) throw Object.assign(new Error("pin"), { pin: true });
  if (r.status === 409) return { conflict: true, ...(await r.json()) };
  if (!r.ok) throw new Error("http " + r.status);
  return r.json();
}

// Fusión a tres bandas: base (última versión común), local y remoto
function mergeColl(b = [], l = [], r = []) {
  const bm = new Map(b.map((o) => [o.id, o])), lm = new Map(l.map((o) => [o.id, o])), rm = new Map(r.map((o) => [o.id, o]));
  const out = [];
  for (const id of new Set([...r.map((o) => o.id), ...l.map((o) => o.id)])) {
    const bo = bm.get(id), lo = lm.get(id), ro = rm.get(id);
    if (!bo) { out.push(lo || ro); continue; }               // nuevo en un lado
    if (!lo) continue;                                         // borrado aquí
    if (!ro) { if (J(lo) !== J(bo)) out.push(lo); continue; }  // borrado allí (salvo que aquí se editara)
    out.push(J(lo) !== J(bo) ? lo : ro);                       // gana el lado que cambió
  }
  return out;
}
function merge3(b, l, r) {
  b = b || { config: {} };
  const m = { ...r };
  COLL.forEach((k) => (m[k] = mergeColl(b[k], l[k], r[k])));
  m.config = { ...r.config };
  for (const k of new Set([...Object.keys(l.config || {}), ...Object.keys(r.config || {})]))
    if (J(l.config?.[k]) !== J(b.config?.[k])) m.config[k] = l.config[k];
  m.tr = { ...(r.tr || {}), ...(l.tr || {}) };
  m.updatedAt = Math.max(l.updatedAt || 0, r.updatedAt || 0);
  return m;
}
// Aplica el resultado sobre los objetos actuales (la pantalla abierta sigue funcionando)
function applyInPlace(m) {
  let changed = false;
  COLL.forEach((k) => {
    const cur = new Map((data[k] || []).map((o) => [o.id, o]));
    const next = (m[k] || []).map((o) => {
      const c = cur.get(o.id);
      if (!c) { changed = true; return o; }
      if (c !== o && J(c) !== J(o)) { Object.keys(c).forEach((key) => delete c[key]); Object.assign(c, o); changed = true; }
      return c;
    });
    if (next.length !== (data[k] || []).length) changed = true;
    data[k] = next;
  });
  if (J(data.config) !== J(m.config)) { Object.keys(data.config).forEach((key) => delete data.config[key]); Object.assign(data.config, m.config); changed = true; }
  const nt = Object.keys(m.tr || {}).filter((k) => !data.tr[k]);
  if (nt.length) { Object.assign(data.tr, m.tr); changed = true; }
  data.updatedAt = m.updatedAt;
  return changed;
}
function absorb(remote, v) {
  remote = fix(clone(remote));
  const changed = applyInPlace(merge3(base, data, remote));
  base = remote; ver = v;
  persistBase(); persist();
  return changed;
}

/* ── Sin conexión: todo se guarda en el dispositivo y se sube solo al volver la red ──
   · los datos van a localStorage al momento (save) y, si la subida falla, a una «bandeja de salida»
     en IndexedDB que el service worker puede enviar aunque la app esté cerrada (Android/Chrome);
   · mientras la app está abierta se reintenta cada 5 s → 1 min, y al volver la red o abrir la app;
   · el navegador recibe la petición de no borrar nunca estos datos (almacenamiento persistente). */
const idb = (fn) => new Promise((ok, ko) => {
  const q = indexedDB.open("barbuuf", 1);
  q.onupgradeneeded = () => q.result.createObjectStore("kv");
  q.onerror = () => ko(q.error);
  q.onsuccess = () => { const db = q.result, tx = db.transaction("kv", "readwrite"), r = fn(tx.objectStore("kv")); tx.oncomplete = () => { db.close(); ok(r?.result); }; tx.onerror = () => { db.close(); ko(tx.error); }; };
});
function queueOutbox() {
  if (!("indexedDB" in window)) return;
  idb((st) => st.put({ data: clone(data), v: ver, pin: pin(), at: Date.now() }, "outbox"))
    .then(() => navigator.serviceWorker?.ready).then((reg) => reg?.sync?.register("bb-push")).catch(() => {});
}
const clearOutbox = () => { if ("indexedDB" in window) idb((st) => st.delete("outbox")).catch(() => {}); };
let retryMs = 0, retryT = null;
function retryLater() {
  clearTimeout(retryT);
  retryMs = Math.min(retryMs ? retryMs * 2 : 5000, 60000);
  retryT = setTimeout(() => { if (isDirty() || Object.keys(phQ()).length) pull(); }, retryMs);
}
navigator.storage?.persist?.().catch(() => {});

let pushing = false, again = false;
async function push() {
  if (pushing) { again = true; return; }
  pushing = true;
  let ok = false;
  try {
    for (let tries = 0; tries < 4; tries++) {
      const snap = clone(data);
      const r = await api("PUT", { data: snap, v: ver });
      if (r.conflict && !r.data) { ver = r.v || 0; base = null; continue; } // la nube está vacía
      if (r.conflict) { if (absorb(r.data, r.v)) refresh(); continue; }
      ver = r.v; base = snap; persistBase();
      if (J(snap) === J(data)) localStorage.removeItem(LS_DIRTY);
      ok = true;
      break;
    }
    setSync(isDirty() ? "saving" : "ok");
    if (ok) { retryMs = 0; if (!isDirty()) clearOutbox(); flushPhotos(); }
  } catch (e) {
    setSync(e.pin ? "pin" : "offline");
    if (!e.pin) { queueOutbox(); retryLater(); }
  }
  pushing = false;
  if (ok && (again || isDirty())) { again = false; clearTimeout(syncTimer); syncTimer = setTimeout(push, 400); }
}

let pulling = false;
async function pull() {
  if (pulling || pushing) return;
  pulling = true;
  try {
    const r = await api("GET", null, base && ver ? `/api/data?v=${ver}` : "/api/data");
    unlock();
    retryMs = 0; flushPhotos();
    if (r.same) { if (isDirty()) { pulling = false; await push(); } else setSync("ok"); return; }
    if (!r.data) { ver = r.v || 0; base = null; pulling = false; await push(); return; }                       // nube vacía: se suben los datos de aquí
    if (r.v === ver && base) { if (isDirty()) push(); else setSync("ok"); return; }
    let changed;
    if (!base && !isDirty()) {                                     // primera vez en este dispositivo
      changed = applyInPlace(fix(clone(r.data)));
      base = fix(clone(r.data)); ver = r.v; persistBase(); persist();
    } else changed = absorb(r.data, r.v);
    if (R.sanitize(data, true).length) changed = true;
    if (J(data) !== J(base)) { localStorage.setItem(LS_DIRTY, "1"); pulling = false; await push(); }
    else { localStorage.removeItem(LS_DIRTY); setSync("ok"); }
    if (changed) { refresh(); scheduleReview(); }
  } catch (e) {
    if (e.pin) { setSync("pin"); askPin(pinTried); }
    else { setSync(["127.0.0.1", "localhost"].includes(location.hostname) ? "local" : "offline"); if (isDirty() || Object.keys(phQ()).length) retryLater(); }
  } finally {
    pulling = false;
  }
}

// Comprobación periódica de cambios hechos en otros dispositivos (solo con la app en uso,
// para no gastar el plan gratuito de la base de datos)
let lastAct = Date.now();
["pointerdown", "keydown", "touchstart"].forEach((ev) => addEventListener(ev, () => {
  const wasIdle = Date.now() - lastAct > 5 * 60 * 1000;
  lastAct = Date.now();
  if (wasIdle) pull();
}, { passive: true }));
setInterval(() => {
  if (document.visibilityState === "visible" && Date.now() - lastAct < 5 * 60 * 1000 && syncState !== "pin" && navigator.onLine) pull();
}, 20000);
addEventListener("online", () => pull());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pull(); });

/* ── Traducción automática de lo que escribe el equipo ── */
initTranslations(() => data.tr, async (texts, src) => {
  const r = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json", "x-pin": pin() }, body: J({ texts, src }) });
  if (!r.ok) throw new Error("tr");
  const { tr } = await r.json();
  if (tr && Object.keys(tr).length) { Object.assign(data.tr, tr); save(); refresh(); }
  return tr;
});
// Quita traducciones de textos que ya no se usan
function pruneTr() {
  const used = new Set();
  const add = (s) => { const k = String(s || "").replace(/\s+/g, " ").trim(); if (k) used.add(k); };
  data.dishes.forEach((d) => { add(d.name); add(d.cat); });
  data.ingredients.forEach((i) => { add(i.name); add(i.cat); add(i.fmt); });
  Object.keys(data.tr).forEach((k) => { if (!used.has(k)) delete data.tr[k]; });
}

/* ───────────────────────── Logo ───────────────────────── */
function logoHTML() {
  const paths = LOGO_PATHS.map((d, i) => `<path class="lg-l" style="--i:${i}" d="${d}"/>`).join("");
  const sub = ["Lunch", "Dinner", "Wine"].map((w, i) => `<span class="lg-w" style="--j:${i}"><span>${w}</span></span>`).join("");
  return `<svg class="logo-word" viewBox="0 0 ${LOGO_W} ${LOGO_H}" aria-hidden="true" focusable="false">${paths}</svg><span class="logo-sub" aria-hidden="true">${sub}</span><span class="sr">Bar Buuf · Lunch Dinner Wine</span>`;
}

// Timbre de comanda: campana de mostrador sintetizada (sin archivos de audio)
let audioCtx;
function orderBell() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const ac = audioCtx, out = ac.createGain();
    out.gain.value = 0.32;
    // Un poco de sala para que suene a cocina y no a pitido
    const verb = ac.createConvolver(), len = ac.sampleRate * 1.2, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let k = 0; k < len; k++) ch[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 3.2); }
    verb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.16;
    out.connect(ac.destination); out.connect(verb); verb.connect(wet); wet.connect(ac.destination);
    const strike = (t0, f0, vel) => {
      // Parciales de una campana de recepción (no armónicos) con caídas distintas
      [[1, 1, 2.4], [2.32, 0.5, 1.5], [4.25, 0.26, 0.9], [6.63, 0.14, 0.55], [9.38, 0.07, 0.35]].forEach(([r, g, dec]) => {
        const o = ac.createOscillator(), e = ac.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(f0 * r, t0);
        o.detune.setValueAtTime((Math.random() - 0.5) * 6, t0);
        e.gain.setValueAtTime(0.0001, t0);
        e.gain.exponentialRampToValueAtTime(g * vel, t0 + 0.004);
        e.gain.exponentialRampToValueAtTime(0.0001, t0 + dec);
        o.connect(e); e.connect(out);
        o.start(t0); o.stop(t0 + dec + 0.05);
      });
      // El golpe metálico del pulsador
      const n = ac.createBufferSource(), nb = ac.createBuffer(1, ac.sampleRate * 0.03, ac.sampleRate), nd = nb.getChannelData(0);
      for (let k = 0; k < nd.length; k++) nd[k] = (Math.random() * 2 - 1) * (1 - k / nd.length);
      n.buffer = nb;
      const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3500;
      const ng = ac.createGain(); ng.gain.value = 0.22 * vel;
      n.connect(hp); hp.connect(ng); ng.connect(out); n.start(t0);
    };
    const t = ac.currentTime + 0.02;
    strike(t, 2093, 1);          // ¡ding!
    strike(t + 0.17, 2093, 0.8); // ¡ding! — «¡marchando!»
  } catch { /* sin audio: no pasa nada */ }
}
function playLogo(el, ring) {
  el.classList.remove("play", "ring");
  void el.offsetWidth; // reinicia la animación
  el.classList.add(ring ? "ring" : "play");
}
function mountLogos(root) {
  root.querySelectorAll("[data-logo]:not(.ready)").forEach((el) => {
    el.innerHTML = logoHTML();
    el.classList.add("ready");
    requestAnimationFrame(() => playLogo(el));
    el.addEventListener("click", () => { orderBell(); playLogo(el, true); });
  });
}
const langsHTML = () => LANGS.map(([k, s, n]) => `<button type="button" data-lang="${k}" class="${k === lang ? "on" : ""}" aria-pressed="${k === lang}" title="${n}">${s}</button>`).join("");

/* ───────────────────────── Código de acceso ───────────────────────── */
let pinTried = false;
function askPin(wrong) {
  let box = $("#lock");
  if (!box) {
    box = document.createElement("div");
    box.id = "lock";
    box.innerHTML = `<form class="lock-card">
      <div class="langs lock-langs" role="group" aria-label="Idioma · Language · Taal" data-langs>${langsHTML()}</div>
      <h1 class="logo lg" data-logo></h1>
      <p class="muted">${L("Escribe el código de acceso para entrar en Keuken.", "Enter the access code to open Keuken.", "Voer de toegangscode in om Keuken te openen.")}</p>
      <input id="pinIn" type="password" inputmode="numeric" autocomplete="current-password" autocapitalize="none" placeholder="${L("Código de acceso", "Access code", "Toegangscode")}">
      <p id="pinErr" class="pin-err" hidden>${L("Código incorrecto. Inténtalo de nuevo.", "Wrong code. Please try again.", "Onjuiste code. Probeer het opnieuw.")}</p>
      <button class="btn primary block" type="submit">${L("Entrar", "Enter", "Openen")}</button></form>`;
    document.body.appendChild(box);
    mountLogos(box);
    box.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const v = $("#pinIn").value.trim().toLowerCase();
      if (!v) return;
      localStorage.setItem(LS_PIN, v);
      pinTried = true;
      pull();
    });
  }
  $("#pinErr").hidden = !wrong;
  setTimeout(() => $("#pinIn")?.focus(), 50);
}
function unlock() {
  const box = $("#lock");
  if (box) { box.remove(); toast(L("Bienvenido a Keuken", "Welcome to Keuken", "Welkom bij Keuken")); }
  pinTried = false;
}

const SYNC = () => ({
  ok: ["✓", L("Guardado", "Saved", "Opgeslagen")],
  saving: ["↻", L("Guardando…", "Saving…", "Opslaan…")],
  offline: ["!", L("Sin conexión", "Offline", "Offline")],
  local: ["•", L("Solo en este equipo", "This device only", "Alleen dit apparaat")],
  pin: ["🔒", L("Código", "Code", "Code")],
});
function setSync(s) {
  syncState = s;
  const b = $("#sync");
  const [ic, tx] = SYNC()[s];
  b.querySelector(".sync-ic").textContent = ic;
  b.querySelector(".sync-tx").textContent = tx;
  b.setAttribute("aria-label", tx);
  b.classList.toggle("err", s === "offline" || s === "pin");
  b.classList.toggle("ok", s === "ok");
}
$("#rev").addEventListener("click", () => { if (location.hash.startsWith("#/resumen") || !location.hash || location.hash === "#/") $("#revision")?.scrollIntoView({ behavior: "smooth", block: "start" }); else { go("#/resumen"); setTimeout(() => $("#revision")?.scrollIntoView({ block: "start" }), 60); } });
$("#sync").addEventListener("click", () => {
  if (syncState === "pin") return askPin();
  if (syncState === "offline") toast(L("Los cambios están guardados en este dispositivo y se subirán al volver la conexión.", "Changes are saved on this device and will upload when you are back online.", "Wijzigingen staan op dit apparaat en worden geüpload zodra je weer online bent."));
  else if (syncState === "local") toast(L("Modo local: los datos se guardan solo en este equipo.", "Local mode: data is saved on this device only.", "Lokale modus: gegevens worden alleen op dit apparaat bewaard."));
  else toast(L("Todo está guardado en la nube y en todos los dispositivos.", "Everything is saved in the cloud and on every device.", "Alles is opgeslagen in de cloud en op alle apparaten."));
  pull();
});

/* ───────────────────────── Revisor automático ─────────────────────────
   Revisa todos los datos después de cada cambio (de este teléfono, de otro o del Excel) y arregla
   lo que es seguro arreglar. Lo que necesita una persona sale en el Panel y en la hoja «Revisión». */
let issues = [], revT;
function scheduleReview() { clearTimeout(revT); revT = setTimeout(runReview, 350); }
function runReview() {
  issues = R.review(data);
  const b = $("#rev");
  if (!b) return;
  const n = issues.filter((i) => i.lvl !== "info").length, bad = issues.some((i) => i.lvl === "bad");
  b.classList.toggle("bad", bad);
  b.classList.toggle("warn", !bad && n > 0);
  b.querySelector(".rev-n").textContent = n ? String(n) : "✓";
  const tx = n ? L(`Revisor: ${n} ${n === 1 ? "aviso" : "avisos"}`, `Reviewer: ${n} ${n === 1 ? "warning" : "warnings"}`, `Controle: ${n} ${n === 1 ? "melding" : "meldingen"}`) : L("Revisor: todo en orden", "Reviewer: all good", "Controle: alles in orde");
  b.title = tx; b.setAttribute("aria-label", tx);
  if (current.page === "resumen" || current.page === "") { const box = $("#revList"); if (box) box.innerHTML = issuesHTML(); }
}
const LVL_IC = { bad: "✕", warn: "!", info: "·" };
function issuesHTML(max = 12) {
  const list = issues.filter((i) => i.lvl !== "info");
  if (!list.length) return `<div class="rev-ok"><b>✓ ${L("Todo en orden", "All good", "Alles in orde")}</b> ${L("El revisor automático no encontró nada que arreglar.", "The automatic reviewer found nothing to fix.", "De automatische controle vond niets om te verbeteren.")}</div>`;
  return list.slice(0, max).map((i) => `<a class="alert" href="${i.href}"><span class="a-ic ${i.lvl}">${LVL_IC[i.lvl]}</span><span><b>${esc(U(i.who))}</b> ${esc(i.msg[lang] || i.msg.es)}</span></a>`).join("")
    + (list.length > max ? `<p class="small muted">${L(`Y ${list.length - max} más en la hoja «Revisión» del Excel.`, `And ${list.length - max} more in the Excel “Review” sheet.`, `En nog ${list.length - max} in het Excel-blad “Controle”.`)}</p>` : "");
}

/* ───────────────────────── Utilidades ───────────────────────── */
function $(s, el = document) { return el.querySelector(s); }
function $$(s, el = document) { return [...el.querySelectorAll(s)]; }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const signEur = (v) => (v > 0.004 ? "+" : "") + eur(v);
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const dName = (d) => U(d?.name) || L("(sin nombre)", "(no name)", "(geen naam)");
const iName = dName;
const byName = (a, b) => dName(a).localeCompare(dName(b), locale());
const ingMap = () => Object.fromEntries(data.ingredients.map((i) => [i.id, i]));
const qtyTxt = (v, u) => { const x = Math.round(C.num(v) * 1000) / 1000; return `${numL(x)} ${unitName(u, x)}`; };
const today = () => new Date().toISOString().slice(0, 10);

let toastT;
function toast(msg, action) {
  const t = $("#toast");
  t.textContent = msg;
  if (action) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "toast-act"; b.textContent = action.label;
    b.addEventListener("click", () => { t.classList.remove("show", "has-act"); action.fn(); });
    t.append(" ", b);
  }
  t.classList.toggle("has-act", !!action);
  t.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("show", "has-act"), action ? 6000 : 2800);
}
function groupBy(list, key, empty) {
  const g = new Map();
  list.forEach((x) => {
    const raw = (x[key] || "").trim();
    const k = raw ? U(raw) : empty;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(x);
  });
  return [...g.entries()].sort((a, b) => (a[0] === empty) - (b[0] === empty) || a[0].localeCompare(b[0], locale()));
}
const NOCAT = () => L("Sin categoría", "No category", "Geen categorie");
const cats = (list) => [...new Set(list.map((x) => (x.cat || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale()));
const datalist = (id, list) => `<datalist id="${id}">${list.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;

// Los 14 alérgenos de declaración obligatoria en la UE (Reglamento 1169/2011)
const ALLERGENS = [["gluten", "Gluten", "Gluten", "Gluten"], ["crustaceos", "Crustáceos", "Crustaceans", "Schaaldieren"], ["huevo", "Huevo", "Egg", "Ei"], ["pescado", "Pescado", "Fish", "Vis"], ["cacahuete", "Cacahuete", "Peanuts", "Pinda's"], ["soja", "Soja", "Soy", "Soja"], ["lacteos", "Lácteos", "Milk", "Melk"], ["frutos", "Frutos de cáscara", "Tree nuts", "Noten"], ["apio", "Apio", "Celery", "Selderij"], ["mostaza", "Mostaza", "Mustard", "Mosterd"], ["sesamo", "Sésamo", "Sesame", "Sesam"], ["sulfitos", "Sulfitos", "Sulphites", "Sulfiet"], ["altramuz", "Altramuces", "Lupin", "Lupine"], ["moluscos", "Moluscos", "Molluscs", "Weekdieren"]];
const algName = (k) => { const a = ALLERGENS.find((x) => x[0] === k); return a ? L(a[1], a[2], a[3]) : k; };
const dishAllergens = (d) => { const m = ingMap(); return [...new Set((d.lines || []).flatMap((l) => m[l.ing]?.allergens || []))].sort((a, b) => ALLERGENS.findIndex((x) => x[0] === a) - ALLERGENS.findIndex((x) => x[0] === b)); };
const algChips = (list) => list.length ? list.map((a) => `<span class="alg">${esc(algName(a))}</span>`).join("") : `<span class="muted small">${L("Sin alérgenos declarados en sus ingredientes.", "No allergens declared in its ingredients.", "Geen allergenen opgegeven in de ingrediënten.")}</span>`;

// Lugares de almacenaje (se guardan en español; se muestran traducidos)

const QUAD = () => ({
  star: [L("Estrella", "Star", "Ster"), L("Popular y rentable: protégelo, destácalo en la carta y no lo toques.", "Popular and profitable: protect it, highlight it on the menu and leave it as is.", "Populair en winstgevend: bescherm het, laat het opvallen op de kaart en verander niets.")],
  horse: [L("Caballo", "Plowhorse", "Werkpaard"), L("Se vende mucho pero deja poco: sube un poco el precio o abarata la receta (porción, proveedor).", "Sells well but earns little: raise the price a little or make the recipe cheaper (portion, supplier).", "Verkoopt goed maar levert weinig op: verhoog de prijs iets of maak het recept goedkoper (portie, leverancier).")],
  puzzle: [L("Enigma", "Puzzle", "Puzzel"), L("Rentable pero se vende poco: recomiéndalo en sala, mejora su nombre, foto o posición en la carta.", "Profitable but sells little: recommend it, improve its name, photo or place on the menu.", "Winstgevend maar verkoopt weinig: raad het aan, verbeter naam, foto of plek op de kaart.")],
  dog: [L("Perro", "Dog", "Hond"), L("Poco popular y poco rentable: rediséñalo o sácalo de la carta.", "Unpopular and unprofitable: redesign it or take it off the menu.", "Weinig populair en weinig winstgevend: herontwerp het of haal het van de kaart.")],
});
const QUAD_ICON = { star: "★", horse: "▲", puzzle: "◆", dog: "▼" };
const STATUS_TXT = () => ({ ok: L("Rentable", "Profitable", "Winstgevend"), warn: L("Justo", "Tight", "Krap"), bad: L("Poco rentable", "Low profit", "Weinig winst"), empty: L("Sin receta", "No recipe", "Geen recept") });

// Campos editables: data-k="campo" data-t="num|opt|text"; data-tr = se traduce al terminar de escribir
// live = false: formularios de hojas (objeto temporal) que no guardan nada hasta pulsar «Guardar»
function bind(root, obj, onChange, live = true) {
  root.addEventListener("input", (e) => {
    const el = e.target.closest("[data-k]");
    if (!el || el.closest("[data-skip]")) return;
    const k = el.dataset.k, t = el.dataset.t || "text";
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (t === "num") v = C.num(v);
    if (t === "opt") v = String(v).trim() === "" ? null : C.num(v);
    obj[k] = v;
    if (live) save();
    onChange?.(k);
  });
  root.addEventListener("change", (e) => {
    const el = e.target.closest("[data-tr]");
    if (el && el.value.trim()) want(el.value, "auto");
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-seg]");
    if (!b || !root.contains(b)) return;
    const k = b.dataset.seg;
    let v = b.dataset.val;
    if (b.dataset.t === "num") v = C.num(v);
    obj[k] = v;
    $$(`[data-seg="${k}"]`, root).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    if (live) save();
    onChange?.(k);
  });
}
const seg = (k, cur, opts, t = "") =>
  `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" data-seg="${k}" data-val="${v}" ${t ? `data-t="${t}"` : ""} class="${String(cur) === String(v) ? "on" : ""}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join("")}</div>`;
const field = (label, input, help = "") => `<label class="f"><span>${label}</span>${input}${help ? `<em>${help}</em>` : ""}</label>`;
const inNum = (k, v, suf = "", ph = "", t = "num") =>
  `<div class="suffix"><input data-k="${k}" data-t="${t}" inputmode="decimal" autocomplete="off" value="${esc(numTxt(v))}" placeholder="${esc(ph)}">${suf ? `<b>${suf}</b>` : ""}</div>`;
const inTxt = (k, v, ph = "", list = "", tr = false) =>
  `<input data-k="${k}" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off" ${list ? `list="${list}"` : ""} ${tr ? "data-tr" : ""}>`;
// Muestra cómo se verá un texto en los otros idiomas
const trHint = (s) => {
  const k = String(s || "").replace(/\s+/g, " ").trim(), t = data.tr[k];
  if (!k) return "";
  if (!t) return `<span class="tr-hint">${L("Se traducirá solo a los otros idiomas.", "It will be translated into the other languages automatically.", "Wordt automatisch naar de andere talen vertaald.")}</span>`;
  return `<span class="tr-hint">${LANGS.filter(([l]) => l !== lang).map(([l, s2]) => `<b>${s2}</b> ${esc(t[l])}`).join(" · ")} <button type="button" class="tr-fix" data-fixtr="${esc(k)}">${L("Corregir", "Correct", "Corrigeren")}</button></span>`;
};
// Corregir a mano una traducción automática
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fixtr]");
  if (!b) return;
  e.preventDefault();
  const k = b.dataset.fixtr, t = data.tr[k];
  if (!t) return;
  const nt = { ...t };
  for (const [l, , n] of LANGS) {
    if (l === lang) continue;
    const v = prompt(`${n}:`, t[l]);
    if (v === null) return;
    if (v.trim()) nt[l] = v.trim();
  }
  data.tr[k] = nt;
  save();
  b.closest(".tr-hint").outerHTML = trHint(k);
  toast(L("Traducción corregida", "Translation corrected", "Vertaling gecorrigeerd"));
});

/* ───────────────────────── Router ───────────────────────── */
const view = $("#view");
let current = { page: "", id: "" };
let cleanup = null;
let needsRender = false;
const isEditing = () => ["plato", "ing", "ajustes"].includes(current.page) || !!$(".sheet-wrap") || !!$(".ph-editor");
const typing = () => { const a = document.activeElement; return !!a && view.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName); };
let rT;
// Vuelve a pintar la pantalla con datos nuevos (de otro dispositivo o traducciones) sin molestar
function refresh() {
  clearTimeout(rT);
  rT = setTimeout(() => {
    if (isEditing() || typing()) { needsRender = true; return; }
    const y = scrollY;
    render();
    scrollTo(0, y);
  }, 120);
}
view.addEventListener("focusout", () => setTimeout(() => { if (needsRender && !typing() && !isEditing()) { needsRender = false; refresh(); } }, 50));

const TABS = () => ({ resumen: L("Panel", "Dashboard", "Overzicht"), platos: L("Platos", "Dishes", "Gerechten"), ingredientes: L("Ingredientes", "Ingredients", "Ingrediënten"), inventario: L("Inventario", "Inventory", "Voorraad"), escandallo: L("Escandallo", "Costing", "Kostprijs"), ajustes: L("Ajustes", "Settings", "Instellingen") });
function paintChrome() {
  $$("[data-t]").forEach((el) => (el.textContent = TABS()[el.dataset.t]));
  $$("[data-langs]").forEach((b) => (b.innerHTML = langsHTML()));
  $(".brand").setAttribute("aria-label", L("Inicio", "Home", "Start"));
  $(".tabs").setAttribute("aria-label", L("Secciones", "Sections", "Secties"));
  $("#sync").title = L("Estado de guardado", "Save status", "Opslagstatus");
  document.title = `Bar Buuf · Keuken`;
  setSync(syncState);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]");
  if (!b || b.dataset.lang === lang) return;
  setLang(b.dataset.lang);
  paintChrome();
  if ($("#lock")) { $("#lock").remove(); askPin(); }
  needsRender = false;
  const y = scrollY;
  render();
  scrollTo(0, y);
});

function render() {
  cleanup?.();
  cleanup = null;
  needsRender = false;
  const [page = "resumen", id = ""] = location.hash.replace(/^#\/?/, "").split("/");
  const prev = current;
  current = { page, id: decodeURIComponent(id) };
  const tab = { plato: "platos", ing: "ingredientes" }[page] || page;
  $$(".tabs a").forEach((a) => { a.classList.toggle("on", a.dataset.tab === tab); a.toggleAttribute("aria-current", a.dataset.tab === tab); });
  const fn = { resumen: vResumen, platos: vPlatos, plato: vPlato, ingredientes: vIngredientes, ing: vIng, inventario: vInventario, escandallo: vEscandallo, ajustes: vAjustes }[page] || vResumen;
  fn(current.id);
  if (prev.page !== page || prev.id !== current.id) window.scrollTo(0, 0);
}
addEventListener("hashchange", render);
// Las gráficas se vuelven a dibujar al cambiar el ancho de la pantalla
let rzT, lastW = innerWidth;
addEventListener("resize", () => {
  clearTimeout(rzT);
  rzT = setTimeout(() => { if (Math.abs(innerWidth - lastW) > 40 && ["resumen", ""].includes(current.page)) { lastW = innerWidth; render(); } }, 250);
});
const go = (h) => (location.hash = h);

/* ───────────────────────── Panel de control ───────────────────────── */
const ICON = {
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l6-6 4 4 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};
const kpi = (label, value, sub = "", cls = "") => `<div class="kpi ${cls}"><small>${label}</small><b>${value}</b>${sub ? `<i>${sub}</i>` : ""}</div>`;

function monthTotals(rows) {
  return rows.reduce((s, { d, c }) => {
    const q = C.num(d.sold);
    s.gross += c.sale * q; s.vat += c.vatAmount * q; s.net += c.saleNet * q;
    s.ing += c.ingPP * q; s.lab += c.laborPP * q; s.profit += c.profit * q; s.units += q;
    return s;
  }, { gross: 0, vat: 0, net: 0, ing: 0, lab: 0, profit: 0, units: 0 });
}
// Subidas de precio según el historial de cada ingrediente
function priceAlerts() {
  return data.ingredients.map((i) => {
    const h = i.hist || [];
    if (h.length < 2) return null;
    const a = h[h.length - 2].p, b = h[h.length - 1].p;
    return a > 0 && b / a - 1 >= 0.05 ? { i, ch: b / a - 1 } : null;
  }).filter(Boolean);
}
const fcStatus = (fc, cfg) => (fc * 100 <= C.num(cfg.foodCostTarget) ? "ok" : fc * 100 <= C.num(cfg.foodCostTarget) + 5 ? "warn" : "bad");

function demoBanner() {
  return data.config.demo ? `<div class="banner"><div><b>${L("Estás viendo un plato de ejemplo.", "You are looking at an example dish.", "Je bekijkt een voorbeeldgerecht.")}</b> ${L("Úsalo de guía y crea tus propios platos e ingredientes. Puedes borrarlo cuando quieras.", "Use it as a guide and create your own dishes and ingredients. Delete it whenever you like.", "Gebruik het als voorbeeld en maak je eigen gerechten en ingrediënten. Verwijder het wanneer je wilt.")}</div><button class="btn small" id="demoOk">${L("Entendido", "Got it", "Begrepen")}</button></div>` : "";
}
function wireDemo() {
  $("#demoOk")?.addEventListener("click", () => { data.config.demo = false; save(); render(); });
}

/* ---------- Instalar en el móvil (Android / iPhone / iPad) ---------- */
let installEvt = null;
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isMobile = () => isIOS() || /android/i.test(navigator.userAgent) || matchMedia("(pointer: coarse)").matches;
function refreshInstall() { document.querySelectorAll("[data-install]").forEach((n) => { n.outerHTML = installHTML(n.dataset.install); }); }
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; refreshInstall(); });
window.addEventListener("appinstalled", () => { installEvt = null; localStorage.setItem("bb-inst-off", "1"); refreshInstall(); toast(L("App instalada ✓", "App installed ✓", "App geïnstalleerd ✓")); });
function installSteps() {
  if (isIOS()) return `<ol class="inst-steps">
      <li>${L("Abre <b>barbuuf.vercel.app</b> en <b>Safari</b>.", "Open <b>barbuuf.vercel.app</b> in <b>Safari</b>.", "Open <b>barbuuf.vercel.app</b> in <b>Safari</b>.")}</li>
      <li>${L("Toca <b>Compartir</b> <span class=\"inst-ic\">⬆︎</span> (abajo o arriba).", "Tap <b>Share</b> <span class=\"inst-ic\">⬆︎</span> (bottom or top).", "Tik op <b>Delen</b> <span class=\"inst-ic\">⬆︎</span> (onder of boven).")}</li>
      <li>${L("Elige <b>«Añadir a pantalla de inicio»</b> y luego <b>Añadir</b>.", "Choose <b>“Add to Home Screen”</b>, then <b>Add</b>.", "Kies <b>‘Zet op beginscherm’</b> en dan <b>Voeg toe</b>.")}</li></ol>`;
  return `<ol class="inst-steps">
      <li>${L("Abre <b>barbuuf.vercel.app</b> en <b>Chrome</b>.", "Open <b>barbuuf.vercel.app</b> in <b>Chrome</b>.", "Open <b>barbuuf.vercel.app</b> in <b>Chrome</b>.")}</li>
      <li>${L("Toca el menú <b>⋮</b> (arriba a la derecha).", "Tap the <b>⋮</b> menu (top right).", "Tik op het menu <b>⋮</b> (rechtsboven).")}</li>
      <li>${L("Elige <b>«Instalar aplicación»</b> o <b>«Añadir a pantalla de inicio»</b>.", "Choose <b>“Install app”</b> or <b>“Add to Home screen”</b>.", "Kies <b>‘App installeren’</b> of <b>‘Toevoegen aan startscherm’</b>.")}</li></ol>`;
}
function installHTML(kind = "card") {
  if (isStandalone()) return kind === "banner" ? `<div data-install="banner" hidden></div>` : `<div class="card" data-install="card"><p class="inst-ok">✓ ${L("Ya la estás usando como app instalada.", "You are already using it as an installed app.", "Je gebruikt hem al als geïnstalleerde app.")}</p></div>`;
  if (kind === "banner" && (!isMobile() || localStorage.getItem("bb-inst-off"))) return `<div data-install="banner" hidden></div>`;
  const btn = installEvt ? `<button class="btn primary" type="button" data-inst-go>${L("Instalar app", "Install app", "App installeren")}</button>` : "";
  const head = `<div class="inst-head"><img src="apple-touch-icon.png" alt="" width="48" height="48"><div><b>${L("Bar Buuf en tu móvil", "Bar Buuf on your phone", "Bar Buuf op je telefoon")}</b><span>${L("Android y iPhone/iPad: un icono en la pantalla de inicio, pantalla completa y funciona sin conexión.", "Android and iPhone/iPad: an icon on the home screen, full screen and works offline.", "Android en iPhone/iPad: een icoon op het beginscherm, volledig scherm en werkt offline.")}</span></div>${kind === "banner" ? `<button class="icon-btn" type="button" data-inst-x aria-label="${L("Cerrar", "Close", "Sluiten")}">✕</button>` : ""}</div>`;
  return `<div class="card inst ${kind}" data-install="${kind}">${head}${btn || installSteps()}</div>`;
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-inst-x]")) { localStorage.setItem("bb-inst-off", "1"); refreshInstall(); return; }
  if (e.target.closest("[data-inst-go]") && installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; if (r.outcome === "accepted") installEvt = null; refreshInstall(); }
});

function vResumen() {
  const cfg = data.config;
  const rows = data.dishes.map((d) => ({ d, c: C.calcDish(d, data) })).filter((r) => r.c.status !== "empty");
  const sold = rows.filter((r) => C.num(r.d.sold) > 0);
  const t = monthTotals(sold);
  const fcT = C.theoreticalFoodCost(sold) ?? (rows.length ? rows.reduce((s, r) => s + r.c.foodCost, 0) / rows.length : 0);
  const avgProfit = rows.length ? rows.reduce((s, r) => s + r.c.profit, 0) / rows.length : 0;
  const best = [...rows].sort((a, b) => b.c.profit - a.c.profit)[0];
  const inv = R.usesInventory(data);
  const low = data.ingredients.filter((i) => C.belowPar(i)).length;

  view.innerHTML = `
    ${demoBanner()}
    ${installHTML("banner")}
    <div class="page-head"><div><h1>${L("Panel de control", "Dashboard", "Overzicht")}</h1>
      <p class="lead">${esc(cfg.name || "Bar Buuf")} · ${L(`Costos y precios de la carta al día. Precios con IVA (BTW) ${numL(cfg.vatFood)} %.`, `Menu costs and prices, up to date. Prices incl. ${numL(cfg.vatFood)}% VAT (BTW).`, `Kosten en prijzen van de kaart, actueel. Prijzen incl. ${numL(cfg.vatFood)}% btw.`)}</p></div></div>
    <div class="kpis">
      ${kpi(L("Food cost teórico", "Theoretical food cost", "Theoretische food cost"), pct(fcT), `<span class="tx tx-${fcStatus(fcT, cfg)}">${fcStatus(fcT, cfg) === "ok" ? L("✓ dentro del objetivo", "✓ within target", "✓ binnen doel") : L("! por encima del objetivo", "! above target", "! boven doel")} ${numL(cfg.foodCostTarget)} %</span>`)}
      ${kpi(L("Beneficio medio por ración", "Average profit per portion", "Gemiddelde winst per portie"), eur(avgProfit), best ? L(`El que más deja: ${esc(dName(best.d))}`, `Top earner: ${esc(dName(best.d))}`, `Levert het meest op: ${esc(dName(best.d))}`) : L("Crea un plato con receta", "Create a dish with a recipe", "Maak een gerecht met recept"))}
      ${kpi(L("Platos con receta", "Dishes with a recipe", "Gerechten met recept"), String(rows.length), L(`${data.ingredients.length} ingredientes registrados`, `${data.ingredients.length} ingredients recorded`, `${data.ingredients.length} ingrediënten geregistreerd`))}
      ${inv ? kpi(L("Valor del inventario", "Inventory value", "Voorraadwaarde"), eur0(R.stockValue(data)), low ? `<span class="tx tx-warn">! ${L(`${low} por debajo del mínimo`, `${low} below minimum`, `${low} onder minimum`)}</span>` : `<span class="tx tx-ok">✓ ${L("stock suficiente", "enough stock", "genoeg voorraad")}</span>`)
        : kpi(L("Inventario", "Inventory", "Voorraad"), L("Opcional", "Optional", "Optioneel"), `<a href="#/inventario">${L("Empezar a usarlo", "Start using it", "Begin ermee")}</a>`)}
    </div>
    <h2 id="revision">${L("Revisor automático", "Automatic reviewer", "Automatische controle")}</h2>
    <p class="small muted rev-sub">${L("Revisa la app sola después de cada cambio, en el teléfono, en el ordenador y en el Excel, y arregla lo que es seguro arreglar. Esto es lo que necesita una persona:", "It checks the app by itself after every change, on the phone, the computer and in Excel, and fixes what is safe to fix. This is what needs a person:", "Controleert de app vanzelf na elke wijziging, op telefoon, computer en in Excel, en herstelt wat veilig kan. Dit heeft een mens nodig:")}</p>
    <div class="alerts" id="revList">${issuesHTML()}</div>
    <div class="grid-charts">
      ${V.card({ id: "chProfit", title: L("Beneficio por ración", "Profit per portion", "Winst per portie"), sub: L("Precio sin IVA menos costo de producción (ingredientes + cocina).", "Price excl. VAT minus production cost (ingredients + kitchen).", "Prijs excl. btw min productiekosten (ingrediënten + keuken).") })}
      ${V.card({ id: "chFc", title: L("Food cost por plato", "Food cost per dish", "Food cost per gerecht"), sub: L(`Ingredientes ÷ precio sin IVA. Línea: objetivo ${numL(cfg.foodCostTarget)} %.`, `Ingredients ÷ price excl. VAT. Line: target ${numL(cfg.foodCostTarget)}%.`, `Ingrediënten ÷ prijs excl. btw. Lijn: doel ${numL(cfg.foodCostTarget)}%.`) })}
      ${V.card({ id: "chEuro", title: L("¿A dónde va cada euro que cobras?", "Where does each euro you charge go?", "Waar gaat elke euro die je ontvangt naartoe?"), sub: L("Media de un plato de la carta.", "Average of one dish on the menu.", "Gemiddelde van één gerecht op de kaart.") })}
    </div>
    <div class="actions"><a class="btn primary" href="#/platos">${L("Ver platos", "View dishes", "Gerechten bekijken")}</a><a class="btn" href="#/escandallo">${L("Ver el escandallo", "View the costing", "Kostprijs bekijken")}</a></div>`;
  wireDemo();

  const byProfit = [...rows].sort((a, b) => b.c.profit - a.c.profit);
  V.hbar($("#chProfit"), {
    rows: byProfit.map(({ d, c }) => ({ label: dName(d), value: c.profit, href: "#/plato/" + d.id, tipHtml: `<b>${esc(dName(d))}</b><br>${L("Venta", "Price", "Prijs")} ${eur(c.sale)} · ${L("Costo", "Cost", "Kosten")} ${eur(c.costPP)}<br>${L("Beneficio", "Profit", "Winst")} <b>${eur(c.profit)}</b> (${pct(c.realMargin)})` })),
    fmt: eur, axisFmt: eur0,
    tableHead: [L("Plato", "Dish", "Gerecht"), L("Venta", "Price", "Prijs"), L("Costo", "Cost", "Kosten"), L("Beneficio", "Profit", "Winst"), L("Margen", "Margin", "Marge")],
    tableRow: (r, i) => { const { d, c } = byProfit[i]; return [esc(dName(d)), eur(c.sale), eur(c.costPP), eur(c.profit), pct(c.realMargin)]; },
  });
  const byFc = [...rows].sort((a, b) => b.c.foodCost - a.c.foodCost);
  V.hbar($("#chFc"), {
    rows: byFc.map(({ d, c }) => ({ label: dName(d), value: c.foodCost * 100, status: fcStatus(c.foodCost, cfg), href: "#/plato/" + d.id, tipHtml: `<b>${esc(dName(d))}</b><br>${L("Ingredientes", "Ingredients", "Ingrediënten")} ${eur(c.ingPP)} / ${eur(c.saleNet)} ${L("sin IVA", "excl. VAT", "excl. btw")}<br>Food cost <b>${pct(c.foodCost)}</b>` })),
    color: "status", fmt: (v) => pct(v / 100), axisFmt: (v) => Math.round(v) + " %",
    target: { value: C.num(cfg.foodCostTarget), label: `${L("Objetivo", "Target", "Doel")} ${numL(cfg.foodCostTarget)} %` },
    tableHead: [L("Plato", "Dish", "Gerecht"), L("Ingredientes/ración", "Ingredients/portion", "Ingrediënten/portie"), L("Precio sin IVA", "Price excl. VAT", "Prijs excl. btw"), "Food cost", L("Estado", "Status", "Status")],
    tableRow: (r, i) => { const { d, c } = byFc[i]; const st = fcStatus(c.foodCost, cfg); return [esc(dName(d)), eur(c.ingPP), eur(c.saleNet), pct(c.foodCost), st === "ok" ? L("✓ Bien", "✓ Good", "✓ Goed") : st === "warn" ? L("! Justo", "! Tight", "! Krap") : L("✕ Alto", "✕ High", "✕ Hoog")]; },
  });
  const n = rows.length || 1;
  const basis = rows.reduce((s, { c }) => { s.ing += c.ingPP / n; s.lab += c.laborPP / n; s.profit += c.profit / n; s.vat += c.vatAmount / n; return s; }, { ing: 0, lab: 0, profit: 0, vat: 0 });
  V.stack($("#chEuro"), {
    parts: [{ label: L("Ingredientes", "Ingredients", "Ingrediënten"), value: basis.ing }, { label: L("Mano de obra", "Labour", "Arbeid"), value: basis.lab }, { label: L("Beneficio de la carta", "Menu profit", "Menuwinst"), value: Math.max(0, basis.profit) }, { label: L("IVA (Hacienda)", "VAT (tax office)", "Btw (Belastingdienst)"), value: basis.vat }],
    fmt: eur,
  });
  V.wireCards(view);
}

// Guarda el precio actual (€/unidad sin IVA) en el historial del ingrediente
function recordPrice(i, d = today()) {
  const up = Math.round(C.unitPrice(i) * 10000) / 10000;
  if (!(up > 0)) return;
  i.hist ||= [];
  const last = i.hist.at(-1);
  if (last && Math.abs(last.p - up) < 0.0001) return;
  if (last && last.d === d) last.p = up;
  else i.hist.push({ d, p: up });
  i.hist.sort((a, b) => a.d.localeCompare(b.d));
}

/* ───────────────────────── Inventario (opcional) ─────────────────────────
   No hace falta rellenarlo. Si se usa, cada compra actualiza el costo del ingrediente (último precio
   o precio medio del stock, según Ajustes) y con él el costo de todos los platos que lo llevan. */
let invQuery = "";
const hasStock = (i) => i.stock !== undefined && i.stock !== null && i.stock !== "";
function addMove(m) {
  data.moves.push({ id: uid("m"), d: today(), ...m });
  if (data.moves.length > 300) data.moves.splice(0, data.moves.length - 300);
}
function vInventario() {
  const cfg = data.config;
  const used = R.usesInventory(data);
  const month = today().slice(0, 7);
  const buysMonth = data.purchases.filter((p) => String(p.d).startsWith(month)).reduce((s, p) => s + C.purchaseNet(p), 0);
  const low = data.ingredients.filter((i) => C.belowPar(i));
  view.innerHTML = `
    <div class="page-head"><div><h1>${L("Inventario", "Inventory", "Voorraad")}</h1>
      <p class="lead">${L("<b>Opcional.</b> Si no lo rellenas, la app calcula con el precio de cada ingrediente. Si registras las compras, el costo de cada plato se actualiza solo con lo que de verdad pagas.", "<b>Optional.</b> If you leave it empty, the app uses each ingredient's price. If you record purchases, every dish's cost updates itself with what you really pay.", "<b>Optioneel.</b> Laat je het leeg, dan rekent de app met de prijs van elk ingrediënt. Registreer je inkopen, dan past de kostprijs van elk gerecht zich aan aan wat je echt betaalt.")}</p></div></div>
    <div class="kpis">
      ${kpi(L("Valor del stock", "Stock value", "Voorraadwaarde"), eur0(R.stockValue(data)), L("a precio de compra sin IVA", "at purchase price excl. VAT", "tegen inkoopprijs excl. btw"))}
      ${kpi(L("Por debajo del mínimo", "Below minimum", "Onder minimum"), String(low.length), low.length ? `<span class="tx tx-warn">! ${esc(low.slice(0, 3).map(iName).join(", "))}</span>` : `<span class="tx tx-ok">✓ ${L("nada que pedir", "nothing to order", "niets te bestellen")}</span>`, low.length ? "warn" : "")}
      ${kpi(L("Compras este mes", "Purchases this month", "Inkopen deze maand"), eur0(buysMonth), L("sin IVA", "excl. VAT", "excl. btw"))}
      ${kpi(L("Ingredientes con stock", "Ingredients with stock", "Ingrediënten met voorraad"), String(data.ingredients.filter(hasStock).length), L(`de ${data.ingredients.length}`, `of ${data.ingredients.length}`, `van ${data.ingredients.length}`))}
    </div>
    <div class="inv-acts">
      <button class="btn primary" id="buy" type="button">＋ ${L("Registrar compra", "Record purchase", "Inkoop registreren")}</button>
      <button class="btn" id="out" type="button">− ${L("Descontar platos hechos", "Deduct dishes made", "Gemaakte gerechten afboeken")}</button>
    </div>
    <div class="card inv-mode">
      <div><b>${L("Con cada compra, el costo de los platos usa…", "With each purchase, dish costs use…", "Bij elke inkoop gebruiken de gerechten…")}</b>
      <p class="small muted">${L("Último precio: lo que pagaste la última vez. Precio medio: mezcla lo que ya tenías con lo nuevo.", "Last price: what you paid last time. Average price: blends what you had with what is new.", "Laatste prijs: wat je de laatste keer betaalde. Gemiddelde prijs: mengt wat je had met het nieuwe.")}</p></div>
      ${seg("costMode", cfg.costMode || "last", [["last", L("Último precio", "Last price", "Laatste prijs")], ["avg", L("Precio medio", "Average price", "Gemiddelde prijs")]])}
    </div>
    ${data.ingredients.length ? `<div class="searchbar"><input id="invQ" type="search" value="${esc(invQuery)}" placeholder="${L("Buscar ingrediente…", "Search ingredient…", "Ingrediënt zoeken…")}" aria-label="${L("Buscar", "Search", "Zoeken")}"></div>
    <div class="card flush"><table class="dtable inv-t"><thead><tr><th>${L("Ingrediente", "Ingredient", "Ingrediënt")}</th><th class="num">${L("Stock", "Stock", "Voorraad")}</th><th class="num">${L("Mínimo", "Minimum", "Minimum")}</th><th class="num">${L("Valor", "Value", "Waarde")}</th></tr></thead><tbody id="invRows"></tbody></table></div>
    <p class="small muted">${L("Escribe lo que hay al hacer el recuento: se guarda solo. Las cantidades van en la medida en que se compra cada ingrediente.", "Type what you have when counting: it saves itself. Quantities are in the unit each ingredient is bought in.", "Typ wat er is bij het tellen: het slaat zichzelf op. Hoeveelheden zijn in de eenheid waarin elk ingrediënt wordt gekocht.")}</p>`
    : `<div class="empty-state card"><b>${L("Primero crea ingredientes", "Create ingredients first", "Maak eerst ingrediënten")}</b><a class="btn primary" href="#/ingredientes">${L("Ir a Ingredientes", "Go to Ingredients", "Naar Ingrediënten")}</a></div>`}
    <h2>${L("Últimos movimientos", "Latest movements", "Laatste bewegingen")}</h2>
    <div id="moves"></div>
    ${used ? "" : `<p class="small muted">${L("Mientras no registres nada, el inventario no cambia ningún cálculo.", "Until you record something, the inventory does not change any calculation.", "Zolang je niets registreert, verandert de voorraad geen enkele berekening.")}</p>`}`;

  bind($(".inv-mode"), cfg, () => toast(cfg.costMode === "avg" ? L("Las próximas compras usarán el precio medio.", "Next purchases will use the average price.", "Volgende inkopen gebruiken de gemiddelde prijs.") : L("Las próximas compras usarán el último precio.", "Next purchases will use the last price.", "Volgende inkopen gebruiken de laatste prijs.")));
  $("#buy").addEventListener("click", () => openPurchase());
  $("#out").addEventListener("click", () => openUsage());

  const rowsEl = $("#invRows");
  const drawRows = () => {
    if (!rowsEl) return;
    const q = invQuery.toLowerCase().trim();
    const list = [...data.ingredients].sort(byName).filter((i) => !q || [i.name, iName(i), i.cat].join(" ").toLowerCase().includes(q));
    rowsEl.innerHTML = list.map((i) => `<tr data-id="${i.id}" class="${C.belowPar(i) ? "low" : ""}">
      <td><a href="#/ing/${i.id}">${esc(iName(i))}</a>${C.belowPar(i) ? ` <span class="tag warn">${L("Pedir", "Reorder", "Bestellen")}</span>` : ""}<div class="small muted">${eur3(C.unitPrice(i))} / ${unitName(i.unit)}</div></td>
      <td class="num"><div class="suffix inv-in"><input data-f="stock" inputmode="decimal" value="${hasStock(i) ? esc(numTxt(i.stock)) : ""}" placeholder="—" aria-label="${L("Stock de", "Stock of", "Voorraad van")} ${esc(iName(i))}"><b>${unitName(i.unit, 2)}</b></div></td>
      <td class="num"><div class="suffix inv-in"><input data-f="par" inputmode="decimal" value="${C.num(i.par) > 0 ? esc(numTxt(i.par)) : ""}" placeholder="—" aria-label="${L("Mínimo de", "Minimum of", "Minimum van")} ${esc(iName(i))}"></div></td>
      <td class="num" data-v>${hasStock(i) ? eur(Math.max(0, C.num(i.stock)) * C.unitPrice(i)) : "—"}</td></tr>`).join("")
      || `<tr><td colspan="4" class="muted">${L("Nada con ese nombre.", "Nothing with that name.", "Niets met die naam.")}</td></tr>`;
  };
  drawRows();
  $("#invQ")?.addEventListener("input", (e) => { invQuery = e.target.value; drawRows(); });
  // Recuento: cada cambio se guarda (con un pequeño retraso para no guardar a cada tecla)
  const pend = new Map();
  rowsEl?.addEventListener("input", (e) => {
    const inp = e.target.closest("input[data-f]");
    if (!inp) return;
    const tr = inp.closest("tr"), i = data.ingredients.find((x) => x.id === tr.dataset.id);
    if (!i) return;
    const f = inp.dataset.f, raw = inp.value.trim();
    if (f === "stock" && !pend.has(i.id)) pend.set(i.id, hasStock(i) ? C.num(i.stock) : null);
    i[f] = raw === "" ? (f === "stock" ? undefined : null) : Math.max(0, C.num(raw));
    if (i[f] === undefined) delete i[f];
    tr.querySelector("[data-v]").textContent = hasStock(i) ? eur(Math.max(0, C.num(i.stock)) * C.unitPrice(i)) : "—";
    tr.classList.toggle("low", C.belowPar(i));
    save();
  });
  rowsEl?.addEventListener("focusout", (e) => {
    const inp = e.target.closest("input[data-f=stock]");
    if (!inp) return;
    const id = inp.closest("tr").dataset.id, i = data.ingredients.find((x) => x.id === id);
    if (!i || !pend.has(id)) return;
    const from = pend.get(id); pend.delete(id);
    const to = hasStock(i) ? C.num(i.stock) : null;
    if (from !== to) { addMove({ kind: "count", ing: id, from, to }); save(); drawMoves(); }
  });

  const drawMoves = () => {
    const box = $("#moves");
    const byId = ingMap();
    const all = [
      ...data.purchases.map((p) => ({ ...p, kind: "buy", t: p.d + (p.id || "") })),
      ...data.moves.map((m) => ({ ...m, t: m.d + (m.id || "") })),
    ].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 20);
    if (!all.length) { box.innerHTML = `<div class="empty-state card"><b>${L("Todavía no hay movimientos", "No movements yet", "Nog geen bewegingen")}</b>${L("Registra una compra o escribe el stock de un ingrediente.", "Record a purchase or type an ingredient's stock.", "Registreer een inkoop of typ de voorraad van een ingrediënt.")}</div>`; return; }
    box.innerHTML = `<div class="moves">${all.map((m) => {
      const i = byId[m.ing];
      const what = m.kind === "buy" ? `<span class="mv buy">＋</span><span><b>${esc(iName(i))}</b> ${qtyTxt(m.qty, i?.unit)} · ${eur(C.purchaseNet(m))} ${L("sin IVA", "excl. VAT", "excl. btw")}</span>`
        : m.kind === "out" ? `<span class="mv out">−</span><span><b>${esc(m.label || "")}</b> ${L("descontado del stock", "deducted from stock", "afgeboekt van de voorraad")}</span>`
        : `<span class="mv cnt">#</span><span><b>${esc(iName(i))}</b> ${L("recuento", "count", "telling")}: ${m.from === null || m.from === undefined ? "—" : numL(m.from)} → ${m.to === null || m.to === undefined ? "—" : numL(m.to)} ${unitName(i?.unit, 2)}</span>`;
      return `<div class="move">${what}<small>${fmtDate(m.d)}</small>${m.kind === "buy" ? `<button class="ra del" type="button" data-unbuy="${m.id}" aria-label="${L("Anular compra", "Cancel purchase", "Inkoop annuleren")}" title="${L("Anular compra", "Cancel purchase", "Inkoop annuleren")}">✕</button>` : ""}</div>`;
    }).join("")}</div>`;
  };
  drawMoves();
  $("#moves").addEventListener("click", (e) => {
    const b = e.target.closest("[data-unbuy]");
    if (!b) return;
    const p = data.purchases.find((x) => x.id === b.dataset.unbuy);
    if (!p) return;
    const i = data.ingredients.find((x) => x.id === p.ing);
    if (!confirm(L(`¿Anular la compra de ${iName(i)}? Se resta del stock; el precio del ingrediente no cambia.`, `Cancel the purchase of ${iName(i)}? It is taken off the stock; the ingredient price does not change.`, `De inkoop van ${iName(i)} annuleren? Het gaat van de voorraad af; de prijs verandert niet.`))) return;
    data.purchases = data.purchases.filter((x) => x !== p);
    if (i && hasStock(i)) i.stock = Math.max(0, Math.round((C.num(i.stock) - C.num(p.qty)) * 1000) / 1000);
    save(); render();
    toast(L("Compra anulada", "Purchase cancelled", "Inkoop geannuleerd"));
  });
}

function openPurchase(ingId = "") {
  const cfg = data.config;
  const p = { ing: ingId || "", qty: null, price: null, incVat: false, d: today() };
  const wrap = document.createElement("div");
  wrap.className = "sheet-wrap";
  wrap.innerHTML = `<form class="sheet" id="buyForm" autocomplete="off" novalidate><header><h2>${L("Registrar compra", "Record purchase", "Inkoop registreren")}</h2><button type="button" class="icon-btn" data-x aria-label="${L("Cerrar", "Close", "Sluiten")}">✕</button></header>
    ${field(L("Ingrediente", "Ingredient", "Ingrediënt"), `<select data-k="ing">${ingOptions(p.ing, false)}</select>`)}
    <div class="grid2">
      ${field(L("Cantidad", "Quantity", "Hoeveelheid"), inNum("qty", p.qty, `<span class="uu">—</span>`))}
      ${field(L("Total pagado", "Total paid", "Totaal betaald"), inNum("price", p.price, "€"))}
    </div>
    <label class="check"><input type="checkbox" data-k="incVat"> ${L(`El total incluye IVA (${numL(cfg.vatFood)} %)`, `The total includes VAT (${numL(cfg.vatFood)}%)`, `Het totaal is incl. btw (${numL(cfg.vatFood)}%)`)}</label>
    ${field(L("Fecha", "Date", "Datum"), `<input type="date" data-k="d" value="${p.d}" max="${today()}">`)}
    <div id="bprev" class="note info" hidden></div>
    <div class="actions sheet-acts"><button class="btn primary block" type="submit">${L("Guardar compra", "Save purchase", "Inkoop opslaan")}</button></div></form>`;
  document.body.appendChild(wrap);
  const f = $("#buyForm");
  const close = () => { wrap.remove(); removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-x]")) close(); });
  const prev = () => {
    const i = data.ingredients.find((x) => x.id === p.ing);
    $(".uu", f).textContent = i ? unitName(i.unit, 2) : "—";
    const box = $("#bprev");
    if (!i || !(C.num(p.qty) > 0) || !(C.num(p.price) > 0)) { box.hidden = true; return; }
    const tmp = clone(i), d2 = { config: cfg, ingredients: [tmp] };
    R.applyPurchase(d2, { ...p, vat: cfg.vatFood });
    const before = C.unitPrice(i), after = C.unitPrice(tmp), n = usedIn(i.id).length;
    box.hidden = false;
    box.innerHTML = `${L("Nuevo costo", "New cost", "Nieuwe kosten")}: <b>${eur3(after)} / ${unitName(i.unit)}</b> ${before > 0 ? `(${L("antes", "was", "was")} ${eur3(before)}${Math.abs(after / before - 1) >= 0.005 ? `, <b class="${after > before ? "t-bad" : "t-ok"}">${after > before ? "+" : ""}${pct(after / before - 1)}</b>` : ""})` : ""}<br>${n ? L(n === 1 ? "Se recalcula 1 plato." : `Se recalculan ${n} platos.`, `${n} ${n === 1 ? "dish is" : "dishes are"} recalculated.`, `${n} ${n === 1 ? "gerecht wordt" : "gerechten worden"} herberekend.`) : L("Ningún plato lo usa todavía.", "No dish uses it yet.", "Nog geen gerecht gebruikt het.")} ${L(`Stock: ${numL(C.num(i.stock))} → ${numL(C.num(tmp.stock))}`, `Stock: ${numL(C.num(i.stock))} → ${numL(C.num(tmp.stock))}`, `Voorraad: ${numL(C.num(i.stock))} → ${numL(C.num(tmp.stock))}`)} ${unitName(i.unit, 2)}`;
  };
  bind(f, p, prev, false);
  f.addEventListener("change", (e) => { if (e.target.matches("select[data-k=ing], input[type=date]")) { p[e.target.dataset.k] = e.target.value; prev(); } });
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const i = data.ingredients.find((x) => x.id === p.ing);
    if (!i) return toast(L("Elige el ingrediente.", "Choose the ingredient.", "Kies het ingrediënt."));
    if (!(C.num(p.qty) > 0)) { $("[data-k=qty]", f).focus(); return toast(L("Escribe la cantidad.", "Type the quantity.", "Typ de hoeveelheid.")); }
    if (!(C.num(p.price) > 0)) { $("[data-k=price]", f).focus(); return toast(L("Escribe el total pagado.", "Type the total paid.", "Typ het betaalde totaal.")); }
    const buy = { id: uid("p"), d: p.d || today(), ing: i.id, qty: C.num(p.qty), price: C.num(p.price), incVat: !!p.incVat, vat: cfg.vatFood };
    R.applyPurchase(data, buy);
    recordPrice(i, buy.d);
    data.purchases.push(buy);
    save(); close(); render();
    const n = usedIn(i.id).length;
    toast(n ? L(`Compra guardada. ${n} ${n === 1 ? "plato actualizado" : "platos actualizados"}.`, `Purchase saved. ${n} ${n === 1 ? "dish" : "dishes"} updated.`, `Inkoop opgeslagen. ${n} ${n === 1 ? "gerecht" : "gerechten"} bijgewerkt.`) : L("Compra guardada", "Purchase saved", "Inkoop opgeslagen"));
  });
  setTimeout(() => $(p.ing ? "[data-k=qty]" : "select", f)?.focus(), 50);
}

function openUsage() {
  const withRec = data.dishes.filter((d) => (d.lines || []).some((l) => l.ing)).sort(byName);
  if (!withRec.length) return toast(L("Primero crea un plato con receta.", "Create a dish with a recipe first.", "Maak eerst een gerecht met recept."));
  const p = { dish: withRec[0].id, por: 1 };
  const wrap = document.createElement("div");
  wrap.className = "sheet-wrap";
  wrap.innerHTML = `<form class="sheet" id="useForm" autocomplete="off" novalidate><header><h2>${L("Descontar platos hechos", "Deduct dishes made", "Gemaakte gerechten afboeken")}</h2><button type="button" class="icon-btn" data-x aria-label="${L("Cerrar", "Close", "Sluiten")}">✕</button></header>
    <p class="small muted" style="margin-top:0">${L("Resta del stock los ingredientes de las raciones que salieron de cocina (con su merma).", "Takes the ingredients of the portions that left the kitchen off the stock (waste included).", "Haalt de ingrediënten van de porties die de keuken uitgingen van de voorraad (inclusief verlies).")}</p>
    ${field(L("Plato", "Dish", "Gerecht"), `<select data-k="dish">${withRec.map((d) => `<option value="${d.id}">${esc(dName(d))}</option>`).join("")}</select>`)}
    ${field(L("Raciones", "Portions", "Porties"), inNum("por", p.por))}
    <div id="uprev" class="note info"></div>
    <div class="actions sheet-acts"><button class="btn primary block" type="submit">${L("Descontar del stock", "Deduct from stock", "Afboeken van voorraad")}</button></div></form>`;
  document.body.appendChild(wrap);
  const f = $("#useForm");
  const close = () => { wrap.remove(); removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-x]")) close(); });
  const usage = () => R.dishUsage(data, data.dishes.find((d) => d.id === p.dish), p.por);
  const prev = () => {
    const u = usage();
    $("#uprev").innerHTML = u.map(({ ing, qty }) => `<div class="u-row"><span>${esc(iName(ing))}</span><b>${qtyTxt(Math.round(qty * 1000) / 1000, ing.unit)}</b>${hasStock(ing) ? `<small>${L("queda", "left", "over")} ${numL(Math.max(0, Math.round((C.num(ing.stock) - qty) * 1000) / 1000))}</small>` : `<small class="muted">${L("sin stock", "no stock", "geen voorraad")}</small>`}</div>`).join("");
  };
  bind(f, p, prev, false);
  f.addEventListener("change", (e) => { if (e.target.matches("select")) { p.dish = e.target.value; prev(); } });
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!(C.num(p.por) > 0)) return toast(L("Escribe las raciones.", "Type the portions.", "Typ de porties."));
    const u = usage().filter(({ ing }) => hasStock(ing));
    if (!u.length) return toast(L("Ninguno de sus ingredientes tiene stock anotado.", "None of its ingredients has stock recorded.", "Geen van de ingrediënten heeft voorraad."));
    u.forEach(({ ing, qty }) => (ing.stock = Math.max(0, Math.round((C.num(ing.stock) - qty) * 1000) / 1000)));
    const d = data.dishes.find((x) => x.id === p.dish);
    addMove({ kind: "out", dish: d.id, por: C.num(p.por), label: `${numL(C.num(p.por))} × ${dName(d)}` });
    save(); close(); render();
    toast(L("Stock actualizado", "Stock updated", "Voorraad bijgewerkt"));
  });
  prev();
}

/* ───────────────────────── Escandallo: qué es y cómo se calcula ───────────────────────── */
let escDish = "";
const miniLogo = () => `<svg class="bon-logo" viewBox="0 0 ${LOGO_W} ${LOGO_H}" aria-hidden="true" focusable="false">${LOGO_PATHS.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
function vEscandallo() {
  const cfg = data.config;
  const withRec = data.dishes.filter((d) => (d.lines || []).some((l) => l.ing)).sort(byName);
  if (!withRec.some((d) => d.id === escDish)) escDish = (withRec.find((d) => C.num(d.sold) > 0) || withRec[0])?.id || "";
  const pc = (v) => numL(C.num(v)) + " %";

  const GLOSS = [
    [L("Escandallo o ficha técnica", "Costing sheet", "Kostprijskaart"), L("Lista de ingredientes de un plato con su cantidad, su costo y el precio de venta. Es la receta con números.", "The list of a dish's ingredients with their quantity, cost and selling price. It is the recipe with numbers.", "De lijst met ingrediënten van een gerecht met hoeveelheid, kosten en verkoopprijs. Het recept in cijfers.")],
    [L("Peso bruto y peso neto", "Gross and net weight", "Bruto- en nettogewicht"), L("Bruto: lo que llega del proveedor. Neto: lo que queda para cocinar después de limpiar, pelar, deshuesar o descongelar.", "Gross: what arrives from the supplier. Net: what is left to cook after cleaning, peeling, boning or thawing.", "Bruto: wat de leverancier levert. Netto: wat overblijft om te koken na schoonmaken, schillen, uitbenen of ontdooien.")],
    [L("Rendimiento", "Yield", "Rendement"), L("El porcentaje aprovechable. 10 kg de patata que dejan 8 kg pelados rinden un 80 %.", "The usable percentage. 10 kg of potatoes that leave 8 kg peeled yield 80%.", "Het bruikbare percentage. 10 kg aardappelen die 8 kg geschild opleveren, rendeert 80%.")],
    [L("Merma", "Waste", "Verlies"), L("Lo que se pierde: pieles, huesos, recortes, lo que se quema o caduca. Encarece cada gramo que sí se usa.", "What is lost: skins, bones, trimmings, what burns or expires. It makes every gram you do use more expensive.", "Wat verloren gaat: schillen, botten, snijresten, wat aanbrandt of over de datum gaat. Het maakt elke gebruikte gram duurder.")],
    ["Food cost", L("Costo de los ingredientes de una ración dividido entre su precio sin IVA. En un bar suele estar entre el 25 y el 35 %.", "The ingredient cost of a portion divided by its price excl. VAT. In a bar it is usually between 25 and 35%.", "De ingrediëntkosten van een portie gedeeld door de prijs excl. btw. In een bar meestal tussen 25 en 35%.")],
    [L("Margen de contribución", "Contribution margin", "Contributiemarge"), L("Precio sin IVA menos ingredientes. Es lo que deja cada ración para pagar sueldos, alquiler y beneficio.", "Price excl. VAT minus ingredients. It is what each portion leaves to pay wages, rent and profit.", "Prijs excl. btw min ingrediënten. Wat elke portie overlaat voor lonen, huur en winst.")],
    [L("IVA (BTW)", "VAT (BTW)", "Btw"), L(`En Países Bajos el IVA se llama BTW: ${pc(cfg.vatFood)} en comida. Se cobra al cliente y se paga a Hacienda: no es del bar.`, `In the Netherlands VAT is called BTW: ${pc(cfg.vatFood)} on food. It is charged to the guest and paid to the tax office: it is not the bar's money.`, `Btw op eten is ${pc(cfg.vatFood)}. Je rekent het de gast en betaalt het aan de Belastingdienst: het is niet van de bar.`)],
    [L("Mano de obra", "Labour", "Arbeid"), L("Lo que cuesta el tiempo de cocina de cada plato: los minutos de trabajo por el costo de cada minuto del equipo.", "What the kitchen time of each dish costs: the minutes of work times the cost of each team minute.", "Wat de keukentijd van elk gerecht kost: de minuten werk maal de kosten van elke teamminuut.")],
    [L("Precio recomendado", "Recommended price", "Adviesprijs"), L("El precio con IVA que cubre el costo y el margen, redondeado hacia arriba para la carta.", "The price incl. VAT that covers cost and margin, rounded up for the menu.", "De prijs incl. btw die kosten en marge dekt, naar boven afgerond voor de kaart.")],
  ];
  view.innerHTML = `
    <section class="esc-hero">
      <div>
        <h1>${L("Escandallo", "Costing", "Kostprijs")}</h1>
        <p class="esc-def">${L("La ficha que dice cuánto cuesta de verdad un plato y a qué precio hay que venderlo para ganar dinero.", "The sheet that tells you what a dish really costs and at what price you must sell it to make money.", "De kaart die laat zien wat een gerecht echt kost en voor welke prijs je het moet verkopen om geld te verdienen.")}</p>
        <p class="lead">${L("Se hace ingrediente por ingrediente: lo que se paga al proveedor, lo que se pierde al limpiar, lo que lleva la receta, el tiempo de cocina, el margen que necesita el bar y el IVA. Keuken lo recalcula cada vez que alguien cambia un precio o una cantidad. Elige un plato para ver su escandallo.", "It is built ingredient by ingredient: what you pay the supplier, what is lost when cleaning, what goes into the recipe, the kitchen time, the margin the bar needs and VAT. Keuken recalculates it every time someone changes a price or a quantity. Pick a dish to see its costing.", "Het wordt per ingrediënt opgebouwd: wat je de leverancier betaalt, wat verloren gaat bij het schoonmaken, wat in het recept gaat, de keukentijd, de marge die de bar nodig heeft en de btw. Keuken rekent het opnieuw uit zodra iemand een prijs of hoeveelheid wijzigt. Kies een gerecht om de kostprijs te zien.")}</p>
        ${withRec.length ? `<div class="esc-pick"><select id="escSel" aria-label="${L("Plato", "Dish", "Gerecht")}">${withRec.map((d) => `<option value="${d.id}" ${d.id === escDish ? "selected" : ""}>${esc(dName(d))}</option>`).join("")}</select><button class="btn dark" id="reprint" type="button">${L("Imprimir de nuevo", "Print again", "Opnieuw printen")}</button></div>` : ""}
      </div>
      <div class="printer"><div class="bon-clip"><div class="bon" id="bon" aria-live="polite"></div></div><div class="bon-actions" id="bonAct"></div></div>
    </section>

    <h2>${L("Cómo se calcula, paso a paso", "How it is calculated, step by step", "Zo wordt het berekend, stap voor stap")}</h2>
    <p class="lead">${L("Toca un paso o pasa el ratón por encima para ver su línea en el ticket. Los números son los del plato elegido.", "Tap a step or hover over it to see its line on the ticket. The numbers are those of the chosen dish.", "Tik op een stap of beweeg erover om de regel op de bon te zien. De cijfers zijn van het gekozen gerecht.")}</p>
    <ol class="steps" id="steps"></ol>

    <h2>${L("Palabras de cocina", "Kitchen words", "Keukenwoorden")}</h2>
    <dl class="gloss">${GLOSS.map(([w, d]) => `<div><dt>${w}</dt><dd>${d}</dd></div>`).join("")}</dl>

    <h2>${L("Cuándo tocar Keuken", "When to update Keuken", "Wanneer Keuken bijwerken")}</h2>
    <div class="routine">
      <a href="#/ingredientes"><span class="when">${L("Sube un precio", "A price goes up", "Een prijs stijgt")}</span><b>${L("Cambia el ingrediente", "Change the ingredient", "Wijzig het ingrediënt")}</b><span>${L("Todos los platos que lo usan se recalculan solos.", "Every dish that uses it recalculates by itself.", "Alle gerechten die het gebruiken rekenen vanzelf opnieuw.")}</span></a>
      <a href="#/platos"><span class="when">${L("Cambia una receta", "A recipe changes", "Een recept verandert")}</span><b>${L("Ajusta el plato", "Adjust the dish", "Pas het gerecht aan")}</b><span>${L("Cantidades, raciones o minutos: el precio recomendado se mueve.", "Quantities, portions or minutes: the recommended price moves.", "Hoeveelheden, porties of minuten: de adviesprijs beweegt mee.")}</span></a>
      <a href="#/platos"><span class="when">${L("Entra un plato nuevo", "A new dish arrives", "Een nieuw gerecht")}</span><b>${L("Crea su receta", "Create its recipe", "Maak het recept")}</b><span>${L("Con los ingredientes y sus gramos sale el precio de carta.", "With the ingredients and their grams you get the menu price.", "Met de ingrediënten en hun grammen krijg je de menuprijs.")}</span></a>
      <a href="#/ingredientes"><span class="when">${L("Llega un ingrediente nuevo", "A new ingredient arrives", "Een nieuw ingrediënt")}</span><b>${L("Regístralo con su merma", "Record it with its waste", "Registreer het met het verlies")}</b><span>${L("Precio, cantidad comprada y rendimiento: así el costo es real.", "Price, quantity bought and yield: that way the cost is real.", "Prijs, gekochte hoeveelheid en rendement: zo is de kostprijs echt.")}</span></a>
    </div>

    <h2 id="fotoH">${L("Foto del plato terminado", "Photo of the finished dish", "Foto van het eindgerecht")}</h2>
    <p class="lead">${L("Así tiene que salir el plato a sala. Cualquiera del equipo puede hacer la foto o elegirla de la galería desde el móvil, la tablet o el ordenador, y todos la ven al momento.", "This is how the dish must leave the kitchen. Anyone on the team can take the photo or pick it from the gallery on a phone, tablet or computer, and everyone sees it straight away.", "Zo moet het gerecht de keuken uit. Iedereen in het team kan de foto maken of uit de galerij kiezen op telefoon, tablet of computer, en iedereen ziet hem meteen.")}</p>
    <div class="dish-photo" id="photo"></div>`;

  const bon = $("#bon"), steps = $("#steps");
  const draw = (animate) => {
    const d = data.dishes.find((x) => x.id === escDish);
    if (!d) {
      bon.innerHTML = `<div class="bon-head">${miniLogo()}<b>${L("Sin recetas todavía", "No recipes yet", "Nog geen recepten")}</b><small>${L("Crea un plato con ingredientes y aquí verás su escandallo.", "Create a dish with ingredients and you will see its costing here.", "Maak een gerecht met ingrediënten en hier zie je de kostprijs.")}</small></div>`;
      steps.innerHTML = "";
      $("#bonAct").innerHTML = `<a class="btn primary" href="#/platos">${L("Crear un plato", "Create a dish", "Gerecht maken")}</a>`;
      drawPhoto(null);
      return;
    }
    const c = C.calcDish(d, data);
    const np = numL(c.portions);
    const por = L(`${np} ${c.portions === 1 ? "ración" : "raciones"}`, `${np} ${c.portions === 1 ? "portion" : "portions"}`, `${np} ${c.portions === 1 ? "portie" : "porties"}`);
    const r = (cls, step, label, val, extra = "") => `<div class="bon-r ${cls}" data-step="${step}"><span>${label}</span>${extra}<i class="lead-dots"></i><b>${val}</b></div>`;
    const rows = [
      `<div class="bon-head">${miniLogo()}<b>${esc(dName(d))}</b><small>${L(`Escandallo para ${por}, ${fmtDate(today())}`, `Costing for ${por}, ${fmtDate(today())}`, `Kostprijs voor ${por}, ${fmtDate(today())}`)}</small></div>`,
      ...c.lines.filter((l) => l.ingObj).map((l) => r("", "1 2 3", esc(iName(l.ingObj)), eur(l.cost), `<em>${qtyTxt(l.q, C.lineUnit(l, l.ingObj))}</em>`)),
      r("tot", "3", L("Ingredientes", "Ingredients", "Ingrediënten"), eur(c.sub)),
      r("sub", "4", L(`Varios y condimentos ${pc(cfg.misc)}`, `Sundries and seasoning ${pc(cfg.misc)}`, `Diversen en kruiden ${pc(cfg.misc)}`), eur(c.misc)),
      r("sub", "5", cfg.laborMethod === "pct" ? L(`Mano de obra ${pc(cfg.laborPct)}`, `Labour ${pc(cfg.laborPct)}`, `Arbeid ${pc(cfg.laborPct)}`) : L(`Mano de obra ${numL(d.minutes || 0)} min`, `Labour ${numL(d.minutes || 0)} min`, `Arbeid ${numL(d.minutes || 0)} min`), eur(c.labor)),
      r("tot", "6", L("Costo de la receta", "Recipe cost", "Kosten van het recept"), eur(c.total)),
      r("sub", "6", L(`Entre ${por}`, `Divided by ${por}`, `Gedeeld door ${por}`), `÷ ${np}`),
      r("tot", "6", L("Costo por ración", "Cost per portion", "Kosten per portie"), eur(c.costPP)),
      `<div class="bon-gap"></div>`,
      r("", "7", L(`Precio sin IVA, margen ${pct0(c.margin)}`, `Price excl. VAT, margin ${pct0(c.margin)}`, `Prijs excl. btw, marge ${pct0(c.margin)}`), eur(c.recNet)),
      r("sub", "8", L(`IVA ${pc(c.vatPct)}`, `VAT ${pc(c.vatPct)}`, `Btw ${pc(c.vatPct)}`), eur(c.recGross - c.recNet)),
      r("big", "8", L("Precio recomendado", "Recommended price", "Adviesprijs"), eur(c.recommended)),
      c.hasMenu ? r("sub", "9", L("Precio en carta", "Menu price", "Menuprijs"), eur(c.sale)) : "",
      r("sub", "9", L("Ganas por ración", "Profit per portion", "Winst per portie"), signEur(c.profit)),
      r("sub", "9", "Food cost", pct(c.foodCost)),
      `<div class="bon-foot">Bar Buuf · Amsterdam</div>`,
    ].filter(Boolean);
    bon.innerHTML = rows.map((h, k) => h.replace(/^<div class="/, `<div style="--k:${k}" class="`)).join("");
    $("#bonAct").innerHTML = `<a class="btn" href="#/plato/${d.id}">${L("Abrir la receta", "Open the recipe", "Recept openen")}</a>`;
    drawPhoto(d);

    // Pasos con los números del plato (ejemplo con su ingrediente más caro)
    const ex = [...c.lines].filter((l) => l.ingObj).sort((a, b) => b.cost - a.cost)[0];
    const i = ex?.ingObj;
    const u = i ? unitName(i.unit) : "";
    const S = [
      [L("Precio de compra sin IVA", "Purchase price excl. VAT", "Inkoopprijs excl. btw"), L("Lo que se paga al proveedor entre la cantidad comprada. El IVA de las compras se recupera, así que no cuenta como costo.", "What you pay the supplier divided by the quantity bought. VAT on purchases is reclaimed, so it does not count as cost.", "Wat je de leverancier betaalt gedeeld door de gekochte hoeveelheid. Btw op inkopen krijg je terug, dus die telt niet als kosten."), i ? `${esc(iName(i))}: ${eur(C.num(i.price))}${i.incVat ? " " + L("con IVA", "incl. VAT", "incl. btw") : ""} ÷ ${qtyTxt(i.qty, i.unit)} = ${eur3(C.unitPrice(i))}/${u}` : ""],
      [L("Rendimiento", "Yield", "Rendement"), L("Solo se cocina la parte aprovechable. Si se pierde el 15 % al limpiar, cada kilo útil sale más caro.", "Only the usable part is cooked. If 15% is lost when cleaning, every usable kilo costs more.", "Alleen het bruikbare deel wordt gekookt. Gaat 15% verloren bij het schoonmaken, dan wordt elke bruikbare kilo duurder."), i ? `${eur3(C.unitPrice(i))} ÷ ${pc(i.yld || 100)} = ${eur3(C.netCost(i))}/${u} ${L("neto", "net", "netto")}` : ""],
      [L("Cantidad de la receta", "Recipe quantity", "Hoeveelheid in het recept"), L("Gramos, mililitros o unidades limpias que lleva la receta completa, por su costo neto.", "Clean grams, millilitres or pieces in the whole recipe, times their net cost.", "Schone grammen, milliliters of stuks in het hele recept, maal de nettokosten."), ex ? `${qtyTxt(ex.q, C.lineUnit(ex, i))} → ${eur(ex.cost)}` : ""],
      [L("Varios y condimentos", "Sundries and seasoning", "Diversen en kruiden"), L("Un porcentaje para lo que no se pesa: aceite de fritura, sal, especias, papel.", "A percentage for what is not weighed: frying oil, salt, spices, paper.", "Een percentage voor wat niet wordt gewogen: frituurolie, zout, kruiden, papier."), `${eur(c.sub)} × ${pc(cfg.misc)} = ${eur(c.misc)}`],
      [L("Mano de obra", "Labour", "Arbeid"), cfg.laborMethod === "pct" ? L("Un porcentaje sobre los ingredientes, para cuando no se conocen sueldos ni tiempos.", "A percentage of the ingredients, for when wages and times are unknown.", "Een percentage van de ingrediënten, als lonen en tijden onbekend zijn.") : L("Los minutos que lleva preparar y emplatar, por lo que cuesta cada minuto de cocina.", "The minutes it takes to prepare and plate, times what each kitchen minute costs.", "De minuten voor bereiden en opmaken, maal wat elke keukenminuut kost."), cfg.laborMethod === "pct" ? `${eur(c.ingredients)} × ${pc(cfg.laborPct)} = ${eur(c.labor)}` : `${numL(d.minutes || 0)} min × ${eur3(c.perMin)}/min = ${eur(c.labor)}`],
      [L("Costo por ración", "Cost per portion", "Kosten per portie"), L("Ingredientes, varios y mano de obra, entre las raciones que salen de la receta.", "Ingredients, sundries and labour, divided by the portions the recipe makes.", "Ingrediënten, diversen en arbeid, gedeeld door het aantal porties van het recept."), `(${eur(c.ingredients)} + ${eur(c.labor)}) ÷ ${np} = ${eur(c.costPP)}`],
      [L("Margen", "Margin", "Marge"), L("El precio sin IVA tiene que cubrir el costo y dejar el margen que paga sala, alquiler, luz y beneficio.", "The price excl. VAT has to cover the cost and leave the margin that pays front of house, rent, energy and profit.", "De prijs excl. btw moet de kosten dekken en de marge overlaten voor bediening, huur, energie en winst."), `${eur(c.costPP)} ÷ (1 − ${pct0(c.margin)}) = ${eur(c.recNet)}`],
      [L("IVA y redondeo", "VAT and rounding", "Btw en afronding"), L(`Se suma el IVA (${pc(cfg.vatFood)}) y se redondea hacia arriba para la carta.`, `VAT (${pc(cfg.vatFood)}) is added and rounded up for the menu.`, `De btw (${pc(cfg.vatFood)}) wordt opgeteld en naar boven afgerond voor de kaart.`), `${eur(c.recNet)} + ${pc(c.vatPct)} = ${eur(c.recGross)} → ${eur(c.recommended)}`],
      [L("Lo que queda", "What is left", "Wat overblijft"), L("Con el precio de la carta se ve lo que gana el bar en cada ración y su food cost.", "With the menu price you see what the bar earns on each portion and its food cost.", "Met de menuprijs zie je wat de bar per portie verdient en de food cost."), `${eur(c.saleNet)} − ${eur(c.costPP)} = ${signEur(c.profit)}`],
    ];
    steps.innerHTML = S.map(([ti, p, code], k) => `<li class="step" tabindex="0" data-n="${k + 1}"><b>${ti}</b><p>${p}</p>${code ? `<code>${code}</code>` : ""}</li>`).join("");

    if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bon.classList.remove("printing"); void bon.offsetWidth;
      bon.style.setProperty("--feed", Math.min(2.4, 0.5 + rows.length * 0.07) + "s");
      bon.classList.add("printing");
    }
  };

  // Un paso resalta sus líneas del ticket
  const mark = (n) => $$(".bon-r", bon).forEach((el) => el.classList.toggle("hl", !!n && el.dataset.step.split(" ").includes(String(n))));
  const pick = (li) => { $$(".step", steps).forEach((x) => x.classList.toggle("on", x === li)); mark(li?.dataset.n); };
  steps.addEventListener("pointerover", (e) => pick(e.target.closest(".step")));
  steps.addEventListener("focusin", (e) => pick(e.target.closest(".step")));
  steps.addEventListener("click", (e) => pick(e.target.closest(".step")));
  steps.addEventListener("pointerleave", () => pick(null));

  $("#escSel")?.addEventListener("change", (e) => { escDish = e.target.value; draw(true); });
  $("#reprint")?.addEventListener("click", () => draw(true));
  draw(true);
}

/* ───────────────────────── Foto del plato terminado ─────────────────────────
   La imagen vive en /api/photo (tabla aparte); el plato solo guarda la marca d.photo = { v, at }.
   Al subirla se abre un editor: se encuadra (siempre 4:3, así todas quedan ordenadas), se ajusta la luz
   y se aplica un «acabado profesional» (contraste, color, viñeta suave y nitidez). Se guarda a 1600 × 1200
   para que se vea nítida en pantallas retina, más una miniatura ligera para las listas.
   Las fotos se guardan también en la caché del dispositivo: la segunda vez cargan al instante y sin red. */
const PH_W = 1600, PH_H = 1200, TH_W = 480, TH_H = 360;
const LS_PHQ = "barbuuf-photo-queue";
function phQ() { try { return JSON.parse(localStorage.getItem(LS_PHQ)) || {}; } catch { return {}; } }
const setPhQ = (q) => localStorage.setItem(LS_PHQ, J(q));
const photoMem = new Map(); // "id:v:t" → URL
const photoKey = (d, thumb) => `${d.id}:${d.photo.v}:${thumb ? "t" : "f"}`;
async function photoCache() { try { return await caches.open("barbuuf-photos"); } catch { return null; } }
async function loadPhoto(d, thumb = false) {
  const k = photoKey(d, thumb);
  if (photoMem.has(k)) return photoMem.get(k);
  const url = `/__photo/${k}`;
  const cache = await photoCache();
  let blob = cache && (await cache.match(url).then((r) => r?.blob()).catch(() => null));
  if (!blob) {
    if (d.photo.up === 0) throw Object.assign(new Error("pending"), { pending: true });   // aún no ha llegado a la nube
    const r = await api("GET", null, `/api/photo?id=${encodeURIComponent(d.id)}${thumb ? "&t=1" : ""}`);
    blob = await (await fetch(r.img)).blob();
    cache?.put(url, new Response(blob, { headers: { "Content-Type": blob.type } })).catch(() => {});
  }
  const obj = URL.createObjectURL(blob);
  photoMem.set(k, obj);
  return obj;
}
// Miniaturas de las listas: se cargan solas cuando aparecen en pantalla
const thumbIO = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { thumbIO.unobserve(e.target); fillThumb(e.target); } }), { rootMargin: "200px" }) : null;
function fillThumb(el) {
  const d = data.dishes.find((x) => x.id === el.dataset.ph);
  if (!d?.photo) return;
  loadPhoto(d, true).then((src) => { const im = new Image(); im.alt = ""; im.decoding = "async"; im.onload = () => { el.replaceChildren(im); el.classList.add("on"); }; im.src = src; }).catch(() => {});
}
function hydrateThumbs(root = view) { $$(".thumb[data-ph]:not(.on)", root).forEach((el) => (thumbIO ? thumbIO.observe(el) : fillThumb(el))); }
const thumbHTML = (d) => d.photo ? `<span class="thumb" data-ph="${d.id}" aria-hidden="true"></span>` : "";

/* ── Procesado de imagen ── */
const loadImg = (src) => new Promise((ok, ko) => { const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = ko; im.src = src; });
async function readImage(file) {
  if ("createImageBitmap" in window) { try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch {} }
  const url = URL.createObjectURL(file);
  try { return await loadImg(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
const imgW = (im) => im.naturalWidth || im.width, imgH = (im) => im.naturalHeight || im.height;
// Gira la imagen completa (en pasos de 90°) en un lienzo
function rotated(im, rot) {
  if (!rot) return im;
  const w = imgW(im), h = imgH(im), cv = document.createElement("canvas");
  [cv.width, cv.height] = rot % 180 ? [h, w] : [w, h];
  const cx = cv.getContext("2d");
  cx.translate(cv.width / 2, cv.height / 2); cx.rotate((rot * Math.PI) / 180); cx.drawImage(im, -w / 2, -h / 2);
  return cv;
}
// Reducción en pasos de ½: evita el «dentado» y la pérdida de detalle al encoger fotos grandes
function drawHQ(src, sx, sy, sw, sh, W, H) {
  let cur = src, cx0 = sx, cy0 = sy, cw = sw, ch = sh;
  while (cw > W * 2.2 && ch > H * 2.2) {
    const cv = document.createElement("canvas");
    cv.width = Math.round(cw / 2); cv.height = Math.round(ch / 2);
    const c = cv.getContext("2d"); c.imageSmoothingQuality = "high";
    c.drawImage(cur, cx0, cy0, cw, ch, 0, 0, cv.width, cv.height);
    cur = cv; cx0 = 0; cy0 = 0; cw = cv.width; ch = cv.height;
  }
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  const c = out.getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
  c.drawImage(cur, cx0, cy0, cw, ch, 0, 0, W, H);
  return out;
}
// Acabado: luz, contraste, color, calidez, viñeta suave y nitidez (máscara de enfoque)
function finish(cv, { light = 0, pro = true }) {
  const W = cv.width, H = cv.height, cx = cv.getContext("2d", { willReadFrequently: true });
  const img = cx.getImageData(0, 0, W, H), p = img.data;
  const br = 1 + light / 100;
  const con = pro ? 1.1 : 1, sat = pro ? 1.14 : 1, warm = pro ? 6 : 0, vig = pro ? 0.22 : 0;
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = ((i / 255 * br - 0.5) * con + 0.5) * 255;
  const mx = W / 2, my = H / 2, md = Math.hypot(mx, my);
  for (let y = 0, o = 0; y < H; y++) {
    const dy = (y - my) / md;
    for (let x = 0; x < W; x++, o += 4) {
      let r = lut[p[o]], g = lut[p[o + 1]], b = lut[p[o + 2]];
      if (sat !== 1) { const l = 0.299 * r + 0.587 * g + 0.114 * b; r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
      r += warm; b -= warm;
      if (vig) { const dx = (x - mx) / md, f = 1 - vig * Math.pow(Math.min(1, (dx * dx + dy * dy) * 1.6), 1.4); r *= f; g *= f; b *= f; }
      p[o] = r; p[o + 1] = g; p[o + 2] = b;
    }
  }
  if (pro) { // nitidez: original + 0.4 × (original − desenfocado 3×3)
    const src = new Uint8ClampedArray(p), a = 0.4;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) {
        const s = src[o + k], blur = (src[o - 4 + k] + src[o + 4 + k] + src[o - W * 4 + k] + src[o + W * 4 + k] + 4 * s) / 8;
        p[o + k] = s + a * (s - blur) * 2;
      }
    }
  }
  cx.putImageData(img, 0, 0);
  return cv;
}
const encode = (cv, q) => { const w = cv.toDataURL("image/webp", q); return w.startsWith("data:image/webp") ? w : cv.toDataURL("image/jpeg", q); };

/* ── Editor: encuadrar, girar, zoom, luz y acabado ── */
function openPhotoEditor(source, d, { pro = true } = {}) {
  return new Promise((done) => {
    let rot = 0, img = rotated(source, 0);
    const st = { z: 1, x: 0, y: 0, light: 0, pro };
    const wrap = document.createElement("div");
    wrap.className = "sheet-wrap ph-editor";
    wrap.innerHTML = `<div class="sheet ph-sheet" role="dialog" aria-modal="true" aria-label="${L("Ajustar foto", "Adjust photo", "Foto aanpassen")}">
      <header><h2>${L("Ajustar la foto", "Adjust the photo", "Foto aanpassen")}</h2><button type="button" class="icon-btn" data-x aria-label="${L("Cerrar", "Close", "Sluiten")}">✕</button></header>
      <p class="small muted" style="margin:0 0 10px">${L("Arrastra para encuadrar y usa el zoom (o pellizca). Lo que ves en el marco es lo que se guarda.", "Drag to frame it and use zoom (or pinch). What you see in the frame is what is saved.", "Sleep om te kaderen en gebruik zoom (of knijp). Wat je in het kader ziet, wordt opgeslagen.")}</p>
      <div class="ph-stage"><canvas></canvas><i class="ph-grid" aria-hidden="true"></i><i class="ph-vig" aria-hidden="true"></i></div>
      <div class="ph-ctrl">
        <label><span>${L("Zoom", "Zoom", "Zoom")}</span><input type="range" min="1" max="4" step="0.01" value="1" data-c="z"></label>
        <label><span>${L("Luz", "Light", "Licht")}</span><input type="range" min="-30" max="30" step="1" value="0" data-c="light"></label>
        <div class="ph-row">
          <label class="check"><input type="checkbox" data-c="pro" ${pro ? "checked" : ""}> ${L("Acabado profesional", "Professional finish", "Professionele afwerking")}</label>
          <button type="button" class="btn small" data-rot>⟳ ${L("Girar", "Rotate", "Draaien")}</button>
          <button type="button" class="btn small" data-reset>${L("Centrar", "Center", "Centreren")}</button>
        </div>
      </div>
      <div class="actions sheet-acts"><button type="button" class="btn" data-x>${L("Cancelar", "Cancel", "Annuleren")}</button><button type="button" class="btn primary" data-ok>${L("Guardar foto", "Save photo", "Foto opslaan")}</button></div>
    </div>`;
    document.body.appendChild(wrap);
    const stage = $(".ph-stage", wrap), cv = $("canvas", stage), ctx = cv.getContext("2d");
    // Área de la imagen que entra en el marco 4:3 (en píxeles de la imagen)
    const crop = () => {
      const iw = imgW(img), ih = imgH(img), r = PH_W / PH_H;
      const bw = iw / ih > r ? ih * r : iw, bh = bw / r;
      const w = bw / st.z, h = bh / st.z;
      const maxX = (iw - w) / 2, maxY = (ih - h) / 2;
      st.x = Math.max(-maxX, Math.min(maxX, st.x)); st.y = Math.max(-maxY, Math.min(maxY, st.y));
      return { sx: iw / 2 - w / 2 + st.x, sy: ih / 2 - h / 2 + st.y, w, h };
    };
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(stage.clientWidth * dpr), H = Math.round(W * PH_H / PH_W);
      if (cv.width !== W) { cv.width = W; cv.height = H; }
      const c = crop();
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, c.sx, c.sy, c.w, c.h, 0, 0, W, H);
      cv.style.filter = `brightness(${1 + st.light / 100}) ${st.pro ? "contrast(1.1) saturate(1.14) sepia(.06)" : ""}`;
      stage.classList.toggle("pro", st.pro);
    };
    requestAnimationFrame(draw);
    // Arrastrar y pellizcar
    const pts = new Map(); let pinch = null;
    const scale = () => crop().w / stage.clientWidth; // píxeles de imagen por píxel de pantalla
    stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: st.z }; } });
    stage.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; st.z = Math.max(1, Math.min(4, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); $("[data-c=z]", wrap).value = st.z; }
      else if (pts.size === 1) { const k = scale(); st.x -= (e.clientX - prev[0]) * k; st.y -= (e.clientY - prev[1]) * k; }
      draw();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
    stage.addEventListener("wheel", (e) => { e.preventDefault(); st.z = Math.max(1, Math.min(4, st.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); $("[data-c=z]", wrap).value = st.z; draw(); }, { passive: false });
    wrap.addEventListener("input", (e) => { const k = e.target.dataset.c; if (!k) return; st[k] = e.target.type === "checkbox" ? e.target.checked : +e.target.value; draw(); });
    const close = (v) => { wrap.remove(); removeEventListener("keydown", onKey); removeEventListener("resize", draw); done(v); };
    const onKey = (e) => { if (e.key === "Escape") close(null); };
    addEventListener("keydown", onKey); addEventListener("resize", draw);
    wrap.addEventListener("click", async (e) => {
      if (e.target === wrap || e.target.closest("[data-x]")) return close(null);
      if (e.target.closest("[data-rot]")) { rot = (rot + 90) % 360; img = rotated(source, rot); st.x = st.y = 0; draw(); }
      if (e.target.closest("[data-reset]")) { st.x = st.y = 0; st.z = 1; $("[data-c=z]", wrap).value = 1; draw(); }
      const ok = e.target.closest("[data-ok]");
      if (ok) {
        ok.disabled = true; ok.textContent = L("Preparando…", "Preparing…", "Voorbereiden…");
        await new Promise((r) => setTimeout(r, 30));
        const c = crop();
        const big = finish(drawHQ(img, c.sx, c.sy, c.w, c.h, PH_W, PH_H), st);
        const small = drawHQ(big, 0, 0, PH_W, PH_H, TH_W, TH_H);
        close({ img: encode(big, 0.9), thumb: encode(small, 0.82) });
      }
    });
  });
}

// Cola de fotos por subir: { idPlato: versión | "del" }. La foto queda en el dispositivo y el plato
// lleva photo.up = 0 hasta que llega a la nube; así los demás saben que está en camino.
async function putPhoto(d, ph) {
  const cache = await photoCache();
  if (!cache) await api("PUT", { id: d.id, img: ph.img, thumb: ph.thumb }, "/api/photo"); // sin caché: subida directa
  const v = uid("p");
  d.photo = cache ? { v, at: today(), up: 0 } : { v, at: today() };
  const [full, th] = await Promise.all([fetch(ph.img).then((r) => r.blob()), fetch(ph.thumb).then((r) => r.blob())]);
  photoMem.set(photoKey(d, false), URL.createObjectURL(full));
  photoMem.set(photoKey(d, true), URL.createObjectURL(th));
  if (cache) {
    await Promise.all([cache.put(`/__photo/${photoKey(d, false)}`, new Response(full)), cache.put(`/__photo/${photoKey(d, true)}`, new Response(th)),
      cache.put(`/__pending/${d.id}`, new Response(J({ v, img: ph.img, thumb: ph.thumb })))]).catch(() => {});
    const q = phQ(); q[d.id] = v; setPhQ(q);
  }
  save();
  return cache ? flushPhotos() : true;
}
async function delPhoto(d) {
  const pending = d.photo?.up === 0;
  delete d.photo; save();
  const q = phQ();
  if (pending) { delete q[d.id]; setPhQ(q); (await photoCache())?.delete(`/__pending/${d.id}`); return; }
  q[d.id] = "del"; setPhQ(q);
  flushPhotos();
}
let flushingPh = null;
function flushPhotos() { return (flushingPh ||= doFlushPhotos().finally(() => { flushingPh = null; })); }
async function doFlushPhotos() {
  const q = phQ(), ids = Object.keys(q);
  if (!ids.length) return true;
  const cache = await photoCache();
  for (const id of ids) {
    const v = q[id], d = data.dishes.find((x) => x.id === id);
    const done = () => { const q2 = phQ(); if (q2[id] === v) { delete q2[id]; setPhQ(q2); } if (v !== "del") cache?.delete(`/__pending/${id}`); };
    try {
      if (v === "del") { if (!d?.photo) await api("DELETE", null, "/api/photo?id=" + encodeURIComponent(id)); done(); continue; }
      if (!d || d.photo?.v !== v) { done(); continue; }                                   // plato borrado o foto cambiada
      const p = await cache?.match(`/__pending/${id}`).then((r) => r?.json()).catch(() => null);
      if (!p) { delete d.photo; save(); done(); continue; }                                 // se perdió la copia local
      await api("PUT", { id, img: p.img, thumb: p.thumb }, "/api/photo");
      if (d.photo?.v === v) { delete d.photo.up; save(); }
      done();
    } catch (e) { return false; }                                                          // sin red: se reintenta luego
  }
  return true;
}
function drawPhoto(d) {
  const box = $("#photo");
  if (!box) return;
  if (!d) { box.innerHTML = ""; box.hidden = true; return; }
  box.hidden = false;
  const name = esc(dName(d));
  const pickBtn = (txt) => `<label class="btn" tabindex="0" role="button">${txt}<input type="file" accept="image/*" hidden></label>`;
  if (d.photo) {
    box.innerHTML = `<figure class="ph-fig"><div class="ph-frame loading"><img alt="${L(`Foto de ${name}`, `Photo of ${name}`, `Foto van ${name}`)}" decoding="async"></div>
      <figcaption><span><b>${name}</b><small>${L("Foto del", "Photo from", "Foto van")} ${fmtDate(d.photo.at)}</small></span>
      <span class="ph-acts"><button class="btn" type="button" id="phEdit">${L("Ajustar", "Adjust", "Aanpassen")}</button>${pickBtn(L("Cambiar foto", "Change photo", "Foto wijzigen"))}<button class="btn danger" type="button" id="phDel">${L("Quitar", "Remove", "Verwijderen")}</button></span></figcaption></figure>`;
    const frame = $(".ph-frame", box), im = $("img", box), k = photoKey(d, false);
    // Primero la miniatura (rápida), después la foto grande
    loadPhoto(d, true).then((src) => { if (im.isConnected && !im.src && d.photo && photoKey(d, false) === k) { im.src = src; frame.classList.remove("loading"); frame.classList.add("soft"); } }).catch(() => {});
    loadPhoto(d).then((src) => { if (!d.photo || photoKey(d, false) !== k || !im.isConnected) return; const hi = new Image(); hi.onload = () => { im.src = src; frame.classList.remove("loading", "soft"); }; hi.src = src; })
      .catch((e) => { if (im.src) return; frame.classList.remove("loading"); frame.classList.add("fail"); frame.dataset.msg = e?.pending ? L("La foto se está subiendo desde el dispositivo que la hizo. Aparecerá sola en cuanto tenga conexión.", "The photo is uploading from the device that took it. It will appear by itself as soon as that device is online.", "De foto wordt geüpload vanaf het apparaat dat hem maakte. Hij verschijnt vanzelf zodra dat apparaat online is.") : navigator.onLine ? L("No se pudo cargar la foto", "The photo could not be loaded", "De foto kon niet worden geladen") : L("Sin conexión: la foto se verá al volver la red", "Offline: the photo will show when you are back online", "Offline: de foto verschijnt zodra je weer online bent"); });
    $("#phEdit").addEventListener("click", async () => {
      try { const src = await loadPhoto(d); edit(await loadImg(src), false); } catch { toast(L("No se pudo abrir la foto", "The photo could not be opened", "De foto kon niet worden geopend")); }
    });
    $("#phDel").addEventListener("click", async () => {
      if (!confirm(L(`¿Quitar la foto de ${dName(d)}?`, `Remove the photo of ${dName(d)}?`, `De foto van ${dName(d)} verwijderen?`))) return;
      const keep = await Promise.all([loadPhoto(d).catch(() => null), loadPhoto(d, true).catch(() => null)]);
      await delPhoto(d); drawPhoto(d);
      const toData = (u) => fetch(u).then((r) => r.blob()).then((b) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }));
      toast(L("Foto quitada", "Photo removed", "Foto verwijderd"), keep[0] && { label: L("Deshacer", "Undo", "Ongedaan maken"), fn: async () => {
        try { const img = await toData(keep[0]); await putPhoto(d, { img, thumb: keep[1] ? await toData(keep[1]) : img }); drawPhoto(d); }
        catch { toast(L("No se pudo recuperar la foto", "The photo could not be restored", "De foto kon niet worden hersteld")); }
      } });
    });
  } else {
    box.innerHTML = `<label class="ph-drop" tabindex="0" role="button">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.4A1 1 0 0 1 9.4 5h5.2a1 1 0 0 1 .8.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.6"/></svg>
      <b>${L(`Añadir la foto de ${name}`, `Add the photo of ${name}`, `Foto van ${name} toevoegen`)}</b>
      <span>${L("Toca para hacer una foto o elegirla de la galería. Después podrás encuadrarla y darle un acabado profesional.", "Tap to take a photo or pick one from the gallery. Then you can frame it and give it a professional finish.", "Tik om een foto te maken of uit de galerij te kiezen. Daarna kun je hem kaderen en professioneel afwerken.")}</span>
      <input type="file" accept="image/*" hidden></label>`;
  }
  async function edit(source, pro) {
    const ph = await openPhotoEditor(source, d, { pro });
    if (!ph) return;
    box.classList.add("busy");
    try {
      const up = await putPhoto(d, ph);
      drawPhoto(d);
      toast(up ? L("Foto guardada. Ya la ve todo el equipo.", "Photo saved. The whole team can see it now.", "Foto opgeslagen. Het hele team ziet hem nu.")
        : L("Foto guardada en este dispositivo. Se subirá sola en cuanto haya conexión.", "Photo saved on this device. It will upload by itself as soon as you are online.", "Foto op dit apparaat opgeslagen. Hij wordt vanzelf geüpload zodra je online bent."));
    } catch {
      toast(L("No se pudo guardar la foto.", "The photo could not be saved.", "De foto kon niet worden opgeslagen."));
    } finally { box.classList.remove("busy"); }
  }
  const pick = async (file) => {
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name)) return toast(L("Elige una imagen", "Choose an image", "Kies een afbeelding"));
    let src;
    try { src = await readImage(file); } catch { return toast(L("Este formato de imagen no se puede abrir aquí. Prueba con JPG o PNG.", "This image format cannot be opened here. Try JPG or PNG.", "Dit afbeeldingsformaat kan hier niet worden geopend. Probeer JPG of PNG.")); }
    if (Math.min(imgW(src), imgH(src)) < 500) toast(L("La foto es pequeña: puede verse menos nítida. Si puedes, usa una de más resolución.", "The photo is small: it may look less sharp. Use a higher-resolution one if you can.", "De foto is klein: hij kan minder scherp lijken. Gebruik zo mogelijk een grotere."));
    edit(src, true);
  };
  $$("input[type=file]", box).forEach((inp) => inp.addEventListener("change", () => { pick(inp.files[0]); inp.value = ""; }));
  $$("label[role=button]", box).forEach((lb) => lb.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("input", lb).click(); } }));
  box.ondragover = (e) => { e.preventDefault(); box.classList.add("over"); };
  box.ondragleave = () => box.classList.remove("over");
  box.ondrop = (e) => { e.preventDefault(); box.classList.remove("over"); pick(e.dataTransfer.files[0]); };
}

/* ───────────────────────── Platos ───────────────────────── */
let platoQuery = "";
function newDish(name = "") {
  const d = { id: uid("d"), name: name.trim(), cat: "", portions: 1, minutes: 0, margin: null, vat: data.config.vatFood, menuPrice: null, sold: null, lines: [] };
  data.dishes.push(d);
  if (d.name) want(d.name, "auto");
  save();
  return d;
}
function vPlatos() {
  view.innerHTML = `
    ${demoBanner()}
    <h1>${L("Platos y recetas", "Dishes & recipes", "Gerechten en recepten")}</h1>
    <p class="lead">${L("Crea un plato escribiendo su nombre. Después toca cualquier plato para editar su receta, su costo y su precio.", "Create a dish by typing its name. Then tap any dish to edit its recipe, cost and price.", "Maak een gerecht aan door de naam te typen. Tik daarna op een gerecht om recept, kosten en prijs aan te passen.")}</p>
    <form class="card newbox" id="newDish" autocomplete="off">
      <label class="f" style="margin:0"><span>${L("Nuevo plato", "New dish", "Nieuw gerecht")}</span>
      <div class="newrow"><input id="nd" placeholder="${L("Nombre del plato", "Dish name", "Naam van het gerecht")}" enterkeyhint="done"><button class="btn primary" type="submit">＋ ${L("Crear", "Create", "Aanmaken")}</button></div></label>
    </form>
    ${data.dishes.length > 6 ? `<div class="toolbar"><input type="search" id="q" placeholder="${L("Buscar plato…", "Search dish…", "Gerecht zoeken…")}" value="${esc(platoQuery)}"></div>` : ""}
    <div id="res"></div>`;
  const draw = () => {
    const q = platoQuery.toLowerCase();
    const list = data.dishes.filter((d) => !q || [d.name, d.cat, dName(d), U(d.cat)].join(" ").toLowerCase().includes(q)).sort(byName);
    $("#res").innerHTML = list.length
      ? groupBy(list, "cat", NOCAT()).map(([cat, ds]) => `<div class="cat-h">${esc(cat)}</div><div class="list">${ds.map((d) => {
          const c = C.calcDish(d, data);
          return `<a class="item${d.photo ? " has-ph" : ""}" href="#/plato/${d.id}"><span class="dot ${c.status}" aria-hidden="true"></span>${thumbHTML(d)}
            <div class="grow"><div class="t">${esc(dName(d))}</div>
            <div class="s">${c.status === "empty" ? L("Falta añadir ingredientes", "Add ingredients", "Voeg ingrediënten toe") : `${L("Costo/ración", "Cost/portion", "Kosten/portie")} ${eur(c.costPP)} · ${L("Venta", "Price", "Prijs")} ${eur(c.sale)}`}</div></div>
            <div class="v">${c.status === "empty" ? `<span class="pill empty">${STATUS_TXT().empty}</span>` : `<b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span>`}</div>
            <span class="edit-go" aria-hidden="true">${L("Editar", "Edit", "Bewerken")} ›</span></a>`;
        }).join("")}</div>`).join("")
      : `<div class="empty-state"><b>${q ? L("No se encontró ningún plato", "No dish found", "Geen gerecht gevonden") : L("Todavía no hay platos", "No dishes yet", "Nog geen gerechten")}</b>${q ? "" : L("Escribe el nombre arriba y pulsa «Crear».", "Type the name above and press “Create”.", "Typ de naam hierboven en druk op “Aanmaken”.")}</div>`;
    hydrateThumbs();
  };
  $("#q")?.addEventListener("input", (e) => { platoQuery = e.target.value; draw(); });
  $("#newDish").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#nd").value.trim();
    if (!name) { $("#nd").focus(); return toast(L("Escribe el nombre del plato.", "Type the dish name.", "Typ de naam van het gerecht.")); }
    const d = newDish(name);
    go("#/plato/" + d.id);
    toast(L(`Plato creado: ahora añade sus ingredientes`, `Dish created: now add its ingredients`, `Gerecht aangemaakt: voeg nu de ingrediënten toe`));
  });
  wireDemo();
  draw();
}

// Opciones del selector de ingredientes (agrupados por categoría)
function ingOptions(sel, withNew = true) {
  const groups = groupBy([...data.ingredients].sort(byName), "cat", NOCAT());
  return `<option value="" ${sel ? "" : "selected"} disabled>${L("Elige ingrediente…", "Choose ingredient…", "Kies ingrediënt…")}</option>` +
    groups.map(([cat, is]) => `<optgroup label="${esc(cat)}">${is.map((i) => `<option value="${i.id}" ${i.id === sel ? "selected" : ""}>${esc(iName(i))}</option>`).join("")}</optgroup>`).join("") +
    (withNew ? `<option value="__new">＋ ${L("Crear ingrediente nuevo…", "Create new ingredient…", "Nieuw ingrediënt aanmaken…")}</option>` : "");
}
const unitOptions = (ing, cur) => C.unitsFor(ing || "kg").map((u) => `<option value="${u}" ${u === cur ? "selected" : ""}>${unitName(u)}</option>`).join("");

function vPlato(id) {
  const d = data.dishes.find((x) => x.id === id);
  if (!d) return go("#/platos");
  const cfg = data.config;
  d.lines ||= [];
  d.vat = cfg.vatFood;
  view.innerHTML = `
    <a class="back" href="#/platos">‹ ${L("Platos", "Dishes", "Gerechten")}</a>
    <div class="card" id="head">
      ${field(L("Nombre del plato", "Dish name", "Naam van het gerecht"), inTxt("name", d.name, "", "", true), `<span id="hName">${trHint(d.name)}</span>`)}
      ${field(L("Categoría", "Category", "Categorie"), inTxt("cat", d.cat, "", "dcats", true), L("Opcional. Sirve para agrupar los platos.", "Optional. Used to group dishes.", "Optioneel. Om gerechten te groeperen."))}${datalist("dcats", cats(data.dishes))}
      <div class="grid2">
        ${field(L("Raciones que salen", "Portions it makes", "Aantal porties"), inNum("portions", d.portions, L("rac.", "port.", "port.")), L("1 si es un plato individual.", "1 for a single dish.", "1 voor een enkel gerecht."))}
        ${field(L("Minutos de trabajo", "Minutes of work", "Minuten werk"), inNum("minutes", d.minutes, "min"), L("Preparar, cocinar y emplatar.", "Prep, cook and plate.", "Voorbereiden, koken en opmaken."))}
      </div>
      <div class="note info vat-note">${L(`IVA (BTW) de los platos: <b>${numL(cfg.vatFood)} %</b>. Se cambia en Ajustes.`, `VAT (BTW) on dishes: <b>${numL(cfg.vatFood)}%</b>. Change it in Settings.`, `Btw op gerechten: <b>${numL(cfg.vatFood)}%</b>. Te wijzigen bij Instellingen.`)}</div>
      <div class="f"><span class="lbl">${L("Alérgenos (según sus ingredientes)", "Allergens (from its ingredients)", "Allergenen (uit de ingrediënten)")}</span><div class="algs" id="allg"></div></div>
    </div>

    <h2>${L("Receta: ingredientes y cantidades", "Recipe: ingredients and quantities", "Recept: ingrediënten en hoeveelheden")}</h2>
    <div class="card">
      <p class="small muted" style="margin:0 0 4px">${L("Cantidad <b>limpia</b> que lleva la receta completa. Elige la unidad en cada línea (g, kg, ml, L o unidades). Las mermas ya se cuentan en el ingrediente.", "<b>Net</b> quantity for the whole recipe. Pick the unit on each line (g, kg, ml, L or pieces). Waste is already counted in the ingredient.", "<b>Netto</b> hoeveelheid voor het hele recept. Kies per regel de eenheid (g, kg, ml, L of stuks). Verspilling zit al in het ingrediënt.")}</p>
      <div id="lines"></div>
      <div class="line-actions"><button class="btn block" id="addLine">＋ ${L("Añadir ingrediente", "Add ingredient", "Ingrediënt toevoegen")}</button><button class="btn block dark" id="newIngBtn">＋ ${L("Crear ingrediente nuevo", "Create new ingredient", "Nieuw ingrediënt aanmaken")}</button></div>
    </div>

    <h2>${L("Costo de producción", "Production cost", "Productiekosten")}</h2>
    <div class="card" id="cost"></div>

    <h2>${L("Precio de venta", "Selling price", "Verkoopprijs")}</h2>
    <div class="card" id="price">
      ${field(L("Margen de beneficio para este plato", "Profit margin for this dish", "Winstmarge voor dit gerecht"), inNum("margin", d.margin, "%", `${numTxt(cfg.margin)} (${L("general", "general", "algemeen")})`, "opt"), L(`Déjalo vacío para usar el margen general (${numL(cfg.margin)} %). Es el % del precio sin IVA que te queda después de pagar ingredientes y cocina.`, `Leave it empty to use the general margin (${numL(cfg.margin)}%). It is the % of the price excl. VAT left after paying ingredients and kitchen.`, `Laat leeg voor de algemene marge (${numL(cfg.margin)}%). Het % van de prijs excl. btw dat overblijft na ingrediënten en keuken.`))}
      <div id="rec"></div>
      <div class="row" style="align-items:flex-end;margin-top:12px">
        <div class="grow">${field(L("Precio en carta (IVA incluido)", "Menu price (incl. VAT)", "Menuprijs (incl. btw)"), inNum("menuPrice", d.menuPrice, "€", L("Vacío = recomendado", "Empty = recommended", "Leeg = advies"), "opt"))}</div>
        <button class="btn dark" id="useRec" style="margin-bottom:12px">${L("Usar recomendado", "Use recommended", "Advies gebruiken")}</button>
      </div>
    </div>

    <h2>${L("Rentabilidad", "Profitability", "Rendement")}</h2>
    <div class="card" id="profit"></div>
    ${V.card({ id: "chSplit", title: L("Reparto del precio de una ración", "Split of one portion's price", "Verdeling van de prijs van één portie"), sub: L("Qué parte del precio con IVA se va a cada cosa.", "Which part of the price incl. VAT goes where.", "Welk deel van de prijs incl. btw waar naartoe gaat.") })}

    <div class="card" id="soldBox">
      ${field(L("Raciones vendidas al mes (opcional)", "Portions sold per month (optional)", "Verkochte porties per maand (optioneel)"), inNum("sold", d.sold, L("rac.", "port.", "port."), "", "opt"), L("Para calcular cuánto dinero entra y se gasta al mes con este plato.", "To calculate how much money this dish brings in and costs per month.", "Om te berekenen hoeveel dit gerecht per maand oplevert en kost."))}
      <div id="monthly"></div>
    </div>

    <div class="actions"><button class="btn" id="print">${L("Imprimir ficha técnica", "Print recipe sheet", "Receptkaart afdrukken")}</button><button class="btn" id="dup">${L("Duplicar plato", "Duplicate dish", "Gerecht dupliceren")}</button><button class="btn danger" id="del">${L("Eliminar plato", "Delete dish", "Gerecht verwijderen")}</button></div>`;

  const drawLines = () => {
    const map = ingMap();
    $("#lines").innerHTML = d.lines.length
      ? d.lines.map((l, i) => {
          const ing = map[l.ing];
          const lu = ing ? C.lineUnit(l, ing) : "";
          return `<div class="line" data-i="${i}">
            <select data-line="ing" aria-label="${L("Ingrediente", "Ingredient", "Ingrediënt")}">${ingOptions(l.ing)}</select>
            <input data-line="q" inputmode="decimal" autocomplete="off" value="${esc(numTxt(l.q))}" placeholder="0" aria-label="${L("Cantidad", "Quantity", "Hoeveelheid")}">
            <select data-line="u" class="unit-sel" aria-label="${L("Unidad", "Unit", "Eenheid")}" ${ing ? "" : "disabled"}>${ing ? unitOptions(ing, lu) : "<option>—</option>"}</select>
            <button class="icon-btn" data-line="del" title="${L("Quitar", "Remove", "Verwijderen")}" aria-label="${L("Quitar", "Remove", "Verwijderen")}">✕</button>
            <div class="meta"><span></span><b></b></div><div class="bar"><i></i></div></div>`;
        }).join("")
      : `<div class="empty-state" style="padding:14px">${data.ingredients.length ? L("Pulsa «Añadir ingrediente» para empezar la receta.", "Press “Add ingredient” to start the recipe.", "Druk op “Ingrediënt toevoegen” om het recept te beginnen.") : L("Aún no tienes ingredientes: pulsa «Crear ingrediente nuevo».", "You have no ingredients yet: press “Create new ingredient”.", "Je hebt nog geen ingrediënten: druk op “Nieuw ingrediënt aanmaken”.")}</div>`;
  };

  const drawCalc = () => {
    const c = C.calcDish(d, data);
    $$("#lines .line").forEach((el, i) => {
      const l = c.lines[i];
      if (!l) return;
      const ing = l.ingObj;
      el.querySelector(".meta span").textContent = ing ? `${eur3(C.netCost(ing))}/${unitName(ing.unit)} ${L("neto", "net", "netto")} · ${pct(l.pct)} ${L("del costo", "of cost", "van de kosten")}` : L("Elige un ingrediente", "Choose an ingredient", "Kies een ingrediënt");
      el.querySelector(".meta b").textContent = eur(l.cost);
      el.querySelector(".bar i").style.width = Math.round(l.pct * 100) + "%";
    });
    const laborTxt = cfg.laborMethod === "pct" ? L(`${numL(cfg.laborPct)} % sobre ingredientes`, `${numL(cfg.laborPct)}% of ingredients`, `${numL(cfg.laborPct)}% van ingrediënten`) : `${numL(d.minutes || 0)} min × ${eur3(c.perMin)}/min`;
    $("#cost").innerHTML = `<table class="sum">
      <tr><td>${L("Ingredientes", "Ingredients", "Ingrediënten")}</td><td>${eur(c.sub)}</td></tr>
      <tr class="sub"><td>+ ${L("Varios y condimentos", "Sundries & seasoning", "Diversen en kruiden")} (${numL(cfg.misc)} %)</td><td>${eur(c.misc)}</td></tr>
      <tr class="tot"><td>${L("Costo de ingredientes", "Ingredient cost", "Ingrediëntkosten")}</td><td>${eur(c.ingredients)}</td></tr>
      <tr><td>+ ${L("Mano de obra", "Labour", "Arbeid")} <span class="muted small">(${laborTxt})</span></td><td>${eur(c.labor)}</td></tr>
      <tr class="tot"><td>${L("Costo total de la receta", "Total recipe cost", "Totale receptkosten")}</td><td>${eur(c.total)}</td></tr>
      <tr class="sub"><td>÷ ${numL(c.portions)} ${c.portions === 1 ? L("ración", "portion", "portie") : L("raciones", "portions", "porties")}</td><td></td></tr>
      <tr class="hl"><td>${L("COSTO POR RACIÓN", "COST PER PORTION", "KOSTPRIJS PER PORTIE")}</td><td>${eur(c.costPP)}</td></tr>
      <tr class="sub"><td>· ${L("de ingredientes", "ingredients", "ingrediënten")} / · ${L("de mano de obra", "labour", "arbeid")}</td><td>${eur(c.ingPP)} / ${eur(c.laborPP)}</td></tr>
    </table>`;
    $("#rec").innerHTML = `<table class="sum">
      <tr><td>${L("Costo por ración", "Cost per portion", "Kostprijs per portie")}</td><td>${eur(c.costPP)}</td></tr>
      <tr><td>${L(`Precio sin IVA con ${pct(c.margin)} de margen`, `Price excl. VAT at ${pct(c.margin)} margin`, `Prijs excl. btw bij ${pct(c.margin)} marge`)}</td><td>${eur(c.recNet)}</td></tr>
      <tr class="sub"><td>+ ${L("IVA", "VAT", "Btw")} ${numL(c.vatPct)} %</td><td>${eur(c.recGross - c.recNet)}</td></tr>
      <tr class="hl"><td>${L("PRECIO RECOMENDADO (IVA incl.)", "RECOMMENDED PRICE (incl. VAT)", "ADVIESPRIJS (incl. btw)")}</td><td>${eur(c.recommended)}</td></tr>
      ${C.num(cfg.rounding) > 0 ? `<tr class="sub"><td colspan="2">${L(`Redondeado hacia arriba a múltiplos de ${eur(C.num(cfg.rounding))} (sin redondear: ${eur(c.recGross)}).`, `Rounded up to multiples of ${eur(C.num(cfg.rounding))} (unrounded: ${eur(c.recGross)}).`, `Naar boven afgerond op veelvouden van ${eur(C.num(cfg.rounding))} (onafgerond: ${eur(c.recGross)}).`)}</td></tr>` : ""}
    </table>`;
    const st = c.status === "empty" ? "" : c.status;
    let verdict;
    if (c.status === "empty") verdict = `<div class="note info">${L("Añade ingredientes a la receta para ver la rentabilidad.", "Add ingredients to the recipe to see profitability.", "Voeg ingrediënten toe aan het recept om het rendement te zien.")}</div>`;
    else if (c.status === "ok") verdict = `<div class="note ok">✅ ${L(`Buen precio: ganas <b>${eur(c.profit)}</b> por ración (${pct(c.realMargin)} del precio sin IVA).`, `Good price: you earn <b>${eur(c.profit)}</b> per portion (${pct(c.realMargin)} of the price excl. VAT).`, `Goede prijs: je verdient <b>${eur(c.profit)}</b> per portie (${pct(c.realMargin)} van de prijs excl. btw).`)}</div>`;
    else if (c.status === "warn") verdict = `<div class="note warn">🟡 ${L(`Margen un poco por debajo del objetivo (${pct(c.margin)}). Para alcanzarlo cobra ${eur(c.recommended)}.`, `Margin slightly below target (${pct(c.margin)}). To reach it, charge ${eur(c.recommended)}.`, `Marge iets onder het doel (${pct(c.margin)}). Vraag ${eur(c.recommended)} om het te halen.`)}</div>`;
    else verdict = `<div class="note bad">🔴 ${L(`Poco rentable: el margen es ${pct(c.realMargin)} y el objetivo ${pct(c.margin)}.`, `Low profit: the margin is ${pct(c.realMargin)} and the target ${pct(c.margin)}.`, `Weinig winst: de marge is ${pct(c.realMargin)} en het doel ${pct(c.margin)}.`)} ${c.profit < 0 ? `<b>${L("Estás perdiendo dinero con este plato.", "You are losing money on this dish.", "Je verliest geld op dit gerecht.")}</b> ` : ""}${L(`Sube el precio a ${eur(c.recommended)} o abarata la receta.`, `Raise the price to ${eur(c.recommended)} or make the recipe cheaper.`, `Verhoog de prijs naar ${eur(c.recommended)} of maak het recept goedkoper.`)}</div>`;
    $("#profit").innerHTML = `
      <div class="big3">
        <div><small>${L("Precio de venta", "Selling price", "Verkoopprijs")}</small><b>${eur(c.sale)}</b></div>
        <div><small>${L("Costo ración", "Portion cost", "Kosten portie")}</small><b>${eur(c.costPP)}</b></div>
        <div class="${st}"><small>${L("Ganas", "You earn", "Je verdient")}</small><b>${signEur(c.profit)}</b></div>
      </div>
      <table class="sum" style="margin-top:10px">
        <tr><td>${L("Precio de venta", "Selling price", "Verkoopprijs")} ${c.hasMenu ? L("(carta)", "(menu)", "(menu)") : L("(recomendado)", "(recommended)", "(advies)")}, ${L("IVA incl.", "incl. VAT", "incl. btw")}</td><td>${eur(c.sale)}</td></tr>
        <tr class="sub"><td>− ${L("IVA", "VAT", "Btw")} ${numL(c.vatPct)} % ${L("(es de Hacienda, no tuyo)", "(belongs to the tax office, not you)", "(van de Belastingdienst, niet van jou)")}</td><td>${eur(c.vatAmount)}</td></tr>
        <tr class="tot"><td>${L("Precio sin IVA (lo que entra de verdad)", "Price excl. VAT (what you really get)", "Prijs excl. btw (wat je echt ontvangt)")}</td><td>${eur(c.saleNet)}</td></tr>
        <tr><td>− ${L("Costo de producción", "Production cost", "Productiekosten")}</td><td>${eur(c.costPP)}</td></tr>
        <tr class="hl"><td>${L("BENEFICIO POR RACIÓN", "PROFIT PER PORTION", "WINST PER PORTIE")}</td><td>${eur(c.profit)}</td></tr>
        <tr><td>${L("Margen real", "Actual margin", "Werkelijke marge")}</td><td><span class="pill ${c.status}">${pct(c.realMargin)}</span></td></tr>
        <tr><td>Food cost <span class="muted small">(${L("ingredientes ÷ precio sin IVA, objetivo", "ingredients ÷ price excl. VAT, target", "ingrediënten ÷ prijs excl. btw, doel")} ≤ ${numL(cfg.foodCostTarget)} %)</span></td><td><span class="pill ${fcStatus(c.foodCost, cfg)}">${pct(c.foodCost)}</span></td></tr>
        ${c.hasMenu ? `<tr><td>${L("Diferencia con el recomendado", "Difference from recommended", "Verschil met advies")}</td><td>${signEur(c.diff)}</td></tr>` : ""}
      </table>${verdict}`;
    $("#allg").innerHTML = algChips(dishAllergens(d));
    V.stack($("#chSplit"), {
      parts: [{ label: L("Ingredientes", "Ingredients", "Ingrediënten"), value: c.ingPP }, { label: L("Mano de obra", "Labour", "Arbeid"), value: c.laborPP }, { label: L("Beneficio", "Profit", "Winst"), value: Math.max(0, c.profit) }, { label: L("IVA", "VAT", "Btw"), value: c.vatAmount }],
      fmt: eur, total: c.profit < 0 ? undefined : c.sale,
    });
    const q = C.num(d.sold);
    $("#monthly").innerHTML = q > 0 ? `<table class="sum">
        <tr><td>${L("Ventas al mes (IVA incl.)", "Monthly sales (incl. VAT)", "Omzet per maand (incl. btw)")}</td><td>${eur(c.sale * q)}</td></tr>
        <tr><td>${L("Gasto en ingredientes", "Ingredient spend", "Uitgaven aan ingrediënten")}</td><td>${eur(c.ingPP * q)}</td></tr>
        <tr><td>${L("Mano de obra", "Labour", "Arbeid")}</td><td>${eur(c.laborPP * q)}</td></tr>
        <tr><td>${L("IVA a pagar", "VAT to pay", "Te betalen btw")}</td><td>${eur(c.vatAmount * q)}</td></tr>
        <tr class="hl"><td>${L("Beneficio al mes", "Profit per month", "Winst per maand")}</td><td>${eur(c.profit * q)}</td></tr></table>` : "";
  };

  bind($("#head"), d, (k) => { drawCalc(); if (k === "name") $("#hName").innerHTML = trHint(d.name); });
  bind($("#price"), d, drawCalc);
  bind($("#soldBox"), d, drawCalc);

  // Añade un ingrediente a la receta (si hay una línea vacía, la usa)
  const putIng = (ing) => {
    let i = d.lines.findIndex((l) => !l.ing);
    if (i < 0) { d.lines.push({ ing: "", q: null }); i = d.lines.length - 1; }
    d.lines[i].ing = ing.id;
    d.lines[i].u = C.smallUnit(ing);
    save(); drawLines(); drawCalc();
    $(`.line[data-i="${i}"] [data-line=q]`)?.focus();
  };
  const lines = $("#lines");
  lines.addEventListener("input", (e) => {
    const el = e.target.closest("[data-line=q]");
    if (!el) return;
    d.lines[+el.closest(".line").dataset.i].q = C.num(el.value);
    save();
    drawCalc();
  });
  lines.addEventListener("change", (e) => {
    const el = e.target.closest("[data-line=ing],[data-line=u]");
    if (!el) return;
    const i = +el.closest(".line").dataset.i;
    if (el.dataset.line === "u") { d.lines[i].u = el.value; save(); drawCalc(); return; }
    if (el.value === "__new") {
      el.value = d.lines[i].ing || "";
      openIngSheet((ing) => { d.lines[i].ing = ing.id; d.lines[i].u = C.smallUnit(ing); save(); drawLines(); drawCalc(); $(`.line[data-i="${i}"] [data-line=q]`)?.focus(); });
      return;
    }
    const ing = data.ingredients.find((x) => x.id === el.value);
    d.lines[i].ing = el.value;
    d.lines[i].u = C.smallUnit(ing);
    save();
    drawLines();
    drawCalc();
    $(`.line[data-i="${i}"] [data-line=q]`)?.focus();
  });
  lines.addEventListener("click", (e) => {
    const b = e.target.closest("[data-line=del]");
    if (!b) return;
    d.lines.splice(+b.closest(".line").dataset.i, 1);
    save();
    drawLines();
    drawCalc();
  });
  $("#addLine").addEventListener("click", () => {
    if (!data.ingredients.length) return openIngSheet(putIng);
    d.lines.push({ ing: "", q: null });
    save();
    drawLines();
    drawCalc();
    const sel = $$("#lines select[data-line=ing]").pop();
    sel?.focus();
    try { sel?.showPicker?.(); } catch {}
  });
  $("#newIngBtn").addEventListener("click", () => openIngSheet(putIng));
  $("#useRec").addEventListener("click", () => {
    const c = C.calcDish(d, data);
    d.menuPrice = c.recommended;
    $("[data-k=menuPrice]").value = numTxt(c.recommended.toFixed(2));
    save();
    drawCalc();
    toast(`${L("Precio en carta", "Menu price", "Menuprijs")}: ${eur(c.recommended)}`);
  });
  $("#print").addEventListener("click", () => window.print());
  V.wireCards(view);
  $("#dup").addEventListener("click", () => {
    const copy = { ...clone(d), id: uid("d"), name: (d.name || L("Plato", "Dish", "Gerecht")) + L(" (copia)", " (copy)", " (kopie)") };
    data.dishes.push(copy);
    want(copy.name, "auto");
    save();
    go("#/plato/" + copy.id);
    toast(L("Plato duplicado", "Dish duplicated", "Gerecht gedupliceerd"));
  });
  $("#del").addEventListener("click", () => {
    deleteIng(i, () => { pruneTr(); returnTo = ""; go("#/ingredientes"); });
  });
  cleanup = () => {
    // Quitar líneas vacías y platos nuevos que se quedaron sin nada
    let changed = false;
    const before = d.lines.length;
    d.lines = d.lines.filter((l) => l.ing);
    if (before !== d.lines.length) changed = true;
    if (!d.name.trim() && !d.lines.length) { data.dishes = data.dishes.filter((x) => x !== d); changed = true; }
    else if (!d.name.trim()) { d.name = L("Plato sin nombre", "Unnamed dish", "Naamloos gerecht"); changed = true; }
    if (d.name.trim()) want(d.name, "auto");
    if (changed) save();
  };

  drawLines();
  drawCalc();
}

/* ───────────────────────── Ingredientes ───────────────────────── */
let ingQuery = "";
let returnTo = "";
// Selector «Se compra por» con las medidas de cocina, agrupadas
const UNIT_GROUPS = () => [
  [L("Peso", "Weight", "Gewicht"), ["kg", "g"]],
  [L("Líquido", "Liquid", "Vloeistof"), ["l", "ml"]],
  [L("Piezas", "Pieces", "Stuks"), ["ud", "doc", "manojo"]],
  [L("Envase", "Pack", "Verpakking"), ["caja", "paquete", "bolsa", "saco", "bandeja", "lata", "tarro", "botella", "garrafa"]],
];
const unitBtn = (u, cur) => `<button type="button" data-seg="unit" data-val="${u}" class="${u === cur ? "on" : ""}" aria-pressed="${u === cur}">${esc(unitLong(u))}</button>`;
function unitPicker(o) {
  return `<div class="unit-pick">${UNIT_GROUPS().map(([g, us]) => `<div class="ug"><small>${g}</small><div class="seg" role="group" aria-label="${esc(g)}">${us.map((u) => unitBtn(u, o.unit)).join("")}</div></div>`).join("")}</div>
    <div class="pack-box" data-packbox ${C.isPack(o.unit) ? "" : "hidden"}>
      <span class="lbl" data-packq></span>
      <div class="pack-row">${inNum("packQ", o.packQ, "", "")}${seg("packU", o.packU || "ud", C.BASIC.map((u) => [u, unitName(u, 2)]))}</div>
      <em data-packhelp></em>
    </div>`;
}
// Actualiza los textos que dependen de la unidad elegida
function unitUI(root, o) {
  const pk = C.isPack(o.unit);
  if (pk && !o.packU) o.packU = "ud";
  $("[data-packbox]", root).hidden = !pk;
  $("[data-packq]", root).textContent = L(`¿Qué trae cada ${unitName(o.unit)}?`, `What does each ${unitName(o.unit)} contain?`, `Wat zit er in elke ${unitName(o.unit)}?`);
  const b = C.buyBase(o);
  $("[data-packhelp]", root).innerHTML = pk && !b.k ? `<span class="tx tx-warn">${L("Indícalo para poder usar g, ml o unidades en las recetas.", "Fill it in to use g, ml or pieces in recipes.", "Vul het in om g, ml of stuks in recepten te gebruiken.")}</span>` : pk ? L(`1 ${unitName(o.unit)} = ${numL(C.num(o.packQ))} ${unitName(o.packU, o.packQ)}.`, `1 ${unitName(o.unit)} = ${numL(C.num(o.packQ))} ${unitName(o.packU, o.packQ)}.`, `1 ${unitName(o.unit)} = ${numL(C.num(o.packQ))} ${unitName(o.packU, o.packQ)}.`) : "";
  $$(".uu", root).forEach((x) => (x.textContent = unitName(o.unit, 2)));
}
// Precio equivalente por kg, L o unidad (para envases y docenas)
const eqPrice = (i, net) => {
  const b = C.buyBase(i);
  if (C.BASIC.includes(i.unit) || !b.k || !(net > 0)) return "";
  const big = { m: "kg", v: "l", u: "ud" }[b.k];
  return `${eur3((net / b.f) * C.UNITS[big].f)} / ${unitName(big)}`;
};
function newIngredient(props = {}) {
  const ing = { id: uid("i"), name: "", cat: "", prov: "", fmt: "", price: null, qty: null, unit: "kg", yld: 100, vat: data.config.vatFood, incVat: false, stock: 0, par: 0, loc: "", allergens: [], hist: [], ...props };
  data.ingredients.push(ing);
  if (ing.name) want(ing.name, "auto");
  return ing;
}
const usedIn = (id) => data.dishes.filter((d) => (d.lines || []).some((l) => l.ing === id));

// Borra un ingrediente (y sus líneas en las recetas) con opción de deshacer
function deleteIng(i, after) {
  const u = usedIn(i.id);
  const msg = u.length
    ? L(`«${iName(i)}» se usa en ${u.length} plato(s): ${u.map(dName).join(", ")}.\n¿Eliminarlo y quitarlo de esas recetas?`, `“${iName(i)}” is used in ${u.length} dish(es): ${u.map(dName).join(", ")}.\nDelete it and remove it from those recipes?`, `“${iName(i)}” wordt gebruikt in ${u.length} gerecht(en): ${u.map(dName).join(", ")}.\nVerwijderen en uit die recepten halen?`)
    : L(`¿Eliminar «${iName(i)}»?`, `Delete “${iName(i)}”?`, `“${iName(i)}” verwijderen?`);
  if (!confirm(msg)) return false;
  const pos = data.ingredients.indexOf(i);
  const removed = data.dishes.map((d) => [d, (d.lines || []).map((l, k) => [k, l]).filter(([, l]) => l.ing === i.id)]).filter(([, ls]) => ls.length);
  data.ingredients = data.ingredients.filter((x) => x !== i);
  data.dishes.forEach((d) => (d.lines = (d.lines || []).filter((l) => l.ing !== i.id)));
  save();
  after?.();
  toast(L("Ingrediente eliminado", "Ingredient deleted", "Ingrediënt verwijderd"), { label: L("Deshacer", "Undo", "Ongedaan maken"), fn: () => {
    data.ingredients.splice(Math.max(0, pos), 0, i);
    removed.forEach(([d, ls]) => ls.forEach(([k, l]) => d.lines.splice(k, 0, l)));
    save(); render();
    toast(L("Ingrediente recuperado", "Ingredient restored", "Ingrediënt hersteld"));
  } });
  return true;
}

// Hoja para crear o editar un ingrediente en un solo paso
function openIngSheet(onSave, ing = null, name = "") {
  const cfg = data.config;
  const edit = !!ing;
  const p = edit
    ? { name: ing.name, cat: ing.cat || "", unit: ing.unit, packQ: ing.packQ ?? null, packU: ing.packU || "ud", qty: ing.qty, price: ing.price, incVat: !!ing.incVat, yld: ing.yld ?? 100 }
    : { name, cat: "", unit: "kg", packQ: null, packU: "ud", qty: null, price: null, incVat: false, yld: 100 };
  const wrap = document.createElement("div");
  wrap.className = "sheet-wrap";
  wrap.innerHTML = `<form class="sheet" id="ingForm" autocomplete="off" novalidate><header><h2>${edit ? L("Editar ingrediente", "Edit ingredient", "Ingrediënt bewerken") : L("Nuevo ingrediente", "New ingredient", "Nieuw ingrediënt")}</h2><button type="button" class="icon-btn" data-x aria-label="${L("Cerrar", "Close", "Sluiten")}">✕</button></header>
    ${field(L("Nombre del ingrediente", "Ingredient name", "Naam van het ingrediënt"), `<input data-k="name" value="${esc(p.name)}" enterkeyhint="next">`)}
    ${field(L("Categoría (opcional)", "Category (optional)", "Categorie (optioneel)"), `<input data-k="cat" value="${esc(p.cat)}" list="icatsS">`)}${datalist("icatsS", cats(data.ingredients))}
    <div class="f"><span class="lbl">${L("Se compra por", "Bought by", "Gekocht per")}</span>${unitPicker(p)}</div>
    <div class="grid2">
      ${field(L("Cantidad comprada", "Quantity bought", "Gekochte hoeveelheid"), inNum("qty", p.qty, `<span class="uu">${unitName(p.unit, 2)}</span>`))}
      ${field(L("Precio pagado", "Price paid", "Betaalde prijs"), inNum("price", p.price, "€"))}
    </div>
    <label class="check"><input type="checkbox" data-k="incVat" ${p.incVat ? "checked" : ""}> ${L(`El precio incluye IVA (${numL(cfg.vatFood)} %)`, `The price includes VAT (${numL(cfg.vatFood)}%)`, `De prijs is incl. btw (${numL(cfg.vatFood)}%)`)}</label>
    ${field(L("Rendimiento (parte aprovechable)", "Yield (usable part)", "Rendement (bruikbaar deel)"), inNum("yld", p.yld, "%"), L("100 % si se usa todo. Menos si se pierde al limpiar, pelar o cocinar.", "100% if everything is used. Less if some is lost when cleaning, peeling or cooking.", "100% als alles wordt gebruikt. Minder als er verlies is bij schoonmaken, schillen of koken."))}
    <div id="iprev" class="note info" hidden></div>
    <div class="actions sheet-acts">
      <button class="btn primary block" type="submit">${edit ? L("Guardar cambios", "Save changes", "Wijzigingen opslaan") : onSave ? L("Guardar y usar en la receta", "Save and use in the recipe", "Opslaan en gebruiken in het recept") : L("Guardar ingrediente", "Save ingredient", "Ingrediënt opslaan")}</button>
      ${edit ? `<div class="sheet-more"><a class="btn" href="#/ing/${ing.id}" data-more>${L("Más datos: proveedor, alérgenos…", "More: supplier, allergens…", "Meer: leverancier, allergenen…")}</a><button type="button" class="btn danger" data-del>${L("Eliminar", "Delete", "Verwijderen")}</button></div>` : ""}
    </div></form>`;
  document.body.appendChild(wrap);
  const f = $("#ingForm");
  const close = () => { wrap.remove(); removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  wrap.addEventListener("click", (e) => {
    if (e.target === wrap || e.target.closest("[data-x]")) close();
    if (e.target.closest("[data-more]")) close();
    if (e.target.closest("[data-del]") && deleteIng(ing, () => { pruneTr(); render(); })) close();
  });
  const prev = () => {
    unitUI(f, p);
    const tmp = { ...p, vat: cfg.vatFood };
    const net = C.netCost(tmp), eq = eqPrice(tmp, net);
    $("#iprev").hidden = !(net > 0);
    if (net > 0) $("#iprev").innerHTML = `${L("Costo neto", "Net cost", "Nettokosten")}: <b>${eur3(net)} / ${unitName(p.unit)}</b>${eq ? ` (${eq})` : ""}`;
  };
  bind(f, p, prev, false);
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!p.name.trim()) { f.querySelector("[data-k=name]").focus(); return toast(L("Escribe el nombre del ingrediente.", "Type the ingredient name.", "Typ de naam van het ingrediënt.")); }
    const vals = { name: p.name.trim(), cat: (p.cat || "").trim(), unit: p.unit, packQ: C.isPack(p.unit) ? C.num(p.packQ) || null : null, packU: C.isPack(p.unit) ? p.packU : undefined, qty: C.num(p.qty) || null, price: C.num(p.price) || null, incVat: !!p.incVat, yld: C.num(p.yld) || 100, vat: cfg.vatFood };
    let target = ing;
    if (edit) {
      const unitChanged = ing.unit !== vals.unit;
      Object.assign(ing, vals);
      if (!C.isPack(ing.unit)) { delete ing.packQ; delete ing.packU; }
      // Si cambió la medida, las recetas pasan a una unidad compatible
      if (unitChanged) usedIn(ing.id).forEach((d) => d.lines.forEach((l) => { if (l.ing === ing.id && !C.unitsFor(ing).includes(l.u)) l.u = C.smallUnit(ing); }));
      want(ing.name, "auto"); if (ing.cat) want(ing.cat, "auto");
      pruneTr();
    } else {
      target = newIngredient(vals);
      if (vals.cat) want(vals.cat, "auto");
    }
    recordPrice(target);
    save();
    close();
    if (onSave) onSave(target); else render();
    toast(`${edit ? L("Cambios guardados", "Changes saved", "Wijzigingen opgeslagen") : L("Ingrediente creado", "Ingredient created", "Ingrediënt aangemaakt")}: ${target.name}`);
  });
  setTimeout(() => f.querySelector(p.name ? "[data-k=qty]" : "[data-k=name]")?.focus(), 50);
  prev();
}

function vIngredientes() {
  view.innerHTML = `
    <h1>${L("Ingredientes", "Ingredients", "Ingrediënten")}</h1>
    <p class="lead">${L("Registra lo que compras: nombre, cómo se compra y el precio. Toca cualquier ingrediente para cambiarlo o borrarlo cuando quieras; los platos se recalculan solos.", "Record what you buy: name, how it is bought and the price. Tap any ingredient to change or delete it whenever you like; dishes recalculate by themselves.", "Registreer wat je koopt: naam, hoe het wordt gekocht en de prijs. Tik op een ingrediënt om het te wijzigen of te verwijderen; gerechten rekenen vanzelf opnieuw.")}</p>
    <form class="card newbox" id="newIng" autocomplete="off">
      <label class="f" style="margin:0"><span>${L("Nuevo ingrediente", "New ingredient", "Nieuw ingrediënt")}</span>
      <div class="newrow"><input id="ni" placeholder="${L("Nombre del ingrediente", "Ingredient name", "Naam van het ingrediënt")}" enterkeyhint="next"><button class="btn primary" type="submit">＋ ${L("Añadir", "Add", "Toevoegen")}</button></div></label>
    </form>
    ${data.ingredients.length > 8 ? `<div class="toolbar"><input type="search" id="q" placeholder="${L("Buscar ingrediente o proveedor…", "Search ingredient or supplier…", "Ingrediënt of leverancier zoeken…")}" value="${esc(ingQuery)}"></div>` : ""}
    <div id="res"></div>`;
  const draw = () => {
    const q = ingQuery.toLowerCase();
    const list = data.ingredients.filter((i) => !q || [i.name, i.cat, i.prov, iName(i), U(i.cat)].join(" ").toLowerCase().includes(q)).sort(byName);
    $("#res").innerHTML = list.length
      ? groupBy(list, "cat", NOCAT()).map(([cat, is]) => `<div class="cat-h">${esc(cat)}</div><div class="list">${is.map((i) => {
          const n = usedIn(i.id).length;
          const bought = C.num(i.qty) && C.num(i.price) ? `${qtyTxt(i.qty, i.unit)}${C.isPack(i.unit) && C.num(i.packQ) ? ` (${numL(C.num(i.packQ))} ${unitName(i.packU, i.packQ)})` : ""} ${L("por", "for", "voor")} ${eur(C.num(i.price))}${i.incVat ? ` (${L("IVA incl.", "incl. VAT", "incl. btw")})` : ""}` : `<span class="tx tx-warn">${L("Falta el precio", "Price missing", "Prijs ontbreekt")}</span>`;
          return `<div class="item ing-row" data-ed="${i.id}" role="button" tabindex="0" aria-label="${esc(L("Editar", "Edit", "Bewerken") + " " + iName(i))}"><div class="grow"><div class="t">${esc(iName(i))}</div>
            <div class="s">${bought}${i.prov ? " · " + esc(i.prov) : ""}</div></div>
            <div class="v"><b>${eur3(C.netCost(i))}<span class="small muted">/${esc(unitName(i.unit))}</span></b><span class="small muted">${n ? L(`en ${n} plato${n > 1 ? "s" : ""}`, `in ${n} dish${n > 1 ? "es" : ""}`, `in ${n} gerecht${n > 1 ? "en" : ""}`) : L("sin usar", "unused", "ongebruikt")}</span></div>
            <div class="row-acts"><button type="button" class="ra" data-ed="${i.id}" title="${L("Editar", "Edit", "Bewerken")}" aria-label="${esc(L("Editar", "Edit", "Bewerken") + " " + iName(i))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button><button type="button" class="ra del" data-rm="${i.id}" title="${L("Eliminar", "Delete", "Verwijderen")}" aria-label="${esc(L("Eliminar", "Delete", "Verwijderen") + " " + iName(i))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button></div></div>`;
        }).join("")}</div>`).join("")
      : `<div class="empty-state"><b>${q ? L("No se encontró ningún ingrediente", "No ingredient found", "Geen ingrediënt gevonden") : L("Todavía no hay ingredientes", "No ingredients yet", "Nog geen ingrediënten")}</b>${q ? "" : L("Escribe el nombre arriba y pulsa «Añadir».", "Type the name above and press “Add”.", "Typ de naam hierboven en druk op “Toevoegen”.")}</div>`;
  };
  const byId = (id) => data.ingredients.find((x) => x.id === id);
  $("#res").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { const i = byId(rm.dataset.rm); if (i) deleteIng(i, () => { pruneTr(); draw(); }); return; }
    const ed = e.target.closest("[data-ed]");
    if (ed) { const i = byId(ed.dataset.ed); if (i) openIngSheet(null, i); }
  });
  $("#res").addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".ing-row")) { e.preventDefault(); openIngSheet(null, byId(e.target.dataset.ed)); }
  });
  $("#q")?.addEventListener("input", (e) => { ingQuery = e.target.value; draw(); });
  $("#newIng").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#ni").value.trim();
    $("#ni").value = "";
    openIngSheet(null, null, name);
  });
  draw();
}

function vIng(id) {
  const i = data.ingredients.find((x) => x.id === id);
  if (!i) return go("#/ingredientes");
  const cfg = data.config;
  const back = returnTo || "#/ingredientes";
  view.innerHTML = `
    <a class="back" href="${back}">‹ ${returnTo ? L("Volver al plato", "Back to the dish", "Terug naar het gerecht") : L("Ingredientes", "Ingredients", "Ingrediënten")}</a>
    <div class="card" id="form">
      ${field(L("Nombre del ingrediente", "Ingredient name", "Naam van het ingrediënt"), inTxt("name", i.name, "", "", true), `<span id="hName">${trHint(i.name)}</span>`)}
      <div class="grid2">
        ${field(L("Categoría", "Category", "Categorie"), inTxt("cat", i.cat, "", "icats", true))}
        ${field(L("Proveedor", "Supplier", "Leverancier"), inTxt("prov", i.prov, "", "iprovs"))}
      </div>${datalist("icats", cats(data.ingredients))}${datalist("iprovs", [...new Set(data.ingredients.map((x) => x.prov).filter(Boolean))])}
      ${field(L("Formato de compra (opcional)", "Pack size (optional)", "Verpakking (optioneel)"), inTxt("fmt", i.fmt, "", "", true))}
      <h2 style="margin-top:6px">${L("Compra", "Purchase", "Inkoop")}</h2>
      <div class="f"><span class="lbl">${L("Se compra por", "Bought by", "Gekocht per")}</span>${unitPicker(i)}<em>${L("Como lo pides al proveedor. En las recetas podrás usar g, kg, ml, L o unidades.", "The way you order it from the supplier. In recipes you can use g, kg, ml, L or pieces.", "Zoals je het bij de leverancier bestelt. In recepten kun je g, kg, ml, L of stuks gebruiken.")}</em></div>
      <div class="grid2">
        ${field(L("Cantidad comprada", "Quantity bought", "Gekochte hoeveelheid"), inNum("qty", i.qty, `<span class="uu">${esc(unitName(i.unit, 2))}</span>`))}
        ${field(L("Precio pagado", "Price paid", "Betaalde prijs"), inNum("price", i.price, "€"))}
      </div>
      <label class="check"><input type="checkbox" data-k="incVat" ${i.incVat ? "checked" : ""}> ${L(`El precio que puse incluye IVA (${numL(cfg.vatFood)} %)`, `The price I entered includes VAT (${numL(cfg.vatFood)}%)`, `De ingevoerde prijs is incl. btw (${numL(cfg.vatFood)}%)`)}</label>
      ${field(L("Rendimiento (parte aprovechable)", "Yield (usable part)", "Rendement (bruikbaar deel)"), inNum("yld", i.yld, "%", "100"), L("100 % si se usa todo. Menos si se pierde al limpiar, pelar o cocinar.", "100% if everything is used. Less if some is lost when cleaning, peeling or cooking.", "100% als alles wordt gebruikt. Minder als er verlies is bij schoonmaken, schillen of koken."))}
    </div>
    <div class="card" id="out"></div>
    <h2>${L("Alérgenos", "Allergens", "Allergenen")}</h2>
    <div class="card"><p class="small muted" style="margin-top:0">${L("Marca los que contiene. Los platos que lo usan los muestran solos.", "Tick the ones it contains. Dishes that use it show them automatically.", "Vink aan wat het bevat. Gerechten die het gebruiken tonen ze automatisch.")}</p><div class="algs pick" id="algp">${ALLERGENS.map(([k]) => `<button type="button" class="alg ${(i.allergens || []).includes(k) ? "on" : ""}" data-alg="${k}" aria-pressed="${(i.allergens || []).includes(k)}">${algName(k)}</button>`).join("")}</div></div>
    <h2>${L("Evolución del precio", "Price history", "Prijsverloop")}</h2>
    ${V.card({ id: "chHist", title: L("Evolución del precio", "Price history", "Prijsverloop"), sub: L(`€ por ${unitName(i.unit)} sin IVA. Cada vez que cambias el precio queda guardado aquí.`, `€ per ${unitName(i.unit)} excl. VAT. Every time you change the price it is saved here.`, `€ per ${unitName(i.unit)} excl. btw. Elke prijswijziging wordt hier bewaard.`) })}
    <div id="used"></div>
    <div class="actions"><button class="btn danger" id="del">${L("Eliminar ingrediente", "Delete ingredient", "Ingrediënt verwijderen")}</button></div>`;

  const draw = () => {
    const up = C.unitPrice(i), net = C.netCost(i), un = unitName(i.unit);
    const eq = eqPrice(i, net);
    const per100 = ["kg", "l"].includes(i.unit) ? ` · ${eur3(net / 10)} ${L("por", "per", "per")} 100 ${unitName(C.smallUnit(i))}` : eq ? ` · ${L("equivale a", "equal to", "komt neer op")} ${eq}` : "";
    unitUI(view, i);
    i.vat = cfg.vatFood;
    const h = [...(i.hist || [])];
    const cur = Math.round(C.unitPrice(i) * 10000) / 10000;
    if (cur > 0 && (!h.length || Math.abs(h.at(-1).p - cur) > 0.0001)) h.push({ d: today(), p: cur, now: true });
    if (!h.length) $("#chHist .chart-body").innerHTML = `<p class="viz-empty">${L("Pon el precio pagado para empezar el historial.", "Enter the price paid to start the history.", "Vul de betaalde prijs in om de historie te starten.")}</p>`;
    else V.line($("#chHist"), {
      series: [{ name: L("Precio", "Price", "Prijs"), points: h.map((x) => ({ x: new Date(x.d + "T12:00:00"), y: x.p })) }],
      fmtY: eur3, fmtX: shortDate,
      tableHead: [L("Fecha", "Date", "Datum"), `€/${un} ${L("sin IVA", "excl. VAT", "excl. btw")}`, L("Cambio", "Change", "Wijziging")],
      tableRows: h.map((x, k) => [fmtDate(x.d) + (x.now ? ` (${L("actual", "current", "huidig")})` : ""), eur3(x.p), k ? `${x.p / h[k - 1].p - 1 >= 0 ? "+" : ""}${pct(x.p / h[k - 1].p - 1)}` : "—"]),
    });
    $("#out").innerHTML = C.num(i.qty) && C.num(i.price) ? `<table class="sum">
      <tr><td>${L(`Precio por ${un} (sin IVA)`, `Price per ${un} (excl. VAT)`, `Prijs per ${un} (excl. btw)`)}</td><td>${eur3(up)}</td></tr>
      <tr class="sub"><td>÷ ${L("rendimiento", "yield", "rendement")} ${numL(i.yld || 100)} %</td><td></td></tr>
      <tr class="hl"><td>${L(`COSTO NETO por ${un}`, `NET COST per ${un}`, `NETTOKOSTEN per ${un}`)}</td><td>${eur3(net)}</td></tr>
      <tr class="sub"><td colspan="2">${L(`Lo que cuesta de verdad cada ${un} aprovechable${per100}.`, `What each usable ${un} really costs${per100}.`, `Wat elke bruikbare ${un} echt kost${per100}.`)}</td></tr></table>`
      : `<div class="note info">${L("Escribe la cantidad comprada y el precio pagado para calcular su costo.", "Enter the quantity bought and the price paid to calculate its cost.", "Vul de gekochte hoeveelheid en de betaalde prijs in om de kosten te berekenen.")}</div>`;
    const u = usedIn(i.id);
    $("#used").innerHTML = u.length ? `<h2>${L(`Se usa en ${u.length} plato${u.length > 1 ? "s" : ""}`, `Used in ${u.length} dish${u.length > 1 ? "es" : ""}`, `Gebruikt in ${u.length} gerecht${u.length > 1 ? "en" : ""}`)}</h2><div class="list">${u.map((d) => {
      const c = C.calcDish(d, data);
      return `<a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span><div class="grow"><div class="t">${esc(dName(d))}</div><div class="s">${L("Costo/ración", "Cost/portion", "Kosten/portie")} ${eur(c.costPP)}</div></div><div class="v"><b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span></div></a>`;
    }).join("")}</div>` : "";
  };
  bind($("#form"), i, (k) => { draw(); if (k === "name") $("#hName").innerHTML = trHint(i.name); });
  $("#algp").addEventListener("click", (e) => {
    const b = e.target.closest("[data-alg]");
    if (!b) return;
    const k = b.dataset.alg;
    i.allergens ||= [];
    i.allergens = i.allergens.includes(k) ? i.allergens.filter((x) => x !== k) : [...i.allergens, k];
    b.classList.toggle("on"); b.setAttribute("aria-pressed", b.classList.contains("on"));
    save();
  });
  V.wireCards(view);
  $("#del").addEventListener("click", () => {
    const u = usedIn(i.id);
    const msg = u.length
      ? L(`«${iName(i)}» se usa en ${u.length} plato(s): ${u.map(dName).join(", ")}.\n¿Eliminarlo y quitarlo de esas recetas?`, `“${iName(i)}” is used in ${u.length} dish(es): ${u.map(dName).join(", ")}.\nDelete it and remove it from those recipes?`, `“${iName(i)}” wordt gebruikt in ${u.length} gerecht(en): ${u.map(dName).join(", ")}.\nVerwijderen en uit die recepten halen?`)
      : L(`¿Eliminar «${iName(i)}»?`, `Delete “${iName(i)}”?`, `“${iName(i)}” verwijderen?`);
    if (!confirm(msg)) return;
    data.ingredients = data.ingredients.filter((x) => x !== i);
    data.dishes.forEach((d) => (d.lines = (d.lines || []).filter((l) => l.ing !== i.id)));
    pruneTr();
    save();
    returnTo = "";
    go("#/ingredientes");
    toast(L("Ingrediente eliminado", "Ingredient deleted", "Ingrediënt verwijderd"));
  });
  cleanup = () => {
    if (!i.name.trim() && !C.num(i.price) && !usedIn(i.id).length) {
      data.ingredients = data.ingredients.filter((x) => x !== i);
      save();
    } else {
      if (!i.name.trim()) i.name = L("Ingrediente sin nombre", "Unnamed ingredient", "Naamloos ingrediënt");
      want(i.name, "auto");
      const before = J(i.hist || []);
      recordPrice(i);
      if (before !== J(i.hist)) save();
    }
    returnTo = "";
  };
  draw();
}

/* ───────────────────────── Ajustes ───────────────────────── */
function vAjustes() {
  const cfg = data.config;
  const cloud = !["127.0.0.1", "localhost"].includes(location.hostname) || syncState === "ok";
  view.innerHTML = `
    <h1>${L("Ajustes", "Settings", "Instellingen")}</h1>
    <p class="lead">${L("Valores que usan todos los platos. Cualquier cambio recalcula todo al momento y se guarda solo en todos los dispositivos.", "Values used by every dish. Any change recalculates everything instantly and saves itself on every device.", "Waarden die alle gerechten gebruiken. Elke wijziging rekent alles direct opnieuw en wordt vanzelf op alle apparaten opgeslagen.")}</p>

    <h2>${L("Idioma de la app", "App language", "Taal van de app")}</h2>
    <div class="card">
      <div class="langs big" role="group" data-langs>${langsHTML()}</div>
      <p class="small muted" style="margin:10px 0 0">${L("Cada persona elige su idioma en su dispositivo. Los nombres de platos, ingredientes y categorías se traducen solos a español, inglés y neerlandés.", "Each person picks their language on their own device. Dish, ingredient and category names are translated automatically into Spanish, English and Dutch.", "Iedereen kiest de taal op het eigen apparaat. Namen van gerechten, ingrediënten en categorieën worden automatisch vertaald naar Spaans, Engels en Nederlands.")}</p>
    </div>

    <h2>${L("Instalar en el móvil", "Install on your phone", "Installeren op je telefoon")}</h2>
    ${installHTML("card")}

    <div id="cfg">
    <h2>${L("Restaurante e IVA", "Restaurant & VAT", "Restaurant en btw")}</h2>
    <div class="card">
      ${field(L("Nombre del restaurante", "Restaurant name", "Naam van het restaurant"), inTxt("name", cfg.name))}
      ${field(L("IVA de la comida (BTW)", "Food VAT (BTW)", "Btw op voeding"), inNum("vatFood", cfg.vatFood, "%"), L("Países Bajos: 9 % para comida y bebidas sin alcohol.", "Netherlands: 9% for food and non-alcoholic drinks.", "Nederland: 9% voor voeding en alcoholvrije dranken."))}
    </div>
    <h2>${L("Margen y precio", "Margin & price", "Marge en prijs")}</h2>
    <div class="card">
      <div class="grid2">
        ${field(L("Margen de beneficio general", "General profit margin", "Algemene winstmarge"), inNum("margin", cfg.margin, "%"), L("Lo que queda tras pagar ingredientes y cocina. Habitual: 40–55 %. Cubre alquiler, luz, gas y tu beneficio.", "What is left after paying ingredients and kitchen. Usual: 40–55%. It covers rent, energy and your profit.", "Wat overblijft na ingrediënten en keuken. Gebruikelijk: 40–55%. Dekt huur, energie en je winst."))}
        ${field(L("Food cost objetivo", "Target food cost", "Doel food cost"), inNum("foodCostTarget", cfg.foodCostTarget, "%"), L("Ingredientes ÷ precio sin IVA. Normal: 25–35 %.", "Ingredients ÷ price excl. VAT. Normal: 25–35%.", "Ingrediënten ÷ prijs excl. btw. Normaal: 25–35%."))}
      </div>
      ${field(L("Redondear el precio hacia arriba a", "Round the price up to", "Prijs naar boven afronden op"), seg("rounding", cfg.rounding, [[0, L("No", "No", "Nee")], [0.1, eur(0.1)], [0.5, eur(0.5)], [1, eur0(1)]], "num"))}
      ${field(L("Varios y condimentos", "Sundries & seasoning", "Diversen en kruiden"), inNum("misc", cfg.misc, "%"), L("Se suma a los ingredientes: aceite de fritura, sal, especias, mermas no medidas.", "Added to ingredients: frying oil, salt, spices, unmeasured waste.", "Opgeteld bij de ingrediënten: frituurolie, zout, kruiden, niet-gemeten verspilling."))}
    </div>
    <h2>${L("Mano de obra de cocina", "Kitchen labour", "Keukenarbeid")}</h2>
    <div class="card">
      ${field(L("Cómo se calcula", "How it is calculated", "Hoe het wordt berekend"), seg("laborMethod", cfg.laborMethod, [["min", L("Por minutos (recomendado)", "Per minute (recommended)", "Per minuut (aanbevolen)")], ["pct", L("% sobre ingredientes", "% of ingredients", "% van ingrediënten")]]))}
      <div id="lmin">
        ${field(L("Costo mensual del personal de cocina", "Monthly kitchen staff cost", "Maandelijkse personeelskosten keuken"), inNum("staffCost", cfg.staffCost, "€"), L("Sueldos brutos + seguros sociales de cocineros, ayudantes y friegaplatos.", "Gross wages + social charges of cooks, assistants and dishwashers.", "Brutolonen + sociale lasten van koks, hulpkrachten en afwassers."))}
        <div class="grid2">
          ${field(L("Horas trabajadas al mes", "Hours worked per month", "Gewerkte uren per maand"), inNum("staffHours", cfg.staffHours, "h"), L("Personas × horas por semana × 4,33.", "People × hours per week × 4.33.", "Personen × uren per week × 4,33."))}
          ${field(L("Tiempo productivo", "Productive time", "Productieve tijd"), inNum("productive", cfg.productive, "%"), L("Parte del turno elaborando platos. Suele ser 65–85 %.", "Part of the shift spent making dishes. Usually 65–85%.", "Deel van de dienst dat aan gerechten wordt gewerkt. Meestal 65–85%."))}
        </div>
        <div class="note info" id="permin"></div>
      </div>
      <div id="lpct">${field(L("% de mano de obra sobre ingredientes", "Labour % of ingredients", "Arbeid % van ingrediënten"), inNum("laborPct", cfg.laborPct, "%"), L("Opción rápida si no conoces sueldos ni tiempos.", "Quick option if you do not know wages or times.", "Snelle optie als je lonen en tijden niet weet."))}</div>
    </div>
    </div>

    <h2>Excel</h2>
    <div class="card">
      <p style="margin-top:0">${L("El Excel trae <b>todo</b> lo de la app, en el idioma que tengas puesto:", "The Excel file contains <b>everything</b> in the app, in your current language:", "Het Excel-bestand bevat <b>alles</b> uit de app, in je huidige taal:")}</p>
      <ul class="xl-list">
        <li>${L("<b>Resumen</b>: indicadores y gráfico de a dónde va cada euro.", "<b>Summary</b>: key figures and a chart of where each euro goes.", "<b>Overzicht</b>: kerncijfers en een grafiek van waar elke euro naartoe gaat.")}</li>
        <li>${L("<b>Platos</b>: costo, precio, beneficio y food cost, con gráficos.", "<b>Dishes</b>: cost, price, profit and food cost, with charts.", "<b>Gerechten</b>: kosten, prijs, winst en food cost, met grafieken.")}</li>
        <li>${L("<b>Escandallos</b>: la ficha de cada plato con fórmulas que se recalculan.", "<b>Recipe costing</b>: each dish's sheet with formulas that recalculate.", "<b>Kostprijsberekening</b>: de kaart van elk gerecht met formules die herberekenen.")}</li>
        <li>${L("<b>Revisión</b>: lo que encontró el revisor automático, siempre al día.", "<b>Review</b>: what the automatic reviewer found, always up to date.", "<b>Controle</b>: wat de automatische controle vond, altijd actueel.")}</li>
        <li>${L("<b>Ingredientes</b>, <b>Inventario</b> (si lo usas) y <b>Ajustes</b>.", "<b>Ingredients</b>, <b>Inventory</b> (if you use it) and <b>Settings</b>.", "<b>Ingrediënten</b>, <b>Voorraad</b> (als je die gebruikt) en <b>Instellingen</b>.")}</li>
      </ul>
      <div class="actions" style="margin-top:6px"><button class="btn primary" id="xlsx">⬇ ${L("Descargar Excel completo", "Download full Excel", "Volledige Excel downloaden")}</button></div>
      <div class="xl-live" id="xlLive">
        <h3>${L("Excel siempre actualizado", "Always up-to-date Excel", "Altijd actuele Excel")}</h3>
        ${cloud ? `<p class="small muted">${L("Conecta Excel con la app una sola vez. Después, cada vez que pulses «Actualizar todo» en Excel, verás los datos de este momento.", "Connect Excel to the app once. After that, every time you press “Refresh All” in Excel you get the latest data.", "Koppel Excel één keer aan de app. Daarna zie je bij elke klik op “Alles vernieuwen” in Excel de nieuwste gegevens.")}</p>
        <div class="xl-link"><input id="xlUrl" readonly value="${L("Cargando enlace…", "Loading link…", "Link laden…")}" aria-label="${L("Enlace del Excel conectado", "Connected Excel link", "Link van gekoppelde Excel")}"><button class="btn" id="xlCopy">${L("Copiar", "Copy", "Kopiëren")}</button></div>
        <ol class="small xl-steps">
          <li>${L("En Excel: <b>Datos → Obtener datos → De otras fuentes → De la web</b>.", "In Excel: <b>Data → Get Data → From Other Sources → From Web</b>.", "In Excel: <b>Gegevens → Gegevens ophalen → Uit andere bronnen → Van het web</b>.")}</li>
          <li>${L("Pega el enlace y pulsa <b>Aceptar</b>.", "Paste the link and press <b>OK</b>.", "Plak de link en druk op <b>OK</b>.")}</li>
          <li>${L("Marca las hojas que quieras (Platos, Ingredientes…) y pulsa <b>Cargar</b>.", "Tick the sheets you want (Dishes, Ingredients…) and press <b>Load</b>.", "Vink de gewenste bladen aan (Gerechten, Ingrediënten…) en druk op <b>Laden</b>.")}</li>
          <li>${L("Para que se actualice solo: <b>Datos → Consultas y conexiones</b>, clic derecho en la consulta → <b>Propiedades</b> → marca <b>Actualizar cada 5 minutos</b> y <b>Actualizar al abrir el archivo</b>.", "To make it update itself: <b>Data → Queries & Connections</b>, right-click the query → <b>Properties</b> → tick <b>Refresh every 5 minutes</b> and <b>Refresh data when opening the file</b>.", "Om het vanzelf bij te werken: <b>Gegevens → Query's en verbindingen</b>, rechtsklik op de query → <b>Eigenschappen</b> → vink <b>Elke 5 minuten vernieuwen</b> en <b>Gegevens vernieuwen bij openen</b> aan.")}</li>
        </ol>
        <p class="small muted">${L("Guarda el enlace solo para el equipo: quien lo tenga puede ver los datos (no cambiarlos).", "Keep the link within the team: anyone who has it can see the data (not change it).", "Deel de link alleen met het team: wie hem heeft kan de gegevens zien (niet wijzigen).")}</p>`
        : `<p class="small muted">${L("Disponible cuando la app está conectada a la nube.", "Available when the app is connected to the cloud.", "Beschikbaar als de app met de cloud verbonden is.")}</p>`}
      </div>
    </div>

    <h2>${L("Copias de seguridad", "Backups", "Back-ups")}</h2>
    <div class="card">
      <p class="small muted" style="margin-top:0">${L("Todo se guarda solo en la nube y en cada dispositivo. Aun así, puedes descargar una copia completa de vez en cuando.", "Everything saves itself in the cloud and on each device. Even so, you can download a full copy now and then.", "Alles wordt vanzelf in de cloud en op elk apparaat opgeslagen. Toch kun je af en toe een volledige kopie downloaden.")}</p>
      <div class="actions" style="margin-top:0">
        <button class="btn" id="bk">${L("Descargar copia", "Download backup", "Back-up downloaden")}</button>
        <label class="btn" for="restore">${L("Restaurar copia", "Restore backup", "Back-up terugzetten")}<input type="file" id="restore" accept=".json,application/json" hidden></label>
      </div>
      <div class="actions">
        <button class="btn danger small" id="seed">${L("Cargar el plato de ejemplo", "Load the example dish", "Voorbeeldgerecht laden")}</button>
        <button class="btn danger small" id="wipe">${L("Empezar de cero", "Start from scratch", "Opnieuw beginnen")}</button>
      </div>
    </div>

    <details class="help card"><summary>${L("¿Cómo se calcula todo?", "How is everything calculated?", "Hoe wordt alles berekend?")}</summary>
      <p>${L("<b>1. Costo neto del ingrediente</b> = precio pagado ÷ cantidad comprada ÷ rendimiento.", "<b>1. Net ingredient cost</b> = price paid ÷ quantity bought ÷ yield.", "<b>1. Nettokosten ingrediënt</b> = betaalde prijs ÷ gekochte hoeveelheid ÷ rendement.")}</p>
      <p>${L("<b>2. Costo de ingredientes del plato</b> = suma de (cantidad × costo neto) + % de varios.", "<b>2. Dish ingredient cost</b> = sum of (quantity × net cost) + sundries %.", "<b>2. Ingrediëntkosten gerecht</b> = som van (hoeveelheid × nettokosten) + % diversen.")}</p>
      <p>${L("<b>3. Mano de obra</b> = minutos del plato × costo por minuto de cocina.", "<b>3. Labour</b> = dish minutes × kitchen cost per minute.", "<b>3. Arbeid</b> = minuten van het gerecht × keukenkosten per minuut.")}</p>
      <p>${L("<b>4. Costo por ración</b> = (ingredientes + mano de obra) ÷ raciones.", "<b>4. Cost per portion</b> = (ingredients + labour) ÷ portions.", "<b>4. Kostprijs per portie</b> = (ingrediënten + arbeid) ÷ porties.")}</p>
      <p>${L("<b>5. Precio recomendado</b> = costo por ración ÷ (1 − margen) + IVA, redondeado hacia arriba.", "<b>5. Recommended price</b> = cost per portion ÷ (1 − margin) + VAT, rounded up.", "<b>5. Adviesprijs</b> = kostprijs per portie ÷ (1 − marge) + btw, naar boven afgerond.")}</p>
      <p>${L("<b>6. Beneficio</b> = precio de venta sin IVA − costo por ración. El IVA no es tuyo: se paga a Hacienda (Belastingdienst).", "<b>6. Profit</b> = selling price excl. VAT − cost per portion. VAT is not yours: it goes to the tax office (Belastingdienst).", "<b>6. Winst</b> = verkoopprijs excl. btw − kostprijs per portie. Btw is niet van jou: die gaat naar de Belastingdienst.")}</p>
      <p>${L("<b>7. Ingeniería de menú</b> (Kasavana-Smith): cada plato se clasifica por popularidad y margen de contribución en Estrella, Caballo, Enigma o Perro.", "<b>7. Menu engineering</b> (Kasavana-Smith): each dish is classed by popularity and contribution margin as Star, Plowhorse, Puzzle or Dog.", "<b>7. Menu-engineering</b> (Kasavana-Smith): elk gerecht wordt op populariteit en contributiemarge ingedeeld als Ster, Werkpaard, Puzzel of Hond.")}</p>
      <p>${L("<b>9. Análisis ABC</b>: los pocos ingredientes que suman el 80 % del gasto (clase A) son los que hay que controlar más.", "<b>9. ABC analysis</b>: the few ingredients that make up 80% of spend (class A) need the most control.", "<b>9. ABC-analyse</b>: de paar ingrediënten die 80% van de uitgaven vormen (klasse A) vragen de meeste controle.")}</p>
      <p>${L("<b>Semáforo:</b> verde si el margen real llega al objetivo, ámbar si está hasta 5 puntos por debajo y rojo si está más abajo.", "<b>Traffic light:</b> green if the actual margin reaches the target, amber up to 5 points below, red if lower.", "<b>Stoplicht:</b> groen als de werkelijke marge het doel haalt, oranje tot 5 punten eronder, rood als het lager is.")}</p>
    </details>`;

  const draw = () => {
    $("#lmin").hidden = cfg.laborMethod === "pct";
    $("#lpct").hidden = cfg.laborMethod !== "pct";
    $("#permin").innerHTML = `${L("Costo por minuto de cocina", "Kitchen cost per minute", "Keukenkosten per minuut")}: <b>${eur3(C.costPerMinute(cfg))}</b> (${eur(C.costPerMinute(cfg) * 60)} ${L("la hora productiva", "per productive hour", "per productief uur")}).`;
  };
  bind($("#cfg"), cfg, (k) => { if (k === "vatFood") data.dishes.forEach((d) => (d.vat = cfg.vatFood)); draw(); });
  draw();

  $("#xlsx").addEventListener("click", async () => {
    const b = $("#xlsx");
    b.disabled = true;
    try {
      const { buildWorkbook } = await import("./excel.js");
      const bytes = buildWorkbook(data, lang);
      download(`bar-buuf-keuken-${today()}.xlsx`, bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      toast(L("Excel descargado", "Excel downloaded", "Excel gedownload"));
    } catch (e) {
      console.error(e);
      toast(L("No se pudo crear el Excel.", "Could not create the Excel file.", "Kon het Excel-bestand niet maken."));
    }
    b.disabled = false;
  });
  if (cloud && $("#xlUrl")) {
    api("GET", null, "/api/excel-key").then(({ k }) => {
      $("#xlUrl").value = `${location.origin}/api/excel?k=${k}&lang=${lang}`;
    }).catch(() => { $("#xlUrl").value = L("Sin conexión: vuelve a intentarlo más tarde.", "Offline: try again later.", "Offline: probeer het later opnieuw."); });
    $("#xlCopy").addEventListener("click", async () => {
      const v = $("#xlUrl").value;
      if (!v.startsWith("http")) return;
      try { await navigator.clipboard.writeText(v); toast(L("Enlace copiado", "Link copied", "Link gekopieerd")); } catch { $("#xlUrl").select(); }
    });
  }
  $("#bk").addEventListener("click", () => download(`bar-buuf-copia-${today()}.json`, J(data), "application/json"));
  $("#restore").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.ingredients) || !Array.isArray(d.dishes)) throw 0;
      if (!confirm(L(`¿Sustituir todos los datos por la copia (${d.ingredients.length} ingredientes, ${d.dishes.length} platos)?`, `Replace all data with the backup (${d.ingredients.length} ingredients, ${d.dishes.length} dishes)?`, `Alle gegevens vervangen door de back-up (${d.ingredients.length} ingrediënten, ${d.dishes.length} gerechten)?`))) return;
      replaceAll(fix(d));
      toast(L("Copia restaurada", "Backup restored", "Back-up teruggezet"));
    } catch {
      toast(L("Ese archivo no es una copia válida de Bar Buuf.", "That file is not a valid Bar Buuf backup.", "Dat bestand is geen geldige Bar Buuf-back-up."));
    }
  });
  $("#seed").addEventListener("click", () => {
    if (!confirm(L("¿Añadir el plato de ejemplo (Tarta de queso) y sus ingredientes? Tus platos se mantienen.", "Add the example dish (cheesecake) and its ingredients? Your dishes are kept.", "Het voorbeeldgerecht (cheesecake) en de ingrediënten toevoegen? Je eigen gerechten blijven bestaan."))) return;
    const s = clone(SEED);
    s.ingredients.forEach((i) => { if (!data.ingredients.some((x) => x.id === i.id)) data.ingredients.push(i); });
    s.dishes.forEach((d) => { if (!data.dishes.some((x) => x.id === d.id)) data.dishes.push(d); });
    save(); render();
    toast(L("Plato de ejemplo añadido", "Example dish added", "Voorbeeldgerecht toegevoegd"));
  });
  $("#wipe").addEventListener("click", () => {
    if (!confirm(L("¿Borrar todos los ingredientes, platos, compras y recuentos para empezar de cero? Los ajustes se mantienen. Esto se borra en todos los dispositivos: descarga antes una copia si la quieres.", "Delete every ingredient, dish, purchase and stock count to start from scratch? Settings are kept. This is deleted on every device: download a backup first if you want one.", "Alle ingrediënten, gerechten, inkopen en tellingen verwijderen om opnieuw te beginnen? Instellingen blijven. Dit wordt op alle apparaten verwijderd: download eerst een back-up als je die wilt."))) return;
    data.ingredients = []; data.dishes = []; data.purchases = []; data.closings = [];
    data.config.demo = false;
    pruneTr();
    save(); render();
    toast(L("Listo: empieza creando tus ingredientes", "Done: start by creating your ingredients", "Klaar: begin met het aanmaken van je ingrediënten"));
  });
}
// Sustituye todos los datos (restaurar copia)
function replaceAll(d) {
  COLL.forEach((k) => (data[k] = d[k]));
  Object.keys(data.config).forEach((k) => delete data.config[k]);
  Object.assign(data.config, d.config);
  data.tr = { ...(d.tr || {}) };
  save();
  render();
}

function download(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ───────────────────────── Inicio ───────────────────────── */
mountLogos(document);
paintChrome();
setSync(isDirty() ? "saving" : "local");
render();
runReview();
pull();
if ("serviceWorker" in navigator && location.protocol === "https:") {
  const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js");
  // Versión nueva publicada: se recarga sola en cuanto nadie está escribiendo
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadSW || reloading) return;
    const tryReload = () => { if (isEditing() || typing() || isDirty()) return setTimeout(tryReload, 3000); reloading = true; location.reload(); };
    tryReload();
  });
}

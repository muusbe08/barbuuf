import { SEED } from "./seed.js";
import * as C from "./calc.js";
import * as V from "./charts.js";
import { t, tn, N, lang, setLang, LANGS, LOCALE, PS } from "./i18n.js";

/* ───────────────────────── Datos y guardado ───────────────────────── */
const LS = "barbuuf-data";
const LS_DIRTY = "barbuuf-dirty";
const LS_PIN = "barbuuf-pin";
const clone = (o) => JSON.parse(JSON.stringify(o));

function loadLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(LS));
    if (d && Array.isArray(d.ingredients) && Array.isArray(d.dishes)) return fix(d);
  } catch {}
  return fix(clone(SEED));
}
function fix(d) {
  d.config = { ...SEED.config, demo: false, ...(d.config || {}) };
  d.ingredients ||= [];
  d.dishes ||= [];
  d.purchases ||= [];
  d.closings ||= [];
  d.updatedAt ||= 0;
  return d;
}
let data = loadLocal();
let syncState = "local"; // ok | saving | offline | local | pin
let syncTimer = null;

function save() {
  data.updatedAt = Date.now();
  localStorage.setItem(LS, JSON.stringify(data));
  localStorage.setItem(LS_DIRTY, "1");
  setSync("saving");
  clearTimeout(syncTimer);
  syncTimer = setTimeout(push, 900);
}

const pin = () => localStorage.getItem(LS_PIN) || "";
async function api(method, body) {
  const r = await fetch("/api/data", {
    method,
    headers: { "Content-Type": "application/json", "x-pin": pin() },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) throw Object.assign(new Error("pin"), { pin: true });
  if (!r.ok) throw new Error("http " + r.status);
  return r.json();
}

async function push() {
  try {
    await api("PUT", { data });
    localStorage.removeItem(LS_DIRTY);
    setSync("ok");
  } catch (e) {
    setSync(e.pin ? "pin" : "offline");
  }
}

async function pull(first) {
  try {
    const { data: remote } = await api("GET");
    unlock();
    const dirty = localStorage.getItem(LS_DIRTY) === "1";
    if (!remote) {
      await push(); // primera vez: sube los datos de este teléfono
    } else if (!dirty || (remote.updatedAt || 0) > (data.updatedAt || 0)) {
      if (JSON.stringify(remote) !== JSON.stringify(data)) {
        data = fix(remote);
        localStorage.setItem(LS, JSON.stringify(data));
        localStorage.removeItem(LS_DIRTY);
        if (!isEditing()) render();
      }
      setSync("ok");
    } else {
      await push(); // hay cambios hechos sin conexión: se suben
    }
  } catch (e) {
    if (e.pin) {
      setSync("pin");
      askPin(pinTried);
    } else setSync(location.hostname === "127.0.0.1" || location.hostname === "localhost" ? "local" : "offline");
  }
}

// Pantalla de bloqueo: se pide el código una vez por teléfono
function askPin(wrong) {
  let box = $("#lock");
  if (!box) {
    box = document.createElement("div");
    box.id = "lock";
    document.body.appendChild(box);
  }
  const typed = $("#pinIn")?.value || "";
  box.innerHTML = `<form class="lock-card">
      ${logo(reduceMotion() ? "" : "drawing")}
      <h1>Bar Buuf</h1>
      <div class="lang lang-lock" role="group" aria-label="${t("Idioma")}">${langButtons()}</div>
      <p>${t("Escribe el código de la cocina para entrar en Keuken.")}</p>
      <input id="pinIn" type="password" autocomplete="current-password" autocapitalize="none" placeholder="${t("Código de acceso")}">
      <p id="pinErr" class="pin-err" hidden>${t("Código incorrecto. Inténtalo de nuevo.")}</p>
      <button class="btn primary block" type="submit">${t("Entrar")}</button></form>`;
  $("#pinIn").value = typed;
  box.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#pinIn").value.trim().toLowerCase();
    if (!v) return;
    localStorage.setItem(LS_PIN, v);
    pinTried = true;
    pull(true);
  });
  $("#pinErr").hidden = !wrong;
  setTimeout(() => $("#pinIn")?.focus(), 50);
}
let pinTried = false;
function unlock() {
  $("#lock")?.remove();
  pinTried = false;
}

const SYNC_TXT = {
  ok: N("Guardado"),
  saving: N("Guardando…"),
  offline: N("Sin conexión"),
  local: N("Solo en este equipo"),
  pin: N("Falta el código"),
};
function setSync(s) {
  syncState = s;
  const b = $("#sync");
  b.innerHTML = `<span>${t(SYNC_TXT[s])}</span>`;
  b.title = t("Estado de guardado") + ": " + t(SYNC_TXT[s]);
  b.setAttribute("aria-label", b.title);
  b.className = "sync " + s;
  b.classList.toggle("err", s === "offline" || s === "pin");
}
$("#sync").addEventListener("click", () => {
  if (syncState === "pin") return askPin();
  if (syncState === "offline") toast(t("Los cambios están guardados en este teléfono y se subirán al volver la conexión."));
  else if (syncState === "local") toast(t("Modo local: los datos se guardan solo en este equipo."));
  else toast(t("Todo está guardado en la nube."));
  pull();
});
window.addEventListener("online", () => pull());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && localStorage.getItem(LS_DIRTY) !== "1") pull();
});

/* ───────────────────────── Utilidades ───────────────────────── */
function $(s, el = document) { return el.querySelector(s); }
function $$(s, el = document) { return [...el.querySelectorAll(s)]; }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Formatos de número y moneda según el idioma elegido
const nf = (o) => new Intl.NumberFormat(LOCALE(), o);
const eur = (v) => nf({ style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);
const eur3 = (v) => nf({ style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(v || 0);
const eur0 = (v) => nf({ style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v || 0);
const pct = (v) => (Number.isFinite(v) ? nf({ maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v * 100) : "0") + PS();
const pct0 = (v) => (Number.isFinite(v) ? Math.round(v * 100) : 0) + PS();
// Número escrito por el usuario (coma decimal en español y neerlandés)
const numTxt = (v) => (v === null || v === undefined || v === "" ? "" : lang === "en" ? String(v) : String(v).replace(".", ","));
const pc = (v) => numTxt(v) + PS(); // 9 → «9 %» / «9%»
const signEur = (v) => (v > 0.004 ? "+" : "") + eur(v);
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const byName = (a, b) => (a.name || "").localeCompare(b.name || "", LOCALE());
const ingMap = () => Object.fromEntries(data.ingredients.map((i) => [i.id, i]));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Logo: la barra del bar sobre dos cuencos (la «uu» de Buuf). En línea para poder animarlo.
const logo = (cls = "") => `<svg class="logo ${cls}" viewBox="0 0 512 512" aria-hidden="true"><rect class="lg-bg" width="512" height="512" rx="112"/>
  <g transform="translate(0 11)"><path class="lg-bar" d="M120 160H392"/><path class="lg-u" d="M142 216V286A44 44 0 0 0 230 286V216"/><path class="lg-u" d="M282 216V286A44 44 0 0 0 370 286V216"/></g></svg>`;

// Cifras que cuentan hasta su valor (solo la primera vez que se abre una pantalla)
function countUp(root) {
  if (reduceMotion()) return;
  $$("[data-count]", root).forEach((el) => {
    const to = +el.dataset.count, fmt = COUNT_FMT[el.dataset.fmt] || ((v) => v);
    const t0 = performance.now(), dur = 900;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = fmt(to * e);
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = fmt(0);
    requestAnimationFrame(step);
  });
}

let toastT;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove("show"), 2800);
}

// Agrupa por un campo; los nombres de grupo conocidos (categorías del ejemplo, ubicaciones) se traducen
function groupBy(list, key, empty = t("Sin categoría")) {
  const g = new Map();
  list.forEach((x) => {
    const k = (x[key] || "").trim() ? t(x[key].trim()) : empty;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(x);
  });
  return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], LOCALE()));
}
const cats = (list) => [...new Set(list.map((x) => (x.cat || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, LOCALE()));
const datalist = (id, list) => `<datalist id="${id}">${list.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;
// Categorías de los datos de ejemplo: se muestran traducidas
N("Aceites"); N("Arroces"); N("Bebidas"); N("Carnes"); N("Elaboraciones"); N("Entrantes"); N("Especias"); N("Frutas");
N("Lácteos y huevos"); N("Panadería"); N("Pescados"); N("Postres"); N("Principales"); N("Secos"); N("Verduras");

// Los 14 alérgenos de declaración obligatoria en la UE (Reglamento 1169/2011)
const ALLERGENS = [["gluten", N("Gluten")], ["crustaceos", N("Crustáceos")], ["huevo", N("Huevo")], ["pescado", N("Pescado")], ["cacahuete", N("Cacahuete")], ["soja", N("Soja")], ["lacteos", N("Lácteos")], ["frutos", N("Frutos de cáscara")], ["apio", N("Apio")], ["mostaza", N("Mostaza")], ["sesamo", N("Sésamo")], ["sulfitos", N("Sulfitos")], ["altramuz", N("Altramuces")], ["moluscos", N("Moluscos")]];
const ALG = Object.fromEntries(ALLERGENS);
const algName = (k) => t(ALG[k] || k);
const dishAllergens = (d) => { const m = ingMap(); return [...new Set((d.lines || []).flatMap((l) => m[l.ing]?.allergens || []))].sort((a, b) => ALLERGENS.findIndex((x) => x[0] === a) - ALLERGENS.findIndex((x) => x[0] === b)); };
const algChips = (list) => list.length ? list.map((a) => `<span class="alg">${esc(algName(a))}</span>`).join("") : `<span class="muted small">${t("Sin alérgenos declarados en sus ingredientes.")}</span>`;

// Campos editables: data-k="campo" data-t="num|opt|text"
function bind(root, obj, onChange) {
  root.addEventListener("input", (e) => {
    const el = e.target.closest("[data-k]");
    if (!el || el.closest("[data-skip]")) return;
    const k = el.dataset.k, ty = el.dataset.t || "text";
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (ty === "num") v = C.num(v);
    if (ty === "opt") v = String(v).trim() === "" ? null : C.num(v);
    obj[k] = v;
    save();
    onChange?.(k);
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-seg]");
    if (!b) return;
    const k = b.dataset.seg;
    let v = b.dataset.val;
    if (b.dataset.t === "num") v = C.num(v);
    obj[k] = v;
    $$(`[data-seg="${k}"]`, root).forEach((x) => x.classList.toggle("on", x === b));
    save();
    onChange?.(k);
  });
}
const seg = (k, cur, opts, ty = "") =>
  `<div class="seg">${opts.map(([v, l]) => `<button type="button" data-seg="${k}" data-val="${v}" ${ty ? `data-t="${ty}"` : ""} class="${String(cur) === String(v) ? "on" : ""}">${l}</button>`).join("")}</div>`;
const field = (label, input, help = "") => `<label class="f"><span>${label}</span>${input}${help ? `<em>${help}</em>` : ""}</label>`;
const inNum = (k, v, suf = "", ph = "", ty = "num") =>
  `<div class="suffix"><input data-k="${k}" data-t="${ty}" inputmode="decimal" autocomplete="off" value="${esc(numTxt(v))}" placeholder="${esc(ph)}">${suf ? `<b>${suf}</b>` : ""}</div>`;
const inTxt = (k, v, ph = "", list = "") =>
  `<input data-k="${k}" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off" ${list ? `list="${list}"` : ""}>`;

/* ───────────────────────── Idioma ───────────────────────── */
const langButtons = () => LANGS.map(([k, short, name]) => `<button type="button" data-lang="${k}" title="${name}" aria-label="${name}" aria-pressed="${k === lang}" class="${k === lang ? "on" : ""}">${short}</button>`).join("");
// Textos fijos de index.html (cabecera y navegación)
const NAV = { platos: N("Platos"), ingredientes: N("Ingredientes"), escandallo: N("Escandallo"), ajustes: N("Ajustes") };
N("Escandallo (menú)");
function applyStatic() {
  $("#langSw").innerHTML = langButtons();
  $("#langSw").setAttribute("aria-label", t("Idioma"));
  $$(".tabs a").forEach((a) => { a.querySelector("span").textContent = a.dataset.tab === "escandallo" && lang !== "es" ? t("Escandallo (menú)") : t(NAV[a.dataset.tab]); });
  $(".tabs").setAttribute("aria-label", t("Secciones"));
  $(".brand small").textContent = t("Keuken, Ámsterdam");
  $(".brand").setAttribute("aria-label", t("Bar Buuf, ir a los platos"));
  document.title = "Bar Buuf · Keuken";
  setSync(syncState);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]");
  if (!b || b.dataset.lang === lang) return;
  setLang(b.dataset.lang);
  applyStatic();
  if ($("#lock")) askPin(false);
  const y = scrollY;
  current = { page: "", id: "" }; // redibuja la pantalla entera con el idioma nuevo
  render();
  scrollTo(0, y);
});

/* ───────────────────────── Router ───────────────────────── */
const view = $("#view");
let current = { page: "", id: "" };
let cleanup = null;
const isEditing = () => ["plato", "ing", "ajustes"].includes(current.page);

function render() {
  cleanup?.();
  cleanup = null;
  const ROUTES = { platos: vPlatos, plato: vPlato, ingredientes: vIngredientes, ing: vIng, escandallo: vEscandallo, ajustes: vAjustes };
  let [page = "platos", id = ""] = location.hash.replace(/^#\/?/, "").split("/");
  if (!ROUTES[page]) { page = "platos"; id = ""; history.replaceState(null, "", "#/platos"); }
  const prev = current;
  current = { page, id: decodeURIComponent(id) };
  const tab = { plato: "platos", ing: "ingredientes" }[page] || page;
  $$(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  const fn = ROUTES[page];
  // Pantalla nueva (no un redibujado por un dato que cambia): entra con movimiento y las gráficas crecen
  const fresh = prev.page !== page || prev.id !== current.id;
  view.classList.toggle("anim", fresh && !reduceMotion());
  fn(current.id);
  if (fresh) {
    window.scrollTo(0, 0);
    if (!reduceMotion()) { view.classList.remove("view-in"); void view.offsetWidth; view.classList.add("view-in"); }
    countUp(view);
    clearTimeout(animT);
    animT = setTimeout(() => view.classList.remove("anim"), 1600);
  }
}
let animT;
window.addEventListener("hashchange", render);
const go = (h) => (location.hash = h);

/* ───────────────────────── Fechas, unidades y aviso de ejemplo ───────────────────────── */
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => new Date(d + (String(d).length === 10 ? "T12:00:00" : "")).toLocaleDateString(LOCALE(), { day: "numeric", month: "short", year: "numeric" });
const shortDate = (dt) => dt.toLocaleDateString(LOCALE(), { day: "numeric", month: "short" });
// Unidades: kg y l son iguales en los tres idiomas; «ud» cambia
const unitTxt = (u) => (u === "ud" ? t("ud") : u);
const smallU = (u) => unitTxt(C.smallUnit(u));
const COUNT_FMT = { eur0: (v) => eur0(v), pct: (v) => pct(v), int: (v) => String(Math.round(v)) };

function demoBanner() {
  return data.config.demo ? `<div class="banner"><div><b>${t("Estás viendo datos de ejemplo.")}</b> ${t("Cambia ingredientes, recetas y ventas por los de Bar Buuf, o empieza de cero en Ajustes.")}</div><button class="btn small" id="demoOk">${t("Entendido")}</button></div>` : "";
}
function wireDemo() {
  $("#demoOk")?.addEventListener("click", () => { data.config.demo = false; save(); render(); });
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

/* ───────────────────────── Platos ───────────────────────── */
let platoQuery = "";
function vPlatos() {
  view.innerHTML = `
    ${demoBanner()}
    <h1>${t("Platos y recetas")}</h1>
    <p class="lead">${t("Toca un plato para ver su receta, el costo por ración, el precio que deberías cobrar y lo que ganas.")}</p>
    <div class="toolbar"><input type="search" id="q" placeholder="${t("Buscar plato…")}" value="${esc(platoQuery)}"><button class="btn primary" id="add">＋ ${t("Nuevo")}</button></div>
    <div id="res"></div>`;
  const draw = () => {
    const q = platoQuery.toLowerCase();
    const list = data.dishes.filter((d) => !q || (d.name + " " + d.cat).toLowerCase().includes(q)).sort(byName);
    $("#res").innerHTML = list.length
      ? groupBy(list, "cat").map(([cat, ds]) => `<div class="cat-h">${esc(cat)}</div><div class="list">${ds.map((d) => {
          const c = C.calcDish(d, data);
          return `<a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span>
            <div class="grow"><div class="t">${esc(d.name || t("(sin nombre)"))}</div>
            <div class="s">${c.status === "empty" ? t("Falta añadir ingredientes") : t("Costo/ración {c}, venta {s}", { c: eur(c.costPP), s: eur(c.sale) })}</div></div>
            <div class="v">${c.status === "empty" ? `<span class="pill empty">${t("Sin receta")}</span>` : `<b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span>`}</div></a>`;
        }).join("")}</div>`).join("")
      : `<div class="empty-state"><b>${q ? t("No se encontró ningún plato") : t("Todavía no hay platos")}</b>${q ? "" : t("Pulsa «＋ Nuevo» para crear el primero.")}</div>`;
  };
  wireDemo();
  $("#q").addEventListener("input", (e) => { platoQuery = e.target.value; draw(); });
  $("#add").addEventListener("click", () => {
    const d = { id: uid("d"), name: "", cat: "", portions: 1, minutes: 0, margin: null, vat: data.config.vatFood, menuPrice: null, sold: null, lines: [] };
    data.dishes.push(d);
    save();
    go("#/plato/" + d.id);
    setTimeout(() => $("[data-k=name]")?.focus(), 50);
  });
  draw();
}

function ingOptions(sel, withNew = true) {
  const groups = groupBy([...data.ingredients].sort(byName), "cat");
  return `<option value="" ${sel ? "" : "selected"} disabled>${t("Elige ingrediente…")}</option>` +
    groups.map(([cat, is]) => `<optgroup label="${esc(cat)}">${is.map((i) => `<option value="${i.id}" ${i.id === sel ? "selected" : ""}>${esc(i.name || t("(sin nombre)"))}</option>`).join("")}</optgroup>`).join("") +
    (withNew ? `<option value="__new">＋ ${t("Crear ingrediente nuevo…")}</option>` : "");
}

function vPlato(id) {
  const d = data.dishes.find((x) => x.id === id);
  if (!d) return go("#/platos");
  const cfg = data.config;
  d.lines ||= [];
  view.innerHTML = `
    <a class="back" href="#/platos">‹ ${t("Platos")}</a>
    <div class="card" id="head">
      ${field(t("Nombre del plato"), inTxt("name", d.name, t("Ej.: Bitterballen")))}
      ${field(t("Categoría"), inTxt("cat", d.cat, t("Ej.: Entrantes, Principales, Postres, Bebidas"), "dcats"))}${datalist("dcats", cats(data.dishes))}
      <div class="grid2">
        ${field(t("Raciones que salen"), inNum("portions", d.portions, t("rac.")), t("1 si es un plato individual."))}
        ${field(t("Minutos de trabajo"), inNum("minutes", d.minutes, "min"), t("Preparar, cocinar y emplatar."))}
      </div>
      ${field(t("IVA (BTW) de este plato"), seg("vat", d.vat ?? cfg.vatFood, [[cfg.vatFood, t("{v} comida / sin alcohol", { v: pc(cfg.vatFood) })], [cfg.vatAlcohol, t("{v} con alcohol", { v: pc(cfg.vatAlcohol) })]], "num"))}
      <div class="f"><span class="lbl">${t("Alérgenos (según sus ingredientes)")}</span><div class="algs" id="allg"></div></div>
    </div>

    <h2>${t("Receta: ingredientes y cantidades")}</h2>
    <div class="card">
      <p class="small muted" style="margin:0 0 4px">${t("Cantidad {b}limpia{/b} que lleva la receta completa (en g, ml o unidades). Las mermas ya se cuentan en el ingrediente.", { b: "<b>", "/b": "</b>" })}</p>
      <div id="lines"></div>
      <button class="btn block" id="addLine" style="margin-top:10px">＋ ${t("Añadir ingrediente")}</button>
    </div>

    <h2>${t("Costo de producción")}</h2>
    <div class="card" id="cost"></div>

    <h2>${t("Precio de venta")}</h2>
    <div class="card" id="price">
      ${field(t("Margen de beneficio para este plato"), inNum("margin", d.margin, "%", t("{v} (general)", { v: numTxt(cfg.margin) }), "opt"), t("Déjalo vacío para usar el margen general ({v}). Es el % del precio sin IVA que te queda después de pagar ingredientes y cocina.", { v: pc(cfg.margin) }))}
      <div id="rec"></div>
      <div class="row price-row">
        <div class="grow">${field(t("Precio en carta (IVA incluido)"), inNum("menuPrice", d.menuPrice, "€", t("Vacío = recomendado"), "opt"))}</div>
        <button class="btn dark" id="useRec">${t("Usar recomendado")}</button>
      </div>
    </div>

    <h2>${t("Rentabilidad")}</h2>
    <div class="card" id="profit"></div>
    ${V.card({ id: "chSplit", title: t("Reparto del precio de una ración"), sub: t("Qué parte del precio con IVA se va a cada cosa.") })}

    <div class="card">
      ${field(t("Raciones vendidas al mes (opcional)"), inNum("sold", d.sold, t("rac."), t("Ej.: 120"), "opt"), t("Para calcular cuánto dinero entra y se gasta al mes con este plato."))}
      <div id="monthly"></div>
    </div>

    <div class="actions"><button class="btn" id="print">${t("Imprimir ficha técnica")}</button><button class="btn" id="dup">${t("Duplicar plato")}</button><button class="btn danger" id="del">${t("Eliminar plato")}</button></div>`;

  const drawLines = () => {
    const map = ingMap();
    $("#lines").innerHTML = d.lines.length
      ? d.lines.map((l, i) => {
          const ing = map[l.ing];
          return `<div class="line" data-i="${i}">
            <select data-line="ing">${ingOptions(l.ing)}</select>
            <div class="suffix"><input data-line="q" inputmode="decimal" autocomplete="off" value="${esc(numTxt(l.q))}" placeholder="0"><b>${ing ? smallU(ing.unit) : ""}</b></div>
            <button class="icon-btn" data-line="del" title="${t("Quitar")}" aria-label="${t("Quitar")}">✕</button>
            <div class="meta"><span></span><b></b></div><div class="bar"><i></i></div></div>`;
        }).join("")
      : `<div class="empty-state" style="padding:14px">${data.ingredients.length ? t("Añade los ingredientes que lleva este plato.") : t("Primero registra tus ingredientes en {link}.", { link: `<a href="#/ingredientes">${t("Ingredientes")}</a>` })}</div>`;
  };

  const drawCalc = () => {
    const c = C.calcDish(d, data);
    // detalle de cada línea
    $$("#lines .line").forEach((el, i) => {
      const l = c.lines[i];
      if (!l) return;
      const ing = l.ingObj;
      el.querySelector(".meta span").textContent = ing ? t("{c}/{u} neto, {p} del costo", { c: eur3(C.netCost(ing)), u: unitTxt(ing.unit), p: pct(l.pct) }) : t("Elige un ingrediente");
      el.querySelector(".meta b").textContent = eur(l.cost);
      el.querySelector(".bar i").style.width = Math.round(l.pct * 100) + "%";
    });
    const laborTxt = cfg.laborMethod === "pct" ? t("{v} sobre ingredientes", { v: pc(cfg.laborPct) }) : `${numTxt(d.minutes || 0)} min × ${eur3(c.perMin)}/min`;
    $("#cost").innerHTML = `<table class="sum">
      <tr><td>${t("Ingredientes")}</td><td>${eur(c.sub)}</td></tr>
      <tr class="sub"><td>+ ${t("Varios y condimentos ({v})", { v: pc(cfg.misc) })}</td><td>${eur(c.misc)}</td></tr>
      <tr class="tot"><td>${t("Costo de ingredientes")}</td><td>${eur(c.ingredients)}</td></tr>
      <tr><td>+ ${t("Mano de obra")} <span class="muted small">(${laborTxt})</span></td><td>${eur(c.labor)}</td></tr>
      <tr class="tot"><td>${t("Costo total de la receta")}</td><td>${eur(c.total)}</td></tr>
      <tr class="sub"><td>÷ ${tn(c.portions, "{n} ración", "{n} raciones", { n: numTxt(c.portions) })}</td><td></td></tr>
      <tr class="hl"><td>${t("Costo por ración")}</td><td>${eur(c.costPP)}</td></tr>
      <tr class="sub"><td>${t("de ingredientes / de mano de obra")}</td><td>${eur(c.ingPP)} / ${eur(c.laborPP)}</td></tr>
    </table>`;
    $("#rec").innerHTML = `<table class="sum">
      <tr><td>${t("Costo por ración")}</td><td>${eur(c.costPP)}</td></tr>
      <tr><td>${t("Precio sin IVA con {m} de margen", { m: pct(c.margin) })}</td><td>${eur(c.recNet)}</td></tr>
      <tr class="sub"><td>+ ${t("IVA {v}", { v: pc(c.vatPct) })}</td><td>${eur(c.recGross - c.recNet)}</td></tr>
      <tr class="hl"><td>${t("Precio recomendado, IVA incluido")}</td><td>${eur(c.recommended)}</td></tr>
      ${C.num(cfg.rounding) > 0 ? `<tr class="sub"><td colspan="2">${t("Redondeado hacia arriba a múltiplos de {r} (sin redondear: {g}).", { r: eur(C.num(cfg.rounding)), g: eur(c.recGross) })}</td></tr>` : ""}
    </table>`;
    const st = c.status === "empty" ? "" : c.status;
    let verdict;
    if (c.status === "empty") verdict = `<div class="note info">${t("Añade ingredientes a la receta para ver la rentabilidad.")}</div>`;
    else if (c.status === "ok") verdict = `<div class="note ok"><b>${t("Buen precio.")}</b> ${t("Ganas {p} por ración ({m} del precio sin IVA).", { p: `<b>${eur(c.profit)}</b>`, m: pct(c.realMargin) })}</div>`;
    else if (c.status === "warn") verdict = `<div class="note warn"><b>${t("Margen justo.")}</b> ${t("Está un poco por debajo del objetivo ({m}). Para alcanzarlo cobra {r}.", { m: pct(c.margin), r: eur(c.recommended) })}</div>`;
    else verdict = `<div class="note bad"><b>${t("Poco rentable.")}</b> ${t("El margen es {r} y el objetivo {m}.", { r: pct(c.realMargin), m: pct(c.margin) })} ${c.profit < 0 ? `<b>${t("Estás perdiendo dinero con este plato.")}</b> ` : ""}${t("Sube el precio a {r} o abarata la receta.", { r: eur(c.recommended) })}</div>`;
    const fcCls = c.foodCost * 100 <= C.num(cfg.foodCostTarget) ? "ok" : c.foodCost * 100 <= C.num(cfg.foodCostTarget) + 5 ? "warn" : "bad";
    $("#profit").innerHTML = `
      <div class="big3">
        <div><small>${t("Precio de venta")}</small><b>${eur(c.sale)}</b></div>
        <div><small>${t("Costo ración")}</small><b>${eur(c.costPP)}</b></div>
        <div class="${st}"><small>${t("Ganas")}</small><b>${signEur(c.profit)}</b></div>
      </div>
      <table class="sum" style="margin-top:10px">
        <tr><td>${c.hasMenu ? t("Precio de venta (carta), IVA incl.") : t("Precio de venta (recomendado), IVA incl.")}</td><td>${eur(c.sale)}</td></tr>
        <tr class="sub"><td>− ${t("IVA {v} (es de Hacienda, no tuyo)", { v: pc(c.vatPct) })}</td><td>${eur(c.vatAmount)}</td></tr>
        <tr class="tot"><td>${t("Precio sin IVA (lo que entra de verdad)")}</td><td>${eur(c.saleNet)}</td></tr>
        <tr><td>− ${t("Costo de producción")}</td><td>${eur(c.costPP)}</td></tr>
        <tr class="hl"><td>${t("Beneficio por ración")}</td><td>${eur(c.profit)}</td></tr>
        <tr><td>${t("Margen real")}</td><td><span class="pill ${c.status}">${pct(c.realMargin)}</span></td></tr>
        <tr><td>Food cost <span class="muted small">(${t("ingredientes ÷ precio sin IVA, objetivo ≤ {t}", { t: pc(cfg.foodCostTarget) })})</span></td><td><span class="pill ${fcCls}">${pct(c.foodCost)}</span></td></tr>
        ${c.hasMenu ? `<tr><td>${t("Diferencia con el recomendado")}</td><td>${signEur(c.diff)}</td></tr>` : ""}
      </table>${verdict}`;
    $("#allg").innerHTML = algChips(dishAllergens(d));
    V.stack($("#chSplit"), {
      parts: [{ label: t("Ingredientes"), value: c.ingPP }, { label: t("Mano de obra"), value: c.laborPP }, { label: t("Beneficio"), value: Math.max(0, c.profit) }, { label: t("IVA"), value: c.vatAmount }],
      fmt: eur, total: c.profit < 0 ? undefined : c.sale,
    });
    const q = C.num(d.sold);
    $("#monthly").innerHTML = q > 0 ? `<table class="sum">
        <tr><td>${t("Ventas al mes (IVA incl.)")}</td><td>${eur(c.sale * q)}</td></tr>
        <tr><td>${t("Gasto en ingredientes")}</td><td>${eur(c.ingPP * q)}</td></tr>
        <tr><td>${t("Mano de obra")}</td><td>${eur(c.laborPP * q)}</td></tr>
        <tr><td>${t("IVA a pagar")}</td><td>${eur(c.vatAmount * q)}</td></tr>
        <tr class="hl"><td>${t("Beneficio al mes")}</td><td>${eur(c.profit * q)}</td></tr></table>` : "";
  };

  bind($("#head"), d, drawCalc);
  bind($("#price"), d, drawCalc);
  bind($("#monthly").parentElement, d, drawCalc);

  const lines = $("#lines");
  lines.addEventListener("input", (e) => {
    const el = e.target.closest("[data-line=q]");
    if (!el) return;
    d.lines[+el.closest(".line").dataset.i].q = C.num(el.value);
    save();
    drawCalc();
  });
  lines.addEventListener("change", (e) => {
    const el = e.target.closest("[data-line=ing]");
    if (!el) return;
    const i = +el.closest(".line").dataset.i;
    if (el.value === "__new") {
      const ing = newIngredient();
      d.lines[i].ing = ing.id;
      save();
      returnTo = "#/plato/" + d.id;
      go("#/ing/" + ing.id);
      setTimeout(() => $("[data-k=name]")?.focus(), 50);
      return;
    }
    d.lines[i].ing = el.value;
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
    d.lines.push({ ing: "", q: null });
    save();
    drawLines();
    drawCalc();
    const sel = $$("#lines select").pop();
    sel?.focus();
    sel?.showPicker?.();
  });
  $("#useRec").addEventListener("click", () => {
    const c = C.calcDish(d, data);
    d.menuPrice = c.recommended;
    $("[data-k=menuPrice]").value = numTxt(c.recommended.toFixed(2));
    save();
    drawCalc();
    toast(t("Precio en carta: {p}", { p: eur(c.recommended) }));
  });
  $("#print").addEventListener("click", () => window.print());
  V.wireCards(view);
  $("#dup").addEventListener("click", () => {
    const copy = { ...clone(d), id: uid("d"), name: t("{name} (copia)", { name: d.name || t("Plato") }) };
    data.dishes.push(copy);
    save();
    go("#/plato/" + copy.id);
    toast(t("Plato duplicado"));
  });
  $("#del").addEventListener("click", () => {
    if (!confirm(t("¿Eliminar el plato «{name}»? No se puede deshacer.", { name: d.name || t("sin nombre") }))) return;
    data.dishes = data.dishes.filter((x) => x !== d);
    save();
    go("#/platos");
    toast(t("Plato eliminado"));
  });

  cleanup = () => {
    // Quitar líneas vacías y platos nuevos que se quedaron sin nada
    let changed = false;
    const before = d.lines.length;
    d.lines = d.lines.filter((l) => l.ing);
    if (before !== d.lines.length) changed = true;
    if (!d.name.trim() && !d.lines.length) { data.dishes = data.dishes.filter((x) => x !== d); changed = true; }
    else if (!d.name.trim()) { d.name = t("Plato sin nombre"); changed = true; }
    if (changed) save();
  };

  drawLines();
  drawCalc();
}

/* ───────────────────────── Ingredientes ───────────────────────── */
let ingQuery = "";
let returnTo = "";
function newIngredient() {
  const ing = { id: uid("i"), name: "", cat: "", prov: "", fmt: "", price: null, qty: 1, unit: "kg", yld: 100, vat: data.config.vatFood, incVat: false, stock: 0, par: 0, loc: "", allergens: [], hist: [] };
  data.ingredients.push(ing);
  return ing;
}
const usedIn = (id) => data.dishes.filter((d) => (d.lines || []).some((l) => l.ing === id));

function vIngredientes() {
  view.innerHTML = `
    <h1>${t("Ingredientes")}</h1>
    <p class="lead">${t("Registra lo que compras: nombre, cantidad comprada y precio. Si cambias un precio, todos los platos se recalculan solos.")}</p>
    <div class="toolbar"><input type="search" id="q" placeholder="${t("Buscar ingrediente o proveedor…")}" value="${esc(ingQuery)}"><button class="btn primary" id="add">＋ ${t("Nuevo")}</button></div>
    <div id="res"></div>`;
  const draw = () => {
    const q = ingQuery.toLowerCase();
    const list = data.ingredients.filter((i) => !q || [i.name, i.cat, i.prov].join(" ").toLowerCase().includes(q)).sort(byName);
    $("#res").innerHTML = list.length
      ? groupBy(list, "cat").map(([cat, is]) => `<div class="cat-h">${esc(cat)}</div><div class="list">${is.map((i) => {
          const n = usedIn(i.id).length;
          const buy = t("{q} {u} por {p}", { q: esc(numTxt(i.qty)), u: esc(unitTxt(i.unit)), p: eur(C.num(i.price)) }) + (i.incVat ? " " + t("(IVA incl.)") : "") + (i.prov ? ", " + esc(i.prov) : "");
          return `<a class="item" href="#/ing/${i.id}"><div class="grow"><div class="t">${esc(i.name || t("(sin nombre)"))}</div>
            <div class="s">${buy}</div></div>
            <div class="v"><b>${eur3(C.netCost(i))}<span class="small muted">/${esc(unitTxt(i.unit))}</span></b><span class="small muted">${n ? tn(n, "en {n} plato", "en {n} platos") : t("sin usar")}</span></div></a>`;
        }).join("")}</div>`).join("")
      : `<div class="empty-state"><b>${q ? t("No se encontró ningún ingrediente") : t("Todavía no hay ingredientes")}</b>${q ? "" : t("Pulsa «＋ Nuevo» para registrar el primero.")}</div>`;
  };
  $("#q").addEventListener("input", (e) => { ingQuery = e.target.value; draw(); });
  $("#add").addEventListener("click", () => {
    const ing = newIngredient();
    save();
    returnTo = "";
    go("#/ing/" + ing.id);
    setTimeout(() => $("[data-k=name]")?.focus(), 50);
  });
  draw();
}

function vIng(id) {
  const i = data.ingredients.find((x) => x.id === id);
  if (!i) return go("#/ingredientes");
  const cfg = data.config;
  const back = returnTo || "#/ingredientes";
  const U = (cls) => `<span class="${cls}">${esc(unitTxt(i.unit))}</span>`;
  view.innerHTML = `
    <a class="back" href="${back}">‹ ${returnTo ? t("Volver al plato") : t("Ingredientes")}</a>
    <div class="card" id="form">
      ${field(t("Nombre del ingrediente"), inTxt("name", i.name, t("Ej.: Gouda joven")))}
      <div class="grid2">
        ${field(t("Categoría"), inTxt("cat", i.cat, t("Ej.: Lácteos"), "icats"))}
        ${field(t("Proveedor"), inTxt("prov", i.prov, t("Ej.: Sligro"), "iprovs"))}
      </div>${datalist("icats", cats(data.ingredients))}${datalist("iprovs", [...new Set(data.ingredients.map((x) => x.prov).filter(Boolean))])}
      ${field(t("Formato de compra (opcional)"), inTxt("fmt", i.fmt, t("Ej.: Saco 10 kg, Caja 12 ud")))}
      <h2 style="margin-top:6px">${t("Compra")}</h2>
      ${field(t("Unidad"), seg("unit", i.unit, [["kg", "kg"], ["l", t("litros")], ["ud", t("unidades")]]))}
      <div class="grid2">
        ${field(t("Cantidad comprada"), inNum("qty", i.qty, U("uu")), t("Ej.: 0,5 kg = 500 g"))}
        ${field(t("Precio pagado"), inNum("price", i.price, "€"))}
      </div>
      <label class="check"><input type="checkbox" data-k="incVat" ${i.incVat ? "checked" : ""}> ${t("El precio que puse incluye IVA")}</label>
      <div id="vatbox" ${i.incVat ? "" : "hidden"}>${field(t("IVA del ingrediente"), seg("vat", i.vat ?? cfg.vatFood, [[cfg.vatFood, pc(cfg.vatFood)], [cfg.vatAlcohol, pc(cfg.vatAlcohol)]], "num"), t("Se quita para calcular el costo real (el IVA de las compras lo recuperas)."))}</div>
      ${field(t("Rendimiento (parte aprovechable)"), inNum("yld", i.yld, "%", "100"), t("Lo que queda tras limpiar, pelar o cocinar. Ej.: patata pelada 80 %, pescado entero 50 %, aceite 100 %."))}
    </div>
    <div class="card" id="out"></div>
    <h2>${t("Alérgenos")}</h2>
    <div class="card"><p class="small muted" style="margin-top:0">${t("Marca los que contiene. Los platos que lo usan los muestran solos.")}</p><div class="algs pick" id="algp">${ALLERGENS.map(([k]) => `<button type="button" class="alg ${(i.allergens || []).includes(k) ? "on" : ""}" data-alg="${k}" aria-pressed="${(i.allergens || []).includes(k)}">${esc(algName(k))}</button>`).join("")}</div></div>
    <h2>${t("Historial de precios")}</h2>
    ${V.card({ id: "chHist", title: t("Evolución del precio"), sub: t("€ por {u} sin IVA. Se guarda un punto cada vez que cambia el precio.", { u: esc(unitTxt(i.unit)) }) })}
    <div id="used"></div>
    <div class="actions"><button class="btn danger" id="del">${t("Eliminar ingrediente")}</button></div>`;

  const draw = () => {
    const up = C.unitPrice(i), net = C.netCost(i), u = unitTxt(i.unit);
    const per100 = i.unit === "ud" ? "" : ", " + t("{c} por 100 {su}", { c: eur3(net / 10), su: smallU(i.unit) });
    $$(".uu").forEach((x) => (x.textContent = u));
    const h = [...(i.hist || [])];
    const cur = Math.round(C.unitPrice(i) * 10000) / 10000;
    if (cur > 0 && (!h.length || Math.abs(h.at(-1).p - cur) > 0.0001)) h.push({ d: today(), p: cur, now: true });
    if (!h.length) $("#chHist .chart-body").innerHTML = `<p class="viz-empty">${t("Pon el precio pagado para empezar el historial.")}</p>`;
    else V.line($("#chHist"), {
      series: [{ name: t("Precio"), points: h.map((x) => ({ x: new Date(x.d + "T12:00:00"), y: x.p })) }],
      fmtY: eur3, fmtX: shortDate,
      tableHead: [t("Fecha"), t("€/{u} sin IVA", { u }), t("Cambio")],
      tableRows: h.map((x, k) => [fmtDate(x.d) + (x.now ? " " + t("(actual)") : ""), eur3(x.p), k ? `${x.p / h[k - 1].p - 1 >= 0 ? "+" : ""}${pct(x.p / h[k - 1].p - 1)}` : "—"]),
    });
    $("#vatbox").hidden = !i.incVat;
    $("#out").innerHTML = `<table class="sum">
      <tr><td>${t("Precio por {u} (sin IVA)", { u })}</td><td>${eur3(up)}</td></tr>
      <tr class="sub"><td>÷ ${t("rendimiento {v}", { v: pc(i.yld || 100) })}</td><td></td></tr>
      <tr class="hl"><td>${t("Costo neto por {u}", { u })}</td><td>${eur3(net)}</td></tr>
      <tr class="sub"><td colspan="2">${t("Lo que cuesta de verdad cada {u} aprovechable", { u })}${per100}.</td></tr></table>`;
    const us = usedIn(i.id);
    $("#used").innerHTML = us.length ? `<h2>${tn(us.length, "Se usa en {n} plato", "Se usa en {n} platos")}</h2><div class="list">${us.map((d) => {
      const c = C.calcDish(d, data);
      return `<a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span><div class="grow"><div class="t">${esc(d.name)}</div><div class="s">${t("Costo/ración {c}", { c: eur(c.costPP) })}</div></div><div class="v"><b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span></div></a>`;
    }).join("")}</div>` : "";
  };
  bind($("#form"), i, draw);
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
    const us = usedIn(i.id);
    const msg = us.length
      ? t("«{name}» se usa en {n} plato(s): {list}.", { name: i.name, n: us.length, list: us.map((d) => d.name).join(", ") }) + "\n" + t("¿Eliminarlo y quitarlo de esas recetas?")
      : t("¿Eliminar «{name}»?", { name: i.name || t("sin nombre") });
    if (!confirm(msg)) return;
    data.ingredients = data.ingredients.filter((x) => x !== i);
    data.dishes.forEach((d) => (d.lines = (d.lines || []).filter((l) => l.ing !== i.id)));
    save();
    returnTo = "";
    go("#/ingredientes");
    toast(t("Ingrediente eliminado"));
  });
  cleanup = () => {
    if (!i.name.trim() && !C.num(i.price) && !usedIn(i.id).length) {
      data.ingredients = data.ingredients.filter((x) => x !== i);
      save();
    } else {
      if (!i.name.trim()) i.name = t("Ingrediente sin nombre");
      const before = JSON.stringify(i.hist || []);
      recordPrice(i);
      if (!i.name.trim() || before !== JSON.stringify(i.hist)) save();
    }
    returnTo = "";
  };
  draw();
}

/* ───────────────────────── Escandallo: qué es y cómo se calcula ───────────────────────── */
let escDish = "";
function vEscandallo() {
  const cfg = data.config;
  const withRec = data.dishes.filter((d) => (d.lines || []).some((l) => l.ing)).sort(byName);
  if (!withRec.some((d) => d.id === escDish)) escDish = (withRec.find((d) => C.num(d.sold) > 0) || withRec[0])?.id || "";

  const GLOSS = [
    [t("Escandallo o ficha técnica"), t("Lista de ingredientes de un plato con su cantidad, su costo y el precio de venta. Es la receta con números.")],
    [t("Peso bruto y peso neto"), t("Bruto: lo que llega del proveedor. Neto: lo que queda para cocinar después de limpiar, pelar, deshuesar o descongelar.")],
    [t("Rendimiento"), t("El porcentaje aprovechable. 10 kg de patata que dejan 8 kg pelados rinden un 80 %.")],
    [t("Merma"), t("Lo que se pierde: pieles, huesos, recortes, lo que se quema o caduca. Encarece cada gramo que sí se usa.")],
    ["Food cost", t("Costo de los ingredientes de una ración dividido entre su precio sin IVA. En un bar suele estar entre el 25 y el 35 %.")],
    [t("Margen de contribución"), t("Precio sin IVA menos ingredientes. Es lo que deja cada ración para pagar sueldos, alquiler y beneficio.")],
    [t("IVA (BTW)"), t("En Países Bajos el IVA se llama BTW: 9 % en comida y bebidas sin alcohol, 21 % en alcohol. Se cobra al cliente y se paga a Hacienda: no es del bar.")],
    [t("Mano de obra"), t("Lo que cuesta el tiempo de cocina de cada plato: los minutos de trabajo por el costo de cada minuto del equipo.")],
    [t("Precio recomendado"), t("El precio con IVA que cubre el costo y el margen, redondeado hacia arriba para la carta.")],
  ];
  view.innerHTML = `
    <section class="esc-hero">
      <div>
        <h1>${t("Escandallo")}</h1>
        <p class="esc-def">${t("La ficha que dice cuánto cuesta de verdad un plato y a qué precio hay que venderlo para ganar dinero.")}</p>
        <p class="lead">${t("Se hace ingrediente por ingrediente: lo que se paga al proveedor, lo que se pierde al limpiar, lo que lleva la receta, el tiempo de cocina, el margen que necesita el bar y el IVA. Keuken lo recalcula cada vez que alguien cambia un precio o una cantidad. Elige un plato de la carta para ver su escandallo.")}</p>
        ${withRec.length ? `<div class="esc-pick"><select id="escSel" aria-label="${t("Plato del ejemplo")}">${withRec.map((d) => `<option value="${d.id}" ${d.id === escDish ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select><button class="btn dark" id="reprint" type="button">${t("Imprimir de nuevo")}</button></div>` : ""}
      </div>
      <div class="printer"><div class="bon-clip"><div class="bon" id="bon" aria-live="polite"></div></div><div class="bon-actions" id="bonAct"></div></div>
    </section>

    <h2>${t("Cómo se calcula, paso a paso")}</h2>
    <p class="lead">${t("Toca un paso o pasa el ratón por encima para ver su línea en el bon. Los números son los del plato elegido.")}</p>
    <ol class="steps" id="steps"></ol>

    <h2>${t("Palabras de cocina")}</h2>
    <dl class="gloss">${GLOSS.map(([w, d]) => `<div><dt>${w}</dt><dd>${d}</dd></div>`).join("")}</dl>

    <h2>${t("Cuándo tocar Keuken")}</h2>
    <div class="routine">
      <a href="#/ingredientes"><span class="when">${t("Sube un precio")}</span><b>${t("Cambia el ingrediente")}</b><span>${t("Todos los platos que lo usan se recalculan solos.")}</span></a>
      <a href="#/platos"><span class="when">${t("Cambia una receta")}</span><b>${t("Ajusta el plato")}</b><span>${t("Cantidades, raciones o minutos: el precio recomendado se mueve.")}</span></a>
      <a href="#/platos"><span class="when">${t("Entra un plato nuevo")}</span><b>${t("Crea su receta")}</b><span>${t("Con los ingredientes y sus gramos sale el precio de carta.")}</span></a>
      <a href="#/ingredientes"><span class="when">${t("Llega un ingrediente nuevo")}</span><b>${t("Regístralo con su merma")}</b><span>${t("Precio, cantidad comprada y rendimiento: así el costo es real.")}</span></a>
    </div>`;

  const bon = $("#bon"), steps = $("#steps");
  const draw = (animate) => {
    const d = data.dishes.find((x) => x.id === escDish);
    if (!d) {
      bon.innerHTML = `<div class="bon-head">${logo()}<b>${t("Sin recetas todavía")}</b><small>${t("Crea un plato con ingredientes y aquí verás su escandallo.")}</small></div>`;
      steps.innerHTML = "";
      $("#bonAct").innerHTML = `<a class="btn primary" href="#/platos">${t("Crear un plato")}</a>`;
      return;
    }
    const c = C.calcDish(d, data);
    const por = tn(c.portions, "{n} ración", "{n} raciones", { n: numTxt(c.portions) });
    const r = (cls, step, label, val, extra = "") => `<div class="bon-r ${cls}" data-step="${step}"><span>${label}</span>${extra}<i class="lead-dots"></i><b>${val}</b></div>`;
    const rows = [
      `<div class="bon-head">${logo()}<b>${esc(d.name)}</b><small>${t("Escandallo para {por}, {date}", { por, date: fmtDate(today()) })}</small></div>`,
      ...c.lines.filter((l) => l.ingObj).map((l) => r("", "1 2 3", esc(l.ingObj.name), eur(l.cost), `<em>${numTxt(l.q)} ${smallU(l.ingObj.unit)}</em>`)),
      r("tot", "3", t("Ingredientes"), eur(c.sub)),
      r("sub", "4", t("Varios y condimentos {v}", { v: pc(cfg.misc) }), eur(c.misc)),
      r("sub", "5", cfg.laborMethod === "pct" ? t("Mano de obra {v}", { v: pc(cfg.laborPct) }) : t("Mano de obra {v} min", { v: numTxt(d.minutes || 0) }), eur(c.labor)),
      r("tot", "6", t("Costo de la receta"), eur(c.total)),
      r("sub", "6", t("Entre {por}", { por }), `÷ ${numTxt(c.portions)}`),
      r("tot", "6", t("Costo por ración"), eur(c.costPP)),
      `<div class="bon-gap"></div>`,
      r("", "7", t("Precio sin IVA, margen {m}", { m: pct0(c.margin) }), eur(c.recNet)),
      r("sub", "8", t("IVA {v}", { v: pc(c.vatPct) }), eur(c.recGross - c.recNet)),
      r("big", "8", t("Precio recomendado"), eur(c.recommended)),
      c.hasMenu ? r("sub", "9", t("Precio en carta"), eur(c.sale)) : "",
      r("sub", "9", t("Ganas por ración"), signEur(c.profit)),
      r("sub", "9", "Food cost", pct(c.foodCost)),
      `<div class="bon-foot">${t("Bar Buuf, Ámsterdam")}</div>`,
    ].filter(Boolean);
    bon.innerHTML = rows.map((h, k) => h.replace(/^<div class="/, `<div style="--k:${k}" class="`)).join("");
    $("#bonAct").innerHTML = `<a class="btn" href="#/plato/${d.id}">${t("Abrir la receta")}</a>`;

    // Pasos con los números del plato (ejemplo con su ingrediente más caro)
    const ex = [...c.lines].filter((l) => l.ingObj).sort((a, b) => b.cost - a.cost)[0];
    const i = ex?.ingObj;
    const u = i ? unitTxt(i.unit) : "", su = i ? smallU(i.unit) : "";
    const S = [
      [t("Precio de compra sin IVA"), t("Lo que se paga al proveedor entre la cantidad comprada. El IVA de las compras se recupera, así que no cuenta como costo."), i ? `${esc(i.name)}: ${eur(C.num(i.price))}${i.incVat ? " " + t("con IVA") : ""} ÷ ${numTxt(i.qty)} ${u} = ${eur3(C.unitPrice(i))}/${u}` : ""],
      [t("Rendimiento"), t("Solo se cocina la parte aprovechable. Si se pierde el 15 % al limpiar, cada kilo útil sale más caro."), i ? `${eur3(C.unitPrice(i))} ÷ ${pc(i.yld || 100)} = ${eur3(C.netCost(i))}/${u} ${t("neto")}` : ""],
      [t("Cantidad de la receta"), t("Gramos, mililitros o unidades limpias que lleva la receta completa, por su costo neto."), ex ? `${numTxt(ex.q)} ${su} × ${eur3(C.netCost(i))}/${u} = ${eur(ex.cost)}` : ""],
      [t("Varios y condimentos"), t("Un porcentaje para lo que no se pesa: aceite de fritura, sal, especias, papel."), `${eur(c.sub)} × ${pc(cfg.misc)} = ${eur(c.misc)}`],
      [t("Mano de obra"), cfg.laborMethod === "pct" ? t("Un porcentaje sobre los ingredientes, para cuando no se conocen sueldos ni tiempos.") : t("Los minutos que lleva preparar y emplatar, por lo que cuesta cada minuto de cocina."), cfg.laborMethod === "pct" ? `${eur(c.ingredients)} × ${pc(cfg.laborPct)} = ${eur(c.labor)}` : `${numTxt(d.minutes || 0)} min × ${eur3(c.perMin)}/min = ${eur(c.labor)}`],
      [t("Costo por ración"), t("Ingredientes, varios y mano de obra, entre las raciones que salen de la receta."), `(${eur(c.ingredients)} + ${eur(c.labor)}) ÷ ${numTxt(c.portions)} = ${eur(c.costPP)}`],
      [t("Margen"), t("El precio sin IVA tiene que cubrir el costo y dejar el margen que paga sala, alquiler, luz y beneficio."), `${eur(c.costPP)} ÷ (1 − ${pct0(c.margin)}) = ${eur(c.recNet)}`],
      [t("IVA y redondeo"), t("Se suma el IVA ({food} comida, {alc} alcohol) y se redondea hacia arriba para la carta.", { food: pc(cfg.vatFood), alc: pc(cfg.vatAlcohol) }), `${eur(c.recNet)} + ${pc(c.vatPct)} = ${eur(c.recGross)}, ${t("redondeado")} ${eur(c.recommended)}`],
      [t("Lo que queda"), t("Con el precio de la carta se ve lo que gana el bar en cada ración y su food cost."), t("{net} sin IVA − {cost} = {p} por ración", { net: eur(c.saleNet), cost: eur(c.costPP), p: signEur(c.profit) })],
    ];
    steps.innerHTML = S.map(([ti, p, code], k) => `<li class="step" tabindex="0" data-n="${k + 1}"><b>${ti}</b><p>${p}</p>${code ? `<code>${code}</code>` : ""}</li>`).join("");

    if (animate && !reduceMotion()) {
      bon.classList.remove("printing"); void bon.offsetWidth;
      bon.style.setProperty("--feed", Math.min(2.4, 0.5 + rows.length * 0.07) + "s");
      bon.classList.add("printing");
    }
  };

  // Un paso resalta sus líneas del bon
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

/* ───────────────────────── Ajustes ───────────────────────── */
function vAjustes() {
  const cfg = data.config;
  const HELP = [
    [t("1. Costo neto del ingrediente"), t("= precio pagado ÷ cantidad comprada ÷ rendimiento. Si pagaste 9 € por 10 kg de patata y aprovechas el 80 %, cada kg útil cuesta 1,13 €.")],
    [t("2. Costo de ingredientes del plato"), t("= suma de (cantidad × costo neto) + % de varios.")],
    [t("3. Mano de obra"), t("= minutos del plato × costo por minuto de cocina.")],
    [t("4. Costo por ración"), t("= (ingredientes + mano de obra) ÷ raciones.")],
    [t("5. Precio recomendado"), t("= costo por ración ÷ (1 − margen) + IVA, redondeado hacia arriba.")],
    [t("6. Beneficio"), t("= precio de venta sin IVA − costo por ración. El IVA no es tuyo: se paga a Hacienda (Belastingdienst).")],
    [t("Semáforo:"), t("verde si el margen real llega al objetivo, ámbar si está hasta 5 puntos por debajo y rojo si está más abajo.")],
  ];
  view.innerHTML = `
    <h1>${t("Ajustes")}</h1>
    <p class="lead">${t("Valores que usan todos los platos. Cualquier cambio recalcula todo al momento.")}</p>
    <h2>${t("Idioma")}</h2>
    <div class="card"><div class="lang lang-big" role="group" aria-label="${t("Idioma")}">${LANGS.map(([k, , name]) => `<button type="button" data-lang="${k}" aria-pressed="${k === lang}" class="${k === lang ? "on" : ""}">${name}</button>`).join("")}</div>
      <p class="small muted" style="margin:10px 0 0">${t("Cada persona elige su idioma en su teléfono. Los nombres de platos e ingredientes no se traducen.")}</p></div>
    <div id="cfg">
    <h2>${t("Restaurante e IVA")}</h2>
    <div class="card">
      ${field(t("Nombre del restaurante"), inTxt("name", cfg.name))}
      <div class="grid2">
        ${field(t("IVA comida"), inNum("vatFood", cfg.vatFood, "%"), t("Países Bajos: 9 % comida y bebidas sin alcohol."))}
        ${field(t("IVA alcohol"), inNum("vatAlcohol", cfg.vatAlcohol, "%"), t("21 % bebidas alcohólicas."))}
      </div>
    </div>
    <h2>${t("Margen y precio")}</h2>
    <div class="card">
      <div class="grid2">
        ${field(t("Margen de beneficio general"), inNum("margin", cfg.margin, "%"), t("Lo que queda tras pagar ingredientes y cocina. Habitual: 40–55 %. Cubre alquiler, luz, gas y tu beneficio."))}
        ${field(t("Food cost objetivo"), inNum("foodCostTarget", cfg.foodCostTarget, "%"), t("Ingredientes ÷ precio sin IVA. Normal: 25–35 %."))}
      </div>
      ${field(t("Redondear el precio hacia arriba a"), seg("rounding", cfg.rounding, [[0, t("No")], [0.1, eur(0.1)], [0.5, eur(0.5)], [1, eur0(1)]], "num"))}
      ${field(t("Varios y condimentos"), inNum("misc", cfg.misc, "%"), t("Se suma a los ingredientes: aceite de fritura, sal, especias, mermas no medidas."))}
    </div>
    <h2>${t("Mano de obra de cocina")}</h2>
    <div class="card">
      ${field(t("Cómo se calcula"), seg("laborMethod", cfg.laborMethod, [["min", t("Por minutos (recomendado)")], ["pct", t("% sobre ingredientes")]]))}
      <div id="lmin">
        ${field(t("Costo mensual del personal de cocina"), inNum("staffCost", cfg.staffCost, "€"), t("Sueldos brutos + seguros sociales de cocineros, ayudantes, friegaplatos."))}
        <div class="grid2">
          ${field(t("Horas trabajadas al mes"), inNum("staffHours", cfg.staffHours, "h"), t("Ej.: 3 personas × 40 h × 4,33 ≈ 520 h."))}
          ${field(t("Tiempo productivo"), inNum("productive", cfg.productive, "%"), t("Parte del turno elaborando platos. Suele ser 65–85 %."))}
        </div>
        <div class="note info" id="permin"></div>
      </div>
      <div id="lpct">${field(t("% de mano de obra sobre ingredientes"), inNum("laborPct", cfg.laborPct, "%"), t("Opción rápida si no conoces sueldos ni tiempos."))}</div>
    </div>
    </div>

    <h2>${t("Tus datos")}</h2>
    <div class="card">
      <p class="small muted" style="margin-top:0">${t("Los datos se guardan en la nube y en este teléfono: puedes usar la app en el móvil y en el ordenador.")}</p>
      <div class="actions" style="margin-top:0">
        <button class="btn" id="csvD">${t("Descargar platos (Excel)")}</button>
        <button class="btn" id="csvI">${t("Descargar ingredientes (Excel)")}</button>
        <button class="btn" id="bk">${t("Copia de seguridad")}</button>
        <label class="btn" for="restore">${t("Restaurar copia")}<input type="file" id="restore" accept=".json,application/json" hidden></label>
      </div>
      <div class="actions">
        <button class="btn danger small" id="seed">${t("Volver a los ejemplos")}</button>
        <button class="btn danger small" id="wipe">${t("Empezar de cero")}</button>
      </div>
    </div>

    <details class="help card"><summary>${t("¿Cómo se calcula todo?")}</summary>
      ${HELP.map(([b, p]) => `<p><b>${b}</b> ${p}</p>`).join("")}
    </details>`;

  const draw = () => {
    $("#lmin").hidden = cfg.laborMethod === "pct";
    $("#lpct").hidden = cfg.laborMethod !== "pct";
    $("#permin").innerHTML = t("Costo por minuto de cocina: {m} ({h} la hora productiva).", { m: `<b>${eur3(C.costPerMinute(cfg))}</b>`, h: eur(C.costPerMinute(cfg) * 60) });
  };
  bind($("#cfg"), cfg, draw);
  draw();

  $("#csvD").addEventListener("click", () => {
    const head = [t("Plato"), t("Categoría"), t("Raciones"), t("IVA %"), t("Ingredientes/ración"), t("Mano de obra/ración"), t("Costo producción/ración"), t("Margen objetivo"), t("Precio recomendado (IVA incl.)"), t("Precio venta (IVA incl.)"), t("Precio venta sin IVA"), t("Beneficio/ración"), t("Margen real"), "Food cost", t("Raciones/mes"), t("Beneficio/mes")];
    const rows = [...data.dishes].sort(byName).map((d) => {
      const c = C.calcDish(d, data);
      return [d.name, d.cat, c.portions, c.vatPct, c.ingPP, c.laborPP, c.costPP, c.margin, c.recommended, c.sale, c.saleNet, c.profit, c.realMargin, c.foodCost, C.num(d.sold) || "", C.num(d.sold) ? c.profit * C.num(d.sold) : ""];
    });
    download(t("bar-buuf-platos") + ".csv", csv([head, ...rows]), "text/csv");
  });
  $("#csvI").addEventListener("click", () => {
    const head = [t("Ingrediente"), t("Categoría"), t("Proveedor"), t("Formato"), t("Precio pagado"), t("Incluye IVA"), t("Cantidad"), t("Unidad"), t("Precio por unidad sin IVA"), t("Rendimiento %"), t("Costo neto por unidad"), t("Usado en platos"), t("Alérgenos")];
    const rows = [...data.ingredients].sort(byName).map((i) => [i.name, i.cat, i.prov, i.fmt, C.num(i.price), i.incVat ? t("Sí") : t("No"), C.num(i.qty), unitTxt(i.unit), C.unitPrice(i), C.num(i.yld || 100), C.netCost(i), usedIn(i.id).length, (i.allergens || []).map(algName).join(", ")]);
    download(t("bar-buuf-ingredientes") + ".csv", csv([head, ...rows]), "text/csv");
  });
  $("#bk").addEventListener("click", () => download(`bar-buuf-${t("copia")}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), "application/json"));
  $("#restore").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.ingredients) || !Array.isArray(d.dishes)) throw 0;
      if (!confirm(t("¿Sustituir todos los datos por la copia ({i} ingredientes, {d} platos)?", { i: d.ingredients.length, d: d.dishes.length }))) return;
      data = fix(d);
      save();
      render();
      toast(t("Copia restaurada"));
    } catch {
      toast(t("Ese archivo no es una copia válida de Bar Buuf."));
    }
  });
  $("#seed").addEventListener("click", () => {
    if (!confirm(t("¿Sustituir todo por los datos de ejemplo de la plantilla? Se perderán tus cambios (haz antes una copia de seguridad)."))) return;
    data = fix(clone(SEED));
    save();
    render();
    toast(t("Datos de ejemplo cargados"));
  });
  $("#wipe").addEventListener("click", () => {
    if (!confirm(t("¿Borrar todos los ingredientes y platos para empezar de cero? Los ajustes se mantienen. Haz antes una copia de seguridad si la quieres."))) return;
    data.ingredients = [];
    data.dishes = [];
    data.purchases = [];
    data.closings = [];
    data.config.demo = false;
    save();
    render();
    toast(t("Listo: empieza añadiendo tus ingredientes"));
  });
}

// CSV para Excel: en español y neerlandés separador «;» y coma decimal; en inglés «,» y punto
function csv(rows) {
  const en = lang === "en", sep = en ? "," : ";";
  const cell = (v) => {
    if (typeof v === "number") { const s = String(Math.round(v * 10000) / 10000); return en ? s : s.replace(".", ","); }
    const s = String(v ?? "");
    return new RegExp(`[${sep}"\\n]`).test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(sep)).join("\r\n");
}
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ───────────────────────── Inicio ───────────────────────── */
$("#brandLogo").outerHTML = logo(reduceMotion() ? "" : "drawing");
setSync(localStorage.getItem(LS_DIRTY) === "1" ? "saving" : "local");
applyStatic();
render();
pull(true);
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");

import { SEED } from "./seed.js";
import * as C from "./calc.js";
import * as V from "./charts.js";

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
    box.innerHTML = `<form class="lock-card">
      <img src="icon.svg" alt="" width="72" height="72">
      <h1>Bar Buuf</h1>
      <p class="muted">Escribe el código de acceso para entrar en Keuken.</p>
      <input id="pinIn" type="password" autocomplete="current-password" autocapitalize="none" placeholder="Código de acceso">
      <p id="pinErr" class="pin-err" hidden>Código incorrecto. Inténtalo de nuevo.</p>
      <button class="btn primary block" type="submit">Entrar</button></form>`;
    document.body.appendChild(box);
    box.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const v = $("#pinIn").value.trim().toLowerCase();
      if (!v) return;
      localStorage.setItem(LS_PIN, v);
      pinTried = true;
      pull(true);
    });
  }
  $("#pinErr").hidden = !wrong;
  setTimeout(() => $("#pinIn")?.focus(), 50);
}
let pinTried = false;
function unlock() {
  $("#lock")?.remove();
  pinTried = false;
}

const SYNC_TXT = {
  ok: "✓ Guardado",
  saving: "Guardando…",
  offline: "⚠ Sin conexión",
  local: "Solo en este equipo",
  pin: "🔒 Código",
};
function setSync(s) {
  syncState = s;
  const b = $("#sync");
  b.textContent = SYNC_TXT[s];
  b.classList.toggle("err", s === "offline" || s === "pin");
}
$("#sync").addEventListener("click", () => {
  if (syncState === "pin") return askPin();
  if (syncState === "offline") toast("Los cambios están guardados en este teléfono y se subirán al volver la conexión.");
  else if (syncState === "local") toast("Modo local: los datos se guardan solo en este equipo.");
  else toast("Todo está guardado en la nube.");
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
const eurF = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = (v) => eurF.format(v || 0);
const eur3 = (v) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(v || 0);
const pct = (v) => (Number.isFinite(v) ? (v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : "0") + " %";
const numTxt = (v) => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));
const signEur = (v) => (v > 0.004 ? "+" : "") + eur(v);
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const byName = (a, b) => (a.name || "").localeCompare(b.name || "", "es");
const ingMap = () => Object.fromEntries(data.ingredients.map((i) => [i.id, i]));

let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("show"), 2800);
}

function groupBy(list, key, empty = "Sin categoría") {
  const g = new Map();
  list.forEach((x) => {
    const k = (x[key] || "").trim() || empty;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(x);
  });
  return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
}
const cats = (list) => [...new Set(list.map((x) => (x.cat || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
const datalist = (id, list) => `<datalist id="${id}">${list.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;

// Los 14 alérgenos de declaración obligatoria en la UE (Reglamento 1169/2011)
const ALLERGENS = [["gluten", "Gluten"], ["crustaceos", "Crustáceos"], ["huevo", "Huevo"], ["pescado", "Pescado"], ["cacahuete", "Cacahuete"], ["soja", "Soja"], ["lacteos", "Lácteos"], ["frutos", "Frutos de cáscara"], ["apio", "Apio"], ["mostaza", "Mostaza"], ["sesamo", "Sésamo"], ["sulfitos", "Sulfitos"], ["altramuz", "Altramuces"], ["moluscos", "Moluscos"]];
const ALG = Object.fromEntries(ALLERGENS);
const dishAllergens = (d) => { const m = ingMap(); return [...new Set((d.lines || []).flatMap((l) => m[l.ing]?.allergens || []))].sort((a, b) => ALLERGENS.findIndex((x) => x[0] === a) - ALLERGENS.findIndex((x) => x[0] === b)); };
const algChips = (list) => list.length ? list.map((a) => `<span class="alg">${esc(ALG[a] || a)}</span>`).join("") : `<span class="muted small">Sin alérgenos declarados en sus ingredientes.</span>`;

const STATUS_TXT = { ok: "Rentable", warn: "Justo", bad: "Poco rentable", empty: "Sin receta" };

// Campos editables: data-k="campo" data-t="num|opt|text"
function bind(root, obj, onChange) {
  root.addEventListener("input", (e) => {
    const el = e.target.closest("[data-k]");
    if (!el || el.closest("[data-skip]")) return;
    const k = el.dataset.k, t = el.dataset.t || "text";
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (t === "num") v = C.num(v);
    if (t === "opt") v = String(v).trim() === "" ? null : C.num(v);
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
const seg = (k, cur, opts, t = "") =>
  `<div class="seg">${opts.map(([v, l]) => `<button type="button" data-seg="${k}" data-val="${v}" ${t ? `data-t="${t}"` : ""} class="${String(cur) === String(v) ? "on" : ""}">${l}</button>`).join("")}</div>`;
const field = (label, input, help = "") => `<label class="f"><span>${label}</span>${input}${help ? `<em>${help}</em>` : ""}</label>`;
const inNum = (k, v, suf = "", ph = "", t = "num") =>
  `<div class="suffix"><input data-k="${k}" data-t="${t}" inputmode="decimal" autocomplete="off" value="${esc(numTxt(v))}" placeholder="${esc(ph)}">${suf ? `<b>${suf}</b>` : ""}</div>`;
const inTxt = (k, v, ph = "", list = "") =>
  `<input data-k="${k}" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off" ${list ? `list="${list}"` : ""}>`;

/* ───────────────────────── Router ───────────────────────── */
const view = $("#view");
let current = { page: "", id: "" };
let cleanup = null;
const isEditing = () => ["plato", "ing", "ajustes", "recuento"].includes(current.page) || !!$(".sheet-wrap");

function render() {
  cleanup?.();
  cleanup = null;
  const [page = "resumen", id = ""] = location.hash.replace(/^#\/?/, "").split("/");
  const prev = current;
  current = { page, id: decodeURIComponent(id) };
  const tab = { plato: "platos", ing: "ingredientes", recuento: "inventario" }[page] || page;
  $$(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  const fn = { resumen: vResumen, platos: vPlatos, plato: vPlato, ingredientes: vIngredientes, ing: vIng, inventario: vInventario, recuento: vRecuento, ajustes: vAjustes }[page] || vResumen;
  fn(current.id);
  if (prev.page !== page || prev.id !== current.id) window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);
// Las gráficas se vuelven a dibujar al cambiar el ancho de la pantalla
let rzT, lastW = innerWidth;
addEventListener("resize", () => {
  clearTimeout(rzT);
  rzT = setTimeout(() => { if (Math.abs(innerWidth - lastW) > 40 && ["resumen", "inventario", ""].includes(current.page)) { lastW = innerWidth; render(); } }, 250);
});
const go = (h) => (location.hash = h);

/* ───────────────────────── Panel de control ───────────────────────── */
const ICON = {
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l6-6 4 4 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};
const QUAD_ICON = { star: "★", horse: "▲", puzzle: "◆", dog: "▼" };
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => new Date(d + (String(d).length === 10 ? "T12:00:00" : "")).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
const dNum = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "2-digit" });
const shortDate = (dt) => dt.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const pct0 = (v) => (Number.isFinite(v) ? Math.round(v * 100) : 0) + " %";
const eur0 = (v) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v || 0);
const qtyTxt = (v, u) => `${(Math.round(C.num(v) * 1000) / 1000).toLocaleString("es-ES")} ${u}`;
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
  return data.config.demo ? `<div class="banner"><div><b>Estás viendo datos de ejemplo.</b> Cambia ingredientes, recetas y ventas por los de Bar Buuf, o empieza de cero en Ajustes.</div><button class="btn small" id="demoOk">Entendido</button></div>` : "";
}
function wireDemo() {
  $("#demoOk")?.addEventListener("click", () => { data.config.demo = false; save(); render(); });
}

function vResumen() {
  const cfg = data.config;
  const rows = data.dishes.map((d) => ({ d, c: C.calcDish(d, data) })).filter((r) => r.c.status !== "empty");
  const sold = rows.filter((r) => C.num(r.d.sold) > 0);
  const t = monthTotals(sold);
  const fcT = C.theoreticalFoodCost(sold) ?? (rows.length ? rows.reduce((s, r) => s + r.c.foodCost, 0) / rows.length : 0);
  const inv = data.ingredients.reduce((s, i) => s + C.stockValue(i), 0);
  const low = data.ingredients.filter(C.belowPar);
  const bad = rows.filter((r) => r.c.status === "bad" || (r.c.hasMenu && r.c.diff < -0.004));
  const ups = priceAlerts();
  const me = C.menuEngineering(rows);
  const per = C.periods(data);
  const lastP = per.at(-1);

  const alerts = [
    ...bad.map(({ d, c }) => `<a class="alert" href="#/plato/${d.id}"><span class="a-ic bad">${ICON.warn}</span><span><b>${esc(d.name)}</b> ${c.hasMenu && c.diff < -0.004 ? `se cobra a ${eur(c.sale)}; el precio recomendado es ${eur(c.recommended)}.` : `tiene un margen del ${pct(c.realMargin)} (objetivo ${pct(c.margin)}).`}</span></a>`),
    ...ups.map(({ i, ch }) => `<a class="alert" href="#/ing/${i.id}"><span class="a-ic warn">${ICON.up}</span><span><b>${esc(i.name)}</b> ha subido un ${pct(ch)} en la última compra.</span></a>`),
    low.length ? `<a class="alert" href="#/inventario"><span class="a-ic warn">${ICON.warn}</span><span><b>${low.length} ingrediente${low.length > 1 ? "s" : ""}</b> por debajo del stock mínimo. Mira el pedido sugerido.</span></a>` : "",
  ].filter(Boolean);

  view.innerHTML = `
    ${demoBanner()}
    <div class="page-head"><div><h1>Panel de control</h1>
      <p class="lead">${esc(cfg.name || "Bar Buuf")} · Estimación mensual según las raciones vendidas al mes de cada plato. Precios con IVA (BTW) ${numTxt(cfg.vatFood)} % / ${numTxt(cfg.vatAlcohol)} %.</p></div></div>
    <div class="kpis">
      ${kpi("Ventas al mes (IVA incl.)", eur0(t.gross), `${t.units.toLocaleString("es-ES")} raciones · ${eur0(t.net)} sin IVA`)}
      ${kpi("Beneficio de la carta al mes", eur0(t.profit), t.net ? `${pct(t.profit / t.net)} de las ventas sin IVA` : "Añade ventas a tus platos")}
      ${kpi("Food cost teórico", pct(fcT), `<span class="tx tx-${fcStatus(fcT, cfg)}">${fcStatus(fcT, cfg) === "ok" ? "✓ dentro" : "! por encima"} del objetivo ${numTxt(cfg.foodCostTarget)} %</span>`)}
      ${kpi("Valor del inventario", eur0(inv), low.length ? `<span class="tx tx-warn">! ${low.length} bajo mínimo</span>` : "Stock sin alertas")}
    </div>
    ${lastP && lastP.real !== null ? `<div class="note ${lastP.real - fcT > 0.02 ? "warn" : "ok"}">Food cost <b>real</b> del último periodo (${fmtDate(lastP.from)} – ${fmtDate(lastP.to)}): <b>${pct(lastP.real)}</b> frente al teórico de ${pct(fcT)}. ${lastP.real - fcT > 0.02 ? "La diferencia son mermas, porciones mayores, invitaciones o errores de inventario: revisa." : "Buen control de mermas."}</div>` : ""}
    ${alerts.length ? `<h2>Para revisar</h2><div class="alerts">${alerts.join("")}</div>` : ""}
    <div class="grid-charts">
      ${V.card({ id: "chProfit", title: "Beneficio por ración", sub: "Precio sin IVA menos costo de producción (ingredientes + cocina)." })}
      ${V.card({ id: "chFc", title: "Food cost por plato", sub: `Ingredientes ÷ precio sin IVA. Línea: objetivo ${numTxt(cfg.foodCostTarget)} %.` })}
      ${V.card({ id: "chMenu", title: "Ingeniería de menú", sub: "Popularidad (raciones al mes) frente a margen de contribución por ración. Toca un punto para abrir el plato.", wide: true })}
      ${V.card({ id: "chEuro", title: "¿A dónde va cada euro que cobras?", sub: sold.length ? "Ventas del mes con IVA, repartidas." : "Media de un plato de la carta." })}
      ${V.card({ id: "chAbc", title: "Ingredientes que más gasto generan", sub: "Consumo teórico al mes. A = el 80 % del gasto: vigílalos a diario." })}
    </div>
    <h2>Qué hacer con cada plato</h2>
    ${me.items.length ? `<div class="card flush"><table class="dtable me">
      <thead><tr><th>Plato</th><th class="num">Rac./mes</th><th class="num">Mix</th><th class="num">MC/ración</th><th>Clase</th></tr></thead>
      <tbody>${me.items.sort((a, b) => b.cm * b.sold - a.cm * a.sold).map((r) => `<tr>
        <td><a href="#/plato/${r.d.id}">${esc(r.d.name)}</a><div class="me-tip">${C.QUAD[r.quad].tip}</div></td>
        <td class="num">${r.sold.toLocaleString("es-ES")}</td><td class="num">${pct0(r.mix)}</td><td class="num">${eur(r.cm)}</td>
        <td><span class="quad q-${r.quad}">${QUAD_ICON[r.quad]} ${C.QUAD[r.quad].name}</span></td></tr>`).join("")}</tbody></table></div>
      <p class="small muted">Método Kasavana-Smith: popular = vende al menos el 70 % de la cuota media; rentable = margen de contribución (precio sin IVA − ingredientes) por encima de la media ponderada (${eur(me.cmLine)}).</p>`
      : `<div class="empty-state card"><b>Falta saber cuánto vendes</b>Pon las «raciones vendidas al mes» en cada plato para clasificar la carta en Estrellas, Caballos, Enigmas y Perros.</div>`}
    <div class="actions"><a class="btn primary" href="#/platos">Ver platos</a><a class="btn" href="#/inventario">Inventario y pedidos</a></div>`;
  wireDemo();

  // 1. Beneficio por ración
  const byProfit = [...rows].sort((a, b) => b.c.profit - a.c.profit);
  V.hbar($("#chProfit"), {
    rows: byProfit.map(({ d, c }) => ({ label: d.name, value: c.profit, href: "#/plato/" + d.id, tipHtml: `<b>${esc(d.name)}</b><br>Venta ${eur(c.sale)} · Costo ${eur(c.costPP)}<br>Beneficio <b>${eur(c.profit)}</b> (${pct(c.realMargin)})` })),
    fmt: eur, axisFmt: eur0,
    tableHead: ["Plato", "Venta", "Costo", "Beneficio", "Margen"],
    tableRow: (r, i) => { const { d, c } = byProfit[i]; return [esc(d.name), eur(c.sale), eur(c.costPP), eur(c.profit), pct(c.realMargin)]; },
  });
  // 2. Food cost por plato (estado: verde/ámbar/rojo con símbolo)
  const byFc = [...rows].sort((a, b) => b.c.foodCost - a.c.foodCost);
  V.hbar($("#chFc"), {
    rows: byFc.map(({ d, c }) => ({ label: d.name, value: c.foodCost * 100, status: fcStatus(c.foodCost, cfg), href: "#/plato/" + d.id, tipHtml: `<b>${esc(d.name)}</b><br>Ingredientes ${eur(c.ingPP)} de ${eur(c.saleNet)} sin IVA<br>Food cost <b>${pct(c.foodCost)}</b>` })),
    color: "status", fmt: (v) => pct(v / 100), axisFmt: (v) => Math.round(v) + " %",
    target: { value: C.num(cfg.foodCostTarget), label: `Objetivo ${numTxt(cfg.foodCostTarget)} %` },
    tableHead: ["Plato", "Ingredientes/ración", "Precio sin IVA", "Food cost", "Estado"],
    tableRow: (r, i) => { const { d, c } = byFc[i]; const st = fcStatus(c.foodCost, cfg); return [esc(d.name), eur(c.ingPP), eur(c.saleNet), pct(c.foodCost), st === "ok" ? "✓ Bien" : st === "warn" ? "! Justo" : "✕ Alto"]; },
  });
  // 3. Matriz de ingeniería de menú
  V.scatter($("#chMenu"), {
    points: me.items.map((r) => ({ label: r.d.name, short: r.d.name.length > 22 ? r.d.name.slice(0, 20) + "…" : r.d.name, x: r.sold, y: r.cm, href: "#/plato/" + r.d.id,
      tipHtml: `<b>${esc(r.d.name)}</b><br>${r.sold} raciones/mes (${pct0(r.mix)} del total)<br>Margen de contribución ${eur(r.cm)}<br><b>${QUAD_ICON[r.quad]} ${C.QUAD[r.quad].name}</b>` })),
    xLine: me.popLine, yLine: me.cmLine, fmtX: (v) => v.toLocaleString("es-ES"), fmtY: eur0,
    xTitle: "Raciones vendidas al mes", yTitle: "Margen de contribución €",
    quad: { tr: "★ Estrellas", tl: "◆ Enigmas", br: "▲ Caballos", bl: "▼ Perros" },
    tableHead: ["Plato", "Rac./mes", "MC/ración", "Clase"],
    tableRow: (p, i) => { const r = me.items[i]; return [esc(r.d.name), r.sold, eur(r.cm), C.QUAD[r.quad].name]; },
  });
  // 4. Reparto de cada euro
  const base = sold.length ? t : (() => { const n = rows.length || 1; return rows.reduce((s, { c }) => { s.ing += c.ingPP / n; s.lab += c.laborPP / n; s.profit += c.profit / n; s.vat += c.vatAmount / n; return s; }, { ing: 0, lab: 0, profit: 0, vat: 0 }); })();
  V.stack($("#chEuro"), {
    parts: [{ label: "Ingredientes", value: base.ing }, { label: "Mano de obra", value: base.lab }, { label: "Beneficio de la carta", value: Math.max(0, base.profit) }, { label: "IVA (Hacienda)", value: base.vat }],
    fmt: sold.length ? eur0 : eur,
  });
  // 5. ABC de ingredientes
  const abc = C.abc(C.monthlyUsage(data)).slice(0, 10);
  V.hbar($("#chAbc"), {
    rows: abc.map((u) => ({ label: `${u.cls} · ${u.ing.name}`, value: u.value, href: "#/ing/" + u.ing.id, tipHtml: `<b>${esc(u.ing.name)}</b> (clase ${u.cls})<br>${qtyTxt(u.qty, u.ing.unit)} al mes · ${eur(u.value)}<br>${pct(u.share)} del gasto · acumulado ${pct(u.cum)}` })),
    fmt: eur0,
    tableHead: ["Ingrediente", "Clase", "Cantidad/mes", "Gasto/mes", "% del gasto"],
    tableRow: (r, i) => { const u = abc[i]; return [esc(u.ing.name), u.cls, qtyTxt(u.qty, u.ing.unit), eur(u.value), pct(u.share)]; },
  });
  V.wireCards(view);
}

/* ───────────────────────── Inventario ───────────────────────── */
const LOCS = ["Cámara", "Congelador", "Almacén", "Barra"];
function vInventario() {
  const cfg = data.config;
  const ings = [...data.ingredients].sort(byName);
  const inv = ings.reduce((s, i) => s + C.stockValue(i), 0);
  const low = ings.filter(C.belowPar);
  const month = today().slice(0, 7);
  const buysMonth = data.purchases.filter((p) => p.d.startsWith(month)).reduce((s, p) => s + C.purchaseNet(p), 0);
  const per = C.periods(data);
  const rows = data.dishes.map((d) => ({ d, c: C.calcDish(d, data) })).filter((r) => r.c.status !== "empty" && C.num(r.d.sold) > 0);
  const fcT = C.theoreticalFoodCost(rows);
  const lastC = [...data.closings].sort((a, b) => a.d.localeCompare(b.d)).at(-1);
  const map = ingMap();

  // Pedido sugerido por proveedor: hasta el stock mínimo
  const order = groupBy(low.map((i) => ({ ...i, cat: i.prov || "Sin proveedor" })), "cat");
  view.innerHTML = `
    ${demoBanner()}
    <div class="page-head"><div><h1>Inventario</h1><p class="lead">Stock, pedidos, compras y food cost real. Valores a precio de compra sin IVA.</p></div>
      <div class="ph-actions"><button class="btn primary" id="buy">＋ Registrar compra</button><a class="btn dark" href="#/recuento">Hacer recuento</a></div></div>
    <div class="kpis">
      ${kpi("Valor del inventario", eur0(inv), `${ings.filter((i) => C.num(i.stock) > 0).length} ingredientes con stock`)}
      ${kpi("Bajo mínimo", String(low.length), low.length ? `<span class="tx tx-warn">! hay que pedir</span>` : `<span class="tx tx-ok">✓ todo en orden</span>`)}
      ${kpi("Compras de este mes", eur0(buysMonth), `${data.purchases.filter((p) => p.d.startsWith(month)).length} compras registradas`)}
      ${kpi("Food cost real", per.length && per.at(-1).real !== null ? pct(per.at(-1).real) : "—", per.length ? `teórico ${fcT !== null ? pct(fcT) : "—"}` : "Necesita 2 recuentos")}
    </div>
    <h2>Pedido sugerido</h2>
    ${order.length ? `<div class="grid-2">${order.map(([prov, is]) => {
      const tot = is.reduce((s, i) => s + (C.num(i.par) - C.num(i.stock)) * C.unitPrice(i), 0);
      return `<div class="card order"><header><b>${esc(prov)}</b><span class="muted">≈ ${eur(tot)}</span></header>
        <table class="dtable"><tbody>${is.map((i) => `<tr><td><a href="#/ing/${i.id}">${esc(i.name)}</a><div class="small muted">Hay ${qtyTxt(i.stock, i.unit)} · mínimo ${qtyTxt(i.par, i.unit)}</div></td><td class="num"><b>${qtyTxt(C.num(i.par) - C.num(i.stock), i.unit)}</b></td></tr>`).join("")}</tbody></table>
        <button class="btn small" data-copy="${esc(prov)}">Copiar pedido</button></div>`;
    }).join("")}</div>` : `<div class="note ok">✓ Ningún ingrediente está por debajo de su stock mínimo.</div>`}
    <div class="grid-charts">
      ${V.card({ id: "chStock", title: "Stock frente al mínimo", sub: "100 % = justo en el mínimo. Por debajo hay que pedir." })}
      ${V.card({ id: "chReal", title: "Food cost real frente al teórico", sub: "Real = (inventario inicial + compras − inventario final) ÷ ventas sin IVA." })}
    </div>
    ${per.length ? `<h2>Periodos de inventario</h2><div class="card flush"><table class="dtable">
      <thead><tr><th>Periodo</th><th class="num">Inicial</th><th class="num">Compras</th><th class="num">Final</th><th class="num">Consumo</th><th class="num">Ventas</th><th class="num">Real</th></tr></thead>
      <tbody>${per.map((p) => `<tr><td class="nw">${dNum(p.from)} – ${dNum(p.to)}</td><td class="num">${eur0(p.start)}</td><td class="num">${eur0(p.buys)}</td><td class="num">${eur0(p.end)}</td><td class="num">${eur0(p.used)}</td><td class="num">${p.sales ? eur0(p.sales) : "—"}</td><td class="num">${p.real !== null ? pct(p.real) : "—"}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <h2>Stock actual</h2>
    <div class="card flush"><table class="dtable stock">
      <thead><tr><th>Ingrediente</th><th class="num">Stock</th><th class="num">Mínimo</th><th class="num">Valor</th></tr></thead>
      <tbody>${groupBy(ings, "loc", "Sin ubicación").map(([loc, is]) => `<tr class="grp"><td colspan="4">${esc(loc)}</td></tr>${is.map((i) => `<tr class="${C.belowPar(i) ? "low" : ""}"><td><a href="#/ing/${i.id}">${esc(i.name)}</a></td><td class="num">${C.belowPar(i) ? '<i class="st st-bad" aria-label="bajo mínimo">!</i> ' : ""}${qtyTxt(i.stock, i.unit)}</td><td class="num">${C.num(i.par) ? qtyTxt(i.par, i.unit) : "—"}</td><td class="num">${eur(C.stockValue(i))}</td></tr>`).join("")}`).join("")}</tbody>
      <tfoot><tr><td>Total</td><td></td><td></td><td class="num">${eur(inv)}</td></tr></tfoot></table></div>
    <h2>Últimas compras</h2>
    ${data.purchases.length ? `<div class="card flush"><table class="dtable">
      <thead><tr><th>Fecha</th><th>Ingrediente</th><th class="num">Cantidad</th><th class="num">Importe sin IVA</th><th></th></tr></thead>
      <tbody>${[...data.purchases].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 15).map((p) => { const i = map[p.ing]; return `<tr><td class="nw">${dNum(p.d)}</td><td>${i ? `<a href="#/ing/${i.id}">${esc(i.name)}</a>` : "(borrado)"}</td><td class="num">${i ? qtyTxt(p.qty, i.unit) : p.qty}</td><td class="num">${eur(C.purchaseNet(p))}</td><td class="num"><button class="icon-btn sm" data-delbuy="${p.id}" title="Borrar compra" aria-label="Borrar compra">✕</button></td></tr>`; }).join("")}</tbody></table></div>`
      : `<div class="empty-state card"><b>Aún no hay compras registradas</b>Registra cada albarán: suma el stock y actualiza el precio del ingrediente (y su historial).</div>`}
    ${lastC ? `<p class="small muted">Último recuento: ${fmtDate(lastC.d)} · ${eur(lastC.value)}.</p>` : ""}`;
  wireDemo();

  $("#buy").addEventListener("click", () => openPurchase());
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const prov = b.dataset.copy;
    const is = order.find(([p]) => p === prov)[1];
    const txt = `Pedido ${cfg.name || "Bar Buuf"} – ${fmtDate(today())}\n` + is.map((i) => `· ${i.name}: ${qtyTxt(C.num(i.par) - C.num(i.stock), i.unit)}${i.fmt ? ` (${i.fmt})` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(txt); toast("Pedido copiado: pégalo en WhatsApp o en un correo"); } catch { prompt("Copia el pedido:", txt); }
  }));
  $$("[data-delbuy]").forEach((b) => b.addEventListener("click", () => {
    const p = data.purchases.find((x) => x.id === b.dataset.delbuy);
    if (!p || !confirm("¿Borrar esta compra? Se restará del stock.")) return;
    const i = map[p.ing];
    if (i) i.stock = Math.max(0, C.num(i.stock) - C.num(p.qty));
    data.purchases = data.purchases.filter((x) => x !== p);
    save(); render(); toast("Compra borrada");
  }));

  const withPar = ings.filter((i) => C.num(i.par) > 0).map((i) => ({ i, r: C.num(i.stock) / C.num(i.par) })).sort((a, b) => a.r - b.r).slice(0, 12);
  V.hbar($("#chStock"), {
    rows: withPar.map(({ i, r }) => ({ label: i.name, value: Math.round(r * 100), status: r < 1 ? "bad" : r < 1.3 ? "warn" : "ok", href: "#/ing/" + i.id, tipHtml: `<b>${esc(i.name)}</b><br>Stock ${qtyTxt(i.stock, i.unit)} · mínimo ${qtyTxt(i.par, i.unit)}` })),
    color: "status", fmt: (v) => v + " %", target: { value: 100, label: "Stock mínimo (100 %)" },
    tableHead: ["Ingrediente", "Stock", "Mínimo", "% del mínimo"],
    tableRow: (row, k) => { const { i, r } = withPar[k]; return [esc(i.name), qtyTxt(i.stock, i.unit), qtyTxt(i.par, i.unit), pct0(r)]; },
  });
  const pr = per.filter((p) => p.real !== null);
  if (pr.length) {
    const ser = [{ name: "Real", points: pr.map((p) => ({ x: new Date(p.to + "T12:00:00"), y: p.real * 100 })) }];
    if (fcT !== null) ser.push({ name: "Teórico", points: pr.map((p) => ({ x: new Date(p.to + "T12:00:00"), y: fcT * 100 })) });
    V.line($("#chReal"), { series: ser, fmtY: (v) => (Math.round(v * 10) / 10).toLocaleString("es-ES") + " %", fmtX: shortDate,
      tableHead: ["Periodo", "Real", "Teórico", "Diferencia"],
      tableRows: pr.map((p) => [`${fmtDate(p.from)} – ${fmtDate(p.to)}`, pct(p.real), fcT !== null ? pct(fcT) : "—", fcT !== null ? (p.real - fcT >= 0 ? "+" : "") + ((p.real - fcT) * 100).toFixed(1).replace(".", ",") + " pts" : "—"]) });
  } else {
    $("#chReal .chart-body").innerHTML = `<p class="viz-empty">Haz un recuento hoy y otro dentro de una semana o un mes, indicando las ventas sin IVA del periodo. Aquí verás si se gasta más de lo que dicen las recetas (mermas, porciones, invitaciones).</p>`;
  }
  V.wireCards(view);
}

// Hoja para registrar una compra (albarán)
function openPurchase(ingId = "") {
  const cfg = data.config;
  const p = { d: today(), ing: ingId || "", qty: null, price: null, incVat: false, vat: cfg.vatFood, upd: true };
  const wrap = document.createElement("div");
  wrap.className = "sheet-wrap";
  wrap.innerHTML = `<form class="sheet" id="buyForm"><header><h2>Registrar compra</h2><button type="button" class="icon-btn" data-x aria-label="Cerrar">✕</button></header>
    ${field("Ingrediente", `<select data-k="ing" required>${ingOptions(p.ing).replace('<option value="__new">＋ Crear ingrediente nuevo…</option>', "")}</select>`)}
    <div class="grid2">${field("Fecha", `<input type="date" data-k="d" value="${p.d}">`)}${field("Cantidad comprada", inNum("qty", null, '<span id="bu"></span>'))}</div>
    ${field("Importe pagado", inNum("price", null, "€"), "El total del albarán o ticket para este ingrediente.")}
    <label class="check"><input type="checkbox" data-k="incVat"> El importe incluye IVA</label>
    <label class="check"><input type="checkbox" data-k="upd" checked> Actualizar el precio del ingrediente con esta compra</label>
    <div id="bprev" class="note info" hidden></div>
    <div class="actions"><button class="btn primary block" type="submit">Guardar compra</button></div></form>`;
  document.body.appendChild(wrap);
  const f = $("#buyForm");
  const close = () => wrap.remove();
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-x]")) close(); });
  const prev = () => {
    const i = data.ingredients.find((x) => x.id === p.ing);
    $("#bu").textContent = i ? i.unit : "";
    const q = C.num(p.qty), pr = C.num(p.price);
    if (!i || !q || !pr) { $("#bprev").hidden = true; return; }
    const unit = (p.incVat ? pr / (1 + C.num(i.vat ?? cfg.vatFood) / 100) : pr) / q, old = C.unitPrice(i);
    const ch = old ? unit / old - 1 : 0;
    $("#bprev").hidden = false;
    $("#bprev").innerHTML = `Precio: <b>${eur3(unit)}/${i.unit}</b> sin IVA${old ? ` (antes ${eur3(old)}, <b>${ch >= 0 ? "+" : ""}${pct(ch)}</b>)` : ""}. Stock tras la compra: ${qtyTxt(C.num(i.stock) + q, i.unit)}.`;
  };
  f.addEventListener("input", (e) => {
    const el = e.target.closest("[data-k]");
    if (!el) return;
    const k = el.dataset.k;
    p[k] = el.type === "checkbox" ? el.checked : el.dataset.t === "num" ? C.num(el.value) : el.value;
    prev();
  });
  f.addEventListener("change", (e) => { if (e.target.dataset.k === "ing") { p.ing = e.target.value; prev(); } });
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const i = data.ingredients.find((x) => x.id === p.ing);
    if (!i || !(C.num(p.qty) > 0) || !(C.num(p.price) > 0)) return toast("Indica ingrediente, cantidad e importe.");
    const vat = C.num(i.vat ?? cfg.vatFood);
    data.purchases.push({ id: uid("p"), d: p.d || today(), ing: i.id, qty: C.num(p.qty), price: C.num(p.price), incVat: !!p.incVat, vat });
    i.stock = C.num(i.stock) + C.num(p.qty);
    if (p.upd) {
      i.price = C.num(p.price); i.qty = C.num(p.qty); i.incVat = !!p.incVat;
      recordPrice(i, p.d || today());
    }
    save(); close(); render();
    toast(`Compra guardada: ${i.name}`);
  });
  setTimeout(() => f.querySelector(p.ing ? "[data-k=qty]" : "select").focus(), 50);
  prev();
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

/* ───────────────────────── Recuento físico ───────────────────────── */
function vRecuento() {
  const ings = [...data.ingredients].sort(byName);
  const counts = Object.fromEntries(ings.map((i) => [i.id, C.num(i.stock)]));
  const st = { d: today(), sales: null };
  const last = [...data.closings].sort((a, b) => a.d.localeCompare(b.d)).at(-1);
  view.innerHTML = `<div id="rc">
    <a class="back" href="#/inventario">‹ Inventario</a>
    <div class="page-head"><div><h1>Recuento de inventario</h1><p class="lead">Cuenta lo que hay en cámara, congelador, almacén y barra. Se guarda como cierre y actualiza el stock.</p></div></div>
    <div class="card" id="rhead"><div class="grid2">
      ${field("Fecha del recuento", `<input type="date" data-k="d" value="${st.d}">`)}
      ${field("Ventas sin IVA desde el último recuento", inNum("sales", null, "€", last ? "Ej.: 18.500" : "No hace falta en el primero", "opt"), last ? `Desde el ${fmtDate(last.d)}. Sale de la caja (TPV). Con esto se calcula el food cost real.` : "El primer recuento sirve de punto de partida.")}
    </div></div>
    ${groupBy(ings, "loc", "Sin ubicación").map(([loc, is]) => `<h2>${esc(loc)}</h2><div class="card flush"><table class="dtable count"><tbody>
      ${is.map((i) => `<tr><td>${esc(i.name)}<div class="small muted">${esc(i.fmt || "")}</div></td><td class="num"><div class="suffix cnt"><input inputmode="decimal" data-c="${i.id}" value="${numTxt(Math.round(C.num(i.stock) * 1000) / 1000)}"><b>${esc(i.unit)}</b></div></td><td class="num" data-v="${i.id}"></td></tr>`).join("")}
    </tbody></table></div>`).join("")}
    <div class="sticky-save"><div><small>Valor contado</small><b id="rtot"></b></div><button class="btn primary" id="saveCount">Guardar recuento</button></div></div>`;
  const tot = () => {
    let s = 0;
    ings.forEach((i) => { const v = counts[i.id] * C.unitPrice(i); s += v; const el = $(`[data-v="${i.id}"]`); if (el) el.textContent = eur(v); });
    $("#rtot").textContent = eur(s);
    return s;
  };
  $("#rc").addEventListener("input", (e) => {
    const c = e.target.closest("[data-c]");
    if (c) { counts[c.dataset.c] = C.num(c.value); tot(); return; }
    const k = e.target.closest("[data-k]");
    if (k) st[k.dataset.k] = k.dataset.t === "opt" ? (k.value.trim() ? C.num(k.value) : null) : k.value;
  });
  view.querySelectorAll(".cnt input").forEach((el) => el.addEventListener("focus", () => el.select()));
  $("#saveCount").addEventListener("click", () => {
    if (last && st.d < last.d) return toast("La fecha no puede ser anterior al último recuento.");
    const value = tot();
    if (!confirm(`¿Guardar el recuento del ${fmtDate(st.d)} con un valor de ${eur(value)}? El stock de todos los ingredientes se sustituirá por lo contado.`)) return;
    ings.forEach((i) => (i.stock = counts[i.id]));
    data.closings = data.closings.filter((c) => c.d !== st.d);
    data.closings.push({ id: uid("c"), d: st.d, value: Math.round(value * 100) / 100, sales: st.sales, items: { ...counts } });
    save();
    go("#/inventario");
    toast("Recuento guardado");
  });
  tot();
}

/* ───────────────────────── Platos ───────────────────────── */
let platoQuery = "";
function vPlatos() {
  view.innerHTML = `
    <h1>Platos y recetas</h1>
    <p class="lead">Toca un plato para ver su receta, el costo por ración, el precio que deberías cobrar y lo que ganas.</p>
    <div class="toolbar"><input type="search" id="q" placeholder="Buscar plato…" value="${esc(platoQuery)}"><button class="btn primary" id="add">＋ Nuevo</button></div>
    <div id="res"></div>`;
  const draw = () => {
    const q = platoQuery.toLowerCase();
    const list = data.dishes.filter((d) => !q || (d.name + " " + d.cat).toLowerCase().includes(q)).sort(byName);
    $("#res").innerHTML = list.length
      ? groupBy(list, "cat").map(([cat, ds]) => `<div class="cat-h">${esc(cat)}</div><div class="list">${ds.map((d) => {
          const c = C.calcDish(d, data);
          return `<a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span>
            <div class="grow"><div class="t">${esc(d.name || "(sin nombre)")}</div>
            <div class="s">${c.status === "empty" ? "Falta añadir ingredientes" : `Costo/ración ${eur(c.costPP)} · Venta ${eur(c.sale)}`}</div></div>
            <div class="v">${c.status === "empty" ? `<span class="pill empty">Sin receta</span>` : `<b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span>`}</div></a>`;
        }).join("")}</div>`).join("")
      : `<div class="empty-state"><b>${q ? "No se encontró ningún plato" : "Todavía no hay platos"}</b>${q ? "" : "Pulsa «＋ Nuevo» para crear el primero."}</div>`;
  };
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

function ingOptions(sel) {
  const groups = groupBy([...data.ingredients].sort(byName), "cat");
  return `<option value="" ${sel ? "" : "selected"} disabled>Elige ingrediente…</option>` +
    groups.map(([cat, is]) => `<optgroup label="${esc(cat)}">${is.map((i) => `<option value="${i.id}" ${i.id === sel ? "selected" : ""}>${esc(i.name || "(sin nombre)")}</option>`).join("")}</optgroup>`).join("") +
    `<option value="__new">＋ Crear ingrediente nuevo…</option>`;
}

function vPlato(id) {
  const d = data.dishes.find((x) => x.id === id);
  if (!d) return go("#/platos");
  const cfg = data.config;
  d.lines ||= [];
  view.innerHTML = `
    <a class="back" href="#/platos">‹ Platos</a>
    <div class="card" id="head">
      ${field("Nombre del plato", inTxt("name", d.name, "Ej.: Bitterballen"))}
      ${field("Categoría", inTxt("cat", d.cat, "Ej.: Entrantes, Principales, Postres, Bebidas", "dcats"))}${datalist("dcats", cats(data.dishes))}
      <div class="grid2">
        ${field("Raciones que salen", inNum("portions", d.portions, "rac."), "1 si es un plato individual.")}
        ${field("Minutos de trabajo", inNum("minutes", d.minutes, "min"), "Preparar, cocinar y emplatar.")}
      </div>
      ${field("IVA (BTW) de este plato", seg("vat", d.vat ?? cfg.vatFood, [[cfg.vatFood, `${numTxt(cfg.vatFood)} % comida / sin alcohol`], [cfg.vatAlcohol, `${numTxt(cfg.vatAlcohol)} % con alcohol`]], "num"))}
      <div class="f"><span class="lbl">Alérgenos (según sus ingredientes)</span><div class="algs" id="allg"></div></div>
    </div>

    <h2>Receta: ingredientes y cantidades</h2>
    <div class="card">
      <p class="small muted" style="margin:0 0 4px">Cantidad <b>limpia</b> que lleva la receta completa (en g, ml o unidades). Las mermas ya se cuentan en el ingrediente.</p>
      <div id="lines"></div>
      <button class="btn block" id="addLine" style="margin-top:10px">＋ Añadir ingrediente</button>
    </div>

    <h2>Costo de producción</h2>
    <div class="card" id="cost"></div>

    <h2>Precio de venta</h2>
    <div class="card" id="price">
      ${field("Margen de beneficio para este plato", inNum("margin", d.margin, "%", `${numTxt(cfg.margin)} (general)`, "opt"), `Déjalo vacío para usar el margen general (${numTxt(cfg.margin)} %). Es el % del precio sin IVA que te queda después de pagar ingredientes y cocina.`)}
      <div id="rec"></div>
      <div class="row" style="align-items:flex-end;margin-top:12px">
        <div class="grow">${field("Precio en carta (IVA incluido)", inNum("menuPrice", d.menuPrice, "€", "Vacío = recomendado", "opt"))}</div>
        <button class="btn dark" id="useRec" style="margin-bottom:12px">Usar recomendado</button>
      </div>
    </div>

    <h2>Rentabilidad</h2>
    <div class="card" id="profit"></div>
    ${V.card({ id: "chSplit", title: "Reparto del precio de una ración", sub: "Qué parte del precio con IVA se va a cada cosa." })}

    <div class="card">
      ${field("Raciones vendidas al mes (opcional)", inNum("sold", d.sold, "rac.", "Ej.: 120", "opt"), "Para calcular cuánto dinero entra y se gasta al mes con este plato.")}
      <div id="monthly"></div>
    </div>

    <div class="actions"><button class="btn" id="print">Imprimir ficha técnica</button><button class="btn" id="dup">Duplicar plato</button><button class="btn danger" id="del">Eliminar plato</button></div>`;

  const drawLines = () => {
    const map = ingMap();
    $("#lines").innerHTML = d.lines.length
      ? d.lines.map((l, i) => {
          const ing = map[l.ing];
          return `<div class="line" data-i="${i}">
            <select data-line="ing">${ingOptions(l.ing)}</select>
            <div class="suffix"><input data-line="q" inputmode="decimal" autocomplete="off" value="${esc(numTxt(l.q))}" placeholder="0"><b>${ing ? C.smallUnit(ing.unit) : ""}</b></div>
            <button class="icon-btn" data-line="del" title="Quitar">✕</button>
            <div class="meta"><span></span><b></b></div><div class="bar"><i></i></div></div>`;
        }).join("")
      : `<div class="empty-state" style="padding:14px">${data.ingredients.length ? "Añade los ingredientes que lleva este plato." : `Primero registra tus ingredientes en <a href="#/ingredientes">Ingredientes</a>.`}</div>`;
  };

  const drawCalc = () => {
    const c = C.calcDish(d, data);
    // detalle de cada línea
    $$("#lines .line").forEach((el, i) => {
      const l = c.lines[i];
      if (!l) return;
      const ing = l.ingObj;
      el.querySelector(".meta span").textContent = ing ? `${eur3(C.netCost(ing))}/${ing.unit} neto · ${pct(l.pct)} del costo` : "Elige un ingrediente";
      el.querySelector(".meta b").textContent = eur(l.cost);
      el.querySelector(".bar i").style.width = Math.round(l.pct * 100) + "%";
    });
    const laborTxt = cfg.laborMethod === "pct" ? `${numTxt(cfg.laborPct)} % sobre ingredientes` : `${numTxt(d.minutes || 0)} min × ${eur3(c.perMin)}/min`;
    $("#cost").innerHTML = `<table class="sum">
      <tr><td>Ingredientes</td><td>${eur(c.sub)}</td></tr>
      <tr class="sub"><td>+ Varios y condimentos (${numTxt(cfg.misc)} %)</td><td>${eur(c.misc)}</td></tr>
      <tr class="tot"><td>Costo de ingredientes</td><td>${eur(c.ingredients)}</td></tr>
      <tr><td>+ Mano de obra <span class="muted small">(${laborTxt})</span></td><td>${eur(c.labor)}</td></tr>
      <tr class="tot"><td>Costo total de la receta</td><td>${eur(c.total)}</td></tr>
      <tr class="sub"><td>÷ ${numTxt(c.portions)} ${c.portions === 1 ? "ración" : "raciones"}</td><td></td></tr>
      <tr class="hl"><td>COSTO POR RACIÓN</td><td>${eur(c.costPP)}</td></tr>
      <tr class="sub"><td>· de ingredientes / · de mano de obra</td><td>${eur(c.ingPP)} / ${eur(c.laborPP)}</td></tr>
    </table>`;
    $("#rec").innerHTML = `<table class="sum">
      <tr><td>Costo por ración</td><td>${eur(c.costPP)}</td></tr>
      <tr><td>Precio sin IVA con ${pct(c.margin)} de margen</td><td>${eur(c.recNet)}</td></tr>
      <tr class="sub"><td>+ IVA ${numTxt(c.vatPct)} %</td><td>${eur(c.recGross - c.recNet)}</td></tr>
      <tr class="hl"><td>PRECIO RECOMENDADO (IVA incl.)</td><td>${eur(c.recommended)}</td></tr>
      ${C.num(cfg.rounding) > 0 ? `<tr class="sub"><td colspan="2">Redondeado hacia arriba a múltiplos de ${eur(C.num(cfg.rounding))} (sin redondear: ${eur(c.recGross)}).</td></tr>` : ""}
    </table>`;
    const st = c.status === "empty" ? "" : c.status;
    let verdict;
    if (c.status === "empty") verdict = `<div class="note info">Añade ingredientes a la receta para ver la rentabilidad.</div>`;
    else if (c.status === "ok") verdict = `<div class="note ok">✅ Buen precio: ganas <b>${eur(c.profit)}</b> por ración (${pct(c.realMargin)} del precio sin IVA).</div>`;
    else if (c.status === "warn") verdict = `<div class="note warn">🟡 Margen un poco por debajo del objetivo (${pct(c.margin)}). Para alcanzarlo cobra ${eur(c.recommended)}.</div>`;
    else verdict = `<div class="note bad">🔴 Poco rentable: el margen es ${pct(c.realMargin)} y el objetivo ${pct(c.margin)}. ${c.profit < 0 ? "<b>Estás perdiendo dinero con este plato.</b> " : ""}Sube el precio a ${eur(c.recommended)} o abarata la receta.</div>`;
    $("#profit").innerHTML = `
      <div class="big3">
        <div><small>Precio de venta</small><b>${eur(c.sale)}</b></div>
        <div><small>Costo ración</small><b>${eur(c.costPP)}</b></div>
        <div class="${st}"><small>Ganas</small><b>${signEur(c.profit)}</b></div>
      </div>
      <table class="sum" style="margin-top:10px">
        <tr><td>Precio de venta ${c.hasMenu ? "(carta)" : "(recomendado)"}, IVA incl.</td><td>${eur(c.sale)}</td></tr>
        <tr class="sub"><td>− IVA ${numTxt(c.vatPct)} % (es de Hacienda, no tuyo)</td><td>${eur(c.vatAmount)}</td></tr>
        <tr class="tot"><td>Precio sin IVA (lo que entra de verdad)</td><td>${eur(c.saleNet)}</td></tr>
        <tr><td>− Costo de producción</td><td>${eur(c.costPP)}</td></tr>
        <tr class="hl"><td>BENEFICIO POR RACIÓN</td><td>${eur(c.profit)}</td></tr>
        <tr><td>Margen real</td><td><span class="pill ${c.status}">${pct(c.realMargin)}</span></td></tr>
        <tr><td>Food cost <span class="muted small">(ingredientes ÷ precio sin IVA, objetivo ≤ ${numTxt(cfg.foodCostTarget)} %)</span></td><td><span class="pill ${c.foodCost * 100 <= C.num(cfg.foodCostTarget) ? "ok" : c.foodCost * 100 <= C.num(cfg.foodCostTarget) + 5 ? "warn" : "bad"}">${pct(c.foodCost)}</span></td></tr>
        ${c.hasMenu ? `<tr><td>Diferencia con el recomendado</td><td>${signEur(c.diff)}</td></tr>` : ""}
      </table>${verdict}`;
    $("#allg").innerHTML = algChips(dishAllergens(d));
    V.stack($("#chSplit"), {
      parts: [{ label: "Ingredientes", value: c.ingPP }, { label: "Mano de obra", value: c.laborPP }, { label: "Beneficio", value: Math.max(0, c.profit) }, { label: "IVA", value: c.vatAmount }],
      fmt: eur, total: c.profit < 0 ? undefined : c.sale,
    });
    const q = C.num(d.sold);
    $("#monthly").innerHTML = q > 0 ? `<table class="sum">
        <tr><td>Ventas al mes (IVA incl.)</td><td>${eur(c.sale * q)}</td></tr>
        <tr><td>Gasto en ingredientes</td><td>${eur(c.ingPP * q)}</td></tr>
        <tr><td>Mano de obra</td><td>${eur(c.laborPP * q)}</td></tr>
        <tr><td>IVA a pagar</td><td>${eur(c.vatAmount * q)}</td></tr>
        <tr class="hl"><td>Beneficio al mes</td><td>${eur(c.profit * q)}</td></tr></table>` : "";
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
    toast("Precio en carta: " + eur(c.recommended));
  });
  $("#print").addEventListener("click", () => window.print());
  V.wireCards(view);
  $("#dup").addEventListener("click", () => {
    const copy = { ...clone(d), id: uid("d"), name: (d.name || "Plato") + " (copia)" };
    data.dishes.push(copy);
    save();
    go("#/plato/" + copy.id);
    toast("Plato duplicado");
  });
  $("#del").addEventListener("click", () => {
    if (!confirm(`¿Eliminar el plato «${d.name || "sin nombre"}»? No se puede deshacer.`)) return;
    data.dishes = data.dishes.filter((x) => x !== d);
    save();
    go("#/platos");
    toast("Plato eliminado");
  });

  cleanup = () => {
    // Quitar líneas vacías y platos nuevos que se quedaron sin nada
    let changed = false;
    const before = d.lines.length;
    d.lines = d.lines.filter((l) => l.ing);
    if (before !== d.lines.length) changed = true;
    if (!d.name.trim() && !d.lines.length) { data.dishes = data.dishes.filter((x) => x !== d); changed = true; }
    else if (!d.name.trim()) { d.name = "Plato sin nombre"; changed = true; }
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
    <h1>Ingredientes</h1>
    <p class="lead">Registra lo que compras: nombre, cantidad comprada y precio. Si cambias un precio, todos los platos se recalculan solos.</p>
    <div class="toolbar"><input type="search" id="q" placeholder="Buscar ingrediente o proveedor…" value="${esc(ingQuery)}"><button class="btn primary" id="add">＋ Nuevo</button></div>
    <div id="res"></div>`;
  const draw = () => {
    const q = ingQuery.toLowerCase();
    const list = data.ingredients.filter((i) => !q || [i.name, i.cat, i.prov].join(" ").toLowerCase().includes(q)).sort(byName);
    $("#res").innerHTML = list.length
      ? groupBy(list, "cat").map(([cat, is]) => `<div class="cat-h">${esc(cat)}</div><div class="list">${is.map((i) => {
          const n = usedIn(i.id).length;
          return `<a class="item" href="#/ing/${i.id}"><div class="grow"><div class="t">${esc(i.name || "(sin nombre)")}</div>
            <div class="s">${esc(numTxt(i.qty))} ${esc(i.unit)} por ${eur(C.num(i.price))}${i.incVat ? " (IVA incl.)" : ""}${i.prov ? " · " + esc(i.prov) : ""}</div></div>
            <div class="v"><b>${eur3(C.netCost(i))}<span class="small muted">/${esc(i.unit)}</span></b><span class="small muted">${C.belowPar(i) ? '<span class="tx tx-bad">! stock bajo</span>' : n ? `en ${n} plato${n > 1 ? "s" : ""}` : "sin usar"}</span></div></a>`;
        }).join("")}</div>`).join("")
      : `<div class="empty-state"><b>${q ? "No se encontró ningún ingrediente" : "Todavía no hay ingredientes"}</b>${q ? "" : "Pulsa «＋ Nuevo» para registrar el primero."}</div>`;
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
  view.innerHTML = `
    <a class="back" href="${back}">‹ ${returnTo ? "Volver al plato" : "Ingredientes"}</a>
    <div class="card" id="form">
      ${field("Nombre del ingrediente", inTxt("name", i.name, "Ej.: Gouda joven"))}
      <div class="grid2">
        ${field("Categoría", inTxt("cat", i.cat, "Ej.: Lácteos", "icats"))}
        ${field("Proveedor", inTxt("prov", i.prov, "Ej.: Sligro", "iprovs"))}
      </div>${datalist("icats", cats(data.ingredients))}${datalist("iprovs", [...new Set(data.ingredients.map((x) => x.prov).filter(Boolean))])}
      ${field("Formato de compra (opcional)", inTxt("fmt", i.fmt, "Ej.: Saco 10 kg, Caja 12 ud"))}
      <h2 style="margin-top:6px">Compra</h2>
      ${field("Unidad", seg("unit", i.unit, [["kg", "kg"], ["l", "litros"], ["ud", "unidades"]]))}
      <div class="grid2">
        ${field("Cantidad comprada", inNum("qty", i.qty, `<span id="uu">${esc(i.unit)}</span>`), "Ej.: 0,5 kg = 500 g")}
        ${field("Precio pagado", inNum("price", i.price, "€"))}
      </div>
      <label class="check"><input type="checkbox" data-k="incVat" ${i.incVat ? "checked" : ""}> El precio que puse incluye IVA</label>
      <div id="vatbox" ${i.incVat ? "" : "hidden"}>${field("IVA del ingrediente", seg("vat", i.vat ?? cfg.vatFood, [[cfg.vatFood, numTxt(cfg.vatFood) + " %"], [cfg.vatAlcohol, numTxt(cfg.vatAlcohol) + " %"]], "num"), "Se quita para calcular el costo real (el IVA de las compras lo recuperas).")}</div>
      ${field("Rendimiento (parte aprovechable)", inNum("yld", i.yld, "%", "100"), "Lo que queda tras limpiar, pelar o cocinar. Ej.: patata pelada 80 %, pescado entero 50 %, aceite 100 %.")}
    </div>
    <div class="card" id="out"></div>
    <h2>Inventario</h2>
    <div class="card" id="invf">
      <div class="grid2">
        ${field("Stock actual", inNum("stock", i.stock, `<span class="uu">${esc(i.unit)}</span>`, "0"), "Lo que hay ahora. Se actualiza con compras y recuentos.")}
        ${field("Stock mínimo", inNum("par", i.par, `<span class="uu">${esc(i.unit)}</span>`, "0"), "Por debajo de esto, entra en el pedido sugerido.")}
      </div>
      ${field("Dónde se guarda", seg("loc", i.loc || "", LOCS.map((l) => [l, l])))}
      <div id="sval" class="note info"></div>
    </div>
    <h2>Alérgenos</h2>
    <div class="card"><p class="small muted" style="margin-top:0">Marca los que contiene. Los platos que lo usan los muestran solos.</p><div class="algs pick" id="algp">${ALLERGENS.map(([k, l]) => `<button type="button" class="alg ${(i.allergens || []).includes(k) ? "on" : ""}" data-alg="${k}" aria-pressed="${(i.allergens || []).includes(k)}">${l}</button>`).join("")}</div></div>
    <h2>Precio y compras</h2>
    ${V.card({ id: "chHist", title: "Evolución del precio", sub: `€ por ${esc(i.unit)} sin IVA, según las compras registradas.`, extra: `<div class="actions"><button class="btn primary" id="buyIng">＋ Registrar compra</button></div>` })}
    <div id="used"></div>
    <div class="actions"><button class="btn danger" id="del">Eliminar ingrediente</button></div>`;

  const draw = () => {
    const up = C.unitPrice(i), net = C.netCost(i), su = C.smallUnit(i.unit);
    const per100 = i.unit === "ud" ? "" : ` · ${eur3(net / 10)} por 100 ${su}`;
    $("#uu").textContent = i.unit;
    $$(".uu").forEach((x) => (x.textContent = i.unit));
    $("#sval").innerHTML = `Valor del stock: <b>${eur(C.stockValue(i))}</b>${C.belowPar(i) ? ` · <span class="tx tx-bad">! por debajo del mínimo</span>` : ""}`;
    const h = [...(i.hist || [])];
    const cur = Math.round(C.unitPrice(i) * 10000) / 10000;
    if (cur > 0 && (!h.length || Math.abs(h.at(-1).p - cur) > 0.0001)) h.push({ d: today(), p: cur, now: true });
    if (!h.length) $("#chHist .chart-body").innerHTML = `<p class="viz-empty">Pon el precio pagado o registra una compra para empezar el historial.</p>`;
    else V.line($("#chHist"), {
      series: [{ name: "Precio", points: h.map((x) => ({ x: new Date(x.d + "T12:00:00"), y: x.p })) }],
      fmtY: eur3, fmtX: shortDate,
      tableHead: ["Fecha", `€/${i.unit} sin IVA`, "Cambio"],
      tableRows: h.map((x, k) => [fmtDate(x.d) + (x.now ? " (actual)" : ""), eur3(x.p), k ? `${x.p / h[k - 1].p - 1 >= 0 ? "+" : ""}${pct(x.p / h[k - 1].p - 1)}` : "—"]),
    });
    $("#vatbox").hidden = !i.incVat;
    $("#out").innerHTML = `<table class="sum">
      <tr><td>Precio por ${i.unit} (sin IVA)</td><td>${eur3(up)}</td></tr>
      <tr class="sub"><td>÷ rendimiento ${numTxt(i.yld || 100)} %</td><td></td></tr>
      <tr class="hl"><td>COSTO NETO por ${i.unit}</td><td>${eur3(net)}</td></tr>
      <tr class="sub"><td colspan="2">Lo que cuesta de verdad cada ${i.unit} aprovechable${per100}.</td></tr></table>`;
    const u = usedIn(i.id);
    $("#used").innerHTML = u.length ? `<h2>Se usa en ${u.length} plato${u.length > 1 ? "s" : ""}</h2><div class="list">${u.map((d) => {
      const c = C.calcDish(d, data);
      return `<a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span><div class="grow"><div class="t">${esc(d.name)}</div><div class="s">Costo/ración ${eur(c.costPP)}</div></div><div class="v"><b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span></div></a>`;
    }).join("")}</div>` : "";
  };
  bind($("#form"), i, draw);
  bind($("#invf"), i, draw);
  $("#algp").addEventListener("click", (e) => {
    const b = e.target.closest("[data-alg]");
    if (!b) return;
    const k = b.dataset.alg;
    i.allergens ||= [];
    i.allergens = i.allergens.includes(k) ? i.allergens.filter((x) => x !== k) : [...i.allergens, k];
    b.classList.toggle("on"); b.setAttribute("aria-pressed", b.classList.contains("on"));
    save();
  });
  $("#buyIng").addEventListener("click", () => openPurchase(i.id));
  V.wireCards(view);
  $("#del").addEventListener("click", () => {
    const u = usedIn(i.id);
    const msg = u.length
      ? `«${i.name}» se usa en ${u.length} plato(s): ${u.map((d) => d.name).join(", ")}.\n¿Eliminarlo y quitarlo de esas recetas?`
      : `¿Eliminar «${i.name || "sin nombre"}»?`;
    if (!confirm(msg)) return;
    data.ingredients = data.ingredients.filter((x) => x !== i);
    data.dishes.forEach((d) => (d.lines = (d.lines || []).filter((l) => l.ing !== i.id)));
    save();
    returnTo = "";
    go("#/ingredientes");
    toast("Ingrediente eliminado");
  });
  cleanup = () => {
    if (!i.name.trim() && !C.num(i.price) && !usedIn(i.id).length) {
      data.ingredients = data.ingredients.filter((x) => x !== i);
      save();
    } else {
      if (!i.name.trim()) i.name = "Ingrediente sin nombre";
      const before = JSON.stringify(i.hist || []);
      recordPrice(i);
      if (!i.name.trim() || before !== JSON.stringify(i.hist)) save();
    }
    returnTo = "";
  };
  draw();
}

/* ───────────────────────── Ajustes ───────────────────────── */
function vAjustes() {
  const cfg = data.config;
  view.innerHTML = `
    <h1>Ajustes</h1>
    <p class="lead">Valores que usan todos los platos. Cualquier cambio recalcula todo al momento.</p>
    <div id="cfg">
    <div class="card">
      ${field("Nombre del restaurante", inTxt("name", cfg.name))}
      <div class="grid2">
        ${field("IVA comida", inNum("vatFood", cfg.vatFood, "%"), "Países Bajos: 9 % comida y bebidas sin alcohol.")}
        ${field("IVA alcohol", inNum("vatAlcohol", cfg.vatAlcohol, "%"), "21 % bebidas alcohólicas.")}
      </div>
    </div>
    <h2>Margen y precio</h2>
    <div class="card">
      <div class="grid2">
        ${field("Margen de beneficio general", inNum("margin", cfg.margin, "%"), "Lo que queda tras pagar ingredientes y cocina. Habitual: 40–55 %. Cubre alquiler, luz, gas y tu beneficio.")}
        ${field("Food cost objetivo", inNum("foodCostTarget", cfg.foodCostTarget, "%"), "Ingredientes ÷ precio sin IVA. Normal: 25–35 %.")}
      </div>
      ${field("Redondear el precio hacia arriba a", seg("rounding", cfg.rounding, [[0, "No"], [0.1, "0,10 €"], [0.5, "0,50 €"], [1, "1 €"]], "num"))}
      ${field("Varios y condimentos", inNum("misc", cfg.misc, "%"), "Se suma a los ingredientes: aceite de fritura, sal, especias, mermas no medidas.")}
    </div>
    <h2>Mano de obra de cocina</h2>
    <div class="card">
      ${field("Cómo se calcula", seg("laborMethod", cfg.laborMethod, [["min", "Por minutos (recomendado)"], ["pct", "% sobre ingredientes"]]))}
      <div id="lmin">
        ${field("Costo mensual del personal de cocina", inNum("staffCost", cfg.staffCost, "€"), "Sueldos brutos + seguros sociales de cocineros, ayudantes, friegaplatos.")}
        <div class="grid2">
          ${field("Horas trabajadas al mes", inNum("staffHours", cfg.staffHours, "h"), "Ej.: 3 personas × 40 h × 4,33 ≈ 520 h.")}
          ${field("Tiempo productivo", inNum("productive", cfg.productive, "%"), "Parte del turno elaborando platos. Suele ser 65–85 %.")}
        </div>
        <div class="note info" id="permin"></div>
      </div>
      <div id="lpct">${field("% de mano de obra sobre ingredientes", inNum("laborPct", cfg.laborPct, "%"), "Opción rápida si no conoces sueldos ni tiempos.")}</div>
    </div>
    </div>

    <h2>Tus datos</h2>
    <div class="card">
      <p class="small muted" style="margin-top:0">Los datos se guardan en la nube y en este teléfono: puedes usar la app en el móvil y en el ordenador.</p>
      <div class="actions" style="margin-top:0">
        <button class="btn" id="csvD">Descargar platos (Excel)</button>
        <button class="btn" id="csvI">Descargar ingredientes e inventario (Excel)</button>
        <button class="btn" id="bk">Copia de seguridad</button>
        <label class="btn" for="restore">Restaurar copia<input type="file" id="restore" accept=".json,application/json" hidden></label>
      </div>
      <div class="actions">
        <button class="btn danger small" id="seed">Volver a los ejemplos</button>
        <button class="btn danger small" id="wipe">Empezar de cero</button>
      </div>
    </div>

    <details class="help card"><summary>¿Cómo se calcula todo?</summary>
      <p><b>1. Costo neto del ingrediente</b> = precio pagado ÷ cantidad comprada ÷ rendimiento. Si pagaste 9 € por 10 kg de patata y aprovechas el 80 %, cada kg útil cuesta 1,13 €.</p>
      <p><b>2. Costo de ingredientes del plato</b> = suma de (cantidad × costo neto) + % de varios.</p>
      <p><b>3. Mano de obra</b> = minutos del plato × costo por minuto de cocina.</p>
      <p><b>4. Costo por ración</b> = (ingredientes + mano de obra) ÷ raciones.</p>
      <p><b>5. Precio recomendado</b> = costo por ración ÷ (1 − margen) + IVA, redondeado hacia arriba.</p>
      <p><b>6. Beneficio</b> = precio de venta sin IVA − costo por ración. El IVA no es tuyo: se paga a Hacienda (Belastingdienst).</p>
      <p><b>7. Ingeniería de menú</b> (Kasavana-Smith): cada plato se clasifica por popularidad y margen de contribución en Estrella, Caballo, Enigma o Perro.</p>
      <p><b>8. Food cost real</b> = (inventario inicial + compras − inventario final) ÷ ventas sin IVA del periodo. Compáralo con el teórico: la diferencia son mermas, porciones o invitaciones.</p>
      <p><b>9. Análisis ABC</b>: los pocos ingredientes que suman el 80 % del gasto (clase A) son los que hay que controlar más.</p>
      <p><b>Semáforo:</b> verde si el margen real llega al objetivo, ámbar si está hasta 5 puntos por debajo y rojo si está más abajo.</p>
    </details>`;

  const draw = () => {
    $("#lmin").hidden = cfg.laborMethod === "pct";
    $("#lpct").hidden = cfg.laborMethod !== "pct";
    $("#permin").innerHTML = `Costo por minuto de cocina: <b>${eur3(C.costPerMinute(cfg))}</b> (${eur(C.costPerMinute(cfg) * 60)} la hora productiva).`;
  };
  bind($("#cfg"), cfg, draw);
  draw();

  $("#csvD").addEventListener("click", () => {
    const head = ["Plato", "Categoría", "Raciones", "IVA %", "Ingredientes/ración", "Mano de obra/ración", "Costo producción/ración", "Margen objetivo", "Precio recomendado (IVA incl.)", "Precio venta (IVA incl.)", "Precio venta sin IVA", "Beneficio/ración", "Margen real", "Food cost", "Raciones/mes", "Beneficio/mes"];
    const rows = [...data.dishes].sort(byName).map((d) => {
      const c = C.calcDish(d, data);
      return [d.name, d.cat, c.portions, c.vatPct, c.ingPP, c.laborPP, c.costPP, c.margin, c.recommended, c.sale, c.saleNet, c.profit, c.realMargin, c.foodCost, C.num(d.sold) || "", C.num(d.sold) ? c.profit * C.num(d.sold) : ""];
    });
    download("bar-buuf-platos.csv", csv([head, ...rows]), "text/csv");
  });
  $("#csvI").addEventListener("click", () => {
    const head = ["Ingrediente", "Categoría", "Proveedor", "Formato", "Precio pagado", "Incluye IVA", "Cantidad", "Unidad", "Precio por unidad sin IVA", "Rendimiento %", "Costo neto por unidad", "Usado en platos", "Ubicación", "Stock", "Stock mínimo", "Valor stock", "Alérgenos"];
    const rows = [...data.ingredients].sort(byName).map((i) => [i.name, i.cat, i.prov, i.fmt, C.num(i.price), i.incVat ? "Sí" : "No", C.num(i.qty), i.unit, C.unitPrice(i), C.num(i.yld || 100), C.netCost(i), usedIn(i.id).length, i.loc || "", C.num(i.stock), C.num(i.par), C.stockValue(i), (i.allergens || []).map((a) => ALG[a]).join(", ")]);
    download("bar-buuf-ingredientes.csv", csv([head, ...rows]), "text/csv");
  });
  $("#bk").addEventListener("click", () => download(`bar-buuf-copia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), "application/json"));
  $("#restore").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.ingredients) || !Array.isArray(d.dishes)) throw 0;
      if (!confirm(`¿Sustituir todos los datos por la copia (${d.ingredients.length} ingredientes, ${d.dishes.length} platos)?`)) return;
      data = fix(d);
      save();
      render();
      toast("Copia restaurada");
    } catch {
      toast("Ese archivo no es una copia válida de Bar Buuf.");
    }
  });
  $("#seed").addEventListener("click", () => {
    if (!confirm("¿Sustituir todo por los datos de ejemplo de la plantilla? Se perderán tus cambios (haz antes una copia de seguridad).")) return;
    data = fix(clone(SEED));
    save();
    render();
    toast("Datos de ejemplo cargados");
  });
  $("#wipe").addEventListener("click", () => {
    if (!confirm("¿Borrar todos los ingredientes y platos para empezar de cero? Los ajustes se mantienen. Haz antes una copia de seguridad si la quieres.")) return;
    data.ingredients = [];
    data.dishes = [];
    data.purchases = [];
    data.closings = [];
    data.config.demo = false;
    save();
    render();
    toast("Listo: empieza añadiendo tus ingredientes");
  });
}

// CSV para Excel en español: separador «;» y coma decimal
function csv(rows) {
  const cell = (v) => {
    if (typeof v === "number") return String(Math.round(v * 10000) / 10000).replace(".", ",");
    const s = String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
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
setSync(localStorage.getItem(LS_DIRTY) === "1" ? "saving" : "local");
render();
pull(true);
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");

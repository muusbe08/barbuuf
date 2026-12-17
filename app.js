import { SEED } from "./seed.js";
import * as C from "./calc.js";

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
  d.config = { ...SEED.config, ...(d.config || {}) };
  d.ingredients ||= [];
  d.dishes ||= [];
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
      <p class="muted">Escribe el código de acceso para ver y editar el escandallo.</p>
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

function groupBy(list, key) {
  const g = new Map();
  list.forEach((x) => {
    const k = (x[key] || "").trim() || "Sin categoría";
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(x);
  });
  return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
}
const cats = (list) => [...new Set(list.map((x) => (x.cat || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
const datalist = (id, list) => `<datalist id="${id}">${list.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;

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
const isEditing = () => current.page === "plato" || current.page === "ing" || current.page === "ajustes";

function render() {
  cleanup?.();
  cleanup = null;
  const [page = "resumen", id = ""] = location.hash.replace(/^#\/?/, "").split("/");
  const prev = current;
  current = { page, id: decodeURIComponent(id) };
  const tab = { plato: "platos", ing: "ingredientes" }[page] || page;
  $$(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  const fn = { resumen: vResumen, platos: vPlatos, plato: vPlato, ingredientes: vIngredientes, ing: vIng, ajustes: vAjustes }[page] || vResumen;
  fn(current.id);
  if (prev.page !== page || prev.id !== current.id) window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);
const go = (h) => (location.hash = h);

/* ───────────────────────── Resumen ───────────────────────── */
function vResumen() {
  const cfg = data.config;
  const rows = data.dishes.map((d) => ({ d, c: C.calcDish(d, data) })).filter((r) => r.c.status !== "empty");
  const avg = (f) => (rows.length ? rows.reduce((s, r) => s + f(r), 0) / rows.length : 0);
  const bad = rows.filter((r) => r.c.status === "bad");
  const under = rows.filter((r) => r.c.hasMenu && r.c.diff < -0.004);
  const sold = rows.filter((r) => C.num(r.d.sold) > 0);
  rows.sort((a, b) => b.c.profit - a.c.profit);

  let month = "";
  if (sold.length) {
    const t = sold.reduce(
      (s, { d, c }) => {
        const q = C.num(d.sold);
        s.gross += c.sale * q; s.vat += c.vatAmount * q; s.net += c.saleNet * q;
        s.ing += c.ingPP * q; s.lab += c.laborPP * q; s.profit += c.profit * q; s.units += q;
        return s;
      },
      { gross: 0, vat: 0, net: 0, ing: 0, lab: 0, profit: 0, units: 0 }
    );
    month = `<h2>📅 Mes estimado (${t.units.toLocaleString("es-ES")} raciones de ${sold.length} platos)</h2>
    <div class="card"><table class="sum">
      <tr><td>Ventas (IVA incluido)</td><td>${eur(t.gross)}</td></tr>
      <tr class="sub"><td>− IVA (BTW) a pagar a Hacienda</td><td>${eur(t.vat)}</td></tr>
      <tr class="tot"><td>Ventas sin IVA</td><td>${eur(t.net)}</td></tr>
      <tr><td>− Gasto en ingredientes</td><td>${eur(t.ing)}</td></tr>
      <tr><td>− Mano de obra de cocina</td><td>${eur(t.lab)}</td></tr>
      <tr class="hl"><td>Beneficio de los platos</td><td>${eur(t.profit)}</td></tr>
    </table><p class="small muted" style="margin:8px 0 0">Según las «raciones vendidas al mes» que pongas en cada plato. Con este beneficio se pagan alquiler, luz, gas y demás gastos.</p></div>`;
  }

  view.innerHTML = `
    <h1>Resumen de ${esc(cfg.name || "Bar Buuf")}</h1>
    <p class="lead">Precios con IVA (BTW) incluido: ${numTxt(cfg.vatFood)} % comida y bebidas sin alcohol, ${numTxt(cfg.vatAlcohol)} % bebidas alcohólicas. Margen objetivo: ${numTxt(cfg.margin)} %.</p>
    <div class="kpis">
      <div class="kpi"><small>Platos</small><b>${rows.length}</b><i>con receta</i></div>
      <div class="kpi"><small>Beneficio medio</small><b>${eur(avg((r) => r.c.profit))}</b><i>por ración</i></div>
      <div class="kpi"><small>Margen medio</small><b>${pct(avg((r) => r.c.realMargin))}</b><i>objetivo ${numTxt(cfg.margin)} %</i></div>
      <div class="kpi"><small>Food cost medio</small><b>${pct(avg((r) => r.c.foodCost))}</b><i>objetivo ≤ ${numTxt(cfg.foodCostTarget)} %</i></div>
    </div>
    ${bad.length || under.length ? `<h2>⚠️ Revisar</h2><div class="list">${[...new Set([...bad, ...under])].map(({ d, c }) => `
      <a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span><div class="grow"><div class="t">${esc(d.name)}</div>
      <div class="s">${c.hasMenu && c.diff < -0.004 ? `Cobras ${eur(c.sale)}; se recomienda ${eur(c.recommended)} (${eur(-c.diff)} menos)` : `Margen ${pct(c.realMargin)}, por debajo del objetivo`}</div></div>
      <div class="v"><span class="pill ${c.status}">${pct(c.realMargin)}</span></div></a>`).join("")}</div>` : ""}
    <h2>🏆 Rentabilidad por plato</h2>
    <div class="legend"><span><i class="dot ok"></i>Rentable</span><span><i class="dot warn"></i>Justo (hasta 5 puntos bajo el objetivo)</span><span><i class="dot bad"></i>Poco rentable</span></div>
    ${rows.length ? `<div class="list">${rows.map(({ d, c }) => `
      <a class="item" href="#/plato/${d.id}"><span class="dot ${c.status}"></span>
        <div class="grow"><div class="t">${esc(d.name)}</div>
        <div class="s">Venta ${eur(c.sale)}${c.hasMenu ? "" : " (recomendado)"} · Costo ${eur(c.costPP)}</div></div>
        <div class="v"><b>${signEur(c.profit)}</b><span class="pill ${c.status}">${pct(c.realMargin)}</span></div></a>`).join("")}</div>`
      : `<div class="empty-state card"><b>Aún no hay platos con receta</b>Empieza registrando tus ingredientes y luego crea tus platos.<div class="actions" style="justify-content:center"><a class="btn primary" href="#/ingredientes">Ir a ingredientes</a></div></div>`}
    ${month}
    <div class="actions"><a class="btn primary" href="#/platos">🍽️ Ver y editar platos</a><a class="btn" href="#/ingredientes">🥕 Ingredientes</a></div>`;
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
    </div>

    <h2>🧾 Receta: ingredientes y cantidades</h2>
    <div class="card">
      <p class="small muted" style="margin:0 0 4px">Cantidad <b>limpia</b> que lleva la receta completa (en g, ml o unidades). Las mermas ya se cuentan en el ingrediente.</p>
      <div id="lines"></div>
      <button class="btn block" id="addLine" style="margin-top:10px">＋ Añadir ingrediente</button>
    </div>

    <h2>💶 Costo de producción</h2>
    <div class="card" id="cost"></div>

    <h2>🏷️ Precio de venta</h2>
    <div class="card" id="price">
      ${field("Margen de beneficio para este plato", inNum("margin", d.margin, "%", `${numTxt(cfg.margin)} (general)`, "opt"), `Déjalo vacío para usar el margen general (${numTxt(cfg.margin)} %). Es el % del precio sin IVA que te queda después de pagar ingredientes y cocina.`)}
      <div id="rec"></div>
      <div class="row" style="align-items:flex-end;margin-top:12px">
        <div class="grow">${field("Precio en carta (IVA incluido)", inNum("menuPrice", d.menuPrice, "€", "Vacío = recomendado", "opt"))}</div>
        <button class="btn dark" id="useRec" style="margin-bottom:12px">Usar recomendado</button>
      </div>
    </div>

    <h2>📈 Rentabilidad</h2>
    <div class="card" id="profit"></div>

    <div class="card">
      ${field("Raciones vendidas al mes (opcional)", inNum("sold", d.sold, "rac.", "Ej.: 120", "opt"), "Para calcular cuánto dinero entra y se gasta al mes con este plato.")}
      <div id="monthly"></div>
    </div>

    <div class="actions"><button class="btn" id="dup">⧉ Duplicar plato</button><button class="btn danger" id="del">🗑 Eliminar plato</button></div>`;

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
  const ing = { id: uid("i"), name: "", cat: "", prov: "", fmt: "", price: null, qty: 1, unit: "kg", yld: 100, vat: data.config.vatFood, incVat: false };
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
            <div class="v"><b>${eur3(C.netCost(i))}<span class="small muted">/${esc(i.unit)}</span></b><span class="small muted">${n ? `en ${n} plato${n > 1 ? "s" : ""}` : "sin usar"}</span></div></a>`;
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
    <div id="used"></div>
    <div class="actions"><button class="btn danger" id="del">🗑 Eliminar ingrediente</button></div>`;

  const draw = () => {
    const up = C.unitPrice(i), net = C.netCost(i), su = C.smallUnit(i.unit);
    const per100 = i.unit === "ud" ? "" : ` · ${eur3(net / 10)} por 100 ${su}`;
    $("#uu").textContent = i.unit;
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
    } else if (!i.name.trim()) {
      i.name = "Ingrediente sin nombre";
      save();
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
        <button class="btn" id="csvD">⬇ Resumen de platos (Excel)</button>
        <button class="btn" id="csvI">⬇ Lista de ingredientes (Excel)</button>
        <button class="btn" id="bk">💾 Copia de seguridad</button>
        <label class="btn" for="restore">♻ Restaurar copia<input type="file" id="restore" accept=".json,application/json" hidden></label>
      </div>
      <div class="actions">
        <button class="btn danger small" id="seed">Volver a los ejemplos</button>
        <button class="btn danger small" id="wipe">Empezar de cero</button>
      </div>
    </div>

    <details class="help card"><summary>📘 ¿Cómo se calcula todo?</summary>
      <p><b>1. Costo neto del ingrediente</b> = precio pagado ÷ cantidad comprada ÷ rendimiento. Si pagaste 9 € por 10 kg de patata y aprovechas el 80 %, cada kg útil cuesta 1,13 €.</p>
      <p><b>2. Costo de ingredientes del plato</b> = suma de (cantidad × costo neto) + % de varios.</p>
      <p><b>3. Mano de obra</b> = minutos del plato × costo por minuto de cocina.</p>
      <p><b>4. Costo por ración</b> = (ingredientes + mano de obra) ÷ raciones.</p>
      <p><b>5. Precio recomendado</b> = costo por ración ÷ (1 − margen) + IVA, redondeado hacia arriba.</p>
      <p><b>6. Beneficio</b> = precio de venta sin IVA − costo por ración. El IVA no es tuyo: se paga a Hacienda (Belastingdienst).</p>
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
    const head = ["Ingrediente", "Categoría", "Proveedor", "Formato", "Precio pagado", "Incluye IVA", "Cantidad", "Unidad", "Precio por unidad sin IVA", "Rendimiento %", "Costo neto por unidad", "Usado en platos"];
    const rows = [...data.ingredients].sort(byName).map((i) => [i.name, i.cat, i.prov, i.fmt, C.num(i.price), i.incVat ? "Sí" : "No", C.num(i.qty), i.unit, C.unitPrice(i), C.num(i.yld || 100), C.netCost(i), usedIn(i.id).length]);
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

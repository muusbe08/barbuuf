// Revisor automático de Keuken: el mismo código trabaja en el teléfono, en el servidor y en el Excel.
//  · sanitize(): arregla solo lo que es seguro arreglar (recetas que apuntan a ingredientes borrados,
//    números imposibles, duplicados, ingredientes vacíos…). Es idempotente: pasarlo dos veces no cambia nada.
//  · review(): lista lo que necesita una persona (precios que faltan, platos que pierden dinero, stock bajo…).
import * as C from "./calc.js";

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const t3 = (es, en, nl) => ({ es, en, nl });

// deep = false: arreglos rápidos que no molestan mientras alguien escribe (en cada guardado).
// deep = true: limpieza completa (al abrir la app, en el servidor, en el Excel y en la revisión diaria).
export function sanitize(d, deep = false) {
  const fixes = [];
  const note = (k, n = 1) => { if (n) fixes.push({ k, n }); };
  if (!d || typeof d !== "object") return fixes;
  ["ingredients", "dishes", "purchases", "moves"].forEach((k) => { if (!Array.isArray(d[k])) d[k] = []; });

  // Identificadores repetidos (pasa si dos dispositivos copian a la vez)
  const dedupe = (k) => {
    const seen = new Set(), before = d[k].length;
    d[k] = d[k].filter((o) => o && typeof o === "object" && o.id && !seen.has(o.id) && seen.add(o.id));
    note("dup-" + k, before - d[k].length);
  };
  ["ingredients", "dishes", "purchases", "moves"].forEach(dedupe);

  const ids = new Set(d.ingredients.map((i) => i.id));
  const byId = Object.fromEntries(d.ingredients.map((i) => [i.id, i]));

  // Líneas de receta que apuntan a un ingrediente que ya no existe, y unidades que no encajan
  d.dishes.forEach((dish) => {
    if (!Array.isArray(dish.lines)) dish.lines = [];
    const before = dish.lines.length;
    dish.lines = dish.lines.filter((l) => l && (!l.ing || ids.has(l.ing)));
    note("orphan-line", before - dish.lines.length);
    dish.lines.forEach((l) => { if (l.ing && l.u && !C.unitsFor(byId[l.ing]).includes(l.u)) { delete l.u; note("unit"); } });
  });
  const pb = d.purchases.length;
  d.purchases = d.purchases.filter((p) => ids.has(p.ing));
  note("orphan-purchase", pb - d.purchases.length);
  const mb = d.moves.length;
  d.moves = d.moves.filter((m) => !m.ing || ids.has(m.ing));
  note("orphan-move", mb - d.moves.length);

  if (!deep) return fixes;

  const cfg = (d.config ||= {});
  const cfgNum = (k, def, lo, hi) => { const v = C.num(cfg[k]); if (cfg[k] !== undefined && cfg[k] !== "" && (!Number.isFinite(v) || v < lo || v > hi)) { cfg[k] = def; note("config"); } };
  cfgNum("vatFood", 9, 0, 50); cfgNum("margin", 65, 0, 99); cfgNum("misc", 3, 0, 100); cfgNum("foodCostTarget", 30, 1, 100); cfgNum("laborPct", 0, 0, 500);

  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  d.ingredients.forEach((i) => {
    const nm = clean(i.name); if (nm !== (i.name ?? "")) { i.name = nm; note("trim"); }
    if (!(C.num(i.qty) > 0)) { i.qty = 1; note("qty"); }
    if (i.price !== null && i.price !== undefined && i.price !== "" && !(C.num(i.price) >= 0)) { i.price = null; note("price"); }
    const y = C.num(i.yld);
    if (i.yld !== undefined && i.yld !== "" && !(y > 0 && y <= 400)) { i.yld = 100; note("yield"); }
    if (i.stock !== undefined && i.stock !== null && i.stock !== "" && !(C.num(i.stock) >= 0)) { i.stock = 0; note("stock"); }
    if (i.par !== undefined && i.par !== null && i.par !== "" && !(C.num(i.par) >= 0)) { i.par = null; note("par"); }
  });
  // Ingredientes vacíos (sin nombre, sin precio y sin usar en ninguna receta)
  const used = new Set(d.dishes.flatMap((x) => x.lines.map((l) => l.ing)).filter(Boolean));
  const empty = (i) => !used.has(i.id) && (!i.name || /^ingrediente sin nombre$/i.test(i.name)) && !(C.num(i.price) > 0) && !(C.num(i.stock) > 0);
  const ib = d.ingredients.length;
  d.ingredients = d.ingredients.filter((i) => !empty(i));
  note("empty-ing", ib - d.ingredients.length);

  d.dishes.forEach((x) => {
    const nm = clean(x.name); if (nm !== (x.name ?? "")) { x.name = nm; note("trim"); }
    if (!(C.num(x.portions) > 0)) { x.portions = 1; note("portions"); }
    if (x.minutes !== undefined && x.minutes !== "" && !(C.num(x.minutes) >= 0)) { x.minutes = 0; note("minutes"); }
    if (x.menuPrice !== null && x.menuPrice !== undefined && x.menuPrice !== "" && !(C.num(x.menuPrice) >= 0)) { x.menuPrice = null; note("menu"); }
    x.lines.forEach((l) => { if (l.q !== "" && l.q !== undefined && !(C.num(l.q) >= 0)) { l.q = 0; note("line-q"); } });
  });
  return fixes;
}

// Lo que una persona tiene que mirar. lvl: bad (pierde dinero) · warn (revisar) · info
export function review(d) {
  const out = [];
  const cfg = d.config || {};
  const byId = Object.fromEntries((d.ingredients || []).map((i) => [i.id, i]));
  const used = new Map();
  (d.dishes || []).forEach((x) => (x.lines || []).forEach((l) => l.ing && used.set(l.ing, (used.get(l.ing) || 0) + 1)));
  const nm = (o) => o.name || "—";
  const add = (lvl, href, msg, who) => out.push({ lvl, href, msg, who });

  (d.ingredients || []).forEach((i) => {
    if (used.has(i.id) && !(C.num(i.price) > 0)) add("bad", `#/ing/${i.id}`, t3("no tiene precio y lo usan recetas: sus platos salen más baratos de lo que son.", "has no price and recipes use it: those dishes look cheaper than they are.", "heeft geen prijs en wordt in recepten gebruikt: die gerechten lijken goedkoper dan ze zijn."), nm(i));
    if (C.isPack(i.unit) && !(C.num(i.packQ) > 0)) add("warn", `#/ing/${i.id}`, t3(`falta decir qué trae cada ${i.unit}.`, `the content of each pack is missing.`, `de inhoud van elke verpakking ontbreekt.`), nm(i));
    const h = i.hist || [];
    if (h.length >= 2) { const a = h[h.length - 2].p, b = h[h.length - 1].p; if (a > 0 && b / a - 1 >= 0.05) add("warn", `#/ing/${i.id}`, t3(`ha subido un ${Math.round((b / a - 1) * 100)} % en la última compra.`, `went up ${Math.round((b / a - 1) * 100)}% in the last purchase.`, `is bij de laatste inkoop ${Math.round((b / a - 1) * 100)}% duurder geworden.`), nm(i));
    }
    if (C.num(i.par) > 0 && i.stock !== undefined && i.stock !== null && i.stock !== "" && C.num(i.stock) < C.num(i.par))
      add("warn", `#/inventario`, t3(`queda poco: ${C.num(i.stock)} de ${C.num(i.par)} ${i.unit}.`, `running low: ${C.num(i.stock)} of ${C.num(i.par)} ${i.unit}.`, `bijna op: ${C.num(i.stock)} van ${C.num(i.par)} ${i.unit}.`), nm(i));
  });
  const names = new Map();
  (d.ingredients || []).forEach((i) => { const k = String(i.name || "").toLowerCase().trim(); if (k) names.set(k, [...(names.get(k) || []), i]); });
  names.forEach((list) => { if (list.length > 1) add("warn", `#/ing/${list[1].id}`, t3(`está repetido ${list.length} veces: deja uno solo para que los costos cuadren.`, `appears ${list.length} times: keep just one so costs add up.`, `staat er ${list.length} keer in: houd er één over zodat de kosten kloppen.`), nm(list[0])); });

  const target = C.num(cfg.foodCostTarget) || 30;
  (d.dishes || []).forEach((x) => {
    const lines = x.lines || [];
    if (!lines.some((l) => byId[l.ing])) { if (x.name) add("info", `#/plato/${x.id}`, t3("todavía no tiene receta.", "has no recipe yet.", "heeft nog geen recept."), nm(x)); return; }
    if (lines.some((l) => !l.ing || !(C.num(l.q) > 0))) add("warn", `#/plato/${x.id}`, t3("tiene una línea de receta sin ingrediente o sin cantidad.", "has a recipe line without an ingredient or quantity.", "heeft een receptregel zonder ingrediënt of hoeveelheid."), nm(x));
    const c = C.calcDish(x, d);
    if (c.hasMenu && c.profit < 0) add("bad", `#/plato/${x.id}`, t3("pierde dinero en cada ración con el precio de la carta.", "loses money on every portion at the menu price.", "verliest geld op elke portie tegen de menuprijs."), nm(x));
    else if (c.hasMenu && c.diff < -0.004) add("bad", `#/plato/${x.id}`, t3("se vende por debajo del precio recomendado.", "is sold below the recommended price.", "wordt onder de adviesprijs verkocht."), nm(x));
    else if (c.foodCost * 100 > target + 5) add("warn", `#/plato/${x.id}`, t3(`tiene un food cost del ${Math.round(c.foodCost * 100)} % (objetivo ${target} %).`, `has a ${Math.round(c.foodCost * 100)}% food cost (target ${target}%).`, `heeft een food cost van ${Math.round(c.foodCost * 100)}% (doel ${target}%).`), nm(x));
  });
  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.lvl] - rank[b.lvl]);
}

/* ───────────── Inventario (opcional) ─────────────
   Las cantidades de stock van en la unidad de compra del ingrediente (kg, caja, botella…). */
export const usesInventory = (d) => (d.ingredients || []).some((i) => i.stock !== undefined && i.stock !== null && i.stock !== "") || (d.purchases || []).length > 0;

// Registra una compra: suma al stock y actualiza el costo del ingrediente (último precio o precio medio)
export function applyPurchase(d, p) {
  const i = (d.ingredients || []).find((x) => x.id === p.ing);
  if (!i) return null;
  const qty = C.num(p.qty);
  if (!(qty > 0)) return null;
  const netTotal = p.incVat ? C.num(p.price) / (1 + C.num(p.vat ?? i.vat ?? 9) / 100) : C.num(p.price);
  const newUnit = netTotal / qty;                       // € sin IVA por unidad de compra
  const stock = Math.max(0, C.num(i.stock));
  const oldUnit = C.unitPrice(i);
  const unit = d.config?.costMode === "avg" && stock > 0 && oldUnit > 0 ? (stock * oldUnit + qty * newUnit) / (stock + qty) : newUnit;
  if (unit > 0) {
    const q = C.num(i.qty) > 0 ? C.num(i.qty) : 1;
    i.price = Math.round(unit * q * (i.incVat ? 1 + C.num(i.vat) / 100 : 1) * 10000) / 10000;
  }
  i.stock = Math.round((stock + qty) * 1000) / 1000;
  return i;
}
// Lo que gasta una ración de un plato, en unidades de compra (con la merma incluida)
export function dishUsage(d, dish, portions) {
  const byId = Object.fromEntries((d.ingredients || []).map((i) => [i.id, i]));
  const por = C.num(dish.portions) > 0 ? C.num(dish.portions) : 1;
  const out = [];
  (dish.lines || []).forEach((l) => {
    const ing = byId[l.ing];
    if (!ing) return;
    const net = C.toBuyUnit(l.q, C.lineUnit(l, ing), ing) / por * C.num(portions);
    const y = C.num(ing.yld || 100) / 100;
    out.push({ ing, qty: y > 0 ? net / y : net });
  });
  return out;
}
export const stockValue = (d) => (d.ingredients || []).reduce((s, i) => s + Math.max(0, C.num(i.stock)) * C.unitPrice(i), 0);

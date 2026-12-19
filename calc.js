// Motor de cálculo de Keuken (mismo método que la plantilla "bar buuf.xlsx").
//
//  Ingredientes (con mermas)  = Σ cantidad × costo neto por unidad
//  + Varios / condimentos      = % de Ajustes sobre los ingredientes
//  + Mano de obra              = minutos × costo por minuto   (o % sobre ingredientes)
//  = COSTO TOTAL DE PRODUCCIÓN → ÷ raciones = costo por ración
//  Precio recomendado sin IVA  = costo por ración ÷ (1 − margen)
//  + IVA (BTW 9 % comida) → se redondea hacia arriba = precio recomendado

const n = (v) => {
  const x = typeof v === "string" ? parseFloat(v.replace(",", ".")) : +v;
  return Number.isFinite(x) ? x : 0;
};
export const num = n;

// Unidades de compra como en cocina: peso (kilo, gramo), líquido (litro, mililitro), piezas
// (unidad, docena) y envases (caja, saco, botella…). Un envase dice qué trae (packQ + packU),
// p. ej. «caja de 30 ud» o «botella de 750 ml»; así las recetas pueden usar g, ml o ud.
export const UNITS = { kg: { f: 1000, k: "m" }, g: { f: 1, k: "m" }, l: { f: 1000, k: "v" }, ml: { f: 1, k: "v" }, ud: { f: 1, k: "u" }, doc: { f: 12, k: "u" } };
export const PACKS = ["manojo", "caja", "paquete", "bolsa", "saco", "bandeja", "lata", "tarro", "botella", "garrafa"];
export const BASIC = ["kg", "g", "l", "ml", "ud"];
// Nombres: [es, es plural, en, en plural, nl, nl plural]
export const UNIT_NAMES = {
  kg: ["kg", "kg", "kg", "kg", "kg", "kg"], g: ["g", "g", "g", "g", "g", "g"], l: ["L", "L", "L", "L", "L", "L"], ml: ["ml", "ml", "ml", "ml", "ml", "ml"],
  ud: ["ud", "ud", "pc", "pcs", "st", "st"], doc: ["docena", "docenas", "dozen", "dozen", "dozijn", "dozijn"],
  manojo: ["manojo", "manojos", "bunch", "bunches", "bos", "bossen"], caja: ["caja", "cajas", "box", "boxes", "doos", "dozen"],
  paquete: ["paquete", "paquetes", "pack", "packs", "pak", "pakken"], bolsa: ["bolsa", "bolsas", "bag", "bags", "zak", "zakken"],
  saco: ["saco", "sacos", "sack", "sacks", "baal", "balen"], bandeja: ["bandeja", "bandejas", "tray", "trays", "bakje", "bakjes"],
  lata: ["lata", "latas", "tin", "tins", "blik", "blikken"], tarro: ["bote", "botes", "jar", "jars", "pot", "potten"],
  botella: ["botella", "botellas", "bottle", "bottles", "fles", "flessen"], garrafa: ["garrafa", "garrafas", "jerrycan", "jerrycans", "jerrycan", "jerrycans"],
};
export const unitLabel = (u, q = 1, lang = "es") => { const t = UNIT_NAMES[u]; if (!t) return u || ""; const i = { es: 0, en: 2, nl: 4 }[lang] ?? 0; return t[i + (Math.abs(n(q)) === 1 || q === null ? 0 : 1)]; };
export const isPack = (u) => PACKS.includes(u);
const I = (x) => (typeof x === "string" ? { unit: x } : x || {});
// Lo que trae una unidad de compra, en g, ml o ud (k = familia; null si al envase le falta el contenido)
export function buyBase(x) {
  const i = I(x);
  if (UNITS[i.unit]) return UNITS[i.unit];
  if (isPack(i.unit) && n(i.packQ) > 0 && BASIC.includes(i.packU)) return { f: n(i.packQ) * UNITS[i.packU].f, k: UNITS[i.packU].k };
  return { f: 1, k: null };
}
// Unidades que puede usar una receta con este ingrediente
export const unitsFor = (x) => {
  const i = I(x), k = buyBase(i).k;
  const list = k ? Object.keys(UNITS).filter((u) => UNITS[u].k === k) : [];
  return UNITS[i.unit] || !i.unit ? list : [...list, i.unit];
};
export const smallUnit = (x) => { const i = I(x), k = buyBase(i).k; return k ? { m: "g", v: "ml", u: "ud" }[k] : i.unit || "g"; };
// Unidad de una línea de receta (las recetas antiguas no la guardan: g, ml o ud)
export const lineUnit = (l, ing) => (ing && l.u && unitsFor(ing).includes(l.u) ? l.u : smallUnit(ing));
const unitFactor = (u, ing) => (UNITS[u] ? UNITS[u].f : buyBase(ing).f);
// Factor para pasar una cantidad de receta a unidades de compra
export const lineFactor = (lu, ing) => unitFactor(lu, ing) / buyBase(ing).f;
// Cantidad de la línea expresada en la unidad de compra del ingrediente
export const toBuyUnit = (q, lu, ing) => n(q) * lineFactor(lu, ing);

// Precio por unidad de compra (€/kg, €/l o €/ud) sin IVA, antes de mermas
export function unitPrice(ing) {
  const qty = n(ing.qty);
  if (!qty) return 0;
  let p = n(ing.price) / qty;
  if (ing.incVat) p /= 1 + n(ing.vat) / 100;
  return p;
}

// Costo neto por unidad: lo que cuesta de verdad la parte aprovechable
export function netCost(ing) {
  const y = n(ing.yld || 100) / 100;
  const p = unitPrice(ing);
  return y > 0 ? p / y : p;
}

export function costPerMinute(cfg) {
  const h = n(cfg.staffHours) * 60 * (n(cfg.productive) / 100);
  return h > 0 ? n(cfg.staffCost) / h : 0;
}

export function roundUp(x, step) {
  if (x <= 0) return 0;
  step = n(step);
  if (step <= 0) return Math.round(x * 100) / 100;
  return Math.round(Math.ceil(x / step - 1e-9) * step * 100) / 100;
}

export function calcDish(d, data) {
  const cfg = data.config;
  const byId = data._byId || Object.fromEntries(data.ingredients.map((i) => [i.id, i]));
  const lines = (d.lines || []).map((l) => {
    const ing = byId[l.ing];
    const cost = ing ? toBuyUnit(l.q, lineUnit(l, ing), ing) * netCost(ing) : 0;
    return { ...l, ingObj: ing, cost };
  });
  const sub = lines.reduce((s, l) => s + l.cost, 0);
  lines.forEach((l) => (l.pct = sub ? l.cost / sub : 0));
  const misc = sub * (n(cfg.misc) / 100);
  const ingredients = sub + misc;
  const perMin = costPerMinute(cfg);
  const labor = cfg.laborMethod === "pct" ? ingredients * (n(cfg.laborPct) / 100) : n(d.minutes) * perMin;
  const total = ingredients + labor;
  const portions = n(d.portions) > 0 ? n(d.portions) : 1;
  const ingPP = ingredients / portions;
  const laborPP = labor / portions;
  const costPP = total / portions;
  const marginOwn = d.margin !== null && d.margin !== undefined && d.margin !== "";
  const margin = (marginOwn ? n(d.margin) : n(cfg.margin)) / 100;
  const vatPct = d.vat !== undefined && d.vat !== null && d.vat !== "" ? n(d.vat) : n(cfg.vatFood);
  const vat = vatPct / 100;
  const recNet = margin < 1 ? costPP / (1 - margin) : 0;
  const recGross = recNet * (1 + vat);
  const recommended = roundUp(recGross, cfg.rounding);

  // Precio de venta: el de la carta si lo has puesto; si no, el recomendado
  const hasMenu = d.menuPrice !== null && d.menuPrice !== undefined && d.menuPrice !== "" && n(d.menuPrice) > 0;
  const sale = hasMenu ? n(d.menuPrice) : recommended;
  const saleNet = sale / (1 + vat);
  const vatAmount = sale - saleNet;
  const profit = saleNet - costPP;
  const realMargin = saleNet > 0 ? profit / saleNet : 0;
  const foodCost = saleNet > 0 ? ingPP / saleNet : 0;
  const diff = hasMenu ? sale - recommended : 0;

  // Semáforo según el margen objetivo
  let status = "ok";
  if (realMargin < margin - 0.05) status = "bad";
  else if (realMargin < margin - 0.0005) status = "warn";
  if (!lines.length) status = "empty";

  return {
    lines, sub, misc, ingredients, perMin, labor, total, portions, ingPP, laborPP, costPP,
    margin, marginOwn, vatPct, recNet, recGross, recommended, hasMenu, sale, saleNet, vatAmount,
    profit, realMargin, foodCost, diff, status,
  };
}

// Precio necesario para alcanzar un margen concreto (para el simulador)
export function priceForMargin(costPP, marginPct, vatPct, rounding) {
  const m = n(marginPct) / 100;
  if (m >= 1) return 0;
  return roundUp((costPP / (1 - m)) * (1 + n(vatPct) / 100), rounding);
}

/* ───────────── Control de inventario y análisis de carta ───────────── */

// Valor del stock de un ingrediente (a precio de compra sin IVA)
export const stockValue = (ing) => n(ing.stock) * unitPrice(ing);
export const belowPar = (ing) => n(ing.par) > 0 && n(ing.stock) < n(ing.par);

// Importe sin IVA de una compra
export const purchaseNet = (p) => (p.incVat ? n(p.price) / (1 + n(p.vat) / 100) : n(p.price));

// Ingeniería de menú (Kasavana & Smith):
//  · popularidad alta si vende ≥ 70 % de la cuota media (70 % × 1/nº platos × total vendido)
//  · margen de contribución (MC) = precio sin IVA − costo de ingredientes por ración;
//    alto si supera la media ponderada por ventas.
export const QUAD = {
  star: { name: "Estrella", tip: "Popular y rentable: protégelo, destácalo en la carta y no lo toques." },
  horse: { name: "Caballo", tip: "Se vende mucho pero deja poco: sube un poco el precio o abarata la receta (porción, proveedor)." },
  puzzle: { name: "Enigma", tip: "Rentable pero se vende poco: recomiéndalo en sala, mejora su nombre, foto o posición en la carta." },
  dog: { name: "Perro", tip: "Poco popular y poco rentable: rediséñalo o sácalo de la carta." },
};
export function menuEngineering(rows) {
  const items = rows.filter((r) => n(r.d.sold) > 0);
  const total = items.reduce((s, r) => s + n(r.d.sold), 0);
  if (!items.length || !total) return { items: [], popLine: 0, cmLine: 0, total: 0 };
  const popLine = 0.7 * (1 / items.length) * total;
  const cmLine = items.reduce((s, r) => s + (r.c.saleNet - r.c.ingPP) * n(r.d.sold), 0) / total;
  return {
    total, popLine, cmLine,
    items: items.map((r) => {
      const cm = r.c.saleNet - r.c.ingPP, sold = n(r.d.sold);
      const hiP = sold >= popLine, hiM = cm >= cmLine;
      const q = hiP && hiM ? "star" : hiP ? "horse" : hiM ? "puzzle" : "dog";
      return { ...r, cm, sold, mix: sold / total, quad: q };
    }),
  };
}

// Consumo teórico mensual por ingrediente según las raciones vendidas al mes
export function monthlyUsage(data) {
  const byId = Object.fromEntries(data.ingredients.map((i) => [i.id, i]));
  const use = {};
  data.dishes.forEach((d) => {
    const sold = n(d.sold), por = n(d.portions) > 0 ? n(d.portions) : 1;
    if (!sold) return;
    (d.lines || []).forEach((l) => {
      const ing = byId[l.ing];
      if (!ing) return;
      const net = toBuyUnit(l.q, lineUnit(l, ing), ing) / por * sold;           // cantidad limpia
      const y = n(ing.yld || 100) / 100;
      const u = (use[ing.id] ||= { ing, qty: 0, value: 0 });
      u.qty += y > 0 ? net / y : net;                            // cantidad a comprar
      u.value += net * netCost(ing);
    });
  });
  return Object.values(use).sort((a, b) => b.value - a.value);
}

// Clasificación ABC (Pareto) del gasto en ingredientes
export function abc(usage) {
  const tot = usage.reduce((s, u) => s + u.value, 0);
  let acc = 0;
  return usage.map((u) => {
    acc += u.value;
    const cum = tot ? acc / tot : 0;
    return { ...u, share: tot ? u.value / tot : 0, cum, cls: cum <= 0.8 || u === usage[0] ? "A" : cum <= 0.95 ? "B" : "C" };
  });
}

// Food cost teórico de la carta (ponderado por las ventas)
export function theoreticalFoodCost(rows) {
  let ing = 0, net = 0;
  rows.forEach(({ d, c }) => { const s = n(d.sold); ing += c.ingPP * s; net += c.saleNet * s; });
  return net > 0 ? ing / net : null;
}

// Food cost REAL por periodo entre dos recuentos de inventario:
// consumo = inventario inicial + compras − inventario final;  food cost = consumo ÷ ventas sin IVA
export function periods(data) {
  const cl = [...(data.closings || [])].sort((a, b) => a.d.localeCompare(b.d));
  const out = [];
  for (let i = 1; i < cl.length; i++) {
    const a = cl[i - 1], b = cl[i];
    const buys = (data.purchases || []).filter((p) => p.d > a.d && p.d <= b.d).reduce((s, p) => s + purchaseNet(p), 0);
    const used = n(a.value) + buys - n(b.value);
    out.push({ from: a.d, to: b.d, start: n(a.value), buys, end: n(b.value), used, sales: n(b.sales), real: n(b.sales) > 0 ? used / n(b.sales) : null });
  }
  return out;
}

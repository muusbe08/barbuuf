// Motor de cálculo del escandallo (mismo método que la plantilla "bar buuf.xlsx").
//
//  Ingredientes (con mermas)  = Σ cantidad × costo neto por unidad
//  + Varios / condimentos      = % de Ajustes sobre los ingredientes
//  + Mano de obra              = minutos × costo por minuto   (o % sobre ingredientes)
//  = COSTO TOTAL DE PRODUCCIÓN → ÷ raciones = costo por ración
//  Precio recomendado sin IVA  = costo por ración ÷ (1 − margen)
//  + IVA (BTW 9% comida / 21% alcohol) → se redondea hacia arriba = precio recomendado

const n = (v) => {
  const x = typeof v === "string" ? parseFloat(v.replace(",", ".")) : +v;
  return Number.isFinite(x) ? x : 0;
};
export const num = n;

// Unidad en la que se escriben las cantidades de las recetas
export const smallUnit = (u) => (u === "kg" ? "g" : u === "l" ? "ml" : "ud");
const toBase = (q, u) => (u === "ud" ? n(q) : n(q) / 1000);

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
    const cost = ing ? toBase(l.q, ing.unit) * netCost(ing) : 0;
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

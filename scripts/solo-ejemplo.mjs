// Deja un único plato de ejemplo (Tarta de queso) con sus ingredientes y compras.
// Uso: node scripts/solo-ejemplo.mjs entrada.json salida.json   (o importar soloEjemplo)
export function soloEjemplo(d) {
  const dish = d.dishes.find((x) => /^tarta de queso/i.test(x.name || ""));
  if (!dish) throw new Error("No está la Tarta de queso");
  dish.vat = d.config.vatFood;
  const used = new Set(dish.lines.map((l) => l.ing));
  return {
    ...d,
    dishes: [dish],
    ingredients: d.ingredients.filter((i) => used.has(i.id)),
    purchases: (d.purchases || []).filter((p) => used.has(p.ing)),
    closings: [],
    tr: d.tr || {},
  };
}
if (process.argv[2]) {
  const fs = await import("node:fs");
  const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const out = soloEjemplo(raw.data || raw);
  fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
  console.log(out.dishes.map((x) => x.name), out.ingredients.length, "ingredientes", out.purchases.length, "compras");
}

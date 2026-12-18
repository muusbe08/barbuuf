---
name: barbuuf-keuken
description: Método profesional de escandallo, ingeniería de menú y control de inventario de Bar Buuf (Ámsterdam). Úsala al cambiar cálculos, gráficas o pantallas de la app Keuken.
---

# Keuken · Bar Buuf — método de cálculo

Esta Skill es la regla de la casa: si otra Skill da una fórmula distinta, manda esta.

Skills complementarias instaladas en `.claude/skills` (origen y licencia en `THIRD_PARTY.md`):
- Costo y precio por receta: `menu-cost-engineer`, `costing-a-recipe`, `units-and-yields` (AP/EP, conversiones).
- Ingeniería de menú: `menu-engineer`.
- Inventario: `inventory-policy` (ABC/XYZ, stock de seguridad), `inventory-optimizer` (pars, pedidos),
  `reading-variance` (consumo real vs teórico).
- Base de datos y personal: `neon-postgres`, `neon-auth`, `supabase-postgres-best-practices`.
- Animación: `animate`, `improve-animations`, `review-animations`, `animation-performance`, `gsap-*`.
- Contabilidad: plugin `finance` de Anthropic; `nl-vat-return` y `netherlands-bookkeeping` (solo locales).

## Escandallo (calc.js → calcDish) — igual que «bar buuf.xlsx»
- Costo neto ingrediente = precio sin IVA ÷ cantidad ÷ rendimiento.
- Ingredientes del plato = Σ(cantidad × costo neto) + % varios.
- Mano de obra = minutos × costo/minuto (personal ÷ (horas × 60 × % productivo)) o % sobre ingredientes.
- Costo/ración = (ingredientes + mano de obra) ÷ raciones.
- Precio recomendado = costo/ración ÷ (1 − margen) × (1 + IVA), redondeado hacia arriba.
- IVA Países Bajos (BTW): 9 % comida y bebidas sin alcohol, 21 % alcohol. El IVA nunca es beneficio.
- Semáforo: verde ≥ margen objetivo; ámbar hasta 5 puntos por debajo; rojo más abajo.

## Ingeniería de menú (Kasavana-Smith)
- Popular si raciones ≥ 70 % × (1/nº platos) × total vendido.
- Margen de contribución (MC) = precio sin IVA − ingredientes por ración; alto si ≥ media ponderada por ventas.
- Estrella (popular+rentable), Caballo (popular, poco MC), Enigma (MC alto, poco popular), Perro (ninguno).

## Inventario
- Valor de stock a precio de compra sin IVA. Stock mínimo (par) → pedido sugerido por proveedor = par − stock.
- Compra registrada: suma stock, actualiza precio y añade punto al historial (alerta si sube ≥ 5 %).
- Food cost real del periodo = (inventario inicial + compras − inventario final) ÷ ventas sin IVA.
  Compararlo con el teórico (Σ ingredientes × raciones ÷ ventas sin IVA): la diferencia son mermas.
- ABC/Pareto del consumo teórico mensual: A ≤ 80 % acumulado, B ≤ 95 %, C resto.
- Alérgenos: los 14 de declaración obligatoria en la UE (Reglamento 1169/2011), heredados de los ingredientes.

## Gráficas (charts.js, skill «dataviz»)
- Sin librerías. Colores categóricos en orden fijo (#257de0, #f47230, #00b894, #f2a600); estado con
  verde/ámbar/rojo + icono (✓ ! ✕), nunca solo color. Barras ≤ 24 px con extremo redondeado, líneas de 2 px,
  referencias discontinuas, rejilla tenue, un solo eje, sin donuts (barra segmentada), tooltip y botón «Tabla».
- Comprobar siempre en móvil (390 px) y escritorio (1366 px) con Playwright antes de publicar.

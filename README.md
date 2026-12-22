# Bar Buuf · Keuken

Keuken: app web (pensada para el móvil) para los costos de la cocina de Bar Buuf, Ámsterdam:

- **Ingredientes**: nombre, cantidad comprada, precio (con o sin IVA), unidad y rendimiento (mermas).
- **Platos / recetas**: ingredientes y cantidades exactas de cada plato.
- **Costo de producción** por ración: ingredientes + % de varios + mano de obra.
- **Precio de venta** recomendado según el margen de beneficio, con IVA (BTW) de los Países Bajos: 9 % comida, 21 % alcohol.
- **Rentabilidad**: beneficio por ración, margen real, food cost y semáforo; estimación mensual.

El método de cálculo es el mismo que el de la plantilla `bar buuf.xlsx`.

## Técnica
- HTML/CSS/JS sin compilación (`index.html`, `app.js`, `calc.js`, `seed.js`).
- `api/data.js`: función de Vercel que guarda todos los datos como JSON en Neon (Postgres). Variables: `DATABASE_URL` (la pone la integración Neon de Vercel). El código de acceso es la variable privada `APP_PIN` de Vercel (tras cambiarla hay que volver a desplegar). Para probar en local: `node --env-file=.env scripts/dev-server.mjs`.
- Funciona sin conexión (service worker + localStorage) y sincroniza al volver la red.
- Prueba local: `python -m http.server 5178 --bind 127.0.0.1` (sin API, guarda solo en el navegador).

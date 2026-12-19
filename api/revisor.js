import { pinOk } from "./_auth.js";
import { readData, writeData } from "./data.js";
import { sanitize, review } from "../revisor.js";

// Revisión automática de todos los datos.
//  · Vercel la lanza sola cada día (vercel.json → crons) aunque nadie abra la app.
//  · La app la puede pedir con el código de acceso para ver el informe completo.
// Solo hace arreglos seguros (los mismos que hace cada teléfono) y guarda con control de versión,
// así que nunca pisa un cambio que alguien esté haciendo en ese momento.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const cron = /vercel-cron/i.test(req.headers["user-agent"] || "");
  const auth = pinOk(req);
  if (!cron && !auth) return res.status(401).json({ error: "pin" });
  try {
    const { data, v } = await readData();
    if (!data) return res.status(200).json({ ok: true, empty: true });
    const fixes = sanitize(data, true);
    let saved = v;
    if (fixes.length) saved = (await writeData(data, v)) ?? v; // si alguien guardó justo ahora, se revisa mañana
    const issues = review(data);
    const count = { bad: issues.filter((i) => i.lvl === "bad").length, warn: issues.filter((i) => i.lvl === "warn").length };
    return res.status(200).json(auth ? { ok: true, v: saved, fixes, issues, count } : { ok: true, fixed: fixes.length, count });
  } catch (e) {
    console.error("revisor error:", e?.code || e?.name);
    return res.status(500).json({ error: "server error" });
  }
}

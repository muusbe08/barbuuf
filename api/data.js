import { neon } from "@neondatabase/serverless";
import { createHash } from "node:crypto";

// Guarda todos los datos de Keuken (ajustes, ingredientes y platos) como un único JSON en Neon.
// Hace falta un código de acceso para leer y guardar: el de la variable APP_PIN o, si no existe,
// el elegido por el dueño (aquí solo se guarda su huella SHA-256, no el código).
const sql = neon((process.env.DATABASE_URL || "").replace(/^﻿/, "").trim());
let ready;
const init = () =>
  (ready ||= sql`CREATE TABLE IF NOT EXISTS escandallo (
    id text PRIMARY KEY,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);

const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const PIN_HASH = process.env.APP_PIN ? sha(process.env.APP_PIN.trim()) : "1f47ae1f2e358b940827a2a2f9fafeeb34f76ecb15cd38adb98d4d83b1595e8b";
const ID = "barbuuf";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (sha((req.headers["x-pin"] || "").trim().toLowerCase()) !== PIN_HASH) return res.status(401).json({ error: "pin" });
  try {
    await init();
    if (req.method === "GET") {
      const rows = await sql`SELECT data FROM escandallo WHERE id = ${ID}`;
      return res.status(200).json({ data: rows[0]?.data ?? null });
    }
    if (req.method === "PUT") {
      const data = req.body?.data;
      if (!data || typeof data !== "object" || !Array.isArray(data.ingredients) || !Array.isArray(data.dishes))
        return res.status(400).json({ error: "bad request" });
      const json = JSON.stringify(data);
      if (json.length > 2_000_000) return res.status(413).json({ error: "too large" });
      await sql`INSERT INTO escandallo (id, data, updated_at) VALUES (${ID}, ${json}::jsonb, now())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
      return res.status(200).json({ ok: true });
    }
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).end();
  } catch (e) {
    console.error("data api error:", e?.code || e?.name);
    return res.status(500).json({ error: "server error" });
  }
}

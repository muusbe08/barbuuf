import { neon } from "@neondatabase/serverless";

// Guarda todo el escandallo (ajustes, ingredientes y platos) como un único JSON en Neon.
// Si existe la variable APP_PIN, hace falta ese código para leer y guardar.
const sql = neon((process.env.DATABASE_URL || "").replace(/^﻿/, "").trim());
let ready;
const init = () =>
  (ready ||= sql`CREATE TABLE IF NOT EXISTS escandallo (
    id text PRIMARY KEY,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);

const PIN = (process.env.APP_PIN || "").trim();
const ID = "barbuuf";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (PIN && (req.headers["x-pin"] || "") !== PIN) return res.status(401).json({ error: "pin" });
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

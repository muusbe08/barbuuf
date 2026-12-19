import { neon } from "@neondatabase/serverless";
import { pinOk } from "./_auth.js";
import { sanitize } from "../revisor.js";

// Guarda todos los datos de Keuken (ajustes, ingredientes, platos, compras…) como un único JSON en Neon.
// Cada guardado sube el número de versión: si dos dispositivos guardan a la vez, el segundo recibe 409
// con la versión actual, fusiona los cambios y vuelve a guardar (no se pierde nada).
const sql = neon((process.env.DATABASE_URL || "").replace(/^\uFEFF/, "").trim());
let ready;
const init = () =>
  (ready ||= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS escandallo (
      id text PRIMARY KEY,
      data jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    await sql`ALTER TABLE escandallo ADD COLUMN IF NOT EXISTS ver bigint NOT NULL DEFAULT 0`;
  })());
const ID = "barbuuf";

// Solo el número de versión: lo que pregunta la app cada pocos segundos (mucho más ligero que todo el JSON)
export async function readVer() {
  await init();
  const rows = await sql`SELECT ver FROM escandallo WHERE id = ${ID}`;
  return Number(rows[0]?.ver ?? 0);
}

// Guarda solo si nadie ha guardado antes (control de versión). Devuelve la versión nueva o null.
export async function writeData(data, v) {
  await init();
  const json = JSON.stringify(data);
  const up = await sql`UPDATE escandallo SET data = ${json}::jsonb, updated_at = now(), ver = ver + 1
    WHERE id = ${ID} AND ver = ${v} RETURNING ver`;
  return up.length ? Number(up[0].ver) : null;
}

export async function readData() {
  await init();
  const rows = await sql`SELECT data, ver FROM escandallo WHERE id = ${ID}`;
  return { data: rows[0]?.data ?? null, v: Number(rows[0]?.ver ?? 0) };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!pinOk(req)) return res.status(401).json({ error: "pin" });
  try {
    if (req.method === "GET") {
      // ?v=N: si la nube sigue en la versión N no hace falta mandar los datos otra vez
      const have = req.query?.v;
      if (have !== undefined && have !== "") {
        const v = await readVer();
        if (String(v) === String(have)) return res.status(200).json({ v, same: true });
      }
      return res.status(200).json(await readData());
    }
    if (req.method === "PUT") {
      await init();
      const data = req.body?.data;
      if (!data || typeof data !== "object" || !Array.isArray(data.ingredients) || !Array.isArray(data.dishes))
        return res.status(400).json({ error: "bad request" });
      sanitize(data); // arreglos seguros también aquí, por si un teléfono tiene una versión antigua de la app
      const json = JSON.stringify(data);
      if (json.length > 3_000_000) return res.status(413).json({ error: "too large" });
      const v = req.body?.v;
      if (typeof v !== "number") {
        // Versiones antiguas de la app (sin número de versión): guardado directo
        const r = await sql`INSERT INTO escandallo (id, data, updated_at, ver) VALUES (${ID}, ${json}::jsonb, now(), 1)
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now(), ver = escandallo.ver + 1 RETURNING ver`;
        return res.status(200).json({ ok: true, v: Number(r[0].ver) });
      }
      const up = await sql`UPDATE escandallo SET data = ${json}::jsonb, updated_at = now(), ver = ver + 1
        WHERE id = ${ID} AND ver = ${v} RETURNING ver`;
      if (up.length) return res.status(200).json({ ok: true, v: Number(up[0].ver) });
      const cur = await readData();
      if (cur.data === null && v === 0) {
        const ins = await sql`INSERT INTO escandallo (id, data, updated_at, ver) VALUES (${ID}, ${json}::jsonb, now(), 1)
          ON CONFLICT (id) DO NOTHING RETURNING ver`;
        if (ins.length) return res.status(200).json({ ok: true, v: 1 });
      }
      return res.status(409).json({ conflict: true, ...(await readData()) });
    }
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).end();
  } catch (e) {
    console.error("data api error:", e?.code || e?.name);
    return res.status(500).json({ error: "server error" });
  }
}

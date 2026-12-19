import { neon } from "@neondatabase/serverless";
import { pinOk } from "./_auth.js";

// Fotos de los platos terminados. Van en su propia tabla para que el JSON de datos
// siga siendo ligero: el plato solo guarda una marca (photo) que cambia con cada foto nueva.
let db;
const sql = (...a) => (db ||= neon((process.env.DATABASE_URL || "").replace(/^\uFEFF/, "").trim()))(...a);
let ready;
const init = () =>
  (ready ||= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS dish_photo (
      id text PRIMARY KEY,
      img text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    await sql`ALTER TABLE dish_photo ADD COLUMN IF NOT EXISTS thumb text`;
  })());

const okId = (id) => typeof id === "string" && /^[\w-]{1,64}$/.test(id);
const okImg = (s) => typeof s === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 3_000_000;

export async function photoHandler(req, res, store) {
  res.setHeader("Cache-Control", "no-store");
  if (!pinOk(req)) return res.status(401).json({ error: "pin" });
  const id = req.query?.id || req.body?.id;
  if (!okId(id)) return res.status(400).json({ error: "bad id" });
  if (req.method === "GET") {
    const img = await store.get(id, req.query?.t === "1");
    if (!img) return res.status(404).json({ error: "none" });
    return res.status(200).json({ img });
  }
  if (req.method === "PUT") {
    const img = req.body?.img, thumb = req.body?.thumb ?? null;
    if (!okImg(img) || (thumb !== null && !okImg(thumb))) return res.status(400).json({ error: "bad image" });
    await store.put(id, img, thumb);
    return res.status(200).json({ ok: true });
  }
  if (req.method === "DELETE") {
    await store.del(id);
    return res.status(200).json({ ok: true });
  }
  res.setHeader("Allow", "GET, PUT, DELETE");
  return res.status(405).end();
}

const neonStore = {
  async get(id, thumb) {
    await init();
    const r = thumb ? await sql`SELECT COALESCE(thumb, img) AS img FROM dish_photo WHERE id = ${id}` : await sql`SELECT img FROM dish_photo WHERE id = ${id}`;
    return r[0]?.img || null;
  },
  async put(id, img, thumb) { await init(); await sql`INSERT INTO dish_photo (id, img, thumb, updated_at) VALUES (${id}, ${img}, ${thumb}, now())
    ON CONFLICT (id) DO UPDATE SET img = EXCLUDED.img, thumb = EXCLUDED.thumb, updated_at = now()`; },
  async del(id) { await init(); await sql`DELETE FROM dish_photo WHERE id = ${id}`; },
};

export default async function handler(req, res) {
  try {
    return await photoHandler(req, res, neonStore);
  } catch (e) {
    console.error("photo api error:", e?.code || e?.name);
    return res.status(500).json({ error: "server error" });
  }
}

// Servidor local para probar la app sin tocar la base de datos real.
// Uso: node scripts/dev-server.mjs [puerto]   → http://localhost:8790
// - Archivos estáticos de la carpeta del proyecto
// - /api/translate y /api/excel-key: los manejadores reales
// - /api/data: imitación en memoria con control de versiones (igual que la nube)
// - /api/photo: fotos de los platos en memoria
// - /api/excel: genera el Excel con los datos de la imitación
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import translate from "../api/translate.js";
import excelKeyH from "../api/excel-key.js";
import { pinOk, excelKey } from "../api/_auth.js";
import { buildWorkbook } from "../excel.js";
import { photoHandler } from "../api/photo.js";
import { sanitize, review } from "../revisor.js";
async function revisorMock(req, res) {
  if (!pinOk(req)) return res.status(401).json({ error: "pin" });
  if (!store.data) return res.json({ ok: true, empty: true });
  const fixes = sanitize(store.data, true);
  if (fixes.length) store = { data: store.data, v: store.v + 1 };
  return res.json({ ok: true, v: store.v, fixes, issues: review(store.data) });
}
const photos = new Map();
const memPhotos = { get: async (id, t) => { const p = photos.get(id); return p ? (t && p.thumb) || p.img : null; }, put: async (id, img, thumb) => photos.set(id, { img, thumb }), del: async (id) => photos.delete(id) };

const root = join(fileURLToPath(import.meta.url), "..", "..");
const port = +process.argv[2] || 8790;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
let store = { data: null, v: 0 };

function wrap(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); return res; };
  res.send = (b) => { res.end(b); return res; };
  return res;
}
const body = (req) => new Promise((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { ok(JSON.parse(s || "null")); } catch { ok(null); } }); });

http.createServer(async (req, res) => {
  wrap(res);
  const u = new URL(req.url, "http://x");
  req.query = Object.fromEntries(u.searchParams);
  try {
    if (u.pathname === "/api/translate") { req.body = await body(req); return await translate(req, res); }
    if (u.pathname === "/api/excel-key") return excelKeyH(req, res);
    if (u.pathname === "/api/excel") {
      if (req.query.k !== excelKey()) return res.status(401).send("no");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      return res.send(Buffer.from(buildWorkbook(store.data || {}, req.query.lang || "es")));
    }
    if (u.pathname === "/api/photo") { if (req.method === "PUT") req.body = await body(req); return await photoHandler(req, res, memPhotos); }
    if (u.pathname === "/api/revisor") return await revisorMock(req, res);
    if (u.pathname === "/api/data") {
      if (!pinOk(req)) return res.status(401).json({ error: "pin" });
      if (req.method === "GET") return res.json(req.query.v !== undefined && String(req.query.v) === String(store.v) && store.data ? { v: store.v, same: true } : store);
      const b = await body(req);
      if (typeof b?.v === "number" && b.v !== store.v) return res.status(409).json({ conflict: true, ...store });
      store = { data: b.data, v: store.v + 1 };
      return res.json({ ok: true, v: store.v });
    }
    if (u.pathname === "/__reset") { store = { data: null, v: 0 }; return res.json({ ok: true }); }
    let p = normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, "");
    if (!p || p.endsWith("/") || p.endsWith("\\")) p += "index.html";
    if (p.startsWith("..") || /^(api|scripts|node_modules)[/\\]/.test(p) || p.startsWith(".")) return res.status(404).end();
    const f = await readFile(join(root, p));
    res.setHeader("Content-Type", TYPES[extname(p)] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.end(f);
  } catch (e) {
    if (e.code === "ENOENT") return res.status(404).end("404");
    console.error(e);
    res.status(500).end("error");
  }
}).listen(port, () => console.log(`Bar Buuf local: http://localhost:${port}`));

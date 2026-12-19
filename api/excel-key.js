import { pinOk, excelKey } from "./_auth.js";

// Entrega a la app (con el código de acceso) la clave del enlace del Excel conectado.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!pinOk(req)) return res.status(401).json({ error: "pin" });
  return res.status(200).json({ k: excelKey() });
}

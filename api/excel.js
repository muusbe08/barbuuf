import { excelKey } from "./_auth.js";
import { readData } from "./data.js";
import { buildWorkbook } from "../excel.js";

// Excel conectado: devuelve el libro completo con los datos de este momento.
// En Excel: Datos → Obtener datos → Desde la web → pegar el enlace. «Actualizar todo» trae lo último.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (String(req.query?.k || "") !== excelKey()) return res.status(401).send("Enlace no válido");
  try {
    const { data } = await readData();
    if (!data) return res.status(404).send("Sin datos");
    const lang = ["es", "en", "nl"].includes(req.query?.lang) ? req.query.lang : "es";
    const file = buildWorkbook(data, lang);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `inline; filename="bar-buuf-keuken.xlsx"`);
    return res.status(200).send(Buffer.from(file));
  } catch (e) {
    console.error("excel api error:", e?.code || e?.name || e);
    return res.status(500).send("Error");
  }
}

import { pinOk } from "./_auth.js";

// Traduce los textos que escribe el equipo (nombres de platos, ingredientes, categorías…) a
// español, inglés y neerlandés. «src» es el idioma en que se escribieron (el que tenía la app).
// Servicios gratuitos y sin clave: Google Translate (todo en una sola petición por idioma) y,
// si falla, MyMemory texto a texto.
const LANGS = ["es", "en", "nl"];
const UA = { "User-Agent": "Mozilla/5.0" };
const cap = (orig, out, tl) => (/^\p{Lu}/u.test(orig) && out ? out.charAt(0).toLocaleUpperCase(tl) + out.slice(1) : out);

async function googleRaw(texts, src, tl) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src || "auto"}&tl=${tl}&dt=t`;
  const r = await fetch(url, { method: "POST", headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "q=" + encodeURIComponent(texts.join("\n")) });
  if (!r.ok) throw new Error("google " + r.status);
  const j = await r.json();
  const lines = (j?.[0] || []).map((x) => x?.[0] || "").join("").split("\n").map((s) => s.trim());
  if (lines.length !== texts.length) throw new Error("google lines");
  return { lines, det: String(j?.[2] || "").slice(0, 2) };
}
const google = async (texts, src, tl) => (await googleRaw(texts, src, tl)).lines;
// Detecta el idioma de un texto y lo traduce a los otros dos
async function googleAuto(t) {
  const o = {};
  const first = await googleRaw([t], "auto", "en");
  const det = LANGS.includes(first.det) ? first.det : null;
  if (det) o[det] = t;
  if (!o.en) o.en = cap(t, first.lines[0], "en");
  for (const tl of LANGS) if (!o[tl]) o[tl] = cap(t, (await google([t], det || "auto", tl))[0], tl);
  return o;
}
async function mymemory(text, src, tl) {
  const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${src}|${tl}`, { headers: UA });
  if (!r.ok) throw new Error("mymemory " + r.status);
  const j = await r.json();
  const out = String(j?.responseData?.translatedText || "").trim();
  if (!out || j?.responseStatus !== 200 || /MYMEMORY WARNING|QUERY LENGTH/i.test(out)) throw new Error("mymemory");
  return out;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!pinOk(req)) return res.status(401).json({ error: "pin" });
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).end(); }
  // src «auto»: se detecta el idioma de cada texto (el equipo puede escribir en cualquiera)
  const src = LANGS.includes(req.body?.src) ? req.body.src : "auto";
  const texts = [...new Set((req.body?.texts || []).map((t) => String(t || "").replace(/\s+/g, " ").trim()).filter((t) => t && t.length <= 300))].slice(0, src === "auto" ? 12 : 40);
  const out = Object.fromEntries(texts.map((t) => [t, src === "auto" ? {} : { [src]: t }]));
  if (src === "auto") {
    for (const t of texts) {
      try { out[t] = await googleAuto(t); }
      catch { // Google no responde: MyMemory con detección de idioma
        out[t] = {};
        let det = "es";
        try {
          const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(t)}&langpair=autodetect|en`, { headers: UA });
          const j = await r.json();
          if (/DISTINCT LANGUAGES/i.test(j?.responseDetails || "")) det = "en";
          else {
            const d = String(j?.responseData?.detectedLanguage || "").slice(0, 2);
            if (LANGS.includes(d)) det = d;
            if (j?.responseStatus === 200 && j.responseData?.translatedText) out[t].en = cap(t, j.responseData.translatedText.trim(), "en");
          }
        } catch { /* se supone español */ }
        out[t][det] = t;
        for (const tl of LANGS) { if (!out[t][tl]) { try { out[t][tl] = cap(t, await mymemory(t, det, tl), tl); } catch { /* se reintenta más tarde */ } } }
      }
    }
  } else {
    for (const tl of LANGS.filter((l) => l !== src)) {
      try {
        const lines = await google(texts, src, tl);
        texts.forEach((t, i) => { if (lines[i]) out[t][tl] = cap(t, lines[i], tl); });
      } catch { /* se prueba el otro servicio */ }
      for (const t of texts) {
        if (out[t][tl]) continue;
        try { out[t][tl] = cap(t, await mymemory(t, src, tl), tl); } catch { /* se reintenta más tarde */ }
      }
    }
  }
  // Solo se devuelven los textos con las tres traducciones
  const tr = Object.fromEntries(Object.entries(out).filter(([, v]) => LANGS.every((l) => v[l])));
  return res.status(200).json({ tr, src });
}

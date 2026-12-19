import { unitLabel } from "./calc.js";
// Idiomas de la app (español, inglés y neerlandés) y traducción automática de lo que escribe el equipo.
//
//  · Textos de la app: L("español", "english", "nederlands")
//  · Textos escritos por el equipo (platos, ingredientes, categorías…): U(texto) devuelve la versión en el
//    idioma activo. Las traducciones se piden una vez a /api/translate y se guardan en los datos (data.tr),
//    así todos los dispositivos las tienen sin volver a pedirlas.

export const LANGS = [["es", "ES", "Español"], ["en", "EN", "English"], ["nl", "NL", "Nederlands"]];
const LOCALE = { es: "es-ES", en: "en-GB", nl: "nl-NL" };
const KEY = "barbuuf-lang";
const hasLS = typeof localStorage !== "undefined";

const guess = () => {
  const saved = hasLS && localStorage.getItem(KEY);
  if (saved && LOCALE[saved]) return saved;
  const nav = (typeof navigator !== "undefined" && navigator.language || "es").slice(0, 2);
  return LOCALE[nav] ? nav : "es";
};
export let lang = guess();
export function setLang(l) {
  if (!LOCALE[l]) return;
  lang = l;
  if (hasLS) localStorage.setItem(KEY, l);
  if (typeof document !== "undefined") document.documentElement.lang = l;
}
if (typeof document !== "undefined") document.documentElement.lang = lang;

export const L = (es, en, nl) => (lang === "en" ? en : lang === "nl" ? nl : es);
export const locale = () => LOCALE[lang];

/* ── Formatos según el idioma ── */
const cache = {};
const nf = (key, opts) => (cache[lang + key] ||= new Intl.NumberFormat(LOCALE[lang], opts));
export const eur = (v) => nf("e2", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);
export const eur3 = (v) => nf("e3", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(v || 0);
export const eur0 = (v) => nf("e0", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v || 0);
export const pct = (v) => nf("p1", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number.isFinite(v) ? v * 100 : 0) + " %";
export const pct0 = (v) => (Number.isFinite(v) ? Math.round(v * 100) : 0) + " %";
export const numL = (v, max = 3) => nf("n" + max, { maximumFractionDigits: max }).format(v || 0);
// Número para un campo de texto editable (coma decimal en es/nl, punto en en)
export const numTxt = (v) => (v === null || v === undefined || v === "" ? "" : lang === "en" ? String(v) : String(v).replace(".", ","));
const dt = (d) => new Date(d + (String(d).length === 10 ? "T12:00:00" : ""));
export const fmtDate = (d) => dt(d).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });
export const dNum = (d) => dt(d).toLocaleDateString(LOCALE[lang], { day: "2-digit", month: "2-digit", year: "2-digit" });
export const shortDate = (d) => d.toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" });

// Nombre visible de cada unidad
export const unitName = (u, q = 1) => unitLabel(u, q, lang);
export const unitLong = (u) => ({ kg: L("Kilo", "Kilo", "Kilo"), g: L("Gramo", "Gram", "Gram"), l: L("Litro", "Litre", "Liter"), ml: L("Mililitro", "Millilitre", "Milliliter"), ud: L("Unidad", "Piece", "Stuk") })[u] || (unitLabel(u, 1, lang).charAt(0).toUpperCase() + unitLabel(u, 1, lang).slice(1));

/* ── Traducción de lo que escribe el equipo ── */
let getTr = () => ({});
let request = null;
const queue = new Map(); // texto → idioma en que se escribió
const failedAt = new Map();
let qTimer = null;
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
const skip = (k) => !k || /^[\d\s.,%€/+()-]*$/.test(k);

// getTr: devuelve data.tr · req(textos, idioma) → Promise que guarda las traducciones
export function initTranslations(getTrFn, reqFn) {
  getTr = getTrFn;
  request = reqFn;
}
export function U(s) {
  const k = norm(s);
  if (skip(k)) return s ?? "";
  const t = getTr()?.[k];
  if (t && t[lang]) return t[lang];
  want(k, "auto"); // textos antiguos sin traducir: se detecta el idioma
  return s;
}
// Pide la traducción en segundo plano. «src» = idioma en que está escrito (por defecto, el de la app)
export function want(s, src = lang) {
  const k = norm(s);
  if (skip(k) || !request || getTr()?.[k]) return;
  const f = failedAt.get(k);
  if (f && Date.now() - f < 3 * 60 * 1000) return;
  if (!queue.has(k) || src === lang) queue.set(k, src);
  clearTimeout(qTimer);
  qTimer = setTimeout(flush, 800);
}
async function flush() {
  if (!queue.size || !request) return;
  const src = queue.values().next().value;
  const texts = [...queue].filter(([, l]) => l === src).map(([t]) => t).slice(0, src === "auto" ? 12 : 40);
  texts.forEach((t) => queue.delete(t));
  try {
    const got = await request(texts, src);
    texts.filter((t) => !got?.[t]).forEach((t) => failedAt.set(t, Date.now()));
  } catch {
    texts.forEach((t) => failedAt.set(t, Date.now()));
  }
  if (queue.size) qTimer = setTimeout(flush, 400);
}

// Idiomas de Keuken: español (texto base), inglés y neerlandés.
// Cada texto se escribe en español dentro de t("…"); el diccionario da su versión en/nl.
// Las partes variables van entre llaves: t("Quedan {n} raciones", { n: 4 }).
import { DICT } from "./i18n-dict.js";

export const LANGS = [["es", "ES", "Español"], ["en", "EN", "English"], ["nl", "NL", "Nederlands"]];
const KEY = "barbuuf-lang";
const IDX = { en: 0, nl: 1 };
const valid = (l) => LANGS.some(([k]) => k === l);

function initial() {
  const saved = localStorage.getItem(KEY);
  if (valid(saved)) return saved;
  const nav = (navigator.language || "").slice(0, 2).toLowerCase();
  return valid(nav) ? nav : "es";
}

export let lang = initial();
document.documentElement.lang = lang;

export const LOCALE = () => ({ es: "es-ES", en: "en-GB", nl: "nl-NL" })[lang];
// Español separa el signo de porcentaje («9 %»); inglés y neerlandés no («9%»)
export const PS = () => (lang === "es" ? " %" : "%");

export function setLang(l) {
  if (!valid(l)) return;
  lang = l;
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l;
}

export function t(s, v) {
  let out = (lang !== "es" && DICT[s]?.[IDX[lang]]) || s;
  if (v) out = out.replace(/\{([\w/]+)\}/g, (m, k) => (k in v ? v[k] : m));
  return out;
}
// Singular o plural según n (n también se puede usar en el texto como {n})
export const tn = (n, one, many, v = {}) => t(n === 1 ? one : many, { n, ...v });
// Marca un texto que se traduce más tarde con t() (nombres guardados en los datos, etc.)
export const N = (s) => s;

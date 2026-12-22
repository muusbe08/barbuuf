import { createHash } from "node:crypto";

// Código de acceso: variable privada APP_PIN (en Vercel, y en .env para pruebas locales).
// Nunca se escribe en el código. Si la variable falta, no entra nadie.
export const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const PIN_HASH = process.env.APP_PIN?.trim() ? sha(process.env.APP_PIN.trim().toLowerCase()) : null;
export const pinOk = (req) => PIN_HASH !== null && sha((req.headers["x-pin"] || "").trim().toLowerCase()) === PIN_HASH;
// Clave de solo lectura para el Excel conectado (derivada del código, no lo revela)
// (fija con la huella del código anterior para que el Excel ya conectado siga funcionando)
export const excelKey = () => sha("excel:1f47ae1f2e358b940827a2a2f9fafeeb34f76ecb15cd38adb98d4d83b1595e8b").slice(0, 32);

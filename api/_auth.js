import { createHash } from "node:crypto";

// Código de acceso: el de la variable APP_PIN o, si no existe, el elegido por el dueño
// (aquí solo se guarda su huella SHA-256, no el código).
export const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
export const PIN_HASH = process.env.APP_PIN ? sha(process.env.APP_PIN.trim().toLowerCase()) : "1f47ae1f2e358b940827a2a2f9fafeeb34f76ecb15cd38adb98d4d83b1595e8b";
export const pinOk = (req) => sha((req.headers["x-pin"] || "").trim().toLowerCase()) === PIN_HASH;
// Clave de solo lectura para el Excel conectado (derivada del código, no lo revela)
export const excelKey = () => sha("excel:" + PIN_HASH).slice(0, 32);

export const MENSAJE_PRECIO = "El precio debe ser mayor a 0, con hasta 2 decimales.";

// Lo máximo que guarda la columna precio_centimos (integer): S/ 21 474 836.47.
export const MAXIMO_CENTIMOS = 2_147_483_647;

// Convierte el precio que escribe el dueño en soles ("35.50" o "35,50") a céntimos.
// Devuelve null si no es un número con hasta 2 decimales. Que sea mayor a 0 lo
// revisa la base de datos (productos_precio_positivo).
// Con enteros, sin pasar por decimales: 19.99 * 100 da 1998.9999999999998.
export function precioEnCentimos(texto: string) {
  const partes = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!partes) return null;
  // "35" no tiene céntimos, y "35,5" son 50 céntimos, no 5.
  const [, soles, centimos = ""] = partes;
  return Number(soles) * 100 + Number(centimos.padEnd(2, "0"));
}

// Devuelve el mensaje que dice qué corregir en el precio, o null si está bien.
export function errorDePrecio(texto: string) {
  const centimos = precioEnCentimos(texto);
  if (!centimos) return MENSAJE_PRECIO;
  return centimos > MAXIMO_CENTIMOS ? "El precio es demasiado alto." : null;
}

// Céntimos como los ve la gente: 3550 es "S/ 35.50".
export function soles(centimos: number) {
  return `S/ ${(centimos / 100).toFixed(2)}`;
}

import { createHmac, timingSafeEqual } from "node:crypto";

// Meta firma cada aviso (X-Hub-Signature-256) con el secreto de la app: así se sabe que viene de Meta.
// Se calcula sobre los bytes tal cual llegaron, no sobre el JSON ya leído.
export function firmaValida(cuerpo: Buffer, firma: string | null, secreto: string | undefined) {
  // Con un secreto vacío, cualquiera puede calcular la firma.
  if (!secreto) return false;
  const esperada = Buffer.from(`sha256=${createHmac("sha256", secreto).update(cuerpo).digest("hex")}`);
  const recibida = Buffer.from(firma ?? "");
  // timingSafeEqual: comparar letra por letra dejaría adivinar la firma por cuánto tarda la respuesta.
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

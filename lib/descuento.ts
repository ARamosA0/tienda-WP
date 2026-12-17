import { soles } from "./precio";

// Uno de los dos, como en la base de datos: un porcentaje entero o un monto en céntimos.
export type Descuento = { porcentaje: number | null; centimos: number | null };

// El precio rebajado con el descuento que lo deja más bajo, y cuál fue.
// Un monto fijo igual o mayor que el precio no se aplica: nunca queda gratis.
export function conDescuento(precio: number, descuentos: Descuento[]) {
  let mejor = { precio, descuento: null as Descuento | null };
  for (const descuento of descuentos) {
    const rebajado = descuento.porcentaje
      ? Math.round((precio * (100 - descuento.porcentaje)) / 100)
      : precio - (descuento.centimos ?? 0);
    if (rebajado > 0 && rebajado < mejor.precio) mejor = { precio: rebajado, descuento };
  }
  return mejor;
}

// Cómo se ve un descuento: "-25%" o "-S/ 10.00".
export const etiquetaDe = ({ porcentaje, centimos }: Descuento) =>
  porcentaje ? `-${porcentaje}%` : `-${soles(centimos ?? 0)}`;

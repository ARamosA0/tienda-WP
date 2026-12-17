import { expect, test } from "vitest";
import { conDescuento, errorDeMonto } from "./descuento";

const porcentaje = (porcentaje: number) => ({ porcentaje, centimos: null });
const monto = (centimos: number) => ({ porcentaje: null, centimos });

test("sin descuentos queda el precio normal", () => {
  expect(conDescuento(3500, [])).toEqual({ precio: 3500, descuento: null });
});

test("un porcentaje baja el precio y se redondea al céntimo más cercano", () => {
  // S/ 19.99 menos 33 % son S/ 13.3933, y menos 67 % son S/ 6.5967.
  expect(conDescuento(1999, [porcentaje(33)]).precio).toBe(1339);
  expect(conDescuento(1999, [porcentaje(67)]).precio).toBe(660);
});

test("medio céntimo sube: S/ 39.90 menos 25 % son S/ 29.925 y queda en S/ 29.93", () => {
  expect(conDescuento(3990, [porcentaje(25)]).precio).toBe(2993);
});

test("un monto fijo se resta, y si es igual o mayor que el precio no se aplica", () => {
  expect(conDescuento(3500, [monto(1000)])).toEqual({ precio: 2500, descuento: monto(1000) });
  expect(conDescuento(3500, [monto(3500)])).toEqual({ precio: 3500, descuento: null });
  expect(conDescuento(3500, [monto(4000)])).toEqual({ precio: 3500, descuento: null });
});

test("entre varios descuentos se aplica el que deja el precio más bajo", () => {
  // S/ 35.00: el 25 % lo deja en S/ 26.25 y S/ 10.00 lo deja en S/ 25.00.
  expect(conDescuento(3500, [porcentaje(25), monto(1000)])).toEqual({ precio: 2500, descuento: monto(1000) });
  // Un monto que no se aplica no le gana a un porcentaje.
  expect(conDescuento(3500, [monto(5000), porcentaje(25)])).toEqual({ precio: 2625, descuento: porcentaje(25) });
});

test("errorDeMonto: S/ 21474836.47 entra en la base y un céntimo más es demasiado alto; solo cuenta con 'Monto fijo'", () => {
  const formulario = (descuento: string, monto: string) => {
    const datos = new FormData();
    datos.set("descuento", descuento);
    datos.set("descuento_monto", monto);
    return datos;
  };
  expect(errorDeMonto(formulario("monto", "21474836.47"))).toBeNull();
  expect(errorDeMonto(formulario("monto", "21474836.48"))).toBe("El monto de descuento es demasiado alto.");
  expect(errorDeMonto(formulario("", "21474836.48"))).toBeNull();
});

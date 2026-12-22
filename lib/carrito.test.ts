import { expect, test } from "vitest";
import { leerCodigo } from "./carrito";

test("el código del carrito se lee de su línea, al final del mensaje: cada parte es el producto (p) o la variante (v), con su cantidad", () => {
  const mensaje =
    "Hola, quiero hacer este pedido:\n- 2 x Polo: S/ 70.00\n- 1 x Gorra (Roja): S/ 20.00\nTotal: S/ 90.00\nCódigo: p12x2 v34x1";
  expect(leerCodigo(mensaje)).toEqual([
    { clave: "p12", cantidad: 2 },
    { clave: "v34", cantidad: 1 },
  ]);
});

test("sin la línea del código no hay nada que leer; una parte que no se entiende, o una cantidad fuera de 1 a 99,999, se ignora", () => {
  expect(leerCodigo("Hola, quiero hacer este pedido:\n- 2 x Polo: S/ 70.00\nTotal: S/ 70.00")).toEqual([]);
  expect(leerCodigo("Hola, quiero hacer este pedido:\nCódigo: p12x0 v34x100000 x12x1 p12 p1x2.5 p7x3 v8x99999")).toEqual([
    { clave: "p7", cantidad: 3 },
    { clave: "v8", cantidad: 99999 },
  ]);
});

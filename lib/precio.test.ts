import { expect, test } from "vitest";
import { errorDePrecio, precioEnCentimos } from "./precio";

test("convierte '35.50' y '35,50' en 3550 céntimos", () => {
  expect(precioEnCentimos("35.50")).toBe(3550);
  expect(precioEnCentimos("35,50")).toBe(3550);
});

test("acepta precios sin decimales o con uno: '35' da 3500 y '35,5' da 3550", () => {
  expect(precioEnCentimos("35")).toBe(3500);
  expect(precioEnCentimos("35,5")).toBe(3550);
});

test("rechaza más de 2 decimales, texto y negativos ('35.555', 'abc', '-5')", () => {
  expect(precioEnCentimos("35.555")).toBeNull();
  expect(precioEnCentimos("abc")).toBeNull();
  expect(precioEnCentimos("-5")).toBeNull();
});

test("los espacios alrededor del precio no cuentan", () => {
  expect(precioEnCentimos(" 35.50 ")).toBe(3550);
});

test("errorDePrecio dice qué corregir si no es un precio, si es 0 o si no entra en la base de datos", () => {
  expect(errorDePrecio("35.50")).toBeNull();
  expect(errorDePrecio("abc")).toBe("El precio debe ser mayor a 0, con hasta 2 decimales.");
  expect(errorDePrecio("0")).toBe("El precio debe ser mayor a 0, con hasta 2 decimales.");
  // El tope de integer en Postgres: 2 147 483 647 céntimos.
  expect(errorDePrecio("21474836.47")).toBeNull();
  expect(errorDePrecio("21474836.48")).toBe("El precio es demasiado alto.");
});

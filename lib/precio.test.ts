import { expect, test } from "vitest";
import { precioEnCentimos } from "./precio";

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

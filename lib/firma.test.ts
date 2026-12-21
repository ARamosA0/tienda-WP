import { expect, test } from "vitest";
import { firmaValida } from "./firma";

const cuerpo = Buffer.from('{"object":"whatsapp_business_account","entry":[{"id":"102290129340398"}]}');
const secreto = "secreto-de-prueba";
// Calculada aparte, con: printf '%s' '<cuerpo>' | openssl dgst -sha256 -hmac 'secreto-de-prueba'
const FIRMA = "sha256=a2556adefc4ff09eb03913bdd21b8d5a5a1a959dbd64129ad081e097c032408f";

test("la firma de un aviso es válida solo si es el HMAC SHA-256 del cuerpo tal cual llegó, con el secreto de la app", () => {
  expect(firmaValida(cuerpo, FIRMA, secreto)).toBe(true);
  // El mismo JSON con un espacio más ya es otro cuerpo.
  expect(firmaValida(Buffer.from(cuerpo.toString().replace(",", ", ")), FIRMA, secreto)).toBe(false);
  expect(firmaValida(cuerpo, FIRMA, "otro-secreto")).toBe(false);
  expect(firmaValida(cuerpo, FIRMA.replace("a2556", "b2556"), secreto)).toBe(false);
  expect(firmaValida(cuerpo, FIRMA.slice(0, -2), secreto)).toBe(false);
  expect(firmaValida(cuerpo, FIRMA.replace("sha256=", ""), secreto)).toBe(false);
  expect(firmaValida(cuerpo, "", secreto)).toBe(false);
  expect(firmaValida(cuerpo, null, secreto)).toBe(false);
});

test("sin el secreto de la app, ninguna firma es válida, tampoco la que se calcula con un secreto vacío", () => {
  // Calculada aparte, con: printf '%s' '<cuerpo>' | openssl dgst -sha256 -hmac ''
  const conSecretoVacio = "sha256=eb19655d4f5a6ce6cbc9660f169f902bc6d5eef829309f52abc2848e47265f18";
  expect(firmaValida(cuerpo, conSecretoVacio, "")).toBe(false);
  expect(firmaValida(cuerpo, conSecretoVacio, undefined)).toBe(false);
});

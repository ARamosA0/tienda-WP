import { test, expect } from "@playwright/test";

test("muestra los productos de la tienda con foto, descripción y precio", async ({ page }) => {
  await page.goto("/tienda-demo");

  const polo = page.getByRole("article").filter({ hasText: "Polo negro" });
  await expect(polo.getByRole("img", { name: "Polo negro" })).toBeVisible();
  await expect(polo.getByText("Polo de algodón, talla única")).toBeVisible();
  await expect(polo.getByText("S/ 35.00")).toBeVisible();

  const gorra = page.getByRole("article").filter({ hasText: "Gorra" });
  await expect(gorra.getByRole("img", { name: "Gorra" })).toBeVisible();
  await expect(gorra.getByText("Gorra bordada")).toBeVisible();
  await expect(gorra.getByText("S/ 25.00")).toBeVisible();
});

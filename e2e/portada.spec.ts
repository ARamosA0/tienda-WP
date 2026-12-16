import { test, expect } from "@playwright/test";

test("la portada lleva a crear una cuenta y a entrar", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Tienda WP");

  await page.getByRole("link", { name: "Crear mi tienda" }).click();
  await expect(page).toHaveURL("/registro");

  await page.goto("/");
  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/entrar");
});

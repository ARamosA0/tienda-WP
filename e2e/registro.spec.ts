import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// La clave secreta solo se usa aquí, para borrar las cuentas que crean las
// pruebas. Al borrar la cuenta se borra también su tienda.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);

const correosCreados: string[] = [];

function correoNuevo() {
  const correo = `dueno-${crypto.randomUUID()}@example.com`;
  correosCreados.push(correo);
  return correo;
}

async function registrarDueno(page: Page) {
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill("clave-de-prueba-123");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page).toHaveURL("/panel");
}

test.afterEach(async () => {
  // shortcut: lee solo las primeras 1000 cuentas, alcanza mientras el proyecto sea de desarrollo.
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const usuario of data.users.filter((u) => correosCreados.includes(u.email!))) {
    await admin.auth.admin.deleteUser(usuario.id);
  }
});

test("un dueño nuevo se registra con correo y contraseña y llega a 'Crea tu tienda'", async ({
  page,
}) => {
  await page.goto("/registro");

  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill("clave-de-prueba-123");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page).toHaveURL("/panel");
  await expect(page.getByRole("heading", { name: "Crea tu tienda" })).toBeVisible();
});

test("registrarse con un correo que ya tiene cuenta muestra un error", async ({ page }) => {
  const correo = correoNuevo();
  const { error } = await admin.auth.admin.createUser({
    email: correo,
    password: "clave-de-prueba-123",
    email_confirm: true,
  });
  if (error) throw error;

  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill("otra-clave-456");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.getByText("Ya existe una cuenta con ese correo.")).toBeVisible();
  await expect(page).toHaveURL("/registro");
});

test("crear la tienda con su link y su WhatsApp lleva al catálogo en ese link", async ({
  page,
}) => {
  const link = `prueba-${crypto.randomUUID().slice(0, 8)}`;
  await registrarDueno(page);

  await page.getByLabel("Link de tu tienda").fill(link);
  await page.getByLabel("WhatsApp").fill("987654321");
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(page).toHaveURL(`/${link}`);
  await expect(page.getByRole("region", { name: "Carrito" })).toBeVisible();
});

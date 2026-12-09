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

// Cada número de WhatsApp es de una sola tienda: cada corrida usa uno nuevo.
function whatsappNuevo() {
  return `9${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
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
  await page.getByLabel("WhatsApp").fill(whatsappNuevo());
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(page).toHaveURL(`/${link}`);
  await expect(page.getByRole("region", { name: "Carrito" })).toBeVisible();
});

test("un link que ya usa otra tienda muestra 'Ese link ya está en uso'", async ({ page }) => {
  await registrarDueno(page);

  await page.getByLabel("Link de tu tienda").fill("tienda-demo");
  await page.getByLabel("WhatsApp").fill("911222333");
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(page.getByText("Ese link ya está en uso.")).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

test("un WhatsApp sin 8 o 9 dígitos muestra un error", async ({ page }) => {
  await registrarDueno(page);

  await page.getByLabel("Link de tu tienda").fill(`prueba-${crypto.randomUUID().slice(0, 8)}`);
  await page.getByLabel("WhatsApp").fill("12345");
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(page.getByText("El WhatsApp debe tener 8 o 9 dígitos.")).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

test("un WhatsApp que ya usa otra tienda muestra 'Ese número ya lo usa otra tienda'", async ({
  page,
}) => {
  await registrarDueno(page);

  await page.getByLabel("Link de tu tienda").fill(`prueba-${crypto.randomUUID().slice(0, 8)}`);
  // Es el número de tienda-demo (supabase/seed.sql).
  await page.getByLabel("WhatsApp").fill("987654321");
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(page.getByText("Ese número ya lo usa otra tienda.")).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

test("un link con mayúsculas, espacios o tildes muestra cómo escribirlo", async ({ page }) => {
  await registrarDueno(page);

  await page.getByLabel("Link de tu tienda").fill("Mi Tiendá");
  await page.getByLabel("WhatsApp").fill(whatsappNuevo());
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(
    page.getByText("El link solo puede tener minúsculas sin tildes, números y guiones."),
  ).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

test("un link reservado, como 'panel', muestra un error", async ({ page }) => {
  await registrarDueno(page);

  await page.getByLabel("Link de tu tienda").fill("panel");
  await page.getByLabel("WhatsApp").fill(whatsappNuevo());
  await page.getByRole("button", { name: "Crear tienda" }).click();

  await expect(page.getByText("Ese link no está disponible.")).toBeVisible();
});

test("un dueño que ya tiene tienda ve su link y su WhatsApp en el panel, no el formulario para crear otra", async ({
  page,
}) => {
  const link = `prueba-${crypto.randomUUID().slice(0, 8)}`;
  const numero = whatsappNuevo();
  await registrarDueno(page);
  await page.getByLabel("Link de tu tienda").fill(link);
  await page.getByLabel("WhatsApp").fill(numero);
  await page.getByRole("button", { name: "Crear tienda" }).click();
  await expect(page).toHaveURL(`/${link}`);

  await page.goto("/panel");

  await expect(page.getByRole("link", { name: link })).toHaveAttribute("href", `/${link}`);
  await expect(page.getByText(`+51${numero}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear tienda" })).toHaveCount(0);
});

test("sin sesión, entrar al panel lleva a 'Entrar'", async ({ page }) => {
  await page.goto("/panel");

  await expect(page).toHaveURL("/entrar");
  await expect(page.getByRole("heading", { name: "Entra a tu panel" })).toBeVisible();
});

test("un dueño entra con su correo y contraseña y ve su tienda; al salir vuelve a 'Entrar'", async ({
  page,
}) => {
  const correo = correoNuevo();
  const link = `prueba-${crypto.randomUUID().slice(0, 8)}`;
  const { data, error } = await admin.auth.admin.createUser({
    email: correo,
    password: "clave-de-prueba-123",
    email_confirm: true,
  });
  if (error) throw error;
  const { error: errorTienda } = await admin
    .from("tiendas")
    .insert({ slug: link, whatsapp: `+51${whatsappNuevo()}`, dueno_id: data.user.id });
  if (errorTienda) throw errorTienda;

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill("clave-de-prueba-123");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL("/panel");
  await expect(page.getByRole("link", { name: link })).toBeVisible();

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page).toHaveURL("/entrar");
  await page.goto("/panel");
  await expect(page).toHaveURL("/entrar");
});

test("con su sesión, un dueño no puede leer ni crear la tienda de otro dueño", async () => {
  const clave = "clave-de-prueba-123";
  async function crearCuenta() {
    const { data, error } = await admin.auth.admin.createUser({
      email: correoNuevo(),
      password: clave,
      email_confirm: true,
    });
    if (error) throw error;
    return data.user;
  }
  const otroDueno = await crearCuenta();
  const dueno = await crearCuenta();

  const comoDueno = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const { error: errorAlEntrar } = await comoDueno.auth.signInWithPassword({
    email: dueno.email!,
    password: clave,
  });
  if (errorAlEntrar) throw errorAlEntrar;

  // Crear una tienda a nombre del otro dueño.
  const { error: errorAlCrear } = await comoDueno.from("tiendas").insert({
    slug: `prueba-${crypto.randomUUID().slice(0, 8)}`,
    whatsapp: `+51${whatsappNuevo()}`,
    dueno_id: otroDueno.id,
  });
  expect(errorAlCrear).not.toBeNull();
  const { count } = await admin
    .from("tiendas")
    .select("*", { count: "exact", head: true })
    .eq("dueno_id", otroDueno.id);
  expect(count).toBe(0);

  // Leer la tienda del otro dueño.
  const { error: errorTienda } = await admin.from("tiendas").insert({
    slug: `prueba-${crypto.randomUUID().slice(0, 8)}`,
    whatsapp: `+51${whatsappNuevo()}`,
    dueno_id: otroDueno.id,
  });
  if (errorTienda) throw errorTienda;
  const { data: visibles } = await comoDueno.from("tiendas").select("slug, whatsapp");
  expect(visibles).toEqual([]);
});

test("entrar con una contraseña incorrecta muestra 'Correo o contraseña incorrectos'", async ({
  page,
}) => {
  const correo = correoNuevo();
  const { error } = await admin.auth.admin.createUser({
    email: correo,
    password: "clave-de-prueba-123",
    email_confirm: true,
  });
  if (error) throw error;

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill("otra-clave-456");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(page).toHaveURL("/entrar");
});

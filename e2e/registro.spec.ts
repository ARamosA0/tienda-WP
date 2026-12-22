import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  admin,
  borrarCuentasCreadas,
  CLAVE,
  correoNuevo,
  crearCuenta,
  linkNuevo,
  whatsappNuevo,
} from "./ayudantes";

async function registrarDueno(page: Page) {
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page).toHaveURL("/panel");
}

async function enviarTienda(page: Page, link: string, whatsapp: string) {
  await page.getByLabel("Link de tu tienda").fill(link);
  await page.getByLabel("WhatsApp").fill(whatsapp);
  await page.getByRole("button", { name: "Crear tienda" }).click();
}

test.afterEach(borrarCuentasCreadas);

test("un dueño nuevo se registra con correo y contraseña y llega a 'Crea tu tienda'", async ({
  page,
}) => {
  await registrarDueno(page);

  await expect(page.getByRole("heading", { name: "Crea tu tienda" })).toBeVisible();
});

test("registrarse con un correo que ya tiene cuenta muestra un error", async ({ page }) => {
  const cuenta = await crearCuenta();

  await page.goto("/registro");
  await page.getByLabel("Correo").fill(cuenta.email!);
  await page.getByLabel("Contraseña").fill("otra-clave-456");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.getByText("Ya existe una cuenta con ese correo.")).toBeVisible();
  await expect(page).toHaveURL("/registro");
});

test("con una contraseña de menos de 6 caracteres, el registro no se envía", async ({ page }) => {
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill("12345");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  // El navegador señala el campo, con su propio mensaje.
  const porCorregir = page.locator("input:invalid");
  await expect(porCorregir).toHaveAccessibleName("Contraseña");
  await expect(porCorregir).toBeFocused();
});

test("si Supabase rechaza la contraseña, el registro muestra qué corregir", async ({
  page,
}) => {
  await page.goto("/registro");
  // Sin la revisión del navegador, para que responda Supabase.
  await page.locator("form").evaluate((formulario: HTMLFormElement) => {
    formulario.noValidate = true;
  });

  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill("12345");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(
    page.getByText("Elige una contraseña más segura, de 6 caracteres o más."),
  ).toBeVisible();

  // Supabase acepta hasta 72 caracteres.
  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill("a".repeat(73));
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa el correo y la contraseña: uno no es válido.")).toBeVisible();
});

test("si se corta la conexión al registrarse, la página de error está en español y deja intentar de nuevo", async ({
  page,
}) => {
  await page.goto("/registro");
  await page.route("**/auth/v1/signup", (ruta) => ruta.abort());
  await page.getByLabel("Correo").fill(correoNuevo());
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.getByRole("heading", { name: "Algo salió mal" })).toBeVisible();

  await page.unroute("**/auth/v1/signup");
  await page.getByRole("button", { name: "Intentar de nuevo" }).click();
  await expect(page.getByRole("button", { name: "Crear cuenta" })).toBeVisible();
});

test("crear la tienda con su link y su WhatsApp lleva al catálogo en ese link", async ({
  page,
}) => {
  const link = linkNuevo();
  await registrarDueno(page);

  await enviarTienda(page, link, whatsappNuevo());

  await expect(page).toHaveURL(`/${link}`);
  await expect(page.getByRole("region", { name: "Carrito" })).toBeVisible();
});

test("un link que ya usa otra tienda muestra 'Ese link ya está en uso'", async ({ page }) => {
  await registrarDueno(page);

  await enviarTienda(page, "tienda-demo", "911222333");

  await expect(page.getByText("Ese link ya está en uso.")).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

// Le falta un dígito al celular, es muy corto o tiene 9 dígitos sin ser celular.
for (const numero of ["95288538", "12345", "123456789"]) {
  test(`el WhatsApp ${numero}, que no es de Perú, muestra cómo escribirlo`, async ({ page }) => {
    await registrarDueno(page);

    await enviarTienda(page, linkNuevo(), numero);

    await expect(
      page.getByText("Escribe un celular de 9 dígitos que empiece con 9, o un fijo de 8 con el código de su ciudad."),
    ).toBeVisible();
    await expect(page).toHaveURL("/panel");
  });
}

test("un WhatsApp escrito con espacios se guarda solo con sus dígitos", async ({ page }) => {
  const link = linkNuevo();
  const numero = whatsappNuevo();
  await registrarDueno(page);

  await enviarTienda(page, link, ` ${numero.slice(0, 3)} ${numero.slice(3, 6)} ${numero.slice(6)} `);

  await expect(page).toHaveURL(`/${link}`);
  const { data: tienda } = await admin.from("tiendas").select("whatsapp").eq("slug", link).single();
  expect(tienda!.whatsapp).toBe(`+51${numero}`);
});

test("volver atrás después de crear la tienda muestra la tienda, no el formulario para crearla", async ({
  page,
}) => {
  const link = linkNuevo();
  await registrarDueno(page);
  await enviarTienda(page, link, whatsappNuevo());
  await expect(page).toHaveURL(`/${link}`);

  await page.goBack();

  await expect(page.getByRole("heading", { name: "Tu tienda", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear tienda" })).toHaveCount(0);
});

test("crear otra tienda desde una pestaña vieja muestra que ya tienes una", async ({ page }) => {
  await registrarDueno(page);
  const pestanaVieja = await page.context().newPage();
  await pestanaVieja.goto("/panel");
  const link = linkNuevo();
  await enviarTienda(page, link, whatsappNuevo());
  await expect(page).toHaveURL(`/${link}`);

  await enviarTienda(pestanaVieja, linkNuevo(), whatsappNuevo());

  await expect(
    pestanaVieja.getByText("Ya tienes una tienda. Recarga la página para verla."),
  ).toBeVisible();
});

test("un WhatsApp que ya usa otra tienda muestra que ya lo usa, y cómo pasarlo a su tienda si es suyo", async ({
  page,
}) => {
  await registrarDueno(page);

  // Es el número de tienda-demo (supabase/seed.sql).
  await enviarTienda(page, linkNuevo(), "987654321");

  await expect(
    page.getByText(
      "Ese número ya lo usa otra tienda. Si es tuyo, crea tu tienda con otro número y conecta tu WhatsApp: el número pasa a tu tienda.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

test("un link con mayúsculas, espacios o tildes muestra cómo escribirlo", async ({ page }) => {
  await registrarDueno(page);

  await enviarTienda(page, "Mi Tiendá", whatsappNuevo());

  await expect(
    page.getByText("El link solo puede tener minúsculas sin tildes, números y guiones."),
  ).toBeVisible();
  await expect(page).toHaveURL("/panel");
});

test("un link reservado, como 'panel', muestra un error", async ({ page }) => {
  await registrarDueno(page);

  await enviarTienda(page, "panel", whatsappNuevo());

  await expect(page.getByText("Ese link no está disponible.")).toBeVisible();
});

test("un dueño que ya tiene tienda ve su link y su WhatsApp en el panel, no el formulario para crear otra", async ({
  page,
}) => {
  const link = linkNuevo();
  const numero = whatsappNuevo();
  await registrarDueno(page);
  await enviarTienda(page, link, numero);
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
  const cuenta = await crearCuenta();
  const link = linkNuevo();
  const { error } = await admin
    .from("tiendas")
    .insert({ slug: link, whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id });
  if (error) throw error;

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(cuenta.email!);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL("/panel");
  await expect(page.getByRole("link", { name: link })).toBeVisible();

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page).toHaveURL("/entrar");
  await page.goto("/panel");
  await expect(page).toHaveURL("/entrar");
});

test("entrar con una contraseña incorrecta muestra 'Correo o contraseña incorrectos'", async ({
  page,
}) => {
  const cuenta = await crearCuenta();

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(cuenta.email!);
  await page.getByLabel("Contraseña").fill("otra-clave-456");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(page).toHaveURL("/entrar");
});

test("entrar sin haber confirmado el correo muestra que falta confirmarlo", async ({ page }) => {
  const correo = correoNuevo();
  const { error } = await admin.auth.admin.createUser({
    email: correo,
    password: CLAVE,
    email_confirm: false,
  });
  if (error) throw error;

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(
    page.getByText("Falta confirmar tu correo. Abre el mensaje que te enviamos."),
  ).toBeVisible();
});

test("con su sesión, un dueño no puede leer ni crear la tienda de otro dueño", async () => {
  const otroDueno = await crearCuenta();
  const dueno = await crearCuenta();

  const comoDueno = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const { error: errorAlEntrar } = await comoDueno.auth.signInWithPassword({
    email: dueno.email!,
    password: CLAVE,
  });
  if (errorAlEntrar) throw errorAlEntrar;

  // Crear una tienda a nombre del otro dueño.
  const { error: errorAlCrear } = await comoDueno.from("tiendas").insert({
    slug: linkNuevo(),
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
    slug: linkNuevo(),
    whatsapp: `+51${whatsappNuevo()}`,
    dueno_id: otroDueno.id,
  });
  if (errorTienda) throw errorTienda;
  const { data: visibles } = await comoDueno.from("tiendas").select("slug, whatsapp");
  expect(visibles).toEqual([]);
});

test("si hay un error al crear la tienda, el link y el WhatsApp escritos siguen ahí", async ({ page }) => {
  await registrarDueno(page);

  await enviarTienda(page, "tienda-demo", "911 222 333");

  await expect(page.getByText("Ese link ya está en uso.")).toBeVisible();
  await expect(page.getByLabel("Link de tu tienda")).toHaveValue("tienda-demo");
  await expect(page.getByLabel("WhatsApp")).toHaveValue("911 222 333");
});

for (const { ruta, boton, mensaje } of [
  { ruta: "/registro", boton: "Crear cuenta", mensaje: "Ya existe una cuenta con ese correo." },
  { ruta: "/entrar", boton: "Entrar", mensaje: "Correo o contraseña incorrectos." },
]) {
  test(`si hay un error en ${ruta}, el correo escrito sigue ahí y la contraseña no`, async ({ page }) => {
    const cuenta = await crearCuenta();
    await page.goto(ruta);
    await page.getByLabel("Correo").fill(cuenta.email!);
    await page.getByLabel("Contraseña").fill("otra-clave-456");
    await page.getByRole("button", { name: boton }).click();

    await expect(page.getByText(mensaje)).toBeVisible();
    await expect(page.getByLabel("Correo")).toHaveValue(cuenta.email!);
    await expect(page.getByLabel("Contraseña")).toHaveValue("");
  });
}

test("'Salir' en una pestaña cuya sesión ya se cerró en otra lleva a 'Entrar'", async ({ page }) => {
  await registrarDueno(page);
  const otraPestana = await page.context().newPage();
  await otraPestana.goto("/panel");
  await otraPestana.getByRole("button", { name: "Salir" }).click();
  await expect(otraPestana).toHaveURL("/entrar");

  await page.getByRole("button", { name: "Salir" }).click();

  await expect(page).toHaveURL("/entrar");
  await expect(page.getByRole("heading", { name: "Entra a tu panel" })).toBeVisible();
});

test("si la sesión terminó, 'Crear tienda' lo avisa y al entrar otra vez se puede terminar", async ({ page }) => {
  const cuenta = await crearCuenta();
  const entrar = async (pestana: Page) => {
    await pestana.goto("/entrar");
    await pestana.getByLabel("Correo").fill(cuenta.email!);
    await pestana.getByLabel("Contraseña").fill(CLAVE);
    await pestana.getByRole("button", { name: "Entrar" }).click();
    await expect(pestana).toHaveURL("/panel");
  };
  await entrar(page);
  await page.context().clearCookies();
  const link = linkNuevo();

  await enviarTienda(page, link, whatsappNuevo());

  await expect(
    page.getByText("Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."),
  ).toBeVisible();
  await expect(page.getByLabel("Link de tu tienda")).toHaveValue(link);

  await entrar(await page.context().newPage());
  await page.getByRole("button", { name: "Crear tienda" }).click();
  await expect(page).toHaveURL(`/${link}`);
});

// Supabase limita los intentos por dirección IP. Si salieran de nuestro servidor,
// todos los dueños compartirían el mismo límite.
for (const { ruta, boton, pedido } of [
  { ruta: "/registro", boton: "Crear cuenta", pedido: "/auth/v1/signup" },
  { ruta: "/entrar", boton: "Entrar", pedido: "/auth/v1/token" },
]) {
  test(`${ruta} se envía del navegador directo a Supabase`, async ({ page }) => {
    const correo = ruta === "/entrar" ? (await crearCuenta()).email! : correoNuevo();
    const pedidos: string[] = [];
    page.on("request", (p) => pedidos.push(p.url().split("?")[0]));
    await page.goto(ruta);
    await page.getByLabel("Correo").fill(correo);
    await page.getByLabel("Contraseña").fill(CLAVE);
    await page.getByRole("button", { name: boton }).click();

    await expect(page).toHaveURL("/panel");
    expect(pedidos).toContain(`${process.env.NEXT_PUBLIC_SUPABASE_URL}${pedido}`);
  });
}

test("al salir y entrar con otra cuenta se ve la tienda de esa cuenta, también al volver atrás", async ({ page }) => {
  const entrarCon = async (link: string) => {
    const cuenta = await crearCuenta();
    const { error } = await admin
      .from("tiendas")
      .insert({ slug: link, whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id });
    if (error) throw error;
    await page.getByLabel("Correo").fill(cuenta.email!);
    await page.getByLabel("Contraseña").fill(CLAVE);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL("/panel");
    await expect(page.getByRole("link", { name: link })).toBeVisible();
  };
  const [primera, segunda] = [linkNuevo(), linkNuevo()];
  await page.goto("/entrar");
  await entrarCon(primera);
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page).toHaveURL("/entrar");

  await entrarCon(segunda);
  await expect(page.getByRole("link", { name: primera })).toBeHidden();

  // Hasta el panel que vio la primera cuenta.
  for (let i = 0; i < 3; i++) {
    await page.goBack();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("link", { name: primera })).toBeHidden();
  }
});

test("si Supabase pide confirmar el correo, el registro dice que lo revise", async ({ page }) => {
  const correo = correoNuevo();
  // Como responde Supabase con la confirmación de correo activa: la cuenta, sin sesión.
  await page.route("**/auth/v1/signup**", (ruta) =>
    ruta.fulfill({
      json: {
        id: crypto.randomUUID(),
        aud: "authenticated",
        role: "",
        email: correo,
        phone: "",
        confirmation_sent_at: new Date().toISOString(),
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: {},
        identities: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_anonymous: false,
      },
    }),
  );
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.getByRole("status")).toHaveText(
    `Te enviamos un correo a ${correo}. Confírmalo y después entra con tu correo y contraseña.`,
  );
  await expect(page).toHaveURL("/registro");
});

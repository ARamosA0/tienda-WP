import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// La clave secreta solo se usa en las pruebas, para preparar datos y borrar las
// cuentas que crean. Al borrar la cuenta se borra también su tienda.
export const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
);

export const CLAVE = "clave-de-prueba-123";
const correosCreados: string[] = [];

export function correoNuevo() {
  const correo = `dueno-${crypto.randomUUID()}@example.com`;
  correosCreados.push(correo);
  return correo;
}

export function linkNuevo() {
  return `prueba-${crypto.randomUUID().slice(0, 8)}`;
}

// Cada número de WhatsApp es de una sola tienda: cada corrida usa uno nuevo.
export function whatsappNuevo() {
  return `9${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

// Crea una cuenta lista para entrar, sin pasar por el formulario de registro.
export async function crearCuenta() {
  const { data, error } = await admin.auth.admin.createUser({
    email: correoNuevo(),
    password: CLAVE,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user;
}

// Para test.afterEach: borra las cuentas que crearon las pruebas, con las fotos
// de su tienda (el almacenamiento no las borra solo).
export async function borrarCuentasCreadas() {
  // shortcut: lee solo las primeras 1000 cuentas, alcanza mientras el proyecto sea de desarrollo.
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const usuario of data.users.filter((u) => correosCreados.includes(u.email!))) {
    await borrarFotosDeSuTienda(usuario.id);
    await admin.auth.admin.deleteUser(usuario.id);
  }
}

async function borrarFotosDeSuTienda(duenoId: string) {
  const { data: tienda, error } = await admin
    .from("tiendas")
    .select("id")
    .eq("dueno_id", duenoId)
    .maybeSingle();
  if (error) throw error;
  if (!tienda) return;

  const fotos = admin.storage.from("fotos");
  const { data: archivos, error: errorAlListar } = await fotos.list(String(tienda.id));
  if (errorAlListar) throw errorAlListar;
  if (archivos.length === 0) return;
  const { error: errorAlBorrar } = await fotos.remove(
    archivos.map((archivo) => `${tienda.id}/${archivo.name}`),
  );
  if (errorAlBorrar) throw errorAlBorrar;
}

// Una foto PNG de 1 × 1 píxel.
export const FOTO_PNG = {
  name: "polo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
};

// Crea un dueño con su tienda y lo deja en su panel. Devuelve la tienda.
export async function entrarComoDuenoConTienda(page: Page) {
  const cuenta = await crearCuenta();
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id })
    .select("id, slug")
    .single();
  if (error) throw error;

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(cuenta.email!);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/panel");
  return tienda as { id: number; slug: string };
}

// Cuenta con la clave secreta, sin pasar por la app.
export async function cuantosProductos(tiendaId: number) {
  const { count, error } = await admin
    .from("productos")
    .select("*", { count: "exact", head: true })
    .eq("tienda_id", tiendaId);
  if (error) throw error;
  return count;
}

// Dos dueños con su tienda, y un cliente de Supabase con la sesión del primero:
// así se prueban las reglas de acceso sin pasar por la app.
export async function dosDuenos() {
  const [dueno, otroDueno] = [await crearCuenta(), await crearCuenta()];
  const { data: tiendas, error } = await admin
    .from("tiendas")
    .insert(
      [dueno, otroDueno].map((cuenta) => ({
        slug: linkNuevo(),
        whatsapp: `+51${whatsappNuevo()}`,
        dueno_id: cuenta.id,
      })),
    )
    .select("id, dueno_id");
  if (error) throw error;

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

  const idDe = (cuentaId: string): number => tiendas.find((t) => t.dueno_id === cuentaId)!.id;
  return { comoDueno, suTienda: idDe(dueno.id), otraTienda: idDe(otroDueno.id) };
}

// El servidor recibe el siguiente pedido y lo cumple, pero su respuesta no llega.
export const perderRespuesta = (page: Page) =>
  page.route(
    "**/panel",
    async (ruta) => {
      await ruta.fetch();
      await ruta.abort();
    },
    { times: 1 },
  );

// El día de hoy en Lima, o tantos días antes o después, como "2026-12-17". Lima no cambia de hora
// en el año: un día son siempre 24 horas.
export const diaEnLima = (dias = 0) =>
  new Date(Date.now() + dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });

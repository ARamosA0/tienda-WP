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

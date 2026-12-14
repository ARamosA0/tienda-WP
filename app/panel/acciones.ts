"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MENSAJE_PRECIO, precioEnCentimos } from "@/lib/precio";
import { MENSAJE_NOMBRE } from "@/lib/producto";
import { clienteSupabase } from "@/lib/supabase/server";

// Restricciones de la base de datos (supabase/migrations) y el mensaje que ve el dueño.
const mensajes: Record<string, string> = {
  tiendas_slug_key: "Ese link ya está en uso.",
  tiendas_slug_reservado: "Ese link no está disponible.",
  tiendas_slug_formato: "El link solo puede tener minúsculas sin tildes, números y guiones.",
  tiendas_whatsapp_key: "Ese número ya lo usa otra tienda.",
  tiendas_whatsapp_formato:
    "Escribe un celular de 9 dígitos que empiece con 9, o un fijo de 8 con el código de su ciudad.",
  tiendas_dueno_id_key: "Ya tienes una tienda. Recarga la página para verla.",
  productos_nombre_no_vacio: MENSAJE_NOMBRE,
  productos_precio_positivo: MENSAJE_PRECIO,
};

// Devuelve el mensaje de la restricción que falló. Si es otro error, lo lanza.
function mensajeDe(error: Error) {
  // Postgres nombra la restricción entre comillas en el mensaje de error.
  const restriccion = Object.keys(mensajes).find((nombre) => error.message.includes(`"${nombre}"`));
  if (!restriccion) throw error;
  return mensajes[restriccion];
}

// Lleva al dueño a su catálogo, o devuelve el mensaje de error que ve y lo que
// escribió: React vacía el formulario al terminar.
export async function crearTienda(_estado: unknown, formulario: FormData) {
  const slug = String(formulario.get("slug"));
  const whatsapp = String(formulario.get("whatsapp"));
  const supabase = await clienteSupabase();
  const { error } = await supabase.from("tiendas").insert({
    slug,
    // Solo los dígitos: se suele escribir con espacios o guiones ("987 654 321").
    whatsapp: `+51${whatsapp.replace(/\D/g, "")}`,
  });
  if (error) return { mensaje: mensajeDe(error), slug, whatsapp };
  // Sin esto, el botón Atrás vuelve a mostrar el formulario que guardó el navegador.
  revalidatePath("/panel");
  // encodeURIComponent: un link como "/otro-sitio.com" no debe sacar al dueño de la plataforma.
  redirect(`/${encodeURIComponent(slug)}`);
}

// Lo que escribe el dueño. Al editar llegan solo los campos que cambió: los demás
// quedan undefined, y Supabase no los toca.
function datosDelProducto(formulario: FormData) {
  const texto = (campo: string) => formulario.get(campo)?.toString();
  const precio = texto("precio");
  return {
    nombre: texto("nombre")?.trim(),
    descripcion: texto("descripcion"),
    precio_centimos: precio === undefined ? undefined : precioEnCentimos(precio),
  };
}

// Devuelve el mensaje de error que ve el dueño, o null si guardó el producto.
// La foto ya está subida: llega su ruta en el espacio de fotos.
export async function agregarProducto(formulario: FormData) {
  const supabase = await clienteSupabase();
  const datos = datosDelProducto(formulario);
  const foto = String(formulario.get("foto"));
  let { error } = await supabase
    .from("productos")
    .insert({ tienda_id: Number(formulario.get("tienda_id")), ...datos, foto });
  // Si la foto ya es de un producto, es este mismo: se guardó en un intento anterior
  // y la respuesta no llegó. Se actualiza, porque el dueño pudo corregir algo antes de reintentar.
  if (error?.message.includes('"productos_foto_key"')) {
    ({ error } = await supabase.from("productos").update(datos).eq("foto", foto));
  }
  if (error) return mensajeDe(error);
  // Vuelve a leer el panel para que la lista muestre el producto nuevo.
  refresh();
  return null;
}

// Devuelve el mensaje de error que ve el dueño, o null si guardó los cambios.
export async function editarProducto(id: number, formulario: FormData) {
  const supabase = await clienteSupabase();
  // Si el dueño no eligió otra foto, no llega ninguna y queda la que tenía.
  const foto = formulario.get("foto") ?? undefined;
  const { data: anterior, error: errorAlLeer } = await supabase
    .from("productos")
    .select("foto")
    .eq("id", id)
    .single();
  if (errorAlLeer) throw errorAlLeer;

  // La regla de acceso solo deja cambiar los productos de la tienda del dueño.
  const { error } = await supabase
    .from("productos")
    .update({ ...datosDelProducto(formulario), foto })
    .eq("id", id);
  if (error) return mensajeDe(error);

  // Se borra después de guardar: si falla, sobra un archivo, pero el producto no queda sin foto.
  if (foto && foto !== anterior.foto) {
    const { error: errorAlBorrar } = await supabase.storage.from("fotos").remove([anterior.foto]);
    if (errorAlBorrar) console.error(errorAlBorrar);
  }
  refresh();
  return null;
}

export async function quitarProducto(id: number) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja borrar los productos de la tienda del dueño.
  const { data: quitado, error } = await supabase
    .from("productos")
    .delete()
    .eq("id", id)
    .select("foto")
    .maybeSingle();
  if (error) throw error;

  // Se borra después del producto: si falla, sobra un archivo, pero el catálogo no
  // muestra un producto sin foto. No llega ninguno si ya se quitó en otra pestaña.
  if (quitado) {
    const { error: errorAlBorrar } = await supabase.storage.from("fotos").remove([quitado.foto]);
    if (errorAlBorrar) console.error(errorAlBorrar);
  }
  refresh();
}

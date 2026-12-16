"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MENSAJE_PRECIO, precioEnCentimos } from "@/lib/precio";
import { MENSAJE_NOMBRE } from "@/lib/producto";
import { clienteSupabase } from "@/lib/supabase/server";
import { MENSAJE_NOMBRE_VARIANTE, sinVacias, type OpcionEscrita, type VarianteEscrita } from "@/lib/variantes";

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
  variantes_nombre_no_vacio: MENSAJE_NOMBRE_VARIANTE,
  variantes_nombre_unico: "Hay dos variantes o subvariantes con el mismo nombre en el mismo nivel.",
  variantes_precio_positivo: MENSAJE_PRECIO,
  variantes_ya_no_existe: "Una variante ya no existe. Recarga la página para ver tu lista.",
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
  if (error) {
    // Sin sesión, Postgres responde que no hay permiso (42501).
    const mensaje =
      error.code === "42501"
        ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
        : mensajeDe(error);
    return { mensaje, slug, whatsapp };
  }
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

// Sin precio, cuesta lo de arriba (null).
const datosDeOpcion = ({ id, nombre, precio, descripcion }: OpcionEscrita) => ({
  id,
  nombre: nombre.trim(),
  descripcion,
  precio_centimos: precio.trim() ? precioEnCentimos(precio) : null,
});

// Las variantes como quedaron en el editor, sin las filas vacías, como las guarda la base.
// null si no llegaron: al editar no llegan si no cambiaron.
function variantesDe(formulario: FormData) {
  const texto = formulario.get("variantes");
  if (texto === null) return null;
  const variantes: VarianteEscrita[] = JSON.parse(String(texto));
  return sinVacias(variantes).map((variante) => ({
    ...datosDeOpcion(variante),
    subvariantes: variante.subvariantes.map(datosDeOpcion),
  }));
}

// Guarda las variantes todas juntas (guardar_variantes en supabase/migrations). Al editar se
// borran solo las quitadas; en el reintento de agregar (quitadas null), las que no están en la
// lista. Devuelve el mensaje de error, o null.
async function guardarVariantes(
  supabase: Awaited<ReturnType<typeof clienteSupabase>>,
  productoId: number,
  formulario: FormData,
  quitadas: number[] | null,
) {
  const variantes = variantesDe(formulario);
  if (!variantes) return null;
  const { error } = await supabase.rpc("guardar_variantes", { en_producto: productoId, quitadas, variantes });
  return error && mensajeDe(error);
}

// Devuelve el mensaje de error que ve el dueño, o null si guardó el producto.
// La foto ya está subida: llega su ruta en el espacio de fotos.
export async function agregarProducto(formulario: FormData) {
  const supabase = await clienteSupabase();
  // Si un intento anterior falló, pudo guardarse sin que llegara la respuesta. Las fotos de
  // esos intentos dicen cuál es el producto, y se edita: el dueño pudo corregir algo, o elegir otra foto.
  const fotosIntentadas = formulario.getAll("foto_intentada");
  if (fotosIntentadas.length) {
    const { data: guardado, error } = await supabase
      .from("productos")
      .select("id")
      .in("foto", fotosIntentadas)
      .maybeSingle();
    if (error) throw error;
    if (guardado) return editar(guardado.id, formulario, null);
  }

  // El producto y sus variantes juntos (agregar_producto en supabase/migrations): si algo
  // falla, no se guarda nada, y el producto no queda en el catálogo sin sus variantes.
  const { error } = await supabase.rpc("agregar_producto", {
    en_tienda: Number(formulario.get("tienda_id")),
    ...datosDelProducto(formulario),
    foto: String(formulario.get("foto")),
    variantes: variantesDe(formulario) ?? [],
  });
  if (error) return mensajeDe(error);
  // Vuelve a leer el panel para que la lista muestre el producto nuevo.
  refresh();
  return null;
}

// Devuelve el mensaje de error que ve el dueño, o null si guardó los cambios.
export async function editarProducto(id: number, formulario: FormData) {
  return editar(id, formulario, JSON.parse(String(formulario.get("quitadas") ?? "[]")));
}

// quitadas: las variantes que el dueño quitó en el diálogo. Es null en el reintento de agregar,
// y entonces se quitan las que no están en la lista: el intento anterior pudo guardar alguna.
async function editar(id: number, formulario: FormData, quitadas: number[] | null) {
  const supabase = await clienteSupabase();
  // Si el dueño no eligió otra foto, no llega ninguna y queda la que tenía.
  const foto = formulario.get("foto") ?? undefined;
  const { data: anterior, error: errorAlLeer } = await supabase
    .from("productos")
    .select("foto")
    .eq("id", id)
    .maybeSingle();
  if (errorAlLeer) throw errorAlLeer;
  const yaNoExiste = "Este producto ya no existe. Recarga la página para ver tu lista.";
  if (!anterior) return yaNoExiste;

  // Primero las variantes: si no se pueden guardar, el producto queda como estaba.
  const errorVariantes = await guardarVariantes(supabase, id, formulario, quitadas);
  if (errorVariantes) return errorVariantes;

  // La regla de acceso solo deja cambiar los productos de la tienda del dueño. Si solo
  // cambiaron las variantes, el producto no se toca: actualizar sin datos no devuelve nada.
  const datos = { ...datosDelProducto(formulario), foto };
  const { data: editado, error } = Object.values(datos).some((dato) => dato !== undefined)
    ? await supabase.from("productos").update(datos).eq("id", id).select("id").maybeSingle()
    : { data: anterior, error: null };
  if (error) return mensajeDe(error);
  // Se mira también al guardar: se pudo quitar en otra pestaña en ese mismo momento.
  if (!editado) return yaNoExiste;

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

// Recibe cómo tiene que quedar, no "lo contrario": una pestaña vieja no debe invertirlo.
export async function cambiarActivo(id: number, activo: boolean) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja cambiar los productos de la tienda del dueño.
  const { error } = await supabase.from("productos").update({ activo }).eq("id", id);
  if (error) throw error;
  refresh();
}

// Para después de un intento que falló: pudo guardarse sin que llegara la respuesta.
// No es router.refresh() porque, sin conexión, cambia el panel por la página de error del navegador.
export async function recargar() {
  const supabase = await clienteSupabase();
  const { data } = await supabase.auth.getClaims();
  // Sin sesión, la página no puede leer la tienda y mostraría "Algo salió mal".
  if (data) refresh();
}

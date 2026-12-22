"use server";

import { refresh, revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { TIPOS_DE_ENVIO } from "@/lib/envio";
import { COOKIE_DEL_INTENTO, enlaceParaAutorizar } from "@/lib/mercadopago";
import { MAXIMO_CENTIMOS, MENSAJE_PRECIO, precioEnCentimos } from "@/lib/precio";
import { MENSAJE_NOMBRE } from "@/lib/producto";
import { numeroDeLaCuenta, pedirSincronizacion, SINCRONIZACIONES, suscribirAvisos, tokenDelRegistro } from "@/lib/meta";
import { clienteAdmin } from "@/lib/supabase/admin";
import { clienteSupabase } from "@/lib/supabase/server";
import { MENSAJE_NOMBRE_VARIANTE, sinVacias, type OpcionEscrita, type VarianteEscrita } from "@/lib/variantes";

// Los descuentos de productos y de categorías tienen las mismas reglas.
const MENSAJE_PORCENTAJE = "El porcentaje de descuento debe ser un número entero entre 1 y 99.";
const MENSAJE_MONTO = "El monto de descuento debe ser mayor a 0, con hasta 2 decimales.";
const MENSAJE_FECHAS = "El descuento no puede terminar antes de empezar. Revisa las fechas.";

// Restricciones de la base de datos (supabase/migrations) y el mensaje que ve el dueño.
const mensajes: Record<string, string> = {
  tiendas_slug_key: "Ese link ya está en uso.",
  tiendas_slug_reservado: "Ese link no está disponible.",
  tiendas_slug_formato: "El link solo puede tener minúsculas sin tildes, números y guiones.",
  tiendas_whatsapp_key:
    "Ese número ya lo usa otra tienda. Si es tuyo, crea tu tienda con otro número y conecta tu WhatsApp: el número pasa a tu tienda.",
  conexiones_whatsapp_waba_id_key: "Esa cuenta de WhatsApp ya está conectada a otra tienda.",
  tiendas_whatsapp_formato:
    "Escribe un celular de 9 dígitos que empiece con 9, o un fijo de 8 con el código de su ciudad.",
  tiendas_dueno_id_key: "Ya tienes una tienda. Recarga la página para verla.",
  productos_nombre_no_vacio: MENSAJE_NOMBRE,
  productos_precio_positivo: MENSAJE_PRECIO,
  productos_descuento_porcentaje_valido: MENSAJE_PORCENTAJE,
  productos_descuento_monto_positivo: MENSAJE_MONTO,
  productos_descuento_fechas_en_orden: MENSAJE_FECHAS,
  categorias_descuento_porcentaje_valido: MENSAJE_PORCENTAJE,
  categorias_descuento_monto_positivo: MENSAJE_MONTO,
  categorias_descuento_fechas_en_orden: MENSAJE_FECHAS,
  variantes_nombre_no_vacio: MENSAJE_NOMBRE_VARIANTE,
  variantes_nombre_unico: "Hay dos variantes o subvariantes con el mismo nombre en el mismo nivel.",
  variantes_precio_positivo: MENSAJE_PRECIO,
  variantes_ya_no_existe: "Una variante ya no existe. Recarga la página para ver tu lista.",
  categorias_nombre_no_vacio: "Escribe el nombre de la categoría.",
  envios_recojo_con_direccion: "Escribe la dirección donde se recoge, o deja de ofrecer el recojo.",
  envios_direccion_corta: "La dirección para recoger puede tener hasta 300 caracteres.",
  pagos_manuales_datos: "Los datos de pago pueden tener hasta 500 caracteres.",
  categorias_nombre_unico: "Ya tienes una categoría con ese nombre.",
  // Se quitó en otra pestaña mientras el diálogo del producto estaba abierto.
  productos_categorias_categoria_de_la_tienda: "Una categoría ya no existe. Recarga la página para ver tu lista.",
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
    ...datosDelDescuento(formulario),
  };
}

// El descuento de los campos de CamposDescuento, como sus columnas. Nada si no llegó: al editar un
// producto no llega si no cambió.
function datosDelDescuento(formulario: FormData) {
  const texto = (campo: string) => formulario.get(campo)?.toString();
  // "descuento" es lo que eligió: "" (sin descuento), "porcentaje" o "monto". La otra columna queda en null.
  const descuento = texto("descuento");
  if (descuento === undefined) return {};
  // Lo que no es un entero de hasta 2 cifras, o un monto con hasta 2 decimales, va como 0: lo rechaza
  // la regla de la base, con su mensaje.
  const porcentaje = texto("descuento_porcentaje")?.trim() ?? "";
  return {
    descuento_porcentaje: descuento === "porcentaje" ? (/^\d{1,2}$/.test(porcentaje) ? Number(porcentaje) : 0) : null,
    descuento_centimos: descuento === "monto" ? (precioEnCentimos(texto("descuento_monto") ?? "") ?? 0) : null,
    // Sin descuento no hay fechas. Una fecha vacía es que no tiene.
    descuento_desde: (descuento && texto("descuento_desde")) || null,
    descuento_hasta: (descuento && texto("descuento_hasta")) || null,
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

// Las categorías marcadas. Va también un valor vacío, para que lleguen al desmarcar todas.
const categoriasDe = (formulario: FormData) => formulario.getAll("categorias").filter(Boolean).map(Number);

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
    categorias: categoriasDe(formulario),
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

  // Todo junto, en una transacción (editar_producto en supabase/migrations): si algo no se puede
  // guardar, el producto, sus variantes y sus categorías quedan como estaban. Al editar llegan
  // solo los campos, las variantes y las categorías que cambiaron. La regla de acceso solo deja
  // cambiar los productos de la tienda del dueño.
  const { data: editado, error } = await supabase.rpc("editar_producto", {
    en_producto: id,
    datos: { ...datosDelProducto(formulario), foto },
    variantes: variantesDe(formulario),
    quitadas,
    categorias: formulario.has("categorias") ? categoriasDe(formulario) : null,
  });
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

// Devuelve el mensaje de error que ve el dueño y lo que escribió (React vacía el formulario
// al terminar), o null si la guardó.
export async function agregarCategoria(_estado: unknown, formulario: FormData) {
  const nombre = String(formulario.get("nombre"));
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja agregar categorías a la tienda del dueño.
  const { error } = await supabase
    .from("categorias")
    .insert({ tienda_id: Number(formulario.get("tienda_id")), nombre: nombre.trim() });
  if (error) return { mensaje: mensajeDe(error), nombre };
  refresh();
  return null;
}

// Devuelve el mensaje de error que ve el dueño y lo que escribió, o null si la renombró.
export async function renombrarCategoria(id: number, formulario: FormData) {
  const nombre = String(formulario.get("nombre"));
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja renombrar las categorías de la tienda del dueño.
  const { error } = await supabase.from("categorias").update({ nombre: nombre.trim() }).eq("id", id);
  if (error) return { mensaje: mensajeDe(error), nombre };
  refresh();
  return null;
}

// Devuelve el mensaje de error que ve el dueño, o null si guardó el descuento de la categoría.
export async function descuentoDeCategoria(id: number, formulario: FormData) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja cambiar las categorías de la tienda del dueño.
  const { error } = await supabase.from("categorias").update(datosDelDescuento(formulario)).eq("id", id);
  if (error) return mensajeDe(error);
  refresh();
  return null;
}

export async function quitarCategoria(id: number) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja quitar las categorías de la tienda del dueño. Sus productos
  // siguen: se borran solo las uniones.
  const { error } = await supabase.from("categorias").delete().eq("id", id);
  if (error) throw error;
  refresh();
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

// Guarda los envíos que ofrece la tienda, todos juntos. Devuelve si se guardó, o el mensaje de error y lo
// que escribió el dueño: React vacía el formulario al terminar.
export async function guardarEnvio(_estado: unknown, formulario: FormData) {
  const escrito = Object.fromEntries([...formulario].map(([nombre, valor]) => [nombre, String(valor)]));
  const envios = [];
  for (const { tipo, nombre } of TIPOS_DE_ENVIO) {
    if (!escrito[`${tipo}_ofrece`]) continue;
    // Vacío, es sin costo.
    const texto = (escrito[`${tipo}_costo`] ?? "").trim();
    const costo = texto ? precioEnCentimos(texto) : 0;
    if (costo === null) return { mensaje: `El costo de ${nombre} debe ser un número con hasta 2 decimales.`, escrito };
    if (costo > MAXIMO_CENTIMOS) return { mensaje: `El costo de ${nombre} es demasiado alto.`, escrito };
    envios.push({ tipo, costo_centimos: costo, se_suma: Boolean(escrito[`${tipo}_se_suma`]), direccion: escrito[`${tipo}_direccion`] });
  }
  const supabase = await clienteSupabase();
  const { error } = await supabase.rpc("guardar_envios", { envios });
  if (error) {
    // Sin sesión, Postgres responde que no hay permiso (42501).
    const mensaje =
      error.code === "42501"
        ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
        : mensajeDe(error);
    return { mensaje, escrito };
  }
  refresh();
  return { guardado: true };
}

export async function cambiarEstado(id: number, estado: string) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja cambiar los pedidos de la tienda del dueño, y la base solo acepta los estados
  // de pedidos_estado.
  const { error } = await supabase.from("pedidos").update({ estado }).eq("id", id);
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

// Al terminar el registro de Meta: conecta el número de la app WhatsApp Business del dueño a su tienda.
// La tienda es la de la sesión, nunca una que mande el navegador. Devuelve el mensaje de error, o null.
export async function conectarWhatsapp(codigo: string, wabaId: string) {
  // El id va en la dirección de la API de Meta: solo dígitos, como todos los ids de Meta.
  if (typeof codigo !== "string" || typeof wabaId !== "string" || !/^\d+$/.test(wabaId)) {
    throw new Error("El registro de Meta no mandó un código y una cuenta válidos.");
  }
  const tienda = await tiendaDeLaSesion();

  let token: string, numero: { id: string; display_phone_number: string };
  try {
    token = await tokenDelRegistro(codigo);
    numero = await numeroDeLaCuenta(wabaId, token);
  } catch (falla) {
    console.error(falla);
    // El código del registro vale una sola vez.
    return "Meta no pudo conectar tu WhatsApp. Vuelve a conectarlo desde el principio.";
  }

  // Se guarda antes de suscribir y sincronizar: si la base rechaza el número, Meta no manda sus chats.
  const { error } = await clienteAdmin().rpc("conectar_whatsapp", {
    en_tienda: tienda.id,
    waba_id: wabaId,
    numero_id: numero.id,
    // Meta lo muestra con espacios: "+51 987 654 321".
    whatsapp: `+${numero.display_phone_number.replace(/\D/g, "")}`,
    token,
  });
  if (error) {
    // El mensaje de la regla de formato es para el número que escribe el dueño: aquí lo eligió en Meta.
    return error.message.includes('"tiendas_whatsapp_formato"')
      ? "Solo se pueden conectar números de Perú. Conecta el número de Perú que usas en tu app WhatsApp Business."
      : mensajeDe(error);
  }
  // Si Meta falla aquí, el panel muestra "Falta terminar" en lugar de este diálogo.
  await terminarEnMeta(tienda.id, { waba_id: wabaId, numero_id: numero.id, sincronizadas: [] }, token);
  refresh();
  return null;
}

// "Terminar la conexión": lo que faltó después de guardarla, con el token guardado.
export async function terminarConexion() {
  const tienda = await tiendaDeLaSesion();
  const admin = clienteAdmin();
  const [{ data: conexion, error }, { data: token, error: errorDelToken }] = await Promise.all([
    admin
      .from("conexiones_whatsapp")
      .select("waba_id, numero_id, sincronizadas")
      .eq("tienda_id", tienda.id)
      .eq("estado", "pendiente")
      .maybeSingle(),
    admin.rpc("token_de_whatsapp", { en_tienda: tienda.id }),
  ]);
  if (error) throw error;
  if (errorDelToken) throw errorDelToken;
  // Ya terminó en otra pestaña, o Meta la desconectó.
  if (!conexion) {
    refresh();
    return null;
  }
  const terminada = await terminarEnMeta(tienda.id, conexion, token);
  refresh();
  return terminada ? null : "Meta no pudo terminar la conexión. Intenta de nuevo en unos minutos.";
}

// La regla de acceso solo deja ver la tienda del dueño con sesión.
async function tiendaDeLaSesion() {
  const supabase = await clienteSupabase();
  const { data, error } = await supabase.from("tiendas").select("id").single();
  if (error) throw error;
  return data;
}

// Suscribe los avisos y pide las sincronizaciones que faltan; si Meta hace todo, la deja conectada.
// Devuelve si terminó.
async function terminarEnMeta(
  tiendaId: number,
  { waba_id, numero_id, sincronizadas }: { waba_id: string; numero_id: string; sincronizadas: string[] },
  token: string,
) {
  const admin = clienteAdmin();
  const guardar = async (cambio: object) => {
    const { error } = await admin
      .from("conexiones_whatsapp")
      .update(cambio)
      .eq("tienda_id", tiendaId)
      // Si Meta la desconectó mientras tanto, queda desconectada.
      .eq("estado", "pendiente");
    if (error) throw error;
  };
  try {
    await suscribirAvisos(waba_id, token);
  } catch (falla) {
    console.error(falla);
    return false;
  }
  for (const tipo of SINCRONIZACIONES.filter((tipo) => !sincronizadas.includes(tipo))) {
    try {
      await pedirSincronizacion(numero_id, token, tipo);
    } catch (falla) {
      console.error(falla);
      return false;
    }
    // Apenas Meta la acepta: no la acepta dos veces.
    sincronizadas = [...sincronizadas, tipo];
    await guardar({ sincronizadas });
  }
  await guardar({ estado: "conectado" });
  return true;
}

// Lleva al dueño a Mercado Pago para que autorice a la plataforma. Vuelve a /api/mercadopago/vuelta.
export async function conectarMercadoPago() {
  const intento = crypto.randomUUID();
  // Una acción del servidor siempre trae el origin: Next lo compara con el host.
  const origen = (await headers()).get("origin");
  (await cookies()).set(COOKIE_DEL_INTENTO, intento, {
    httpOnly: true,
    // Lax: el navegador la manda cuando Mercado Pago lo trae de vuelta.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/mercadopago",
    // Lo que dura el código de Mercado Pago.
    maxAge: 600,
  });
  redirect(enlaceParaAutorizar(intento, `${origen}/api/mercadopago/vuelta`));
}

// Los datos de pago manual de la tienda, como los escribe el dueño. Vacíos, deja de ofrecerlo.
export async function guardarPagoManual(_estado: unknown, formulario: FormData) {
  const datos = String(formulario.get("datos") ?? "");
  const supabase = await clienteSupabase();
  const { error } = await supabase.rpc("guardar_pago_manual", { datos });
  if (error) {
    // Sin sesión, Postgres responde que no hay permiso (42501).
    const mensaje =
      error.code === "42501"
        ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
        : mensajeDe(error);
    return { mensaje, datos };
  }
  refresh();
  return { guardado: true as const };
}

export async function guardarModoDelChat(_estado: unknown, formulario: FormData) {
  const modo = String(formulario.get("modo") ?? "");
  const supabase = await clienteSupabase();
  const { error } = await supabase.rpc("guardar_modo_del_chat", { modo });
  if (error) {
    // Sin sesión, Postgres responde que no hay permiso (42501).
    const mensaje =
      error.code === "42501"
        ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
        : mensajeDe(error);
    return { mensaje, modo };
  }
  refresh();
  return { guardado: true as const };
}

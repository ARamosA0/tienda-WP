"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { crearPago } from "@/lib/mercadopago";
import { enviarMensaje } from "@/lib/meta";
import { totalAPagar } from "@/lib/pedido";
import { soles } from "@/lib/precio";
import { clienteAdmin } from "@/lib/supabase/admin";

const DATOS_RECIBIDOS = "Recibimos tus datos. Te escribimos pronto por aquí para coordinar el pago.";

// Las restricciones de la base que puede romper lo que escribe el cliente.
const MENSAJES: Record<string, string> = {
  pedidos_datos_nombre: "Escribe tu nombre completo, de hasta 100 caracteres.",
  pedidos_datos_documento:
    "Revisa tu documento: el DNI tiene 8 números, y el carnet de extranjería, de 8 a 12 letras o números.",
  pedidos_datos_direccion: "Escribe la dirección de entrega, de hasta 300 caracteres.",
  pedidos_datos_agencia: "Escribe la agencia por la que te enviamos, de hasta 100 caracteres.",
  pedidos_datos_ciudad: "Escribe la ciudad de destino, de hasta 100 caracteres.",
};

export type Escrito = Record<
  "nombre" | "documento_tipo" | "documento" | "direccion" | "agencia" | "ciudad" | "forma_de_pago",
  string
>;

// El cliente no tiene sesión: el enlace secreto de su pedido es lo que lo deja guardar.
export async function guardarDatos(
  _estado: unknown,
  formulario: FormData,
): Promise<{ mensaje: string; escrito: Escrito } | null> {
  const texto = (campo: string) => String(formulario.get(campo) ?? "");
  const escrito: Escrito = {
    nombre: texto("nombre"),
    documento_tipo: texto("documento_tipo"),
    documento: texto("documento"),
    direccion: texto("direccion"),
    agencia: texto("agencia"),
    ciudad: texto("ciudad"),
    // Solo si la tienda ofrece las dos: guardar_datos_del_cliente decide con lo que ofrece.
    forma_de_pago: texto("forma_de_pago"),
  };
  const admin = clienteAdmin();
  const { data: guardado, error } = await admin.rpc("guardar_datos_del_cliente", {
    enlace_del_pedido: texto("enlace"),
    ...escrito,
  });
  if (error) {
    // Postgres nombra la restricción entre comillas en el mensaje de error.
    const restriccion = Object.keys(MENSAJES).find((nombre) => error.message.includes(`"${nombre}"`));
    if (!restriccion) throw error;
    return { mensaje: MENSAJES[restriccion], escrito };
  }
  // Una acción del servidor siempre trae el origin: Next lo compara con el host.
  if (guardado) await confirmarEnElChat(guardado, texto("enlace"), (await headers()).get("origin")!);
  refresh();
  return null;
}

// Los datos ya quedaron guardados: si el mensaje no sale, queda en el log, y la página igual le dice al cliente
// que los recibimos.
// forma: la forma de pago del pedido, que decidió guardar_datos_del_cliente.
type Destino = { tienda_id: number; telefono: string | null; cliente: string; forma: "mercado_pago" | "manual" | null };

async function confirmarEnElChat(destino: Destino, enlace: string, origen: string) {
  try {
    await mandarConfirmacion(destino, enlace, origen);
  } catch (falla) {
    console.error(falla);
  }
}

async function mandarConfirmacion({ tienda_id, telefono, cliente, forma }: Destino, enlace: string, origen: string) {
  const admin = clienteAdmin();
  const { data: conexion, error } = await admin
    .from("conexiones_whatsapp")
    .select("numero_id")
    .eq("tienda_id", tienda_id)
    .eq("estado", "conectado")
    .maybeSingle();
  if (error) throw error;
  // Sin su WhatsApp conectado, la plataforma ya no le escribe al cliente por la tienda.
  if (!conexion) return;
  const { data: token, error: errorDelToken } = await admin.rpc("token_de_whatsapp", { en_tienda: tienda_id });
  if (errorDelToken) throw errorDelToken;
  // Sin su número, el cliente usa un nombre de usuario: queda su id de usuario.
  const para = telefono ? { to: telefono } : { recipient: cliente };
  const mensaje = (forma && (await mensajeDePago(forma, tienda_id, enlace, origen))) ?? texto(DATOS_RECIBIDOS);
  await enviarMensaje(conexion.numero_id, token, para, mensaje);
}

const texto = (body: string) => ({ type: "text", text: { body } });

// Cómo pagar el pedido: el botón de Mercado Pago, o los datos del pago manual. null si ya no se puede (Mercado
// Pago falla, o el dueño quitó esa forma de pago): el dueño coordina el pago por el chat.
async function mensajeDePago(forma: "mercado_pago" | "manual", tiendaId: number, enlace: string, origen: string) {
  const admin = clienteAdmin();
  const { data: pedido, error: errorDelPedido } = await admin
    .from("pedidos")
    .select(
      "id, creado_en, total_centimos, envio_tipo, envio_centimos, envio_se_suma, lineas_de_pedido (orden, nombre, cantidad, precio_centimos)",
    )
    .eq("enlace", enlace)
    .order("orden", { referencedTable: "lineas_de_pedido" })
    .single();
  if (errorDelPedido) throw errorDelPedido;
  const total = soles(totalAPagar(pedido));

  if (forma === "manual") {
    const { data: pago, error } = await admin.from("pagos_manuales").select("datos").eq("tienda_id", tiendaId).maybeSingle();
    if (error) throw error;
    if (!pago) return null;
    return texto(
      `Recibimos tus datos. Total a pagar: ${total}. Paga con estos datos:\n\n${pago.datos}\n\nDespués, envía por aquí la foto o el PDF de tu comprobante.`,
    );
  }

  const { data: token, error } = await admin.rpc("token_de_mercado_pago", { en_tienda: tiendaId });
  if (error) throw error;
  if (!token) return null;
  let url: string;
  try {
    // El aviso del pago trae el pedido en la dirección: así se sabe con qué token leer el pago.
    url = await crearPago(token, pedido, `${origen}/api/mercadopago?pedido=${pedido.id}`);
  } catch (falla) {
    console.error(falla);
    return null;
  }
  return {
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: { text: `Recibimos tus datos. Total a pagar: ${total}. Toca el botón para pagar con Mercado Pago.` },
      action: { name: "cta_url", parameters: { display_text: "Pagar", url } },
    },
  };
}

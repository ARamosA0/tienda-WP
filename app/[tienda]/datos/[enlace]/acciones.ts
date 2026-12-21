"use server";

import { refresh } from "next/cache";
import { enviarMensaje } from "@/lib/meta";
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

export type Escrito = Record<"nombre" | "documento_tipo" | "documento" | "direccion" | "agencia" | "ciudad", string>;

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
  if (guardado) await confirmarEnElChat(guardado);
  refresh();
  return null;
}

// Los datos ya quedaron guardados: si el mensaje no sale, queda en el log, y la página igual le dice al cliente
// que los recibimos.
async function confirmarEnElChat(destino: { tienda_id: number; telefono: string | null; cliente: string }) {
  try {
    await mandarConfirmacion(destino);
  } catch (falla) {
    console.error(falla);
  }
}

async function mandarConfirmacion({ tienda_id, telefono, cliente }: { tienda_id: number; telefono: string | null; cliente: string }) {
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
  await enviarMensaje(conexion.numero_id, token, para, { type: "text", text: { body: DATOS_RECIBIDOS } });
}

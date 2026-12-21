import type { NextRequest } from "next/server";
import { INICIO_DEL_CARRITO } from "@/lib/carrito";
import { firmaValida } from "@/lib/firma";
import { enviarTexto } from "@/lib/meta";
import { clienteAdmin } from "@/lib/supabase/admin";

// Avisos de Meta (webhooks) para los números de WhatsApp conectados.

// Al configurar esta dirección en la app de Meta, Meta pide que le devolvamos su challenge.
export function GET(request: NextRequest) {
  const parametros = request.nextUrl.searchParams;
  if (
    parametros.get("hub.mode") !== "subscribe" ||
    parametros.get("hub.verify_token") !== process.env.META_VERIFY_TOKEN
  ) {
    return new Response(null, { status: 403 });
  }
  return new Response(parametros.get("hub.challenge"));
}

// Cada aviso viene firmado con el secreto de la app. Sin una firma válida no se lee nada.
export async function POST(request: Request) {
  const cuerpo = Buffer.from(await request.arrayBuffer());
  if (!firmaValida(cuerpo, request.headers.get("x-hub-signature-256"), process.env.META_APP_SECRET!)) {
    return new Response(null, { status: 401 });
  }
  const aviso = JSON.parse(cuerpo.toString());
  for (const entrada of aviso.entry ?? []) {
    for (const { field, value } of entrada.changes ?? []) {
      if (field === "messages") await responderCarritos(value);
      const estado = field === "account_update" && ESTADOS.get(value?.event);
      if (!estado) continue;
      // PARTNER_REMOVED trae la cuenta en waba_info, y su entrada.id es el portafolio. En los otros, entrada.id
      // es la cuenta.
      let cambio = clienteAdmin()
        .from("conexiones_whatsapp")
        .update({ estado })
        .eq("waba_id", String(value.waba_info?.waba_id ?? entrada.id))
        // Meta reintenta los avisos que no llegaron: uno de antes de la última conexión no cuenta.
        .lt("conectada_en", new Date((entrada.time ?? Date.now() / 1000) * 1000).toISOString());
      // La reconexión es después de un cambio de teléfono: no termina una conexión pendiente.
      if (estado === "conectado") cambio = cambio.eq("estado", "desconectado");
      const { error } = await cambio;
      if (error) throw error;
    }
  }
  return new Response(null);
}

type Mensaje = { id: string; from?: string; from_user_id: string; type: string; text?: { body?: string } };

// Responde a los clientes que mandaron su carrito al número de una tienda. Los demás mensajes los contesta
// el dueño desde su app.
async function responderCarritos(value: { metadata?: { phone_number_id?: string }; messages?: Mensaje[] }) {
  const carritos = (value.messages ?? []).filter(
    (mensaje) => mensaje.type === "text" && mensaje.text?.body?.split("\n")[0] === INICIO_DEL_CARRITO,
  );
  if (!carritos.length) return;
  const admin = clienteAdmin();
  const numeroId = String(value.metadata?.phone_number_id);
  const { data: conexion, error } = await admin
    .from("conexiones_whatsapp")
    .select("tienda_id")
    .eq("numero_id", numeroId)
    // Pendiente, Meta todavía no terminó de conectarla. Desconectada, el dueño ya no la usa con la plataforma.
    .eq("estado", "conectado")
    .maybeSingle();
  if (error) throw error;
  if (!conexion) return;
  const { data: token, error: errorDelToken } = await admin.rpc("token_de_whatsapp", { en_tienda: conexion.tienda_id });
  if (errorDelToken) throw errorDelToken;
  for (const mensaje of carritos) {
    // Meta puede mandar el mismo aviso más de una vez: se responde una sola.
    const { error: errorAlGuardar } = await admin
      .from("respuestas_automaticas")
      .insert({ mensaje_id: String(mensaje.id), tienda_id: conexion.tienda_id });
    if (errorAlGuardar?.code === "23505") continue;
    if (errorAlGuardar) throw errorAlGuardar;
    try {
      // Si el cliente usa un nombre de usuario, Meta puede no mandar su número: queda su id de usuario.
      const para = mensaje.from ? { to: mensaje.from } : { recipient: mensaje.from_user_id };
      await enviarTexto(numeroId, token, para, RESPUESTA);
    } catch (falla) {
      // Sin el id guardado, se responde cuando Meta reintente el aviso: lo reintenta si la ruta da error.
      const { error } = await admin.from("respuestas_automaticas").delete().eq("mensaje_id", String(mensaje.id));
      if (error) console.error(error);
      throw falla;
    }
  }
}

const RESPUESTA = "¡Gracias! Recibimos tu pedido. Te escribimos pronto por aquí para coordinar el envío y el pago.";

const ESTADOS = new Map([
  // El dueño se desconectó desde su app WhatsApp Business.
  ["PARTNER_REMOVED", "desconectado"],
  // Por un cambio de teléfono: Meta la reconecta sola en unos minutos.
  ["ACCOUNT_OFFBOARDED", "desconectado"],
  ["ACCOUNT_RECONNECTED", "conectado"],
]);

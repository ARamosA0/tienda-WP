import type { NextRequest } from "next/server";
import { firmaValida } from "@/lib/firma";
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

const ESTADOS = new Map([
  // El dueño se desconectó desde su app WhatsApp Business.
  ["PARTNER_REMOVED", "desconectado"],
  // Por un cambio de teléfono: Meta la reconecta sola en unos minutos.
  ["ACCOUNT_OFFBOARDED", "desconectado"],
  ["ACCOUNT_RECONNECTED", "conectado"],
]);

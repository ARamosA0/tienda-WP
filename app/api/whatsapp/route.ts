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
      // El dueño se desconectó desde su app WhatsApp Business. entrada.id es su portafolio, no la cuenta.
      if (field === "account_update" && value?.event === "PARTNER_REMOVED") {
        const { error } = await clienteAdmin()
          .from("conexiones_whatsapp")
          .update({ estado: "desconectado" })
          .eq("waba_id", String(value.waba_info?.waba_id));
        if (error) throw error;
      }
    }
  }
  return new Response(null);
}

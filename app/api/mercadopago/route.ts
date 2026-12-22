import type { NextRequest } from "next/server";
import { pagoDe } from "@/lib/mercadopago";
import { totalAPagar } from "@/lib/pedido";
import { clienteAdmin } from "@/lib/supabase/admin";

// Avisos de Mercado Pago de los pagos que crea el chat (crearPago), con el pedido en la dirección. Con un error,
// Mercado Pago reintenta el aviso cada 15 minutos.
export async function POST(request: NextRequest) {
  const aviso = await request.json().catch(() => null);
  const pedidoId = Number(request.nextUrl.searchParams.get("pedido"));
  const pagoId = aviso?.type === "payment" ? String(aviso.data?.id ?? "") : "";
  // Otros temas, o un aviso que no es de un pago del chat: no hay nada que hacer.
  if (!Number.isSafeInteger(pedidoId) || !pedidoId || !pagoId) return new Response(null, { status: 200 });

  const admin = clienteAdmin();
  const { data: pedido, error } = await admin
    .from("pedidos")
    .select("id, tienda_id, total_centimos, envio_centimos, envio_se_suma")
    .eq("id", pedidoId)
    .maybeSingle();
  if (error) throw error;
  if (!pedido) return new Response(null, { status: 200 });
  const { data: token, error: errorDelToken } = await admin.rpc("token_de_mercado_pago", { en_tienda: pedido.tienda_id });
  if (errorDelToken) throw errorDelToken;
  if (!token) return new Response(null, { status: 200 });

  // No se cree en el aviso (su firma no está documentada): el pago se le pide a Mercado Pago, con el token del
  // dueño. Vale si está aprobado y es de este pedido, en soles y por su total.
  const pago = await pagoDe(token, pagoId);
  // Por ejemplo, el dueño conectó otra cuenta después de que el chat mandó el botón (13c del backlog).
  if (!pago) console.error(`El pago ${pagoId} del pedido ${pedido.id} no es de la cuenta de Mercado Pago conectada`);
  const valido =
    pago?.status === "approved" &&
    pago.external_reference === String(pedido.id) &&
    pago.currency_id === "PEN" &&
    Math.round(Number(pago.transaction_amount) * 100) === totalAPagar(pedido);
  if (valido) {
    // Si llega después de cancelarlo, el dinero ya está en la cuenta del dueño. Si el dueño ya lo pasó a Por
    // enviar, Enviado o Entregado, no vuelve atrás.
    const { error: errorAlMarcar } = await admin
      .from("pedidos")
      .update({ estado: "pagado", pago_id: pagoId })
      .eq("id", pedido.id)
      .in("estado", ["reservado", "falta_pago", "cancelado"]);
    if (errorAlMarcar) throw errorAlMarcar;
  }
  return new Response(null, { status: 200 });
}

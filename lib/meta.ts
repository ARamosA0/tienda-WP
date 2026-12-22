import "server-only";

// La API de Meta para conectar el WhatsApp de una tienda. En las pruebas, META_GRAPH_URL apunta a un
// Meta falso (e2e/meta-falso.ts). || y no ??: vacía, la dirección del error llevaría el secreto de la app.
const API = process.env.META_GRAPH_URL || "https://graph.facebook.com/v27.0";

async function llamar(ruta: string, { token, cuerpo }: { token?: string; cuerpo?: object } = {}) {
  const respuesta = await fetch(`${API}${ruta}`, {
    method: cuerpo ? "POST" : "GET",
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(cuerpo && { "content-type": "application/json" }),
    },
    body: cuerpo && JSON.stringify(cuerpo),
    // Antes del minuto en que se retoma una respuesta automática que quedó a medias (tomar_respuesta_automatica).
    signal: AbortSignal.timeout(10_000),
  });
  const datos = await respuesta.json();
  // Sin la consulta en el mensaje: lleva el secreto de la app.
  const mensaje = `Meta respondió ${respuesta.status} a ${ruta.split("?")[0]}: ${datos.error?.message}`;
  if (!respuesta.ok) throw Object.assign(new Error(mensaje), { codigo: datos.error?.code as number | undefined });
  return datos;
}

// Los errores que Meta pide reintentar (cloud-api/support/error-codes y graph-api/guides/error-handling). Los
// demás se corrigen, no se reintentan. Sin código (se cortó, o Meta no respondió), se reintenta.
const PASAJEROS = new Set([1, 2, 4, 17, 341, 368, 80007, 130429, 131000, 131016, 131056, 133015]);
export function esPasajero(falla: unknown) {
  const codigo = (falla as { codigo?: number } | null)?.codigo;
  return codigo === undefined || PASAJEROS.has(codigo);
}

// El código del registro de Meta, que vale 5 minutos, por el token de la tienda.
export async function tokenDelRegistro(codigo: string): Promise<string> {
  const consulta = new URLSearchParams({
    client_id: process.env.NEXT_PUBLIC_META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    code: codigo,
  });
  return (await llamar(`/oauth/access_token?${consulta}`)).access_token;
}

type Numero = { id: string; display_phone_number: string; is_on_biz_app?: boolean };

// El número de la app WhatsApp Business del dueño. La cuenta puede tener otros, que no están en la app.
export async function numeroDeLaCuenta(wabaId: string, token: string) {
  const { data } = await llamar(`/${wabaId}/phone_numbers?fields=id,display_phone_number,is_on_biz_app`, { token });
  const deLaApp = ((data ?? []) as Numero[]).filter((numero) => numero.is_on_biz_app);
  // Con varios no se sabe cuál eligió el dueño en el registro.
  if (deLaApp.length !== 1) throw new Error(`La cuenta ${wabaId} tiene ${deLaApp.length} números de la app`);
  return deLaApp[0];
}

// Para que los avisos de la cuenta lleguen a /api/whatsapp. Se puede repetir.
export const suscribirAvisos = (wabaId: string, token: string) =>
  llamar(`/${wabaId}/subscribed_apps`, { token, cuerpo: {} });

// Con coexistencia, Meta exige pedir los contactos y el historial de chats dentro de las 24 horas de
// conectar; si no, desconecta el número. Acepta cada una una sola vez. Llegan como avisos, y la plataforma
// no los guarda.
export const SINCRONIZACIONES = ["smb_app_state_sync", "history"] as const;
export const pedirSincronizacion = (numeroId: string, token: string, tipo: (typeof SINCRONIZACIONES)[number]) =>
  llamar(`/${numeroId}/smb_app_data`, { token, cuerpo: { messaging_product: "whatsapp", sync_type: tipo } });

// Un mensaje para un cliente, desde el número de la tienda: un texto ({ type: "text", text }) o con botones
// ({ type: "interactive", interactive }). Meta solo lo entrega dentro de las 24 horas desde el último mensaje
// del cliente. para: su número (to), o su id de usuario (recipient).
export const enviarMensaje = (
  numeroId: string,
  token: string,
  para: { to: string } | { recipient: string },
  mensaje: { type: string; [campo: string]: unknown },
) =>
  llamar(`/${numeroId}/messages`, {
    token,
    cuerpo: { messaging_product: "whatsapp", recipient_type: "individual", ...para, ...mensaje },
  });

// Un archivo que mandó el cliente (una foto o un documento), con el token de la tienda. La dirección que da
// Meta dura 5 minutos, y el id del aviso, 7 días.
export async function descargarMedio(medioId: string, numeroId: string, token: string) {
  const { url } = await llamar(`/${encodeURIComponent(medioId)}?phone_number_id=${numeroId}`, { token });
  const respuesta = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  // Sin código: se reintenta (esPasajero).
  if (!respuesta.ok) throw new Error(`Meta respondió ${respuesta.status} al descargar el medio ${medioId}`);
  return new Uint8Array(await respuesta.arrayBuffer());
}

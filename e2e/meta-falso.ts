import { createServer } from "node:http";

// Meta falso para las pruebas (META_GRAPH_URL): responde como la API de Meta y guarda lo que recibe.
// Cada prueba registra su escenario con un código de registro propio, así las pruebas en paralelo no
// se mezclan. falla: la llamada que responde con un error ("codigo", "numero", "suscripcion", "mensaje", o
// la sincronización: "smb_app_state_sync" o "history"). "mensaje" es un error que Meta pide reintentar, y
// "mensaje permanente", uno que no (pasaron 24 horas). Con "lento", el envío de un mensaje tarda 2 segundos. Con
// "medio", falla pedir la dirección de un archivo, y con "medio permanente", con un error que no se arregla
// reintentando. medios: los archivos que mandó el cliente, por id. perdido: su descarga responde 404.
type Medio = { mime_type: string; base64?: string; bytes?: number; perdido?: boolean };
type Escenario = {
  codigo: string;
  waba: string;
  numeroId: string;
  telefono: string;
  falla?: string;
  medios?: Record<string, Medio>;
};
const escenarios = new Map<string, Escenario>();
const llamadas = new Map<string, object[]>();
// Como Meta: cada sincronización se acepta una sola vez por número.
const sincronizadas = new Set<string>();
const ERROR = { error: { message: "Error de prueba", type: "OAuthException", code: 100 } };

createServer(async (pedido, respuesta) => {
  const url = new URL(pedido.url!, "http://localhost");
  let cuerpo = "";
  for await (const parte of pedido) cuerpo += parte;
  const responder = (estado: number, datos: unknown) => {
    respuesta.writeHead(estado, { "content-type": "application/json" });
    respuesta.end(JSON.stringify(datos));
  };

  // Para las pruebas.
  if (url.pathname === "/salud") return responder(200, {});
  if (url.pathname === "/escenario") {
    const escenario: Escenario = JSON.parse(cuerpo);
    escenarios.set(escenario.codigo, escenario);
    // Otra vez con el mismo código (fallaDeMeta): cambia la falla y conserva lo que recibió.
    if (!llamadas.has(escenario.codigo)) llamadas.set(escenario.codigo, []);
    return responder(200, {});
  }
  if (url.pathname === "/llamadas") return responder(200, llamadas.get(url.searchParams.get("codigo")!) ?? []);

  // La API de Meta. El token que entrega es "token-de-<código>": así se sabe de qué escenario es.
  const token = pedido.headers.authorization?.replace(/^Bearer /, "");
  const codigo = url.pathname === "/oauth/access_token" ? url.searchParams.get("code") : token?.replace(/^token-de-/, "");
  const escenario = escenarios.get(codigo ?? "");
  if (!escenario) return responder(400, { error: { message: "Invalid OAuth access token.", code: 190 } });
  llamadas.get(escenario.codigo)!.push({
    metodo: pedido.method,
    ruta: url.pathname,
    parametros: Object.fromEntries(url.searchParams),
    ...(token && { token }),
    ...(cuerpo && { cuerpo: JSON.parse(cuerpo) }),
  });

  const llamada = `${pedido.method} ${url.pathname}`;
  if (llamada === "GET /oauth/access_token") {
    const deLaApp =
      url.searchParams.get("client_id") === process.env.NEXT_PUBLIC_META_APP_ID &&
      url.searchParams.get("client_secret") === process.env.META_APP_SECRET;
    if (escenario.falla === "codigo" || !deLaApp) return responder(400, ERROR);
    return responder(200, { access_token: `token-de-${escenario.codigo}`, token_type: "bearer" });
  }
  if (llamada === `GET /${escenario.waba}/phone_numbers`) {
    if (escenario.falla === "numero") return responder(400, ERROR);
    // La cuenta también tiene un número que no está en la app WhatsApp Business: uno de prueba de Meta.
    const otro = { id: `${escenario.numeroId}9`, display_phone_number: "+1 555-010-0199", is_on_biz_app: false };
    const deLaApp = { id: escenario.numeroId, display_phone_number: escenario.telefono, is_on_biz_app: true };
    return responder(200, { data: [otro, deLaApp] });
  }
  if (llamada === `POST /${escenario.waba}/subscribed_apps`) {
    return escenario.falla === "suscripcion" ? responder(400, ERROR) : responder(200, { success: true });
  }
  if (llamada === `POST /${escenario.numeroId}/smb_app_data`) {
    const tipo = JSON.parse(cuerpo).sync_type;
    if (escenario.falla === tipo) return responder(400, ERROR);
    const clave = `${escenario.numeroId} ${tipo}`;
    if (sincronizadas.has(clave)) return responder(400, { error: { message: "Sync already performed", code: 100 } });
    sincronizadas.add(clave);
    return responder(200, { success: true });
  }
  if (llamada === `POST /${escenario.numeroId}/messages`) {
    if (escenario.falla === "mensaje") return responder(500, { error: { message: "Error de prueba", code: 131000 } });
    if (escenario.falla === "mensaje permanente") {
      return responder(400, { error: { message: "Re-engagement message", code: 131047 } });
    }
    if (escenario.falla === "lento") await new Promise((listo) => setTimeout(listo, 2000));
    const { to } = JSON.parse(cuerpo);
    return responder(200, {
      messaging_product: "whatsapp",
      contacts: [{ input: to, wa_id: to }],
      messages: [{ id: `wamid.${crypto.randomUUID()}` }],
    });
  }
  // Un archivo del cliente: primero su dirección, que se descarga con el mismo token. bytes: uno de ese tamaño.
  const medio = escenario.medios?.[url.pathname.slice(1)];
  if (pedido.method === "GET" && medio) {
    if (escenario.falla === "medio") return responder(500, { error: { message: "Error de prueba", code: 131000 } });
    if (escenario.falla === "medio permanente") return responder(400, { error: { message: "Invalid parameter", code: 100 } });
    const id = url.pathname.slice(1);
    return responder(200, {
      messaging_product: "whatsapp",
      url: `${process.env.META_GRAPH_URL}/descargas/${id}`,
      mime_type: medio.mime_type,
      file_size: medio.bytes ?? Buffer.from(medio.base64 ?? "", "base64").length,
      id,
    });
  }
  const descarga = escenario.medios?.[url.pathname.replace(/^\/descargas\//, "")];
  if (pedido.method === "GET" && url.pathname.startsWith("/descargas/") && descarga) {
    if (descarga.perdido) return responder(404, ERROR);
    respuesta.writeHead(200, { "content-type": descarga.mime_type });
    return respuesta.end(descarga.bytes ? Buffer.alloc(descarga.bytes) : Buffer.from(descarga.base64!, "base64"));
  }
  responder(404, ERROR);
}).listen(new URL(process.env.META_GRAPH_URL!).port);

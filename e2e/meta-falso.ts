import { createServer } from "node:http";

// Meta falso para las pruebas (META_GRAPH_URL): responde como la API de Meta y guarda lo que recibe.
// Cada prueba registra su escenario con un código de registro propio, así las pruebas en paralelo no
// se mezclan. falla: la llamada que responde con un error.
type Escenario = { codigo: string; waba: string; numeroId: string; telefono: string; falla?: string };
const escenarios = new Map<string, Escenario>();
const llamadas = new Map<string, object[]>();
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
    llamadas.set(escenario.codigo, []);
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
    const numero = { id: escenario.numeroId, display_phone_number: escenario.telefono, verified_name: "Tienda" };
    return responder(200, { data: [numero] });
  }
  if (llamada === `POST /${escenario.waba}/subscribed_apps`) {
    return escenario.falla === "suscripcion" ? responder(400, ERROR) : responder(200, { success: true });
  }
  if (llamada === `POST /${escenario.numeroId}/smb_app_data`) {
    return escenario.falla === "sincronizacion" ? responder(400, ERROR) : responder(200, { success: true });
  }
  responder(404, ERROR);
}).listen(new URL(process.env.META_GRAPH_URL!).port);

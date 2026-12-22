import { createServer } from "node:http";

// Mercado Pago falso para las pruebas (MP_API_URL): responde como su API y guarda lo que recibe. Cada prueba
// registra su escenario con un código de autorización propio, y el token que entrega es "token-mp-<código>":
// así se sabe de qué escenario es cada llamada. falla: la llamada que responde con un error ("preferencia" o
// "pago"). pagos: los pagos que devuelve, por id.
type Escenario = { codigo: string; falla?: string; pagos?: Record<string, object> };
const escenarios = new Map<string, Escenario>();
const llamadas = new Map<string, object[]>();
let preferencias = 0;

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
    // Otra vez con el mismo código: cambia el escenario y conserva lo que recibió.
    if (!llamadas.has(escenario.codigo)) llamadas.set(escenario.codigo, []);
    return responder(200, {});
  }
  if (url.pathname === "/llamadas") return responder(200, llamadas.get(url.searchParams.get("codigo")!) ?? []);

  // La API de Mercado Pago.
  const datos = cuerpo ? JSON.parse(cuerpo) : undefined;
  const token = pedido.headers.authorization?.replace(/^Bearer /, "");
  const codigo = url.pathname === "/oauth/token" ? datos?.code : token?.replace(/^token-mp-/, "");
  const escenario = escenarios.get(codigo ?? "");
  if (!escenario) {
    return url.pathname === "/oauth/token"
      ? responder(400, { error: "invalid_grant", message: "invalid_grant", status: 400 })
      : responder(401, { message: "invalid access token", status: 401 });
  }
  llamadas.get(escenario.codigo)!.push({ metodo: pedido.method, ruta: url.pathname, cuerpo: datos });
  const error = { message: "Error de prueba", status: 500 };

  if (pedido.method === "POST" && url.pathname === "/oauth/token") {
    return responder(200, {
      access_token: `token-mp-${escenario.codigo}`,
      token_type: "Bearer",
      expires_in: 15552000,
      scope: "offline_access read write",
      user_id: 123456789,
      refresh_token: "TG-de-prueba",
      public_key: "APP_USR-de-prueba",
      live_mode: true,
    });
  }
  if (pedido.method === "POST" && url.pathname === "/checkout/preferences") {
    if (escenario.falla === "preferencia") return responder(500, error);
    const id = `pref-${++preferencias}`;
    return responder(201, { id, init_point: `https://www.mercadopago.com.pe/checkout/v1/redirect?pref_id=${id}`, ...datos });
  }
  const pago = /^\/v1\/payments\/([^/]+)$/.exec(url.pathname);
  if (pedido.method === "GET" && pago) {
    if (escenario.falla === "pago") return responder(500, error);
    const encontrado = escenario.pagos?.[pago[1]];
    return encontrado
      ? responder(200, { id: Number(pago[1]), ...encontrado })
      : responder(404, { message: "Payment not found", error: "not_found", status: 404 });
  }
  responder(404, { message: "Ruta desconocida en el Mercado Pago falso", status: 404 });
}).listen(new URL(process.env.MP_API_URL!).port);

import "server-only";
import { nombreDeEnvio, type TipoDeEnvio } from "./envio";

// La API de Mercado Pago, con la cuenta de cada dueño. En las pruebas, MP_API_URL apunta a un Mercado Pago
// falso (e2e/mercadopago-falso.ts).
const API = process.env.MP_API_URL || "https://api.mercadopago.com";

// Al volver de autorizar, Mercado Pago trae el state de este intento en la dirección: se guarda en esta cookie.
export const COOKIE_DEL_INTENTO = "intento_mercado_pago";

// Donde el dueño autoriza a la plataforma a cobrar con su cuenta. La redirect_uri tiene que estar registrada
// en la aplicación de Mercado Pago.
export function enlaceParaAutorizar(state: string, redirectUri: string) {
  const parametros = new URLSearchParams({
    client_id: process.env.MP_CLIENT_ID!,
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: redirectUri,
  });
  return `https://auth.mercadopago.com/authorization?${parametros}`;
}

async function llamar(ruta: string, { token, cuerpo }: { token?: string; cuerpo?: object } = {}) {
  const respuesta = await fetch(`${API}${ruta}`, {
    method: cuerpo ? "POST" : "GET",
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(cuerpo && { "content-type": "application/json" }),
    },
    body: cuerpo && JSON.stringify(cuerpo),
    // Sin respuesta, se trata como un error: no deja colgado al dueño ni al cliente.
    signal: AbortSignal.timeout(10_000),
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    throw Object.assign(new Error(datos.message ?? `Mercado Pago respondió ${respuesta.status}`), { estado: respuesta.status });
  }
  return datos;
}

// Canjea el código con que vuelve el dueño (dura 10 minutos) por el token de su cuenta.
export async function tokenDelCodigo(code: string, redirectUri: string): Promise<string> {
  const { access_token } = await llamar("/oauth/token", {
    cuerpo: {
      client_id: process.env.MP_CLIENT_ID,
      client_secret: process.env.MP_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    },
  });
  return access_token;
}

type PedidoAPagar = {
  id: number;
  creado_en: string;
  envio_tipo: string | null;
  envio_centimos: number | null;
  envio_se_suma: boolean | null;
  lineas_de_pedido: { orden: number; nombre: string; cantidad: number; precio_centimos: number }[];
};

// Mercado Pago pide la fecha con su zona: la de Lima, que no cambia en el año.
const enLima = (fecha: number) => new Date(fecha - 5 * 60 * 60 * 1000).toISOString().replace("Z", "-05:00");

// El pago de un pedido, con el token del dueño: el dinero le llega a él, y sin marketplace la plataforma no cobra
// comisión. Lleva cada producto y, si se suma, el envío, en soles. Vence a las 48 horas de que el pedido llegó al
// chat, cuando se cancela. Devuelve el enlace para pagar.
export async function crearPago(token: string, pedido: PedidoAPagar, notificationUrl: string): Promise<string> {
  const item = (id: string, title: string, quantity: number, centimos: number) => ({
    id,
    title,
    quantity,
    unit_price: centimos / 100,
    currency_id: "PEN",
  });
  const envio = pedido.envio_se_suma && pedido.envio_centimos ? pedido.envio_centimos : 0;
  const { init_point } = await llamar("/checkout/preferences", {
    token,
    cuerpo: {
      items: [
        ...pedido.lineas_de_pedido.map((linea) => item(String(linea.orden + 1), linea.nombre, linea.cantidad, linea.precio_centimos)),
        ...(envio ? [item("envio", `Envío: ${nombreDeEnvio(pedido.envio_tipo as TipoDeEnvio)}`, 1, envio)] : []),
      ],
      external_reference: String(pedido.id),
      notification_url: notificationUrl,
      expires: true,
      expiration_date_to: enLima(Date.parse(pedido.creado_en) + 48 * 60 * 60 * 1000),
    },
  });
  return init_point;
}

export type Pago = { status: string; external_reference: string; transaction_amount: number | string; currency_id: string };

// Un pago de la cuenta del dueño, o null si no existe en esa cuenta.
export async function pagoDe(token: string, id: string): Promise<Pago | null> {
  try {
    return await llamar(`/v1/payments/${encodeURIComponent(id)}`, { token });
  } catch (falla) {
    if ((falla as { estado?: number }).estado === 404) return null;
    throw falla;
  }
}

import { createClient } from "@supabase/supabase-js";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  admin,
  borrarCuentasCreadas,
  clienteEligio,
  conectarMercadoPago,
  dosDuenos,
  entrarComoDuenoConTienda,
  entrar,
  enviarDatos,
  enviosAMeta,
  fallaDeMercadoPago,
  llamadasAMercadoPago,
  prepararMercadoPago,
  secretosCon,
  sesionDe,
  AGENCIA,
  DELIVERY,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

const AUTORIZAR = "https://auth.mercadopago.com/authorization";

// La página de Mercado Pago donde el dueño autoriza a la plataforma: vuelve a la redirect_uri con este código y
// el state que recibió (o con lo que diga vuelta). Devuelve la dirección con que se abrió.
async function autorizarEnMercadoPago(page: Page, codigo: string, vuelta?: (url: URL, state: string) => void) {
  const abierta: URL[] = [];
  await page.route(`${AUTORIZAR}?**`, (route) => {
    const url = new URL(route.request().url());
    abierta.push(url);
    const destino = new URL(url.searchParams.get("redirect_uri")!);
    if (vuelta) vuelta(destino, url.searchParams.get("state")!);
    else {
      destino.searchParams.set("code", codigo);
      destino.searchParams.set("state", url.searchParams.get("state")!);
    }
    return route.fulfill({ status: 302, headers: { location: destino.href } });
  });
  // Con la página sin activar, el botón envía el formulario sin JavaScript: Mercado Pago llega por una
  // redirección del servidor, que page.route no intercepta, y la prueba abriría el Mercado Pago real.
  await page.waitForLoadState("networkidle");
  return abierta;
}

// El estado de Mercado Pago en el panel, junto a su título.
const mercadoPago = (page: Page) =>
  page.locator("dl > div").filter({ has: page.getByRole("term").getByText("Mercado Pago", { exact: true }) });

test("el dueño conecta su Mercado Pago: autoriza, vuelve al panel y lo ve conectado", async ({ page, baseURL }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const mp = await prepararMercadoPago();
  const abierta = await autorizarEnMercadoPago(page, mp.codigo);

  await page.getByRole("button", { name: "Conectar Mercado Pago" }).click();
  await expect(page).toHaveURL("/panel");
  await expect(mercadoPago(page)).toContainText("Conectado");
  await expect(page.getByRole("button", { name: "Conectar otra cuenta" })).toBeVisible();

  const redirectUri = `${baseURL}/api/mercadopago/vuelta`;
  expect(abierta).toHaveLength(1);
  const parametros = Object.fromEntries(abierta[0].searchParams);
  expect(parametros).toEqual({
    client_id: process.env.MP_CLIENT_ID,
    response_type: "code",
    platform_id: "mp",
    state: expect.stringMatching(/^[0-9a-f-]{36}$/),
    redirect_uri: redirectUri,
  });
  expect(await llamadasAMercadoPago(mp)).toEqual([
    {
      metodo: "POST",
      ruta: "/oauth/token",
      cuerpo: {
        client_id: process.env.MP_CLIENT_ID,
        client_secret: process.env.MP_CLIENT_SECRET,
        code: mp.codigo,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      },
    },
  ]);
  const { data: token, error } = await admin.rpc("token_de_mercado_pago", { en_tienda: tienda.id });
  if (error) throw error;
  expect(token).toBe(`token-mp-${mp.codigo}`);
});

test("si el dueño no autoriza, el código no sirve, o la vuelta no es de su intento, el panel dice que no se conectó y no guarda nada", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const mp = await prepararMercadoPago();
  const casos: [string, (url: URL, state: string) => void][] = [
    ["no autoriza", (url, state) => {
      url.searchParams.set("error", "access_denied");
      url.searchParams.set("state", state);
    }],
    ["un código que Mercado Pago no reconoce", (url, state) => {
      url.searchParams.set("code", "codigo-que-no-sirve");
      url.searchParams.set("state", state);
    }],
    // Con un código bueno: sin el state del intento, ni se canjea.
    ["la vuelta de otro intento", (url) => {
      url.searchParams.set("code", mp.codigo);
      url.searchParams.set("state", crypto.randomUUID());
    }],
  ];
  for (const [caso, vuelta] of casos) {
    // Desde el panel sin el aviso: así la dirección con el aviso es la de este caso, no la del anterior.
    await page.goto("/panel");
    await page.unrouteAll();
    await autorizarEnMercadoPago(page, mp.codigo, vuelta);
    await page.getByRole("button", { name: "Conectar Mercado Pago" }).click();
    await expect(page, caso).toHaveURL("/panel?mercado_pago=error");
    await expect(mercadoPago(page).getByRole("alert"), caso).toHaveText("No pudimos conectar tu Mercado Pago. Intenta de nuevo.");
    await expect(mercadoPago(page), caso).toContainText("Sin conectar");
  }

  expect(await llamadasAMercadoPago(mp)).toEqual([]);
  const { data: token } = await admin.rpc("token_de_mercado_pago", { en_tienda: tienda.id });
  expect(token).toBeNull();
});

const DATOS = { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678" };

test("con Mercado Pago conectado, al dejar sus datos, el cliente recibe el botón Pagar; el pago lleva los productos y el envío si se suma, en soles, el pedido, y vence a las 48 horas de su llegada", async ({
  page,
  request,
  baseURL,
}) => {
  const delivery = await clienteEligio(request, [DELIVERY], "delivery");
  const agencia = await clienteEligio(request, [AGENCIA], "agencia");
  for (const [eligio, datos] of [
    [delivery, { ...DATOS, direccion: "Jr. Ucayali 456" }],
    [agencia, { ...DATOS, agencia: "Shalom", ciudad: "Arequipa" }],
  ] as const) {
    const mp = await conectarMercadoPago(eligio.tienda.id);
    await page.goto(eligio.enlace);
    await enviarDatos(page, datos);
    await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();

    const { data: pedido, error } = await admin.from("pedidos").select("id, creado_en").eq("id", eligio.pedido.id).single();
    if (error) throw error;
    const llamadas = await llamadasAMercadoPago(mp);
    const polo = { id: "1", title: "Polo", quantity: 1, unit_price: 35, currency_id: "PEN" };
    // El delivery (S/ 10.00) se suma; la agencia la paga el cliente al recibirla.
    const envio = { id: "envio", title: "Envío: Delivery", quantity: 1, unit_price: 10, currency_id: "PEN" };
    expect(llamadas).toEqual([
      {
        metodo: "POST",
        ruta: "/checkout/preferences",
        cuerpo: {
          items: eligio === delivery ? [polo, envio] : [polo],
          external_reference: String(pedido.id),
          notification_url: `${baseURL}/api/mercadopago?pedido=${pedido.id}`,
          expires: true,
          expiration_date_to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-05:00$/),
        },
      },
    ]);
    const vence = Date.parse(llamadas[0].cuerpo!.expiration_date_to as string);
    expect(Math.abs(vence - (Date.parse(pedido.creado_en) + 48 * 60 * 60 * 1000))).toBeLessThan(1000);

    expect((await enviosAMeta(eligio.meta)).at(-1)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "51911222333",
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: {
          text: `Recibimos tus datos. Total a pagar: ${eligio === delivery ? "S/ 45.00" : "S/ 35.00"}. Toca el botón para pagar con Mercado Pago.`,
        },
        action: {
          name: "cta_url",
          parameters: {
            display_text: "Pagar",
            url: expect.stringMatching(/^https:\/\/www\.mercadopago\.com\.pe\/checkout\/v1\/redirect\?pref_id=pref-\d+$/),
          },
        },
      },
    });
  }
});

test("si Mercado Pago falla al crear el pago, el cliente recibe el texto de que la tienda le escribirá, y los datos quedan guardados", async ({
  page,
  request,
}) => {
  const eligio = await clienteEligio(request, [DELIVERY], "delivery");
  await conectarMercadoPago(eligio.tienda.id, { falla: "preferencia" });
  await page.goto(eligio.enlace);
  await enviarDatos(page, { ...DATOS, direccion: "Jr. Ucayali 456" });
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();

  expect((await enviosAMeta(eligio.meta)).at(-1)).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "51911222333",
    type: "text",
    text: { body: "Recibimos tus datos. Te escribimos pronto por aquí para coordinar el pago." },
  });
  const { data: pedido } = await admin.from("pedidos").select("estado, datos_nombre").eq("id", eligio.pedido.id).single();
  expect(pedido).toEqual({ estado: "falta_pago", datos_nombre: "Ana Pérez Quispe" });
});

// Un pedido de S/ 45.00 (Polo y delivery) en Falta pago, en una tienda con Mercado Pago conectado y estos pagos.
async function pedidoPorPagar(request: APIRequestContext, pagos: (pedido: number) => Record<string, object>) {
  const eligio = await clienteEligio(request, [DELIVERY], "delivery");
  const { error } = await admin.rpc("guardar_datos_del_cliente", {
    enlace_del_pedido: eligio.pedido.enlace,
    ...DATOS,
    direccion: "Jr. Ucayali 456",
    agencia: "",
    ciudad: "",
  });
  if (error) throw error;
  const mp = await conectarMercadoPago(eligio.tienda.id, { pagos: pagos(eligio.pedido.id) });
  return { ...eligio, mp };
}

const aprobado = (pedido: number, cambios: object = {}) => ({
  status: "approved",
  status_detail: "accredited",
  external_reference: String(pedido),
  transaction_amount: 45,
  currency_id: "PEN",
  ...cambios,
});

// Mercado Pago avisa un pago al notification_url con que se creó, y agrega el pago a la dirección.
const avisoDePago = (request: APIRequestContext, pedido: number, pago: string) =>
  request.post(`/api/mercadopago?pedido=${pedido}&data.id=${pago}&type=payment`, {
    data: {
      id: 12345,
      live_mode: true,
      type: "payment",
      date_created: "2026-12-21T10:04:58.396-04:00",
      user_id: 44444,
      api_version: "v1",
      action: "payment.created",
      data: { id: pago },
    },
  });

test("cuando Mercado Pago avisa un pago aprobado del pedido, el pedido pasa a Pagado y el dueño lo ve en Pedidos, con el id del pago", async ({
  page,
  request,
}) => {
  const { cuenta, pedido, mp } = await pedidoPorPagar(request, (pedido) => ({ "1319123456": aprobado(pedido) }));

  expect((await avisoDePago(request, pedido.id, "1319123456")).status()).toBe(200);
  expect(await llamadasAMercadoPago(mp)).toEqual([{ metodo: "GET", ruta: "/v1/payments/1319123456" }]);
  await entrar(page, cuenta);
  await page.getByRole("link", { name: "Pedidos" }).click();
  const articulo = page.getByRole("article", { name: "Pedido 1" });
  await expect(articulo.getByLabel("Estado")).toHaveValue("pagado");
  await expect(articulo).toContainText("Pago de Mercado Pago: 1319123456");
});

test("un aviso repetido, de un pago no aprobado, de otro pedido o por otro monto, o de un pedido que el dueño ya pasó a Por enviar, no cambia nada; si Mercado Pago falla al leer el pago, el aviso da error", async ({
  request,
}) => {
  const estadoDe = async (id: number) =>
    (await admin.from("pedidos").select("estado, pago_id").eq("id", id).single()).data;

  const porPagar = await pedidoPorPagar(request, (pedido) => ({
    "1001": aprobado(pedido, { status: "pending", status_detail: "pending_waiting_payment" }),
    "1002": aprobado(pedido, { status: "rejected", status_detail: "cc_rejected_other_reason" }),
    "1003": aprobado(pedido + 1_000_000),
    "1004": aprobado(pedido, { transaction_amount: 35 }),
    "1005": aprobado(pedido, { currency_id: "USD" }),
  }));
  // 1006 no existe en la cuenta del dueño.
  for (const pago of ["1001", "1002", "1003", "1004", "1005", "1006"]) {
    expect((await avisoDePago(request, porPagar.pedido.id, pago)).status(), pago).toBe(200);
  }
  expect(await estadoDe(porPagar.pedido.id)).toEqual({ estado: "falta_pago", pago_id: null });

  const pagado = await pedidoPorPagar(request, (pedido) => ({ "2001": aprobado(pedido), "2002": aprobado(pedido) }));
  for (const pago of ["2001", "2001", "2002"]) {
    expect((await avisoDePago(request, pagado.pedido.id, pago)).status(), pago).toBe(200);
  }
  expect(await estadoDe(pagado.pedido.id)).toEqual({ estado: "pagado", pago_id: "2001" });

  const porEnviar = await pedidoPorPagar(request, (pedido) => ({ "3001": aprobado(pedido) }));
  const { error } = await (await sesionDe(porEnviar.cuenta)).from("pedidos").update({ estado: "por_enviar" }).eq("id", porEnviar.pedido.id);
  if (error) throw error;
  expect((await avisoDePago(request, porEnviar.pedido.id, "3001")).status()).toBe(200);
  expect(await estadoDe(porEnviar.pedido.id)).toEqual({ estado: "por_enviar", pago_id: null });

  // Mercado Pago reintenta el aviso, y entonces responde.
  const conFalla = await pedidoPorPagar(request, (pedido) => ({ "4001": aprobado(pedido) }));
  await fallaDeMercadoPago(conFalla.mp, "pago");
  expect((await avisoDePago(request, conFalla.pedido.id, "4001")).status()).toBe(500);
  expect(await estadoDe(conFalla.pedido.id)).toEqual({ estado: "falta_pago", pago_id: null });
  await fallaDeMercadoPago(conFalla.mp);
  expect((await avisoDePago(request, conFalla.pedido.id, "4001")).status()).toBe(200);
  expect(await estadoDe(conFalla.pedido.id)).toEqual({ estado: "pagado", pago_id: "4001" });
});

test("nadie más que el servidor puede leer el token de Mercado Pago, conectar una cuenta ni anotar el pago de un pedido; al conectar otra cuenta o borrar la tienda, el token sale de Vault", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const suyo = await conectarMercadoPago(suTienda);
  await conectarMercadoPago(otraTienda);
  const { data: pedido, error } = await admin.rpc("crear_pedido", {
    en_tienda: suTienda,
    mensaje: `wamid.prueba-${suTienda}`,
    nombre: "Ana Pérez",
    telefono: "51911222333",
    cliente: "PE.13491208655302741918",
    lineas: [{ producto_id: null, variante_id: null, nombre: "Polo", cantidad: 1, precio_centimos: 3500 }],
  });
  if (error) throw error;
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

  for (const intento of [
    sinSesion.from("cuentas_mercado_pago").select("tienda_id"),
    sinSesion.rpc("token_de_mercado_pago", { en_tienda: suTienda }),
    comoDueno.from("cuentas_mercado_pago").select("token_id"),
    comoDueno.rpc("token_de_mercado_pago", { en_tienda: suTienda }),
    comoDueno.rpc("conectar_mercado_pago", { en_tienda: otraTienda, token: "token-de-otro" }),
    comoDueno.from("cuentas_mercado_pago").insert({ tienda_id: otraTienda, token_id: crypto.randomUUID() }),
    comoDueno.from("cuentas_mercado_pago").update({ token_id: crypto.randomUUID() }).eq("tienda_id", suTienda),
    comoDueno.from("cuentas_mercado_pago").delete().eq("tienda_id", suTienda),
    // El pago lo anota el servidor, después de leerlo en Mercado Pago.
    comoDueno.from("pedidos").update({ pago_id: "1319123456" }).eq("id", pedido),
  ]) {
    expect((await intento).error?.code).toBe("42501");
  }
  // Con sesión, el dueño solo ve que su tienda está conectada.
  expect((await comoDueno.from("cuentas_mercado_pago").select("tienda_id")).data).toEqual([{ tienda_id: suTienda }]);
  const { data: token } = await admin.rpc("token_de_mercado_pago", { en_tienda: suTienda });
  expect(token).toBe(`token-mp-${suyo.codigo}`);

  const otra = await conectarMercadoPago(suTienda);
  expect(secretosCon(`token-mp-${suyo.codigo}`)).toBe(0);
  const { error: errorAlBorrar } = await admin.from("tiendas").delete().eq("id", suTienda);
  if (errorAlBorrar) throw errorAlBorrar;
  expect(secretosCon(`token-mp-${otra.codigo}`)).toBe(0);
});

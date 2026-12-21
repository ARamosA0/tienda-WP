import { createClient } from "@supabase/supabase-js";
import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  avisoDeMensajes,
  borrarCuentasCreadas,
  dosDuenos,
  entrar,
  entrarComoDuenoConTienda,
  enviarAviso,
  fallaDeMeta,
  llamadasAMeta,
  sesionDe,
  textoDeCliente,
  tiendaConectada,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

const seccionEnvio = (page: Page) => page.getByRole("region", { name: "Envío" });
const tipo = (page: Page, nombre: string) => seccionEnvio(page).getByRole("group", { name: nombre });

test("el dueño elige qué tipos de envío ofrece, con su costo, si se suma al pedido y la dirección para recoger, y queda así al recargar", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  const delivery = tipo(page, "Delivery");
  await delivery.getByLabel("Lo ofrezco").check();
  await delivery.getByLabel("Costo").fill("10");
  await delivery.getByLabel("Se suma al pedido").check();
  // El recojo sin costo: el costo queda vacío.
  const recojo = tipo(page, "Recojo en tienda");
  await recojo.getByLabel("Lo ofrezco").check();
  await recojo.getByLabel("Dirección para recoger").fill("Av. Larco 123, Miraflores");
  await seccionEnvio(page).getByRole("button", { name: "Guardar envío" }).click();
  await expect(seccionEnvio(page).getByRole("status")).toHaveText("Guardado.");

  await page.reload();
  await expect(delivery.getByLabel("Lo ofrezco")).toBeChecked();
  await expect(delivery.getByLabel("Costo")).toHaveValue("10.00");
  await expect(delivery.getByLabel("Se suma al pedido")).toBeChecked();
  await expect(recojo.getByLabel("Lo ofrezco")).toBeChecked();
  await expect(recojo.getByLabel("Costo")).toHaveValue("0.00");
  await expect(recojo.getByLabel("Dirección para recoger")).toHaveValue("Av. Larco 123, Miraflores");
  await expect(tipo(page, "Agencia").getByLabel("Lo ofrezco")).not.toBeChecked();
});

for (const { caso, preparar, aviso } of [
  {
    caso: "un costo con más de 2 decimales",
    preparar: async (page: Page) => {
      await tipo(page, "Delivery").getByLabel("Lo ofrezco").check();
      await tipo(page, "Delivery").getByLabel("Costo").fill("10,555");
    },
    aviso: "El costo de Delivery debe ser un número con hasta 2 decimales.",
  },
  {
    caso: "el recojo sin dirección",
    preparar: async (page: Page) => {
      await tipo(page, "Recojo en tienda").getByLabel("Lo ofrezco").check();
      await tipo(page, "Recojo en tienda").getByLabel("Dirección para recoger").fill("   ");
    },
    aviso: "Escribe la dirección donde se recoge, o deja de ofrecer el recojo.",
  },
]) {
  test(`${caso} muestra qué corregir, no guarda nada y conserva lo escrito`, async ({ page }) => {
    await entrarComoDuenoConTienda(page);
    const agencia = tipo(page, "Agencia");
    await agencia.getByLabel("Lo ofrezco").check();
    await agencia.getByLabel("Costo").fill("15");
    await seccionEnvio(page).getByRole("button", { name: "Guardar envío" }).click();
    await expect(seccionEnvio(page).getByRole("status")).toHaveText("Guardado.");

    // Deja de ofrecer la agencia, y escribe algo que no se puede guardar.
    await agencia.getByLabel("Lo ofrezco").uncheck();
    await preparar(page);
    await seccionEnvio(page).getByRole("button", { name: "Guardar envío" }).click();

    await expect(seccionEnvio(page).getByRole("alert")).toHaveText(aviso);
    await expect(agencia.getByLabel("Lo ofrezco")).not.toBeChecked();
    await page.reload();
    await expect(agencia.getByLabel("Lo ofrezco")).toBeChecked();
    await expect(tipo(page, "Delivery").getByLabel("Lo ofrezco")).not.toBeChecked();
    await expect(tipo(page, "Recojo en tienda").getByLabel("Lo ofrezco")).not.toBeChecked();
  });
}

// Una tienda con su WhatsApp conectado, un producto (Polo) y estos envíos.
async function tiendaConEnvios(envios: object[]) {
  const conectada = await tiendaConectada();
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: conectada.tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  // Como los guarda el dueño desde el panel.
  const { error: errorEnvios } = await (await sesionDe(conectada.cuenta)).rpc("guardar_envios", { envios });
  if (errorEnvios) throw errorEnvios;
  const carrito = `Hola, quiero hacer este pedido:\n- 1 x Polo: S/ 35.00\nTotal: S/ 35.00\nCódigo: p${producto.id}x1`;
  return { ...conectada, carrito };
}

const DELIVERY = { tipo: "delivery", costo_centimos: 1000, se_suma: true };
const RECOJO = { tipo: "recojo", costo_centimos: 0, se_suma: false, direccion: "Av. Larco 123, Miraflores" };
const AGENCIA = { tipo: "agencia", costo_centimos: 1500, se_suma: false };

const enviosAMeta = async (meta: { codigo: string; numeroId: string }) =>
  ((await llamadasAMeta(meta.codigo)) as { ruta: string; cuerpo: object }[])
    .filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)
    .map(({ cuerpo }) => cuerpo);

test("con envíos, la respuesta al carrito tiene un botón por cada tipo que ofrece la tienda, con su costo en el texto", async ({
  request,
}) => {
  // En otro orden que el del chat: delivery, recojo y agencia.
  const { tienda, whatsapp, meta, carrito } = await tiendaConEnvios([AGENCIA, RECOJO, DELIVERY]);

  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);

  const { data: pedido } = await admin.from("pedidos").select("id").eq("tienda_id", tienda.id).single();
  const boton = (tipo: string, title: string) => ({ type: "reply", reply: { id: `envio:${pedido!.id}:${tipo}`, title } });
  expect(await enviosAMeta(meta)).toEqual([
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "51911222333",
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text:
            "¡Gracias! Recibimos tu pedido. ¿Cómo quieres recibirlo?\n\n" +
            "Delivery: S/ 10.00, se suma a tu pedido.\n" +
            "Recojo en tienda: sin costo.\n" +
            "Agencia: S/ 15.00, lo pagas al recibirlo.",
        },
        action: {
          buttons: [boton("delivery", "Delivery"), boton("recojo", "Recojo en tienda"), boton("agencia", "Agencia")],
        },
      },
    },
  ]);
});

test("con envíos, un carrito sin código no crea pedido y recibe el texto de la respuesta automática, sin botones", async ({
  request,
}) => {
  const { whatsapp, meta } = await tiendaConEnvios([DELIVERY]);
  const sinCodigo = textoDeCliente("Hola, quiero hacer este pedido:\n- 1 x Polo: S/ 35.00\nTotal: S/ 35.00");

  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [sinCodigo]))).status()).toBe(200);
  expect(await enviosAMeta(meta)).toEqual([
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "51911222333",
      type: "text",
      text: { body: "¡Gracias! Recibimos tu pedido. Te escribimos pronto por aquí para coordinar el envío y el pago." },
    },
  ]);
});

// El cliente toca un botón de la respuesta, como lo manda Meta.
const toqueDeCliente = (id: string, title: string) => ({
  ...textoDeCliente(""),
  type: "interactive",
  text: undefined,
  interactive: { type: "button_reply", button_reply: { id, title } },
});

test("cuando el cliente toca un botón, recibe la confirmación, y el dueño ve el envío en su pedido; el total lo suma solo si se suma", async ({
  page,
  request,
}) => {
  const { cuenta, tienda, whatsapp, meta, carrito } = await tiendaConEnvios([DELIVERY, RECOJO, AGENCIA]);
  for (const vez of [1, 2, 3]) {
    const llega = avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]);
    expect((await enviarAviso(request, llega)).status(), `carrito ${vez}`).toBe(200);
  }
  const { data: pedidos } = await admin.from("pedidos").select("id, numero").eq("tienda_id", tienda.id).order("numero");
  const [primero, segundo, tercero] = pedidos!.map(({ id }) => id);
  for (const toque of [
    toqueDeCliente(`envio:${primero}:delivery`, "Delivery"),
    toqueDeCliente(`envio:${segundo}:recojo`, "Recojo en tienda"),
    toqueDeCliente(`envio:${tercero}:agencia`, "Agencia"),
  ]) {
    expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [toque]))).status()).toBe(200);
  }

  const textos = (await enviosAMeta(meta)).flatMap((cuerpo) => ("text" in cuerpo ? [(cuerpo.text as { body: string }).body] : []));
  expect(textos).toEqual([
    "Listo, elegiste Delivery: S/ 10.00, se suma a tu pedido. Te escribimos pronto por aquí para pedirte tus datos y coordinar el pago.",
    "Listo, elegiste Recojo en tienda: sin costo. Lo recoges en: Av. Larco 123, Miraflores. Te escribimos pronto por aquí para pedirte tus datos y coordinar el pago.",
    "Listo, elegiste Agencia: S/ 15.00, lo pagas al recibirlo. Te escribimos pronto por aquí para pedirte tus datos y coordinar el pago.",
  ]);

  await entrar(page, cuenta);
  await page.getByRole("link", { name: "Pedidos" }).click();
  // Polo: S/ 35.00. El delivery se suma; la agencia la paga el cliente al recibirlo.
  const pedido = (numero: number) => page.getByRole("article", { name: `Pedido ${numero}` });
  await expect(pedido(1)).toContainText("Envío: DeliveryS/ 10.00");
  await expect(pedido(1)).toContainText("Total: S/ 45.00");
  await expect(pedido(2)).toContainText("Envío: Recojo en tienda");
  await expect(pedido(2)).toContainText("Av. Larco 123, Miraflores");
  await expect(pedido(2)).toContainText("Total: S/ 35.00");
  await expect(pedido(3)).toContainText("Envío: Agencia, lo paga el cliente al recibirloS/ 15.00");
  await expect(pedido(3)).toContainText("Total: S/ 35.00");
});

test("un segundo toque, el botón de un pedido que ya no está Reservado, de otro cliente o de otra tienda, o un tipo que la tienda dejó de ofrecer, no cambian nada ni se responden", async ({
  request,
}) => {
  const { cuenta, tienda, whatsapp, meta, carrito } = await tiendaConEnvios([DELIVERY, RECOJO]);
  const otra = await tiendaConEnvios([DELIVERY]);
  for (const vez of [1, 2, 3]) {
    const llega = avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]);
    expect((await enviarAviso(request, llega)).status(), `carrito ${vez}`).toBe(200);
  }
  expect((await enviarAviso(request, avisoDeMensajes(otra.meta, otra.whatsapp, [textoDeCliente(otra.carrito)]))).status()).toBe(200);
  const idsDe = async (tiendaId: number) =>
    (await admin.from("pedidos").select("id").eq("tienda_id", tiendaId).order("numero")).data!.map(({ id }) => id);
  const [primero, cancelado, tercero] = await idsDe(tienda.id);
  const [deLaOtra] = await idsDe(otra.tienda.id);
  // El dueño cancela el segundo.
  const { error } = await (await sesionDe(cuenta)).from("pedidos").update({ estado: "cancelado" }).eq("id", cancelado);
  if (error) throw error;
  const deOtroCliente = { ...toqueDeCliente(`envio:${tercero}:delivery`, "Delivery"), from: "51955666777", from_user_id: "PE.88812208655302741000" };

  for (const toque of [
    toqueDeCliente(`envio:${primero}:delivery`, "Delivery"),
    // Ya eligió: el segundo toque no cuenta.
    toqueDeCliente(`envio:${primero}:recojo`, "Recojo en tienda"),
    toqueDeCliente(`envio:${cancelado}:delivery`, "Delivery"),
    deOtroCliente,
    // La tienda no ofrece agencia.
    toqueDeCliente(`envio:${tercero}:agencia`, "Agencia"),
    // Llega al número de esta tienda, pero el pedido es de otra.
    toqueDeCliente(`envio:${deLaOtra}:delivery`, "Delivery"),
  ]) {
    expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [toque]))).status()).toBe(200);
  }

  const confirmaciones = (await enviosAMeta(meta)).filter((cuerpo) => "text" in cuerpo);
  expect(confirmaciones).toHaveLength(1);
  const { data: envios } = await admin
    .from("pedidos")
    .select("id, envio_tipo")
    .in("id", [primero, cancelado, tercero, deLaOtra])
    .order("id");
  expect(envios).toEqual([
    { id: primero, envio_tipo: "delivery" },
    { id: cancelado, envio_tipo: null },
    { id: tercero, envio_tipo: null },
    { id: deLaOtra, envio_tipo: null },
  ]);
});

test("si Meta repite el aviso del toque, se responde una sola vez; si Meta falla al enviar la confirmación, cuando reintenta, se responde", async ({
  request,
}) => {
  const { tienda, whatsapp, meta, carrito } = await tiendaConEnvios([DELIVERY]);
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);
  const { data: pedido } = await admin.from("pedidos").select("id").eq("tienda_id", tienda.id).single();
  const toque = avisoDeMensajes(meta, whatsapp, [toqueDeCliente(`envio:${pedido!.id}:delivery`, "Delivery")]);

  await fallaDeMeta(meta, "mensaje");
  expect((await enviarAviso(request, toque)).status()).toBe(500);
  await fallaDeMeta(meta);
  // Meta reintenta el aviso, y después lo repite.
  for (const vez of [1, 2]) expect((await enviarAviso(request, toque)).status(), `vez ${vez}`).toBe(200);

  // La primera falló y la segunda llegó.
  const confirmaciones = (await enviosAMeta(meta)).filter((cuerpo) => "text" in cuerpo);
  expect(confirmaciones).toHaveLength(2);
  const { data } = await admin.from("pedidos").select("envio_tipo").eq("id", pedido!.id).single();
  expect(data?.envio_tipo).toBe("delivery");
});

test("ningún dueño puede ver ni cambiar los envíos de otra tienda, ni el envío de un pedido, con o sin sesión", async () => {
  const { comoDueno, otroDueno, suTienda, otraTienda } = await dosDuenos();
  const { error } = await (await sesionDe(otroDueno)).rpc("guardar_envios", { envios: [AGENCIA] });
  if (error) throw error;
  const { data: pedido, error: errorPedido } = await admin.rpc("crear_pedido", {
    en_tienda: suTienda,
    mensaje: `wamid.prueba-${suTienda}`,
    nombre: "Ana Pérez",
    telefono: "51911222333",
    cliente: "PE.13491208655302741918",
    lineas: [{ producto_id: null, variante_id: null, nombre: "Polo", cantidad: 1, precio_centimos: 2800 }],
  });
  if (errorPedido) throw errorPedido;
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  const eleccion = { pedido, en_tienda: suTienda, de_cliente: "PE.13491208655302741918", tipo_elegido: "delivery", mensaje: "wamid.x" };

  for (const intento of [
    sinSesion.from("envios").select("tipo"),
    sinSesion.from("envios").insert({ tienda_id: otraTienda, ...DELIVERY }),
    sinSesion.rpc("guardar_envios", { envios: [DELIVERY] }),
    comoDueno.from("envios").insert({ tienda_id: otraTienda, ...DELIVERY }),
    comoDueno.from("envios").update({ costo_centimos: 0 }).eq("tienda_id", otraTienda),
    // El envío del pedido lo elige el cliente en el chat.
    comoDueno.from("pedidos").update({ envio_tipo: "delivery", envio_centimos: 0, envio_se_suma: false }).eq("id", pedido),
    comoDueno.rpc("elegir_envio", eleccion),
    sinSesion.rpc("elegir_envio", eleccion),
  ]) {
    expect((await intento).error?.code).toBe("42501");
  }
  // Con sesión no ve los de la otra tienda, no los quita, y guardar los suyos no toca los de la otra.
  expect((await comoDueno.from("envios").select("tienda_id")).data).toEqual([]);
  await comoDueno.from("envios").delete().eq("tienda_id", otraTienda);
  expect((await comoDueno.rpc("guardar_envios", { envios: [DELIVERY] })).error).toBeNull();

  const { data: guardados } = await admin.from("envios").select("tienda_id, tipo").in("tienda_id", [suTienda, otraTienda]).order("tienda_id");
  expect(guardados).toEqual([
    { tienda_id: suTienda, tipo: "delivery" },
    { tienda_id: otraTienda, tipo: "agencia" },
  ]);
  const { data: elPedido } = await admin.from("pedidos").select("envio_tipo").eq("id", pedido).single();
  expect(elPedido?.envio_tipo).toBeNull();
});

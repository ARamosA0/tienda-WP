import { createClient } from "@supabase/supabase-js";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  admin,
  avisoDeMensajes,
  borrarCuentasCreadas,
  entrar,
  enviarAviso,
  enviosAMeta,
  fallaDeMeta,
  textoDeCliente,
  tiendaConEnvios,
  toqueDeCliente,
  AGENCIA,
  DELIVERY,
  RECOJO,
  sesionDe,
  tiendaConectada,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

test("al tocar un botón de envío, la confirmación trae el botón Dejar mis datos, con el enlace del pedido", async ({
  request,
  baseURL,
}) => {
  const { tienda, whatsapp, meta, carrito } = await tiendaConEnvios([DELIVERY]);
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);
  const { data: pedido, error } = await admin.from("pedidos").select("id, enlace").eq("tienda_id", tienda.id).single();
  if (error) throw error;
  const toque = toqueDeCliente(`envio:${pedido.id}:delivery`, "Delivery");
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [toque]))).status()).toBe(200);

  expect((await enviosAMeta(meta)).at(-1)).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "51911222333",
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: { text: "Listo, elegiste Delivery: S/ 10.00, se suma a tu pedido. Para terminar, toca el botón y déjanos tus datos de envío." },
      action: {
        name: "cta_url",
        parameters: { display_text: "Dejar mis datos", url: `${baseURL}/${tienda.slug}/datos/${pedido.enlace}` },
      },
    },
  });
});

// La tienda ofrece esos envíos, llega un carrito con un Polo (S/ 35.00) y el cliente toca ese tipo.
// enlace: la dirección del formulario de sus datos, sin el origen.
async function clienteEligio(request: APIRequestContext, envios: object[], tipo: string) {
  const conectada = await tiendaConEnvios(envios);
  const { tienda, whatsapp, meta, carrito } = conectada;
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);
  const { data: pedido, error } = await admin.from("pedidos").select("id, enlace").eq("tienda_id", tienda.id).single();
  if (error) throw error;
  const toque = toqueDeCliente(`envio:${pedido.id}:${tipo}`, tipo);
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [toque]))).status()).toBe(200);
  return { ...conectada, pedido, enlace: `/${tienda.slug}/datos/${pedido.enlace}` };
}

test("con delivery, el cliente abre el enlace, ve su pedido y deja su nombre, documento y dirección; el chat se lo confirma, y el dueño ve sus datos y el pedido en Falta pago", async ({
  page,
  request,
}) => {
  const { cuenta, meta, enlace } = await clienteEligio(request, [DELIVERY], "delivery");

  await page.goto(enlace);
  await expect(page.getByRole("heading", { name: "Tus datos para el pedido 1" })).toBeVisible();
  const resumen = page.getByRole("region", { name: "Tu pedido" });
  await expect(resumen).toContainText("1 x PoloS/ 35.00");
  await expect(resumen).toContainText("Envío: DeliveryS/ 10.00, se suma a tu pedido");
  await expect(resumen).toContainText("Total: S/ 45.00");
  await page.getByLabel("Nombre completo").fill("Ana Pérez Quispe");
  await page.getByLabel("Documento", { exact: true }).selectOption("DNI");
  await page.getByLabel("Número de documento").fill("12345678");
  await page.getByLabel("Dirección").fill("Jr. Ucayali 456, Cercado de Lima");
  await page.getByRole("button", { name: "Enviar mis datos" }).click();
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();

  expect((await enviosAMeta(meta)).at(-1)).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "51911222333",
    type: "text",
    text: { body: "Recibimos tus datos. Te escribimos pronto por aquí para coordinar el pago." },
  });
  await entrar(page, cuenta);
  await page.getByRole("link", { name: "Pedidos" }).click();
  const pedido = page.getByRole("article", { name: "Pedido 1" });
  await expect(pedido.getByLabel("Estado")).toHaveValue("falta_pago");
  await expect(pedido).toContainText("Datos: Ana Pérez Quispe · DNI 12345678");
  await expect(pedido).toContainText("Dirección: Jr. Ucayali 456, Cercado de Lima");
});

test("con agencia, el formulario pide la agencia y la ciudad de destino; con recojo, no pide dirección y muestra dónde recoger", async ({
  page,
  request,
}) => {
  const agencia = await clienteEligio(request, [AGENCIA], "agencia");
  await page.goto(agencia.enlace);
  await expect(page.getByRole("heading", { name: "Tus datos para el pedido 1" })).toBeVisible();
  await expect(page.getByLabel("Dirección")).toHaveCount(0);
  await page.getByLabel("Nombre completo").fill("Luis Ramos Díaz");
  await page.getByLabel("Documento", { exact: true }).selectOption("Carnet de extranjería");
  await page.getByLabel("Número de documento").fill("001234567");
  await page.getByLabel("Agencia").fill("Shalom");
  await page.getByLabel("Ciudad de destino").fill("Arequipa");
  await page.getByRole("button", { name: "Enviar mis datos" }).click();
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();

  const recojo = await clienteEligio(request, [RECOJO], "recojo");
  await page.goto(recojo.enlace);
  await expect(page.getByText("Lo recoges en: Av. Larco 123, Miraflores")).toBeVisible();
  await expect(page.getByLabel("Dirección")).toHaveCount(0);
  await expect(page.getByLabel("Agencia")).toHaveCount(0);
  await page.getByLabel("Nombre completo").fill("Marta Díaz Ruiz");
  await page.getByLabel("Número de documento").fill("87654321");
  await page.getByRole("button", { name: "Enviar mis datos" }).click();
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();
  const { data: deRecojo } = await admin
    .from("pedidos")
    .select("estado, datos_nombre, datos_documento_tipo, datos_documento, datos_direccion, datos_agencia, datos_ciudad")
    .eq("id", recojo.pedido.id)
    .single();
  expect(deRecojo).toEqual({
    estado: "falta_pago",
    datos_nombre: "Marta Díaz Ruiz",
    datos_documento_tipo: "dni",
    datos_documento: "87654321",
    datos_direccion: null,
    datos_agencia: null,
    datos_ciudad: null,
  });

  await entrar(page, agencia.cuenta);
  await page.getByRole("link", { name: "Pedidos" }).click();
  const pedido = page.getByRole("article", { name: "Pedido 1" });
  await expect(pedido).toContainText("Datos: Luis Ramos Díaz · Carnet de extranjería 001234567");
  await expect(pedido).toContainText("Agencia: Shalom, Arequipa");
});

type Datos = { nombre: string; documento_tipo: string; documento: string; direccion?: string; agencia?: string; ciudad?: string };

// Llena el formulario con esos datos y lo envía.
async function enviarDatos(page: Page, datos: Datos) {
  await page.getByLabel("Nombre completo").fill(datos.nombre);
  await page.getByLabel("Documento", { exact: true }).selectOption(datos.documento_tipo);
  await page.getByLabel("Número de documento").fill(datos.documento);
  if (datos.direccion !== undefined) await page.getByLabel("Dirección").fill(datos.direccion);
  if (datos.agencia !== undefined) await page.getByLabel("Agencia").fill(datos.agencia);
  if (datos.ciudad !== undefined) await page.getByLabel("Ciudad de destino").fill(datos.ciudad);
  await page.getByRole("button", { name: "Enviar mis datos" }).click();
}

test("un dato que falta o no es válido muestra qué corregir, conserva lo escrito y no guarda nada", async ({ page, request }) => {
  const NOMBRE = "Escribe tu nombre completo, de hasta 100 caracteres.";
  const DOCUMENTO = "Revisa tu documento: el DNI tiene 8 números, y el carnet de extranjería, de 8 a 12 letras o números.";
  const delivery = await clienteEligio(request, [DELIVERY], "delivery");
  const agencia = await clienteEligio(request, [AGENCIA], "agencia");
  const validos = { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678" };
  // Dos seguidos no tienen el mismo mensaje: así se ve que cada envío tiene su respuesta.
  const casos: { enlace: string; datos: Datos; mensaje: string }[] = [
    { enlace: delivery.enlace, datos: { ...validos, nombre: "   ", direccion: "Jr. Ucayali 456" }, mensaje: NOMBRE },
    { enlace: delivery.enlace, datos: { ...validos, documento: "1234567", direccion: "Jr. Ucayali 456" }, mensaje: DOCUMENTO },
    { enlace: delivery.enlace, datos: { ...validos, nombre: "A".repeat(101), direccion: "Jr. Ucayali 456" }, mensaje: NOMBRE },
    {
      enlace: delivery.enlace,
      datos: { ...validos, documento_tipo: "ce", documento: "12-345678", direccion: "Jr. Ucayali 456" },
      mensaje: DOCUMENTO,
    },
    {
      enlace: delivery.enlace,
      datos: { ...validos, direccion: "  " },
      mensaje: "Escribe la dirección de entrega, de hasta 300 caracteres.",
    },
    {
      enlace: agencia.enlace,
      datos: { ...validos, agencia: "", ciudad: "Arequipa" },
      mensaje: "Escribe la agencia por la que te enviamos, de hasta 100 caracteres.",
    },
    {
      enlace: agencia.enlace,
      datos: { ...validos, agencia: "Shalom", ciudad: "" },
      mensaje: "Escribe la ciudad de destino, de hasta 100 caracteres.",
    },
  ];
  for (const { enlace, datos, mensaje } of casos) {
    if (!page.url().endsWith(enlace)) await page.goto(enlace);
    await enviarDatos(page, datos);
    await expect(page.getByRole("form", { name: "Tus datos de envío" }).getByRole("alert"), mensaje).toHaveText(mensaje);
    await expect(page.getByLabel("Nombre completo")).toHaveValue(datos.nombre);
    await expect(page.getByLabel("Documento", { exact: true })).toHaveValue(datos.documento_tipo);
    await expect(page.getByLabel("Número de documento")).toHaveValue(datos.documento);
    if (datos.direccion !== undefined) await expect(page.getByLabel("Dirección")).toHaveValue(datos.direccion);
    if (datos.agencia !== undefined) await expect(page.getByLabel("Agencia")).toHaveValue(datos.agencia);
    if (datos.ciudad !== undefined) await expect(page.getByLabel("Ciudad de destino")).toHaveValue(datos.ciudad);
  }

  const { data: pedidos } = await admin
    .from("pedidos")
    .select("estado, datos_en, datos_nombre")
    .in("id", [delivery.pedido.id, agencia.pedido.id]);
  expect(pedidos).toEqual([
    { estado: "reservado", datos_en: null, datos_nombre: null },
    { estado: "reservado", datos_en: null, datos_nombre: null },
  ]);
});

test("después de enviar, el enlace muestra que ya recibimos los datos y no acepta otros; un pedido que ya no está Reservado no recibe datos", async ({
  page,
  request,
}) => {
  const enviado = await clienteEligio(request, [DELIVERY], "delivery");
  // El cliente abrió el enlace dos veces.
  const otraPestana = await page.context().newPage();
  await page.goto(enviado.enlace);
  await otraPestana.goto(enviado.enlace);
  await enviarDatos(page, { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678", direccion: "Jr. Ucayali 456" });
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();
  // Aunque el dueño lo vuelva a Reservado: los datos se dejan una sola vez.
  const { error: errorAlVolver } = await (await sesionDe(enviado.cuenta))
    .from("pedidos")
    .update({ estado: "reservado" })
    .eq("id", enviado.pedido.id);
  if (errorAlVolver) throw errorAlVolver;
  await enviarDatos(otraPestana, { nombre: "Otra Persona", documento_tipo: "dni", documento: "87654321", direccion: "Av. Otra 1" });
  await expect(otraPestana.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Tus datos de envío" })).toHaveCount(0);
  const { data: guardado } = await admin.from("pedidos").select("datos_nombre, datos_direccion").eq("id", enviado.pedido.id).single();
  expect(guardado).toEqual({ datos_nombre: "Ana Pérez Quispe", datos_direccion: "Jr. Ucayali 456" });
  const recibidos = (await enviosAMeta(enviado.meta)).filter((cuerpo) => "text" in cuerpo);
  expect(recibidos).toHaveLength(1);

  const cancelado = await clienteEligio(request, [DELIVERY], "delivery");
  await page.goto(cancelado.enlace);
  // El dueño lo cancela mientras el cliente llena el formulario.
  const { error } = await (await sesionDe(cancelado.cuenta)).from("pedidos").update({ estado: "cancelado" }).eq("id", cancelado.pedido.id);
  if (error) throw error;
  await enviarDatos(page, { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678", direccion: "Jr. Ucayali 456" });
  await expect(page.getByRole("heading", { name: "Este pedido ya no recibe datos" })).toBeVisible();
  await expect(page.getByText("Escríbele a la tienda por WhatsApp.")).toBeVisible();
  const { data: sinDatos } = await admin.from("pedidos").select("estado, datos_en").eq("id", cancelado.pedido.id).single();
  expect(sinDatos).toEqual({ estado: "cancelado", datos_en: null });
});

test("un enlace que no existe, o el de un pedido de otra tienda, muestra que no encontramos el pedido", async ({
  page,
  request,
}) => {
  const suyo = await clienteEligio(request, [DELIVERY], "delivery");
  const deOtraTienda = await clienteEligio(request, [DELIVERY], "delivery");
  const slug = suyo.tienda.slug;
  for (const enlace of [
    `/${slug}/datos/0b6f3b1e-9a5c-4c1e-8f3a-2d7e4b9c6a10`,
    `/${slug}/datos/no-es-un-enlace`,
    // El enlace de un pedido de otra tienda, con el link de esta.
    `/${slug}/datos/${deOtraTienda.pedido.enlace}`,
  ]) {
    await page.goto(enlace);
    await expect(page.getByRole("heading", { name: "Pedido no encontrado" }), enlace).toBeVisible();
    await expect(page.getByText("Revisa el enlace que te mandamos por WhatsApp.")).toBeVisible();
  }
});

test("si Meta falla al confirmar, o la tienda ya no tiene su WhatsApp conectado, los datos quedan guardados y el cliente ve que los recibimos", async ({
  page,
  request,
}) => {
  const datos = { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678", direccion: "Jr. Ucayali 456" };
  const conFalla = await clienteEligio(request, [DELIVERY], "delivery");
  await fallaDeMeta(conFalla.meta, "mensaje");
  const desconectada = await clienteEligio(request, [DELIVERY], "delivery");
  // El dueño quitó la plataforma de su WhatsApp.
  const quitada = { event: "PARTNER_REMOVED", waba_info: { waba_id: desconectada.meta.waba } };
  const aviso = { object: "whatsapp_business_account", entry: [{ id: "100200300400500", changes: [{ field: "account_update", value: quitada }] }] };
  expect((await enviarAviso(request, aviso)).status()).toBe(200);

  for (const { enlace } of [conFalla, desconectada]) {
    await page.goto(enlace);
    await enviarDatos(page, datos);
    await expect(page.getByRole("heading", { name: "Recibimos tus datos" }), enlace).toBeVisible();
  }
  const { data: pedidos } = await admin
    .from("pedidos")
    .select("estado, datos_nombre")
    .in("id", [conFalla.pedido.id, desconectada.pedido.id]);
  expect(pedidos).toEqual([
    { estado: "falta_pago", datos_nombre: "Ana Pérez Quispe" },
    { estado: "falta_pago", datos_nombre: "Ana Pérez Quispe" },
  ]);
  // Sin su WhatsApp conectado, la tienda no le escribe al cliente.
  expect((await enviosAMeta(desconectada.meta)).filter((cuerpo) => "text" in cuerpo)).toEqual([]);
});

test("nadie sin el enlace puede leer ni cambiar los datos del cliente; el dueño los ve, pero no los cambia, y no puede guardarlos como el cliente", async ({
  request,
}) => {
  const { cuenta, pedido } = await clienteEligio(request, [DELIVERY], "delivery");
  const otro = await tiendaConectada();
  const validos = { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678", direccion: "Jr. Ucayali 456", agencia: "", ciudad: "" };
  // Como lo guarda el servidor, con el enlace.
  const { error } = await admin.rpc("guardar_datos_del_cliente", { enlace_del_pedido: pedido.enlace, ...validos });
  if (error) throw error;
  const comoDueno = await sesionDe(cuenta);
  const comoOtro = await sesionDe(otro.cuenta);
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  const otrosDatos = { enlace_del_pedido: pedido.enlace, ...validos, nombre: "Otra Persona" };

  for (const intento of [
    sinSesion.from("pedidos").select("datos_nombre"),
    sinSesion.rpc("guardar_datos_del_cliente", otrosDatos),
    comoDueno.rpc("guardar_datos_del_cliente", otrosDatos),
    comoOtro.rpc("guardar_datos_del_cliente", otrosDatos),
    comoDueno.from("pedidos").update({ datos_nombre: "Otra Persona" }).eq("id", pedido.id),
    comoDueno.from("pedidos").update({ datos_en: null }).eq("id", pedido.id),
    comoDueno.from("pedidos").update({ enlace: crypto.randomUUID() }).eq("id", pedido.id),
  ]) {
    expect((await intento).error?.code).toBe("42501");
  }
  expect((await comoOtro.from("pedidos").select("datos_nombre").eq("id", pedido.id)).data).toEqual([]);
  expect((await comoDueno.from("pedidos").select("datos_nombre, datos_documento").eq("id", pedido.id)).data).toEqual([
    { datos_nombre: "Ana Pérez Quispe", datos_documento: "12345678" },
  ]);
});

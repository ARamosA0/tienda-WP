import { createClient } from "@supabase/supabase-js";
import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  archivoDeCliente,
  avisoDeMensajes,
  borrarCuentasCreadas,
  clienteEligio,
  entrarComoDuenoConTienda,
  enviarAviso,
  enviosAMeta,
  mediosDeMeta,
  sesionDe,
  textoDeCliente,
  tiendaConectada,
  tiendaConEnvios,
  toqueDeCliente,
  DELIVERY,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

const seccion = (page: Page) => page.getByRole("region", { name: "Modo del chat" });

test("el dueño elige Manual y queda así al volver al panel; empieza en Automático y puede volver", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await expect(seccion(page).getByLabel("Automático")).toBeChecked();

  await seccion(page).getByLabel("Manual").check();
  await seccion(page).getByRole("button", { name: "Guardar modo del chat" }).click();
  await expect(seccion(page).getByRole("status")).toHaveText("Guardado.");
  // Activa antes de escribir: al activarse, React volvería a poner lo guardado.
  await page.reload({ waitUntil: "networkidle" });
  await expect(seccion(page).getByLabel("Manual")).toBeChecked();

  await seccion(page).getByLabel("Automático").check();
  await seccion(page).getByRole("button", { name: "Guardar modo del chat" }).click();
  await expect(seccion(page).getByRole("status")).toHaveText("Guardado.");
  await page.reload();
  await expect(seccion(page).getByLabel("Automático")).toBeChecked();
});

// Como lo guarda el dueño desde el panel.
async function aManual({ cuenta, tienda }: { cuenta: Parameters<typeof sesionDe>[0]; tienda: { id: number } }) {
  const { error } = await (await sesionDe(cuenta)).from("tiendas").update({ modo_del_chat: "manual" }).eq("id", tienda.id);
  if (error) throw error;
}

test("en Manual, un carrito crea el pedido y el cliente recibe solo el mensaje de recibido, sin botones de envío", async ({
  request,
}) => {
  const conectada = await tiendaConEnvios([DELIVERY]);
  await aManual(conectada);
  const { tienda, meta, whatsapp, carrito } = conectada;
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);

  expect(await enviosAMeta(meta)).toEqual([
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "51911222333",
      type: "text",
      text: { body: "¡Gracias! Recibimos tu pedido. Te escribimos pronto por aquí para coordinar el envío y el pago." },
    },
  ]);
  const { data: pedidos } = await admin.from("pedidos").select("numero, estado, total_centimos").eq("tienda_id", tienda.id);
  expect(pedidos).toEqual([{ numero: 1, estado: "reservado", total_centimos: 3500 }]);
});

test("en Manual, un toque de envío que llegó antes del cambio no se anota ni se responde, y el formulario de datos ya no recibe datos", async ({
  page,
  request,
}) => {
  const conBotones = await tiendaConEnvios([DELIVERY]);
  const { tienda, meta, whatsapp, carrito } = conBotones;
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);
  const { data: pedido } = await admin.from("pedidos").select("id").eq("tienda_id", tienda.id).single();
  await aManual(conBotones);
  const toque = toqueDeCliente(`envio:${pedido!.id}:delivery`, "Delivery");
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [toque]))).status()).toBe(200);
  expect(await enviosAMeta(meta)).toHaveLength(1);
  const { data: sinEnvio } = await admin.from("pedidos").select("envio_tipo").eq("id", pedido!.id).single();
  expect(sinEnvio?.envio_tipo).toBeNull();

  const conEnlace = await clienteEligio(request, [DELIVERY], "delivery");
  await aManual(conEnlace);
  await page.goto(conEnlace.enlace);
  await expect(page.getByRole("heading", { name: "Este pedido ya no recibe datos" })).toBeVisible();
  await expect(page.getByText("Escríbele a la tienda por WhatsApp.")).toBeVisible();
  const { data: guardado, error } = await admin.rpc("guardar_datos_del_cliente", {
    enlace_del_pedido: conEnlace.pedido.enlace,
    nombre: "Ana Pérez Quispe",
    documento_tipo: "dni",
    documento: "12345678",
    direccion: "Jr. Ucayali 456",
    agencia: "",
    ciudad: "",
  });
  expect(error).toBeNull();
  expect(guardado).toBeNull();
  const { data: sinDatos } = await admin.from("pedidos").select("estado, datos_en").eq("id", conEnlace.pedido.id).single();
  expect(sinDatos).toEqual({ estado: "reservado", datos_en: null });
});

test("en Manual, un comprobante no se adjunta ni se responde", async ({ request }) => {
  const eligio = await clienteEligio(request, [DELIVERY], "delivery");
  const { cuenta, meta, whatsapp, pedido } = eligio;
  const { error } = await (await sesionDe(cuenta)).rpc("guardar_pago_manual", { datos: "Yape: 987 654 321" });
  if (error) throw error;
  const { data: porPagar, error: errorAlGuardar } = await admin.rpc("guardar_datos_del_cliente", {
    enlace_del_pedido: pedido.enlace,
    nombre: "Ana Pérez Quispe",
    documento_tipo: "dni",
    documento: "12345678",
    direccion: "Jr. Ucayali 456",
    agencia: "",
    ciudad: "",
  });
  if (errorAlGuardar) throw errorAlGuardar;
  expect(porPagar.forma).toBe("manual");
  await aManual(eligio);
  const antes = (await enviosAMeta(meta)).length;

  await mediosDeMeta(meta, {
    "4001": { mime_type: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==" },
  });
  const foto = archivoDeCliente("image", { id: "4001", mime_type: "image/png" });
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [foto]))).status()).toBe(200);

  expect(await enviosAMeta(meta)).toHaveLength(antes);
  const { data: comprobantes } = await admin.from("comprobantes").select("mensaje_id").eq("pedido_id", pedido.id);
  expect(comprobantes).toEqual([]);
});

test("ningún otro dueño, ni nadie sin sesión, puede cambiar el modo de una tienda, y el dueño no puede cambiar otra columna de su tienda", async () => {
  const { cuenta, tienda } = await tiendaConectada();
  const otro = await tiendaConectada();
  const comoDueno = await sesionDe(cuenta);
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

  const { data: cambiadas } = await (await sesionDe(otro.cuenta))
    .from("tiendas")
    .update({ modo_del_chat: "manual" })
    .eq("id", tienda.id)
    .select("id");
  expect(cambiadas).toEqual([]);
  for (const intento of [
    sinSesion.from("tiendas").update({ modo_del_chat: "manual" }).eq("id", tienda.id),
    comoDueno.from("tiendas").update({ slug: "otro-link" }).eq("id", tienda.id),
    comoDueno.from("tiendas").update({ dueno_id: otro.cuenta.id }).eq("id", tienda.id),
  ]) {
    expect((await intento).error?.code).toBe("42501");
  }
  const { error } = await comoDueno.from("tiendas").update({ modo_del_chat: "a medias" }).eq("id", tienda.id);
  expect(error?.message).toContain("tiendas_modo_del_chat");

  const { data } = await admin.from("tiendas").select("slug, modo_del_chat").eq("id", tienda.id).single();
  expect(data).toEqual({ slug: tienda.slug, modo_del_chat: "automatico" });
});

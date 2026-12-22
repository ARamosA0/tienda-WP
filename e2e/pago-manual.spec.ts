import { createClient } from "@supabase/supabase-js";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  admin,
  archivoDeCliente,
  avisoDeMensajes,
  borrarCuentasCreadas,
  clienteEligio,
  conectarMercadoPago,
  entrar,
  entrarComoDuenoConTienda,
  enviarAviso,
  enviarDatos,
  enviosAMeta,
  fallaDeMeta,
  llamadasAMeta,
  mediosDeMeta,
  sesionDe,
  tiendaConectada,
  DELIVERY,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

const seccion = (page: Page) => page.getByRole("region", { name: "Pago manual" });
const PAGO_MANUAL = "Yape: 987 654 321 a nombre de Ana Pérez\nBCP soles: 191-1234567-0-12, CCI 002-191-001234567012-55";

test("el dueño guarda sus datos de pago manual, y al recargar siguen ahí; vacíos, la tienda deja de ofrecerlo", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const campo = () => seccion(page).getByLabel("Datos para el pago manual");

  await campo().fill(PAGO_MANUAL);
  await seccion(page).getByRole("button", { name: "Guardar pago manual" }).click();
  await expect(seccion(page).getByRole("status")).toHaveText("Guardado.");
  // Activa antes de escribir: al activarse, React volvería a poner lo guardado.
  await page.reload({ waitUntil: "networkidle" });
  await expect(campo()).toHaveValue(PAGO_MANUAL);

  await campo().fill("  ");
  await seccion(page).getByRole("button", { name: "Guardar pago manual" }).click();
  await expect(seccion(page).getByRole("status")).toHaveText("Guardado.");
  await page.reload();
  await expect(campo()).toHaveValue("");
  const { data } = await admin.from("pagos_manuales").select("datos").eq("tienda_id", tienda.id);
  expect(data).toEqual([]);
});

test("datos de pago de más de 500 caracteres muestran qué corregir y no se guardan", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  const campo = () => seccion(page).getByLabel("Datos para el pago manual");
  await campo().fill(PAGO_MANUAL);
  await seccion(page).getByRole("button", { name: "Guardar pago manual" }).click();
  await expect(seccion(page).getByRole("status")).toHaveText("Guardado.");

  const largos = "Y".repeat(501);
  await campo().fill(largos);
  await seccion(page).getByRole("button", { name: "Guardar pago manual" }).click();
  await expect(seccion(page).getByRole("alert")).toHaveText("Los datos de pago pueden tener hasta 500 caracteres.");
  await expect(campo()).toHaveValue(largos);
  await page.reload();
  await expect(campo()).toHaveValue(PAGO_MANUAL);
});

const DATOS = { nombre: "Ana Pérez Quispe", documento_tipo: "dni", documento: "12345678", direccion: "Jr. Ucayali 456" };

test("solo con pago manual, al dejar sus datos, el cliente recibe el total, los datos de pago y el pedido del comprobante; el formulario no pregunta cómo pagar", async ({
  page,
  request,
}) => {
  const eligio = await clienteEligio(request, [DELIVERY], "delivery");
  const { error } = await (await sesionDe(eligio.cuenta)).rpc("guardar_pago_manual", { datos: PAGO_MANUAL });
  if (error) throw error;

  await page.goto(eligio.enlace);
  await expect(page.getByRole("heading", { name: "Tus datos para el pedido 1" })).toBeVisible();
  await expect(page.getByRole("group", { name: "¿Cómo quieres pagar?" })).toHaveCount(0);
  await enviarDatos(page, DATOS);
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();

  expect((await enviosAMeta(eligio.meta)).at(-1)).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "51911222333",
    type: "text",
    text: {
      body: `Recibimos tus datos. Total a pagar: S/ 45.00. Paga con estos datos:\n\n${PAGO_MANUAL}\n\nDespués, envía por aquí la foto o el PDF de tu comprobante.`,
    },
  });
  const { data: pedido } = await admin.from("pedidos").select("forma_de_pago").eq("id", eligio.pedido.id).single();
  expect(pedido?.forma_de_pago).toBe("manual");
});

test("con las dos formas, el formulario pregunta cómo pagar: Mercado Pago manda el botón Pagar y pago manual manda los datos; el dueño ve la forma de pago en Pedidos", async ({
  page,
  request,
}) => {
  const conMercadoPago = await clienteEligio(request, [DELIVERY], "delivery");
  const conPagoManual = await clienteEligio(request, [DELIVERY], "delivery");
  for (const { tienda, cuenta } of [conMercadoPago, conPagoManual]) {
    await conectarMercadoPago(tienda.id);
    const { error } = await (await sesionDe(cuenta)).rpc("guardar_pago_manual", { datos: PAGO_MANUAL });
    if (error) throw error;
  }
  const pregunta = page.getByRole("group", { name: "¿Cómo quieres pagar?" });
  const ultimo = async (meta: { codigo: string; numeroId: string }) => (await enviosAMeta(meta)).at(-1) as Record<string, unknown>;

  await page.goto(conMercadoPago.enlace);
  await expect(pregunta.getByLabel("Mercado Pago", { exact: true })).toBeChecked();
  await enviarDatos(page, DATOS);
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();
  expect(await ultimo(conMercadoPago.meta)).toMatchObject({
    type: "interactive",
    interactive: { type: "cta_url", action: { parameters: { display_text: "Pagar" } } },
  });

  await page.goto(conPagoManual.enlace);
  await pregunta.getByLabel("Transferencia, Yape o Plin", { exact: true }).check();
  await enviarDatos(page, DATOS);
  await expect(page.getByRole("heading", { name: "Recibimos tus datos" })).toBeVisible();
  expect(await ultimo(conPagoManual.meta)).toMatchObject({
    type: "text",
    text: { body: expect.stringContaining(`Paga con estos datos:\n\n${PAGO_MANUAL}`) },
  });

  await entrar(page, conPagoManual.cuenta);
  await page.getByRole("link", { name: "Pedidos" }).click();
  await expect(page.getByRole("article", { name: "Pedido 1" })).toContainText("Forma de pago: Pago manual");
  const { data } = await admin.from("pedidos").select("forma_de_pago").eq("id", conMercadoPago.pedido.id).single();
  expect(data?.forma_de_pago).toBe("mercado_pago");
});

// Un pedido de S/ 45.00 en Falta pago, con pago manual: el cliente dejó sus datos en una tienda que solo ofrece eso.
async function porPagarAMano(request: APIRequestContext) {
  const eligio = await clienteEligio(request, [DELIVERY], "delivery");
  const { error } = await (await sesionDe(eligio.cuenta)).rpc("guardar_pago_manual", { datos: PAGO_MANUAL });
  if (error) throw error;
  const { data, error: errorAlGuardar } = await admin.rpc("guardar_datos_del_cliente", {
    enlace_del_pedido: eligio.pedido.enlace,
    ...DATOS,
    agencia: "",
    ciudad: "",
  });
  if (errorAlGuardar) throw errorAlGuardar;
  expect(data.forma).toBe("manual");
  return eligio;
}

// Una imagen PNG de 1 × 1 y un PDF mínimo.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");
const RECIBIDO = "Recibimos tu comprobante. La tienda lo revisa y te confirma por aquí.";
const textosA = async (meta: { codigo: string; numeroId: string }) =>
  (await enviosAMeta(meta)).flatMap((cuerpo) => ("text" in cuerpo ? [(cuerpo.text as { body: string }).body] : []));

test("cuando el cliente manda la foto o el PDF de su comprobante, queda adjunto a su pedido, el cliente recibe la confirmación, y el dueño lo abre desde Pedidos", async ({
  page,
  request,
}) => {
  const { cuenta, meta, whatsapp } = await porPagarAMano(request);
  await mediosDeMeta(meta, {
    "1001": { mime_type: "image/png", base64: PNG },
    "1002": { mime_type: "application/pdf", base64: PDF },
  });
  for (const archivo of [
    archivoDeCliente("image", { id: "1001", mime_type: "image/png" }),
    archivoDeCliente("document", { id: "1002", mime_type: "application/pdf" }),
  ]) {
    expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [archivo]))).status()).toBe(200);
  }
  expect(await textosA(meta)).toEqual([RECIBIDO, RECIBIDO]);

  await entrar(page, cuenta);
  await page.getByRole("link", { name: "Pedidos" }).click();
  const pedido = page.getByRole("article", { name: "Pedido 1" });
  await expect(pedido.getByLabel("Estado")).toHaveValue("falta_pago");
  for (const [nombre, base64, tipo] of [
    ["Comprobante 1", PNG, "image/png"],
    ["Comprobante 2", PDF, "application/pdf"],
  ]) {
    const href = await pedido.getByRole("link", { name: nombre }).getAttribute("href");
    const archivo = await request.get(href!);
    expect(archivo.headers()["content-type"], nombre).toBe(tipo);
    expect((await archivo.body()).toString("base64"), nombre).toBe(base64);
  }
});

test("un aviso repetido del comprobante se guarda y responde una vez; un archivo que no es foto ni PDF, de más de 10 MB, o de un cliente sin un pedido por pagar a mano, no se guarda ni se responde; si Meta falla al descargar, el aviso da error y al reintentar se guarda", async ({
  request,
}) => {
  const { meta, whatsapp, pedido } = await porPagarAMano(request);
  await mediosDeMeta(meta, {
    "2001": { mime_type: "image/jpeg", base64: PNG },
    "2002": { mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", base64: PDF },
    "2003": { mime_type: "image/png", bytes: 10 * 1024 * 1024 + 1 },
    "2004": { mime_type: "image/png", base64: PNG },
    "2005": { mime_type: "image/png", base64: PNG },
  });
  const avisar = async (archivo: object) => (await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [archivo]))).status();
  const repetido = archivoDeCliente("image", { id: "2001", mime_type: "image/jpeg" });
  expect(await avisar(repetido)).toBe(200);
  expect(await avisar(repetido)).toBe(200);
  expect(await avisar(archivoDeCliente("document", { id: "2002", mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }))).toBe(200);
  expect(await avisar(archivoDeCliente("image", { id: "2003", mime_type: "image/png" }))).toBe(200);
  const deOtroCliente = { ...archivoDeCliente("image", { id: "2004", mime_type: "image/png" }), from: "51955666777", from_user_id: "PE.88812208655302741000" };
  expect(await avisar(deOtroCliente)).toBe(200);
  const conFalla = archivoDeCliente("image", { id: "2005", mime_type: "image/png" });
  await fallaDeMeta(meta, "medio");
  expect(await avisar(conFalla)).toBe(500);
  await fallaDeMeta(meta);
  expect(await avisar(conFalla)).toBe(200);

  const { data: guardados } = await admin.from("comprobantes").select("mensaje_id").eq("pedido_id", pedido.id).order("recibido_en");
  expect(guardados).toEqual([{ mensaje_id: repetido.id }, { mensaje_id: conFalla.id }]);
  expect(await textosA(meta)).toEqual([RECIBIDO, RECIBIDO]);
  // El repetido no se descarga otra vez.
  const rutas = ((await llamadasAMeta(meta.codigo)) as { ruta: string }[]).map(({ ruta }) => ruta);
  expect(rutas.filter((ruta) => ruta === "/2001")).toHaveLength(1);
  // El de más de 10 MB no se descarga: Meta dice antes cuánto pesa.
  expect(rutas).not.toContain("/descargas/2003");
});

test("ningún otro dueño, ni nadie sin sesión, puede ver ni cambiar los datos de pago de una tienda ni sus comprobantes; solo el servidor guarda comprobantes", async ({
  request,
}) => {
  const { cuenta, tienda, meta, whatsapp, pedido } = await porPagarAMano(request);
  await mediosDeMeta(meta, { "3001": { mime_type: "image/png", base64: PNG } });
  const foto = archivoDeCliente("image", { id: "3001", mime_type: "image/png" });
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [foto]))).status()).toBe(200);
  const { data: comprobante, error } = await admin.from("comprobantes").select("ruta").eq("pedido_id", pedido.id).single();
  if (error) throw error;
  const otro = await tiendaConectada();
  const comoOtro = await sesionDe(otro.cuenta);
  const comoDueno = await sesionDe(cuenta);
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

  for (const intento of [
    sinSesion.from("pagos_manuales").select("datos"),
    sinSesion.rpc("guardar_pago_manual", { datos: "Yape: 900 000 000" }),
    sinSesion.from("comprobantes").select("ruta"),
    comoOtro.from("pagos_manuales").insert({ tienda_id: tienda.id, datos: "Yape: 900 000 000" }),
    comoDueno.from("pagos_manuales").update({ datos: "Yape: 900 000 000" }).eq("tienda_id", tienda.id),
    // Los comprobantes los guarda el servidor, con lo que manda el cliente por el chat.
    comoDueno.from("comprobantes").insert({ mensaje_id: "wamid.falso", pedido_id: pedido.id, ruta: comprobante.ruta }),
  ]) {
    expect((await intento).error?.code).toBe("42501");
  }
  expect((await comoOtro.from("pagos_manuales").select("datos").eq("tienda_id", tienda.id)).data).toEqual([]);
  expect((await comoOtro.from("comprobantes").select("ruta")).data).toEqual([]);
  await comoOtro.from("pagos_manuales").delete().eq("tienda_id", tienda.id);
  expect((await comoOtro.rpc("guardar_pago_manual", { datos: "Plin: 900 000 000" })).error).toBeNull();
  const { data: suyo } = await admin.from("pagos_manuales").select("datos").eq("tienda_id", tienda.id).single();
  expect(suyo?.datos).toBe(PAGO_MANUAL);

  const comprobantes = (cliente: typeof admin) => cliente.storage.from("comprobantes");
  expect((await comprobantes(comoOtro).createSignedUrl(comprobante.ruta, 60)).error).not.toBeNull();
  expect((await comprobantes(sinSesion).download(comprobante.ruta)).error).not.toBeNull();
  const falso = Buffer.from(PNG, "base64");
  expect((await comprobantes(comoDueno).upload(`${tienda.id}/falso.png`, falso, { contentType: "image/png" })).error).not.toBeNull();
  expect((await comprobantes(comoDueno).createSignedUrl(comprobante.ruta, 60)).error).toBeNull();
});

test("si un comprobante ya no se puede descargar (Meta da un error que no se arregla reintentando, o el archivo ya no está), el aviso responde 200 y no se guarda ni se responde", async ({
  request,
}) => {
  const { meta, whatsapp, pedido } = await porPagarAMano(request);
  await mediosDeMeta(meta, {
    "5001": { mime_type: "image/png", base64: PNG },
    "5002": { mime_type: "image/png", perdido: true },
  });
  const avisar = async (archivo: object) => (await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [archivo]))).status();
  await fallaDeMeta(meta, "medio permanente");
  expect(await avisar(archivoDeCliente("image", { id: "5001", mime_type: "image/png" }))).toBe(200);
  await fallaDeMeta(meta);
  expect(await avisar(archivoDeCliente("image", { id: "5002", mime_type: "image/png" }))).toBe(200);

  const { data: guardados } = await admin.from("comprobantes").select("mensaje_id").eq("pedido_id", pedido.id);
  expect(guardados).toEqual([]);
  expect(await textosA(meta)).toEqual([]);
});

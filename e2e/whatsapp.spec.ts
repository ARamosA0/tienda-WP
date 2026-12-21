import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  admin,
  borrarCuentasCreadas,
  comoLoMuestraMeta,
  crearCuenta,
  dosDuenos,
  entrarComoDuenoConTienda,
  fallaDeMeta,
  linkNuevo,
  llamadasAMeta,
  llamadasAlSdk,
  prepararMeta,
  secretosCon,
  simularRegistroDeMeta,
  tokenGuardado,
  whatsappNuevo,
  type EscenarioDeMeta,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

// Un aviso como los manda Meta: firmado con el secreto de la app, salvo que se pase otra firma.
function enviarAviso(request: APIRequestContext, aviso: object, firma?: string) {
  const cuerpo = JSON.stringify(aviso);
  const firmaDeMeta = `sha256=${createHmac("sha256", process.env.META_APP_SECRET!).update(cuerpo).digest("hex")}`;
  return request.post("/api/whatsapp", {
    data: cuerpo,
    headers: { "content-type": "application/json", "x-hub-signature-256": firma ?? firmaDeMeta },
  });
}

test("la ruta de avisos responde el challenge de Meta con el token de verificación correcto, y 403 con otro", async ({
  request,
}) => {
  const verificar = (token: string) =>
    request.get("/api/whatsapp", {
      params: { "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "1158201444" },
    });

  const bien = await verificar(process.env.META_VERIFY_TOKEN!);
  expect(bien.status()).toBe(200);
  expect(await bien.text()).toBe("1158201444");

  const mal = await verificar("otro-token");
  expect(mal.status()).toBe(403);
  expect(await mal.text()).not.toContain("1158201444");
});

test("un aviso sin firma válida recibe 401; con la firma de Meta, 200", async ({ request }) => {
  const aviso = { object: "whatsapp_business_account", entry: [] };
  expect((await enviarAviso(request, aviso, "")).status()).toBe(401);
  expect((await enviarAviso(request, aviso, "sha256=" + "0".repeat(64))).status()).toBe(401);
  expect((await enviarAviso(request, aviso)).status()).toBe(200);
});

// La hora de un aviso de Meta, en segundos. Hacia arriba: no es anterior a una conexión de este mismo segundo.
const ahora = () => Math.ceil(Date.now() / 1000);

// El dueño abre el registro de Meta desde su panel, y Meta responde con el escenario.
async function conectar(page: Page, escenario: EscenarioDeMeta) {
  await simularRegistroDeMeta(page, escenario);
  await page.getByRole("button", { name: "Conectar WhatsApp" }).click();
  await page.getByRole("dialog", { name: "Conectar WhatsApp" }).getByRole("button", { name: "Continuar con Meta" }).click();
}

// Cómo termina el registro cuando el dueño conecta el número de su app WhatsApp Business.
const terminado = (meta: { codigo: string; waba: string }) => ({
  evento: { event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING", data: { waba_id: meta.waba } },
  codigo: meta.codigo,
});

test("'Conectar WhatsApp' avisa qué deja de funcionar en la app y abre el registro de Meta para un número de la app WhatsApp Business", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  await simularRegistroDeMeta(page);

  await page.getByRole("button", { name: "Conectar WhatsApp" }).click();
  const dialogo = page.getByRole("dialog", { name: "Conectar WhatsApp" });
  await expect(dialogo).toContainText("Conecta el número que usas en tu app WhatsApp Business");
  for (const queDejaDeFuncionar of [
    "el catálogo",
    "los pedidos",
    "los mensajes de bienvenida y de ausencia",
    "las respuestas rápidas",
    "las etiquetas",
  ]) {
    await expect(dialogo).toContainText(queDejaDeFuncionar);
  }
  await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();

  // La configuración de la app de Meta y el registro de un número de la app WhatsApp Business (coexistencia).
  await expect.poll(() => llamadasAlSdk(page)).toEqual({
    init: expect.objectContaining({ appId: "app-de-prueba" }),
    login: {
      config_id: "config-de-prueba",
      response_type: "code",
      override_default_response_type: true,
      extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    },
  });
});

test("al terminar el registro de Meta, el dueño ve 'Conectado' con su número y cómo pagarle a Meta; la plataforma queda suscrita a sus avisos y guarda su token", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(meta));

  const whatsapp = page.getByRole("definition").filter({ hasText: tienda.whatsapp });
  await expect(whatsapp).toContainText("Conectado");
  await expect(page.getByRole("button", { name: "Conectar WhatsApp" })).toHaveCount(0);
  await expect(page.getByText("Meta te cobra a ti los mensajes que envía tu tienda")).toBeVisible();
  await expect(page.getByRole("link", { name: "WhatsApp Manager" })).toHaveAttribute(
    "href",
    "https://business.facebook.com/wa/manage/home/",
  );

  expect(await llamadasAMeta(meta.codigo)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        metodo: "GET",
        ruta: "/oauth/access_token",
        parametros: { client_id: "app-de-prueba", client_secret: "secreto-de-prueba", code: meta.codigo },
      }),
      expect.objectContaining({ metodo: "POST", ruta: `/${meta.waba}/subscribed_apps`, token: `token-de-${meta.codigo}` }),
    ]),
  );
  const { data: conexion } = await admin
    .from("conexiones_whatsapp")
    .select("waba_id, numero_id, estado")
    .eq("tienda_id", tienda.id)
    .single();
  expect(conexion).toEqual({ waba_id: meta.waba, numero_id: meta.numeroId, estado: "conectado" });
  expect(tokenGuardado(tienda.id)).toBe(`token-de-${meta.codigo}`);
});

test("después de suscribirse a los avisos, la plataforma pide a Meta los contactos y el historial del número, como exige la coexistencia", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(meta));
  await expect(page.getByRole("definition").filter({ hasText: tienda.whatsapp })).toContainText("Conectado");

  const token = `token-de-${meta.codigo}`;
  expect(await llamadasAMeta(meta.codigo)).toEqual([
    expect.objectContaining({ metodo: "GET", ruta: "/oauth/access_token" }),
    expect.objectContaining({ metodo: "GET", ruta: `/${meta.waba}/phone_numbers`, token }),
    expect.objectContaining({ metodo: "POST", ruta: `/${meta.waba}/subscribed_apps`, token }),
    expect.objectContaining({
      metodo: "POST",
      ruta: `/${meta.numeroId}/smb_app_data`,
      token,
      cuerpo: { messaging_product: "whatsapp", sync_type: "smb_app_state_sync" },
    }),
    expect.objectContaining({
      metodo: "POST",
      ruta: `/${meta.numeroId}/smb_app_data`,
      token,
      cuerpo: { messaging_product: "whatsapp", sync_type: "history" },
    }),
  ]);
});

test("si el dueño conecta un número distinto del de su tienda, la tienda pasa a usarlo, también en el botón de WhatsApp del catálogo", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" });
  if (error) throw error;
  const otro = `+51${whatsappNuevo()}`;
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(otro) });
  await conectar(page, terminado(meta));
  await expect(page.getByRole("definition").filter({ hasText: otro })).toContainText("Conectado");

  await page.goto(`/${tienda.slug}`);
  await page.getByRole("button", { name: "Agregar" }).click();
  const enlace = page.getByRole("link", { name: "Enviar pedido por WhatsApp" });
  const url = new URL((await enlace.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe(`https://wa.me/${otro.slice(1)}`);
});

test("si el número no es de Perú, o la cuenta ya está conectada a otra tienda, el panel dice por qué, no conecta nada y Meta no recibe la suscripción", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const deOtraTienda = `+51${whatsappNuevo()}`;
  const { data: otra, error } = await admin
    .from("tiendas")
    .insert({ slug: `otra-${tienda.slug}`, whatsapp: deOtraTienda, dueno_id: (await crearCuenta()).id })
    .select("id")
    .single();
  if (error) throw error;
  // La otra tienda ya conectó su cuenta.
  const suCuenta = await prepararMeta({ telefono: comoLoMuestraMeta(deOtraTienda) });
  const { error: errorAlConectar } = await admin.rpc("conectar_whatsapp", {
    en_tienda: otra.id,
    waba_id: suCuenta.waba,
    numero_id: suCuenta.numeroId,
    whatsapp: deOtraTienda,
    token: `token-de-${suCuenta.codigo}`,
  });
  if (errorAlConectar) throw errorAlConectar;
  const dialogo = page.getByRole("dialog", { name: "Conectar WhatsApp" });

  await simularRegistroDeMeta(page);
  await page.getByRole("button", { name: "Conectar WhatsApp" }).click();
  for (const [meta, mensaje] of [
    [
      // Un número de Argentina.
      await prepararMeta({ telefono: "+54 9 11 2345-6789" }),
      "Solo se pueden conectar números de Perú. Conecta el número de Perú que usas en tu app WhatsApp Business.",
    ],
    [
      await prepararMeta({ telefono: comoLoMuestraMeta(`+51${whatsappNuevo()}`), waba: suCuenta.waba }),
      "Esa cuenta de WhatsApp ya está conectada a otra tienda.",
    ],
  ] as const) {
    await simularRegistroDeMeta(page, terminado(meta));
    await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();
    await expect(dialogo.getByRole("alert")).toHaveText(mensaje);
    // Ni la suscripción ni las sincronizaciones: Meta mandaría los chats de un número que no se conectó.
    const llamadas: { metodo: string; ruta: string }[] = await llamadasAMeta(meta.codigo);
    expect(llamadas.map(({ metodo, ruta }) => `${metodo} ${ruta}`)).toEqual([
      "GET /oauth/access_token",
      `GET /${meta.waba}/phone_numbers`,
    ]);
  }

  const { data: guardada } = await admin
    .from("tiendas")
    .select("whatsapp, conexiones_whatsapp (estado)")
    .eq("id", tienda.id)
    .single();
  expect(guardada).toEqual({ whatsapp: tienda.whatsapp, conexiones_whatsapp: null });
});

test("si el número que se conecta lo usa otra tienda, pasa a la tienda que lo comprobó con Meta, y la otra queda sin número y desconectada", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  // Otra tienda escribió ese número al crearse, y hasta lo conectó: Meta deja un número en una sola cuenta,
  // así que la conexión que vale es la última que Meta comprobó.
  const { tienda: otra, whatsapp: suNumero } = await tiendaConectada();

  await conectar(page, terminado(await prepararMeta({ telefono: comoLoMuestraMeta(suNumero) })));
  await expect(page.getByRole("definition").filter({ hasText: suNumero })).toContainText("Conectado");

  const { data: guardadas } = await admin
    .from("tiendas")
    .select("id, whatsapp, conexiones_whatsapp (estado)")
    .in("id", [tienda.id, otra.id]);
  expect(guardadas).toEqual(
    expect.arrayContaining([
      { id: tienda.id, whatsapp: suNumero, conexiones_whatsapp: { estado: "conectado" } },
      { id: otra.id, whatsapp: null, conexiones_whatsapp: { estado: "desconectado" } },
    ]),
  );
});

test("si el dueño cancela el registro, si Meta da un error, o si elige un número que no está en la app WhatsApp Business, el panel dice qué pasó y no conecta nada", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const dialogo = page.getByRole("dialog", { name: "Conectar WhatsApp" });
  const aviso = dialogo.getByRole("alert");
  const otraVez = async (escenario: EscenarioDeMeta) => {
    await simularRegistroDeMeta(page, escenario);
    await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();
  };
  const cancelado = "Cerraste el registro de Meta antes de terminar. Tu WhatsApp no se conectó.";

  await conectar(page, { evento: { event: "CANCEL", data: { current_step: "PHONE_NUMBER_SETUP" } } });
  await expect(aviso).toHaveText(cancelado);

  await otraVez({
    evento: {
      event: "ERROR",
      data: { error_message: "Something went wrong", error_code: "524126", session_id: "f34b", timestamp: "1700000000000" },
    },
  });
  await expect(aviso).toHaveText("Meta no pudo terminar el registro. Tu WhatsApp no se conectó: intenta de nuevo.");

  // FINISH, y no FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING: el número no es el de su app WhatsApp Business.
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await otraVez({ evento: { event: "FINISH", data: { phone_number_id: meta.numeroId, waba_id: meta.waba } }, codigo: meta.codigo });
  await expect(aviso).toHaveText(
    "Ese número no está en la app WhatsApp Business. Conecta el número que usas en tu app WhatsApp Business.",
  );

  // La ventana de Meta se cerró sin avisar nada.
  await otraVez({});
  await expect(aviso).toHaveText(cancelado);

  expect(await llamadasAMeta(meta.codigo)).toEqual([]);
  const { data: conexion } = await admin.from("conexiones_whatsapp").select().eq("tienda_id", tienda.id);
  expect(conexion).toEqual([]);
});

test("si Meta rechaza el código o no da el número, o se corta la conexión, el panel dice qué pasó, no guarda nada y se puede conectar de nuevo", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const dialogo = page.getByRole("dialog", { name: "Conectar WhatsApp" });
  const aviso = dialogo.getByRole("alert");
  // Otro número, para ver que la tienda no cambia de número a medias.
  const telefono = comoLoMuestraMeta(`+51${whatsappNuevo()}`);
  const sinConexion = async () => {
    const { data } = await admin.from("tiendas").select("whatsapp, conexiones_whatsapp (estado)").eq("id", tienda.id).single();
    expect(data).toEqual({ whatsapp: tienda.whatsapp, conexiones_whatsapp: null });
  };

  await conectar(page, terminado(await prepararMeta({ telefono, falla: "codigo" })));
  await expect(aviso).toHaveText("Meta no pudo conectar tu WhatsApp. Vuelve a conectarlo desde el principio.");
  await sinConexion();
  await simularRegistroDeMeta(page, terminado(await prepararMeta({ telefono, falla: "numero" })));
  await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();
  await expect(aviso).toHaveText("Meta no pudo conectar tu WhatsApp. Vuelve a conectarlo desde el principio.");
  await sinConexion();

  // El pedido a la plataforma no llega.
  await page.route("**/panel", (ruta) => ruta.abort(), { times: 1 });
  await simularRegistroDeMeta(page, terminado(await prepararMeta({ telefono })));
  await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();
  await expect(aviso).toHaveText("No pudimos conectar tu WhatsApp. Revisa tu conexión e intenta de nuevo.");
  await sinConexion();

  await simularRegistroDeMeta(page, terminado(await prepararMeta({ telefono })));
  await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();
  await expect(page.getByRole("definition").filter({ hasText: telefono.replace(/ /g, "") })).toContainText("Conectado");
});

test("si Meta falla después de guardar la conexión, el panel muestra 'Falta terminar', y 'Terminar la conexión' hace solo lo que falta", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  const otro = `+51${whatsappNuevo()}`;
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(otro), falla: "suscripcion" });
  await conectar(page, terminado(meta));

  // La tienda ya usa el número conectado.
  const whatsapp = page.getByRole("definition").filter({ hasText: otro });
  await expect(whatsapp).toContainText("Falta terminar");
  await expect(page.getByText("Meta no terminó de conectar tu WhatsApp.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Conectar WhatsApp" })).toHaveCount(0);

  // Meta acepta la suscripción y los contactos, pero falla en el historial.
  await fallaDeMeta(meta, "history");
  const terminar = page.getByRole("button", { name: "Terminar la conexión" });
  await terminar.click();
  await expect(whatsapp.getByRole("alert")).toHaveText("Meta no pudo terminar la conexión. Intenta de nuevo en unos minutos.");
  await expect(whatsapp).toContainText("Falta terminar");

  await fallaDeMeta(meta);
  await terminar.click();
  await expect(whatsapp).toContainText("Conectado");
  await expect(page.getByText("Meta te cobra a ti")).toBeVisible();
  // Meta acepta cada sincronización una sola vez (el Meta falso rechaza la segunda): se pidió solo la que faltaba.
  const llamadas: { ruta: string; cuerpo?: { sync_type: string } }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta.endsWith("/smb_app_data")).map(({ cuerpo }) => cuerpo!.sync_type)).toEqual([
    "smb_app_state_sync",
    "history",
    "history",
  ]);
});

test("cuando el dueño se desconecta desde su app WhatsApp Business, Meta avisa y el panel muestra 'Desconectado' y deja conectar otra vez; un aviso sin firma no cambia nada", async ({
  page,
  request,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(meta));
  const whatsapp = page.getByRole("definition").filter({ hasText: tienda.whatsapp });
  await expect(whatsapp).toContainText("Conectado");

  // Como lo manda Meta: entry[].id es el portafolio del negocio, y la cuenta va en waba_info.
  const desconectado = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "100200300400500",
        time: ahora(),
        changes: [
          {
            field: "account_update",
            value: {
              event: "PARTNER_REMOVED",
              waba_info: { waba_id: meta.waba, owner_business_id: "100200300400500" },
              disconnection_info: { reason: "USER_DISCONNECTED", initiated_by: "BUSINESS" },
            },
          },
        ],
      },
    ],
  };
  expect((await enviarAviso(request, desconectado, "sha256=" + "0".repeat(64))).status()).toBe(401);
  await page.reload();
  await expect(whatsapp).toContainText("Conectado");

  expect((await enviarAviso(request, desconectado)).status()).toBe(200);
  await page.reload();
  await expect(whatsapp).toContainText("Desconectado");
  await expect(page.getByText("Meta te cobra a ti")).toHaveCount(0);

  const otraVez = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(otraVez));
  await expect(whatsapp).toContainText("Conectado");
  await expect(whatsapp).not.toContainText("Desconectado");
  expect(tokenGuardado(tienda.id)).toBe(`token-de-${otraVez.codigo}`);
  // El token de antes ya no sirve: no se guarda.
  expect(secretosCon(`token-de-${meta.codigo}`)).toBe(0);
});

test("los avisos de historial y de contactos, y la desconexión de una cuenta que no es de ninguna tienda, reciben 200 y no cambian nada", async ({
  page,
  request,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(meta));
  await expect(page.getByRole("definition").filter({ hasText: tienda.whatsapp })).toContainText("Conectado");

  const deLaCuenta = (field: string, value: object) => ({
    object: "whatsapp_business_account",
    entry: [{ id: meta.waba, time: 1765900000, changes: [{ field, value }] }],
  });
  const metadata = { display_phone_number: tienda.whatsapp.slice(1), phone_number_id: meta.numeroId };
  const avisos = [
    deLaCuenta("history", {
      messaging_product: "whatsapp",
      metadata,
      history: [
        {
          metadata: { phase: 0, chunk_order: 1, progress: 100 },
          threads: [
            {
              id: "51911222333",
              messages: [
                {
                  from: "51911222333",
                  id: "wamid.prueba",
                  timestamp: "1765800000",
                  type: "text",
                  text: { body: "Hola, ¿tienen polos?" },
                  history_context: { status: "READ" },
                },
              ],
            },
          ],
        },
      ],
    }),
    deLaCuenta("smb_app_state_sync", {
      messaging_product: "whatsapp",
      metadata,
      state_sync: [
        {
          type: "contact",
          contact: { full_name: "Ana Pérez", first_name: "Ana", phone_number: "51911222333" },
          action: "add",
          metadata: { timestamp: "1765800000" },
        },
      ],
    }),
    {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "100200300400500",
          time: 1765900000,
          changes: [
            {
              field: "account_update",
              value: { event: "PARTNER_REMOVED", waba_info: { waba_id: "999888777666555", owner_business_id: "100200300400500" } },
            },
          ],
        },
      ],
    },
  ];
  for (const aviso of avisos) expect((await enviarAviso(request, aviso)).status()).toBe(200);

  const { data } = await admin.from("tiendas").select("whatsapp, conexiones_whatsapp (estado)").eq("id", tienda.id).single();
  expect(data).toEqual({ whatsapp: tienda.whatsapp, conexiones_whatsapp: { estado: "conectado" } });
});

test("ni el botón, ni el aviso antes del registro, ni el estado conectado o desconectado se desbordan en 320 px", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const tienda = await entrarComoDuenoConTienda(page);
  const anchoDePagina = () => page.evaluate(() => document.documentElement.scrollWidth);
  const whatsapp = page.getByRole("definition").filter({ hasText: tienda.whatsapp });
  // El número se lee entero, en una línea, al lado de lo que tenga.
  const numeroEnUnaLinea = async () =>
    expect((await whatsapp.getByText(tienda.whatsapp).boundingBox())!.height).toBeLessThan(30);

  await expect(page.getByRole("button", { name: "Conectar WhatsApp" })).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
  await numeroEnUnaLinea();

  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await simularRegistroDeMeta(page, terminado(meta));
  await page.getByRole("button", { name: "Conectar WhatsApp" }).click();
  const dialogo = page.getByRole("dialog", { name: "Conectar WhatsApp" });
  await expect(dialogo.getByRole("button", { name: "Continuar con Meta" })).toBeEnabled();
  expect(await dialogo.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  const caja = (await dialogo.boundingBox())!;
  expect(caja.x).toBeGreaterThanOrEqual(0);
  expect(caja.x + caja.width).toBeLessThanOrEqual(320);
  expect(await anchoDePagina()).toBe(320);

  await dialogo.getByRole("button", { name: "Continuar con Meta" }).click();
  await expect(whatsapp).toContainText("Conectado");
  await expect(page.getByRole("link", { name: "WhatsApp Manager" })).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
  await numeroEnUnaLinea();

  await enviarAviso(request, {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "100200300400500",
        changes: [{ field: "account_update", value: { event: "PARTNER_REMOVED", waba_info: { waba_id: meta.waba } } }],
      },
    ],
  });
  await page.reload();
  await expect(whatsapp).toContainText("Desconectado");
  await expect(page.getByRole("button", { name: "Conectar WhatsApp" })).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
  await numeroEnUnaLinea();

  // Como queda si Meta falla después de guardar la conexión.
  const { error } = await admin.from("conexiones_whatsapp").update({ estado: "pendiente" }).eq("tienda_id", tienda.id);
  if (error) throw error;
  await page.reload();
  await expect(page.getByRole("button", { name: "Terminar la conexión" })).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
  await numeroEnUnaLinea();
});

test("ningún dueño puede leer un token, ni el suyo, ni ver, conectar o cambiar la conexión de otra tienda", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const wabaDe = (tienda: number) => `${tienda}000111222`;
  // Las dos tiendas conectadas, como las deja el servidor.
  for (const tienda of [suTienda, otraTienda]) {
    const { data, error } = await admin.from("tiendas").select("whatsapp").eq("id", tienda).single();
    if (error) throw error;
    const { error: errorAlConectar } = await admin.rpc("conectar_whatsapp", {
      en_tienda: tienda,
      waba_id: wabaDe(tienda),
      numero_id: `${tienda}000333444`,
      whatsapp: data.whatsapp,
      token: `token-secreto-${tienda}`,
    });
    if (errorAlConectar) throw errorAlConectar;
    const { error: errorAlTerminar } = await admin
      .from("conexiones_whatsapp")
      .update({ estado: "conectado" })
      .eq("tienda_id", tienda);
    if (errorAlTerminar) throw errorAlTerminar;
  }

  // De su conexión ve solo el estado.
  const { data: suya } = await comoDueno.from("conexiones_whatsapp").select("tienda_id, estado");
  expect(suya).toEqual([{ tienda_id: suTienda, estado: "conectado" }]);
  for (const columnas of ["token_id", "waba_id", "numero_id", "sincronizadas", "*"]) {
    const { error } = await comoDueno.from("conexiones_whatsapp").select(columnas);
    expect(error?.code).toBe("42501");
  }
  const { error: errorVault } = await comoDueno.schema("vault").from("decrypted_secrets").select();
  expect(errorVault).not.toBeNull();
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  expect((await sinSesion.from("conexiones_whatsapp").select("tienda_id, estado")).error?.code).toBe("42501");

  // Ni la suya ni la de otra tienda se cambian sin pasar por Meta y el servidor.
  for (const tienda of [suTienda, otraTienda]) {
    const intentos = [
      comoDueno.from("conexiones_whatsapp").update({ estado: "desconectado" }).eq("tienda_id", tienda),
      comoDueno.from("conexiones_whatsapp").delete().eq("tienda_id", tienda),
      comoDueno.rpc("conectar_whatsapp", {
        en_tienda: tienda,
        waba_id: "123456789012345",
        numero_id: "123456789012346",
        whatsapp: "+51987000111",
        token: "token-del-dueno",
      }),
      comoDueno.rpc("token_de_whatsapp", { en_tienda: tienda }),
    ];
    for (const { error } of await Promise.all(intentos)) expect(error?.code).toBe("42501");
  }
  const { error: errorAlAgregar } = await comoDueno
    .from("conexiones_whatsapp")
    .insert({ tienda_id: otraTienda, waba_id: "123456789012345", numero_id: "1", token_id: crypto.randomUUID() });
  expect(errorAlAgregar?.code).toBe("42501");

  const { data: guardadas } = await admin
    .from("conexiones_whatsapp")
    .select("tienda_id, waba_id, estado")
    .in("tienda_id", [suTienda, otraTienda])
    .order("tienda_id");
  expect(guardadas).toEqual(
    [suTienda, otraTienda]
      .sort((a, b) => a - b)
      .map((tienda) => ({ tienda_id: tienda, waba_id: wabaDe(tienda), estado: "conectado" })),
  );
  expect(tokenGuardado(suTienda)).toBe(`token-secreto-${suTienda}`);
  expect(tokenGuardado(otraTienda)).toBe(`token-secreto-${otraTienda}`);
});

test("si Meta desconecta la cuenta por un cambio de teléfono, el panel muestra 'Desconectado' hasta que Meta la reconecta", async ({
  page,
  request,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(meta));
  const whatsapp = page.getByRole("definition").filter({ hasText: tienda.whatsapp });
  await expect(whatsapp).toContainText("Conectado");

  // Como lo manda Meta: sin waba_info, y entry[].id es la cuenta.
  const aviso = (event: string) => ({
    object: "whatsapp_business_account",
    entry: [{ id: meta.waba, time: ahora(), changes: [{ field: "account_update", value: { event } }] }],
  });
  expect((await enviarAviso(request, aviso("ACCOUNT_OFFBOARDED"))).status()).toBe(200);
  await page.reload();
  await expect(whatsapp).toContainText("Desconectado");

  expect((await enviarAviso(request, aviso("ACCOUNT_RECONNECTED"))).status()).toBe(200);
  await page.reload();
  await expect(whatsapp).toContainText("Conectado");
  await expect(whatsapp).not.toContainText("Desconectado");
});

test("un aviso de Meta de antes de la última conexión no la cambia", async ({ page, request }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, terminado(meta));
  const whatsapp = page.getByRole("definition").filter({ hasText: tienda.whatsapp });
  await expect(whatsapp).toContainText("Conectado");

  // Meta reintenta los avisos que no llegaron: este es de una hora antes de conectar.
  const unaHoraAntes = Math.floor(Date.now() / 1000) - 3600;
  const desconectado = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "100200300400500",
        time: unaHoraAntes,
        changes: [{ field: "account_update", value: { event: "PARTNER_REMOVED", waba_info: { waba_id: meta.waba } } }],
      },
    ],
  };
  expect((await enviarAviso(request, desconectado)).status()).toBe(200);
  await page.reload();
  await expect(whatsapp).toContainText("Conectado");
  await expect(whatsapp).not.toContainText("Desconectado");
});

test("si el registro de Meta no carga, el diálogo lo dice, y al abrirlo otra vez se intenta de nuevo", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const dialogo = page.getByRole("dialog", { name: "Conectar WhatsApp" });
  // Por ejemplo, un bloqueador de anuncios.
  await page.route("https://connect.facebook.net/**", (ruta) => ruta.abort());
  await page.getByRole("button", { name: "Conectar WhatsApp" }).click();
  await expect(dialogo.getByRole("alert")).toHaveText(
    "No pudimos abrir el registro de Meta. Revisa tu conexión e intenta de nuevo.",
  );
  await expect(dialogo.getByRole("button", { name: "Continuar con Meta" })).toBeDisabled();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await conectar(page, terminado(await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) })));
  await expect(page.getByRole("definition").filter({ hasText: tienda.whatsapp })).toContainText("Conectado");
});

test("si Meta da el código pero no avisa qué cuenta se conectó, el diálogo dice que no se conectó", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  await conectar(page, { codigo: meta.codigo });

  await expect(page.getByRole("dialog", { name: "Conectar WhatsApp" }).getByRole("alert")).toHaveText(
    "Meta no pudo terminar el registro. Tu WhatsApp no se conectó: intenta de nuevo.",
    { timeout: 10_000 },
  );
  expect(await llamadasAMeta(meta.codigo)).toEqual([]);
});

test("si el dueño corrige un error dentro de la ventana de Meta y termina el registro, se conecta", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(tienda.whatsapp) });
  const error = { event: "ERROR", data: { error_message: "Something went wrong", error_code: "524126" } };
  await conectar(page, { evento: [error, terminado(meta).evento], codigo: meta.codigo });

  await expect(page.getByRole("definition").filter({ hasText: tienda.whatsapp })).toContainText("Conectado");
});

test("mientras la ventana de Meta está abierta, 'Continuar con Meta' no abre otra", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  // La ventana de Meta queda abierta.
  await conectar(page, null);

  await expect(
    page.getByRole("dialog", { name: "Conectar WhatsApp" }).getByRole("button", { name: "Continuar con Meta" }),
  ).toBeDisabled();
});

test("si se borra la cuenta del dueño, su token de Meta se borra de Vault", async () => {
  const cuenta = await crearCuenta();
  const whatsapp = `+51${whatsappNuevo()}`;
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp, dueno_id: cuenta.id })
    .select("id")
    .single();
  if (error) throw error;
  const token = `token-${crypto.randomUUID()}`;
  const { error: errorAlConectar } = await admin.rpc("conectar_whatsapp", {
    en_tienda: tienda.id,
    waba_id: String(tienda.id) + "000555666",
    numero_id: String(tienda.id) + "000777888",
    whatsapp,
    token,
  });
  if (errorAlConectar) throw errorAlConectar;
  expect(secretosCon(token)).toBe(1);

  await borrarCuentasCreadas();
  expect(secretosCon(token)).toBe(0);
});

// Una tienda con su WhatsApp conectado, como la deja el servidor, y su escenario en el Meta falso.
async function tiendaConectada() {
  const cuenta = await crearCuenta();
  const whatsapp = `+51${whatsappNuevo()}`;
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp, dueno_id: cuenta.id })
    .select("id")
    .single();
  if (error) throw error;
  const meta = await prepararMeta({ telefono: comoLoMuestraMeta(whatsapp) });
  const { error: errorAlConectar } = await admin.rpc("conectar_whatsapp", {
    en_tienda: tienda.id,
    waba_id: meta.waba,
    numero_id: meta.numeroId,
    whatsapp,
    token: `token-de-${meta.codigo}`,
  });
  if (errorAlConectar) throw errorAlConectar;
  const { error: errorAlTerminar } = await admin
    .from("conexiones_whatsapp")
    .update({ estado: "conectado" })
    .eq("tienda_id", tienda.id);
  if (errorAlTerminar) throw errorAlTerminar;
  return { tienda, whatsapp, meta };
}

// El mensaje que arma el catálogo al tocar "Enviar pedido por WhatsApp".
const CARRITO = "Hola, quiero hacer este pedido:\n- 2 x Polo: S/ 70.00\nTotal: S/ 70.00";

// Mensajes de clientes al número de la tienda, como los manda Meta.
const avisoDeMensajes = (meta: { waba: string; numeroId: string }, whatsapp: string, mensajes: object[]) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: meta.waba,
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { display_phone_number: whatsapp.slice(1), phone_number_id: meta.numeroId },
            contacts: [{ profile: { name: "Ana Pérez" }, wa_id: "51911222333", user_id: "PE.13491208655302741918" }],
            messages: mensajes,
          },
        },
      ],
    },
  ],
});
const textoDeCliente = (texto: string) => ({
  from: "51911222333",
  from_user_id: "PE.13491208655302741918",
  id: `wamid.${crypto.randomUUID()}`,
  timestamp: String(ahora()),
  type: "text",
  text: { body: texto },
});

test("cuando llega un carrito a una tienda conectada, Meta recibe la respuesta para ese cliente, desde el número de la tienda y con su token", async ({
  request,
}) => {
  const { whatsapp, meta } = await tiendaConectada();

  const respuesta = await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]));
  expect(respuesta.status()).toBe(200);

  expect(await llamadasAMeta(meta.codigo)).toContainEqual({
    metodo: "POST",
    ruta: `/${meta.numeroId}/messages`,
    parametros: {},
    token: `token-de-${meta.codigo}`,
    cuerpo: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "51911222333",
      type: "text",
      text: { body: "¡Gracias! Recibimos tu pedido. Te escribimos pronto por aquí para coordinar el envío y el pago." },
    },
  });
});

test("un mensaje que no es un carrito, un texto distinto o una foto, recibe 200 y no se responde", async ({ request }) => {
  const { whatsapp, meta } = await tiendaConectada();
  // Una foto, aunque su texto sea el del carrito.
  const foto = {
    ...textoDeCliente(""),
    type: "image",
    text: undefined,
    image: { id: "1479537139650973", mime_type: "image/jpeg", sha256: "a1b2c3", caption: CARRITO },
  };

  const respuesta = await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente("Hola, ¿tienen polos?"), foto]));
  expect(respuesta.status()).toBe(200);
  expect(await llamadasAMeta(meta.codigo)).toEqual([]);
});

test("si la conexión está pendiente o desconectada, no se responde", async ({ request }) => {
  const { tienda, whatsapp, meta } = await tiendaConectada();

  for (const estado of ["pendiente", "desconectado"]) {
    const { error } = await admin.from("conexiones_whatsapp").update({ estado }).eq("tienda_id", tienda.id);
    if (error) throw error;
    const respuesta = await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]));
    expect(respuesta.status()).toBe(200);
  }
  expect(await llamadasAMeta(meta.codigo)).toEqual([]);
});

test("si el mismo aviso llega dos veces, se responde una sola vez", async ({ request }) => {
  const { whatsapp, meta } = await tiendaConectada();
  // Meta reintenta un aviso con el mismo mensaje, con su mismo id.
  const aviso = avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]);

  for (const vez of [1, 2]) expect((await enviarAviso(request, aviso)).status(), `vez ${vez}`).toBe(200);
  const llamadas: { ruta: string }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)).toHaveLength(1);
});

test("si Meta falla al enviar con un error pasajero, la ruta responde con error y no deja el mensaje como respondido; cuando Meta reintenta, se responde", async ({
  request,
}) => {
  const { whatsapp, meta } = await tiendaConectada();
  const aviso = avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]);

  await fallaDeMeta(meta, "mensaje");
  expect((await enviarAviso(request, aviso)).status()).toBe(500);
  // Con un error, Meta reintenta el mismo aviso.
  await fallaDeMeta(meta);
  expect((await enviarAviso(request, aviso)).status()).toBe(200);

  // El primer envío falló y el segundo llegó.
  const llamadas: { ruta: string }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)).toHaveLength(2);
});

test("un cliente sin número, con nombre de usuario, recibe la respuesta por su id de usuario", async ({ request }) => {
  const { whatsapp, meta } = await tiendaConectada();
  // Con nombre de usuario, Meta no manda el número del cliente, solo su id de usuario (BSUID).
  const sinNumero = { ...textoDeCliente(CARRITO), from: undefined };

  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [sinNumero]))).status()).toBe(200);
  const llamadas: { ruta: string; cuerpo?: object }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.find(({ ruta }) => ruta === `/${meta.numeroId}/messages`)?.cuerpo).toEqual({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    recipient: "PE.13491208655302741918",
    type: "text",
    text: { body: "¡Gracias! Recibimos tu pedido. Te escribimos pronto por aquí para coordinar el envío y el pago." },
  });
});

test("ningún dueño puede ver ni cambiar las respuestas guardadas, con o sin sesión", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const idDe = (tienda: number) => `wamid.prueba-${tienda}`;
  // Las respuestas de las dos tiendas, como las guarda el servidor.
  const { error } = await admin
    .from("respuestas_automaticas")
    .insert([suTienda, otraTienda].map((tienda) => ({ mensaje_id: idDe(tienda), tienda_id: tienda })));
  if (error) throw error;
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

  for (const cliente of [comoDueno, sinSesion]) {
    for (const tienda of [suTienda, otraTienda]) {
      const intentos = [
        cliente.from("respuestas_automaticas").select("mensaje_id").eq("tienda_id", tienda),
        cliente.from("respuestas_automaticas").insert({ mensaje_id: `wamid.otro-${tienda}`, tienda_id: tienda }),
        cliente.from("respuestas_automaticas").update({ tienda_id: otraTienda }).eq("mensaje_id", idDe(tienda)),
        cliente.from("respuestas_automaticas").delete().eq("mensaje_id", idDe(tienda)),
      ];
      for (const { error } of await Promise.all(intentos)) expect(error?.code).toBe("42501");
    }
  }

  const { data: guardadas } = await admin
    .from("respuestas_automaticas")
    .select("mensaje_id")
    .in("mensaje_id", [idDe(suTienda), idDe(otraTienda), `wamid.otro-${suTienda}`, `wamid.otro-${otraTienda}`]);
  expect(guardadas?.map(({ mensaje_id }) => mensaje_id).sort()).toEqual([idDe(suTienda), idDe(otraTienda)].sort());
});

// Un aviso de Meta sobre la cuenta de la tienda (account_update), a esa hora en segundos.
const avisoDeCuenta = (meta: { waba: string }, event: string, time: number) => ({
  object: "whatsapp_business_account",
  entry: [{ id: meta.waba, time, changes: [{ field: "account_update", value: { event } }] }],
});
const estadoDe = async (tiendaId: number) =>
  (await admin.from("conexiones_whatsapp").select("estado").eq("tienda_id", tiendaId).single()).data?.estado;

test("un aviso de Meta más viejo que el último que se aplicó no cambia la conexión", async ({ request }) => {
  const { tienda, meta } = await tiendaConectada();
  // Meta desconectó la cuenta por un cambio de teléfono y la reconectó, pero el aviso de la desconexión dio
  // error y Meta lo reintenta después del de la reconexión.
  expect((await enviarAviso(request, avisoDeCuenta(meta, "ACCOUNT_RECONNECTED", ahora() + 200))).status()).toBe(200);
  expect((await enviarAviso(request, avisoDeCuenta(meta, "ACCOUNT_OFFBOARDED", ahora() + 100))).status()).toBe(200);

  expect(await estadoDe(tienda.id)).toBe("conectado");
});

test("un cambio de teléfono no termina una conexión pendiente", async ({ request }) => {
  const { tienda, meta } = await tiendaConectada();
  const { error } = await admin.from("conexiones_whatsapp").update({ estado: "pendiente" }).eq("tienda_id", tienda.id);
  if (error) throw error;

  for (const evento of ["ACCOUNT_OFFBOARDED", "ACCOUNT_RECONNECTED"]) {
    expect((await enviarAviso(request, avisoDeCuenta(meta, evento, ahora()))).status()).toBe(200);
  }
  // Le falta terminar con Meta: el panel sigue mostrando "Terminar la conexión".
  expect(await estadoDe(tienda.id)).toBe("pendiente");
});

test("si Meta repite el aviso mientras el primero todavía se está enviando, la ruta responde con error para que Meta lo reintente, y se responde una sola vez", async ({
  request,
}) => {
  const { whatsapp, meta } = await tiendaConectada();
  const aviso = avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]);
  await fallaDeMeta(meta, "lento");

  const primero = enviarAviso(request, aviso);
  // El primer envío ya llegó a Meta, que tarda en responder.
  await expect.poll(async () => (await llamadasAMeta(meta.codigo)).length).toBe(1);
  // Si el primero falla después, Meta tiene que volver a mandar el aviso.
  expect((await enviarAviso(request, aviso)).status()).toBe(500);
  expect((await primero).status()).toBe(200);

  const llamadas: { ruta: string }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)).toHaveLength(1);
});

test("si un intento de responder se cortó sin terminar, el aviso que llega pasado un minuto lo responde", async ({
  request,
}) => {
  const { tienda, whatsapp, meta } = await tiendaConectada();
  const mensaje = textoDeCliente(CARRITO);
  // Como si la función se hubiera cortado hace 2 minutos, mientras enviaba: el mensaje quedó tomado.
  const { error } = await admin.from("respuestas_automaticas").insert({
    mensaje_id: mensaje.id,
    tienda_id: tienda.id,
    enviada: false,
    intento_en: new Date(Date.now() - 2 * 60_000).toISOString(),
  });
  if (error) throw error;

  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [mensaje]))).status()).toBe(200);
  const llamadas: { ruta: string }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)).toHaveLength(1);
});

test("un cliente recibe una sola respuesta automática cada 10 minutos en una tienda, y otro cliente recibe la suya", async ({
  request,
}) => {
  const { tienda, whatsapp, meta } = await tiendaConectada();
  const enviosAMeta = async () =>
    ((await llamadasAMeta(meta.codigo)) as { ruta: string }[]).filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`);
  // Cualquiera puede mandar muchos textos que empiezan como el carrito, y Meta le cobra al dueño las respuestas.
  const aviso = avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO), textoDeCliente(CARRITO)]);
  expect((await enviarAviso(request, aviso)).status()).toBe(200);
  expect(await enviosAMeta()).toHaveLength(1);

  const otroCliente = { ...textoDeCliente(CARRITO), from: "51955666777", from_user_id: "PE.88812208655302741000" };
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [otroCliente]))).status()).toBe(200);
  expect(await enviosAMeta()).toHaveLength(2);

  // Pasan 11 minutos desde la respuesta al primer cliente.
  const { error } = await admin
    .from("respuestas_automaticas")
    .update({ intento_en: new Date(Date.now() - 11 * 60_000).toISOString() })
    .eq("tienda_id", tienda.id);
  if (error) throw error;
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]))).status()).toBe(200);
  expect(await enviosAMeta()).toHaveLength(3);
});

test("si falla un cambio de un aviso, los demás cambios del aviso se hacen, y la ruta responde con error para que Meta lo reintente", async ({
  request,
}) => {
  const conFalla = await tiendaConectada();
  const otra = await tiendaConectada();
  await fallaDeMeta(conFalla.meta, "mensaje");
  // Meta junta en un aviso cambios de varias cuentas.
  const aviso = {
    object: "whatsapp_business_account",
    entry: [
      ...avisoDeMensajes(conFalla.meta, conFalla.whatsapp, [textoDeCliente(CARRITO)]).entry,
      ...avisoDeMensajes(otra.meta, otra.whatsapp, [textoDeCliente(CARRITO)]).entry,
      ...avisoDeCuenta(otra.meta, "ACCOUNT_OFFBOARDED", ahora()).entry,
    ],
  };

  expect((await enviarAviso(request, aviso)).status()).toBe(500);
  const llamadas: { ruta: string }[] = await llamadasAMeta(otra.meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta === `/${otra.meta.numeroId}/messages`)).toHaveLength(1);
  expect(await estadoDe(otra.tienda.id)).toBe("desconectado");
});

test("si Meta rechaza la respuesta con un error que no se arregla reintentando, la ruta responde 200 y Meta no reintenta el aviso", async ({
  request,
}) => {
  const { whatsapp, meta } = await tiendaConectada();
  // Por ejemplo, pasaron 24 horas desde el último mensaje del cliente: reintentar no sirve.
  await fallaDeMeta(meta, "mensaje permanente");

  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(CARRITO)]))).status()).toBe(200);
  const llamadas: { ruta: string }[] = await llamadasAMeta(meta.codigo);
  expect(llamadas.filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)).toHaveLength(1);
});

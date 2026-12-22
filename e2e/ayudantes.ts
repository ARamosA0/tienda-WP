import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// La clave secreta solo se usa en las pruebas, para preparar datos y borrar las
// cuentas que crean. Al borrar la cuenta se borra también su tienda.
export const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
);

export const CLAVE = "clave-de-prueba-123";
const correosCreados: string[] = [];

export function correoNuevo() {
  const correo = `dueno-${crypto.randomUUID()}@example.com`;
  correosCreados.push(correo);
  return correo;
}

export function linkNuevo() {
  return `prueba-${crypto.randomUUID().slice(0, 8)}`;
}

// Cada número de WhatsApp es de una sola tienda: cada corrida usa uno nuevo.
export function whatsappNuevo() {
  return `9${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

// Crea una cuenta lista para entrar, sin pasar por el formulario de registro.
export async function crearCuenta() {
  const { data, error } = await admin.auth.admin.createUser({
    email: correoNuevo(),
    password: CLAVE,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user;
}

// Para test.afterEach: borra las cuentas que crearon las pruebas, con las fotos y los comprobantes
// de su tienda (el almacenamiento no las borra solo).
export async function borrarCuentasCreadas() {
  // shortcut: lee solo las primeras 1000 cuentas, alcanza mientras el proyecto sea de desarrollo.
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const usuario of data.users.filter((u) => correosCreados.includes(u.email!))) {
    await borrarArchivosDeSuTienda(usuario.id);
    const { error: errorAlBorrar } = await admin.auth.admin.deleteUser(usuario.id);
    if (errorAlBorrar) throw errorAlBorrar;
  }
}

async function borrarArchivosDeSuTienda(duenoId: string) {
  const { data: tienda, error } = await admin
    .from("tiendas")
    .select("id")
    .eq("dueno_id", duenoId)
    .maybeSingle();
  if (error) throw error;
  if (!tienda) return;

  for (const espacio of ["fotos", "comprobantes"]) {
    const archivosDe = admin.storage.from(espacio);
    const { data: archivos, error: errorAlListar } = await archivosDe.list(String(tienda.id));
    if (errorAlListar) throw errorAlListar;
    if (archivos.length === 0) continue;
    const { error: errorAlBorrar } = await archivosDe.remove(
      archivos.map((archivo) => `${tienda.id}/${archivo.name}`),
    );
    if (errorAlBorrar) throw errorAlBorrar;
  }
}

// Una foto PNG de 1 × 1 píxel.
export const FOTO_PNG = {
  name: "polo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
};

// Crea un dueño con su tienda y lo deja en su panel. Devuelve la tienda.
export async function entrarComoDuenoConTienda(page: Page) {
  const cuenta = await crearCuenta();
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id })
    .select("id, slug, whatsapp")
    .single();
  if (error) throw error;
  await entrar(page, cuenta);
  return tienda as { id: number; slug: string; whatsapp: string };
}

// Entra con esa cuenta y deja al dueño en su panel.
export async function entrar(page: Page, cuenta: { email?: string }) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(cuenta.email!);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/panel");
}

// Cuenta con la clave secreta, sin pasar por la app.
export async function cuantosProductos(tiendaId: number) {
  const { count, error } = await admin
    .from("productos")
    .select("*", { count: "exact", head: true })
    .eq("tienda_id", tiendaId);
  if (error) throw error;
  return count;
}

// Dos dueños con su tienda, y un cliente de Supabase con la sesión del primero:
// así se prueban las reglas de acceso sin pasar por la app.
export async function dosDuenos() {
  const [dueno, otroDueno] = [await crearCuenta(), await crearCuenta()];
  const { data: tiendas, error } = await admin
    .from("tiendas")
    .insert(
      [dueno, otroDueno].map((cuenta) => ({
        slug: linkNuevo(),
        whatsapp: `+51${whatsappNuevo()}`,
        dueno_id: cuenta.id,
      })),
    )
    .select("id, dueno_id");
  if (error) throw error;

  const comoDueno = await sesionDe(dueno);
  const idDe = (cuentaId: string): number => tiendas.find((t) => t.dueno_id === cuentaId)!.id;
  return { comoDueno, otroDueno, suTienda: idDe(dueno.id), otraTienda: idDe(otroDueno.id) };
}

// Un cliente de Supabase con la sesión de esa cuenta, como el navegador del dueño.
export async function sesionDe(cuenta: { email?: string }) {
  const cliente = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  const { error } = await cliente.auth.signInWithPassword({ email: cuenta.email!, password: CLAVE });
  if (error) throw error;
  return cliente;
}

// El servidor recibe el siguiente pedido y lo cumple, pero su respuesta no llega.
export const perderRespuesta = (page: Page) =>
  page.route(
    "**/panel",
    async (ruta) => {
      await ruta.fetch();
      await ruta.abort();
    },
    { times: 1 },
  );

// El día de hoy en Lima, o tantos días antes o después, como "2026-12-17". Lima no cambia de hora
// en el año: un día son siempre 24 horas.
export const diaEnLima = (dias = 0) =>
  new Date(Date.now() + dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });

// Lo que hace el registro de Meta (Embedded Signup) al terminar: el evento que manda a la página y el
// código para el servidor. Sin escenario, la ventana de Meta queda abierta. Varios eventos llegan en orden.
type EventoDeMeta = { event: string; data?: object };
export type EscenarioDeMeta = { evento?: EventoDeMeta | EventoDeMeta[]; codigo?: string } | null;

// Reemplaza el SDK de Facebook por uno falso. window.fbInit y window.fbLogin guardan con qué se llamó.
// Se puede llamar otra vez con otro escenario, para el siguiente intento en la misma página.
export async function simularRegistroDeMeta(page: Page, escenario: EscenarioDeMeta = null) {
  await page.evaluate((escenario) => {
    (window as unknown as { escenarioDeMeta: EscenarioDeMeta }).escenarioDeMeta = escenario;
  }, escenario);
  await page.route("https://connect.facebook.net/**", (ruta) =>
    ruta.fulfill({
      contentType: "text/javascript",
      body: `
        window.FB = {
          init(opciones) { window.fbInit = opciones; },
          login(alTerminar, opciones) {
            // El SDK de verdad no acepta funciones async.
            if (alTerminar.constructor.name === "AsyncFunction") throw new Error("Expression is of type asyncfunction, not function");
            window.fbLogin = opciones;
            const escenario = window.escenarioDeMeta;
            if (!escenario) return;
            // Como el de verdad: primero llega el evento, desde facebook.com, y después la respuesta.
            setTimeout(() => {
              for (const evento of [].concat(escenario.evento ?? [])) {
                const datos = JSON.stringify({ type: "WA_EMBEDDED_SIGNUP", ...evento });
                window.dispatchEvent(new MessageEvent("message", { origin: "https://www.facebook.com", data: datos }));
              }
              setTimeout(() => alTerminar(escenario.codigo
                ? { status: "connected", authResponse: { code: escenario.codigo } }
                : { status: "unknown", authResponse: null }));
            });
          },
        };
        window.fbAsyncInit?.();
      `,
    }),
  );
}

export const llamadasAlSdk = (page: Page) =>
  page.evaluate(() => {
    const ventana = window as unknown as { fbInit: unknown; fbLogin: unknown };
    return { init: ventana.fbInit, login: ventana.fbLogin };
  });

// Prepara el Meta falso (e2e/meta-falso.ts) para un registro: su código, la cuenta de WhatsApp Business
// (waba), su número y, si se pide, la llamada que falla. telefono: como lo muestra Meta, "+51 987 654 321".
// waba: una cuenta ya usada, en lugar de una nueva.
export async function prepararMeta(escenario: { telefono: string; falla?: string; waba?: string }) {
  const idDeMeta = () => String(1e14 + Math.floor(Math.random() * 9e14));
  const meta = { codigo: `codigo-${crypto.randomUUID()}`, waba: idDeMeta(), numeroId: idDeMeta(), ...escenario };
  const respuesta = await fetch(`${process.env.META_GRAPH_URL}/escenario`, {
    method: "POST",
    body: JSON.stringify(meta),
  });
  if (!respuesta.ok) throw new Error(`El Meta falso respondió ${respuesta.status}`);
  return meta;
}

// Cambia la llamada que falla en el Meta falso, a mitad de una prueba. Sin falla, todas responden bien.
export async function fallaDeMeta(meta: Awaited<ReturnType<typeof prepararMeta>>, falla?: string) {
  const respuesta = await fetch(`${process.env.META_GRAPH_URL}/escenario`, {
    method: "POST",
    body: JSON.stringify({ ...meta, falla }),
  });
  if (!respuesta.ok) throw new Error(`El Meta falso respondió ${respuesta.status}`);
}

// Lo que recibió el Meta falso en un registro, en orden.
export const llamadasAMeta = async (codigo: string) =>
  (await fetch(`${process.env.META_GRAPH_URL}/llamadas?codigo=${codigo}`)).json();

// El token guardado de una tienda. Vault no está en la API de Supabase, ni con la clave secreta: se lee
// directo de la base local.
export const tokenGuardado = (tiendaId: number) =>
  execFileSync("psql", [
    "-At",
    "postgres://postgres:postgres@127.0.0.1:54322/postgres",
    "-c",
    `select s.decrypted_secret from vault.decrypted_secrets s
     join public.conexiones_whatsapp c on c.token_id = s.id where c.tienda_id = ${Number(tiendaId)}`,
  ])
    .toString()
    .trim();

// Cuántos secretos de Vault guardan ese valor.
export const secretosCon = (valor: string) =>
  Number(
    execFileSync("psql", [
      "-At",
      "postgres://postgres:postgres@127.0.0.1:54322/postgres",
      "-v",
      `valor=${valor}`,
    ], {
      // Por la entrada: psql no reemplaza :'valor' en -c.
      input: "select count(*) from vault.decrypted_secrets where decrypted_secret = :'valor'",
    }).toString(),
  );

// "+51987654321" como lo muestra Meta: "+51 987 654 321".
export const comoLoMuestraMeta = (whatsapp: string) =>
  `+51 ${whatsapp.slice(3, 6)} ${whatsapp.slice(6, 9)} ${whatsapp.slice(9)}`;

// La hora de un aviso de Meta, en segundos. Hacia arriba: no es anterior a una conexión de este mismo segundo.
export const ahora = () => Math.ceil(Date.now() / 1000);

// Un aviso como los manda Meta: firmado con el secreto de la app, salvo que se pase otra firma.
export function enviarAviso(request: APIRequestContext, aviso: object, firma?: string) {
  const cuerpo = JSON.stringify(aviso);
  const firmaDeMeta = `sha256=${createHmac("sha256", process.env.META_APP_SECRET!).update(cuerpo).digest("hex")}`;
  return request.post("/api/whatsapp", {
    data: cuerpo,
    headers: { "content-type": "application/json", "x-hub-signature-256": firma ?? firmaDeMeta },
  });
}

// Una tienda con su WhatsApp conectado, como la deja el servidor, y su escenario en el Meta falso.
export async function tiendaConectada() {
  const cuenta = await crearCuenta();
  const whatsapp = `+51${whatsappNuevo()}`;
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp, dueno_id: cuenta.id })
    .select("id, slug")
    .single();
  if (error) throw error;
  return { cuenta, tienda, whatsapp, meta: await conectarTienda({ id: tienda.id, whatsapp }) };
}

// Conecta el WhatsApp de una tienda que ya existe, como lo deja el servidor. Devuelve su escenario en el Meta falso.
export async function conectarTienda(tienda: { id: number; whatsapp: string }) {
  const { whatsapp } = tienda;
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
  return meta;
}

// Mensajes de clientes al número de la tienda, como los manda Meta.
export const avisoDeMensajes = (meta: { waba: string; numeroId: string }, whatsapp: string, mensajes: object[]) => ({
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
export const textoDeCliente = (texto: string) => ({
  from: "51911222333",
  from_user_id: "PE.13491208655302741918",
  id: `wamid.${crypto.randomUUID()}`,
  timestamp: String(ahora()),
  type: "text",
  text: { body: texto },
});

// Una tienda con su WhatsApp conectado, un producto (Polo) y estos envíos.
export async function tiendaConEnvios(envios: object[]) {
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

export const DELIVERY = { tipo: "delivery", costo_centimos: 1000, se_suma: true };
export const RECOJO = { tipo: "recojo", costo_centimos: 0, se_suma: false, direccion: "Av. Larco 123, Miraflores" };
export const AGENCIA = { tipo: "agencia", costo_centimos: 1500, se_suma: false };

export const enviosAMeta = async (meta: { codigo: string; numeroId: string }) =>
  ((await llamadasAMeta(meta.codigo)) as { ruta: string; cuerpo: object }[])
    .filter(({ ruta }) => ruta === `/${meta.numeroId}/messages`)
    .map(({ cuerpo }) => cuerpo);

// El cliente toca un botón de la respuesta, como lo manda Meta.
export const toqueDeCliente = (id: string, title: string) => ({
  ...textoDeCliente(""),
  type: "interactive",
  text: undefined,
  interactive: { type: "button_reply", button_reply: { id, title } },
});

// El texto de cada confirmación del envío que recibió el cliente (el mensaje con el botón de sus datos).
export const confirmacionesDeEnvio = async (meta: { codigo: string; numeroId: string }) =>
  (await enviosAMeta(meta)).flatMap((cuerpo) => {
    const { interactive } = cuerpo as { interactive?: { type: string; body: { text: string } } };
    return interactive?.type === "cta_url" ? [interactive.body.text] : [];
  });

// Registra un escenario en el Mercado Pago falso. El dueño autoriza con su código, y el token que recibe la
// tienda es "token-mp-<código>". falla: "preferencia" o "pago". pagos: los que devuelve, por id.
export async function prepararMercadoPago(escenario: { falla?: string; pagos?: Record<string, object> } = {}) {
  const mp = { codigo: `mp-${crypto.randomUUID()}`, ...escenario };
  const respuesta = await fetch(`${process.env.MP_API_URL}/escenario`, { method: "POST", body: JSON.stringify(mp) });
  if (!respuesta.ok) throw new Error(`El Mercado Pago falso respondió ${respuesta.status}`);
  return mp;
}

// Lo que recibió el Mercado Pago falso en ese escenario, en orden.
export async function llamadasAMercadoPago(mp: { codigo: string }) {
  const respuesta = await fetch(`${process.env.MP_API_URL}/llamadas?codigo=${mp.codigo}`);
  return (await respuesta.json()) as { metodo: string; ruta: string; cuerpo?: Record<string, unknown> }[];
}

// La tienda ofrece esos envíos, llega un carrito con un Polo (S/ 35.00) y el cliente toca ese tipo.
// enlace: la dirección del formulario de sus datos, sin el origen.
export async function clienteEligio(request: APIRequestContext, envios: object[], tipo: string) {
  const conectada = await tiendaConEnvios(envios);
  const { tienda, whatsapp, meta, carrito } = conectada;
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [textoDeCliente(carrito)]))).status()).toBe(200);
  const { data: pedido, error } = await admin.from("pedidos").select("id, enlace").eq("tienda_id", tienda.id).single();
  if (error) throw error;
  const toque = toqueDeCliente(`envio:${pedido.id}:${tipo}`, tipo);
  expect((await enviarAviso(request, avisoDeMensajes(meta, whatsapp, [toque]))).status()).toBe(200);
  return { ...conectada, pedido, enlace: `/${tienda.slug}/datos/${pedido.enlace}` };
}

export type Datos = { nombre: string; documento_tipo: string; documento: string; direccion?: string; agencia?: string; ciudad?: string };

// Llena el formulario con esos datos y lo envía.
export async function enviarDatos(page: Page, datos: Datos) {
  await page.getByLabel("Nombre completo").fill(datos.nombre);
  await page.getByLabel("Documento", { exact: true }).selectOption(datos.documento_tipo);
  await page.getByLabel("Número de documento").fill(datos.documento);
  if (datos.direccion !== undefined) await page.getByLabel("Dirección").fill(datos.direccion);
  if (datos.agencia !== undefined) await page.getByLabel("Agencia").fill(datos.agencia);
  if (datos.ciudad !== undefined) await page.getByLabel("Ciudad de destino").fill(datos.ciudad);
  await page.getByRole("button", { name: "Enviar mis datos" }).click();
}

// Conecta el Mercado Pago de una tienda, como lo deja el servidor. Devuelve su escenario en el Mercado Pago falso.
export async function conectarMercadoPago(tiendaId: number, escenario: Parameters<typeof prepararMercadoPago>[0] = {}) {
  const mp = await prepararMercadoPago(escenario);
  const { error } = await admin.rpc("conectar_mercado_pago", { en_tienda: tiendaId, token: `token-mp-${mp.codigo}` });
  if (error) throw error;
  return mp;
}

// Cambia la llamada que falla en ese escenario del Mercado Pago falso (sin falla: ya no falla nada).
export async function fallaDeMercadoPago(mp: Awaited<ReturnType<typeof prepararMercadoPago>>, falla?: string) {
  const respuesta = await fetch(`${process.env.MP_API_URL}/escenario`, { method: "POST", body: JSON.stringify({ ...mp, falla }) });
  if (!respuesta.ok) throw new Error(`El Mercado Pago falso respondió ${respuesta.status}`);
}

// Los archivos que entrega el Meta falso en ese escenario, por id de medio: { mime_type, base64 }.
export async function mediosDeMeta(meta: Awaited<ReturnType<typeof prepararMeta>>, medios: Record<string, object>) {
  Object.assign(meta, { medios });
  const respuesta = await fetch(`${process.env.META_GRAPH_URL}/escenario`, { method: "POST", body: JSON.stringify(meta) });
  if (!respuesta.ok) throw new Error(`El Meta falso respondió ${respuesta.status}`);
}

// Una foto (image) o un documento que manda el cliente, como lo avisa Meta.
export const archivoDeCliente = (tipo: "image" | "document", medio: { id: string; mime_type: string }) => ({
  ...textoDeCliente(""),
  type: tipo,
  text: undefined,
  [tipo]: { ...medio, sha256: "c3VtYS1kZS1wcnVlYmE=", ...(tipo === "document" && { filename: "comprobante.pdf" }) },
});

// Como las tiendas creadas antes de la regla de formato del número (tiendas_whatsapp_formato, que no revisa
// las que ya existían): la quita, cambia el número y la vuelve a poner igual, en una transacción.
export const numeroDeAntes = (tiendaId: number, numero: string) =>
  execFileSync(
    "psql",
    ["-q", "-v", "ON_ERROR_STOP=1", "postgres://postgres:postgres@127.0.0.1:54322/postgres", "-v", `numero=${numero}`],
    {
      input: `select pg_get_constraintdef(oid) as regla from pg_constraint where conname = 'tiendas_whatsapp_formato' \\gset
begin;
alter table public.tiendas drop constraint tiendas_whatsapp_formato;
update public.tiendas set whatsapp = :'numero' where id = ${Number(tiendaId)};
alter table public.tiendas add constraint tiendas_whatsapp_formato :regla;
commit;
`,
    },
  );

import { createClient } from "@supabase/supabase-js";
import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  avisoDeMensajes,
  borrarCuentasCreadas,
  conectarTienda,
  diaEnLima,
  dosDuenos,
  entrarComoDuenoConTienda,
  enviarAviso,
  textoDeCliente,
  tiendaConectada,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

// Un dueño en su panel, con su WhatsApp conectado y dos productos: Polo, de S/ 35.00 con 20 % de descuento, y
// Gorra, de S/ 25.00, con las variantes Roja (S/ 30.00) y Azul (sin precio propio).
async function tiendaConProductos(page: Page) {
  const tienda = await entrarComoDuenoConTienda(page);
  const meta = await conectarTienda(tienda);
  const foto = "/demo/producto.svg";
  const { data: productos, error } = await admin
    .from("productos")
    .insert([
      { tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto, descuento_porcentaje: 20 },
      { tienda_id: tienda.id, nombre: "Gorra", descripcion: "", precio_centimos: 2500, foto },
    ])
    .select("id, nombre");
  if (error) throw error;
  const idDe = (nombre: string) => productos.find((producto) => producto.nombre === nombre)!.id;
  const { data: variantes, error: errorVariantes } = await admin
    .from("variantes")
    .insert([
      { producto_id: idDe("Gorra"), nombre: "Roja", precio_centimos: 3000, orden: 0 },
      { producto_id: idDe("Gorra"), nombre: "Azul", orden: 1 },
    ])
    .select("id, nombre");
  if (errorVariantes) throw errorVariantes;
  const varianteDe = (nombre: string) => variantes.find((variante) => variante.nombre === nombre)!.id;
  return { tienda, meta, ids: { polo: idDe("Polo"), gorra: idDe("Gorra"), roja: varianteDe("Roja"), azul: varianteDe("Azul") } };
}

// El mensaje que envía el cliente desde el catálogo. El servidor solo lee el código; el resto lo puede editar.
const carritoCon = (codigo: string, lineas = "- 1 x Polo: S/ 28.00\nTotal: S/ 28.00") =>
  `Hola, quiero hacer este pedido:\n${lineas}\nCódigo: ${codigo}`;

test("cuando llega un carrito a una tienda conectada, el dueño ve en Pedidos un pedido Reservado con su número, la fecha, el cliente, los productos con cantidad y subtotal, y el total", async ({
  page,
  request,
}) => {
  const { tienda, meta, ids } = await tiendaConProductos(page);
  const mensaje = textoDeCliente(carritoCon(`p${ids.polo}x2 v${ids.roja}x1`));
  expect((await enviarAviso(request, avisoDeMensajes(meta, tienda.whatsapp, [mensaje]))).status()).toBe(200);

  await page.getByRole("link", { name: "Pedidos" }).click();
  const pedido = page.getByRole("article", { name: "Pedido 1" });
  await expect(pedido).toContainText("Reservado");
  const [anio, mes, dia] = diaEnLima().split("-");
  await expect(pedido).toContainText(`${dia}/${mes}/${anio}`);
  // El nombre del perfil de WhatsApp y el número del cliente.
  await expect(pedido).toContainText("Ana Pérez");
  await expect(pedido).toContainText("+51911222333");
  // Polo: S/ 35.00 menos 20 % son S/ 28.00, y 2 son S/ 56.00. Gorra Roja: S/ 30.00.
  await expect(pedido.getByRole("listitem")).toHaveText([/^2 x Polo\s*S\/ 56\.00$/, /^1 x Gorra \(Roja\)\s*S\/ 30\.00$/]);
  await expect(pedido).toContainText("Total: S/ 86.00");
});

test("el pedido tiene los precios del catálogo, con su descuento, aunque el cliente haya cambiado el texto; lo que ya no está en el catálogo no entra, y sin código no se crea el pedido", async ({
  page,
  request,
}) => {
  const { tienda, meta, ids } = await tiendaConProductos(page);
  // Gorra se desactiva: ya no está en el catálogo.
  const { error } = await admin.from("productos").update({ activo: false }).eq("id", ids.gorra);
  if (error) throw error;
  const mensajes = [
    // El cliente cambió el precio del texto, y el código trae la Gorra y un producto que no existe.
    textoDeCliente(carritoCon(`p${ids.polo}x1 v${ids.azul}x3 p999999999x1`, "- 1 x Polo: S/ 1.00\nTotal: S/ 1.00")),
    // Solo la Gorra: no queda nada.
    textoDeCliente(carritoCon(`v${ids.roja}x1`)),
    // Sin la línea del código.
    textoDeCliente("Hola, quiero hacer este pedido:\n- 1 x Polo: S/ 28.00\nTotal: S/ 28.00"),
  ];
  expect((await enviarAviso(request, avisoDeMensajes(meta, tienda.whatsapp, mensajes))).status()).toBe(200);

  await page.getByRole("link", { name: "Pedidos" }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  const pedido = page.getByRole("article", { name: "Pedido 1" });
  await expect(pedido.getByRole("listitem")).toHaveText([/^1 x Polo\s*S\/ 28\.00$/]);
  await expect(pedido).toContainText("Total: S/ 28.00");
});

test("si el mismo aviso llega dos veces, se crea un solo pedido; los pedidos de cada tienda se numeran desde 1, y el más nuevo va primero", async ({
  page,
  request,
}) => {
  // Otra tienda ya tiene un pedido: su número no cuenta para esta.
  const otra = await tiendaConectada();
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: otra.tienda.id, nombre: "Taza", descripcion: "", precio_centimos: 1500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const deLaOtra = avisoDeMensajes(otra.meta, otra.whatsapp, [textoDeCliente(carritoCon(`p${producto.id}x1`))]);
  expect((await enviarAviso(request, deLaOtra)).status()).toBe(200);

  const { tienda, meta, ids } = await tiendaConProductos(page);
  const primero = avisoDeMensajes(meta, tienda.whatsapp, [textoDeCliente(carritoCon(`p${ids.polo}x1`))]);
  // Meta reintenta un aviso con el mismo mensaje, con su mismo id.
  for (const vez of [1, 2]) expect((await enviarAviso(request, primero)).status(), `vez ${vez}`).toBe(200);
  const segundo = avisoDeMensajes(meta, tienda.whatsapp, [textoDeCliente(carritoCon(`v${ids.azul}x2`))]);
  expect((await enviarAviso(request, segundo)).status()).toBe(200);

  await page.getByRole("link", { name: "Pedidos" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Pedido 2", "Pedido 1"]);
  await expect(page.getByRole("article", { name: "Pedido 2" })).toContainText("2 x Gorra (Azul)");
});

test("el dueño cambia el estado de un pedido a cualquier otro, sin orden e incluido Cancelado, y queda así al recargar", async ({
  page,
  request,
}) => {
  const { tienda, meta, ids } = await tiendaConProductos(page);
  const aviso = avisoDeMensajes(meta, tienda.whatsapp, [textoDeCliente(carritoCon(`p${ids.polo}x1`))]);
  expect((await enviarAviso(request, aviso)).status()).toBe(200);
  await page.getByRole("link", { name: "Pedidos" }).click();
  const estado = page.getByRole("article", { name: "Pedido 1" }).getByRole("combobox", { name: "Estado" });
  await expect(estado.getByRole("option")).toHaveText([
    "Reservado",
    "Falta pago",
    "Pagado",
    "Por enviar",
    "Enviado",
    "Entregado",
    "Cancelado",
  ]);
  await expect(estado.locator("option:checked")).toHaveText("Reservado");

  const guardado = async () =>
    (await admin.from("pedidos").select("estado").eq("tienda_id", tienda.id).single()).data?.estado;
  // Un recojo pasa de Reservado a Entregado, y después el dueño lo cancela.
  for (const [nombre, enLaBase] of [
    ["Entregado", "entregado"],
    ["Falta pago", "falta_pago"],
    ["Cancelado", "cancelado"],
  ]) {
    await estado.selectOption({ label: nombre });
    await expect.poll(guardado).toBe(enLaBase);
  }

  await page.reload();
  await expect(estado.locator("option:checked")).toHaveText("Cancelado");
});

for (const { caso, fallar, aviso } of [
  {
    caso: "se corta la conexión",
    fallar: (page: Page) => page.route("**/panel/pedidos", (ruta) => ruta.abort()),
    aviso: "No pudimos cambiar el estado del pedido. Revisa tu conexión e intenta de nuevo.",
  },
  {
    caso: "la sesión terminó",
    fallar: (page: Page) => page.context().clearCookies(),
    aviso: "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí.",
  },
]) {
  test(`si ${caso} al cambiar el estado, el pedido lo avisa y muestra el estado que quedó`, async ({ page, request }) => {
    const { tienda, meta, ids } = await tiendaConProductos(page);
    const llega = avisoDeMensajes(meta, tienda.whatsapp, [textoDeCliente(carritoCon(`p${ids.polo}x1`))]);
    expect((await enviarAviso(request, llega)).status()).toBe(200);
    await page.getByRole("link", { name: "Pedidos" }).click();
    const pedido = page.getByRole("article", { name: "Pedido 1" });
    await fallar(page);

    await pedido.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Enviado" });

    await expect(pedido.getByRole("alert")).toHaveText(aviso);
    await expect(pedido.getByRole("combobox", { name: "Estado" }).locator("option:checked")).toHaveText("Reservado");
    const { data } = await admin.from("pedidos").select("estado").eq("tienda_id", tienda.id).single();
    expect(data?.estado).toBe("reservado");
  });
}

test("si el estado se guardó pero la respuesta no llegó, el pedido muestra el nuevo estado y sin aviso", async ({
  page,
  request,
}) => {
  const { tienda, meta, ids } = await tiendaConProductos(page);
  const aviso = avisoDeMensajes(meta, tienda.whatsapp, [textoDeCliente(carritoCon(`p${ids.polo}x1`))]);
  expect((await enviarAviso(request, aviso)).status()).toBe(200);
  await page.getByRole("link", { name: "Pedidos" }).click();
  const pedido = page.getByRole("article", { name: "Pedido 1" });
  const estado = pedido.getByRole("combobox", { name: "Estado" });
  const perdida = new Promise<void>((listo) =>
    page.route(
      "**/panel/pedidos",
      async (ruta) => {
        await ruta.fetch();
        await ruta.abort();
        listo();
      },
      { times: 1 },
    ),
  );

  await estado.selectOption({ label: "Enviado" });
  await perdida;

  // La lista muestra el estado elegido mientras se guarda: termina cuando se vuelve a poder elegir.
  await expect(estado).toBeEnabled();
  await expect(estado.locator("option:checked")).toHaveText("Enviado");
  await expect(pedido.getByRole("alert")).toHaveCount(0);
});

test("ningún dueño puede ver ni cambiar los pedidos de otra tienda, ni crear o borrar pedidos, con o sin sesión; de los suyos solo cambia el estado", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  // Como los crea el servidor cuando llega un carrito.
  const datosDe = (tienda: number) => ({
    en_tienda: tienda,
    mensaje: `wamid.prueba-${tienda}`,
    nombre: "Ana Pérez",
    telefono: "51911222333",
    cliente: "PE.13491208655302741918",
    lineas: [{ producto_id: null, variante_id: null, nombre: "Polo", cantidad: 1, precio_centimos: 2800 }],
  });
  const pedidoDe = async (tienda: number) => {
    const { error } = await admin.rpc("crear_pedido", datosDe(tienda));
    if (error) throw error;
    return (await admin.from("pedidos").select("id").eq("tienda_id", tienda).single()).data!.id;
  };
  const suyo = await pedidoDe(suTienda);
  const ajeno = await pedidoDe(otraTienda);
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

  for (const intento of [
    sinSesion.from("pedidos").select("id"),
    sinSesion.from("lineas_de_pedido").select("id"),
    sinSesion.from("pedidos").update({ estado: "cancelado" }).eq("id", suyo),
    sinSesion.rpc("crear_pedido", { ...datosDe(suTienda), mensaje: "wamid.sin-sesion" }),
    // De los suyos, el dueño solo cambia el estado.
    comoDueno.from("pedidos").update({ total_centimos: 1 }).eq("id", suyo),
    comoDueno.from("pedidos").update({ tienda_id: otraTienda }).eq("id", suyo),
    comoDueno.from("pedidos").insert({
      tienda_id: suTienda,
      numero: 99,
      mensaje_id: "wamid.del-dueno",
      cliente_nombre: "",
      cliente_id: "PE.1",
      total_centimos: 1,
    }),
    comoDueno.from("pedidos").delete().eq("id", suyo),
    comoDueno.from("lineas_de_pedido").insert({ pedido_id: suyo, orden: 9, nombre: "Gratis", cantidad: 1, precio_centimos: 1 }),
    comoDueno.from("lineas_de_pedido").update({ precio_centimos: 1 }).eq("pedido_id", suyo),
    comoDueno.from("lineas_de_pedido").delete().eq("pedido_id", suyo),
    comoDueno.rpc("crear_pedido", { ...datosDe(suTienda), mensaje: "wamid.del-dueno" }),
  ]) {
    expect((await intento).error?.code).toBe("42501");
  }
  // Con sesión, solo ve los suyos, y el estado de uno ajeno no lo encuentra.
  expect((await comoDueno.from("pedidos").select("id")).data).toEqual([{ id: suyo }]);
  expect((await comoDueno.from("lineas_de_pedido").select("pedido_id")).data).toEqual([{ pedido_id: suyo }]);
  const { data: cambiados } = await comoDueno.from("pedidos").update({ estado: "cancelado" }).eq("id", ajeno).select("id");
  expect(cambiados).toEqual([]);
  const { error } = await comoDueno.from("pedidos").update({ estado: "cancelado" }).eq("id", suyo);
  expect(error).toBeNull();

  const { data: guardados } = await admin
    .from("pedidos")
    .select("id, tienda_id, estado, total_centimos")
    .in("id", [suyo, ajeno])
    .order("id");
  expect(guardados).toEqual([
    { id: suyo, tienda_id: suTienda, estado: "cancelado", total_centimos: 2800 },
    { id: ajeno, tienda_id: otraTienda, estado: "reservado", total_centimos: 2800 },
  ]);
  const { data: lineas } = await admin.from("lineas_de_pedido").select("pedido_id").in("pedido_id", [suyo, ajeno]);
  expect(lineas).toHaveLength(2);
});

// Pedidos de una tienda, como los crea el servidor cuando llega un carrito.
async function crearPedidos(tiendaId: number, cuantos: number) {
  for (let vez = 1; vez <= cuantos; vez++) {
    const { error } = await admin.rpc("crear_pedido", {
      en_tienda: tiendaId,
      mensaje: `wamid.prueba-${tiendaId}-${vez}`,
      nombre: "Ana Pérez",
      telefono: "51911222333",
      cliente: "PE.13491208655302741918",
      lineas: [{ producto_id: null, variante_id: null, nombre: "Polo", cantidad: 1, precio_centimos: 2800 }],
    });
    if (error) throw error;
  }
}

test("Pedidos se ve de 10 en 10, los más nuevos primero", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await crearPedidos(tienda.id, 11);

  await page.getByRole("link", { name: "Pedidos" }).click();
  const numeros = page.getByRole("heading", { level: 2 });
  await expect(numeros).toHaveText(Array.from({ length: 10 }, (_, vez) => `Pedido ${11 - vez}`));
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  await page.getByRole("link", { name: "Siguiente" }).click();
  await expect(numeros).toHaveText(["Pedido 1"]);
  await expect(page.getByText("Página 2 de 2")).toBeVisible();
  await page.getByRole("link", { name: "Anterior" }).click();
  await expect(numeros).toHaveCount(10);
});

test("sin pedidos, la página dice cuándo llegan", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await page.getByRole("link", { name: "Pedidos" }).click();
  await expect(
    page.getByText("Todavía no tienes pedidos. Llegan aquí cuando un cliente te envía su carrito, con tu WhatsApp conectado."),
  ).toBeVisible();
});

test("con nombres largos, la página de pedidos no se desborda en 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const tienda = await entrarComoDuenoConTienda(page);
  // Sin espacios: así no se puede cortar entre palabras.
  const largo = "PoloDeAlgodónPeruanoPimaConCuelloRedondoYMangaLarga";
  const { error } = await admin.rpc("crear_pedido", {
    en_tienda: tienda.id,
    mensaje: `wamid.largo-${tienda.id}`,
    nombre: "MaríaFernandaDeLosÁngelesQuispeHuamánDeLaCruz",
    telefono: "51911222333",
    cliente: "PE.13491208655302741918",
    lineas: [{ producto_id: null, variante_id: null, nombre: largo, cantidad: 99999, precio_centimos: 2147483647 }],
  });
  if (error) throw error;

  await page.getByRole("link", { name: "Pedidos" }).click();
  await expect(page.getByRole("article", { name: "Pedido 1" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

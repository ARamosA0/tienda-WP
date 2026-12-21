import { test, expect } from "@playwright/test";
import { admin, borrarCuentasCreadas, crearCuenta, diaEnLima, linkNuevo, whatsappNuevo } from "./ayudantes";

// Una opción es solo su nombre, o su nombre y su precio. Una variante puede tener subvariantes.
type OpcionDePrueba = string | { nombre: string; precio_centimos?: number };
type VarianteDePrueba = OpcionDePrueba | { nombre: string; precio_centimos?: number; subvariantes: OpcionDePrueba[] };
const opcion = (opcion: OpcionDePrueba) => (typeof opcion === "string" ? { nombre: opcion } : opcion);

// Crea una tienda con esos productos, sus variantes y sus categorías, para los datos que no tiene
// tienda-demo. Devuelve su link.
async function tiendaCon(
  ...productos: {
    nombre: string;
    descripcion: string;
    variantes?: VarianteDePrueba[];
    categorias?: string[];
    descuento_porcentaje?: number;
    descuento_centimos?: number;
    descuento_desde?: string;
    descuento_hasta?: string;
  }[]
) {
  const cuenta = await crearCuenta();
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id })
    .select("id, slug")
    .single();
  if (error) throw error;
  const { data: guardados, error: errorProducto } = await admin
    .from("productos")
    .insert(
      productos.map(({ nombre, descripcion, descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta }) => ({
        nombre,
        descripcion,
        descuento_porcentaje,
        descuento_centimos,
        descuento_desde,
        descuento_hasta,
        tienda_id: tienda.id,
        precio_centimos: 1234550,
        foto: "/demo/producto.svg",
      })),
    )
    .select("id, nombre");
  if (errorProducto) throw errorProducto;
  for (const { nombre, variantes = [] } of productos) {
    const producto_id = guardados.find((guardado) => guardado.nombre === nombre)!.id;
    for (const [orden, variante] of variantes.entries()) {
      const { subvariantes = [], ...datos } = { subvariantes: [], ...opcion(variante) };
      const { data: guardada, error } = await admin
        .from("variantes")
        .insert({ producto_id, ...datos, orden })
        .select("id")
        .single();
      if (error) throw error;
      const { error: errorSub } = await admin
        .from("variantes")
        .insert(
          subvariantes.map((subvariante, orden) => ({
            producto_id,
            variante_id: guardada.id,
            ...opcion(subvariante),
            orden,
          })),
        );
      if (errorSub) throw errorSub;
    }
  }
  const nombres = [...new Set(productos.flatMap(({ categorias = [] }) => categorias))];
  if (nombres.length) {
    const { data: categorias, error } = await admin
      .from("categorias")
      .insert(nombres.map((nombre) => ({ tienda_id: tienda.id, nombre })))
      .select("id, nombre");
    if (error) throw error;
    const { error: errorUnion } = await admin.from("productos_categorias").insert(
      productos.flatMap(({ nombre, categorias: suyas = [] }) =>
        suyas.map((categoria) => ({
          producto_id: guardados.find((guardado) => guardado.nombre === nombre)!.id,
          categoria_id: categorias.find((otra) => otra.nombre === categoria)!.id,
          tienda_id: tienda.id,
        })),
      ),
    );
    if (errorUnion) throw errorUnion;
  }
  return tienda.slug as string;
}

test.afterEach(borrarCuentasCreadas);

test("muestra los productos de la tienda con foto, descripción y precio", async ({ page }) => {
  await page.goto("/tienda-demo");

  const polo = page.getByRole("article").filter({ hasText: "Polo negro" });
  await expect(polo.getByRole("img", { name: "Polo negro" })).toBeVisible();
  await expect(polo.getByText("Polo de algodón, talla única")).toBeVisible();
  await expect(polo.getByText("S/ 35.00")).toBeVisible();

  const gorra = page.getByRole("article").filter({ hasText: "Gorra" });
  await expect(gorra.getByRole("img", { name: "Gorra" })).toBeVisible();
  await expect(gorra.getByText("Gorra bordada")).toBeVisible();
  await expect(gorra.getByText("S/ 25.00")).toBeVisible();
});

test("el catálogo de una tienda no muestra productos de otra tienda", async ({ page }) => {
  await page.goto("/otra-tienda");

  await expect(page.getByRole("article").filter({ hasText: "Taza" })).toBeVisible();
  await expect(page.getByText("Polo negro")).toHaveCount(0);
  await expect(page.getByText("Gorra")).toHaveCount(0);
});

test("agregar un producto lo muestra en el carrito con cantidad 1 y su subtotal", async ({ page }) => {
  await page.goto("/tienda-demo");

  await page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" })
    .click();

  const linea = page
    .getByRole("region", { name: "Carrito" })
    .getByRole("listitem")
    .filter({ hasText: "Polo negro" });
  await expect(linea).toContainText("Cantidad: 1");
  await expect(linea).toContainText("Subtotal: S/ 35.00");
});

test("tocar Agregar en un producto que ya está en el carrito suma uno más", async ({ page }) => {
  await page.goto("/tienda-demo");

  const agregar = page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" });
  await agregar.click();
  await agregar.click();

  const linea = page
    .getByRole("region", { name: "Carrito" })
    .getByRole("listitem")
    .filter({ hasText: "Polo negro" });
  await expect(linea).toContainText("Cantidad: 2");
  await expect(linea).toContainText("Subtotal: S/ 70.00");
});

test("el botón + sube la cantidad y el subtotal", async ({ page }) => {
  await page.goto("/tienda-demo");

  await page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" })
    .click();

  const linea = page
    .getByRole("region", { name: "Carrito" })
    .getByRole("listitem")
    .filter({ hasText: "Polo negro" });
  await linea.getByRole("button", { name: "Sumar uno" }).click();

  await expect(linea).toContainText("Cantidad: 2");
  await expect(linea).toContainText("Subtotal: S/ 70.00");
});

test("el botón − baja la cantidad y el subtotal", async ({ page }) => {
  await page.goto("/tienda-demo");

  const agregar = page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" });
  await agregar.click();
  await agregar.click();

  const linea = page
    .getByRole("region", { name: "Carrito" })
    .getByRole("listitem")
    .filter({ hasText: "Polo negro" });
  await expect(linea).toContainText("Cantidad: 2");
  await linea.getByRole("button", { name: "Quitar uno" }).click();

  await expect(linea).toContainText("Cantidad: 1");
  await expect(linea).toContainText("Subtotal: S/ 35.00");
});

test("el botón − con cantidad 1 saca el producto del carrito", async ({ page }) => {
  await page.goto("/tienda-demo");

  await page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" })
    .click();

  const linea = page
    .getByRole("region", { name: "Carrito" })
    .getByRole("listitem")
    .filter({ hasText: "Polo negro" });
  await expect(linea).toContainText("Cantidad: 1");
  await linea.getByRole("button", { name: "Quitar uno" }).click();

  await expect(linea).toHaveCount(0);
});

test("el total suma los subtotales de todos los productos", async ({ page }) => {
  await page.goto("/tienda-demo");

  const agregarPolo = page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" });
  await agregarPolo.click();
  await agregarPolo.click();
  await page
    .getByRole("article")
    .filter({ hasText: "Gorra" })
    .getByRole("button", { name: "Agregar" })
    .click();

  await expect(page.getByRole("region", { name: "Carrito" })).toContainText("Total: S/ 95.00");
});

// Los ids de los productos y las variantes de una tienda, por su nombre ("Polo", "Polo Rojo"): son los del
// código del carrito.
async function idsDe(link: string) {
  const { data, error } = await admin
    .from("productos")
    .select("id, nombre, variantes (id, nombre), tiendas!inner (slug)")
    .eq("tiendas.slug", link);
  if (error) throw error;
  return Object.fromEntries(
    data.flatMap((producto) => [
      [producto.nombre, producto.id],
      ...producto.variantes.map((variante) => [`${producto.nombre} ${variante.nombre}`, variante.id]),
    ]),
  );
}

test("el botón de WhatsApp apunta a wa.me con el número de la tienda y el mensaje acordado", async ({
  page,
}) => {
  await page.goto("/tienda-demo");

  const agregarPolo = page
    .getByRole("article")
    .filter({ hasText: "Polo negro" })
    .getByRole("button", { name: "Agregar" });
  await agregarPolo.click();
  await agregarPolo.click();
  await page
    .getByRole("article")
    .filter({ hasText: "Gorra" })
    .getByRole("button", { name: "Agregar" })
    .click();

  const enlace = page.getByRole("link", { name: "Enviar pedido por WhatsApp" });
  const url = new URL((await enlace.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe("https://wa.me/51987654321");
  // La última línea es el código del carrito: el producto (p) o la variante (v), y la cantidad.
  const ids = await idsDe("tienda-demo");
  expect(url.searchParams.get("text")).toBe(
    "Hola, quiero hacer este pedido:\n- 2 x Polo negro: S/ 70.00\n- 1 x Gorra: S/ 25.00\nTotal: S/ 95.00\n" +
      `Código: p${ids["Polo negro"]}x2 p${ids["Gorra"]}x1`,
  );
});

test("un link de tienda que no existe muestra 'tienda no encontrada'", async ({ page }) => {
  await page.goto("/tienda-que-no-existe");

  await expect(page.getByRole("heading", { name: "Tienda no encontrada" })).toBeVisible();
  await expect(page.getByText("Revisa el link que te compartieron.")).toBeVisible();
});

test("una tienda sin número de WhatsApp no deja enviar el pedido", async ({ page }) => {
  await page.goto("/tienda-sin-whatsapp");

  await page
    .getByRole("article")
    .filter({ hasText: "Llavero" })
    .getByRole("button", { name: "Agregar" })
    .click();

  const carrito = page.getByRole("region", { name: "Carrito" });
  await expect(carrito.getByText("La tienda no está recibiendo pedidos por ahora.")).toBeVisible();
  await expect(carrito.getByRole("link", { name: "Enviar pedido por WhatsApp" })).toHaveCount(0);
});

for (const ancho of [360, 1280]) {
  test(`un nombre largo sin espacios no desborda el catálogo ni el carrito en una pantalla de ${ancho} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 740 });
    const largo = "PoloDeAlgodónPeinadoConEstampadoEdiciónLimitadaVerano2026";
    const link = await tiendaCon({ nombre: largo, descripcion: `https://${largo}.example.com` });
    await page.goto(`/${link}`);

    await page.getByRole("button", { name: "Agregar" }).click();

    await expect(page.getByRole("region", { name: "Carrito" }).getByText(largo)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(ancho);
  });
}

test("una descripción larga se lee completa en el catálogo", async ({ page }) => {
  const descripcion = `${"Polo de algodón peinado, cuello redondo y costura doble. ".repeat(8)}No incluye envío a provincia.`;
  const link = await tiendaCon({ nombre: "Polo rojo", descripcion });
  await page.goto(`/${link}`);

  const texto = page.getByText("No incluye envío a provincia.");
  await expect(texto).toBeVisible();
  // Nada queda escondido debajo del borde del párrafo.
  expect(await texto.evaluate((p) => p.scrollHeight - p.clientHeight)).toBeLessThanOrEqual(0);
});

test("en computadora, con muchos productos en el carrito, el botón de WhatsApp sigue a la vista", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  const nombres = Array.from({ length: 8 }, (_, i) => `Polo ${i + 1}`);
  const link = await tiendaCon(...nombres.map((nombre) => ({ nombre, descripcion: "" })));
  await page.goto(`/${link}`);

  for (const nombre of nombres) {
    await page
      .getByRole("article")
      .filter({ hasText: nombre })
      .getByRole("button", { name: "Agregar" })
      .click();
  }

  const carrito = page.getByRole("region", { name: "Carrito" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(carrito.getByRole("link", { name: "Enviar pedido por WhatsApp" })).toBeInViewport({ ratio: 1 });
  await expect(carrito.getByText("Total:", { exact: true })).toBeInViewport({ ratio: 1 });
  // Se llega hasta el último producto del carrito.
  const ultimo = carrito.getByText("Polo 8");
  await ultimo.scrollIntoViewIfNeeded();
  await expect(ultimo).toBeInViewport({ ratio: 1 });
});

test("al compartir un catálogo por WhatsApp, la vista previa tiene el link de la tienda como título", async ({
  request,
}) => {
  const respuesta = await request.get("/tienda-demo", { headers: { "user-agent": "WhatsApp/2.24" } });

  const html = await respuesta.text();
  expect(/<title>(.*?)<\/title>/.exec(html)?.[1]).toBe("tienda-demo");
  expect(html).toContain('content="Mira los productos y envía tu pedido por WhatsApp."');
});

test("el catálogo descarga las fotos a medida que se baja, no todas al abrirse", async ({ page }) => {
  const cuenta = await crearCuenta();
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id })
    .select("id, slug")
    .single();
  if (error) throw error;
  // Cada producto con su foto. No hace falta que existan: se mira cuáles se piden.
  const fotos = Array.from({ length: 60 }, () => `${tienda.id}/${crypto.randomUUID()}`);
  const { error: errorProductos } = await admin.from("productos").insert(
    fotos.map((foto, i) => ({
      tienda_id: tienda.id,
      nombre: `Polo ${i + 1}`,
      descripcion: "",
      precio_centimos: 3550,
      foto,
    })),
  );
  if (errorProductos) throw errorProductos;
  const pedidas = new Set<string>();
  page.on("request", (pedido) => {
    const foto = fotos.find((ruta) => pedido.url().endsWith(ruta));
    if (foto) pedidas.add(foto);
  });

  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("article")).toHaveCount(60);
  await page.waitForLoadState("networkidle");

  expect(pedidas).toContain(fotos[0]);
  expect(pedidas).not.toContain(fotos[59]);

  await page.getByRole("article").last().scrollIntoViewIfNeeded();
  await expect.poll(() => pedidas.has(fotos[59])).toBe(true);
});

test("el carrito se conserva al ir a WhatsApp y volver, y al recargar, y cada tienda tiene el suyo", async ({
  page,
}) => {
  const [link, otroLink] = [
    await tiendaCon({ nombre: "Polo", descripcion: "" }, { nombre: "Gorra", descripcion: "" }),
    await tiendaCon({ nombre: "Taza", descripcion: "" }),
  ];
  await page.route("https://wa.me/**", (ruta) => ruta.fulfill({ contentType: "text/html", body: "WhatsApp" }));
  const carrito = page.getByRole("region", { name: "Carrito" });
  const agregar = (nombre: string) =>
    page.getByRole("article").filter({ hasText: nombre }).getByRole("button", { name: "Agregar" }).click();
  await page.goto(`/${link}`);
  await agregar("Polo");
  await agregar("Polo");
  await agregar("Gorra");

  await carrito.getByRole("link", { name: "Enviar pedido por WhatsApp" }).click();
  await expect(page).toHaveURL(/wa\.me/);
  await page.goBack();

  const polo = carrito.getByRole("listitem").filter({ hasText: "Polo" });
  await expect(polo.getByText("Cantidad: 2")).toBeVisible();
  await expect(carrito.getByRole("listitem")).toHaveCount(2);

  // Lo que se quita tampoco vuelve.
  await carrito.getByRole("listitem").filter({ hasText: "Gorra" }).getByRole("button", { name: "Quitar uno" }).click();
  await page.reload();
  await expect(polo.getByText("Cantidad: 2")).toBeVisible();
  await expect(carrito.getByRole("listitem")).toHaveCount(1);

  await page.goto(`/${otroLink}`);
  await expect(carrito.getByText("Está vacío.")).toBeVisible();
  await agregar("Taza");
  await page.goto(`/${link}`);
  await expect(polo.getByText("Cantidad: 2")).toBeVisible();
});

test("si el navegador no deja guardar el carrito, igual se puede comprar", async ({ page }) => {
  const errores: Error[] = [];
  page.on("pageerror", (error) => errores.push(error));
  // Así se comporta Chrome cuando el cliente bloquea todas las cookies.
  await page.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new DOMException("Access is denied for this document.", "SecurityError");
      },
    }),
  );
  await page.goto("/tienda-demo");

  await page.getByRole("article").filter({ hasText: "Gorra" }).getByRole("button", { name: "Agregar" }).click();

  const carrito = page.getByRole("region", { name: "Carrito" });
  await expect(carrito.getByText("Cantidad: 1")).toBeVisible();
  await expect(carrito.getByRole("link", { name: "Enviar pedido por WhatsApp" })).toBeVisible();
  expect(errores).toEqual([]);
});

test("en el catálogo, elegir una variante y tocar 'Agregar' la pone en el carrito con su nombre, y otra variante va en otra línea", async ({
  page,
}) => {
  const link = await tiendaCon({ nombre: "Taza", descripcion: "", variantes: ["Blanca", "Negra"] });
  await page.goto(`/${link}`);
  const taza = page.getByRole("article").filter({ hasText: "Taza" });

  await taza.getByRole("radio", { name: "Blanca" }).check();
  await taza.getByRole("button", { name: "Agregar" }).click();
  await taza.getByRole("button", { name: "Agregar" }).click();
  await taza.getByRole("radio", { name: "Negra" }).check();
  await taza.getByRole("button", { name: "Agregar" }).click();

  const lineas = page.getByRole("region", { name: "Carrito" }).getByRole("listitem");
  await expect(lineas).toHaveCount(2);
  await expect(lineas.filter({ hasText: "Taza (Blanca)" }).getByText("Cantidad: 2")).toBeVisible();
  await expect(lineas.filter({ hasText: "Taza (Negra)" }).getByText("Cantidad: 1")).toBeVisible();
});

test("al elegir una variante con subvariantes aparecen sus subvariantes, y al agregar una queda como 'Polo (Rojo, M)'", async ({
  page,
}) => {
  const link = await tiendaCon({
    nombre: "Polo",
    descripcion: "",
    variantes: [{ nombre: "Rojo", subvariantes: ["S", "M"] }, { nombre: "Azul", subvariantes: ["L"] }, "Verde"],
  });
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const opcion = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true });
  await expect(opcion("S")).toHaveCount(0);

  await opcion("Rojo").check();
  await expect(opcion("L")).toHaveCount(0);
  await opcion("M").check();
  await polo.getByRole("button", { name: "Agregar" }).click();

  // Al cambiar de variante, la subvariante elegida se borra, también al volver.
  await opcion("Azul").check();
  await expect(opcion("M")).toHaveCount(0);
  await opcion("Rojo").check();
  await expect(opcion("M")).not.toBeChecked();
  await polo.getByRole("button", { name: "Agregar" }).click();

  await opcion("Verde").check();
  await polo.getByRole("button", { name: "Agregar" }).click();

  const lineas = page.getByRole("region", { name: "Carrito" }).getByRole("listitem");
  await expect(lineas).toHaveCount(2);
  await expect(lineas.filter({ hasText: "Polo (Rojo, M)" }).getByText("Cantidad: 1")).toBeVisible();
  await expect(lineas.filter({ hasText: "Polo (Verde)" }).getByText("Cantidad: 1")).toBeVisible();
});

test("sin precio propio, una subvariante cuesta lo que su variante, y una variante lo que el producto", async ({
  page,
}) => {
  // El producto cuesta S/ 12345.50.
  const link = await tiendaCon({
    nombre: "Polo",
    descripcion: "",
    variantes: [
      { nombre: "Rojo", precio_centimos: 4000, subvariantes: ["S", { nombre: "XL", precio_centimos: 4500 }] },
      { nombre: "Azul", subvariantes: ["M"] },
      "Verde",
    ],
  });
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const elegir = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true }).check();

  await elegir("Rojo");
  await elegir("XL");
  await expect(polo.getByText("S/ 45.00")).toBeVisible();
  await elegir("S");
  await expect(polo.getByText("S/ 40.00")).toBeVisible();
  await polo.getByRole("button", { name: "Agregar" }).click();
  await elegir("Azul");
  await elegir("M");
  await polo.getByRole("button", { name: "Agregar" }).click();
  await elegir("Verde");
  await polo.getByRole("button", { name: "Agregar" }).click();

  const lineas = page.getByRole("region", { name: "Carrito" }).getByRole("listitem");
  await expect(lineas.filter({ hasText: "Polo (Rojo, S)" }).getByText("S/ 40.00")).toBeVisible();
  await expect(lineas.filter({ hasText: "Polo (Azul, M)" }).getByText("S/ 12345.50")).toBeVisible();
  await expect(lineas.filter({ hasText: "Polo (Verde)" }).getByText("S/ 12345.50")).toBeVisible();
});

test("si las opciones cuestan distinto, la tarjeta muestra 'Desde' y el precio más bajo hasta que el cliente elige", async ({
  page,
}) => {
  // Los productos cuestan S/ 12345.50: lo que se muestra es el precio de las opciones.
  const link = await tiendaCon(
    {
      nombre: "Polo",
      descripcion: "",
      variantes: [
        {
          nombre: "Rojo",
          subvariantes: [
            { nombre: "S", precio_centimos: 3000 },
            { nombre: "XL", precio_centimos: 4500 },
          ],
        },
        { nombre: "Azul", precio_centimos: 3500 },
      ],
    },
    {
      nombre: "Taza",
      descripcion: "",
      variantes: [
        { nombre: "Blanca", precio_centimos: 2000 },
        { nombre: "Negra", precio_centimos: 2000 },
      ],
    },
  );
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const elegir = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true }).check();

  await expect(polo.getByText("Desde S/ 30.00")).toBeVisible();
  // Al elegir una variante, el más bajo de sus subvariantes.
  await elegir("Rojo");
  await expect(polo.getByText("Desde S/ 30.00")).toBeVisible();
  await elegir("XL");
  await expect(polo.getByText("S/ 45.00")).toBeVisible();
  await expect(polo.getByText("Desde")).toHaveCount(0);
  await elegir("Azul");
  await expect(polo.getByText("S/ 35.00")).toBeVisible();
  await expect(polo.getByText("Desde")).toHaveCount(0);

  // Si todas cuestan lo mismo, ese precio, sin "Desde".
  const taza = page.getByRole("article").filter({ hasText: "Taza" });
  await expect(taza.getByText("S/ 20.00")).toBeVisible();
  await expect(taza.getByText("Desde")).toHaveCount(0);
});

test("agregar sin elegir una variante, o una subvariante, muestra 'Elige una opción' y el carrito no cambia", async ({
  page,
}) => {
  const link = await tiendaCon({
    nombre: "Polo",
    descripcion: "",
    variantes: [{ nombre: "Rojo", subvariantes: ["S"] }, "Azul"],
  });
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const carrito = page.getByRole("region", { name: "Carrito" });
  const aviso = polo.getByText("Elige una opción.");
  const agregar = () => polo.getByRole("button", { name: "Agregar" }).click();
  const elegir = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true }).check();

  await agregar();
  await expect(aviso).toBeVisible();
  await expect(carrito.getByText("Está vacío.")).toBeVisible();

  // Al elegir, el aviso se va. Si falta la subvariante, vuelve.
  await elegir("Rojo");
  await expect(aviso).toHaveCount(0);
  await agregar();
  await expect(aviso).toBeVisible();
  await expect(carrito.getByText("Está vacío.")).toBeVisible();

  await elegir("S");
  await expect(aviso).toHaveCount(0);
  await agregar();
  await expect(carrito.getByRole("listitem")).toHaveCount(1);
});

test("el mensaje de WhatsApp incluye la opción elegida y su precio en cada línea", async ({ page }) => {
  const link = await tiendaCon({
    nombre: "Polo",
    descripcion: "",
    variantes: [
      { nombre: "Rojo", subvariantes: [{ nombre: "M", precio_centimos: 3500 }] },
      { nombre: "Azul", precio_centimos: 2000 },
    ],
  });
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const elegir = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true }).check();
  const agregar = () => polo.getByRole("button", { name: "Agregar" }).click();
  await elegir("Azul");
  await agregar();
  await elegir("Rojo");
  await elegir("M");
  await agregar();
  await agregar();

  const enlace = page.getByRole("link", { name: "Enviar pedido por WhatsApp" });
  const url = new URL((await enlace.getAttribute("href"))!);
  // En el orden del catálogo, no en el que se agregaron.
  const ids = await idsDe(link);
  expect(url.searchParams.get("text")).toBe(
    "Hola, quiero hacer este pedido:\n- 2 x Polo (Rojo, M): S/ 70.00\n- 1 x Polo (Azul): S/ 20.00\nTotal: S/ 90.00\n" +
      `Código: v${ids["Polo M"]}x2 v${ids["Polo Azul"]}x1`,
  );
});

test("en el carrito de un cliente, al recargar, una opción que el dueño quitó desaparece, y una que renombró o cambió de precio muestra lo nuevo", async ({
  page,
}) => {
  const link = await tiendaCon({
    nombre: "Polo",
    descripcion: "",
    variantes: [{ nombre: "Rojo", subvariantes: [{ nombre: "S", precio_centimos: 3000 }] }, "Azul"],
  });
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const elegir = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true }).check();
  const agregar = () => polo.getByRole("button", { name: "Agregar" }).click();
  await elegir("Rojo");
  await elegir("S");
  await agregar();
  await agregar();
  await elegir("Azul");
  await agregar();

  // El dueño cambia sus variantes mientras el cliente tiene el carrito.
  const variantes = () =>
    admin.from("variantes").select("id, productos!inner(tiendas!inner(slug))").eq("productos.tiendas.slug", link);
  const { error: errorAlRenombrar } = await variantes()
    .eq("nombre", "S")
    .then(({ data }) => admin.from("variantes").update({ nombre: "Small", precio_centimos: 3200 }).eq("id", data![0].id));
  if (errorAlRenombrar) throw errorAlRenombrar;
  const { error: errorAlQuitar } = await variantes()
    .eq("nombre", "Azul")
    .then(({ data }) => admin.from("variantes").delete().eq("id", data![0].id));
  if (errorAlQuitar) throw errorAlQuitar;
  await page.reload();

  const lineas = page.getByRole("region", { name: "Carrito" }).getByRole("listitem");
  await expect(lineas).toHaveCount(1);
  const small = lineas.filter({ hasText: "Polo (Rojo, Small)" });
  await expect(small.getByText("Cantidad: 2")).toBeVisible();
  await expect(small.getByText("S/ 64.00")).toBeVisible();
});

test("en el catálogo, arriba están 'Todas' y un botón por categoría, en orden alfabético, y tocar una muestra solo sus productos", async ({
  page,
}) => {
  const link = await tiendaCon(
    { nombre: "Polo", descripcion: "", categorias: ["Polos", "Ofertas"] },
    { nombre: "Gorra", descripcion: "", categorias: ["Gorras"] },
    { nombre: "Llavero", descripcion: "" },
  );
  await page.goto(`/${link}`);
  const filtro = page.getByRole("group", { name: "Categorías" });
  const nombres = page.getByRole("article").getByRole("heading");
  const elegir = (nombre: string) => filtro.getByRole("radio", { name: nombre }).check();

  await expect(filtro.locator("label")).toHaveText(["Todas", "Gorras", "Ofertas", "Polos"]);
  await expect(filtro.getByRole("radio", { name: "Todas" })).toBeChecked();
  await expect(nombres).toHaveText(["Polo", "Gorra", "Llavero"]);

  // Uno en dos categorías aparece en las dos; uno sin categoría, solo en "Todas".
  await elegir("Ofertas");
  await expect(nombres).toHaveText(["Polo"]);
  await elegir("Polos");
  await expect(nombres).toHaveText(["Polo"]);
  await elegir("Gorras");
  await expect(nombres).toHaveText(["Gorra"]);
  await elegir("Todas");
  await expect(nombres).toHaveText(["Polo", "Gorra", "Llavero"]);
});

test("una categoría sin productos activos no aparece en el catálogo, y una tienda sin categorías no muestra la fila de botones", async ({
  page,
}) => {
  const link = await tiendaCon(
    { nombre: "Polo", descripcion: "", categorias: ["Polos"] },
    { nombre: "Gorra", descripcion: "", categorias: ["Gorras"] },
  );
  const { data: tienda } = await admin.from("tiendas").select("id").eq("slug", link).single();
  // Gorras queda solo con un producto desactivado, y Vacía no tiene ninguno.
  await admin.from("productos").update({ activo: false }).eq("tienda_id", tienda!.id).eq("nombre", "Gorra");
  await admin.from("categorias").insert({ tienda_id: tienda!.id, nombre: "Vacía" });
  await page.goto(`/${link}`);
  const filtro = page.getByRole("group", { name: "Categorías" });
  await expect(filtro.locator("label")).toHaveText(["Todas", "Polos"]);

  await page.goto(`/${await tiendaCon({ nombre: "Llavero", descripcion: "" })}`);
  await expect(page.getByRole("heading", { name: "Llavero" })).toBeVisible();
  await expect(filtro).toHaveCount(0);
});

test("un producto con 25 % de descuento muestra el precio anterior tachado, el nuevo y '-25%'", async ({ page }) => {
  await page.goto(`/${await tiendaCon({ nombre: "Polo", descripcion: "", descuento_porcentaje: 25 })}`);

  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await expect(polo.getByText("S/ 12345.50")).toHaveCSS("text-decoration-line", "line-through");
  // S/ 12345.50 menos 25 % son S/ 9259.125, y el medio céntimo sube.
  await expect(polo.getByText("S/ 9259.13")).toBeVisible();
  await expect(polo.getByText("-25%")).toBeVisible();
});

test("un descuento de S/ 10.00 baja también el precio de cada variante y subvariante, con '-S/ 10.00'", async ({
  page,
}) => {
  const link = await tiendaCon({
    nombre: "Polo",
    descripcion: "",
    descuento_centimos: 1000,
    variantes: [
      // Rojo L cuesta lo que Rojo, y Azul lo que el producto: S/ 12345.50.
      { nombre: "Rojo", precio_centimos: 3500, subvariantes: [{ nombre: "M", precio_centimos: 4000 }, "L"] },
      "Azul",
    ],
  });
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  const elegir = (nombre: string) => polo.getByRole("radio", { name: nombre, exact: true }).check();
  const tachado = (precio: string) =>
    expect(polo.getByText(precio)).toHaveCSS("text-decoration-line", "line-through");

  // Sin elegir, el más bajo es Rojo L.
  await tachado("S/ 35.00");
  await expect(polo.getByText("Desde S/ 25.00")).toBeVisible();
  await expect(polo.getByText("-S/ 10.00")).toBeVisible();
  await elegir("Rojo");
  await elegir("M");
  await tachado("S/ 40.00");
  await expect(polo.getByText("S/ 30.00")).toBeVisible();
  await elegir("Azul");
  await tachado("S/ 12345.50");
  await expect(polo.getByText("S/ 12335.50")).toBeVisible();
});

test("un descuento vale desde su día de inicio hasta su día de fin, los dos incluidos, en la hora de Lima", async ({
  page,
}) => {
  const conDescuento = (nombre: string, fechas: { descuento_desde?: string; descuento_hasta?: string }) => ({
    nombre,
    descripcion: "",
    descuento_porcentaje: 25,
    ...fechas,
  });
  const link = await tiendaCon(
    conDescuento("Empieza hoy", { descuento_desde: diaEnLima() }),
    conDescuento("Termina hoy", { descuento_hasta: diaEnLima() }),
    conDescuento("Empieza mañana", { descuento_desde: diaEnLima(1) }),
    conDescuento("Terminó ayer", { descuento_hasta: diaEnLima(-1) }),
  );
  await page.goto(`/${link}`);
  const tarjeta = (nombre: string) => page.getByRole("article").filter({ hasText: nombre });

  for (const nombre of ["Empieza hoy", "Termina hoy"]) {
    await expect(tarjeta(nombre).getByText("-25%")).toBeVisible();
  }
  for (const nombre of ["Empieza mañana", "Terminó ayer"]) {
    await expect(tarjeta(nombre).getByText("S/ 12345.50")).toBeVisible();
    await expect(tarjeta(nombre).getByText("-25%")).toHaveCount(0);
  }
});

test("los descuentos de las categorías se ven en sus productos: en cada precio, solo el mayor entre el propio y los de sus categorías, y un monto fijo igual o mayor que un precio no lo baja", async ({
  page,
}) => {
  const link = await tiendaCon(
    { nombre: "Polo", descripcion: "", categorias: ["Ofertas", "Pasada"] },
    { nombre: "Gorra", descripcion: "", descuento_porcentaje: 20, categorias: ["Ofertas", "Remate"] },
    { nombre: "Taza", descripcion: "", descuento_porcentaje: 30, categorias: ["Remate"] },
    {
      nombre: "Llavero",
      descripcion: "",
      categorias: ["Fijo"],
      variantes: [
        { nombre: "Chico", precio_centimos: 500 },
        { nombre: "Grande", precio_centimos: 4000 },
      ],
    },
  );
  const { data: tienda, error } = await admin.from("tiendas").select("id").eq("slug", link).single();
  if (error) throw error;
  for (const [nombre, descuento] of Object.entries({
    Ofertas: { descuento_porcentaje: 10 },
    Remate: { descuento_porcentaje: 25 },
    Fijo: { descuento_centimos: 1000 },
    // Terminó ayer: no cuenta.
    Pasada: { descuento_porcentaje: 50, descuento_hasta: diaEnLima(-1) },
  })) {
    const { error } = await admin.from("categorias").update(descuento).eq("tienda_id", tienda.id).eq("nombre", nombre);
    if (error) throw error;
  }
  await page.goto(`/${link}`);
  const tarjeta = (nombre: string) => page.getByRole("article").filter({ hasText: nombre });

  // Los productos cuestan S/ 12345.50. Polo: el 10 % de Ofertas.
  await expect(tarjeta("Polo").getByText("S/ 11110.95")).toBeVisible();
  await expect(tarjeta("Polo").getByText("-10%")).toBeVisible();
  // Gorra: el 25 % de Remate le gana a su 20 % y al 10 % de Ofertas. S/ 9259.125 sube a S/ 9259.13.
  await expect(tarjeta("Gorra").getByText("S/ 9259.13")).toBeVisible();
  await expect(tarjeta("Gorra").getByText("-25%")).toBeVisible();
  // Taza: su 30 % le gana al 25 % de Remate.
  await expect(tarjeta("Taza").getByText("S/ 8641.85")).toBeVisible();
  await expect(tarjeta("Taza").getByText("-30%")).toBeVisible();
  // Llavero: S/ 10.00 baja el Grande, pero no el Chico, que cuesta S/ 5.00.
  const llavero = tarjeta("Llavero");
  await expect(llavero.getByText("Desde S/ 5.00")).toHaveCSS("text-decoration-line", "none");
  await llavero.getByRole("radio", { name: "Grande" }).check();
  await expect(llavero.getByText("S/ 40.00")).toHaveCSS("text-decoration-line", "line-through");
  await expect(llavero.getByText("S/ 30.00")).toBeVisible();
  await expect(llavero.getByText("-S/ 10.00")).toBeVisible();
  await llavero.getByRole("radio", { name: "Chico" }).check();
  await expect(llavero.getByText("S/ 5.00")).toHaveCSS("text-decoration-line", "none");
  await expect(llavero.getByText("-S/")).toHaveCount(0);
});

test("el carrito y el mensaje de WhatsApp usan los precios rebajados, en cada línea y en el total", async ({
  page,
}) => {
  const link = await tiendaCon(
    { nombre: "Polo", descripcion: "", descuento_porcentaje: 25 },
    { nombre: "Gorra", descripcion: "", descuento_centimos: 1000, variantes: [{ nombre: "Roja", precio_centimos: 3000 }] },
  );
  await page.goto(`/${link}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await polo.getByRole("button", { name: "Agregar" }).click();
  await polo.getByRole("button", { name: "Agregar" }).click();
  const gorra = page.getByRole("article").filter({ hasText: "Gorra" });
  await gorra.getByRole("radio", { name: "Roja" }).check();
  await gorra.getByRole("button", { name: "Agregar" }).click();

  // Polo: S/ 12345.50 menos 25 % son S/ 9259.13, y 2 son S/ 18518.26. Gorra Roja: S/ 30.00 menos S/ 10.00.
  const carrito = page.getByRole("region", { name: "Carrito" });
  await expect(carrito.getByRole("listitem").filter({ hasText: "Polo" })).toContainText("Subtotal: S/ 18518.26");
  await expect(carrito.getByRole("listitem").filter({ hasText: "Gorra (Roja)" })).toContainText("Subtotal: S/ 20.00");
  await expect(carrito.getByText("S/ 18538.26")).toBeVisible();
  const enlace = page.getByRole("link", { name: "Enviar pedido por WhatsApp" });
  const url = new URL((await enlace.getAttribute("href"))!);
  const ids = await idsDe(link);
  expect(url.searchParams.get("text")).toBe(
    "Hola, quiero hacer este pedido:\n- 2 x Polo: S/ 18518.26\n- 1 x Gorra (Roja): S/ 20.00\nTotal: S/ 18538.26\n" +
      `Código: p${ids["Polo"]}x2 v${ids["Gorra Roja"]}x1`,
  );
});

test("si el dueño quita la variante o la categoría que el cliente eligió, al volver al catálogo dentro de la app se ve sin elegir", async ({
  page,
}) => {
  const slug = await tiendaCon({ nombre: "Polo", descripcion: "Algodón", variantes: ["Rojo", "Azul"], categorias: ["Polos", "Verano"] });
  await page.goto(`/${slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await polo.getByRole("radio", { name: "Rojo", exact: true }).check();
  await page.getByRole("radio", { name: "Polos" }).check();

  // Sale a la portada y vuelve dentro de la app: Next conserva el catálogo oculto, con lo elegido. El
  // catálogo no tiene links a otra página: se usa el router de Next, que está en window para depurar.
  const irA = (direccion: string) =>
    page.evaluate((direccion) => (window as unknown as { next: { router: { push(d: string): void } } }).next.router.push(direccion), direccion);
  await irA("/");
  await expect(page).toHaveURL("/");
  const { data: tienda, error } = await admin.from("tiendas").select("id, productos (id)").eq("slug", slug).single();
  if (error) throw error;
  const [{ error: errorVariante }, { error: errorCategoria }] = await Promise.all([
    admin.from("variantes").delete().eq("producto_id", tienda.productos[0].id).eq("nombre", "Rojo"),
    admin.from("categorias").delete().eq("tienda_id", tienda.id).eq("nombre", "Polos"),
  ]);
  if (errorVariante) throw errorVariante;
  if (errorCategoria) throw errorCategoria;
  await irA(`/${slug}`);

  await expect(polo).toBeVisible();
  await expect(polo.getByRole("radio", { name: "Azul", exact: true })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Todas" })).toBeChecked();
});

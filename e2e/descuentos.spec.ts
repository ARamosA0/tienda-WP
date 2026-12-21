import { test, expect, type Locator } from "@playwright/test";
import {
  admin,
  borrarCuentasCreadas,
  cuantosProductos,
  diaEnLima,
  dosDuenos,
  entrarComoDuenoConTienda,
  FOTO_PNG,
  perderRespuesta,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

test("al agregar un producto con 25 % de descuento, el catálogo muestra el precio anterior tachado, el nuevo y '-25%'", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("40.00");
  await dialogo.getByRole("radio", { name: "Porcentaje" }).check();
  await dialogo.getByLabel("Porcentaje de descuento").fill("25");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo rojo" });
  await expect(polo.getByText("S/ 40.00")).toHaveCSS("text-decoration-line", "line-through");
  await expect(polo.getByText("S/ 30.00")).toBeVisible();
  await expect(polo.getByText("-25%")).toBeVisible();
});

test("al editar un producto, el dueño le pone un descuento de S/ 10.00, y el catálogo muestra el precio anterior tachado, el nuevo y '-S/ 10.00'", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "Polo rojo",
    descripcion: "",
    precio_centimos: 3500,
    foto: "/demo/producto.svg",
  });
  if (error) throw error;
  await page.reload();

  await page.getByRole("row").filter({ hasText: "Polo rojo" }).getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByRole("radio", { name: "Monto fijo" }).check();
  await dialogo.getByLabel("Monto de descuento").fill("10");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo rojo" });
  await expect(polo.getByText("S/ 35.00")).toHaveCSS("text-decoration-line", "line-through");
  await expect(polo.getByText("S/ 25.00")).toBeVisible();
  await expect(polo.getByText("-S/ 10.00")).toBeVisible();
});

test("al agregar un producto, el dueño pone las fechas del descuento, y el catálogo lo muestra solo desde el día de inicio hasta el de fin", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  // Agrega el producto desde el diálogo, a S/ 40.00, con 25 % de descuento entre esos días.
  async function agregar(nombre: string, desde: string, hasta: string) {
    await page.getByRole("button", { name: "Agregar producto" }).click();
    const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
    await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
    await dialogo.getByLabel("Nombre").fill(nombre);
    await dialogo.getByLabel("Precio").fill("40.00");
    await dialogo.getByRole("radio", { name: "Porcentaje" }).check();
    await dialogo.getByLabel("Porcentaje de descuento").fill("25");
    await dialogo.getByLabel("Desde").fill(desde);
    await dialogo.getByLabel("Hasta").fill(hasta);
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect(dialogo).toBeHidden();
  }
  await agregar("Polo rojo", diaEnLima(), diaEnLima());
  await agregar("Gorra", diaEnLima(1), diaEnLima(2));

  await page.goto(`/${tienda.slug}`);
  const tarjeta = (nombre: string) => page.getByRole("article").filter({ hasText: nombre });
  await expect(tarjeta("Polo rojo").getByText("-25%")).toBeVisible();
  await expect(tarjeta("Gorra").getByText("S/ 40.00")).toBeVisible();
  await expect(tarjeta("Gorra").getByText("-25%")).toHaveCount(0);
});

test("un porcentaje fuera de 1 a 99 o con decimales, un monto que no es mayor a 0 o una fecha de fin antes que la de inicio muestran qué corregir, y el producto no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("40.00");
  // Los mensajes se alternan: así cada uno es la respuesta de su intento, no el aviso anterior.
  async function intentar(tipo: "Porcentaje" | "Monto fijo", valor: string, mensaje: string) {
    await dialogo.getByRole("radio", { name: tipo }).check();
    await dialogo.getByLabel(tipo === "Porcentaje" ? "Porcentaje de descuento" : "Monto de descuento").fill(valor);
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect(dialogo.getByRole("alert")).toHaveText(mensaje);
  }
  const porcentaje = "El porcentaje de descuento debe ser un número entero entre 1 y 99.";
  const monto = "El monto de descuento debe ser mayor a 0, con hasta 2 decimales.";

  await intentar("Porcentaje", "0", porcentaje);
  await intentar("Monto fijo", "0", monto);
  await intentar("Porcentaje", "100", porcentaje);
  await intentar("Monto fijo", "10.555", monto);
  await intentar("Porcentaje", "12.5", porcentaje);
  await dialogo.getByLabel("Desde").fill(diaEnLima(2));
  await dialogo.getByLabel("Hasta").fill(diaEnLima(1));
  await intentar("Porcentaje", "25", "El descuento no puede terminar antes de empezar. Revisa las fechas.");

  await expect(dialogo).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
});

test("'Editar' abre el diálogo con el descuento guardado; cambiar solo sus fechas o su valor lo guarda, y 'Sin descuento' vuelve al precio normal", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "Polo rojo",
    descripcion: "",
    precio_centimos: 4000,
    foto: "/demo/producto.svg",
    descuento_centimos: 1000,
    descuento_desde: diaEnLima(1),
  });
  if (error) throw error;
  await page.reload();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const abrir = () => page.getByRole("row").filter({ hasText: "Polo rojo" }).getByRole("button", { name: "Editar" }).click();
  // Guarda lo cambiado y mira el producto en el catálogo.
  async function guardarYVerCatalogo() {
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect(dialogo).toBeHidden();
    await page.goto(`/${tienda.slug}`);
    return page.getByRole("article").filter({ hasText: "Polo rojo" });
  }

  await abrir();
  await expect(dialogo.getByRole("radio", { name: "Monto fijo" })).toBeChecked();
  await expect(dialogo.getByLabel("Monto de descuento")).toHaveValue("10.00");
  await expect(dialogo.getByLabel("Desde")).toHaveValue(diaEnLima(1));
  await expect(dialogo.getByLabel("Hasta")).toHaveValue("");

  await dialogo.getByLabel("Desde").fill(diaEnLima());
  let polo = await guardarYVerCatalogo();
  await expect(polo.getByText("-S/ 10.00")).toBeVisible();

  await page.goto("/panel");
  await abrir();
  await dialogo.getByLabel("Monto de descuento").fill("15");
  polo = await guardarYVerCatalogo();
  await expect(polo.getByText("S/ 25.00")).toBeVisible();
  await expect(polo.getByText("-S/ 15.00")).toBeVisible();

  await page.goto("/panel");
  await abrir();
  await dialogo.getByRole("radio", { name: "Sin descuento" }).check();
  polo = await guardarYVerCatalogo();
  await expect(polo.getByText("S/ 40.00")).toHaveCSS("text-decoration-line", "none");
  await expect(polo.getByText("-S/")).toHaveCount(0);
});

test("el dueño pone un descuento a una categoría desde su fila y lo ve ahí, y sus productos lo muestran en el catálogo; un valor no válido muestra qué corregir y no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categoria, error } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: "Polos" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: producto, error: errorProducto } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo rojo", descripcion: "", precio_centimos: 4000, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (errorProducto) throw errorProducto;
  const { error: errorUnion } = await admin
    .from("productos_categorias")
    .insert({ producto_id: producto.id, categoria_id: categoria.id, tienda_id: tienda.id });
  if (errorUnion) throw errorUnion;
  await page.reload();

  const fila = page.getByRole("list", { name: "Categorías" }).getByRole("listitem").filter({ hasText: "Polos" });
  await fila.getByRole("button", { name: "Descuento de Polos" }).click();
  const dialogo = page.getByRole("dialog", { name: "Descuento de la categoría" });
  await dialogo.getByRole("radio", { name: "Porcentaje" }).check();
  await dialogo.getByLabel("Porcentaje de descuento").fill("150");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByRole("alert")).toHaveText("El porcentaje de descuento debe ser un número entero entre 1 y 99.");
  await expect(fila.getByText("-150%")).toHaveCount(0);

  await dialogo.getByLabel("Porcentaje de descuento").fill("20");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(fila.getByText("-20%")).toBeVisible();

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo rojo" });
  await expect(polo.getByText("S/ 40.00")).toHaveCSS("text-decoration-line", "line-through");
  await expect(polo.getByText("S/ 32.00")).toBeVisible();
  await expect(polo.getByText("-20%")).toBeVisible();
});

test("la tabla del panel muestra el descuento de cada producto con sus fechas, y avisa si hoy no está vigente; la fila de cada categoría también", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const producto = { tienda_id: tienda.id, descripcion: "", precio_centimos: 4000, foto: "/demo/producto.svg" };
  const { error } = await admin.from("productos").insert([
    { ...producto, nombre: "Polo", descuento_porcentaje: 25, descuento_desde: "2026-01-05", descuento_hasta: "2099-01-10" },
    { ...producto, nombre: "Gorra", descuento_centimos: 1000, descuento_desde: "2099-03-01" },
    { ...producto, nombre: "Taza", descuento_porcentaje: 10, descuento_hasta: "2026-01-31" },
    { ...producto, nombre: "Llavero", descuento_porcentaje: 5 },
    { ...producto, nombre: "Vaso" },
  ]);
  if (error) throw error;
  const { error: errorCategoria } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: "Ofertas", descuento_porcentaje: 15, descuento_hasta: "2026-01-31" });
  if (errorCategoria) throw errorCategoria;
  await page.reload();
  const fila = (nombre: string) => page.getByRole("row").filter({ hasText: nombre });
  const aviso = "No vigente hoy";

  await expect(fila("Polo").getByText("Descuento: -25%, del 5 ene. 2026 al 10 ene. 2099")).toBeVisible();
  await expect(fila("Polo").getByText(aviso)).toHaveCount(0);
  await expect(fila("Gorra").getByText("Descuento: -S/ 10.00, desde el 1 mar. 2099")).toBeVisible();
  await expect(fila("Gorra").getByText(aviso)).toBeVisible();
  await expect(fila("Taza").getByText("Descuento: -10%, hasta el 31 ene. 2026")).toBeVisible();
  await expect(fila("Taza").getByText(aviso)).toBeVisible();
  await expect(fila("Llavero").getByText("Descuento: -5%")).toBeVisible();
  await expect(fila("Llavero").getByText(aviso)).toHaveCount(0);
  // Solo la línea: el diálogo de editar, cerrado, también dice "Descuento (opcional)".
  await expect(fila("Vaso").getByText(/^Descuento:/)).toHaveCount(0);

  const ofertas = page.getByRole("list", { name: "Categorías" }).getByRole("listitem").filter({ hasText: "Ofertas" });
  await expect(ofertas.getByText("Descuento: -15%, hasta el 31 ene. 2026")).toBeVisible();
  await expect(ofertas.getByText(aviso)).toBeVisible();
});

test("'Ordenar por: Mayor descuento' pone primero los productos cuyo precio baja más hoy, con su descuento o el de una categoría, y al final los que no tienen", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: remate, error: errorCategoria } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: "Remate", descuento_porcentaje: 30 })
    .select("id")
    .single();
  if (errorCategoria) throw errorCategoria;
  // Todos cuestan S/ 40.00.
  const producto = { tienda_id: tienda.id, descripcion: "", precio_centimos: 4000, foto: "/demo/producto.svg" };
  const { data: productos, error } = await admin
    .from("productos")
    .insert([
      { ...producto, nombre: "Gorra", descuento_porcentaje: 10 },
      { ...producto, nombre: "Casaca" },
      // S/ 10.00 de S/ 40.00: baja 25 %.
      { ...producto, nombre: "Llavero", descuento_centimos: 1000 },
      { ...producto, nombre: "Vaso" },
      // Terminó: hoy no tiene descuento.
      { ...producto, nombre: "Taza", descuento_porcentaje: 50, descuento_hasta: "2026-01-31" },
      // Igual o mayor que el precio: no se aplica.
      { ...producto, nombre: "Polo", descuento_centimos: 5000 },
    ])
    .select("id, nombre");
  if (error) throw error;
  const { error: errorUnion } = await admin.from("productos_categorias").insert({
    producto_id: productos.find(({ nombre }) => nombre === "Casaca")!.id,
    categoria_id: remate.id,
    tienda_id: tienda.id,
  });
  if (errorUnion) throw errorUnion;
  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  await page.getByRole("combobox", { name: "Ordenar por" }).selectOption("Mayor descuento");
  await expect(filas.nth(0)).toContainText("Casaca");
  await expect(filas.nth(1)).toContainText("Llavero");
  await expect(filas.nth(2)).toContainText("Gorra");
  // Los que hoy no tienen descuento van al final, en cualquier orden.
  const ultimas = (await filas.allTextContents()).slice(3);
  expect(ultimas.map((texto) => ["Polo", "Taza", "Vaso"].find((nombre) => texto.includes(nombre))).sort()).toEqual([
    "Polo",
    "Taza",
    "Vaso",
  ]);
});

test("si el producto se guardó pero la respuesta no llegó, al intentar de nuevo queda el descuento escrito", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("40.00");
  await dialogo.getByRole("radio", { name: "Porcentaje" }).check();
  await dialogo.getByLabel("Porcentaje de descuento").fill("25");
  await perderRespuesta(page);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  // Se guardó con 25 %. El dueño lo cambia antes de intentar de nuevo.
  await dialogo.getByRole("radio", { name: "Monto fijo" }).check();
  await dialogo.getByLabel("Monto de descuento").fill("5");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo rojo" });
  await expect(polo.getByText("S/ 35.00")).toBeVisible();
  await expect(polo.getByText("-S/ 5.00")).toBeVisible();
});

test("con descuentos largos y fechas, ni el catálogo, ni los diálogos, ni la tabla, ni la sección de categorías se desbordan en 320 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const tienda = await entrarComoDuenoConTienda(page);
  const largo = "CategoríaLarguísimaSinEspaciosEdiciónLimitada2026";
  const fechas = { descuento_desde: "2026-01-05", descuento_hasta: "2099-01-10" };
  const { data: categoria, error } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: largo, descuento_centimos: 123456789, ...fechas })
    .select("id")
    .single();
  if (error) throw error;
  // El precio más alto que se puede guardar, con un monto largo.
  const { data: producto, error: errorProducto } = await admin
    .from("productos")
    .insert({
      tienda_id: tienda.id,
      nombre: "Polo",
      descripcion: "",
      precio_centimos: 2147483647,
      foto: "/demo/producto.svg",
      descuento_centimos: 123456789,
      ...fechas,
    })
    .select("id")
    .single();
  if (errorProducto) throw errorProducto;
  const { error: errorUnion } = await admin
    .from("productos_categorias")
    .insert({ producto_id: producto.id, categoria_id: categoria.id, tienda_id: tienda.id });
  if (errorUnion) throw errorUnion;
  const anchoDePagina = () => page.evaluate(() => document.documentElement.scrollWidth);
  const sobra = (elemento: Locator) => elemento.evaluate((e) => e.scrollWidth - e.clientWidth);
  await page.reload();

  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText(/^Descuento:/)).toBeVisible();
  const enLista = page.getByRole("list", { name: "Categorías" }).getByRole("listitem").filter({ hasText: largo });
  await expect(enLista.getByText(/^Descuento:/)).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
  // Con tres botones al lado, el nombre quedaba en una columna de una letra.
  expect((await enLista.getByText(largo).first().boundingBox())!.width).toBeGreaterThan(200);

  await page.getByRole("row").filter({ hasText: "Polo" }).getByRole("button", { name: "Editar" }).click();
  const editar = page.getByRole("dialog", { name: "Editar producto" });
  await expect(editar.getByLabel("Hasta")).toBeVisible();
  expect(await sobra(editar)).toBeLessThanOrEqual(0);
  expect(await anchoDePagina()).toBe(320);
  await editar.getByRole("button", { name: "Cancelar" }).click();

  await enLista.getByRole("button", { name: `Descuento de ${largo}` }).click();
  const descuento = page.getByRole("dialog", { name: "Descuento de la categoría" });
  await expect(descuento.getByLabel("Hasta")).toBeVisible();
  expect(await sobra(descuento)).toBeLessThanOrEqual(0);
  expect(await anchoDePagina()).toBe(320);
  await descuento.getByRole("button", { name: "Cancelar" }).click();

  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("article").getByText("-S/ 1234567.89")).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
});

test("con su sesión, un dueño no puede poner, cambiar ni quitar el descuento de un producto o de una categoría de otra tienda, tampoco con agregar_producto ni con editar_producto; y un descuento es porcentaje o monto, no los dos", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const producto = { descripcion: "", precio_centimos: 4000, foto: "/demo/producto.svg" };
  const { data: productos, error } = await admin
    .from("productos")
    .insert([
      { ...producto, tienda_id: otraTienda, nombre: "Ajeno", descuento_porcentaje: 25 },
      { ...producto, tienda_id: suTienda, nombre: "Suyo" },
    ])
    .select("id, tienda_id");
  if (error) throw error;
  const { data: categorias, error: errorCategorias } = await admin
    .from("categorias")
    .insert([
      { tienda_id: otraTienda, nombre: "Ajena", descuento_porcentaje: 10 },
      { tienda_id: suTienda, nombre: "Suya" },
    ])
    .select("id, tienda_id");
  if (errorCategorias) throw errorCategorias;
  const [ajeno, suyo] = [otraTienda, suTienda].map((tienda) => productos.find((p) => p.tienda_id === tienda)!.id);
  const [ajena, suya] = [otraTienda, suTienda].map((tienda) => categorias.find((c) => c.tienda_id === tienda)!.id);
  const descuentoDe = async (tabla: "productos" | "categorias", id: number) =>
    (await admin.from(tabla).select("descuento_porcentaje, descuento_centimos").eq("id", id).single()).data;
  const cambiar = (tabla: "productos" | "categorias", id: number, cambios: object) =>
    comoDueno.from(tabla).update(cambios).eq("id", id).select("id");

  // Para este dueño, el producto y la categoría de otra tienda no existen: no cambian.
  for (const [tabla, id] of [["productos", ajeno], ["categorias", ajena]] as const) {
    expect((await cambiar(tabla, id, { descuento_porcentaje: 90 })).data).toEqual([]);
    expect((await cambiar(tabla, id, { descuento_porcentaje: null })).data).toEqual([]);
  }
  const { data: editado } = await comoDueno.rpc("editar_producto", {
    en_producto: ajeno,
    datos: { descuento_porcentaje: 90 },
    variantes: null,
    quitadas: null,
    categorias: null,
  });
  expect(editado).toBe(false);
  expect(await descuentoDe("productos", ajeno)).toEqual({ descuento_porcentaje: 25, descuento_centimos: null });
  expect(await descuentoDe("categorias", ajena)).toEqual({ descuento_porcentaje: 10, descuento_centimos: null });

  const agregarEn = (tienda: number) =>
    comoDueno.rpc("agregar_producto", { en_tienda: tienda, nombre: "Nuevo", ...producto, variantes: [], descuento_porcentaje: 90 });
  expect((await agregarEn(otraTienda)).error).not.toBeNull();
  expect(await cuantosProductos(otraTienda)).toBe(1);
  // En su tienda sí: lo que se rechaza es la tienda, no el descuento.
  expect((await agregarEn(suTienda)).error).toBeNull();

  // Lo suyo sí lo cambia, pero no con porcentaje y monto a la vez.
  for (const [tabla, id] of [["productos", suyo], ["categorias", suya]] as const) {
    expect((await cambiar(tabla, id, { descuento_porcentaje: 10, descuento_centimos: 500 })).error?.message).toContain(
      `${tabla}_un_solo_descuento`,
    );
    expect((await cambiar(tabla, id, { descuento_porcentaje: 10 })).data).toEqual([{ id }]);
  }
});

test("'Ordenar por: Mayor descuento' funciona con precios altos y un porcentaje", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const producto = { tienda_id: tienda.id, descripcion: "", foto: "/demo/producto.svg" };
  const { error } = await admin.from("productos").insert([
    // El precio más alto que se puede guardar: S/ 21474836.47.
    { ...producto, nombre: "Auto", precio_centimos: 2147483647, descuento_porcentaje: 10 },
    { ...producto, nombre: "Polo", precio_centimos: 4000, descuento_porcentaje: 5 },
  ]);
  if (error) throw error;
  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  await page.getByRole("combobox", { name: "Ordenar por" }).selectOption("Mayor descuento");
  await expect(filas.nth(0)).toContainText("Auto");
  await expect(filas.nth(1)).toContainText("Polo");
});

test("'Ordenar por: Mayor descuento' calcula la rebaja sobre el precio de cada opción, como el catálogo", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categoria, error: errorCategoria } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: "Fijo", descuento_centimos: 1000 })
    .select("id")
    .single();
  if (errorCategoria) throw errorCategoria;
  const producto = { tienda_id: tienda.id, descripcion: "", foto: "/demo/producto.svg" };
  const { data: productos, error } = await admin
    .from("productos")
    .insert([
      { ...producto, nombre: "Llavero", precio_centimos: 500 },
      { ...producto, nombre: "Gorra", precio_centimos: 4000, descuento_porcentaje: 10 },
    ])
    .select("id, nombre");
  if (error) throw error;
  const llavero = productos.find(({ nombre }) => nombre === "Llavero")!.id;
  // S/ 10.00 no baja el Chico, de S/ 5.00, pero sí el Grande, de S/ 40.00: un 25 %, más que el 10 % de la Gorra.
  const { error: errorVariantes } = await admin.from("variantes").insert([
    { producto_id: llavero, nombre: "Chico", orden: 0 },
    { producto_id: llavero, nombre: "Grande", precio_centimos: 4000, orden: 1 },
  ]);
  if (errorVariantes) throw errorVariantes;
  const { error: errorUnion } = await admin
    .from("productos_categorias")
    .insert({ producto_id: llavero, categoria_id: categoria.id, tienda_id: tienda.id });
  if (errorUnion) throw errorUnion;
  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  await page.getByRole("combobox", { name: "Ordenar por" }).selectOption("Mayor descuento");
  await expect(filas.nth(0)).toContainText("Llavero");
  await expect(filas.nth(1)).toContainText("Gorra");
});

test("un monto de descuento que no entra en la base muestra que es demasiado alto, en el producto y en la categoría, y no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categoria, error } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: "Polos" })
    .select("id")
    .single();
  if (error) throw error;
  await page.reload();
  // Uno más que el tope de integer en Postgres: 2 147 483 647 céntimos.
  const demasiado = "21474836.48";
  const mensaje = "El monto de descuento es demasiado alto.";

  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("40.00");
  await dialogo.getByRole("radio", { name: "Monto fijo" }).check();
  await dialogo.getByLabel("Monto de descuento").fill(demasiado);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByRole("alert")).toHaveText(mensaje);
  expect(await cuantosProductos(tienda.id)).toBe(0);
  // Se revisa antes de subir la foto, para no dejarla sin producto.
  expect((await admin.storage.from("fotos").list(String(tienda.id))).data).toEqual([]);
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Descuento de Polos" }).click();
  const descuento = page.getByRole("dialog", { name: "Descuento de la categoría" });
  await descuento.getByRole("radio", { name: "Monto fijo" }).check();
  await descuento.getByLabel("Monto de descuento").fill(demasiado);
  await descuento.getByRole("button", { name: "Guardar" }).click();
  await expect(descuento.getByRole("alert")).toHaveText(mensaje);
  const { data: guardada } = await admin.from("categorias").select("descuento_centimos").eq("id", categoria.id).single();
  expect(guardada).toEqual({ descuento_centimos: null });
});

test("una fecha a medio escribir no impide guardar si el dueño elige 'Sin descuento'", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("40.00");
  await dialogo.getByRole("radio", { name: "Porcentaje" }).check();
  const desde = dialogo.getByLabel("Desde (opcional)");
  await desde.focus();
  await page.keyboard.type("12");
  expect(await desde.evaluate((campo: HTMLInputElement) => campo.validity.badInput)).toBe(true);

  await dialogo.getByRole("radio", { name: "Sin descuento" }).check();
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("si el dueño elige 'Sin descuento' y cancela, al volver a editar puede cambiar las fechas del descuento guardado", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "Polo rojo",
    descripcion: "",
    precio_centimos: 4000,
    foto: "/demo/producto.svg",
    descuento_porcentaje: 25,
    descuento_desde: diaEnLima(1),
  });
  if (error) throw error;
  await page.reload();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const abrir = () => page.getByRole("row").filter({ hasText: "Polo rojo" }).getByRole("button", { name: "Editar" }).click();

  await abrir();
  await dialogo.getByRole("radio", { name: "Sin descuento" }).check();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await abrir();
  await expect(dialogo.getByRole("radio", { name: "Porcentaje" })).toBeChecked();
  await expect(dialogo.getByLabel("Desde (opcional)")).toBeEnabled();
  await expect(dialogo.getByLabel("Hasta (opcional)")).toBeEnabled();
});

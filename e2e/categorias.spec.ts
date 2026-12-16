import { test, expect, type Locator } from "@playwright/test";
import {
  admin,
  borrarCuentasCreadas,
  crearCuenta,
  cuantosProductos,
  dosDuenos,
  entrarComoDuenoConTienda,
  FOTO_PNG,
  linkNuevo,
  perderRespuesta,
  whatsappNuevo,
} from "./ayudantes";

test.afterEach(borrarCuentasCreadas);

test("en el panel, el dueño agrega una categoría y la ve en su lista de categorías, en orden alfabético", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  const lista = page.getByRole("list", { name: "Categorías" });
  for (const nombre of ["Polos", "Zapatillas", "Árboles", "Accesorios"]) {
    await page.getByLabel("Nueva categoría").fill(nombre);
    await page.getByRole("button", { name: "Agregar categoría" }).click();
    await expect(lista.getByText(nombre, { exact: true })).toBeVisible();
  }

  const enOrden = [/^Accesorios/, /^Árboles/, /^Polos/, /^Zapatillas/];
  await expect(lista.getByRole("listitem")).toHaveText(enOrden);
  await page.reload();
  await expect(lista.getByRole("listitem")).toHaveText(enOrden);
});

test("un nombre de categoría vacío, o repetido en la tienda sin importar mayúsculas ni espacios, muestra qué corregir y no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const lista = page.getByRole("list", { name: "Categorías" });
  const campo = page.getByLabel("Nueva categoría");
  const agregar = async (nombre: string) => {
    await campo.fill(nombre);
    await page.getByRole("button", { name: "Agregar categoría" }).click();
  };
  await agregar("Polos");
  await expect(lista.getByText("Polos", { exact: true })).toBeVisible();

  await agregar("  ");
  await expect(page.getByText("Escribe el nombre de la categoría.")).toBeVisible();
  await agregar(" polos ");
  await expect(page.getByText("Ya tienes una categoría con ese nombre.")).toBeVisible();
  // Lo escrito sigue ahí, para corregirlo.
  await expect(campo).toHaveValue(" polos ");
  await expect(lista.getByRole("listitem")).toHaveCount(1);
  const { count } = await admin
    .from("categorias")
    .select("*", { count: "exact", head: true })
    .eq("tienda_id", tienda.id);
  expect(count).toBe(1);

  // En otra tienda, el mismo nombre sí vale.
  const otroDueno = await crearCuenta();
  const { data: otraTienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: otroDueno.id })
    .select("id")
    .single();
  if (error) throw error;
  expect((await admin.from("categorias").insert({ tienda_id: otraTienda.id, nombre: "Polos" })).error).toBeNull();
});

test("dos toques en 'Agregar categoría' agregan una sola, sin avisar que está repetida", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  // La respuesta tarda hasta que la prueba lo diga: el segundo toque llega mientras se agrega.
  let responder = () => {};
  const espera = new Promise<void>((resolver) => (responder = resolver));
  await page.route("**/panel", async (ruta) => {
    if (ruta.request().method() === "POST") await espera;
    await ruta.continue();
  });
  await page.getByLabel("Nueva categoría").fill("Polos");
  const boton = page.getByRole("button", { name: "Agregar categoría" });

  await boton.dblclick();
  await expect(boton).toBeDisabled();
  responder();

  await expect(page.getByRole("list", { name: "Categorías" }).getByText("Polos", { exact: true })).toBeVisible();
  await expect(boton).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Ya tienes una categoría con ese nombre.")).toBeHidden();
  const { count } = await admin
    .from("categorias")
    .select("*", { count: "exact", head: true })
    .eq("tienda_id", tienda.id);
  expect(count).toBe(1);
});

test("el dueño renombra una categoría y la ve con su nombre nuevo, con las mismas reglas del nombre", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categorias, error } = await admin
    .from("categorias")
    .insert(["Polos", "Gorras"].map((nombre) => ({ tienda_id: tienda.id, nombre })))
    .select("id, nombre");
  if (error) throw error;
  await page.reload();

  const lista = page.getByRole("list", { name: "Categorías" });
  await lista.getByRole("button", { name: "Renombrar Polos" }).click();
  const dialogo = page.getByRole("dialog", { name: "Renombrar categoría" });
  const campo = dialogo.getByLabel("Nombre");
  const guardar = () => dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(campo).toHaveValue("Polos");

  await campo.fill(" gorras ");
  await guardar();
  await expect(dialogo.getByText("Ya tienes una categoría con ese nombre.")).toBeVisible();
  await expect(campo).toHaveValue(" gorras ");
  await campo.fill("  ");
  await guardar();
  await expect(dialogo.getByText("Escribe el nombre de la categoría.")).toBeVisible();

  await campo.fill("Camisetas");
  await guardar();
  await expect(dialogo).toBeHidden();
  await expect(lista.getByRole("listitem")).toHaveText([/^Camisetas/, /^Gorras/]);
  // Es la misma categoría, con otro nombre.
  const { data: renombrada } = await admin.from("categorias").select("nombre").eq("id", categorias[0].id).single();
  expect(renombrada).toEqual({ nombre: "Camisetas" });
});

test("al agregar un producto, el dueño marca una o varias categorías, y la tabla del panel las muestra", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin
    .from("categorias")
    .insert(["Polos", "Ofertas", "Gorras"].map((nombre) => ({ tienda_id: tienda.id, nombre })));
  if (error) throw error;
  await page.reload();

  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("35");
  const categorias = dialogo.getByRole("group", { name: "Categorías (opcional)" });
  await expect(categorias.getByRole("checkbox")).toHaveCount(3);
  await categorias.getByRole("checkbox", { name: "Polos" }).check();
  await categorias.getByRole("checkbox", { name: "Ofertas" }).check();
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" }).getByText("Categorías: Ofertas, Polos")).toBeVisible();
});

test("al editar un producto, el dueño marca y desmarca categorías, y la tabla lo muestra", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categorias, error } = await admin
    .from("categorias")
    .insert(["Polos", "Ofertas", "Gorras"].map((nombre) => ({ tienda_id: tienda.id, nombre })))
    .select("id, nombre");
  if (error) throw error;
  const { data: producto, error: errorProducto } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (errorProducto) throw errorProducto;
  const { error: errorUnion } = await admin.from("productos_categorias").insert(
    categorias
      .filter(({ nombre }) => nombre !== "Gorras")
      .map(({ id }) => ({ producto_id: producto.id, categoria_id: id, tienda_id: tienda.id })),
  );
  if (errorUnion) throw errorUnion;
  await page.reload();

  const fila = page.getByRole("row").filter({ hasText: "Polo" });
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const casilla = (nombre: string) =>
    dialogo.getByRole("group", { name: "Categorías (opcional)" }).getByRole("checkbox", { name: nombre });
  const guardar = async () => {
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect(dialogo).toBeHidden();
  };
  await expect(fila.getByText("Categorías: Ofertas, Polos")).toBeVisible();

  await fila.getByRole("button", { name: "Editar" }).click();
  await expect(casilla("Polos")).toBeChecked();
  await expect(casilla("Ofertas")).toBeChecked();
  await expect(casilla("Gorras")).not.toBeChecked();
  await casilla("Ofertas").uncheck();
  await casilla("Gorras").check();
  await guardar();
  await expect(fila.getByText("Categorías: Gorras, Polos")).toBeVisible();

  // Cambiar otro dato no toca las categorías.
  await fila.getByRole("button", { name: "Editar" }).click();
  await dialogo.getByLabel("Precio").fill("40");
  await guardar();
  await expect(fila.getByText("S/ 40.00")).toBeVisible();
  await expect(fila.getByText("Categorías: Gorras, Polos")).toBeVisible();

  // Desmarcar todas lo deja sin categorías.
  await fila.getByRole("button", { name: "Editar" }).click();
  await casilla("Gorras").uncheck();
  await casilla("Polos").uncheck();
  await guardar();
  await expect(fila.getByText(/^Categorías:/)).toHaveCount(0);
});

test("el dueño quita una categoría, después de confirmar, y sus productos siguen en la tienda, sin esa categoría", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categorias, error } = await admin
    .from("categorias")
    .insert(["Polos", "Ofertas"].map((nombre) => ({ tienda_id: tienda.id, nombre })))
    .select("id");
  if (error) throw error;
  const { data: producto, error: errorProducto } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (errorProducto) throw errorProducto;
  const { error: errorUnion } = await admin
    .from("productos_categorias")
    .insert(categorias.map(({ id }) => ({ producto_id: producto.id, categoria_id: id, tienda_id: tienda.id })));
  if (errorUnion) throw errorUnion;
  await page.reload();

  const lista = page.getByRole("list", { name: "Categorías" });
  const dialogo = page.getByRole("dialog", { name: "¿Quitar Ofertas?" });
  await lista.getByRole("button", { name: "Quitar Ofertas" }).click();
  await expect(dialogo.getByText("Sus productos siguen en tu tienda, sin esta categoría.")).toBeVisible();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(lista.getByRole("listitem")).toHaveCount(2);

  await lista.getByRole("button", { name: "Quitar Ofertas" }).click();
  await dialogo.getByRole("button", { name: "Quitar" }).click();
  await expect(lista.getByRole("listitem")).toHaveText([/^Polos/]);
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Categorías: Polos")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("al guardar un producto, si una categoría marcada se quitó en otra pestaña, pide recargar la página", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: categorias, error } = await admin
    .from("categorias")
    .insert(["Polos", "Gorras"].map((nombre) => ({ tienda_id: tienda.id, nombre })))
    .select("id, nombre");
  if (error) throw error;
  const { data: producto, error: errorProducto } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (errorProducto) throw errorProducto;
  await page.reload();

  await page.getByRole("row").filter({ hasText: "Polo" }).getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  // En otra pestaña, el dueño quita Gorras.
  await admin.from("categorias").delete().eq("id", categorias.find(({ nombre }) => nombre === "Gorras")!.id);
  await dialogo.getByRole("group", { name: "Categorías (opcional)" }).getByRole("checkbox", { name: "Gorras" }).check();
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo.getByText("Una categoría ya no existe. Recarga la página para ver tu lista.")).toBeVisible();
  const { count } = await admin
    .from("productos_categorias")
    .select("*", { count: "exact", head: true })
    .eq("producto_id", producto.id);
  expect(count).toBe(0);
});

test("si el producto se guardó pero la respuesta no llegó, al intentar de nuevo quedan exactamente las categorías marcadas", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin
    .from("categorias")
    .insert(["Polos", "Ofertas", "Gorras"].map((nombre) => ({ tienda_id: tienda.id, nombre })));
  if (error) throw error;
  await page.reload();

  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  const casilla = (nombre: string) =>
    dialogo.getByRole("group", { name: "Categorías (opcional)" }).getByRole("checkbox", { name: nombre });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("35");
  await casilla("Polos").check();
  await casilla("Ofertas").check();
  await perderRespuesta(page);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  // Antes de intentar de nuevo, cambia las categorías.
  await casilla("Ofertas").uncheck();
  await casilla("Gorras").check();
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" }).getByText("Categorías: Gorras, Polos")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);
  const { data: producto } = await admin.from("productos").select("id").eq("tienda_id", tienda.id).single();
  const { data: suyas } = await admin
    .from("productos_categorias")
    .select("categorias(nombre)")
    .eq("producto_id", producto!.id);
  expect(suyas?.map(({ categorias }) => (categorias as unknown as { nombre: string }).nombre).sort()).toEqual([
    "Gorras",
    "Polos",
  ]);
});

test("con muchas categorías y nombres largos, ni el catálogo ni el panel se desbordan en 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const tienda = await entrarComoDuenoConTienda(page);
  const largo = "CategoríaLarguísimaSinEspaciosEdiciónLimitada2026";
  const { data: categorias, error } = await admin
    .from("categorias")
    .insert(
      [largo, "Polos", "Gorras", "Ofertas", "Accesorios", "Temporada", "Novedades", "Liquidación"].map((nombre) => ({
        tienda_id: tienda.id,
        nombre,
      })),
    )
    .select("id");
  if (error) throw error;
  const { data: producto, error: errorProducto } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (errorProducto) throw errorProducto;
  const { error: errorUnion } = await admin
    .from("productos_categorias")
    .insert(categorias.map(({ id }) => ({ producto_id: producto.id, categoria_id: id, tienda_id: tienda.id })));
  if (errorUnion) throw errorUnion;
  const anchoDePagina = () => page.evaluate(() => document.documentElement.scrollWidth);
  const sobra = (elemento: Locator) => elemento.evaluate((e) => e.scrollWidth - e.clientWidth);
  await page.reload();

  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText(/^Categorías:/)).toBeVisible();
  expect(await anchoDePagina()).toBe(320);

  await page.getByRole("row").filter({ hasText: "Polo" }).getByRole("button", { name: "Editar" }).click();
  const editar = page.getByRole("dialog", { name: "Editar producto" });
  await expect(editar.getByRole("checkbox", { name: largo })).toBeChecked();
  expect(await sobra(editar)).toBeLessThanOrEqual(0);
  expect(await anchoDePagina()).toBe(320);
  await editar.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("list", { name: "Categorías" }).getByRole("button", { name: `Quitar ${largo}` }).click();
  const quitar = page.getByRole("dialog", { name: `¿Quitar ${largo}?` });
  await expect(quitar).toBeVisible();
  expect(await sobra(quitar)).toBeLessThanOrEqual(0);
  await quitar.getByRole("button", { name: "Cancelar" }).click();

  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("group", { name: "Categorías" }).getByRole("radio", { name: largo })).toBeAttached();
  expect(await anchoDePagina()).toBe(320);
});

test("con su sesión, un dueño no puede ver, agregar, renombrar ni quitar categorías de otra tienda, ni usarlas en sus productos", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const { data: productos, error } = await admin
    .from("productos")
    .insert(
      [suTienda, otraTienda].map((tienda_id) => ({
        tienda_id,
        nombre: "Polo",
        descripcion: "",
        precio_centimos: 3500,
        foto: "/demo/producto.svg",
      })),
    )
    .select("id, tienda_id");
  if (error) throw error;
  const { data: categorias, error: errorCategorias } = await admin
    .from("categorias")
    .insert([suTienda, otraTienda].map((tienda_id) => ({ tienda_id, nombre: "Polos" })))
    .select("id, tienda_id, nombre");
  if (errorCategorias) throw errorCategorias;
  const deLa = <T extends { tienda_id: number }>(filas: T[], tienda: number) => filas.find((f) => f.tienda_id === tienda)!;
  const [suyo, ajeno] = [deLa(productos, suTienda).id, deLa(productos, otraTienda).id];
  const [suya, ajena] = [deLa(categorias, suTienda), deLa(categorias, otraTienda)];
  const uniones = [
    { producto_id: suyo, categoria_id: suya.id, tienda_id: suTienda },
    { producto_id: ajeno, categoria_id: ajena.id, tienda_id: otraTienda },
  ];
  const { error: errorUniones } = await admin.from("productos_categorias").insert(uniones);
  if (errorUniones) throw errorUniones;

  // No ve las categorías de la otra tienda ni sus productos en ellas.
  expect((await comoDueno.from("categorias").select("id").eq("tienda_id", otraTienda)).data).toEqual([]);
  expect((await comoDueno.from("productos_categorias").select("producto_id").eq("tienda_id", otraTienda)).data).toEqual([]);
  // No agrega categorías a la otra tienda ni le pasa una suya.
  expect((await comoDueno.from("categorias").insert({ tienda_id: otraTienda, nombre: "Gorras" })).error).not.toBeNull();
  expect((await comoDueno.from("categorias").update({ tienda_id: otraTienda }).eq("id", suya.id)).error).not.toBeNull();
  // Para este dueño, la categoría de la otra tienda no existe: no cambia ni se borra.
  expect((await comoDueno.from("categorias").update({ nombre: "Cambiado" }).eq("id", ajena.id).select("id")).data).toEqual([]);
  expect((await comoDueno.from("categorias").delete().eq("id", ajena.id).select("id")).data).toEqual([]);
  // No pone su producto en una categoría ajena, ni un producto ajeno en una suya, ni saca el ajeno de la suya.
  for (const union of [
    { producto_id: suyo, categoria_id: ajena.id, tienda_id: suTienda },
    { producto_id: suyo, categoria_id: ajena.id, tienda_id: otraTienda },
    { producto_id: ajeno, categoria_id: suya.id, tienda_id: suTienda },
  ]) {
    expect((await comoDueno.from("productos_categorias").insert(union)).error).not.toBeNull();
  }
  expect((await comoDueno.from("productos_categorias").delete().eq("producto_id", ajeno).select("producto_id")).data).toEqual([]);
  // Tampoco con las funciones: guardar_categorias con una categoría ajena, o en el producto
  // ajeno (la lista vacía sacaría todas las suyas), ni agregar_producto con una categoría ajena.
  expect((await comoDueno.rpc("guardar_categorias", { en_producto: suyo, categorias: [ajena.id] })).error).not.toBeNull();
  for (const lista of [[suya.id], []]) {
    await comoDueno.rpc("guardar_categorias", { en_producto: ajeno, categorias: lista });
  }
  const { error: alAgregar } = await comoDueno.rpc("agregar_producto", {
    en_tienda: suTienda,
    nombre: "Gorra",
    descripcion: "",
    precio_centimos: 3500,
    foto: "/demo/producto.svg",
    variantes: [],
    categorias: [ajena.id],
  });
  expect(alAgregar).not.toBeNull();

  expect(await cuantosProductos(suTienda)).toBe(1);
  const { data: quedan } = await admin
    .from("productos_categorias")
    .select("producto_id, categoria_id, tienda_id")
    .in("producto_id", [suyo, ajeno])
    .order("producto_id");
  expect(quedan).toEqual(uniones);
  expect((await admin.from("categorias").select("id, tienda_id, nombre").eq("id", ajena.id).single()).data).toEqual(ajena);
});

test("sin conexión, o si la sesión terminó, agregar una categoría avisa qué pasó y deja lo escrito", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const campo = page.getByLabel("Nueva categoría");
  const agregar = page.getByRole("button", { name: "Agregar categoría" });
  await page.route("**/panel", (ruta) => ruta.abort());
  await campo.fill("Polos");
  await agregar.click();
  await expect(page.getByText("No pudimos agregar la categoría. Revisa tu conexión e intenta de nuevo.")).toBeVisible();
  await expect(campo).toHaveValue("Polos");

  await page.unroute("**/panel");
  await page.context().clearCookies();
  await agregar.click();
  await expect(page.getByText("Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí.")).toBeVisible();
  await expect(campo).toHaveValue("Polos");
  const { count } = await admin
    .from("categorias")
    .select("*", { count: "exact", head: true })
    .eq("tienda_id", tienda.id);
  expect(count).toBe(0);
});

test("sin conexión, o si la sesión terminó, renombrar una categoría avisa qué pasó y deja lo escrito", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("categorias").insert({ tienda_id: tienda.id, nombre: "Polos" });
  if (error) throw error;
  await page.reload();
  await page.getByRole("button", { name: "Renombrar Polos" }).click();
  const dialogo = page.getByRole("dialog", { name: "Renombrar categoría" });
  const campo = dialogo.getByLabel("Nombre");
  const guardar = dialogo.getByRole("button", { name: "Guardar" });
  await page.route("**/panel", (ruta) => ruta.abort());
  await campo.fill("Remeras");
  await guardar.click();
  await expect(dialogo.getByText("No pudimos renombrar la categoría. Revisa tu conexión e intenta de nuevo.")).toBeVisible();
  await expect(campo).toHaveValue("Remeras");

  await page.unroute("**/panel");
  await page.context().clearCookies();
  await guardar.click();
  await expect(dialogo.getByText("Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí.")).toBeVisible();
  await expect(campo).toHaveValue("Remeras");
  const { data } = await admin.from("categorias").select("nombre").eq("tienda_id", tienda.id);
  expect(data).toEqual([{ nombre: "Polos" }]);
});

test("al editar, si las categorías no se pueden guardar, tampoco cambian el producto ni sus variantes", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: errorVariante } = await admin.from("variantes").insert({ producto_id: producto.id, nombre: "Rojo", orden: 0 });
  if (errorVariante) throw errorVariante;
  const { data: gorras, error: errorCategoria } = await admin
    .from("categorias")
    .insert({ tienda_id: tienda.id, nombre: "Gorras" })
    .select("id")
    .single();
  if (errorCategoria) throw errorCategoria;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  // En otra pestaña, el dueño quita Gorras.
  await admin.from("categorias").delete().eq("id", gorras.id);
  // El del producto, no el de una variante ("Precio de Rojo").
  await dialogo.getByLabel(/^Precio(?! de )/).fill("40");
  await dialogo.getByLabel("Precio de Rojo", { exact: true }).fill("20");
  await dialogo.getByRole("checkbox", { name: "Gorras" }).check();
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo.getByText("Una categoría ya no existe. Recarga la página para ver tu lista.")).toBeVisible();
  const { data: guardado } = await admin
    .from("productos")
    .select("precio_centimos, variantes(nombre, precio_centimos)")
    .eq("id", producto.id)
    .single();
  expect(guardado).toEqual({ precio_centimos: 3500, variantes: [{ nombre: "Rojo", precio_centimos: null }] });
});

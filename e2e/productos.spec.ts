import { test, expect, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  admin,
  borrarCuentasCreadas,
  CLAVE,
  crearCuenta,
  cuantosProductos,
  dosDuenos,
  entrarComoDuenoConTienda,
  FOTO_PNG,
  linkNuevo,
  perderRespuesta,
  whatsappNuevo,
} from "./ayudantes";

// Otra foto, de 2 × 2 píxeles: por el tamaño se sabe cuál de las dos se ve.
const FOTO_NUEVA = {
  ...FOTO_PNG,
  name: "polo-nuevo.png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGMQcPgPRAwQCgAg9gU9bV5wuAAAAABJRU5ErkJggg==",
    "base64",
  ),
};

// Abre el diálogo, lo llena y guarda. Cada prueba cambia solo el dato que le interesa.
async function enviarProducto(
  page: Page,
  { foto = FOTO_PNG, nombre = "Polo rojo", precio = "35.50" } = {},
) {
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(foto);
  await dialogo.getByLabel("Nombre").fill(nombre);
  await dialogo.getByLabel("Precio").fill(precio);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  return dialogo;
}

async function cuantasFotos(tiendaId: number) {
  const { data, error } = await admin.storage.from("fotos").list(String(tiendaId));
  if (error) throw error;
  return data.length;
}

test.afterEach(borrarCuentasCreadas);

test("un producto de mi tienda aparece como fila en la tabla de mi panel con su foto, nombre, precio en soles y fecha de subida", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "Polo rojo",
    descripcion: "Polo de algodón, talla M",
    precio_centimos: 3550,
    foto: "/demo/producto.svg",
    // En Lima todavía es el 9 de diciembre, a las 10 de la noche.
    creado_en: "2026-12-10T03:00:00Z",
  });
  if (error) throw error;

  await page.reload();

  const fila = page.getByRole("row").filter({ hasText: "Polo rojo" });
  await expect(fila.getByRole("img", { name: "Polo rojo" })).toBeVisible();
  await expect(fila.getByText("S/ 35.50")).toBeVisible();
  await expect(fila.getByText("9 dic. 2026")).toBeVisible();
});

test("agregar un producto desde el diálogo, con foto, nombre, descripción y precio '35,50', cierra el diálogo y lo muestra en la tabla y en el catálogo con 'S/ 35.50'", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Descripción").fill("Polo de algodón, talla M");
  await dialogo.getByLabel("Precio").fill("35,50");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  const fila = page.getByRole("row").filter({ hasText: "Polo rojo" });
  await expect(fila.getByRole("img", { name: "Polo rojo" })).toBeVisible();
  await expect(fila.getByText("S/ 35.50")).toBeVisible();

  await page.goto(`/${tienda.slug}`);
  const enCatalogo = page.getByRole("article").filter({ hasText: "Polo rojo" });
  await expect(enCatalogo.getByText("Polo de algodón, talla M")).toBeVisible();
  await expect(enCatalogo.getByText("S/ 35.50")).toBeVisible();
  // La foto carga desde el almacenamiento, sin sesión.
  const foto = enCatalogo.getByRole("img", { name: "Polo rojo" });
  await expect.poll(() => foto.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
});

test("la tabla muestra 10 productos por página, y 'Siguiente' lleva a la página 2 con el resto", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    Array.from({ length: 12 }, (_, i) => ({
      tienda_id: tienda.id,
      nombre: `Producto ${i + 1}`,
      descripcion: "",
      precio_centimos: 1000,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;

  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  await expect(filas).toHaveCount(10);
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  const pagina1 = await filas.allInnerTexts();

  await page.getByRole("link", { name: "Siguiente" }).click();

  await expect(page.getByText("Página 2 de 2")).toBeVisible();
  await expect(filas).toHaveCount(2);
  const pagina2 = await filas.allInnerTexts();
  // Entre las dos páginas están los 12, sin repetirse.
  const nombres = [...pagina1, ...pagina2].map((texto) => texto.match(/Producto \d+/)![0]);
  expect(new Set(nombres).size).toBe(12);
});

test("una página que no existe lleva a la página 1", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "Polo rojo",
    descripcion: "",
    precio_centimos: 3550,
    foto: "/demo/producto.svg",
  });
  if (error) throw error;

  await page.goto("/panel?pagina=99");

  await expect(page).toHaveURL("/panel");
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();
});

test("con 10 productos, la página 2 lleva a la página 1", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    Array.from({ length: 10 }, (_, i) => ({
      tienda_id: tienda.id,
      nombre: `Producto ${i + 1}`,
      descripcion: "",
      precio_centimos: 1000,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;

  await page.goto("/panel?pagina=2");

  await expect(page).toHaveURL("/panel");
  await expect(page.getByRole("row").filter({ has: page.getByRole("img") })).toHaveCount(10);
});

test("los espacios alrededor del nombre no cuentan, ni al buscar ni al guardar", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const dialogo = await enviarProducto(page, { nombre: " Polo rojo ", precio: " 35.50 " });
  await expect(dialogo).toBeHidden();
  const { data: productos } = await admin.from("productos").select("nombre").eq("tienda_id", tienda.id);
  expect(productos).toEqual([{ nombre: "Polo rojo" }]);

  // El teclado del celular agrega un espacio al aceptar una sugerencia.
  await page.getByRole("searchbox", { name: "Buscar por nombre" }).fill("rojo ");
  await page.getByRole("button", { name: "Buscar" }).click();

  await expect(page).toHaveURL(/nombre=rojo/);
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();
});

test("buscar por nombre muestra solo los productos que lo contienen, sin importar mayúsculas, y la búsqueda se mantiene al recargar", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    ["Polo rojo", "polo azul", "Gorra"].map((nombre) => ({
      tienda_id: tienda.id,
      nombre,
      descripcion: "",
      precio_centimos: 1000,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  await page.reload();

  const buscador = page.getByRole("searchbox", { name: "Buscar por nombre" });
  await buscador.fill("POLO");
  await buscador.press("Enter");

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  for (const momento of ["al buscar", "al recargar"]) {
    if (momento === "al recargar") await page.reload();
    await expect(filas, momento).toHaveCount(2);
    await expect(filas.filter({ hasText: "Polo rojo" }), momento).toBeVisible();
    await expect(filas.filter({ hasText: "polo azul" }), momento).toBeVisible();
    await expect(buscador, momento).toHaveValue("POLO");
  }
});

test("el botón 'Buscar' hace la búsqueda", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    ["Polo rojo", "Gorra"].map((nombre) => ({
      tienda_id: tienda.id,
      nombre,
      descripcion: "",
      precio_centimos: 1000,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  await page.reload();

  await page.getByRole("searchbox", { name: "Buscar por nombre" }).fill("polo");
  await page.getByRole("button", { name: "Buscar" }).click();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  await expect(filas).toHaveCount(1);
  await expect(filas).toContainText("Polo rojo");
});

test("por defecto la tabla muestra primero los más recientes, y se puede ordenar por más antiguos", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    [
      { nombre: "Del 5", creado_en: "2026-12-05T15:00:00Z" },
      { nombre: "Del 8", creado_en: "2026-12-08T15:00:00Z" },
      { nombre: "Del 1", creado_en: "2026-12-01T15:00:00Z" },
    ].map((producto) => ({
      ...producto,
      tienda_id: tienda.id,
      descripcion: "",
      precio_centimos: 1000,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  await expect(filas).toContainText(["Del 8", "Del 5", "Del 1"]);

  await page.getByRole("combobox", { name: "Ordenar por" }).selectOption("Más antiguos");

  await expect(filas).toContainText(["Del 1", "Del 5", "Del 8"]);
});

test("al volver atrás, el buscador y el selector coinciden con la tabla", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    [
      { nombre: "Polo rojo", creado_en: "2026-12-01T15:00:00Z" },
      { nombre: "Gorra", creado_en: "2026-12-08T15:00:00Z" },
    ].map((producto) => ({
      ...producto,
      tienda_id: tienda.id,
      descripcion: "",
      precio_centimos: 1000,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  const buscador = page.getByRole("searchbox", { name: "Buscar por nombre" });
  const selector = page.getByRole("combobox", { name: "Ordenar por" });

  await selector.selectOption("Más antiguos");
  await expect(filas).toContainText(["Polo rojo", "Gorra"]);
  await page.goBack();
  await expect(filas).toContainText(["Gorra", "Polo rojo"]);
  await expect(selector.locator("option:checked")).toHaveText("Más recientes");

  await buscador.fill("polo");
  await buscador.press("Enter");
  await expect(filas).toHaveCount(1);
  await page.goBack();
  await expect(filas).toContainText(["Gorra", "Polo rojo"]);
  await expect(buscador).toHaveValue("");
});

test("ordenar por precio muestra los productos de menor a mayor y de mayor a menor", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert(
    [
      { nombre: "Gorra", precio_centimos: 2500 },
      { nombre: "Casaca", precio_centimos: 10000 },
      { nombre: "Llavero", precio_centimos: 900 },
    ].map((producto) => ({
      ...producto,
      tienda_id: tienda.id,
      descripcion: "",
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  await page.reload();

  const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
  const selector = page.getByRole("combobox", { name: "Ordenar por" });

  await selector.selectOption("Precio: de menor a mayor");
  await expect(filas).toContainText(["Llavero", "Gorra", "Casaca"]);

  await selector.selectOption("Precio: de mayor a menor");
  await expect(filas).toContainText(["Casaca", "Gorra", "Llavero"]);
});

test("en el celular, la tabla no se desborda hacia los lados", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "PoloDeAlgodónPeinadoConEstampadoEdiciónLimitadaVerano2026",
    descripcion: "",
    precio_centimos: 1234550,
    foto: "/demo/producto.svg",
  });
  if (error) throw error;
  await page.reload();

  await expect(page.getByRole("row").filter({ hasText: "S/ 12345.50" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("una búsqueda sin resultados muestra 'No hay productos con ese nombre'", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { error } = await admin.from("productos").insert({
    tienda_id: tienda.id,
    nombre: "Gorra",
    descripcion: "",
    precio_centimos: 2500,
    foto: "/demo/producto.svg",
  });
  if (error) throw error;
  await page.reload();

  await page.getByRole("searchbox", { name: "Buscar por nombre" }).fill("polo");
  await page.getByRole("button", { name: "Buscar" }).click();

  await expect(page.getByText("No hay productos con ese nombre.")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Gorra" })).toHaveCount(0);
});

test("un producto sin descripción se guarda y aparece en el panel y en el catálogo", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page);

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();

  await page.goto(`/${tienda.slug}`);
  const enCatalogo = page.getByRole("article").filter({ hasText: "Polo rojo" });
  await expect(enCatalogo.getByText("S/ 35.50")).toBeVisible();
});

test("un precio de 0 muestra qué corregir y el producto no se guarda", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page, { precio: "0" });

  await expect(
    dialogo.getByText("El precio debe ser mayor a 0, con hasta 2 decimales."),
  ).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
  expect(await cuantasFotos(tienda.id)).toBe(0);

  // Lo que escribió sigue ahí, también la foto: corrige el precio y guarda.
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Polo rojo");
  await dialogo.getByLabel("Precio").fill("35.50");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "S/ 35.50" })).toBeVisible();
});

test("dos toques en 'Guardar' crean un solo producto", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Precio").fill("35.50");

  await dialogo.getByRole("button", { name: "Guardar" }).dblclick();

  await expect(dialogo).toBeHidden();
  // Si el segundo toque también guardara, terminaría después de cerrarse el diálogo.
  await page.waitForLoadState("networkidle");
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("un precio con más de 2 decimales muestra qué corregir y el producto no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page, { precio: "35.555" });

  await expect(
    dialogo.getByText("El precio debe ser mayor a 0, con hasta 2 decimales."),
  ).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
  // Se revisa antes de subir la foto: no queda ninguna sin producto.
  expect(await cuantasFotos(tienda.id)).toBe(0);
});

test("un precio que no entra en la base de datos muestra que es demasiado alto", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page, { precio: "99999999" });

  await expect(dialogo.getByText("El precio es demasiado alto.")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
  expect(await cuantasFotos(tienda.id)).toBe(0);
});

test("si se corta la conexión al subir la foto, el diálogo sigue abierto con lo escrito y deja guardar otra vez", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.route("**/storage/v1/object/fotos/**", (ruta) => ruta.abort());

  const dialogo = await enviarProducto(page);

  await expect(
    dialogo.getByText("No pudimos guardar el producto. Revisa tu conexión e intenta de nuevo."),
  ).toBeVisible();
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Polo rojo");
  expect(await cuantosProductos(tienda.id)).toBe(0);

  await page.unroute("**/storage/v1/object/fotos/**");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("si se corta la conexión antes de guardar el producto, al intentar de nuevo no se sube otra foto", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.route("**/panel", (ruta) => ruta.abort());

  const dialogo = await enviarProducto(page);
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  await page.unroute("**/panel");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);
  expect(await cuantasFotos(tienda.id)).toBe(1);
});

test("si el producto se guardó pero la respuesta no llegó, al intentar de nuevo no se repite", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  // El servidor recibe el producto y lo guarda, pero la respuesta se pierde.
  await page.route("**/panel", async (ruta) => {
    await ruta.fetch();
    await ruta.abort();
  });

  const dialogo = await enviarProducto(page);
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);

  await page.unroute("**/panel");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toHaveCount(1);
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("mientras se guarda, el diálogo no se puede cerrar con 'Cancelar' ni con Esc", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  // La foto no termina de subir hasta que la prueba lo diga.
  let terminarSubida = () => {};
  const subida = new Promise<void>((resolver) => (terminarSubida = resolver));
  await page.route("**/storage/v1/object/fotos/**", async (ruta) => {
    await subida;
    await ruta.continue();
  });

  const dialogo = await enviarProducto(page);

  await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  // Dos veces: el navegador puede ignorar a la página en el segundo Esc.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeVisible();

  terminarSubida();
  await expect(dialogo).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);

  // Sin nada guardándose, vuelve a cerrarse con Esc.
  await page.getByRole("button", { name: "Agregar producto" }).click();
  await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
});

test("sin nombre o sin foto, el formulario no se envía y el producto no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const porCorregir = page.locator("dialog input:invalid");

  // El navegador señala el campo que falta, con su propio mensaje.
  const dialogo = await enviarProducto(page, { nombre: "" });
  await expect(porCorregir).toHaveAccessibleName("Nombre");
  await expect(porCorregir).toBeFocused();

  await dialogo.getByLabel("Nombre").fill("Polo rojo");
  await dialogo.getByLabel("Foto").setInputFiles([]);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(porCorregir).toHaveAccessibleName("Foto");
  await expect(porCorregir).toBeFocused();

  await expect(dialogo).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await cuantosProductos(tienda.id)).toBe(0);
});

test("un nombre con solo espacios muestra 'Escribe el nombre del producto.' y no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page, { nombre: "   " });

  await expect(dialogo.getByText("Escribe el nombre del producto.")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
  expect(await cuantasFotos(tienda.id)).toBe(0);
});

test("una foto GIF muestra que debe ser JPG, PNG o WebP, y el producto no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page, {
    foto: { name: "polo.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") },
  });

  await expect(dialogo.getByText("La foto debe ser JPG, PNG o WebP.")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
});

test("una foto de más de 5 MB muestra que debe pesar hasta 5 MB, y el producto no se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);

  const dialogo = await enviarProducto(page, {
    foto: { ...FOTO_PNG, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) },
  });

  await expect(dialogo.getByText("La foto debe pesar hasta 5 MB.")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
});

test("con su sesión, un dueño no puede agregar un producto a la tienda de otro dueño", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const agregarEn = (tienda_id: number) =>
    comoDueno.from("productos").insert({
      tienda_id,
      nombre: "Polo rojo",
      descripcion: "",
      precio_centimos: 3550,
      foto: "/demo/producto.svg",
    });

  expect((await agregarEn(otraTienda)).error).not.toBeNull();
  expect(await cuantosProductos(otraTienda)).toBe(0);

  // En la suya sí: lo que se rechaza es la tienda, no el producto.
  expect((await agregarEn(suTienda)).error).toBeNull();
});

test("con su sesión, un dueño no puede subir una foto a la carpeta de la tienda de otro dueño", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const subirA = (tiendaId: number) =>
    comoDueno.storage
      .from("fotos")
      .upload(`${tiendaId}/polo`, FOTO_PNG.buffer, { contentType: "image/png" });

  expect((await subirA(otraTienda)).error).not.toBeNull();
  const { data: fotos } = await admin.storage.from("fotos").list(String(otraTienda));
  expect(fotos).toEqual([]);

  // En la suya sí: lo que se rechaza es la carpeta, no la foto.
  expect((await subirA(suTienda)).error).toBeNull();
});

test("con su sesión, un dueño solo puede guardar fotos de la carpeta de su tienda", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const agregarCon = (foto: string) =>
    comoDueno.from("productos").insert({
      tienda_id: suTienda,
      nombre: "Polo rojo",
      descripcion: "",
      precio_centimos: 3550,
      foto,
    });

  for (const foto of [
    "https://example.com/polo.png",
    `https://example.com/${suTienda}/${crypto.randomUUID()}`,
    `${otraTienda}/${crypto.randomUUID()}`,
    `${suTienda}/../${otraTienda}/polo`,
  ]) {
    const { error } = await agregarCon(foto);
    expect(error?.message, foto).toContain('"productos_foto_en_su_carpeta"');
  }

  expect((await agregarCon(`${suTienda}/${crypto.randomUUID()}`)).error).toBeNull();
});

test("'Editar' abre el diálogo con el nombre, la descripción, el precio y la foto actuales del producto", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const deLaTienda = { tienda_id: tienda.id, foto: "/demo/producto.svg" };
  const { error } = await admin.from("productos").insert([
    { ...deLaTienda, nombre: "Polo rojo", descripcion: "Polo de algodón, talla M", precio_centimos: 3550 },
    { ...deLaTienda, nombre: "Gorra", descripcion: "Gorra bordada", precio_centimos: 2500 },
  ]);
  if (error) throw error;
  await page.reload();

  // El botón de cada fila abre su producto, no el de otra.
  await page
    .getByRole("row")
    .filter({ hasText: "Polo rojo" })
    .getByRole("button", { name: "Editar" })
    .click();

  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Polo rojo");
  await expect(dialogo.getByLabel("Descripción")).toHaveValue("Polo de algodón, talla M");
  await expect(dialogo.getByLabel("Precio")).toHaveValue("35.50");
  await expect(dialogo.getByRole("img", { name: "Foto actual" })).toHaveAttribute(
    "src",
    "/demo/producto.svg",
  );
});

test("cambiar el nombre, la descripción y el precio se ve en la tabla y en el catálogo, y la foto sigue igual", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const fila = page.getByRole("row").filter({ hasText: "Polo rojo" });
  const foto = await fila.getByRole("img", { name: "Polo rojo" }).getAttribute("src");

  await fila.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Nombre").fill("Polo azul");
  await dialogo.getByLabel("Descripción").fill("Polo de algodón, talla L");
  await dialogo.getByLabel("Precio").fill("40");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  const filaEditada = page.getByRole("row").filter({ hasText: "Polo azul" });
  await expect(filaEditada.getByText("S/ 40.00")).toBeVisible();
  await expect(filaEditada.getByRole("img", { name: "Polo azul" })).toHaveAttribute("src", foto!);
  // Cambió el mismo producto, no agregó otro.
  expect(await cuantosProductos(tienda.id)).toBe(1);

  await page.goto(`/${tienda.slug}`);
  const enCatalogo = page.getByRole("article").filter({ hasText: "Polo azul" });
  await expect(enCatalogo.getByText("Polo de algodón, talla L")).toBeVisible();
  await expect(enCatalogo.getByText("S/ 40.00")).toBeVisible();
  await expect(enCatalogo.getByRole("img", { name: "Polo azul" })).toHaveAttribute("src", foto!);
});

test("cambiar la foto muestra la nueva en la tabla y en el catálogo", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const ancho = (foto: Locator) => foto.evaluate((img: HTMLImageElement) => img.naturalWidth);
  const enTabla = page.getByRole("row").getByRole("img", { name: "Polo rojo" });
  await expect.poll(() => ancho(enTabla)).toBe(1);

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_NUEVA);
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect.poll(() => ancho(enTabla)).toBe(2);

  await page.goto(`/${tienda.slug}`);
  const enCatalogo = page.getByRole("article").getByRole("img", { name: "Polo rojo" });
  await expect.poll(() => ancho(enCatalogo)).toBe(2);
});

test("al cambiar la foto, la anterior se borra del almacenamiento", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const fotosGuardadas = async () => {
    const { data, error } = await admin.storage.from("fotos").list(String(tienda.id));
    if (error) throw error;
    return data.map(({ name }) => `${tienda.id}/${name}`);
  };
  const [anterior] = await fotosGuardadas();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_NUEVA);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();

  // Queda solo la foto del producto, y no es la anterior.
  const { data: producto } = await admin
    .from("productos")
    .select("foto")
    .eq("tienda_id", tienda.id)
    .single();
  expect(producto?.foto).not.toBe(anterior);
  expect(await fotosGuardadas()).toEqual([producto?.foto]);
});

test("al editar con un nombre vacío o un precio no válido, se ve qué corregir y el producto no cambia", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const guardado = async () => {
    const { data } = await admin
      .from("productos")
      .select("nombre, precio_centimos")
      .eq("tienda_id", tienda.id)
      .single();
    return data;
  };

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Nombre").fill("   ");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("Escribe el nombre del producto.")).toBeVisible();
  expect(await guardado()).toEqual({ nombre: "Polo rojo", precio_centimos: 3550 });

  await dialogo.getByLabel("Nombre").fill("Polo azul");
  await dialogo.getByLabel("Precio").fill("0");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(
    dialogo.getByText("El precio debe ser mayor a 0, con hasta 2 decimales."),
  ).toBeVisible();
  expect(await guardado()).toEqual({ nombre: "Polo rojo", precio_centimos: 3550 });
});

test("al editar con una foto no permitida, se ve qué corregir y queda la anterior", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const fotoDelProducto = async () => {
    const { data } = await admin.from("productos").select("foto").eq("tienda_id", tienda.id).single();
    return data?.foto;
  };
  const anterior = await fotoDelProducto();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  for (const [foto, mensaje] of [
    [
      { name: "polo.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") },
      "La foto debe ser JPG, PNG o WebP.",
    ],
    [
      { ...FOTO_PNG, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) },
      "La foto debe pesar hasta 5 MB.",
    ],
  ] as const) {
    await dialogo.getByLabel("Foto").setInputFiles(foto);
    await dialogo.getByRole("button", { name: "Guardar" }).click();
    await expect(dialogo.getByText(mensaje)).toBeVisible();
    expect(await fotoDelProducto()).toBe(anterior);
  }
  // El archivo de la foto anterior también sigue ahí.
  const { data: archivo } = await admin.storage.from("fotos").exists(anterior);
  expect(archivo).toBe(true);
});

test("al editar, 'Cancelar' no cambia nada, y al abrir otra vez se ven los datos guardados", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const abrir = () => page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const error = dialogo.getByText("El precio debe ser mayor a 0, con hasta 2 decimales.");

  // Cancela con todo cambiado y con un mensaje de error a la vista.
  await abrir();
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_NUEVA);
  await dialogo.getByLabel("Nombre").fill("Polo azul");
  await dialogo.getByLabel("Precio").fill("0");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(error).toBeVisible();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();

  await abrir();
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Polo rojo");
  await expect(dialogo.getByLabel("Precio")).toHaveValue("35.50");
  await expect(dialogo.getByLabel("Foto")).toHaveValue("");
  await expect(error).toBeHidden();

  // Con Esc es lo mismo.
  await dialogo.getByLabel("Nombre").fill("Polo azul");
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
  await abrir();
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Polo rojo");

  // Después de guardar, los datos guardados son los nuevos.
  await dialogo.getByLabel("Nombre").fill("Polo verde");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  await abrir();
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Polo verde");
});

test("con su sesión, un dueño no puede editar un producto de otra tienda ni pasarle uno suyo", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const { error } = await admin.from("productos").insert(
    [suTienda, otraTienda].map((tienda_id) => ({
      tienda_id,
      nombre: "Polo rojo",
      descripcion: "",
      precio_centimos: 3550,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  const editarEn = (tiendaId: number, cambios: object) =>
    comoDueno.from("productos").update(cambios).eq("tienda_id", tiendaId).select("nombre");
  const nombresEn = async (tiendaId: number) => {
    const { data } = await admin.from("productos").select("nombre").eq("tienda_id", tiendaId);
    return data?.map(({ nombre }) => nombre);
  };

  // La base de datos no responde con un error: para este dueño, ese producto no existe.
  expect((await editarEn(otraTienda, { nombre: "Cambiado" })).data).toEqual([]);
  expect(await nombresEn(otraTienda)).toEqual(["Polo rojo"]);

  expect((await editarEn(suTienda, { tienda_id: otraTienda })).error).not.toBeNull();
  expect(await nombresEn(otraTienda)).toHaveLength(1);

  // El de su tienda sí: lo que se rechaza es la tienda, no el cambio.
  expect((await editarEn(suTienda, { nombre: "Cambiado" })).data).toEqual([{ nombre: "Cambiado" }]);
});

test("con su sesión, un dueño no puede ver ni borrar las fotos de otra tienda", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  for (const tiendaId of [suTienda, otraTienda]) {
    const { error } = await admin.storage
      .from("fotos")
      .upload(`${tiendaId}/polo`, FOTO_PNG.buffer, { contentType: "image/png" });
    if (error) throw error;
  }
  const fotos = comoDueno.storage.from("fotos");

  expect((await fotos.list(String(otraTienda))).data).toEqual([]);
  await fotos.remove([`${otraTienda}/polo`]);
  expect(await cuantasFotos(otraTienda)).toBe(1);

  // Las de su tienda sí: lo que se rechaza es la carpeta, no el borrado.
  expect((await fotos.list(String(suTienda))).data).toHaveLength(1);
  await fotos.remove([`${suTienda}/polo`]);
  expect(await cuantasFotos(suTienda)).toBe(0);
});

test("si el producto se guardó pero la respuesta no llegó, al corregir el precio e intentar de nuevo queda el corregido", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.route("**/panel", async (ruta) => {
    await ruta.fetch();
    await ruta.abort();
  });
  const dialogo = await enviarProducto(page, { precio: "35.50" });
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();
  await page.unroute("**/panel");

  await dialogo.getByLabel("Precio").fill("30");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "S/ 30.00" })).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("mientras se guarda, los campos del producto no se pueden cambiar", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  // La foto no termina de subir hasta que la prueba lo diga.
  let terminarSubida = () => {};
  const subida = new Promise<void>((resolver) => (terminarSubida = resolver));
  await page.route("**/storage/v1/object/fotos/**", async (ruta) => {
    await subida;
    await ruta.continue();
  });

  const dialogo = await enviarProducto(page);

  for (const campo of ["Foto", "Nombre", "Descripción", "Precio"]) {
    await expect(dialogo.getByLabel(campo)).toBeDisabled();
  }
  terminarSubida();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();
});

test("con el celular en horizontal se llega al título y al botón 'Guardar' del diálogo", async ({ page }) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await entrarComoDuenoConTienda(page);

  await page.getByRole("button", { name: "Agregar producto" }).click();

  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await expect(dialogo.getByRole("heading")).toBeInViewport({ ratio: 1 });
  const guardar = dialogo.getByRole("button", { name: "Guardar" });
  await guardar.scrollIntoViewIfNeeded();
  await expect(guardar).toBeInViewport({ ratio: 1 });
});

test("editar la descripción desde una pestaña vieja no deshace un precio cambiado después", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { precio: "35.50" })).toBeHidden();
  // Esta pestaña sigue mostrando S/ 35.50.
  const { error } = await admin
    .from("productos")
    .update({ precio_centimos: 3000 })
    .eq("tienda_id", tienda.id);
  if (error) throw error;

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Descripción").fill("Talla L");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  const { data: guardado } = await admin
    .from("productos")
    .select("nombre, descripcion, precio_centimos")
    .eq("tienda_id", tienda.id)
    .single();
  expect(guardado).toEqual({ nombre: "Polo rojo", descripcion: "Talla L", precio_centimos: 3000 });
});

test("si al editar la respuesta no llegó, volver al precio de antes e intentar de nuevo lo deja como estaba", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { precio: "35.50" })).toBeHidden();
  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await page.route("**/panel", async (ruta) => {
    await ruta.fetch();
    await ruta.abort();
  });
  await dialogo.getByLabel("Precio").fill("30");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();
  await page.unroute("**/panel");

  await dialogo.getByLabel("Precio").fill("35.50");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  const { data: guardado } = await admin
    .from("productos")
    .select("precio_centimos")
    .eq("tienda_id", tienda.id)
    .single();
  expect(guardado?.precio_centimos).toBe(3550);
});

test("si la sesión se cerró en otra pestaña, guardar avisa que hay que entrar otra vez y no se pierde lo escrito", async ({
  page,
}) => {
  const cuenta = await crearCuenta();
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id })
    .select("id")
    .single();
  if (error) throw error;
  const entrar = async (pestana: Page) => {
    await pestana.goto("/entrar");
    await pestana.getByLabel("Correo").fill(cuenta.email!);
    await pestana.getByLabel("Contraseña").fill(CLAVE);
    await pestana.getByRole("button", { name: "Entrar" }).click();
    await expect(pestana).toHaveURL("/panel");
  };
  const salir = async (pestana: Page) => {
    await pestana.getByRole("button", { name: "Salir" }).click();
    await expect(pestana).toHaveURL("/entrar");
  };
  const aviso = "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a guardar aquí.";
  await entrar(page);
  const otraPestana = await page.context().newPage();
  await otraPestana.goto("/panel");

  // Al agregar, lo primero que se rechaza es la foto.
  await salir(otraPestana);
  const agregar = await enviarProducto(page);
  await expect(agregar.getByText(aviso)).toBeVisible();
  await entrar(otraPestana);
  await agregar.getByRole("button", { name: "Guardar" }).click();
  await expect(agregar).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);

  // Al editar sin cambiar la foto, lo que se rechaza es el producto.
  await page.getByRole("button", { name: "Editar" }).click();
  const editar = page.getByRole("dialog", { name: "Editar producto" });
  await editar.getByLabel("Nombre").fill("Polo azul");
  await salir(otraPestana);
  await editar.getByRole("button", { name: "Guardar" }).click();
  await expect(editar.getByText(aviso)).toBeVisible();
  await entrar(otraPestana);
  await editar.getByRole("button", { name: "Guardar" }).click();
  await expect(editar).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo azul" })).toBeVisible();
});

test("'Quitar' pide confirmar con el nombre del producto y todavía no borra nada", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();

  await page
    .getByRole("row")
    .filter({ hasText: "Polo rojo" })
    .getByRole("button", { name: "Quitar" })
    .click();

  const dialogo = page.getByRole("dialog", { name: "¿Quitar Polo rojo?" });
  await expect(
    dialogo.getByText("Se borra de tu tienda y de tu catálogo, y no se puede deshacer."),
  ).toBeVisible();
  await expect(dialogo.getByRole("button", { name: "Quitar" })).toBeVisible();
  // Con Enter no se borra por accidente.
  await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeFocused();
  expect(await cuantosProductos(tienda.id)).toBe(2);
});

// Abre la confirmación desde la fila del producto y confirma.
async function quitarProducto(page: Page, nombre: string) {
  await page.getByRole("button", { name: `Quitar ${nombre}` }).click();
  const dialogo = page.getByRole("dialog", { name: `¿Quitar ${nombre}?` });
  await dialogo.getByRole("button", { name: "Quitar" }).click();
  return dialogo;
}

test("al confirmar que se quita, el producto deja de aparecer en la tabla y en el catálogo", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();

  const dialogo = await quitarProducto(page, "Polo rojo");

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Gorra" })).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);

  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("article").filter({ hasText: "Gorra" })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Polo rojo" })).toHaveCount(0);
});

test("al quitar un producto, su foto se borra del almacenamiento y las de los demás no", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();
  expect(await cuantasFotos(tienda.id)).toBe(2);

  await expect(await quitarProducto(page, "Polo rojo")).toBeHidden();

  expect(await cuantasFotos(tienda.id)).toBe(1);
  const { data: gorra } = await admin
    .from("productos")
    .select("foto")
    .eq("tienda_id", tienda.id)
    .single();
  const { data: sigue } = await admin.storage.from("fotos").exists(gorra!.foto);
  expect(sigue).toBe(true);
});

test("al quitar, 'Cancelar' y Esc cierran el diálogo sin cambiar nada", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const quitar = page.getByRole("button", { name: "Quitar Polo rojo" });
  const dialogo = page.getByRole("dialog", { name: "¿Quitar Polo rojo?" });

  await quitar.click();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialogo).toBeHidden();

  await quitar.click();
  await expect(dialogo).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();

  // Si alguno de los dos borrara, terminaría después de cerrarse el diálogo.
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);
  expect(await cuantasFotos(tienda.id)).toBe(1);
});

test("quitar el único producto de la página 2 lleva a la página 1", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const producto = {
    tienda_id: tienda.id,
    descripcion: "",
    precio_centimos: 1000,
    foto: "/demo/producto.svg",
    creado_en: "2026-12-10T15:00:00Z",
  };
  const { error } = await admin.from("productos").insert([
    ...Array.from({ length: 10 }, (_, i) => ({ ...producto, nombre: `Producto ${i + 1}` })),
    // El más antiguo queda solo en la página 2.
    { ...producto, nombre: "Polo rojo", creado_en: "2026-12-09T15:00:00Z" },
  ]);
  if (error) throw error;
  await page.goto("/panel?pagina=2");

  await expect(await quitarProducto(page, "Polo rojo")).toBeHidden();

  await expect(page).toHaveURL("/panel");
  await expect(page.getByRole("row").filter({ has: page.getByRole("img") })).toHaveCount(10);
  // Ya no hay otra página.
  await expect(page.getByRole("navigation", { name: "Páginas" })).toHaveCount(0);
});

test("si se corta la conexión al quitar, el diálogo sigue abierto y deja intentar de nuevo", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  // La conexión no se corta hasta que la prueba lo diga.
  let cortar = () => {};
  const corte = new Promise<void>((resolver) => (cortar = resolver));
  await page.route("**/panel", async (ruta) => {
    await corte;
    await ruta.abort();
  });

  const dialogo = await quitarProducto(page, "Polo rojo");

  // Mientras se borra no se puede cerrar ni confirmar otra vez.
  await expect(dialogo.getByRole("button", { name: "Quitar" })).toBeDisabled();
  await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeVisible();

  cortar();
  const mensaje = dialogo.getByText("No pudimos quitar el producto. Revisa tu conexión e intenta de nuevo.");
  await expect(mensaje).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);

  // Al cerrar y abrir otra vez, el mensaje ya no está.
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Quitar Polo rojo" }).click();
  await expect(mensaje).toBeHidden();

  await page.unroute("**/panel");
  await dialogo.getByRole("button", { name: "Quitar" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toHaveCount(0);
  expect(await cuantosProductos(tienda.id)).toBe(0);
});

test("si la sesión terminó, quitar avisa que hay que entrar otra vez", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  await page.context().clearCookies();

  const dialogo = await quitarProducto(page, "Polo rojo");

  await expect(
    dialogo.getByText("Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."),
  ).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);
});

test("quitar un producto que ya se quitó en otra pestaña lo saca de la tabla, sin error", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();
  const otraPestana = await page.context().newPage();
  await otraPestana.goto("/panel");
  await expect(await quitarProducto(otraPestana, "Polo rojo")).toBeHidden();

  await expect(await quitarProducto(page, "Polo rojo")).toBeHidden();

  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Gorra" })).toBeVisible();
});

test("editar un producto que ya se quitó en otra pestaña avisa que ya no existe", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const otraPestana = await page.context().newPage();
  await otraPestana.goto("/panel");
  await expect(await quitarProducto(otraPestana, "Polo rojo")).toBeHidden();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Nombre").fill("Polo azul");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(
    dialogo.getByText("Este producto ya no existe. Recarga la página para ver tu lista."),
  ).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(0);
});

test("con su sesión, un dueño no puede quitar un producto de otra tienda", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const { error } = await admin.from("productos").insert(
    [suTienda, otraTienda].map((tienda_id) => ({
      tienda_id,
      nombre: "Polo rojo",
      descripcion: "",
      precio_centimos: 3550,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;

  await comoDueno.from("productos").delete().eq("tienda_id", otraTienda);
  expect(await cuantosProductos(otraTienda)).toBe(1);

  // El de su tienda sí: lo que se rechaza es la tienda, no el borrado.
  await comoDueno.from("productos").delete().eq("tienda_id", suTienda);
  expect(await cuantosProductos(suTienda)).toBe(0);
});

for (const direccion of ["/panel?pagina=2", "/panel?nombre=gorra", "/panel?orden=precio-menor"]) {
  test(`al agregar un producto desde ${direccion}, la tabla lo muestra primero`, async ({ page }) => {
    const tienda = await entrarComoDuenoConTienda(page);
    const { error } = await admin.from("productos").insert(
      Array.from({ length: 11 }, (_, i) => ({
        tienda_id: tienda.id,
        nombre: `Gorra ${i + 1}`,
        descripcion: "",
        precio_centimos: 1000,
        foto: "/demo/producto.svg",
      })),
    );
    if (error) throw error;
    await page.goto(direccion);

    await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();

    const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
    await expect(filas.first()).toContainText("Polo rojo");
    await expect(page).toHaveURL("/panel");
  });
}

for (const { caso, busquedas } of [
  {
    caso: "encuentra el producto con o sin tildes",
    busquedas: { algodon: ["Polo de algodón"], ALGODÓN: ["Polo de algodón"], "cártón": ["Caja de carton"] },
  },
  {
    caso: "toma los símbolos como texto",
    busquedas: {
      "100%": ["100% lana"],
      "(m)": ["Gorro (M)"],
      "a*b": ["Kit A*B"],
      _: [],
      "*": ["Kit A*B"],
      "\\": [],
      "[": [],
    },
  },
]) {
  test(`buscar por nombre ${caso}`, async ({ page }) => {
    const tienda = await entrarComoDuenoConTienda(page);
    const { error } = await admin.from("productos").insert(
      ["Polo de algodón", "Caja de carton", "100% lana", "Pack 1000 stickers", "Gorro (M)", "Kit A*B"].map(
        (nombre) => ({
          tienda_id: tienda.id,
          nombre,
          descripcion: "",
          precio_centimos: 1000,
          foto: "/demo/producto.svg",
        }),
      ),
    );
    if (error) throw error;

    for (const [texto, esperados] of Object.entries(busquedas)) {
      await page.goto(`/panel?nombre=${encodeURIComponent(texto)}`);
      await expect(page.getByRole("searchbox")).toHaveValue(texto);
      const filas = page.getByRole("row").filter({ has: page.getByRole("img") });
      await expect(filas, texto).toHaveCount(esperados.length);
      for (const esperado of esperados) await expect(filas.filter({ hasText: esperado })).toBeVisible();
      if (!esperados.length) await expect(page.getByText("No hay productos con ese nombre.")).toBeVisible();
    }
  });
}

test("si el producto se guardó pero la respuesta no llegó, intentar de nuevo con otra foto no lo repite", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.route("**/panel", async (ruta) => {
    await ruta.fetch();
    await ruta.abort();
  });
  const dialogo = await enviarProducto(page);
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();
  await page.unroute("**/panel");

  // El segundo intento, con otra foto, ni siquiera llega al servidor. El tercero sí.
  await page.route("**/panel", (ruta) => ruta.abort());
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_NUEVA);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByRole("button", { name: "Guardar" })).toBeEnabled();
  await page.unroute("**/panel");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(1);
  const foto = page.getByRole("row").getByRole("img", { name: "Polo rojo" });
  await expect.poll(() => foto.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2);
  // La foto del primer intento se borró.
  expect(await cuantasFotos(tienda.id)).toBe(1);

  // Otro producto, después, se agrega aparte.
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  expect(await cuantosProductos(tienda.id)).toBe(2);
});

test("guardar sin haber cambiado nada cierra el diálogo y deja el producto igual", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  const { data: guardado } = await admin
    .from("productos")
    .select("nombre, descripcion, precio_centimos")
    .eq("tienda_id", tienda.id)
    .single();
  expect(guardado).toEqual({ nombre: "Polo rojo", descripcion: "", precio_centimos: 3550 });
});

test("una dirección con la búsqueda repetida usa la primera", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();

  await page.goto("/panel?nombre=polo&nombre=gorra");

  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Gorra" })).toHaveCount(0);
});

// Nombre exacto: "Activar Polo rojo" también está dentro de "Desactivar Polo rojo".
const botonDeFila = (page: Page, nombre: string) => page.getByRole("button", { name: nombre, exact: true });

test("al desactivar un producto, deja de verse en el catálogo y sigue en la tabla, marcado 'Desactivado'", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();

  await botonDeFila(page, "Desactivar Polo rojo").click();

  const fila = page.getByRole("row").filter({ hasText: "Polo rojo" });
  await expect(fila.getByText("Desactivado")).toBeVisible();
  // Solo el elegido.
  await expect(page.getByText("Desactivado")).toHaveCount(1);

  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("article").filter({ hasText: "Gorra" })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Polo rojo" })).toHaveCount(0);
});

test("al activar un producto desactivado, vuelve al catálogo y pierde la marca", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  await botonDeFila(page, "Desactivar Polo rojo").click();
  await expect(page.getByText("Desactivado")).toBeVisible();

  await botonDeFila(page, "Activar Polo rojo").click();

  await expect(page.getByText("Desactivado")).toHaveCount(0);
  await expect(botonDeFila(page, "Desactivar Polo rojo")).toBeVisible();
  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("article").filter({ hasText: "Polo rojo" })).toBeVisible();
});

test("editar un producto desactivado no lo activa", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  await botonDeFila(page, "Desactivar Polo rojo").click();
  await expect(page.getByText("Desactivado")).toBeVisible();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Nombre").fill("Polo azul");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();

  await expect(page.getByRole("row").filter({ hasText: "Polo azul" }).getByText("Desactivado")).toBeVisible();
  await page.goto(`/${tienda.slug}`);
  await expect(page.getByRole("region", { name: "Carrito" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("desactivar desde una pestaña vieja un producto ya desactivado lo deja desactivado", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  const otraPestana = await page.context().newPage();
  await otraPestana.goto("/panel");
  await botonDeFila(otraPestana, "Desactivar Polo rojo").click();
  await expect(otraPestana.getByText("Desactivado")).toBeVisible();

  await botonDeFila(page, "Desactivar Polo rojo").click();

  await expect(page.getByText("Desactivado")).toBeVisible();
  const { data } = await admin.from("productos").select("activo").eq("tienda_id", tienda.id).single();
  expect(data?.activo).toBe(false);
});

for (const { caso, fallar, aviso } of [
  {
    caso: "se corta la conexión",
    fallar: (page: Page) => page.route("**/panel", (ruta) => ruta.abort()),
    aviso: "No pudimos desactivar el producto. Revisa tu conexión e intenta de nuevo.",
  },
  {
    caso: "la sesión terminó",
    fallar: (page: Page) => page.context().clearCookies(),
    aviso: "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí.",
  },
]) {
  test(`si ${caso} al desactivar, la fila lo avisa y el producto queda como estaba`, async ({ page }) => {
    const tienda = await entrarComoDuenoConTienda(page);
    await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
    await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();
    await fallar(page);

    await botonDeFila(page, "Desactivar Polo rojo").click();

    const fila = page.getByRole("row").filter({ hasText: "Polo rojo" });
    await expect(fila.getByText(aviso)).toBeVisible();
    await expect(page.getByText(aviso)).toHaveCount(1);
    await expect(page.getByText("Desactivado")).toHaveCount(0);
    await expect(botonDeFila(page, "Desactivar Polo rojo")).toBeEnabled();
    const { data } = await admin.from("productos").select("activo").eq("tienda_id", tienda.id);
    expect(data).toEqual([{ activo: true }, { activo: true }]);
  });
}

// 640 px es donde las tarjetas pasan a ser una tabla: el ancho más justo para los tres botones en línea.
for (const ancho of [320, 640]) {
  test(`los tres botones de un producto entran en una pantalla de ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 740 });
    const tienda = await entrarComoDuenoConTienda(page);
    const { error } = await admin.from("productos").insert(
      ["PoloDeAlgodónPeinadoConEstampadoEdiciónLimitadaVerano2026", "Gorra"].map((nombre) => ({
        tienda_id: tienda.id,
        nombre,
        descripcion: "",
        precio_centimos: 1234550,
        foto: "/demo/producto.svg",
      })),
    );
    if (error) throw error;
    await page.reload();
    await botonDeFila(page, "Desactivar Gorra").click();
    await expect(page.getByText("Desactivado")).toBeVisible();
    // También con el aviso de que falló.
    await page.route("**/panel", (ruta) => ruta.abort());
    await botonDeFila(page, "Activar Gorra").click();
    await expect(page.getByText("No pudimos activar el producto.")).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(ancho);
    for (const fila of await page.getByRole("row").filter({ has: page.getByRole("img") }).all()) {
      const botones = await fila.getByRole("button").all();
      expect(botones).toHaveLength(3);
      const cajas = await Promise.all(botones.map(async (boton) => (await boton.boundingBox())!));
      // En la misma línea, y con el texto dentro de cada botón.
      expect(new Set(cajas.map(({ y }) => y)).size).toBe(1);
      for (const boton of botones) {
        expect(await boton.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
      }
    }
  });
}

test("con su sesión, un dueño no puede desactivar un producto de otra tienda", async () => {
  const { comoDueno, suTienda, otraTienda } = await dosDuenos();
  const { error } = await admin.from("productos").insert(
    [suTienda, otraTienda].map((tienda_id) => ({
      tienda_id,
      nombre: "Polo rojo",
      descripcion: "",
      precio_centimos: 3550,
      foto: "/demo/producto.svg",
    })),
  );
  if (error) throw error;
  const desactivarEn = (tiendaId: number) =>
    comoDueno.from("productos").update({ activo: false }).eq("tienda_id", tiendaId).select("activo");
  const activoEn = async (tiendaId: number) =>
    (await admin.from("productos").select("activo").eq("tienda_id", tiendaId).single()).data?.activo;

  // La base de datos no responde con un error: para este dueño, ese producto no existe.
  expect((await desactivarEn(otraTienda)).data).toEqual([]);
  expect(await activoEn(otraTienda)).toBe(true);

  // El de su tienda sí: lo que se rechaza es la tienda, no el cambio.
  expect((await desactivarEn(suTienda)).data).toEqual([{ activo: false }]);
});

test("si el producto se guardó pero la respuesta no llegó, al cerrar se ve en la tabla y el siguiente se agrega aparte", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await perderRespuesta(page);
  const dialogo = await enviarProducto(page, { nombre: "Polo rojo" });
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();

  await page.getByRole("button", { name: "Agregar producto" }).click();
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("");
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeHidden();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await expect(await enviarProducto(page, { foto: FOTO_NUEVA, nombre: "Gorra" })).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Gorra" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(2);
  expect(await cuantasFotos(tienda.id)).toBe(2);
});

test("si la edición se guardó pero la respuesta no llegó, al cancelar la tabla muestra lo que quedó guardado", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { precio: "35.50" })).toBeHidden();
  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Precio").fill("30");
  await perderRespuesta(page);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await expect(page.getByRole("row").filter({ hasText: "S/ 30.00" })).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(dialogo.getByLabel("Precio")).toHaveValue("30.00");
});

test("si el producto se quitó pero la respuesta no llegó, al cancelar ya no está en la tabla", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page, { nombre: "Gorra" })).toBeHidden();
  await expect(await enviarProducto(page, { nombre: "Polo rojo" })).toBeHidden();
  await perderRespuesta(page);
  const dialogo = await quitarProducto(page, "Polo rojo");
  await expect(dialogo.getByText("No pudimos quitar el producto.")).toBeVisible();

  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await expect(page.getByRole("row").filter({ hasText: "Polo rojo" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Gorra" })).toBeVisible();
});

test("si el producto se desactivó pero la respuesta no llegó, la fila lo muestra desactivado y sin aviso", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  await perderRespuesta(page);

  await botonDeFila(page, "Desactivar Polo rojo").click();

  await expect(page.getByText("Desactivado")).toBeVisible();
  await expect(page.getByText("No pudimos desactivar el producto.")).toBeHidden();
  // Y al volver a activarlo, tampoco reaparece el aviso.
  await botonDeFila(page, "Activar Polo rojo").click();
  await expect(page.getByText("Desactivado")).toHaveCount(0);
  await expect(page.getByText("No pudimos desactivar el producto.")).toBeHidden();
});

test("si la sesión terminó, al cancelar la edición el panel sigue igual", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await expect(await enviarProducto(page)).toBeHidden();
  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByLabel("Precio").fill("30");
  await page.context().clearCookies();
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("Tu sesión terminó.")).toBeVisible();

  const recarga = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/panel"));
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await recarga;
  // Un momento más: lo que se prueba es que la respuesta no cambie nada.
  await page.waitForTimeout(500);

  await expect(page.getByRole("row").filter({ hasText: "S/ 35.50" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tu tienda" })).toBeVisible();
});

test("al agregar un producto con variantes, la tabla del panel las lista", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Taza");
  await dialogo.getByLabel("Precio").fill("20");
  for (const [i, nombre] of ["Blanca", "Negra"].entries()) {
    await dialogo.getByRole("button", { name: "Agregar variante" }).click();
    await dialogo.getByLabel(`Variante ${i + 1}`).fill(nombre);
  }

  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Taza" }).getByText("Blanca · Negra")).toBeVisible();
  // El siguiente producto empieza sin variantes.
  await page.getByRole("button", { name: "Agregar producto" }).click();
  await expect(dialogo.getByRole("button", { name: "Agregar variante" })).toBeVisible();
  await expect(dialogo.getByLabel("Variante 1")).toHaveCount(0);
});

test("las variantes pueden tener subvariantes, y la tabla las muestra dentro de su variante", async ({ page }) => {
  await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo");
  await dialogo.getByLabel("Precio").fill("35");
  for (const [i, [variante, subvariantes]] of ([
    ["Rojo", ["S", "M"]],
    ["Azul", []],
    ["Verde", ["L"]],
  ] as const).entries()) {
    await dialogo.getByRole("button", { name: "Agregar variante" }).click();
    // Exacto: "Subvariante 2 de Rojo" también contiene "variante 2".
    await dialogo.getByLabel(`Variante ${i + 1}`, { exact: true }).fill(variante);
    for (const [j, subvariante] of subvariantes.entries()) {
      await dialogo.getByRole("button", { name: `Agregar subvariante a ${variante}` }).click();
      await dialogo.getByLabel(`Subvariante ${j + 1} de ${variante}`).fill(subvariante);
    }
  }

  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(
    page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S, M) · Azul · Verde (L)"),
  ).toBeVisible();
});

test("una variante o una subvariante agregada con precio y descripción muestra los dos al elegirla en el catálogo, y el carrito usa ese precio", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Torta");
  await dialogo.getByLabel("Precio").fill("50");
  const llenar = async (etiqueta: string, nombre: string, precio: string, descripcion: string) => {
    await dialogo.getByLabel(etiqueta, { exact: true }).fill(nombre);
    await dialogo.getByLabel(`Precio de ${nombre}`).fill(precio);
    await dialogo.getByLabel(`Descripción de ${nombre}`).fill(descripcion);
  };
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await llenar("Variante 1", "Chocolate", "60", "Con fudge");
  await dialogo.getByRole("button", { name: "Agregar subvariante a Chocolate" }).click();
  await llenar("Subvariante 1 de Chocolate", "Grande", "80,50", "Para 12 personas");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await llenar("Variante 2", "Vainilla", "55", "Con crema");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();

  await page.goto(`/${tienda.slug}`);
  const torta = page.getByRole("article").filter({ hasText: "Torta" });
  await torta.getByRole("radio", { name: "Vainilla" }).check();
  await expect(torta.getByText("S/ 55.00")).toBeVisible();
  await expect(torta.getByText("Con crema")).toBeVisible();
  await torta.getByRole("button", { name: "Agregar" }).click();

  await torta.getByRole("radio", { name: "Chocolate" }).check();
  await torta.getByRole("radio", { name: "Grande" }).check();
  await expect(torta.getByText("S/ 80.50")).toBeVisible();
  await expect(torta.getByText("Con fudge")).toBeVisible();
  await expect(torta.getByText("Para 12 personas")).toBeVisible();
  await expect(torta.getByText("Con crema")).toHaveCount(0);
  await torta.getByRole("button", { name: "Agregar" }).click();

  const carrito = page.getByRole("region", { name: "Carrito" });
  await expect(carrito.getByRole("listitem").filter({ hasText: "Torta (Vainilla)" }).getByText("S/ 55.00")).toBeVisible();
  await expect(
    carrito.getByRole("listitem").filter({ hasText: "Torta (Chocolate, Grande)" }).getByText("S/ 80.50"),
  ).toBeVisible();
  await expect(carrito.getByText("S/ 135.50")).toBeVisible();
});

test("al editar, el diálogo muestra las variantes y subvariantes guardadas, y cambiar su nombre, precio o descripción se ve en la tabla y en el catálogo", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const agregar = async (datos: object) => {
    const { data, error } = await admin
      .from("variantes")
      .insert({ producto_id: producto.id, ...datos })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };
  const rojo = await agregar({ nombre: "Rojo", precio_centimos: 4000, descripcion: "Algodón", orden: 0 });
  await agregar({ nombre: "S", variante_id: rojo, orden: 0 });
  await agregar({ nombre: "M", variante_id: rojo, precio_centimos: 4500, orden: 1 });
  await agregar({ nombre: "Azul", orden: 1 });
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  await expect(campo("Variante 1")).toHaveValue("Rojo");
  await expect(campo("Precio de Rojo")).toHaveValue("40.00");
  await expect(campo("Descripción de Rojo")).toHaveValue("Algodón");
  await expect(campo("Subvariante 1 de Rojo")).toHaveValue("S");
  await expect(campo("Precio de S")).toHaveValue("");
  await expect(campo("Subvariante 2 de Rojo")).toHaveValue("M");
  await expect(campo("Precio de M")).toHaveValue("45.00");
  await expect(campo("Variante 2")).toHaveValue("Azul");

  await campo("Variante 2").fill("Azul marino");
  await campo("Precio de M").fill("50");
  await campo("Descripción de Rojo").fill("Algodón pima");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S, M) · Azul marino")).toBeVisible();
  // Son las mismas, cambiadas: no se agregó ninguna.
  const { count } = await admin
    .from("variantes")
    .select("*", { count: "exact", head: true })
    .eq("producto_id", producto.id);
  expect(count).toBe(4);
  // Al abrir otra vez, el diálogo muestra lo guardado.
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(campo("Variante 2")).toHaveValue("Azul marino");
  await expect(campo("Precio de M")).toHaveValue("50.00");

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await polo.getByRole("radio", { name: "Rojo" }).check();
  await expect(polo.getByText("Algodón pima")).toBeVisible();
  await polo.getByRole("radio", { name: "M", exact: true }).check();
  await expect(polo.getByText("S/ 50.00")).toBeVisible();
  await expect(polo.getByRole("radio", { name: "Azul marino" })).toBeVisible();
});

test("al editar, se pueden sumar variantes y subvariantes nuevas", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: rojo, error: errorRojo } = await admin
    .from("variantes")
    .insert({ producto_id: producto.id, nombre: "Rojo", orden: 0 })
    .select("id")
    .single();
  if (errorRojo) throw errorRojo;
  const { error: errorResto } = await admin.from("variantes").insert([
    { producto_id: producto.id, variante_id: rojo.id, nombre: "S", orden: 0 },
    { producto_id: producto.id, nombre: "Azul", orden: 1 },
  ]);
  if (errorResto) throw errorResto;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  await dialogo.getByRole("button", { name: "Agregar subvariante a Rojo" }).click();
  await campo("Subvariante 2 de Rojo").fill("M");
  await dialogo.getByRole("button", { name: "Agregar subvariante a Azul" }).click();
  await campo("Subvariante 1 de Azul").fill("L");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 3").fill("Verde");
  await campo("Precio de Verde").fill("40");
  await dialogo.getByRole("button", { name: "Agregar subvariante a Verde" }).click();
  await campo("Subvariante 1 de Verde").fill("XL");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(
    page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S, M) · Azul (L) · Verde (XL)"),
  ).toBeVisible();

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await polo.getByRole("radio", { name: "Verde" }).check();
  await polo.getByRole("radio", { name: "XL" }).check();
  await expect(polo.getByText("S/ 40.00")).toBeVisible();
});

test("al editar, se puede quitar una variante, con sus subvariantes, o una sola subvariante", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: variantes, error: errorVariantes } = await admin
    .from("variantes")
    .insert(["Rojo", "Azul", "Verde"].map((nombre, orden) => ({ producto_id: producto.id, nombre, orden })))
    .select("id, nombre");
  if (errorVariantes) throw errorVariantes;
  const idDe = (nombre: string) => variantes.find((variante) => variante.nombre === nombre)!.id;
  const { error: errorSub } = await admin.from("variantes").insert([
    { producto_id: producto.id, variante_id: idDe("Rojo"), nombre: "S", orden: 0 },
    { producto_id: producto.id, variante_id: idDe("Rojo"), nombre: "M", orden: 1 },
    { producto_id: producto.id, variante_id: idDe("Azul"), nombre: "L", orden: 0 },
  ]);
  if (errorSub) throw errorSub;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await dialogo.getByRole("button", { name: "Quitar M", exact: true }).click();
  await dialogo.getByRole("button", { name: "Quitar Azul", exact: true }).click();
  await expect(dialogo.getByLabel("Subvariante 1 de Azul")).toHaveCount(0);
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S) · Verde")).toBeVisible();
  const { data: quedan } = await admin.from("variantes").select("nombre").eq("producto_id", producto.id);
  expect(quedan?.map(({ nombre }) => nombre).sort()).toEqual(["Rojo", "S", "Verde"]);

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await expect(polo.getByRole("radio", { name: "Azul" })).toHaveCount(0);
  await polo.getByRole("radio", { name: "Rojo" }).check();
  await expect(polo.getByRole("radio")).toHaveCount(3);
  await expect(polo.getByRole("radio", { name: "M", exact: true })).toHaveCount(0);
});

test("las filas vacías no cuentan, y un nombre repetido en el mismo nivel, o un precio no válido, muestran qué corregir y no guardan nada", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  const guardar = () => dialogo.getByRole("button", { name: "Guardar" }).click();
  const nadaGuardado = async () => {
    expect(await cuantosProductos(tienda.id)).toBe(0);
    expect(await cuantasFotos(tienda.id)).toBe(0);
  };
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo");
  await dialogo.getByLabel("Precio").fill("35");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 1").fill("Rojo");
  for (const [i, subvariante] of ["S", " s "].entries()) {
    await dialogo.getByRole("button", { name: "Agregar subvariante a Rojo" }).click();
    await campo(`Subvariante ${i + 1} de Rojo`).fill(subvariante);
  }

  // Sin importar mayúsculas ni espacios alrededor.
  await guardar();
  await expect(dialogo.getByText('"S" está repetida.')).toBeVisible();
  await nadaGuardado();

  await campo("Subvariante 2 de Rojo").fill("M");
  // Una fila sin nada escrito no cuenta.
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 3").fill("Azul");
  await campo("Precio de Azul").fill("0");
  // En otro nivel, el mismo nombre sí vale.
  await dialogo.getByRole("button", { name: "Agregar subvariante a Azul" }).click();
  await campo("Subvariante 1 de Azul").fill("S");
  await guardar();
  await expect(dialogo.getByText("Azul: El precio debe ser mayor a 0, con hasta 2 decimales.")).toBeVisible();
  await nadaGuardado();

  await campo("Precio de Azul").fill("20");
  // Con algo escrito pero sin nombre, sí cuenta, y falta el nombre.
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Precio de la 4.ª variante").fill("15");
  await guardar();
  await expect(
    dialogo.getByText("Escribe el nombre de cada variante y subvariante, o quita las que no uses."),
  ).toBeVisible();
  await nadaGuardado();

  await dialogo.getByRole("button", { name: "Quitar la 4.ª variante" }).click();
  await guardar();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S, M) · Azul (S)")).toBeVisible();

  // La base de datos tiene las mismas reglas, por si algo llega sin pasar por la app.
  const { data: producto } = await admin.from("productos").select("id").eq("tienda_id", tienda.id).single();
  for (const [datos, restriccion] of [
    [{ nombre: " rojo " }, "variantes_nombre_unico"],
    [{ nombre: "  " }, "variantes_nombre_no_vacio"],
    [{ nombre: "Verde", precio_centimos: 0 }, "variantes_precio_positivo"],
  ] as const) {
    const { error } = await admin.from("variantes").insert({ producto_id: producto!.id, orden: 9, ...datos });
    expect(error?.message).toContain(restriccion);
  }
});

test("si el producto se guardó pero la respuesta no llegó, al intentar de nuevo las variantes no se repiten", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo");
  await dialogo.getByLabel("Precio").fill("35");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 1").fill("Rojo");
  await dialogo.getByRole("button", { name: "Agregar subvariante a Rojo" }).click();
  await campo("Subvariante 1 de Rojo").fill("S");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 2").fill("Azul");
  await perderRespuesta(page);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  // El dueño corrige algo antes de intentar de nuevo.
  await campo("Precio de Azul").fill("20");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S) · Azul")).toBeVisible();
  expect(await cuantosProductos(tienda.id)).toBe(1);
  const { data: producto } = await admin.from("productos").select("id").eq("tienda_id", tienda.id).single();
  const { data: variantes } = await admin
    .from("variantes")
    .select("nombre, precio_centimos")
    .eq("producto_id", producto!.id)
    .order("nombre");
  expect(variantes).toEqual([
    { nombre: "Azul", precio_centimos: 2000 },
    { nombre: "Rojo", precio_centimos: null },
    { nombre: "S", precio_centimos: null },
  ]);
});

test("con muchas variantes y subvariantes, ni el catálogo ni el diálogo se desbordan en 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const tienda = await entrarComoDuenoConTienda(page);
  const largo = "NombreLarguísimoSinEspaciosEdiciónLimitada2026";
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: variantes, error: errorVariantes } = await admin
    .from("variantes")
    .insert(
      [largo, "Rojo", "Azul", "Verde", "Negro", "Blanco"].map((nombre, orden) => ({
        producto_id: producto.id,
        nombre,
        orden,
        precio_centimos: 1234550,
        descripcion: `${largo}${largo}`,
      })),
    )
    .select("id, nombre");
  if (errorVariantes) throw errorVariantes;
  const { error: errorSub } = await admin.from("variantes").insert(
    [`Sub${largo}`, "S", "M", "L", "XL", "XXL"].map((nombre, orden) => ({
      producto_id: producto.id,
      variante_id: variantes.find((variante) => variante.nombre === largo)!.id,
      nombre,
      orden,
      descripcion: largo,
    })),
  );
  if (errorSub) throw errorSub;
  const anchoDePagina = () => page.evaluate(() => document.documentElement.scrollWidth);
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  await expect(dialogo.getByLabel(`Subvariante 1 de ${largo}`)).toHaveValue(`Sub${largo}`);
  expect(await dialogo.evaluate((elemento) => elemento.scrollWidth - elemento.clientWidth)).toBeLessThanOrEqual(0);
  expect(await anchoDePagina()).toBe(320);
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await page.goto(`/${tienda.slug}`);
  const polo = page.getByRole("article").filter({ hasText: "Polo" });
  await polo.getByRole("radio", { name: largo, exact: true }).check();
  await polo.getByRole("radio", { name: `Sub${largo}` }).check();
  await expect(polo.getByText(`${largo}${largo}`)).toBeVisible();
  expect(await anchoDePagina()).toBe(320);
  expect(await polo.evaluate((elemento) => elemento.scrollWidth - elemento.clientWidth)).toBeLessThanOrEqual(0);
  // Un nombre largo ocupa varias líneas, y la opción crece para que se lea entero.
  const opcionLarga = polo.locator("label").filter({ hasText: largo }).first();
  expect(await opcionLarga.evaluate((elemento) => elemento.scrollHeight - elemento.clientHeight)).toBeLessThanOrEqual(0);
});

test("con su sesión, un dueño no puede agregar, cambiar ni quitar variantes de otra tienda", async () => {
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
  const suyo = productos.find(({ tienda_id }) => tienda_id === suTienda)!.id;
  const ajeno = productos.find(({ tienda_id }) => tienda_id === otraTienda)!.id;
  const { data: variantes, error: errorVariantes } = await admin
    .from("variantes")
    .insert([
      { producto_id: ajeno, nombre: "Rojo", orden: 0 },
      { producto_id: suyo, nombre: "Azul", orden: 0 },
    ])
    .select("id, nombre, producto_id");
  if (errorVariantes) throw errorVariantes;
  const [rojo, azul] = variantes;
  const opcion = (datos: object) => ({ nombre: "Verde", precio_centimos: null, descripcion: "", subvariantes: [], ...datos });

  const { error: alAgregar } = await comoDueno
    .from("variantes")
    .insert({ producto_id: ajeno, nombre: "Verde", orden: 1 });
  expect(alAgregar).not.toBeNull();
  // Para este dueño, la variante de otra tienda no existe: no cambia ni se borra.
  expect((await comoDueno.from("variantes").update({ nombre: "Cambiado" }).eq("id", rojo.id).select("id")).data).toEqual([]);
  expect((await comoDueno.from("variantes").delete().eq("id", rojo.id).select("id")).data).toEqual([]);
  // No puede pasarle una suya.
  expect((await comoDueno.from("variantes").update({ producto_id: ajeno }).eq("id", azul.id)).error).not.toBeNull();
  // Tampoco con la función que guarda todo junto: con el id de la otra, con su nombre
  // (como un reintento) o con la lista vacía, que borraría las que faltan.
  for (const lista of [[opcion({ id: rojo.id, nombre: "Cambiado" })], [opcion({ nombre: "Rojo" })], []]) {
    await comoDueno.rpc("guardar_variantes", { en_producto: ajeno, variantes: lista });
  }

  const { data: quedan } = await admin
    .from("variantes")
    .select("id, nombre, producto_id")
    .in("producto_id", [suyo, ajeno])
    .order("id");
  expect(quedan).toEqual([rojo, azul]);
});

test("con su sesión, un dueño no puede crear un tercer nivel de variantes ni poner una subvariante en otro producto", async () => {
  const { comoDueno, suTienda } = await dosDuenos();
  const { data: productos, error } = await admin
    .from("productos")
    .insert(
      ["Polo", "Gorra"].map((nombre) => ({
        tienda_id: suTienda,
        nombre,
        descripcion: "",
        precio_centimos: 3500,
        foto: "/demo/producto.svg",
      })),
    )
    .select("id, nombre");
  if (error) throw error;
  const polo = productos.find(({ nombre }) => nombre === "Polo")!.id;
  const gorra = productos.find(({ nombre }) => nombre === "Gorra")!.id;
  const agregar = async (datos: object) => {
    const { data, error } = await admin.from("variantes").insert({ orden: 0, ...datos }).select("id").single();
    if (error) throw error;
    return data.id;
  };
  const rojo = await agregar({ producto_id: polo, nombre: "Rojo" });
  const s = await agregar({ producto_id: polo, variante_id: rojo, nombre: "S" });
  const negra = await agregar({ producto_id: gorra, nombre: "Negra" });
  const cuantas = async () => {
    const { count } = await admin
      .from("variantes")
      .select("*", { count: "exact", head: true })
      .in("producto_id", [polo, gorra]);
    return count;
  };

  for (const datos of [
    // Dentro de una subvariante: sería un tercer nivel.
    { producto_id: polo, variante_id: s, nombre: "Manga larga", orden: 0 },
    // Dentro de una variante de la gorra, pero en el polo.
    { producto_id: polo, variante_id: negra, nombre: "M", orden: 1 },
  ]) {
    const { error } = await comoDueno.from("variantes").insert(datos);
    expect(error?.message).toContain("variantes_subvariante_valida");
  }
  // Con la función que guarda todo junto: subvariantes dentro de la subvariante S.
  const { error: conLaFuncion } = await comoDueno.rpc("guardar_variantes", {
    en_producto: polo,
    variantes: [
      {
        id: s,
        nombre: "S",
        precio_centimos: null,
        descripcion: "",
        subvariantes: [{ nombre: "Manga larga", precio_centimos: null, descripcion: "" }],
      },
    ],
  });
  expect(conLaFuncion?.message).toContain("variantes_subvariante_valida");
  expect(await cuantas()).toBe(3);
});

test("al editar, quitar una variante y usar su nombre en otra, o intercambiar dos nombres, se guarda", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: variantes, error: errorVariantes } = await admin
    .from("variantes")
    .insert(["Rojo", "Azul", "Verde", "Negro"].map((nombre, orden) => ({ producto_id: producto.id, nombre, orden })))
    .select("id, nombre");
  if (errorVariantes) throw errorVariantes;
  const idDe = (nombre: string) => variantes.find((variante) => variante.nombre === nombre)!.id;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  await dialogo.getByRole("button", { name: "Quitar Rojo", exact: true }).click();
  await campo("Variante 1").fill("Rojo");
  await campo("Variante 2").fill("Negro");
  await campo("Variante 3").fill("Verde");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo · Negro · Verde")).toBeVisible();
  const { data: quedan } = await admin
    .from("variantes")
    .select("id, nombre")
    .eq("producto_id", producto.id)
    .order("orden");
  expect(quedan).toEqual([
    { id: idDe("Azul"), nombre: "Rojo" },
    { id: idDe("Verde"), nombre: "Negro" },
    { id: idDe("Negro"), nombre: "Verde" },
  ]);
});

test("al editar, si una variante se quitó en otra pestaña, guardar pide recargar la página", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: errorVariantes } = await admin
    .from("variantes")
    .insert(["Rojo", "Azul"].map((nombre, orden) => ({ producto_id: producto.id, nombre, orden })));
  if (errorVariantes) throw errorVariantes;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  // En otra pestaña, el dueño quita Azul.
  await admin.from("variantes").delete().eq("producto_id", producto.id).eq("nombre", "Azul");
  await dialogo.getByLabel("Precio de Azul", { exact: true }).fill("20");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo.getByText("Una variante ya no existe. Recarga la página para ver tu lista.")).toBeVisible();
});

test("al editar, si las variantes no se pueden guardar, el producto tampoco cambia", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: errorVariantes } = await admin
    .from("variantes")
    .insert(["Rojo", "Azul"].map((nombre, orden) => ({ producto_id: producto.id, nombre, orden })));
  if (errorVariantes) throw errorVariantes;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  // En otra pestaña, el dueño quita Azul: las variantes de este diálogo ya no se pueden guardar.
  await admin.from("variantes").delete().eq("producto_id", producto.id).eq("nombre", "Azul");
  await dialogo.getByLabel("Nombre", { exact: true }).fill("Polo clásico");
  // El del producto, no el de una variante ("Precio de Rojo").
  await dialogo.getByLabel(/^Precio(?! de )/).fill("40");
  await dialogo.getByLabel("Precio de Azul", { exact: true }).fill("20");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo.getByText("Una variante ya no existe. Recarga la página para ver tu lista.")).toBeVisible();
  const { data: guardado } = await admin
    .from("productos")
    .select("nombre, precio_centimos")
    .eq("id", producto.id)
    .single();
  expect(guardado).toEqual({ nombre: "Polo", precio_centimos: 3500 });
});

test("al editar desde una pestaña vieja, no se borran las variantes que se sumaron en otra", async ({ page }) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: errorRojo } = await admin.from("variantes").insert({ producto_id: producto.id, nombre: "Rojo", orden: 0 });
  if (errorRojo) throw errorRojo;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  // En otra pestaña, el dueño suma Azul.
  const { error: errorAzul } = await admin.from("variantes").insert({ producto_id: producto.id, nombre: "Azul", orden: 1 });
  if (errorAzul) throw errorAzul;
  await dialogo.getByLabel("Precio de Rojo", { exact: true }).fill("20");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo · Azul")).toBeVisible();
  const { data: quedan } = await admin
    .from("variantes")
    .select("nombre, precio_centimos")
    .eq("producto_id", producto.id)
    .order("orden");
  expect(quedan).toEqual([
    { nombre: "Rojo", precio_centimos: 2000 },
    { nombre: "Azul", precio_centimos: null },
  ]);
});

test("al editar, borrar el nombre de una variante o subvariante guardada pide escribirlo, y no guarda nada", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: tienda.id, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: rojo, error: errorRojo } = await admin
    .from("variantes")
    .insert({ producto_id: producto.id, nombre: "Rojo", orden: 0 })
    .select("id")
    .single();
  if (errorRojo) throw errorRojo;
  const { error: errorResto } = await admin.from("variantes").insert([
    { producto_id: producto.id, variante_id: rojo.id, nombre: "S", orden: 0 },
    { producto_id: producto.id, nombre: "Azul", orden: 1 },
  ]);
  if (errorResto) throw errorResto;
  await page.reload();

  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  const aviso = dialogo.getByText("Escribe el nombre de cada variante y subvariante, o quita las que no uses.");
  await campo("Variante 2").fill("");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(aviso).toBeVisible();

  await campo("Variante 2").fill("Azul");
  await campo("Subvariante 1 de Rojo").fill("");
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(aviso).toBeVisible();
  // Sigue abierto para corregir.
  await expect(dialogo).toBeVisible();
  const { data: quedan } = await admin.from("variantes").select("nombre").eq("producto_id", producto.id).order("id");
  expect(quedan?.map(({ nombre }) => nombre)).toEqual(["Rojo", "S", "Azul"]);
});

test("si se perdió la respuesta al agregar, al intentar de nuevo se guarda el nombre corregido de una variante", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo");
  await dialogo.getByLabel("Precio").fill("35");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 1").fill("rojo");
  await dialogo.getByRole("button", { name: "Agregar subvariante a rojo" }).click();
  await campo("Subvariante 1 de rojo").fill("s ");
  await perderRespuesta(page);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  // Antes de intentar de nuevo, corrige las mayúsculas.
  await campo("Variante 1").fill("Rojo");
  await campo("Subvariante 1 de Rojo").fill("S");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Polo" }).getByText("Rojo (S)")).toBeVisible();
  const { data: producto } = await admin.from("productos").select("id").eq("tienda_id", tienda.id).single();
  const { data: quedan } = await admin.from("variantes").select("nombre").eq("producto_id", producto!.id).order("id");
  expect(quedan?.map(({ nombre }) => nombre)).toEqual(["Rojo", "S"]);
});

test("si se perdió la respuesta al agregar, al intentar de nuevo no quedan las variantes que el dueño quitó o renombró", async ({
  page,
}) => {
  const tienda = await entrarComoDuenoConTienda(page);
  await page.getByRole("button", { name: "Agregar producto" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  const campo = (etiqueta: string) => dialogo.getByLabel(etiqueta, { exact: true });
  await dialogo.getByLabel("Foto").setInputFiles(FOTO_PNG);
  await dialogo.getByLabel("Nombre").fill("Polo");
  await dialogo.getByLabel("Precio").fill("35");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 1").fill("Rojo");
  await dialogo.getByRole("button", { name: "Agregar subvariante a Rojo" }).click();
  await campo("Subvariante 1 de Rojo").fill("S");
  await dialogo.getByRole("button", { name: "Agregar variante" }).click();
  await campo("Variante 2").fill("Azul");
  await perderRespuesta(page);
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo.getByText("No pudimos guardar el producto.")).toBeVisible();

  // Antes de intentar de nuevo, quita Azul y renombra S.
  await dialogo.getByRole("button", { name: "Quitar Azul", exact: true }).click();
  await campo("Subvariante 1 de Rojo").fill("Small");
  await dialogo.getByRole("button", { name: "Guardar" }).click();

  await expect(dialogo).toBeHidden();
  const { data: producto } = await admin.from("productos").select("id").eq("tienda_id", tienda.id).single();
  const { data: quedan } = await admin.from("variantes").select("nombre").eq("producto_id", producto!.id).order("id");
  expect(quedan?.map(({ nombre }) => nombre)).toEqual(["Rojo", "Small"]);
});

test("con su sesión, si una variante no se puede guardar al agregar un producto, el producto tampoco se guarda", async () => {
  const { comoDueno, suTienda } = await dosDuenos();
  const { error } = await comoDueno.rpc("agregar_producto", {
    en_tienda: suTienda,
    nombre: "Polo",
    descripcion: "",
    precio_centimos: 3500,
    foto: "/demo/producto.svg",
    variantes: [{ nombre: "Rojo", precio_centimos: 0, descripcion: "", subvariantes: [] }],
  });

  expect(error?.message).toContain("variantes_precio_positivo");
  expect(await cuantosProductos(suTienda)).toBe(0);
});

test("con su sesión, un dueño no puede agregar un producto con variantes a la tienda de otro dueño, tampoco con agregar_producto", async () => {
  const { comoDueno, otraTienda } = await dosDuenos();
  const { error } = await comoDueno.rpc("agregar_producto", {
    en_tienda: otraTienda,
    nombre: "Polo",
    descripcion: "",
    precio_centimos: 3500,
    foto: "/demo/producto.svg",
    variantes: [{ nombre: "Rojo", precio_centimos: null, descripcion: "", subvariantes: [] }],
  });

  expect(error).not.toBeNull();
  expect(await cuantosProductos(otraTienda)).toBe(0);
});

test("con su sesión, un dueño no puede mover sus variantes ni cambiar la tienda de sus categorías, y sin sesión no se leen variantes ni categorías", async () => {
  const { comoDueno, suTienda } = await dosDuenos();
  const { data: productos, error } = await admin
    .from("productos")
    .insert(
      ["Polo", "Gorra"].map((nombre) => ({
        tienda_id: suTienda,
        nombre,
        descripcion: "",
        precio_centimos: 3500,
        foto: "/demo/producto.svg",
      })),
    )
    .select("id, nombre");
  if (error) throw error;
  const idDe = (nombre: string) => productos.find((producto) => producto.nombre === nombre)!.id;
  const { data: rojo, error: errorRojo } = await admin
    .from("variantes")
    .insert({ producto_id: idDe("Polo"), nombre: "Rojo", orden: 0 })
    .select("id")
    .single();
  if (errorRojo) throw errorRojo;
  const { error: errorS } = await admin
    .from("variantes")
    .insert({ producto_id: idDe("Polo"), variante_id: rojo.id, nombre: "S", orden: 0 });
  if (errorS) throw errorS;
  const { data: categoria, error: errorCategoria } = await admin
    .from("categorias")
    .insert({ tienda_id: suTienda, nombre: "Polos" })
    .select("id")
    .single();
  if (errorCategoria) throw errorCategoria;
  const union = { producto_id: idDe("Polo"), categoria_id: categoria.id, tienda_id: suTienda };
  const { error: errorUnion } = await admin.from("productos_categorias").insert(union);
  if (errorUnion) throw errorUnion;

  // La app no cambia estas columnas: mover Rojo a Gorra dejaría su subvariante S en Polo.
  expect((await comoDueno.from("variantes").update({ producto_id: idDe("Gorra") }).eq("id", rojo.id)).error).not.toBeNull();
  expect((await comoDueno.from("variantes").update({ variante_id: null }).eq("nombre", "S")).error).not.toBeNull();
  // Aunque sea su misma tienda, la tienda de una categoría o de una unión no se cambia.
  expect((await comoDueno.from("categorias").update({ tienda_id: suTienda }).eq("id", categoria.id)).error).not.toBeNull();
  expect(
    (await comoDueno.from("productos_categorias").update({ tienda_id: suTienda }).eq("categoria_id", categoria.id)).error,
  ).not.toBeNull();
  // Sin sesión, el catálogo las lee por la función catalogo, no por las tablas.
  const sinSesion = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  for (const [tabla, columna] of [["variantes", "id"], ["categorias", "id"], ["productos_categorias", "producto_id"]]) {
    expect((await sinSesion.from(tabla).select(columna)).error).not.toBeNull();
  }

  const { data: variantes } = await admin
    .from("variantes")
    .select("nombre, producto_id, variante_id")
    .in("producto_id", [idDe("Polo"), idDe("Gorra")])
    .order("id");
  expect(variantes).toEqual([
    { nombre: "Rojo", producto_id: idDe("Polo"), variante_id: null },
    { nombre: "S", producto_id: idDe("Polo"), variante_id: rojo.id },
  ]);
});

test("con su sesión, un dueño no puede editar un producto de otra tienda, sus variantes ni sus categorías, con editar_producto", async () => {
  const { comoDueno, otraTienda } = await dosDuenos();
  const { data: producto, error } = await admin
    .from("productos")
    .insert({ tienda_id: otraTienda, nombre: "Polo", descripcion: "", precio_centimos: 3500, foto: "/demo/producto.svg" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: errorVariante } = await admin.from("variantes").insert({ producto_id: producto.id, nombre: "Rojo", orden: 0 });
  if (errorVariante) throw errorVariante;
  const { data: categoria, error: errorCategoria } = await admin
    .from("categorias")
    .insert({ tienda_id: otraTienda, nombre: "Polos" })
    .select("id")
    .single();
  if (errorCategoria) throw errorCategoria;
  const { error: errorUnion } = await admin
    .from("productos_categorias")
    .insert({ producto_id: producto.id, categoria_id: categoria.id, tienda_id: otraTienda });
  if (errorUnion) throw errorUnion;

  // Para este dueño, el producto de otra tienda no existe. Las listas vacías quitarían todo.
  const { data: editado } = await comoDueno.rpc("editar_producto", {
    en_producto: producto.id,
    datos: { nombre: "Cambiado", precio_centimos: 100 },
    variantes: [],
    quitadas: null,
    categorias: [],
  });
  expect(editado).toBeFalsy();

  const { data: queda } = await admin
    .from("productos")
    .select("nombre, precio_centimos, variantes(nombre), categorias(nombre)")
    .eq("id", producto.id)
    .single();
  expect(queda).toEqual({ nombre: "Polo", precio_centimos: 3500, variantes: [{ nombre: "Rojo" }], categorias: [{ nombre: "Polos" }] });
});

test("si el dueño sale del panel con un diálogo abierto y vuelve, el diálogo está cerrado y se abre bien", async ({
  page,
}) => {
  await entrarComoDuenoConTienda(page);
  const dialogo = page.getByRole("dialog", { name: "Agregar producto" });
  await page.getByRole("button", { name: "Agregar producto" }).click();
  await expect(dialogo).toBeVisible();

  // Atrás y Adelante: Next conserva el panel oculto, con el diálogo como estaba.
  await page.goBack();
  await expect(page).toHaveURL("/entrar");
  await page.goForward();
  await expect(page).toHaveURL("/panel");
  await expect(dialogo).toBeHidden();

  await page.getByRole("button", { name: "Agregar producto" }).click();
  await expect(dialogo).toBeVisible();
  // Modal: tapa el panel, que no se puede tocar mientras está abierto.
  expect(await dialogo.evaluate((elemento) => elemento.matches(":modal"))).toBe(true);
});

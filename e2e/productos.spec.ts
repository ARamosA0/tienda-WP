import { test, expect, type Page } from "@playwright/test";
import { admin, borrarCuentasCreadas, CLAVE, crearCuenta, linkNuevo, whatsappNuevo } from "./ayudantes";

// Una foto PNG de 1 × 1 píxel.
const FOTO_PNG = {
  name: "polo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
};

// Crea un dueño con su tienda y lo deja en su panel. Devuelve la tienda.
async function entrarComoDuenoConTienda(page: Page) {
  const cuenta = await crearCuenta();
  const { data: tienda, error } = await admin
    .from("tiendas")
    .insert({ slug: linkNuevo(), whatsapp: `+51${whatsappNuevo()}`, dueno_id: cuenta.id })
    .select("id, slug")
    .single();
  if (error) throw error;

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(cuenta.email!);
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/panel");
  return tienda as { id: number; slug: string };
}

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

// Cuenta con la clave secreta, sin pasar por la app.
async function cuantosProductos(tiendaId: number) {
  const { count, error } = await admin
    .from("productos")
    .select("*", { count: "exact", head: true })
    .eq("tienda_id", tiendaId);
  if (error) throw error;
  return count;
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
    foto_url: "/demo/producto.svg",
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
      foto_url: "/demo/producto.svg",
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
    foto_url: "/demo/producto.svg",
  });
  if (error) throw error;

  await page.goto("/panel?pagina=99");

  await expect(page).toHaveURL("/panel");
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
      foto_url: "/demo/producto.svg",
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
      foto_url: "/demo/producto.svg",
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
      foto_url: "/demo/producto.svg",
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
      foto_url: "/demo/producto.svg",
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
      foto_url: "/demo/producto.svg",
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
    foto_url: "/demo/producto.svg",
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
    foto_url: "/demo/producto.svg",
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
  const { data: fotos } = await admin.storage.from("fotos").list(String(tienda.id));
  expect(fotos).toEqual([]);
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

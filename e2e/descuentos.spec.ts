import { test, expect } from "@playwright/test";
import {
  admin,
  borrarCuentasCreadas,
  cuantosProductos,
  diaEnLima,
  entrarComoDuenoConTienda,
  FOTO_PNG,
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

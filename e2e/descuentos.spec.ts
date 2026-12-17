import { test, expect } from "@playwright/test";
import { admin, borrarCuentasCreadas, diaEnLima, entrarComoDuenoConTienda, FOTO_PNG } from "./ayudantes";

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

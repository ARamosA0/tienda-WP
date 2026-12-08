import { test, expect } from "@playwright/test";

// No hay directorio de tiendas: con la clave pública el catálogo se lee solo
// tienda por tienda (con la función catalogo), nunca la tabla entera.
const tablas = [
  { tabla: "tiendas", datoDeOtraTienda: "tienda-demo" },
  { tabla: "productos", datoDeOtraTienda: "Polo negro" },
];

for (const { tabla, datoDeOtraTienda } of tablas) {
  test(`la clave pública no deja listar la tabla ${tabla}`, async ({ request }) => {
    const respuesta = await request.get(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${tabla}?select=*`,
      { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } },
    );

    expect(await respuesta.text()).not.toContain(datoDeOtraTienda);
  });
}

import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clienteSupabase } from "@/lib/supabase/server";
import { Categorias } from "./categorias";
import { FormularioTienda } from "./formulario";
import { FormularioProducto } from "./formulario-producto";
import { TablaProductos, type SearchParams } from "./tabla-productos";

async function salir() {
  "use server";
  const supabase = await clienteSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  redirect("/entrar");
}

export default function PanelPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    // Angosto para el formulario de crear la tienda; ancho cuando está la tabla de productos.
    <main className="mx-auto w-full max-w-sm px-4 py-12 has-[table]:max-w-3xl">
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Contenido searchParams={searchParams} />
      </Suspense>
      <form action={salir} className="mt-12 border-t border-line pt-6">
        <button className="text-sm font-medium text-muted underline underline-offset-4 hover:text-ink">
          Salir
        </button>
      </form>
    </main>
  );
}

async function Contenido({ searchParams }: { searchParams: SearchParams }) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja ver la tienda del dueño con sesión.
  const { data: tienda, error } = await supabase
    .from("tiendas")
    .select("id, slug, whatsapp")
    .maybeSingle();
  if (error) throw error;

  if (!tienda) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Crea tu tienda</h1>
        <FormularioTienda />
      </>
    );
  }

  // La regla de acceso solo deja ver las de la tienda del dueño. Van a la sección y al diálogo del producto.
  const { data: categorias, error: errorCategorias } = await supabase
    .from("categorias")
    .select("id, nombre, descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta")
    .order("nombre");
  if (errorCategorias) throw errorCategorias;

  const host = (await headers()).get("host");
  return (
    <>
      <h1 className="text-2xl font-semibold">Tu tienda</h1>
      <dl className="mt-8 flex flex-col gap-5">
        <div>
          <dt className="text-sm text-muted">Link</dt>
          <dd className="mt-1 break-all">
            <a href={`/${tienda.slug}`} className="font-medium underline underline-offset-4">
              {host}/{tienda.slug}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">WhatsApp</dt>
          <dd className="mt-1 font-medium tabular-nums">{tienda.whatsapp}</dd>
        </div>
      </dl>

      <Categorias tiendaId={tienda.id} categorias={categorias} />

      <div className="mt-12 flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Productos</h2>
        <FormularioProducto tiendaId={tienda.id} categorias={categorias} />
      </div>
      <TablaProductos searchParams={searchParams} categorias={categorias} />
    </>
  );
}

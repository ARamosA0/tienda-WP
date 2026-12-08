import { Suspense } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

type Params = Promise<{ tienda: string }>;

export default function CatalogoPage({ params }: { params: Params }) {
  return (
    <main>
      <Suspense fallback={<p>Cargando productos…</p>}>
        <Productos params={params} />
      </Suspense>
    </main>
  );
}

async function Productos({ params }: { params: Params }) {
  const { tienda } = await params;
  const { data: productos } = await supabase
    .from("productos")
    .select("id, nombre, descripcion, precio_centimos, foto_url, tiendas!inner(slug)")
    .eq("tiendas.slug", tienda);

  return productos?.map((producto) => (
    <article key={producto.id}>
      {/* eslint-disable-next-line @next/next/no-img-element -- las fotos vendrán de Supabase Storage */}
      <img src={producto.foto_url} alt={producto.nombre} width={300} height={300} />
      <h2>{producto.nombre}</h2>
      <p>{producto.descripcion}</p>
      <p>S/ {(producto.precio_centimos / 100).toFixed(2)}</p>
    </article>
  ));
}

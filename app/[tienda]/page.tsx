import { Suspense } from "react";
import { createClient } from "@supabase/supabase-js";
import { Catalogo } from "./catalogo";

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

  return <Catalogo productos={productos ?? []} />;
}

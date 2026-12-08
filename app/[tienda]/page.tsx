import { Suspense } from "react";
import { createClient } from "@supabase/supabase-js";
import { Tienda } from "./tienda";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

type Params = Promise<{ tienda: string }>;

export default function CatalogoPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:py-10">
      <Suspense fallback={<p className="text-muted">Cargando productos…</p>}>
        <Productos params={params} />
      </Suspense>
    </main>
  );
}

async function Productos({ params }: { params: Params }) {
  const { tienda } = await params;
  const { data } = await supabase
    .from("tiendas")
    .select("whatsapp, productos(id, nombre, descripcion, precio_centimos, foto_url)")
    .eq("slug", tienda)
    .order("id", { referencedTable: "productos" })
    .maybeSingle();

  return <Tienda productos={data?.productos ?? []} whatsapp={data?.whatsapp ?? ""} />;
}

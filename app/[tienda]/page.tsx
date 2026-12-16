import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { Tienda } from "./tienda";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

type Params = Promise<{ tienda: string }>;

// Es lo que muestra WhatsApp al compartir el catálogo. La tienda no tiene nombre: se usa su link.
export async function generateMetadata({ params }: { params: Params }) {
  const { tienda } = await params;
  return { title: tienda, description: "Mira los productos y envía tu pedido por WhatsApp." };
}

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
  // Las tablas no se pueden leer con la clave pública (no hay directorio de
  // tiendas): el catálogo se pide por slug a la función catalogo.
  const { data, error } = await supabase.rpc("catalogo", { slug_tienda: tienda });

  // Si Supabase falla no es que la tienda no exista: se lanza el error para
  // que quede en el log y el cliente vea error.tsx, no "tienda no encontrada".
  if (error) throw error;
  if (!data) notFound();

  return <Tienda slug={tienda} productos={data.productos} categorias={data.categorias} whatsapp={data.whatsapp} />;
}

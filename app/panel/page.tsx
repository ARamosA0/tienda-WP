import { redirect } from "next/navigation";
import { clienteSupabase } from "@/lib/supabase/server";

const campo = "h-12 rounded-lg border border-line px-3 text-base font-normal focus:border-ink";

async function crearTienda(formulario: FormData) {
  "use server";
  const slug = String(formulario.get("slug"));
  const supabase = await clienteSupabase();
  const { error } = await supabase.from("tiendas").insert({
    slug,
    whatsapp: `+51${formulario.get("whatsapp")}`,
  });
  if (error) throw error;
  // encodeURIComponent: un link como "/otro-sitio.com" no debe sacar al dueño de la plataforma.
  redirect(`/${encodeURIComponent(slug)}`);
}

export default function PanelPage() {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-12">
      <h1 className="text-2xl font-semibold">Crea tu tienda</h1>
      <form action={crearTienda} className="mt-8 flex flex-col gap-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Link de tu tienda
          <input name="slug" required placeholder="mi-tienda" className={campo} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          WhatsApp
          <span className="flex items-center gap-2">
            <span className="text-base font-normal text-muted">+51</span>
            <input
              name="whatsapp"
              type="tel"
              inputMode="numeric"
              required
              autoComplete="tel-national"
              className={`${campo} w-full`}
            />
          </span>
        </label>
        <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
          Crear tienda
        </button>
      </form>
    </main>
  );
}

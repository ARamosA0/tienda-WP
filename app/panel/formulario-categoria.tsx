"use client";

import { useActionState } from "react";
import { avisoDeFalla } from "@/lib/supabase/navegador";
import { agregarCategoria } from "./acciones";

const claseCampo = "h-12 w-full rounded-lg border border-line px-3 text-base focus:border-ink";
const claseBoton = "h-12 shrink-0 rounded-lg border border-line px-4 font-medium hover:border-ink disabled:opacity-50";

export function FormularioCategoria({ tiendaId }: { tiendaId: number }) {
  const [error, accion, agregando] = useActionState(
    (estado: unknown, formulario: FormData) =>
      agregarCategoria(estado, formulario).catch(async (falla) => ({
        mensaje: await avisoDeFalla(falla, "agregar la categoría"),
        nombre: String(formulario.get("nombre")),
      })),
    null,
  );

  return (
    <form action={accion} className="mt-4 flex flex-col gap-2">
      <div className="flex gap-2">
        <input type="hidden" name="tienda_id" value={tiendaId} />
        <input
          name="nombre"
          aria-label="Nueva categoría"
          placeholder="Nueva categoría"
          defaultValue={error?.nombre}
          className={claseCampo}
        />
        {/* Un segundo toque mientras agrega la repetiría, y el dueño vería "ya tienes una categoría con ese nombre". */}
        <button disabled={agregando} className={claseBoton}>
          Agregar categoría
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
    </form>
  );
}

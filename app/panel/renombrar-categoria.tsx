"use client";

import { useActionState, useId, useLayoutEffect, useRef, useState } from "react";
import { Campo } from "@/components/campo";
import { avisoDeFalla } from "@/lib/supabase/navegador";
import { renombrarCategoria } from "./acciones";

// Botón "Renombrar" de una categoría. Abre un diálogo con su nombre.
export function RenombrarCategoria({ id, nombre }: { id: number; nombre: string }) {
  const idTitulo = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  // Next conserva el panel oculto al salir, y al volver el diálogo ya no sería modal.
  useLayoutEffect(() => {
    const elemento = dialogo.current;
    return () => elemento?.close();
  }, []);
  // Cada vez que se abre, el formulario empieza de nuevo, sin lo que quedó de la vez anterior.
  const [vez, setVez] = useState(0);

  return (
    <>
      <button
        onClick={() => {
          setVez(vez + 1);
          dialogo.current?.showModal();
        }}
        aria-label={`Renombrar ${nombre}`}
        className="h-11 shrink-0 rounded-lg border border-line px-3 text-sm font-medium hover:border-ink"
      >
        Renombrar
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby={idTitulo}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl p-6 backdrop:bg-ink/40"
      >
        <h2 id={idTitulo} className="text-lg font-semibold">
          Renombrar categoría
        </h2>
        <Formulario key={vez} id={id} nombre={nombre} onGuardado={() => dialogo.current?.close()} />
      </dialog>
    </>
  );
}

function Formulario({ id, nombre, onGuardado }: { id: number; nombre: string; onGuardado: () => void }) {
  const [error, accion] = useActionState(async (_estado: unknown, formulario: FormData) => {
    const error = await renombrarCategoria(id, formulario).catch(async (falla) => ({
      mensaje: await avisoDeFalla(falla, "renombrar la categoría"),
      nombre: String(formulario.get("nombre")),
    }));
    if (!error) onGuardado();
    return error;
  }, null);

  return (
    <form action={accion} className="mt-4 flex flex-col gap-4">
      <Campo etiqueta="Nombre" name="nombre" defaultValue={error?.nombre ?? nombre} />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={(evento) => evento.currentTarget.closest("dialog")?.close()}
          className="h-12 rounded-lg border border-line font-medium hover:border-ink"
        >
          Cancelar
        </button>
        <button className="h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">Guardar</button>
      </div>
    </form>
  );
}

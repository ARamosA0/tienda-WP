"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { errorDeMonto } from "@/lib/descuento";
import { avisoDeFalla } from "@/lib/supabase/navegador";
import { descuentoDeCategoria } from "./acciones";
import { CamposDescuento, type DescuentoGuardado } from "./campos-descuento";

// Botón "Descuento" de una categoría. Abre un diálogo con su descuento guardado.
export function DescuentoCategoria({
  id,
  nombre,
  guardado,
}: {
  id: number;
  nombre: string;
  guardado: DescuentoGuardado;
}) {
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
        aria-label={`Descuento de ${nombre}`}
        className="h-11 shrink-0 rounded-lg border border-line px-3 text-sm font-medium hover:border-ink"
      >
        Descuento
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby={idTitulo}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl p-6 backdrop:bg-ink/40"
      >
        <h2 id={idTitulo} className="text-lg font-semibold">
          Descuento de la categoría
        </h2>
        <Formulario key={vez} id={id} guardado={guardado} onGuardado={() => dialogo.current?.close()} />
      </dialog>
    </>
  );
}

function Formulario({
  id,
  guardado,
  onGuardado,
}: {
  id: number;
  guardado: DescuentoGuardado;
  onGuardado: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [guardando, startTransition] = useTransition();

  // onSubmit y no action: React vacía los formularios con action al terminar, aunque haya un error.
  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = new FormData(evento.currentTarget);
    startTransition(async () => {
      const mensaje =
        errorDeMonto(formulario) ??
        (await descuentoDeCategoria(id, formulario).catch((falla) => avisoDeFalla(falla, "guardar el descuento")));
      setError(mensaje);
      if (!mensaje) onGuardado();
    });
  }

  return (
    <form onSubmit={guardar} className="mt-4 flex flex-col gap-4">
      <CamposDescuento guardado={guardado} />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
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
        <button
          disabled={guardando}
          className="h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
        >
          Guardar
        </button>
      </div>
    </form>
  );
}

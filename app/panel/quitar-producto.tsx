"use client";

import { startTransition, useId, useRef } from "react";
import { quitarProducto } from "./acciones";

// Botón "Quitar" de una fila. Antes de borrar, pide confirmar en un diálogo.
export function QuitarProducto({ id, nombre }: { id: number; nombre: string }) {
  const idTitulo = useId();
  const dialogo = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        onClick={() => dialogo.current?.showModal()}
        aria-label={`Quitar ${nombre}`}
        className="h-11 rounded-lg border border-line px-3 text-sm font-medium hover:border-ink"
      >
        Quitar
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby={idTitulo}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl p-6 backdrop:bg-ink/40"
      >
        <h2 id={idTitulo} className="text-lg font-semibold wrap-anywhere">
          ¿Quitar {nombre}?
        </h2>
        <p className="mt-2 text-muted">Se borra de tu tienda y de tu catálogo, y no se puede deshacer.</p>
        {/* "Cancelar" va primero: el navegador selecciona el primer botón al abrir. */}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            onClick={() => dialogo.current?.close()}
            className="h-12 rounded-lg border border-line font-medium hover:border-ink"
          >
            Cancelar
          </button>
          {/* Al quitarlo, la tabla se recarga sin esta fila, y el diálogo se va con ella. */}
          <button
            onClick={() => startTransition(() => quitarProducto(id))}
            className="h-12 rounded-lg bg-red-700 font-semibold text-white hover:bg-red-800"
          >
            Quitar
          </button>
        </div>
      </dialog>
    </>
  );
}

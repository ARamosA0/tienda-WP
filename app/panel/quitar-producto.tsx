"use client";

import { useId, useRef, useState, useTransition } from "react";
import { sesionTerminada } from "@/lib/supabase/navegador";
import { quitarProducto, recargar } from "./acciones";

// Botón "Quitar" de una fila. Antes de borrar, pide confirmar en un diálogo.
export function QuitarProducto({ id, nombre }: { id: number; nombre: string }) {
  const idTitulo = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [quitando, startTransition] = useTransition();

  // Al quitarlo, la tabla se recarga sin esta fila, y el diálogo se va con ella.
  function quitar() {
    startTransition(async () => {
      try {
        await quitarProducto(id);
      } catch (error) {
        console.error(error);
        setError(
          (await sesionTerminada())
            ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
            : "No pudimos quitar el producto. Revisa tu conexión e intenta de nuevo.",
        );
      }
    });
  }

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
        // Mientras se borra no se cierra con Esc. onCancel es para los navegadores sin closedby.
        closedby={quitando ? "none" : "closerequest"}
        onCancel={(evento) => quitando && evento.preventDefault()}
        onClose={() => {
          if (error) recargar().catch(console.error);
          setError(null);
        }}
        aria-labelledby={idTitulo}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl p-6 backdrop:bg-ink/40"
      >
        <h2 id={idTitulo} className="text-lg font-semibold wrap-anywhere">
          ¿Quitar {nombre}?
        </h2>
        <p className="mt-2 text-muted">Se borra de tu tienda y de tu catálogo, y no se puede deshacer.</p>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        {/* "Cancelar" va primero: el navegador selecciona el primer botón al abrir. */}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            disabled={quitando}
            onClick={() => dialogo.current?.close()}
            className="h-12 rounded-lg border border-line font-medium hover:border-ink disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            disabled={quitando}
            onClick={quitar}
            className="h-12 rounded-lg bg-red-700 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            Quitar
          </button>
        </div>
      </dialog>
    </>
  );
}

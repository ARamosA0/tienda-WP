"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { sesionTerminada } from "@/lib/supabase/navegador";
import { recargar } from "./acciones";

// Botón "Quitar" de un producto o una categoría. Antes de borrar, pide confirmar en un diálogo.
// elemento: "el producto", "la categoría". action: la acción del servidor que lo borra.
export function Quitar({
  id,
  nombre,
  elemento,
  aviso,
  action,
}: {
  id: number;
  nombre: string;
  elemento: string;
  aviso: string;
  action: (id: number) => Promise<void>;
}) {
  const idTitulo = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  // Next conserva el panel oculto al salir, y al volver el diálogo ya no sería modal.
  useLayoutEffect(() => {
    const elemento = dialogo.current;
    return () => elemento?.close();
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [quitando, startTransition] = useTransition();

  // Al quitarlo, la página se recarga sin su fila, y el diálogo se va con ella.
  function quitar() {
    startTransition(async () => {
      try {
        await action(id);
      } catch (error) {
        console.error(error);
        setError(
          (await sesionTerminada())
            ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
            : `No pudimos quitar ${elemento}. Revisa tu conexión e intenta de nuevo.`,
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
        <p className="mt-2 text-muted">{aviso}</p>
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

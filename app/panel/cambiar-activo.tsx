"use client";

import { useState, useTransition } from "react";
import { sesionTerminada } from "@/lib/supabase/navegador";
import { cambiarActivo, recargar } from "./acciones";

// Botón "Desactivar" o "Activar" de una fila. No pide confirmar: se deshace con otro toque.
export function CambiarActivo({ id, nombre, activo }: { id: number; nombre: string; activo: boolean }) {
  // Con el estado que tenía el producto al fallar: si cambió, el intento sí se guardó y el aviso sobra.
  const [error, setError] = useState<{ mensaje: string; activo: boolean } | null>(null);
  const [cambiando, startTransition] = useTransition();
  const texto = activo ? "Desactivar" : "Activar";

  function cambiar() {
    startTransition(async () => {
      try {
        await cambiarActivo(id, !activo);
        setError(null);
      } catch (error) {
        console.error(error);
        const mensaje = (await sesionTerminada())
          ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
          : `No pudimos ${texto.toLowerCase()} el producto. Revisa tu conexión e intenta de nuevo.`;
        await recargar().catch(console.error);
        setError({ mensaje, activo });
      }
    });
  }

  return (
    <>
      <button
        disabled={cambiando}
        onClick={cambiar}
        aria-label={`${texto} ${nombre}`}
        className="h-11 rounded-lg border border-line px-2 text-sm font-medium hover:border-ink disabled:opacity-50"
      >
        {texto}
      </button>
      {error?.activo === activo && (
        // Debajo de los tres botones de la fila.
        <p role="alert" className="order-last col-span-3 text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
    </>
  );
}

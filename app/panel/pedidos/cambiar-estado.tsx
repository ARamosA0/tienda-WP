"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { ESTADOS, type Estado } from "@/lib/pedido";
import { sesionTerminada } from "@/lib/supabase/navegador";
import { cambiarEstado, recargar } from "../acciones";

// Se guarda al elegir, sin confirmar: se deshace eligiendo otro.
export function CambiarEstado({ id, estado }: { id: number; estado: Estado }) {
  const [mostrado, mostrar] = useOptimistic(estado);
  const [guardando, startTransition] = useTransition();
  // Con el estado que tenía el pedido al fallar: si cambió, el intento sí se guardó y el aviso sobra.
  const [error, setError] = useState<{ mensaje: string; estado: Estado } | null>(null);
  const campo = useId();

  function cambiar(nuevo: Estado) {
    startTransition(async () => {
      mostrar(nuevo);
      try {
        await cambiarEstado(id, nuevo);
        setError(null);
      } catch (falla) {
        console.error(falla);
        const mensaje = (await sesionTerminada())
          ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
          : "No pudimos cambiar el estado del pedido. Revisa tu conexión e intenta de nuevo.";
        await recargar().catch(console.error);
        setError({ mensaje, estado });
      }
    });
  }

  return (
    <>
      <div className="mt-3 flex items-center gap-3">
        <label htmlFor={campo} className="text-sm text-muted">
          Estado
        </label>
        <select
          id={campo}
          value={mostrado}
          disabled={guardando}
          onChange={(evento) => cambiar(evento.target.value as Estado)}
          className="h-11 rounded-lg border border-line bg-white px-2 font-medium disabled:opacity-50"
        >
          {Object.entries(ESTADOS).map(([valor, nombre]) => (
            <option key={valor} value={valor}>
              {nombre}
            </option>
          ))}
        </select>
      </div>
      {error?.estado === estado && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
    </>
  );
}

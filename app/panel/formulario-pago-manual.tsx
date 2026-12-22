"use client";

import { useActionState, useId } from "react";
import { guardarPagoManual } from "./acciones";

// Los datos que el chat le manda al cliente que elige pagar a mano.
export function FormularioPagoManual({ guardados }: { guardados: string }) {
  const [estado, accion, guardando] = useActionState(guardarPagoManual, null);
  const campo = useId();

  return (
    <section aria-label="Pago manual" className="mt-12">
      <h2 className="text-lg font-semibold">Pago manual</h2>
      <p className="mt-1 text-sm text-muted">
        El chat se los manda al cliente que elige pagar así, y él te envía su comprobante. Vacío, no lo ofreces.
      </p>
      <form action={accion} className="mt-4 flex flex-col gap-3">
        <label htmlFor={campo} className="text-sm font-medium">
          Datos para el pago manual
        </label>
        <textarea
          id={campo}
          name="datos"
          rows={4}
          // Después de un error, lo que escribió el dueño; si no, lo guardado.
          defaultValue={estado && "datos" in estado ? estado.datos : guardados}
          placeholder={"Yape: 987 654 321 a nombre de Ana Pérez\nBCP soles: 191-1234567-0-12"}
          className="w-full rounded-lg border border-line px-3 py-2 text-base focus:border-ink"
        />
        {estado && "mensaje" in estado && (
          <p role="alert" className="text-sm text-red-700">
            {estado.mensaje}
          </p>
        )}
        {estado && "guardado" in estado && (
          <p role="status" className="text-sm text-green-800">
            Guardado.
          </p>
        )}
        <button
          disabled={guardando}
          className="h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
        >
          Guardar pago manual
        </button>
      </form>
    </section>
  );
}

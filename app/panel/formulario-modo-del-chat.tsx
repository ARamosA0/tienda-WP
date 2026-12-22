"use client";

import { useActionState } from "react";
import { guardarModoDelChat } from "./acciones";

const MODOS = [
  {
    valor: "automatico",
    nombre: "Automático",
    detalle: "El chat pregunta el envío, manda el formulario de datos y la forma de pago, y adjunta los comprobantes.",
  },
  {
    valor: "manual",
    nombre: "Manual",
    detalle: "El chat solo responde el carrito y registra el pedido. Tú sigues la conversación desde tu app.",
  },
];

// Cómo siguen todas las conversaciones de la tienda después del primer mensaje, que siempre es automático.
export function FormularioModoDelChat({ tienda, guardado }: { tienda: number; guardado: string }) {
  const [estado, accion, guardando] = useActionState(guardarModoDelChat, null);

  return (
    <section aria-label="Modo del chat" className="mt-12">
      <h2 className="text-lg font-semibold">Modo del chat</h2>
      <p className="mt-1 text-sm text-muted">El primer mensaje siempre es automático. Después:</p>
      <form action={accion} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="tienda" value={tienda} />
        {MODOS.map(({ valor, nombre, detalle }) => (
          <label key={valor} className="flex items-start gap-3 rounded-lg border border-line p-3">
            <input
              type="radio"
              name="modo"
              value={valor}
              // Después de un error, lo que eligió el dueño; si no, lo guardado.
              defaultChecked={(estado && "modo" in estado ? estado.modo : guardado) === valor}
              className="mt-0.5 size-5"
            />
            <span>
              <span className="font-medium">{nombre}</span>
              <span className="block text-sm text-muted">{detalle}</span>
            </span>
          </label>
        ))}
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
          Guardar modo del chat
        </button>
      </form>
    </section>
  );
}

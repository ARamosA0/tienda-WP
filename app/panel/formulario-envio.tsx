"use client";

import { useActionState } from "react";
import { Campo } from "@/components/campo";
import { TIPOS_DE_ENVIO, type Envio } from "@/lib/envio";
import { guardarEnvio } from "./acciones";

// Los tipos de envío que ofrece la tienda. Se guardan todos juntos.
export function FormularioEnvio({ guardados }: { guardados: Envio[] }) {
  const [estado, accion, guardando] = useActionState(guardarEnvio, null);
  // Después de un error, lo que escribió el dueño; si no, lo guardado.
  const escrito = estado && "escrito" in estado ? estado.escrito : null;

  return (
    <section aria-label="Envío" className="mt-12">
      <h2 className="text-lg font-semibold">Envío</h2>
      <p className="mt-1 text-sm text-muted">El cliente elige uno con botones en el chat, después de enviar su carrito.</p>
      <form action={accion} className="mt-4 flex flex-col gap-4">
        {TIPOS_DE_ENVIO.map(({ tipo, nombre }) => {
          const guardado = guardados.find((envio) => envio.tipo === tipo);
          const casilla = (campo: string, marcada: boolean) => (escrito ? Boolean(escrito[`${tipo}_${campo}`]) : marcada);
          return (
            <fieldset key={tipo} className="flex flex-col gap-3 rounded-lg border border-line p-4">
              <legend className="px-1 font-medium">{nombre}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`${tipo}_ofrece`} defaultChecked={casilla("ofrece", Boolean(guardado))} className="size-5" />
                Lo ofrezco
              </label>
              <Campo
                etiqueta="Costo"
                prefijo="S/"
                name={`${tipo}_costo`}
                inputMode="decimal"
                placeholder="0.00"
                defaultValue={escrito ? escrito[`${tipo}_costo`] : guardado && (guardado.costo_centimos / 100).toFixed(2)}
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={`${tipo}_se_suma`}
                  defaultChecked={casilla("se_suma", guardado?.se_suma ?? false)}
                  className="size-5"
                />
                Se suma al pedido
              </label>
              {tipo === "recojo" && (
                <Campo
                  etiqueta="Dirección para recoger"
                  name="recojo_direccion"
                  defaultValue={escrito ? escrito.recojo_direccion : (guardado?.direccion ?? "")}
                />
              )}
            </fieldset>
          );
        })}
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
          Guardar envío
        </button>
      </form>
    </section>
  );
}

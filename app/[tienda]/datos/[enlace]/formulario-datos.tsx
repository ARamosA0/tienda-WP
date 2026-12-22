"use client";

import { useActionState, useId } from "react";
import { Campo } from "@/components/campo";
import type { TipoDeEnvio } from "@/lib/envio";
import { DOCUMENTOS } from "@/lib/pedido";
import { guardarDatos } from "./acciones";

// Lo que pide depende del envío: la dirección el delivery, la agencia y la ciudad la agencia.
// direccionDeRecojo: la de la tienda, para el recojo.
export function FormularioDatos({
  enlace,
  tipo,
  direccionDeRecojo,
  preguntarPago,
}: {
  enlace: string;
  tipo: TipoDeEnvio;
  direccionDeRecojo: string | null;
  preguntarPago: boolean;
}) {
  const [estado, accion, guardando] = useActionState(guardarDatos, null);
  const documento = useId();
  // Después de un error, lo que escribió el cliente: el formulario se vacía al enviarse.
  const escrito = estado?.escrito;

  return (
    <form action={accion} aria-label="Tus datos de envío" className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="enlace" value={enlace} />
      <Campo etiqueta="Nombre completo" name="nombre" autoComplete="name" defaultValue={escrito?.nombre} />
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <label htmlFor={documento}>Documento</label>
        {/* La key lo monta de nuevo: un select no toma un defaultValue nuevo después de montarse. */}
        <select
          key={escrito?.documento_tipo}
          id={documento}
          name="documento_tipo"
          defaultValue={escrito?.documento_tipo}
          className="h-12 rounded-lg border border-line bg-white px-3 text-base font-normal focus:border-ink"
        >
          {Object.entries(DOCUMENTOS).map(([valor, nombre]) => (
            <option key={valor} value={valor}>
              {nombre}
            </option>
          ))}
        </select>
      </div>
      <Campo etiqueta="Número de documento" name="documento" defaultValue={escrito?.documento} />
      {tipo === "delivery" && (
        <Campo etiqueta="Dirección" name="direccion" autoComplete="street-address" defaultValue={escrito?.direccion} />
      )}
      {tipo === "agencia" && (
        <>
          <Campo etiqueta="Agencia" name="agencia" placeholder="Por ejemplo, Shalom u Olva" defaultValue={escrito?.agencia} />
          <Campo etiqueta="Ciudad de destino" name="ciudad" autoComplete="address-level2" defaultValue={escrito?.ciudad} />
        </>
      )}
      {tipo === "recojo" && <p className="wrap-anywhere">Lo recoges en: {direccionDeRecojo}</p>}
      {preguntarPago && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium">¿Cómo quieres pagar?</legend>
          {[
            { valor: "mercado_pago", nombre: "Mercado Pago" },
            { valor: "manual", nombre: "Transferencia, Yape o Plin" },
          ].map(({ valor, nombre }) => (
            <label key={valor} className="flex items-center gap-2">
              <input
                type="radio"
                name="forma_de_pago"
                value={valor}
                defaultChecked={(escrito?.forma_de_pago || "mercado_pago") === valor}
                className="size-5"
              />
              {nombre}
            </label>
          ))}
        </fieldset>
      )}
      {estado && (
        <p role="alert" className="text-sm text-red-700">
          {estado.mensaje}
        </p>
      )}
      <button
        disabled={guardando}
        className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
      >
        Enviar mis datos
      </button>
    </form>
  );
}

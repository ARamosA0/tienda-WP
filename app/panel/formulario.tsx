"use client";

import { useActionState } from "react";
import { Campo } from "@/components/campo";
import { crearTienda } from "./acciones";

export function FormularioTienda() {
  const [error, accion] = useActionState(crearTienda, null);

  return (
    <form action={accion} className="mt-8 flex flex-col gap-5">
      <Campo
        etiqueta="Link de tu tienda"
        name="slug"
        required
        placeholder="mi-tienda"
        defaultValue={error?.slug}
      />
      <Campo
        etiqueta="WhatsApp"
        prefijo="+51"
        name="whatsapp"
        type="tel"
        inputMode="numeric"
        required
        autoComplete="tel-national"
        defaultValue={error?.whatsapp}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
      <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
        Crear tienda
      </button>
    </form>
  );
}

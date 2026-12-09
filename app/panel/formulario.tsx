"use client";

import { useActionState } from "react";
import { crearTienda } from "./acciones";

const campo = "h-12 rounded-lg border border-line px-3 text-base font-normal focus:border-ink";

export function FormularioTienda() {
  const [error, accion] = useActionState(crearTienda, null);

  return (
    <form action={accion} className="mt-8 flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Link de tu tienda
        <input name="slug" required placeholder="mi-tienda" className={campo} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        WhatsApp
        <span className="flex items-center gap-2">
          <span className="text-base font-normal text-muted">+51</span>
          <input
            name="whatsapp"
            type="tel"
            inputMode="numeric"
            required
            autoComplete="tel-national"
            className={`${campo} w-full`}
          />
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
        Crear tienda
      </button>
    </form>
  );
}

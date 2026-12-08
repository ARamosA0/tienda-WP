"use client";

import { useActionState } from "react";
import { registrarse } from "./acciones";

const campo = "h-12 rounded-lg border border-line px-3 text-base font-normal focus:border-ink";

export function FormularioRegistro() {
  const [error, accion] = useActionState(registrarse, null);

  return (
    <form action={accion} className="mt-8 flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Correo
        <input name="correo" type="email" required autoComplete="email" className={campo} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Contraseña
        <input
          name="contrasena"
          type="password"
          required
          autoComplete="new-password"
          className={campo}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
        Crear cuenta
      </button>
    </form>
  );
}

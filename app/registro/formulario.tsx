"use client";

import { useActionState } from "react";
import { Campo } from "@/components/campo";
import { registrarse } from "./acciones";

export function FormularioRegistro() {
  const [error, accion] = useActionState(registrarse, null);

  return (
    <form action={accion} className="mt-8 flex flex-col gap-5">
      <Campo
        etiqueta="Correo"
        name="correo"
        type="email"
        required
        autoComplete="email"
        defaultValue={error?.correo}
      />
      <Campo
        etiqueta="Contraseña"
        name="contrasena"
        type="password"
        required
        minLength={6}
        autoComplete="new-password"
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
      <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
        Crear cuenta
      </button>
    </form>
  );
}

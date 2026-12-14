"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Campo } from "@/components/campo";
import { mensajeDeCuenta } from "@/lib/errores-cuenta";
import { clienteSupabaseNavegador } from "@/lib/supabase/navegador";

export function FormularioEntrar() {
  const router = useRouter();
  const [error, accion] = useActionState(entrar, null);

  // Desde el navegador y no desde el servidor: Supabase limita los intentos por dirección IP, y
  // así cada dueño usa la suya. Lleva al panel, o devuelve el mensaje de error que ve el dueño
  // y el correo que escribió: React vacía el formulario al terminar.
  async function entrar(_estado: unknown, formulario: FormData) {
    const correo = String(formulario.get("correo"));
    const { error } = await clienteSupabaseNavegador().auth.signInWithPassword({
      email: correo,
      password: String(formulario.get("contrasena")),
    });
    if (error) return { mensaje: mensajeDeCuenta(error), correo };
    router.push("/panel");
    return null;
  }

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
        autoComplete="current-password"
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error.mensaje}
        </p>
      )}
      <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
        Entrar
      </button>
    </form>
  );
}

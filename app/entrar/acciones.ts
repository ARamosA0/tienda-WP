"use server";

import { redirect } from "next/navigation";
import { mensajeDeCuenta } from "@/lib/errores-cuenta";
import { clienteSupabase } from "@/lib/supabase/server";

// Lleva al dueño a su panel, o devuelve el mensaje de error que ve y el correo que
// escribió: React vacía el formulario al terminar.
export async function entrar(_estado: unknown, formulario: FormData) {
  const correo = String(formulario.get("correo"));
  const supabase = await clienteSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: correo,
    password: String(formulario.get("contrasena")),
  });
  if (error) return { mensaje: mensajeDeCuenta(error), correo };
  redirect("/panel");
}

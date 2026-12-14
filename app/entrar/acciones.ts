"use server";

import { redirect } from "next/navigation";
import { mensajeDeCuenta } from "@/lib/errores-cuenta";
import { clienteSupabase } from "@/lib/supabase/server";

// Devuelve el mensaje de error que ve el dueño, o lo lleva al panel.
export async function entrar(_error: string | null, formulario: FormData) {
  const supabase = await clienteSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formulario.get("correo")),
    password: String(formulario.get("contrasena")),
  });
  if (error) return mensajeDeCuenta(error);
  redirect("/panel");
}

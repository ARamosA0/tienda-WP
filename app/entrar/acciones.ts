"use server";

import { redirect } from "next/navigation";
import { clienteSupabase } from "@/lib/supabase/server";

// Devuelve el mensaje de error que ve el dueño, o lo lleva al panel.
export async function entrar(_error: string | null, formulario: FormData) {
  const supabase = await clienteSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formulario.get("correo")),
    password: String(formulario.get("contrasena")),
  });
  // Supabase no distingue un correo sin cuenta de una contraseña mal escrita, y el mensaje tampoco.
  if (error?.code === "invalid_credentials") return "Correo o contraseña incorrectos.";
  if (error) throw error;
  redirect("/panel");
}

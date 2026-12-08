"use server";

import { redirect } from "next/navigation";
import { clienteSupabase } from "@/lib/supabase/server";

// Devuelve el mensaje de error que ve el dueño, o lo lleva al panel.
export async function registrarse(_error: string | null, formulario: FormData) {
  const supabase = await clienteSupabase();
  const { error } = await supabase.auth.signUp({
    email: String(formulario.get("correo")),
    password: String(formulario.get("contrasena")),
  });
  if (error?.code === "user_already_exists") return "Ya existe una cuenta con ese correo.";
  if (error) throw error;
  redirect("/panel");
}

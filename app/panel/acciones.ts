"use server";

import { redirect } from "next/navigation";
import { clienteSupabase } from "@/lib/supabase/server";

// Devuelve el mensaje de error que ve el dueño, o lo lleva a su catálogo.
export async function crearTienda(_error: string | null, formulario: FormData) {
  const slug = String(formulario.get("slug"));
  const supabase = await clienteSupabase();
  const { error } = await supabase.from("tiendas").insert({
    slug,
    whatsapp: `+51${formulario.get("whatsapp")}`,
  });
  if (error?.message.includes('"tiendas_slug_key"')) return "Ese link ya está en uso.";
  if (error?.message.includes('"tiendas_slug_reservado"')) return "Ese link no está disponible.";
  if (error?.message.includes('"tiendas_slug_formato"')) {
    return "El link solo puede tener minúsculas sin tildes, números y guiones.";
  }
  if (error?.message.includes('"tiendas_whatsapp_key"')) return "Ese número ya lo usa otra tienda.";
  if (error?.message.includes('"tiendas_whatsapp_formato"')) {
    return "El WhatsApp debe tener 8 o 9 dígitos.";
  }
  if (error) throw error;
  // encodeURIComponent: un link como "/otro-sitio.com" no debe sacar al dueño de la plataforma.
  redirect(`/${encodeURIComponent(slug)}`);
}

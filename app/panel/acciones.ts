"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { precioEnCentimos } from "@/lib/precio";
import { clienteSupabase } from "@/lib/supabase/server";

// Restricciones de la tabla tiendas (supabase/migrations) y el mensaje que ve el dueño.
const mensajes: Record<string, string> = {
  tiendas_slug_key: "Ese link ya está en uso.",
  tiendas_slug_reservado: "Ese link no está disponible.",
  tiendas_slug_formato: "El link solo puede tener minúsculas sin tildes, números y guiones.",
  tiendas_whatsapp_key: "Ese número ya lo usa otra tienda.",
  tiendas_whatsapp_formato: "El WhatsApp debe tener 8 o 9 dígitos.",
};

// Devuelve el mensaje de error que ve el dueño, o lo lleva a su catálogo.
export async function crearTienda(_error: string | null, formulario: FormData) {
  const slug = String(formulario.get("slug"));
  const supabase = await clienteSupabase();
  const { error } = await supabase.from("tiendas").insert({
    slug,
    whatsapp: `+51${formulario.get("whatsapp")}`,
  });
  if (error) {
    // Postgres nombra la restricción entre comillas en el mensaje de error.
    const restriccion = Object.keys(mensajes).find((nombre) =>
      error.message.includes(`"${nombre}"`),
    );
    if (restriccion) return mensajes[restriccion];
    throw error;
  }
  // encodeURIComponent: un link como "/otro-sitio.com" no debe sacar al dueño de la plataforma.
  redirect(`/${encodeURIComponent(slug)}`);
}

// La foto ya está subida: llega su dirección pública en foto_url.
export async function agregarProducto(formulario: FormData) {
  const supabase = await clienteSupabase();
  const { error } = await supabase.from("productos").insert({
    tienda_id: Number(formulario.get("tienda_id")),
    nombre: String(formulario.get("nombre")),
    descripcion: String(formulario.get("descripcion")),
    precio_centimos: precioEnCentimos(String(formulario.get("precio"))),
    foto_url: String(formulario.get("foto_url")),
  });
  if (error) throw error;
  // Vuelve a leer el panel para que la lista muestre el producto nuevo.
  refresh();
}

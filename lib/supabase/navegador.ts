import { createBrowserClient } from "@supabase/ssr";

// Cliente para el navegador, con la misma sesión del dueño (cookies). Sube las
// fotos directo a Supabase: las funciones de Vercel no aceptan más de 4.5 MB.
export function clienteSupabaseNavegador() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}

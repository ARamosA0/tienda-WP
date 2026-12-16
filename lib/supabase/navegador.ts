import { createBrowserClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

// Cliente para el navegador, con la misma sesión del dueño (cookies). Sube las
// fotos directo a Supabase: las funciones de Vercel no aceptan más de 4.5 MB.
export function clienteSupabaseNavegador() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}

// Para explicar por qué falló algo en el panel: true si el dueño ya no tiene sesión.
export async function sesionTerminada() {
  const { data, error } = await clienteSupabaseNavegador().auth.getSession();
  // Sin conexión no se puede renovar una sesión vencida: eso no es que haya terminado.
  return !data.session && !isAuthRetryableFetchError(error);
}

// Lo que ve el dueño cuando una acción del panel falla sin un mensaje de la base: se cortó la
// conexión o terminó la sesión. queNoSePudo: "agregar la categoría".
export async function avisoDeFalla(error: unknown, queNoSePudo: string) {
  console.error(error);
  return (await sesionTerminada())
    ? "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a intentarlo aquí."
    : `No pudimos ${queNoSePudo}. Revisa tu conexión e intenta de nuevo.`;
}

import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

// Antes de mostrar el panel: renueva la sesión del dueño si venció y, si no
// tiene sesión, lo lleva a /entrar.
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          respuesta = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            respuesta.cookies.set(name, value, options);
          }
          // Que ninguna caché guarde una respuesta con la sesión de un dueño.
          for (const [nombre, valor] of Object.entries(headers)) {
            respuesta.headers.set(nombre, valor);
          }
        },
      },
    },
  );

  const { data, error } = await supabase.auth.getClaims();
  // Si Supabase no respondió no se sabe si la sesión terminó: sigue al panel, y si
  // la falla continúa el dueño ve la página de error, sin perder su sesión.
  if (data?.claims || isAuthRetryableFetchError(error)) return respuesta;

  // Las acciones del panel (POST) sí siguen: en /entrar no existen, y fallarían sin explicar
  // por qué. Cada una responde qué pasó, y sin sesión la base de datos no deja tocar nada.
  if (request.method === "POST") return respuesta;

  const aEntrar = NextResponse.redirect(new URL("/entrar", request.url));
  // Con las cookies que cambió Supabase: si la sesión terminó, aquí se borra.
  for (const cookie of respuesta.cookies.getAll()) aEntrar.cookies.set(cookie);
  return aEntrar;
}

export const config = { matcher: "/panel/:path*" };

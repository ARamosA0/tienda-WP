import { createServerClient } from "@supabase/ssr";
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

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return NextResponse.redirect(new URL("/entrar", request.url));
  return respuesta;
}

export const config = { matcher: "/panel/:path*" };

import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

// Cliente con la sesión del dueño, guardada en cookies.
export async function clienteSupabase() {
  const cookieStore = await cookies();
  // Supabase mira la hora (Date.now) para saber si la sesión venció: eso va en cada visita, no en la versión prerenderizada.
  await io();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Next.js no deja cambiar cookies mientras arma una página. No importa:
            // la sesión renovada sirve para esta visita, y la siguiente la guarda proxy.ts.
          }
        },
      },
    },
  );
}

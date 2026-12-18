import "server-only";
import { createClient } from "@supabase/supabase-js";

// Cliente con la clave secreta: no pasa por las reglas de acceso. Solo para lo que no puede hacer un
// dueño, como guardar el token de Meta de su tienda o atender los avisos de Meta, que llegan sin sesión.
export const clienteAdmin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });

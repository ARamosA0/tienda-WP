import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_DEL_INTENTO, tokenDelCodigo } from "@/lib/mercadopago";
import { clienteAdmin } from "@/lib/supabase/admin";
import { clienteSupabase } from "@/lib/supabase/server";

// Mercado Pago trae aquí al dueño después de autorizar, con el código para canjear por el token de su cuenta.
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const volver = (destino: string) => {
    const respuesta = NextResponse.redirect(new URL(destino, origin));
    respuesta.cookies.set(COOKIE_DEL_INTENTO, "", { path: "/api/mercadopago", maxAge: 0 });
    return respuesta;
  };
  const code = searchParams.get("code");
  const intento = request.cookies.get(COOKIE_DEL_INTENTO)?.value;
  // Sin el state de este intento, la vuelta podría traer la cuenta de otra persona.
  if (!code || !intento || searchParams.get("state") !== intento) return volver("/panel?mercado_pago=error");

  // La regla de acceso solo deja ver la tienda del dueño con sesión.
  const { data: tienda, error } = await (await clienteSupabase()).from("tiendas").select("id").maybeSingle();
  if (error) throw error;
  if (!tienda) return volver("/entrar");
  let token: string;
  try {
    token = await tokenDelCodigo(code, `${origin}/api/mercadopago/vuelta`);
  } catch (falla) {
    console.error(falla);
    return volver("/panel?mercado_pago=error");
  }
  const { error: errorAlGuardar } = await clienteAdmin().rpc("conectar_mercado_pago", { en_tienda: tienda.id, token });
  if (errorAlGuardar) throw errorAlGuardar;
  return volver("/panel");
}

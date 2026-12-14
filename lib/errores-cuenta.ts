import type { AuthError } from "@supabase/supabase-js";

const MUCHOS_INTENTOS = "Hay demasiados intentos. Espera unos minutos y prueba otra vez.";

// Códigos con los que Supabase rechaza un registro o un ingreso, y el mensaje que ve el dueño.
const mensajes: Record<string, string> = {
  user_already_exists: "Ya existe una cuenta con ese correo.",
  weak_password: "Elige una contraseña más segura, de 6 caracteres o más.",
  email_address_invalid: "Ese correo no es válido.",
  // Supabase usa el mismo código para un correo mal escrito y para una contraseña muy larga.
  validation_failed: "Revisa el correo y la contraseña: uno no es válido.",
  // Supabase no distingue un correo sin cuenta de una contraseña mal escrita, y el mensaje tampoco.
  invalid_credentials: "Correo o contraseña incorrectos.",
  email_not_confirmed: "Falta confirmar tu correo. Abre el mensaje que te enviamos.",
  over_request_rate_limit: MUCHOS_INTENTOS,
  over_email_send_rate_limit: MUCHOS_INTENTOS,
};

// Devuelve el mensaje del error. Si es uno que no se espera, lo lanza.
export function mensajeDeCuenta(error: AuthError) {
  const mensaje = mensajes[error.code ?? ""];
  if (!mensaje) throw error;
  return mensaje;
}

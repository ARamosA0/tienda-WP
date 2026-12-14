export const MENSAJE_NOMBRE = "Escribe el nombre del producto.";

// Dirección pública de la foto de un producto. La base de datos guarda solo su ruta
// en el espacio de fotos ("12/3f2a…").
export function direccionDeFoto(foto: string) {
  // El dibujo de los datos de ejemplo ("/demo/producto.svg") está en la misma app.
  if (foto.startsWith("/")) return foto;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fotos/${foto}`;
}

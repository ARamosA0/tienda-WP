import { errorDePrecio } from "./precio";

// Una variante o subvariante como la escribe el dueño en el editor, con su id si ya estaba guardada.
export type OpcionEscrita = { id?: number; nombre: string; precio: string; descripcion: string };
export type VarianteEscrita = OpcionEscrita & { subvariantes: OpcionEscrita[] };

export const MENSAJE_NOMBRE_VARIANTE = "Escribe el nombre de cada variante y subvariante, o quita las que no uses.";

// Una guardada nunca está vacía: si el dueño borra su nombre, se le pide que lo escriba.
const vacia = ({ id, nombre, precio, descripcion }: OpcionEscrita) =>
  !id && !`${nombre}${precio}${descripcion}`.trim();

// Sin las filas que el dueño agregó y dejó en blanco: no cuentan.
export function sinVacias(variantes: VarianteEscrita[]) {
  return variantes
    .map((variante) => ({ ...variante, subvariantes: variante.subvariantes.filter((sub) => !vacia(sub)) }))
    .filter((variante) => !vacia(variante) || variante.subvariantes.length);
}

// Devuelve qué corregir en las variantes, o null si están bien. Las mismas reglas están
// en la base de datos (variantes_nombre_no_vacio, variantes_nombre_unico, variantes_precio_positivo).
export function errorDeVariantes(variantes: VarianteEscrita[]) {
  const llenas = sinVacias(variantes);
  // Cada nivel por separado: las variantes, y las subvariantes de cada una.
  for (const nivel of [llenas, ...llenas.map((variante) => variante.subvariantes)]) {
    const vistos = new Map<string, string>();
    for (const opcion of nivel) {
      const nombre = opcion.nombre.trim();
      if (!nombre) return MENSAJE_NOMBRE_VARIANTE;
      const repetida = vistos.get(nombre.toLowerCase());
      if (repetida) return `"${repetida}" está repetida.`;
      vistos.set(nombre.toLowerCase(), nombre);
      const error = opcion.precio.trim() && errorDePrecio(opcion.precio);
      if (error) return `${nombre}: ${error}`;
    }
  }
  return null;
}

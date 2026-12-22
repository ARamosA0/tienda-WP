import { conDescuento, type Descuento } from "./descuento";

// La primera línea del mensaje que arma el catálogo con el carrito. Con ella, la ruta de avisos de WhatsApp
// reconoce el carrito entre los mensajes que llegan a la tienda.
export const INICIO_DEL_CARRITO = "Hola, quiero hacer este pedido:";

// La última línea del mensaje: lo que el cliente agregó, como "p12x2 v34x1" (el producto o la variante, y la
// cantidad). Con ella el servidor arma el pedido con los precios del catálogo, no con los del texto.
export const INICIO_DEL_CODIGO = "Código: ";
const MAXIMA_CANTIDAD = 99_999;

export const armarCodigo = (lineas: { clave: string; cantidad: number }[]) =>
  INICIO_DEL_CODIGO + lineas.map(({ clave, cantidad }) => `${clave}x${cantidad}`).join(" ");

// El cliente puede editar el mensaje antes de enviarlo: lo que no se entiende se ignora.
export function leerCodigo(mensaje: string) {
  const linea = mensaje.split("\n").findLast((linea) => linea.startsWith(INICIO_DEL_CODIGO)) ?? "";
  return linea
    .slice(INICIO_DEL_CODIGO.length)
    .split(" ")
    .map((parte) => /^([pv]\d+)x(\d+)$/.exec(parte))
    .filter((partes) => partes && Number(partes[2]) >= 1 && Number(partes[2]) <= MAXIMA_CANTIDAD)
    .map((partes) => ({ clave: partes![1], cantidad: Number(partes![2]) }));
}

export type Producto = {
  id: number;
  nombre: string;
  descripcion: string;
  precio_centimos: number;
  foto: string;
  categoria_ids: number[];
  descuentos: Descuento[];
  // Las subvariantes tienen el id de su variante en variante_id.
  variantes: Variante[];
};

export type Variante = {
  id: number;
  nombre: string;
  variante_id: number | null;
  precio_centimos: number | null;
  descripcion: string;
};

// id es la variante o subvariante (vacío en un producto sin variantes), y varianteId su variante.
type Opcion = { id?: number; varianteId?: number; clave: string; nombre: string; precio_centimos: number };

// Lo que el cliente puede agregar al carrito, con su nombre y su precio ya rebajado: el producto si
// no tiene variantes; si tiene, las variantes sin subvariantes y las subvariantes. antes es el precio
// sin el descuento, y descuento el que se aplicó, o null.
export function opcionesDe(producto: Producto) {
  return opcionesSinDescuento(producto).map((opcion) => {
    const { precio, descuento } = conDescuento(opcion.precio_centimos, producto.descuentos);
    return { ...opcion, antes: opcion.precio_centimos, precio_centimos: precio, descuento };
  });
}

function opcionesSinDescuento(producto: Producto): Opcion[] {
  const variantes = producto.variantes.filter((variante) => !variante.variante_id);
  if (!variantes.length) {
    return [{ clave: claveDe(producto), nombre: producto.nombre, precio_centimos: producto.precio_centimos }];
  }
  return variantes.flatMap((variante) => {
    const subvariantes = producto.variantes.filter((otra) => otra.variante_id === variante.id);
    return (subvariantes.length ? subvariantes : [undefined]).map((subvariante) => ({
      id: (subvariante ?? variante).id,
      varianteId: variante.id,
      clave: claveDe(producto, (subvariante ?? variante).id),
      nombre: `${producto.nombre} (${subvariante ? `${variante.nombre}, ${subvariante.nombre}` : variante.nombre})`,
      // Sin precio propio, una subvariante cuesta lo que su variante, y una variante lo que el producto.
      precio_centimos: subvariante?.precio_centimos ?? variante.precio_centimos ?? producto.precio_centimos,
    }));
  });
}

// Lo que el cliente agrega al carrito: el producto, o la variante que eligió.
export const claveDe = (producto: Producto, varianteId?: number) =>
  varianteId ? `v${varianteId}` : `p${producto.id}`;

// Las líneas de un pedido: lo que trae el código del carrito, con el nombre y el precio que tiene hoy en el
// catálogo. Lo que ya no está en el catálogo (se quitó o se desactivó) no entra.
export function lineasDelPedido(codigo: { clave: string; cantidad: number }[], productos: Producto[]) {
  const opciones = new Map(
    productos.flatMap((producto) => opcionesDe(producto).map((opcion) => [opcion.clave, { producto, opcion }] as const)),
  );
  return codigo.flatMap(({ clave, cantidad }) => {
    const encontrada = opciones.get(clave);
    if (!encontrada) return [];
    const { producto, opcion } = encontrada;
    return [
      {
        producto_id: producto.id,
        variante_id: opcion.id ?? null,
        nombre: opcion.nombre,
        cantidad,
        precio_centimos: opcion.precio_centimos,
      },
    ];
  });
}

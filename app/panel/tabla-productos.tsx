import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { soles } from "@/lib/precio";
import { direccionDeFoto } from "@/lib/producto";
import { clienteSupabase } from "@/lib/supabase/server";
import { CambiarActivo } from "./cambiar-activo";
import { FormularioProducto } from "./formulario-producto";
import { LineaDescuento } from "./campos-descuento";
import { quitarProducto } from "./acciones";
import { Quitar } from "./quitar";
import { SelectorOrden } from "./selector-orden";
import type { Categoria } from "./categorias";

// Hora de Lima: el servidor (Vercel) corre en UTC.
const fecha = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "America/Lima" });

const POR_PAGINA = 10;

// El valor va en la dirección. El primero es el orden por defecto.
const ORDENES = [
  { valor: "recientes", texto: "Más recientes", columna: "creado_en", ascending: false },
  { valor: "antiguos", texto: "Más antiguos", columna: "creado_en", ascending: true },
  { valor: "precio-menor", texto: "Precio: de menor a mayor", columna: "precio_centimos", ascending: true },
  { valor: "precio-mayor", texto: "Precio: de mayor a menor", columna: "precio_centimos", ascending: false },
  // descuento_de_hoy (supabase/migrations): cuánto baja hoy el precio. null si no tiene.
  { valor: "mayor-descuento", texto: "Mayor descuento", columna: "descuento_de_hoy", ascending: false },
];

// En minúsculas y sin tildes, como nombre_para_buscar (supabase/migrations), y con
// los símbolos escapados para que cuenten como texto.
function paraBuscar(texto: string) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}

// Si un dato se repite en la dirección (?nombre=polo&nombre=gorra), llega como lista.
type Dato = string | string[];
// "Rojo (S, M) · Azul": cada variante con sus subvariantes entre paréntesis.
function textoVariantes(variantes: { id: number; nombre: string; variante_id: number | null }[]) {
  return variantes
    .filter((variante) => !variante.variante_id)
    .map((variante) => {
      const subvariantes = variantes.filter((otra) => otra.variante_id === variante.id).map((otra) => otra.nombre);
      return subvariantes.length ? `${variante.nombre} (${subvariantes.join(", ")})` : variante.nombre;
    })
    .join(" · ");
}

// mercado_pago: "error" cuando el dueño vuelve de Mercado Pago sin conectarlo.
export type SearchParams = Promise<{ pagina?: Dato; nombre?: Dato; orden?: Dato; mercado_pago?: Dato }>;

// categorias: las de la tienda, para el diálogo de editar.
export async function TablaProductos({
  searchParams,
  categorias,
}: {
  searchParams: SearchParams;
  categorias: Categoria[];
}) {
  const { pagina: textoPagina, nombre: textoNombre = "", orden: textoOrden } = await searchParams;
  // El teclado del celular agrega un espacio al aceptar una sugerencia.
  const nombre = [textoNombre].flat()[0].trim();
  const orden = ORDENES.find(({ valor }) => valor === textoOrden) ?? ORDENES[0];
  // La página viene de la dirección: cualquier cosa que no sea un número cuenta como la 1.
  const pagina = Math.max(1, Math.floor(Number(textoPagina)) || 1);
  const desde = (pagina - 1) * POR_PAGINA;

  // Dirección de otra página, con la misma búsqueda y el mismo orden.
  function direccion(otraPagina: number) {
    const params = new URLSearchParams();
    if (nombre) params.set("nombre", nombre);
    if (orden !== ORDENES[0]) params.set("orden", orden.valor);
    if (otraPagina > 1) params.set("pagina", String(otraPagina));
    return params.size ? `/panel?${params}` : "/panel";
  }

  const supabase = await clienteSupabase();
  // La regla de acceso solo deja ver los productos de la tienda del dueño.
  let consulta = supabase
    .from("productos")
    .select("id, tienda_id, nombre, descripcion, precio_centimos, foto, creado_en, activo, descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta, variantes(id, nombre, variante_id, precio_centimos, descripcion), categorias(id, nombre)", {
      count: "exact",
    })
    .order("orden", { referencedTable: "variantes" })
    .order("nombre", { referencedTable: "categorias" });
  // Con una expresión regular y no con ilike: ahí %, _ y * son comodines, y * no se puede escapar.
  if (nombre) consulta = consulta.regexMatch("nombre_para_buscar", paraBuscar(nombre));
  const { data: productos, count, error } = await consulta
    // Los productos sin descuento hoy (null) van al final.
    .order(orden.columna, { ascending: orden.ascending, nullsFirst: false })
    // Desempate: sin él, dos productos iguales podrían repetirse o faltar entre páginas.
    .order("id", { ascending: orden.ascending })
    .range(desde, desde + POR_PAGINA - 1);
  // La página pasa del último producto (la dirección se editó o se quitaron productos).
  // Supabase responde PGRST103, o una lista vacía si la página empieza justo donde terminan.
  if (error?.code === "PGRST103" || (pagina > 1 && productos?.length === 0)) redirect(direccion(1));
  if (error) throw error;
  const paginas = Math.ceil((count ?? 0) / POR_PAGINA);

  return (
    <>
      {/* GET: la búsqueda y el orden quedan en la dirección y vuelven a la página 1.
          key: al volver atrás, los campos se crean otra vez con los valores de la dirección. */}
      <Form
        key={direccion(1)}
        action="/panel"
        role="search"
        className="mt-4 flex flex-col gap-2 sm:flex-row"
      >
        <div className="flex flex-1 gap-2">
          <input
            type="search"
            name="nombre"
            defaultValue={nombre}
            aria-label="Buscar por nombre"
            placeholder="Buscar por nombre"
            enterKeyHint="search"
            className="h-11 w-full min-w-0 rounded-lg border border-line px-3 text-base focus:border-ink"
          />
          <button className={claseBoton}>Buscar</button>
        </div>
        <SelectorOrden opciones={ORDENES} elegido={orden.valor} />
      </Form>
      {/* En el celular cada fila es una tarjeta: la foto a la izquierda; el nombre,
          el precio y la fecha, uno debajo del otro; y los botones en su propia línea.
          Desde sm es una tabla con columnas. */}
      <table className="mt-4 block w-full text-left sm:table">
        <thead className="hidden text-sm text-muted sm:table-header-group">
          <tr>
            <th className="pb-2 font-medium">
              <span className="sr-only">Foto</span>
            </th>
            <th className="pb-2 font-medium">Nombre</th>
            <th className="pb-2 font-medium">Precio</th>
            <th className="pb-2 font-medium">Subido</th>
            <th className="pb-2 font-medium">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">
          {productos.map((producto) => (
            <tr
              key={producto.id}
              className="grid grid-cols-[3.5rem_1fr] items-center gap-x-3 border-t border-line py-3 sm:table-row"
            >
              <td className="row-span-3 sm:w-16 sm:py-3 sm:pr-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- igual que en el catálogo */}
                <img
                  src={direccionDeFoto(producto.foto)}
                  alt={producto.nombre}
                  width={56}
                  height={56}
                  className={`aspect-square w-14 rounded-lg bg-photo object-cover sm:w-12 ${producto.activo ? "" : "opacity-40"}`}
                />
              </td>
              <td className="font-medium wrap-anywhere sm:py-3 sm:pr-3">
                {producto.nombre}{" "}
                {!producto.activo && (
                  <span className="inline-block rounded bg-photo px-1.5 text-xs leading-5 whitespace-nowrap text-muted">
                    Desactivado
                  </span>
                )}
                {producto.variantes.length > 0 && (
                  <span className="block text-sm font-normal text-muted">
                    {textoVariantes(producto.variantes)}
                  </span>
                )}
                {producto.categorias.length > 0 && (
                  <span className="block text-sm font-normal text-muted">
                    Categorías: {producto.categorias.map(({ nombre }: { nombre: string }) => nombre).join(", ")}
                  </span>
                )}
                <LineaDescuento guardado={producto} />
              </td>
              <td className="whitespace-nowrap tabular-nums sm:py-3 sm:pr-3">{soles(producto.precio_centimos)}</td>
              <td className="text-sm whitespace-nowrap text-muted sm:py-3 sm:pr-3">{fecha.format(new Date(producto.creado_en))}</td>
              <td className="col-span-2 sm:w-0 sm:py-3">
                <div className="mt-3 grid grid-cols-3 gap-2 sm:mt-0 sm:grid-cols-[repeat(3,auto)]">
                  <FormularioProducto tiendaId={producto.tienda_id} producto={producto} categorias={categorias} />
                  <CambiarActivo id={producto.id} nombre={producto.nombre} activo={producto.activo} />
                  <Quitar
                    id={producto.id}
                    nombre={producto.nombre}
                    elemento="el producto"
                    aviso="Se borra de tu tienda y de tu catálogo, y no se puede deshacer."
                    action={quitarProducto}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {nombre && productos.length === 0 && (
        <p className="mt-4 text-muted">No hay productos con ese nombre.</p>
      )}
      {paginas > 1 && (
        <nav aria-label="Páginas" className="mt-4 grid grid-cols-3 items-center text-sm">
          {pagina > 1 ? (
            <Link href={direccion(pagina - 1)} className={`${claseBoton} justify-self-start`}>
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-center text-muted">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas ? (
            <Link href={direccion(pagina + 1)} className={`${claseBoton} justify-self-end`}>
              Siguiente
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

const claseBoton = "flex h-11 items-center rounded-lg border border-line px-4 font-medium hover:border-ink";

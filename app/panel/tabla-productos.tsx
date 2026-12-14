import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { soles } from "@/app/[tienda]/catalogo";
import { clienteSupabase } from "@/lib/supabase/server";
import { SelectorOrden } from "./selector-orden";

// Hora de Lima: el servidor (Vercel) corre en UTC.
const fecha = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "America/Lima" });

const POR_PAGINA = 10;

// El valor va en la dirección. El primero es el orden por defecto.
const ORDENES = [
  { valor: "recientes", texto: "Más recientes", columna: "creado_en", ascending: false },
  { valor: "antiguos", texto: "Más antiguos", columna: "creado_en", ascending: true },
];

export type SearchParams = Promise<{ pagina?: string; nombre?: string; orden?: string }>;

export async function TablaProductos({ searchParams }: { searchParams: SearchParams }) {
  const { pagina: textoPagina, nombre = "", orden: textoOrden } = await searchParams;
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
    .select("id, nombre, precio_centimos, foto_url, creado_en", { count: "exact" });
  if (nombre) consulta = consulta.ilike("nombre", `%${nombre}%`);
  const { data: productos, count, error } = await consulta
    .order(orden.columna, { ascending: orden.ascending })
    // Desempate: sin él, dos productos iguales podrían repetirse o faltar entre páginas.
    .order("id", { ascending: orden.ascending })
    .range(desde, desde + POR_PAGINA - 1);
  // PGRST103: la página pasa del último producto (la dirección se editó o se quitaron productos).
  if (error?.code === "PGRST103") redirect(direccion(1));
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
        className="mt-4 flex flex-col gap-2"
      >
        <div className="flex gap-2">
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
      <table className="mt-4 w-full text-left">
        <thead className="text-sm text-muted">
          <tr>
            <th className="pb-2 font-medium">
              <span className="sr-only">Foto</span>
            </th>
            <th className="pb-2 font-medium">Nombre</th>
            <th className="pb-2 font-medium">Precio</th>
            <th className="pb-2 font-medium">Subido</th>
          </tr>
        </thead>
        <tbody>
          {productos.map((producto) => (
            <tr key={producto.id} className="border-t border-line">
              <td className="w-16 py-3 pr-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- igual que en el catálogo */}
                <img
                  src={producto.foto_url}
                  alt={producto.nombre}
                  width={48}
                  height={48}
                  className="aspect-square w-12 rounded-lg bg-photo object-cover"
                />
              </td>
              <td className="py-3 pr-3 font-medium">{producto.nombre}</td>
              <td className="py-3 pr-3 tabular-nums">{soles(producto.precio_centimos)}</td>
              <td className="py-3 text-sm text-muted">{fecha.format(new Date(producto.creado_en))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {paginas > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-between gap-2 text-sm">
          {pagina > 1 ? (
            <Link href={direccion(pagina - 1)} className={claseBoton}>
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas ? (
            <Link href={direccion(pagina + 1)} className={claseBoton}>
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

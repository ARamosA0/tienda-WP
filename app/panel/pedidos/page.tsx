import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { nombreDeEnvio, type TipoDeEnvio } from "@/lib/envio";
import {
  DOCUMENTOS,
  fechaEnLima,
  FORMAS_DE_PAGO,
  totalAPagar,
  type Estado,
  type FormaDePago,
  type TipoDeDocumento,
} from "@/lib/pedido";
import { soles } from "@/lib/precio";
import { clienteSupabase } from "@/lib/supabase/server";
import { CambiarEstado } from "./cambiar-estado";

const POR_PAGINA = 10;

type SearchParams = Promise<{ pagina?: string | string[] }>;

export default function PedidosPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12">
      <Link href="/panel" className="text-sm font-medium text-muted underline underline-offset-4 hover:text-ink">
        Volver al panel
      </Link>
      <h1 className="mt-6 text-2xl font-semibold">Pedidos</h1>
      <Suspense fallback={<p className="mt-8 text-muted">Cargando pedidos…</p>}>
        <Lista searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Lista({ searchParams }: { searchParams: SearchParams }) {
  // La página viene de la dirección: cualquier cosa que no sea un número cuenta como la 1.
  const pagina = Math.max(1, Math.floor(Number((await searchParams).pagina)) || 1);
  const direccion = (otra: number) => (otra > 1 ? `/panel/pedidos?pagina=${otra}` : "/panel/pedidos");
  const desde = (pagina - 1) * POR_PAGINA;
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja ver los de la tienda del dueño.
  const { data: pedidos, count, error } = await supabase
    .from("pedidos")
    .select(
      "id, numero, creado_en, cliente_nombre, cliente_telefono, estado, total_centimos, envio_tipo, envio_centimos, envio_se_suma, envio_direccion, datos_en, datos_nombre, datos_documento_tipo, datos_documento, datos_direccion, datos_agencia, datos_ciudad, forma_de_pago, pago_id, lineas_de_pedido (orden, nombre, cantidad, precio_centimos), comprobantes (ruta, recibido_en)",
      { count: "exact" },
    )
    .order("numero", { ascending: false })
    .order("orden", { referencedTable: "lineas_de_pedido" })
    .order("recibido_en", { referencedTable: "comprobantes" })
    .range(desde, desde + POR_PAGINA - 1);
  // La página pasa del último pedido (la dirección se editó). Supabase responde PGRST103, o una lista vacía
  // si la página empieza justo donde terminan.
  if (error?.code === "PGRST103" || (pagina > 1 && pedidos?.length === 0)) redirect(direccion(1));
  if (error) throw error;
  const paginas = Math.ceil((count ?? 0) / POR_PAGINA);
  // Los comprobantes son privados: se abren con un enlace firmado, que dura una hora.
  const rutas = pedidos.flatMap((pedido) => pedido.comprobantes.map(({ ruta }) => ruta));
  const { data: firmados, error: errorAlFirmar } = rutas.length
    ? await supabase.storage.from("comprobantes").createSignedUrls(rutas, 60 * 60)
    : { data: [], error: null };
  if (errorAlFirmar) throw errorAlFirmar;
  const enlaceDe = new Map(firmados.map(({ path, signedUrl }) => [path, signedUrl]));
  if (!pedidos.length) {
    return (
      <p className="mt-8 text-muted">
        Todavía no tienes pedidos. Llegan aquí cuando un cliente te envía su carrito, con tu WhatsApp conectado.
      </p>
    );
  }

  return (
    <div className="mt-8 flex flex-col gap-4">
      {pedidos.map((pedido) => (
        <article key={pedido.id} aria-label={`Pedido ${pedido.numero}`} className="rounded-lg border border-line p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 className="font-semibold">Pedido {pedido.numero}</h2>
            <span className="text-sm text-muted tabular-nums">{fechaEnLima(pedido.creado_en)}</span>
          </div>
          <p className="mt-1 text-sm wrap-anywhere">
            {pedido.cliente_nombre}
            {pedido.cliente_telefono && <span className="tabular-nums"> · +{pedido.cliente_telefono}</span>}
          </p>
          <ul className="mt-3 divide-y divide-line">
            {pedido.lineas_de_pedido.map((linea) => (
              <li key={linea.orden} className="flex justify-between gap-4 py-2">
                <span className="wrap-anywhere">
                  {linea.cantidad} x {linea.nombre}
                </span>
                <span className="tabular-nums">{soles(linea.cantidad * linea.precio_centimos)}</span>
              </li>
            ))}
          </ul>
          {pedido.envio_tipo && (
            <p className="flex justify-between gap-4 border-t border-line py-2">
              <span className="wrap-anywhere">
                Envío: {nombreDeEnvio(pedido.envio_tipo as TipoDeEnvio)}
                {!pedido.envio_se_suma && pedido.envio_centimos > 0 && ", lo paga el cliente al recibirlo"}
                {pedido.envio_direccion && <span className="block text-sm text-muted">{pedido.envio_direccion}</span>}
              </span>
              <span className="tabular-nums">{soles(pedido.envio_centimos)}</span>
            </p>
          )}
          <p className="flex justify-between border-t border-ink pt-2 font-semibold">
            <span>Total:</span> <span className="tabular-nums">{soles(totalAPagar(pedido))}</span>
          </p>
          {pedido.datos_en && (
            <div className="mt-3 text-sm wrap-anywhere">
              <p>
                Datos: {pedido.datos_nombre} · {DOCUMENTOS[pedido.datos_documento_tipo as TipoDeDocumento]}{" "}
                {pedido.datos_documento}
              </p>
              {pedido.datos_direccion && <p>Dirección: {pedido.datos_direccion}</p>}
              {pedido.datos_agencia && (
                <p>
                  Agencia: {pedido.datos_agencia}, {pedido.datos_ciudad}
                </p>
              )}
            </div>
          )}
          {pedido.forma_de_pago && (
            <p className="mt-3 text-sm">Forma de pago: {FORMAS_DE_PAGO[pedido.forma_de_pago as FormaDePago]}</p>
          )}
          {pedido.pago_id && <p className="mt-1 text-sm wrap-anywhere">Pago de Mercado Pago: {pedido.pago_id}</p>}
          {pedido.comprobantes.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-x-4 text-sm">
              {pedido.comprobantes.map(({ ruta }, posicion) => (
                <li key={ruta}>
                  <a
                    href={enlaceDe.get(ruta) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium underline underline-offset-4"
                  >
                    Comprobante {posicion + 1}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <CambiarEstado id={pedido.id} estado={pedido.estado as Estado} />
        </article>
      ))}
      {paginas > 1 && (
        <nav aria-label="Páginas" className="grid grid-cols-3 items-center text-sm">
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
    </div>
  );
}

const claseBoton = "flex h-11 items-center rounded-lg border border-line px-4 font-medium hover:border-ink";

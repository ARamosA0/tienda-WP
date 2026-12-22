import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Envio } from "@/lib/envio";
import { clienteSupabase } from "@/lib/supabase/server";
import { Categorias } from "./categorias";
import { conectarMercadoPago } from "./acciones";
import { ConectarWhatsapp, TerminarConexion } from "./conectar-whatsapp";
import { FormularioEnvio } from "./formulario-envio";
import { FormularioModoDelChat } from "./formulario-modo-del-chat";
import { FormularioPagoManual } from "./formulario-pago-manual";
import { FormularioTienda } from "./formulario";
import { FormularioProducto } from "./formulario-producto";
import { TablaProductos, type SearchParams } from "./tabla-productos";

async function salir() {
  "use server";
  const supabase = await clienteSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  redirect("/entrar");
}

export default function PanelPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    // Angosto para el formulario de crear la tienda; ancho cuando está la tabla de productos.
    <main className="mx-auto w-full max-w-sm px-4 py-12 has-[table]:max-w-3xl">
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Contenido searchParams={searchParams} />
      </Suspense>
      <form action={salir} className="mt-12 border-t border-line pt-6">
        <button className="text-sm font-medium text-muted underline underline-offset-4 hover:text-ink">
          Salir
        </button>
      </form>
    </main>
  );
}

async function Contenido({ searchParams }: { searchParams: SearchParams }) {
  const supabase = await clienteSupabase();
  // La regla de acceso solo deja ver la tienda del dueño con sesión.
  const { data: tienda, error } = await supabase
    .from("tiendas")
    .select("id, slug, whatsapp, modos_del_chat (modo), conexiones_whatsapp (estado), cuentas_mercado_pago (conectada_en)")
    .maybeSingle();
  if (error) throw error;

  if (!tienda) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Crea tu tienda</h1>
        <FormularioTienda />
      </>
    );
  }

  // La regla de acceso solo deja ver las de la tienda del dueño. Van a la sección y al diálogo del producto.
  const { data: categorias, error: errorCategorias } = await supabase
    .from("categorias")
    .select("id, nombre, descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta")
    .order("nombre");
  if (errorCategorias) throw errorCategorias;

  const { data: envios, error: errorEnvios } = await supabase
    .from("envios")
    .select("tipo, costo_centimos, se_suma, direccion");
  if (errorEnvios) throw errorEnvios;

  const { data: pagoManual, error: errorPagoManual } = await supabase.from("pagos_manuales").select("datos").maybeSingle();
  if (errorPagoManual) throw errorPagoManual;

  const host = (await headers()).get("host");
  // Una conexión por tienda (tienda_id es su clave): PostgREST devuelve un objeto o null, no una lista.
  const conexion = tienda.conexiones_whatsapp as unknown as { estado: string } | null;
  const conectado = conexion?.estado === "conectado";
  const pendiente = conexion?.estado === "pendiente";
  const mercadoPago = tienda.cuentas_mercado_pago as unknown as { conectada_en: string } | null;
  const modoDelChat = tienda.modos_del_chat as unknown as { modo: string } | null;
  const noSeConecto = (await searchParams).mercado_pago === "error";
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Tu tienda</h1>
        <Link href="/panel/pedidos" className="font-medium underline underline-offset-4">
          Pedidos
        </Link>
      </div>
      <dl className="mt-8 flex flex-col gap-5">
        <div>
          <dt className="text-sm text-muted">Link</dt>
          <dd className="mt-1 break-all">
            <a href={`/${tienda.slug}`} className="font-medium underline underline-offset-4">
              {host}/{tienda.slug}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted">WhatsApp</dt>
          <dd className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium tabular-nums">{tienda.whatsapp}</span>
              {conexion?.estado === "desconectado" && (
                <span className="rounded-md bg-red-50 px-2 text-sm font-medium text-red-700">Desconectado</span>
              )}
              {pendiente && (
                <span className="rounded-md bg-amber-50 px-2 text-sm font-medium text-amber-800">Falta terminar</span>
              )}
            </span>
            {conectado ? (
              <span className="rounded-md bg-green-100 px-2 text-sm font-medium text-green-800">Conectado</span>
            ) : pendiente ? (
              <TerminarConexion />
            ) : (
              <ConectarWhatsapp />
            )}
          </dd>
          {pendiente && (
            <dd className="mt-2 text-sm text-muted">
              Meta no terminó de conectar tu WhatsApp. Termina la conexión hoy: si pasan 24 horas, Meta lo desconecta.
            </dd>
          )}
          {conectado && (
            <dd className="mt-2 text-sm text-muted">
              Meta te cobra a ti los mensajes que envía tu tienda. Agrega un método de pago en{" "}
              <a
                href="https://business.facebook.com/wa/manage/home/"
                target="_blank"
                rel="noreferrer"
                className="font-medium underline underline-offset-4"
              >
                WhatsApp Manager
              </a>
              .
            </dd>
          )}
        </div>
        <div>
          <dt className="text-sm text-muted">Mercado Pago</dt>
          <dd className="mt-1 flex flex-wrap items-center justify-between gap-2">
            {mercadoPago ? (
              <span className="rounded-md bg-green-100 px-2 text-sm font-medium text-green-800">Conectado</span>
            ) : (
              <span className="text-sm text-muted">Sin conectar</span>
            )}
            <form action={conectarMercadoPago}>
              <button className="h-11 rounded-lg border border-line px-4 font-medium hover:border-ink">
                {mercadoPago ? "Conectar otra cuenta" : "Conectar Mercado Pago"}
              </button>
            </form>
          </dd>
          {noSeConecto && (
            <dd role="alert" className="mt-2 text-sm text-red-700">
              No pudimos conectar tu Mercado Pago. Intenta de nuevo.
            </dd>
          )}
          {!mercadoPago && (
            <dd className="mt-2 text-sm text-muted">
              El chat le manda al cliente un botón para pagar con Mercado Pago, y el dinero llega directo a tu cuenta.
            </dd>
          )}
        </div>
      </dl>

      <FormularioEnvio guardados={envios as Envio[]} />

      <FormularioPagoManual guardados={pagoManual?.datos ?? ""} />
      <FormularioModoDelChat guardado={modoDelChat?.modo ?? "automatico"} />

      <Categorias tiendaId={tienda.id} categorias={categorias} />

      <div className="mt-12 flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Productos</h2>
        <FormularioProducto tiendaId={tienda.id} categorias={categorias} />
      </div>
      <TablaProductos searchParams={searchParams} categorias={categorias} />
    </>
  );
}

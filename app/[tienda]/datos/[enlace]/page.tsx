import { Suspense } from "react";
import { notFound } from "next/navigation";
import { costoDe, nombreDeEnvio, type TipoDeEnvio } from "@/lib/envio";
import { totalAPagar } from "@/lib/pedido";
import { soles } from "@/lib/precio";
import { clienteAdmin } from "@/lib/supabase/admin";
import { FormularioDatos } from "./formulario-datos";

type Params = Promise<{ tienda: string; enlace: string }>;

export const metadata = { title: "Tus datos de envío" };

// El formulario de los datos de envío, que el chat le manda al cliente después de elegir su envío.
export default function DatosPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <Suspense fallback={<p className="text-muted">Cargando tu pedido…</p>}>
        <Datos params={params} />
      </Suspense>
    </main>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Datos({ params }: { params: Params }) {
  const { tienda, enlace } = await params;
  // Sin la forma de un uuid, Supabase daría un error en lugar de no encontrarlo.
  if (!UUID.test(enlace)) notFound();
  // El cliente no tiene sesión: entra con el enlace secreto de su pedido.
  const { data: pedido, error } = await clienteAdmin()
    .from("pedidos")
    .select(
      "numero, estado, total_centimos, tiendas (slug, modos_del_chat (modo), cuentas_mercado_pago (tienda_id), pagos_manuales (tienda_id)), envio_tipo, envio_centimos, envio_se_suma, envio_direccion, datos_en, lineas_de_pedido (orden, nombre, cantidad, precio_centimos)",
    )
    .eq("enlace", enlace)
    .order("orden", { referencedTable: "lineas_de_pedido" })
    .maybeSingle();
  if (error) throw error;
  const deLaTienda = pedido?.tiendas as unknown as {
    slug: string;
    modos_del_chat: { modo: string } | null;
    cuentas_mercado_pago: object | null;
    pagos_manuales: object | null;
  };
  // El enlace de un pedido de otra tienda tampoco sirve con el link de esta.
  if (!pedido || deLaTienda.slug !== tienda) notFound();
  if (pedido.datos_en) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Recibimos tus datos</h1>
        <p className="mt-2 text-muted">Te escribimos pronto por WhatsApp para coordinar el pago.</p>
      </>
    );
  }
  // Por ejemplo, el dueño lo canceló. Sin envío no se manda el enlace.
  // En manual, el dueño pide los datos por el chat (guardar_datos_del_cliente tampoco los guarda).
  if (pedido.estado !== "reservado" || !pedido.envio_tipo || deLaTienda.modos_del_chat?.modo === "manual") {
    return (
      <>
        <h1 className="text-2xl font-semibold">Este pedido ya no recibe datos</h1>
        <p className="mt-2 text-muted">Escríbele a la tienda por WhatsApp.</p>
      </>
    );
  }

  const envio = {
    tipo: pedido.envio_tipo as TipoDeEnvio,
    costo_centimos: pedido.envio_centimos,
    se_suma: pedido.envio_se_suma,
    direccion: pedido.envio_direccion,
  };
  return (
    <>
      <h1 className="text-2xl font-semibold">Tus datos para el pedido {pedido.numero}</h1>
      <section aria-label="Tu pedido" className="mt-6 rounded-lg border border-line p-4">
        <ul className="divide-y divide-line">
          {pedido.lineas_de_pedido.map((linea) => (
            <li key={linea.orden} className="flex justify-between gap-4 py-2">
              <span className="wrap-anywhere">
                {linea.cantidad} x {linea.nombre}
              </span>
              <span className="tabular-nums">{soles(linea.cantidad * linea.precio_centimos)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-4 border-t border-line py-2">
          <span>Envío: {nombreDeEnvio(envio.tipo)}</span>
          <span className="text-right">{costoDe(envio)}</span>
        </p>
        <p className="flex justify-between border-t border-ink pt-2 font-semibold">
          <span>Total:</span> <span className="tabular-nums">{soles(totalAPagar(pedido))}</span>
        </p>
      </section>
      <FormularioDatos
        enlace={enlace}
        tipo={envio.tipo}
        direccionDeRecojo={envio.direccion}
        // Con una sola forma de pago, o ninguna, no hay qué elegir.
        preguntarPago={Boolean(deLaTienda.cuentas_mercado_pago && deLaTienda.pagos_manuales)}
      />
    </>
  );
}

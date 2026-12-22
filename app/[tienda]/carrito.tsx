import { armarCodigo, INICIO_DEL_CARRITO, opcionesDe, type Producto } from "@/lib/carrito";
import { soles } from "@/lib/precio";

const botonCantidad =
  "grid size-11 place-items-center lg:size-8 rounded-md border border-line text-lg leading-none hover:border-ink";

export function Carrito({
  productos,
  cantidades,
  whatsapp,
  onSumar,
  onQuitar,
}: {
  productos: Producto[];
  cantidades: Record<string, number>;
  // null mientras la tienda no tenga número: el pedido no se puede enviar.
  whatsapp: string | null;
  onSumar: (clave: string) => void;
  onQuitar: (clave: string) => void;
}) {
  const lineas = productos.flatMap(opcionesDe);
  const enCarrito = lineas.filter((linea) => cantidades[linea.clave]);
  const total = enCarrito.reduce((suma, linea) => suma + linea.precio_centimos * cantidades[linea.clave], 0);
  const mensaje = [
    INICIO_DEL_CARRITO,
    ...enCarrito.map(
      (linea) =>
        `- ${cantidades[linea.clave]} x ${linea.nombre}: ${soles(linea.precio_centimos * cantidades[linea.clave])}`,
    ),
    `Total: ${soles(total)}`,
    armarCodigo(enCarrito.map((linea) => ({ clave: linea.clave, cantidad: cantidades[linea.clave] }))),
  ].join("\n");

  return (
    <>
      <section
        id="carrito"
        aria-label="Carrito"
        // En computadora no pasa del alto de la pantalla: se desplaza la lista, y el total y el botón quedan a la vista.
        className="mt-12 scroll-mt-6 border-t border-line pt-6 lg:sticky lg:top-10 lg:mt-0 lg:flex lg:max-h-[calc(100dvh-5rem)] lg:flex-col lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
      >
        <h2 className="text-lg font-semibold">Carrito</h2>
        {enCarrito.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            Está vacío. Toca Agregar en un producto para sumarlo aquí.
          </p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-line lg:overflow-y-auto">
              {enCarrito.map((linea) => (
                <li key={linea.clave} className="py-4">
                  <p className="font-medium leading-snug wrap-anywhere">{linea.nombre}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <button
                        aria-label="Quitar uno"
                        onClick={() => onQuitar(linea.clave)}
                        className={botonCantidad}
                      >
                        −
                      </button>
                      <span className="min-w-4 text-center tabular-nums">
                        <span className="sr-only">Cantidad: </span>
                        {cantidades[linea.clave]}
                      </span>
                      <button
                        aria-label="Sumar uno"
                        onClick={() => onSumar(linea.clave)}
                        className={botonCantidad}
                      >
                        +
                      </button>
                    </div>
                    <span className="tabular-nums">
                      <span className="sr-only">Subtotal: </span>
                      {soles(linea.precio_centimos * cantidades[linea.clave])}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-ink pt-4 text-lg font-semibold">
              <span>Total:</span> <span className="tabular-nums">{soles(total)}</span>
            </p>
            {whatsapp ? (
              <a
                href={`https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(mensaje)}`}
                className="mt-6 flex h-12 shrink-0 items-center justify-center rounded-lg bg-accent font-semibold text-white hover:bg-accent/90"
              >
                Enviar pedido por WhatsApp
              </a>
            ) : (
              <p className="mt-6 rounded-lg border border-line px-4 py-3 text-center text-sm text-muted">
                La tienda no está recibiendo pedidos por ahora.
              </p>
            )}
          </>
        )}
      </section>
      {enCarrito.length > 0 && (
        <a
          href="#carrito"
          className="fixed inset-x-0 bottom-0 flex items-center justify-between border-t border-line bg-white px-4 py-4 font-semibold lg:hidden"
        >
          <span>Ver carrito</span>
          <span className="tabular-nums">{soles(total)}</span>
        </a>
      )}
    </>
  );
}
